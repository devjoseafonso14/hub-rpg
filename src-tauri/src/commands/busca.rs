//! Apoio à busca (a busca em si roda no front, sobre um índice em memória).
//!
//! - `read_texts`: texto de vários `.md` de uma vez (pra montar o índice sem mil chamadas);
//! - `file_info`: tamanho e data de arquivos (pra saber se o texto guardado de um PDF ainda vale);
//! - `load_cache` / `save_cache`: o texto extraído dos PDFs fica em `<rpg>/.hub/cache/<nome>.json`,
//!   pra não reler livros grandes toda vez que o HUB abre.

use super::file::arquivo;
use crate::error::{HubError, HubResult};
use crate::{nomes, paths};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// Maior cache aceito (texto de PDFs), pra um arquivo estranho não travar o app.
const CACHE_MAX: u64 = 200 * 1024 * 1024;

#[derive(Debug, PartialEq, Serialize)]
pub struct TextoDeBusca {
    pub caminho: String,
    /// `None` se não deu pra ler (sumiu, não é texto, não é `.md`).
    pub texto: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct InfoArquivo {
    pub caminho: String,
    pub tamanho: u64,
    /// Última alteração, em ms desde 1970.
    pub modificado: u64,
}

pub fn textos(raiz: &Path, rpg: &str, caminhos: &[String]) -> HubResult<Vec<TextoDeBusca>> {
    paths::pasta_rpg(raiz, rpg)?; // RPG inválido = erro geral; arquivo ruim = só `None`
    Ok(caminhos
        .iter()
        .map(|c| {
            let texto = arquivo(raiz, rpg, c)
                .ok()
                .filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("md")))
                .and_then(|p| std::fs::read(p).ok())
                .and_then(|b| String::from_utf8(b).ok())
                .map(|t| t.trim_start_matches('\u{feff}').replace("\r\n", "\n"));
            TextoDeBusca { caminho: c.clone(), texto }
        })
        .collect())
}

pub fn info(raiz: &Path, rpg: &str, caminhos: &[String]) -> HubResult<Vec<InfoArquivo>> {
    paths::pasta_rpg(raiz, rpg)?;
    Ok(caminhos
        .iter()
        .filter_map(|c| {
            let m = arquivo(raiz, rpg, c).ok()?.metadata().ok()?;
            let modificado = m
                .modified()
                .ok()?
                .duration_since(UNIX_EPOCH)
                .ok()?
                .as_millis() as u64;
            Some(InfoArquivo { caminho: c.clone(), tamanho: m.len(), modificado })
        })
        .collect())
}

/// `<rpg>/.hub/cache` (criando, se pedir), conferindo que não é atalho pra fora do RPG.
fn pasta_cache(raiz: &Path, rpg: &str, criar: bool) -> HubResult<Option<PathBuf>> {
    let pasta = paths::pasta_rpg(raiz, rpg)?;
    let dir = pasta.join(".hub").join("cache");
    if criar {
        std::fs::create_dir_all(&dir).map_err(|_| HubError::Escrita(".hub/cache".into()))?;
    } else if !dir.is_dir() {
        return Ok(None);
    }
    let real = dir.canonicalize().map_err(|_| HubError::Leitura(".hub/cache".into()))?;
    if !real.starts_with(&pasta) {
        return Err(HubError::ForaDaRaiz(".hub/cache".into()));
    }
    Ok(Some(real))
}

pub fn ler_cache(raiz: &Path, rpg: &str, nome: &str) -> HubResult<Option<String>> {
    nomes::validar_simples(nome, "json")?;
    let Some(dir) = pasta_cache(raiz, rpg, false)? else {
        return Ok(None);
    };
    let caminho = dir.join(nome);
    match std::fs::symlink_metadata(&caminho) {
        Ok(m) if m.is_file() && m.len() <= CACHE_MAX => {}
        _ => return Ok(None),
    }
    Ok(std::fs::read_to_string(&caminho).ok())
}

