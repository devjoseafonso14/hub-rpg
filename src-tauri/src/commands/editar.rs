//! Editar `.md` e `.docx` do RPG pelo HUB.
//!
//! Regras (o arquivo é do mestre, então tudo é conservador):
//! - só `.md` e `.docx` que **já existem** (criar é com `create_file`); mesmas regras de caminho da leitura;
//! - só grava se o arquivo no disco ainda é o que o editor abriu. Se mudou por fora
//!   (outro editor, Dropbox...), dá `Conflito` e não grava nada;
//! - antes de gravar, guarda a versão anterior em `<rpg>/.hub/versoes/<caminho>/<data>.md`
//!   (as últimas [`VERSOES_GUARDADAS`]);
//! - grava num arquivo temporário oculto e troca de uma vez (sem arquivo pela metade);
//! - mantém o jeito do arquivo: quebra de linha do Windows (CRLF) e BOM, se ele tinha.
//!
//! No `.md`, o editor trabalha com o texto inteiro (cabeçalho incluso), sempre com `\n`.
//! No `.docx`, o front monta o arquivo novo (src/docx) e aqui chegam os bytes dele.

use crate::error::{HubError, HubResult};
use crate::paths;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Quantas versões anteriores de cada arquivo ficam em `.hub/versoes`.
pub const VERSOES_GUARDADAS: usize = 20;
/// `.docx` pode ter vários MB de imagem: guarda menos.
pub const VERSOES_GUARDADAS_DOCX: usize = 8;
/// Maior `.docx` que o HUB grava.
const MAX_DOCX: usize = 200 * 1024 * 1024;

const BOM: char = '\u{feff}';

#[derive(Debug, PartialEq, Serialize)]
pub struct TextoBruto {
    /// Texto inteiro (com cabeçalho), sem BOM e com `\n`.
    pub texto: String,
}

/// Jeito do arquivo no disco, pra gravar de volta igual.
struct Formato {
    bom: bool,
    crlf: bool,
}

/// Texto do disco → texto do editor (sem BOM, `\n`) + o formato original.
fn normalizar(bruto: &str) -> (String, Formato) {
    let bom = bruto.starts_with(BOM);
    let sem_bom = bruto.trim_start_matches(BOM);
    let crlf = sem_bom.contains("\r\n");
    (sem_bom.replace("\r\n", "\n"), Formato { bom, crlf })
}

fn desnormalizar(texto: &str, formato: &Formato) -> String {
    let texto = texto.replace("\r\n", "\n");
    let texto = if formato.crlf { texto.replace('\n', "\r\n") } else { texto };
    if formato.bom { format!("{BOM}{texto}") } else { texto }
}

/// `.md` existente do RPG: (pasta do RPG, caminho absoluto).
fn md(raiz: &Path, rpg: &str, caminho: &str) -> HubResult<(PathBuf, PathBuf)> {
    existente(raiz, rpg, caminho, "md")
}

/// Arquivo existente do RPG, com a extensão pedida.
fn existente(raiz: &Path, rpg: &str, caminho: &str, ext: &str) -> HubResult<(PathBuf, PathBuf)> {
    let pasta = paths::pasta_rpg(raiz, rpg)?;
    let abs = paths::resolver(&pasta, caminho)?;
    if !abs.is_file() {
        return Err(HubError::NaoEncontrado(caminho.to_string()));
    }
    if !abs.extension().is_some_and(|e| e.eq_ignore_ascii_case(ext)) {
        return Err(HubError::CaminhoInvalido(caminho.to_string()));
    }
    Ok((pasta, abs))
}

fn ler_disco(abs: &Path, caminho: &str) -> HubResult<String> {
    let bytes = std::fs::read(abs).map_err(|_| HubError::Leitura(caminho.to_string()))?;
    String::from_utf8(bytes).map_err(|_| HubError::Leitura(format!("{caminho} (não é texto)")))
}

/// Texto inteiro de um `.md`, pronto pro editor.
pub fn ler_bruto(raiz: &Path, rpg: &str, caminho: &str) -> HubResult<TextoBruto> {
    let (_, abs) = md(raiz, rpg, caminho)?;
    let (texto, _) = normalizar(&ler_disco(&abs, caminho)?);
    Ok(TextoBruto { texto })
}

