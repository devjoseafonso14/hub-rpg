//! Criar conteúdo pelo HUB (etapa 8): um arquivo `.md` novo numa pasta do RPG.
//!
//! Regra de ouro: **só cria**. Se já existe um arquivo com esse nome, recusa; nunca sobrescreve
//! nem edita arquivo do RPG.
//!
//! Modelos: cada RPG pode ter os seus em `<rpg>/.hub/modelos/*.md` (ex.: `Encontro.md`).
//! No texto do modelo, `{{nome}}` vira o nome digitado. Sem modelo, o arquivo começa com `# Nome`.

use crate::error::{HubError, HubResult};
use crate::{nomes, paths, sort};
use serde::Serialize;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

#[derive(Debug, PartialEq, Serialize)]
pub struct Modelo {
    /// Nome do arquivo em `.hub/modelos` (identificador).
    pub arquivo: String,
    /// Nome mostrado (o do arquivo, sem `.md`).
    pub nome: String,
}

/// `<rpg>/.hub/modelos`, se existir e não for atalho pra fora do RPG.
fn pasta_modelos(pasta_rpg: &Path) -> HubResult<Option<PathBuf>> {
    let dir = pasta_rpg.join(".hub").join("modelos");
    if !dir.is_dir() {
        return Ok(None);
    }
    let real = dir
        .canonicalize()
        .map_err(|_| HubError::Leitura(".hub/modelos".into()))?;
    if !real.starts_with(pasta_rpg) {
        return Err(HubError::ForaDaRaiz(".hub/modelos".into()));
    }
    Ok(Some(real))
}

pub fn listar_modelos(raiz: &Path, rpg: &str) -> HubResult<Vec<Modelo>> {
    let pasta = paths::pasta_rpg(raiz, rpg)?;
    let Some(dir) = pasta_modelos(&pasta)? else {
        return Ok(Vec::new());
    };
    let leitura = std::fs::read_dir(&dir).map_err(|_| HubError::Leitura(".hub/modelos".into()))?;
    let mut modelos: Vec<Modelo> = leitura
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file() && !t.is_symlink()))
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|a| nomes::validar_simples(a, "md").is_ok())
        .map(|arquivo| Modelo {
            nome: arquivo[..arquivo.len() - 3].to_string(),
            arquivo,
        })
        .collect();
    modelos.sort_by(|a, b| sort::compara_nomes(&a.nome, &b.nome));
    Ok(modelos)
}

fn texto_do_modelo(pasta_rpg: &Path, modelo: &str, nome: &str) -> HubResult<String> {
    nomes::validar_simples(modelo, "md")?;
    let dir = pasta_modelos(pasta_rpg)?.ok_or_else(|| HubError::NaoEncontrado(modelo.to_string()))?;
    let caminho = dir.join(modelo);
    let ok = std::fs::symlink_metadata(&caminho).is_ok_and(|m| m.is_file());
    if !ok {
        return Err(HubError::NaoEncontrado(modelo.to_string()));
    }
    let texto =
        std::fs::read_to_string(&caminho).map_err(|_| HubError::Leitura(modelo.to_string()))?;
    Ok(texto.trim_start_matches('\u{feff}').replace("{{nome}}", nome))
}

/// Cria `<pasta>/<nome>.md` dentro do RPG e devolve o caminho relativo dele.
/// `pasta` é relativa ao RPG (`""` = a pasta do RPG). Recusa se o arquivo já existir.
#[cfg(test)]
pub fn criar(
    raiz: &Path,
    rpg: &str,
    pasta: &str,
    nome: &str,
    modelo: Option<&str>,
) -> HubResult<String> {
    criar_com(raiz, rpg, pasta, nome, modelo, None)
}