pub fn gravar_cache(raiz: &Path, rpg: &str, nome: &str, conteudo: &str) -> HubResult<()> {
    nomes::validar_simples(nome, "json")?;
    if conteudo.len() as u64 > CACHE_MAX {
        return Err(HubError::Escrita(format!(".hub/cache/{nome} (grande demais)")));
    }
    let dir = pasta_cache(raiz, rpg, true)?.expect("criada acima");
    let erro = || HubError::Escrita(format!(".hub/cache/{nome}"));
    let tmp = dir.join(format!(".{nome}.tmp"));
    std::fs::write(&tmp, conteudo).map_err(|_| erro())?;
    std::fs::rename(&tmp, dir.join(nome)).map_err(|_| {
        let _ = std::fs::remove_file(&tmp);
        erro()
    })
}

#[tauri::command]
pub fn read_texts(app: tauri::AppHandle, rpg: String, paths: Vec<String>) -> HubResult<Vec<TextoDeBusca>> {
    textos(&super::raiz(&app)?, &rpg, &paths)
}

#[tauri::command]
pub fn file_info(app: tauri::AppHandle, rpg: String, paths: Vec<String>) -> HubResult<Vec<InfoArquivo>> {
    info(&super::raiz(&app)?, &rpg, &paths)
}

#[tauri::command]
pub fn load_cache(app: tauri::AppHandle, rpg: String, nome: String) -> HubResult<Option<String>> {
    ler_cache(&super::raiz(&app)?, &rpg, &nome)
}

#[tauri::command]
pub fn save_cache(app: tauri::AppHandle, rpg: String, nome: String, conteudo: String) -> HubResult<()> {
    gravar_cache(&super::raiz(&app)?, &rpg, &nome, &conteudo)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn rpg() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        fs::create_dir_all(d.path().join("R/npcs")).unwrap();
        fs::write(d.path().join("R/npcs/Marta.md"), "\u{feff}# Marta\r\nTaberneira.\r\n").unwrap();
        fs::write(d.path().join("R/livro.pdf"), b"%PDF-1.4").unwrap();
        d
    }

    #[test]
    fn le_textos_em_lote() {
        let d = rpg();
        let t = textos(
            d.path(),
            "R",
            &["npcs/Marta.md".into(), "livro.pdf".into(), "sumiu.md".into(), "../x.md".into()],
        )
        .unwrap();
        assert_eq!(t[0].texto.as_deref(), Some("# Marta\nTaberneira.\n"));
        assert_eq!(t[1].texto, None); // não é .md
        assert_eq!(t[2].texto, None); // não existe
        assert_eq!(t[3].texto, None); // caminho proibido
        assert!(textos(d.path(), "..", &[]).is_err());
    }

    #[test]
    fn info_de_arquivos() {
        let d = rpg();
        let i = info(d.path(), "R", &["livro.pdf".into(), "nada.pdf".into()]).unwrap();
        assert_eq!(i.len(), 1);
        assert_eq!(i[0].tamanho, 8);
        assert!(i[0].modificado > 0);
    }

    #[test]
    fn cache_grava_e_le() {
        let d = rpg();
        assert_eq!(ler_cache(d.path(), "R", "busca-pdf.json").unwrap(), None);
        gravar_cache(d.path(), "R", "busca-pdf.json", "{\"a\":1}").unwrap();
        assert_eq!(ler_cache(d.path(), "R", "busca-pdf.json").unwrap().as_deref(), Some("{\"a\":1}"));
        assert!(d.path().join("R/.hub/cache/busca-pdf.json").is_file());
        for ruim in ["../x.json", "a/b.json", ".x.json", "x.txt"] {
            assert!(gravar_cache(d.path(), "R", ruim, "{}").is_err(), "deveria recusar {ruim:?}");
            assert!(ler_cache(d.path(), "R", ruim).is_err());
        }
    }
}