/// Grava `texto` em `caminho`, se o disco ainda tiver `original` (o texto que o editor abriu).
pub fn gravar(raiz: &Path, rpg: &str, caminho: &str, texto: &str, original: &str) -> HubResult<()> {
    let (pasta, abs) = md(raiz, rpg, caminho)?;
    let bruto = ler_disco(&abs, caminho)?;
    let (atual, formato) = normalizar(&bruto);
    if atual != original.replace("\r\n", "\n") {
        return Err(HubError::Conflito(caminho.to_string()));
    }
    let novo = desnormalizar(texto, &formato);
    if novo == bruto {
        return Ok(()); // nada mudou: nem cópia nem gravação
    }

    guardar_versao(&pasta, caminho, bruto.as_bytes(), "md", VERSOES_GUARDADAS)?;
    trocar(&abs, caminho, novo.as_bytes())
}

/// Grava um `.docx` novo no lugar do que existe, se o disco ainda tiver `original`.
pub fn gravar_docx(raiz: &Path, rpg: &str, caminho: &str, novo: &[u8], original: &[u8]) -> HubResult<()> {
    let (pasta, abs) = existente(raiz, rpg, caminho, "docx")?;
    // um .docx é um zip; qualquer outra coisa estragaria o documento
    if !novo.starts_with(b"PK\x03\x04") || novo.len() > MAX_DOCX {
        return Err(HubError::Escrita(format!("{caminho} (conteúdo inválido)")));
    }
    let bruto = std::fs::read(&abs).map_err(|_| HubError::Leitura(caminho.to_string()))?;
    if bruto != original {
        return Err(HubError::Conflito(caminho.to_string()));
    }
    if bruto == novo {
        return Ok(());
    }
    guardar_versao(&pasta, caminho, &bruto, "docx", VERSOES_GUARDADAS_DOCX)?;
    trocar(&abs, caminho, novo)
}

/// Troca o conteúdo de um arquivo de uma vez só.
fn trocar(abs: &Path, caminho: &str, novo: &[u8]) -> HubResult<()> {
    // temporário oculto na mesma pasta (o vigia ignora nomes com ponto) e troca de uma vez
    let nome = abs.file_name().and_then(|n| n.to_str()).unwrap_or("arquivo");
    let tmp = abs.with_file_name(format!(".{nome}.hub-tmp"));
    let erro = || HubError::Escrita(caminho.to_string());
    std::fs::write(&tmp, novo).map_err(|_| {
        let _ = std::fs::remove_file(&tmp);
        erro()
    })?;
    std::fs::rename(&tmp, abs).map_err(|_| {
        let _ = std::fs::remove_file(&tmp);
        erro()
    })
}

/// Cópia da versão que está no disco em `.hub/versoes/<caminho>/<data UTC>.<ext>`.
fn guardar_versao(pasta_rpg: &Path, caminho: &str, bruto: &[u8], ext: &str, manter: usize) -> HubResult<()> {
    let erro = || HubError::Escrita(format!(".hub/versoes/{caminho}"));
    let hub = pasta_rpg.join(".hub");
    std::fs::create_dir_all(&hub).map_err(|_| erro())?;
    // .hub não pode ser atalho pra fora do RPG
    let hub = hub.canonicalize().map_err(|_| erro())?;
    if !hub.starts_with(pasta_rpg) {
        return Err(HubError::ForaDaRaiz(".hub".into()));
    }
    let mut dir = hub.join("versoes");
    dir.extend(caminho.split('/')); // caminho já validado pelo paths::resolver
    std::fs::create_dir_all(&dir).map_err(|_| erro())?;
    let real = dir.canonicalize().map_err(|_| erro())?;
    if !real.starts_with(&hub) {
        return Err(HubError::ForaDaRaiz(format!(".hub/versoes/{caminho}")));
    }

    std::fs::write(real.join(format!("{}.{ext}", carimbo())), bruto).map_err(|_| erro())?;

    // só as mais recentes (o nome é a data, então ordem alfabética = ordem de tempo)
    let mut antigas: Vec<PathBuf> = std::fs::read_dir(&real)
        .map_err(|_| erro())?
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|e| e == ext))
        .collect();
    antigas.sort();
    let sobra = antigas.len().saturating_sub(manter);
    for p in &antigas[..sobra] {
        let _ = std::fs::remove_file(p);
    }
    Ok(())
}

/// Data e hora atuais em UTC, como nome de arquivo: `2026-12-02 14-30-05.123`.
fn carimbo() -> String {
    let d = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    let segs = d.as_secs();
    let (dia, s) = ((segs / 86_400) as i64, segs % 86_400);
    let (a, m, di) = data_civil(dia);
    format!(
        "{a:04}-{m:02}-{di:02} {:02}-{:02}-{:02}.{:03}",
        s / 3600,
        s / 60 % 60,
        s % 60,
        d.subsec_millis()
    )
}