/// Igual ao `criar`, mas com o texto pronto (`texto`), usado pela ficha de exemplo do RPG
/// de jogador. Mesmas regras: só cria, nunca sobrescreve.
pub fn criar_com(
    raiz: &Path,
    rpg: &str,
    pasta: &str,
    nome: &str,
    modelo: Option<&str>,
    texto: Option<&str>,
) -> HubResult<String> {
    let pasta_rpg = paths::pasta_rpg(raiz, rpg)?;
    let dir = if pasta.is_empty() {
        pasta_rpg.clone()
    } else {
        paths::resolver(&pasta_rpg, pasta)?
    };
    if !dir.is_dir() {
        return Err(HubError::NaoEncontrado(pasta.to_string()));
    }

    let nome = nome.trim();
    // quem digitou "Emboscada.md" não quer "Emboscada.md.md"
    let sem_ext = match nome.len().checked_sub(3) {
        Some(i) if nome.is_char_boundary(i) && nome[i..].eq_ignore_ascii_case(".md") => &nome[..i],
        _ => nome,
    };
    let base = nomes::limpar(sem_ext);
    if base.is_empty() {
        return Err(HubError::CaminhoInvalido(nome.to_string()));
    }
    let arquivo = format!("{base}.md");
    let relativo = if pasta.is_empty() {
        arquivo.clone()
    } else {
        format!("{pasta}/{arquivo}")
    };

    let titulo = sem_ext.trim();
    let conteudo = match (texto, modelo) {
        (Some(t), _) => t.to_string(),
        (None, Some(m)) => texto_do_modelo(&pasta_rpg, m, titulo)?,
        (None, None) => format!("# {titulo}\n"),
    };

    // create_new: falha se já existir, na mesma operação (sem janela pra sobrescrever)
    let mut f = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(dir.join(&arquivo))
        .map_err(|e| match e.kind() {
            ErrorKind::AlreadyExists => HubError::JaExiste(relativo.clone()),
            _ => HubError::Escrita(relativo.clone()),
        })?;
    f.write_all(conteudo.as_bytes())
        .map_err(|_| HubError::Escrita(relativo.clone()))?;
    Ok(relativo)
}

#[tauri::command]
pub fn list_templates(app: tauri::AppHandle, rpg: String) -> HubResult<Vec<Modelo>> {
    listar_modelos(&super::raiz(&app)?, &rpg)
}