/// Dias desde 1970-01-01 → (ano, mês, dia). Algoritmo de Howard Hinnant.
fn data_civil(dias: i64) -> (i64, u32, u32) {
    let z = dias + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    let a = yoe + era * 400 + i64::from(m <= 2);
    (a, m, d)
}

#[tauri::command]
pub fn read_raw(app: tauri::AppHandle, rpg: String, path: String) -> HubResult<TextoBruto> {
    ler_bruto(&super::raiz(&app)?, &rpg, &path)
}

#[tauri::command]
pub fn write_file(
    app: tauri::AppHandle,
    rpg: String,
    path: String,
    texto: String,
    original: String,
) -> HubResult<()> {
    gravar(&super::raiz(&app)?, &rpg, &path, &texto, &original)
}

/// Corpo cru (sem JSON, que seria lento com imagens): o original e, logo depois, o novo.
/// Cabeçalhos: `rpg` e `caminho` (codificados como em URL) e `original` (tamanho em bytes).
#[tauri::command]
pub fn write_docx(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> HubResult<()> {
    let invalido = || HubError::Escrita("pedido inválido".into());
    let campo = |nome: &str| -> HubResult<String> {
        let v = request.headers().get(nome).and_then(|v| v.to_str().ok()).ok_or_else(invalido)?;
        let v = percent_encoding::percent_decode_str(v).decode_utf8().map_err(|_| invalido())?;
        Ok(v.into_owned())
    };
    let tauri::ipc::InvokeBody::Raw(corpo) = request.body() else {
        return Err(invalido());
    };
    let corte: usize = campo("original")?.parse().map_err(|_| invalido())?;
    let (original, novo) = corpo.split_at_checked(corte).ok_or_else(invalido)?;
    gravar_docx(&super::raiz(&app)?, &campo("rpg")?, &campo("caminho")?, novo, original)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn rpg() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join("R/npcs")).unwrap();
        fs::write(dir.path().join("R/npcs/Marta.md"), "# Marta\n\nTaberneira.\n").unwrap();
        fs::write(dir.path().join("R/mapa.png"), [0x89, b'P', b'N', b'G']).unwrap();
        dir
    }

    fn ler(d: &tempfile::TempDir, rel: &str) -> String {
        fs::read_to_string(d.path().join("R").join(rel)).unwrap()
    }

    fn versoes(d: &tempfile::TempDir, rel: &str) -> Vec<String> {
        let dir = d.path().join("R/.hub/versoes").join(rel);
        let mut v: Vec<String> = fs::read_dir(dir)
            .map(|r| r.flatten().map(|e| fs::read_to_string(e.path()).unwrap()).collect())
            .unwrap_or_default();
        v.sort();
        v
    }

    #[test]
    fn le_e_grava() {
        let d = rpg();
        let t = ler_bruto(d.path(), "R", "npcs/Marta.md").unwrap().texto;
        assert_eq!(t, "# Marta\n\nTaberneira.\n");
        gravar(d.path(), "R", "npcs/Marta.md", "# Marta\n\nTaberneira e espiã.\n", &t).unwrap();
        assert_eq!(ler(&d, "npcs/Marta.md"), "# Marta\n\nTaberneira e espiã.\n");
        // a versão anterior ficou guardada; nenhum temporário sobrou
        assert_eq!(versoes(&d, "npcs/Marta.md"), vec!["# Marta\n\nTaberneira.\n"]);
        let sobras: Vec<_> = fs::read_dir(d.path().join("R/npcs")).unwrap().flatten().collect();
        assert_eq!(sobras.len(), 1);
    }

    #[test]
    fn conflito_quando_mudou_por_fora() {
        let d = rpg();
        let t = ler_bruto(d.path(), "R", "npcs/Marta.md").unwrap().texto;
        fs::write(d.path().join("R/npcs/Marta.md"), "# Marta\n\nMudou no outro editor.\n").unwrap();
        assert_eq!(
            gravar(d.path(), "R", "npcs/Marta.md", "meu texto", &t),
            Err(HubError::Conflito("npcs/Marta.md".into()))
        );
        assert_eq!(ler(&d, "npcs/Marta.md"), "# Marta\n\nMudou no outro editor.\n");
        assert!(versoes(&d, "npcs/Marta.md").is_empty());
    }

    #[test]
    fn mantem_crlf_e_bom() {
        let d = rpg();
        fs::write(d.path().join("R/npcs/Caio.md"), "\u{feff}# Caio\r\n\r\nFerreiro.\r\n").unwrap();
        let t = ler_bruto(d.path(), "R", "npcs/Caio.md").unwrap().texto;
        assert_eq!(t, "# Caio\n\nFerreiro.\n");
        gravar(d.path(), "R", "npcs/Caio.md", "# Caio\n\nFerreiro velho.\n", &t).unwrap();
        assert_eq!(ler(&d, "npcs/Caio.md"), "\u{feff}# Caio\r\n\r\nFerreiro velho.\r\n");
    }

    #[test]
    fn sem_mudanca_nao_grava_nem_guarda_versao() {
        let d = rpg();
        let t = ler_bruto(d.path(), "R", "npcs/Marta.md").unwrap().texto;
        gravar(d.path(), "R", "npcs/Marta.md", &t, &t).unwrap();
        assert!(!d.path().join("R/.hub").exists());
    }

    #[test]
    fn guarda_so_as_ultimas_versoes() {
        let d = rpg();
        let mut atual = ler_bruto(d.path(), "R", "npcs/Marta.md").unwrap().texto;
        for i in 0..VERSOES_GUARDADAS + 3 {
            let novo = format!("# Marta {i}\n");
            gravar(d.path(), "R", "npcs/Marta.md", &novo, &atual).unwrap();
            atual = novo;
            std::thread::sleep(std::time::Duration::from_millis(2)); // carimbos diferentes
        }
        let v = versoes(&d, "npcs/Marta.md");
        assert_eq!(v.len(), VERSOES_GUARDADAS);
        // as mais antigas (o original e as primeiras edições) saíram
        assert!(!v.contains(&"# Marta\n\nTaberneira.\n".to_string()));
        assert!(v.contains(&format!("# Marta {}\n", VERSOES_GUARDADAS + 1)));
    }

    #[test]
    fn recusa_o_que_nao_pode() {
        let d = rpg();
        for caminho in ["../x.md", ".hub/rpg.json", "npcs/../../x.md", "C:/Windows/win.ini"] {
            assert!(
                matches!(gravar(d.path(), "R", caminho, "x", ""), Err(HubError::CaminhoInvalido(_))),
                "deveria recusar {caminho:?}"
            );
        }
        // não é .md
        assert!(matches!(ler_bruto(d.path(), "R", "mapa.png"), Err(HubError::CaminhoInvalido(_))));
        // não cria arquivo novo
        assert!(matches!(
            gravar(d.path(), "R", "npcs/Novo.md", "x", ""),
            Err(HubError::NaoEncontrado(_))
        ));
        assert!(!d.path().join("R/npcs/Novo.md").exists());
        // pasta
        assert!(matches!(ler_bruto(d.path(), "R", "npcs"), Err(HubError::NaoEncontrado(_))));
    }

    #[test]
    fn grava_docx_com_versao_e_conflito() {
        let d = rpg();
        let arq = d.path().join("R/notas.docx");
        let (velho, novo) = (b"PK\x03\x04velho".as_slice(), b"PK\x03\x04novo \xff".as_slice());
        fs::write(&arq, velho).unwrap();
        gravar_docx(d.path(), "R", "notas.docx", novo, velho).unwrap();
        assert_eq!(fs::read(&arq).unwrap(), novo);
        let guardadas: Vec<_> = fs::read_dir(d.path().join("R/.hub/versoes/notas.docx")).unwrap().flatten().collect();
        assert_eq!(guardadas.len(), 1);
        assert_eq!(fs::read(guardadas[0].path()).unwrap(), velho);
        // o disco não é mais o que o editor abriu
        assert!(matches!(gravar_docx(d.path(), "R", "notas.docx", novo, velho), Err(HubError::Conflito(_))));
        // não é um zip, não é .docx, não existe, fora da pasta
        assert!(matches!(gravar_docx(d.path(), "R", "notas.docx", b"texto", novo), Err(HubError::Escrita(_))));
        assert!(matches!(gravar_docx(d.path(), "R", "mapa.png", novo, novo), Err(HubError::CaminhoInvalido(_))));
        assert!(matches!(gravar_docx(d.path(), "R", "outro.docx", novo, novo), Err(HubError::NaoEncontrado(_))));
        assert!(matches!(gravar_docx(d.path(), "R", "../x.docx", novo, novo), Err(HubError::CaminhoInvalido(_))));
        assert_eq!(fs::read(&arq).unwrap(), novo);
    }

    #[test]
    fn data_civil_confere() {
        assert_eq!(data_civil(0), (1970, 1, 1));
        assert_eq!(data_civil(19_723), (2024, 1, 1));
        assert_eq!(data_civil(20_789), (2026, 12, 2));
        assert_eq!(data_civil(11_016), (2000, 2, 29));
    }
}