#[tauri::command]
pub fn create_file(
    app: tauri::AppHandle,
    rpg: String,
    pasta: String,
    nome: String,
    modelo: Option<String>,
    texto: Option<String>,
) -> HubResult<String> {
    criar_com(&super::raiz(&app)?, &rpg, &pasta, &nome, modelo.as_deref(), texto.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// Pasta temporária com o RPG "R", uma pasta "encontros" e um modelo.
    fn rpg() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        let r = dir.path().join("R");
        fs::create_dir_all(r.join("encontros")).unwrap();
        fs::create_dir_all(r.join(".hub").join("modelos")).unwrap();
        fs::write(
            r.join(".hub").join("modelos").join("Encontro.md"),
            "# {{nome}}\n\n- Inimigos:\n- Recompensa:\n",
        )
        .unwrap();
        fs::write(r.join(".hub").join("modelos").join("notas.txt"), "").unwrap();
        dir
    }

    fn ler(dir: &tempfile::TempDir, rel: &str) -> String {
        fs::read_to_string(dir.path().join("R").join(rel)).unwrap()
    }

    #[test]
    fn cria_em_branco_na_raiz_e_em_subpasta() {
        let d = rpg();
        assert_eq!(criar(d.path(), "R", "", "Ideias", None).unwrap(), "Ideias.md");
        assert_eq!(ler(&d, "Ideias.md"), "# Ideias\n");
        assert_eq!(
            criar(d.path(), "R", "encontros", "Emboscada na ponte", None).unwrap(),
            "encontros/Emboscada na ponte.md"
        );
        assert_eq!(ler(&d, "encontros/Emboscada na ponte.md"), "# Emboscada na ponte\n");
    }

    #[test]
    fn cria_a_partir_do_modelo() {
        let d = rpg();
        criar(d.path(), "R", "encontros", "Lobos", Some("Encontro.md")).unwrap();
        assert_eq!(ler(&d, "encontros/Lobos.md"), "# Lobos\n\n- Inimigos:\n- Recompensa:\n");
    }

    #[test]
    fn cria_com_texto_pronto_sem_sobrescrever() {
        let d = rpg();
        criar_com(d.path(), "R", "", "Ficha", None, Some("---\npv: 20\n---\n")).unwrap();
        assert_eq!(ler(&d, "Ficha.md"), "---\npv: 20\n---\n");
        assert!(criar_com(d.path(), "R", "", "Ficha", None, Some("outro")).is_err());
        assert_eq!(ler(&d, "Ficha.md"), "---\npv: 20\n---\n");
    }

    #[test]
    fn nunca_sobrescreve() {
        let d = rpg();
        fs::write(d.path().join("R/encontros/Lobos.md"), "texto do mestre").unwrap();
        assert_eq!(
            criar(d.path(), "R", "encontros", "Lobos", None),
            Err(HubError::JaExiste("encontros/Lobos.md".into()))
        );
        // nem com outra caixa (o Windows não diferencia maiúscula)
        assert!(criar(d.path(), "R", "encontros", "LOBOS", None).is_err());
        assert_eq!(ler(&d, "encontros/Lobos.md"), "texto do mestre");
    }

    #[test]
    fn nome_digitado_com_md_e_caracteres_proibidos() {
        let d = rpg();
        assert_eq!(criar(d.path(), "R", "", "Emboscada.md", None).unwrap(), "Emboscada.md");
        assert_eq!(criar(d.path(), "R", "", "Quem: o quê?", None).unwrap(), "Quem o quê.md");
        assert_eq!(ler(&d, "Quem o quê.md"), "# Quem: o quê?\n"); // o título fica como digitado
        for ruim in ["", "   ", "???", ".md"] {
            assert!(
                matches!(criar(d.path(), "R", "", ruim, None), Err(HubError::CaminhoInvalido(_))),
                "deveria recusar o nome {ruim:?}"
            );
        }
    }

    #[test]
    fn recusa_pasta_perigosa_ou_inexistente() {
        let d = rpg();
        for pasta in ["..", "../x", ".hub", ".hub/modelos", "C:/Windows", "encontros/../.."] {
            assert!(
                matches!(criar(d.path(), "R", pasta, "x", None), Err(HubError::CaminhoInvalido(_))),
                "deveria recusar a pasta {pasta:?}"
            );
        }
        assert!(matches!(
            criar(d.path(), "R", "nao-existe", "x", None),
            Err(HubError::NaoEncontrado(_))
        ));
        assert!(matches!(
            criar(d.path(), "../fora", "", "x", None),
            Err(HubError::CaminhoInvalido(_))
        ));
    }

    #[test]
    fn modelo_invalido_ou_inexistente() {
        let d = rpg();
        for m in ["../x.md", "notas.txt", ".x.md", "a/b.md"] {
            assert!(
                matches!(criar(d.path(), "R", "", "x", Some(m)), Err(HubError::CaminhoInvalido(_))),
                "deveria recusar o modelo {m:?}"
            );
        }
        assert!(matches!(
            criar(d.path(), "R", "", "x", Some("Nao Existe.md")),
            Err(HubError::NaoEncontrado(_))
        ));
        // nada foi criado com modelo ruim
        assert!(!d.path().join("R/x.md").exists());
    }

    #[test]
    fn lista_modelos() {
        let d = rpg();
        assert_eq!(
            listar_modelos(d.path(), "R").unwrap(),
            vec![Modelo { arquivo: "Encontro.md".into(), nome: "Encontro".into() }]
        );
        let vazio = tempfile::tempdir().unwrap();
        fs::create_dir(vazio.path().join("S")).unwrap();
        assert_eq!(listar_modelos(vazio.path(), "S").unwrap(), vec![]);
    }

    #[test]
    fn exemplo_tem_modelo() {
        let raiz = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().join("exemplo");
        let m = listar_modelos(&raiz, "RPG Teste").unwrap();
        assert!(m.iter().any(|m| m.arquivo == "Encontro.md"));
    }
}
