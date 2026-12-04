//! `list_rpgs`: cada subpasta da raiz é um RPG.

use crate::error::{HubError, HubResult};
use crate::{sort, tree};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, PartialEq, Serialize)]
pub struct Rpg {
    /// Nome da pasta. É o identificador que vai nos outros comandos.
    pub pasta: String,
    /// Nome mostrado: o de `.hub/rpg.json` ou, sem ele, o da pasta.
    pub nome: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub descricao: Option<String>,
    /// Caminho relativo da imagem de capa dentro do RPG.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub capa: Option<String>,
    /// Nome de uma cor da paleta do front (`src/cores.js`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cor: Option<String>,
}

#[derive(Default, Deserialize)]
struct RpgJson {
    nome: Option<String>,
    descricao: Option<String>,
    capa: Option<String>,
    cor: Option<String>,
}

fn limpo(s: Option<String>) -> Option<String> {
    s.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

pub fn listar(raiz: &Path) -> HubResult<Vec<Rpg>> {
    let leitura =
        std::fs::read_dir(raiz).map_err(|_| HubError::Leitura(raiz.display().to_string()))?;
    let mut rpgs = Vec::new();
    for entrada in leitura.flatten() {
        let Ok(pasta) = entrada.file_name().into_string() else {
            continue;
        };
        let e_pasta = entrada
            .file_type()
            .is_ok_and(|t| t.is_dir() && !t.is_symlink());
        if !e_pasta || tree::ignorado(&pasta) {
            continue;
        }
        // rpg.json ausente ou quebrado: o RPG aparece mesmo assim, com o nome da pasta
        let info: RpgJson = std::fs::read_to_string(entrada.path().join(".hub").join("rpg.json"))
            .ok()
            .and_then(|t| serde_json::from_str(t.trim_start_matches('\u{feff}')).ok())
            .unwrap_or_default();
        rpgs.push(Rpg {
            nome: limpo(info.nome).unwrap_or_else(|| pasta.clone()),
            pasta,
            descricao: limpo(info.descricao),
            capa: limpo(info.capa),
            cor: limpo(info.cor),
        });
    }
    rpgs.sort_by(|a, b| sort::compara_nomes(&a.nome, &b.nome));
    Ok(rpgs)
}

#[tauri::command]
pub fn list_rpgs(app: tauri::AppHandle) -> HubResult<Vec<Rpg>> {
    listar(&super::raiz(&app)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn lista_o_exemplo() {
        let raiz = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("exemplo");
        let rpgs = listar(&raiz).unwrap();
        assert_eq!(rpgs.len(), 1);
        assert_eq!(rpgs[0].pasta, "RPG Teste");
        assert_eq!(rpgs[0].nome, "RPG Teste");
        assert_eq!(rpgs[0].capa.as_deref(), Some("midia/mapa.png"));
        assert!(rpgs[0].descricao.is_some());
    }

    #[test]
    fn so_subpastas_visiveis_e_ordenadas() {
        let dir = tempfile::tempdir().unwrap();
        let r = dir.path();
        fs::create_dir_all(r.join("Heróis")).unwrap();
        fs::create_dir_all(r.join("Campanha 2/.hub")).unwrap();
        fs::write(
            r.join("Campanha 2/.hub/rpg.json"),
            r#"{ "nome": "Campanha", "descricao": "  ", "cor": "roxo" }"#,
        )
        .unwrap();
        fs::create_dir_all(r.join("Quebrado/.hub")).unwrap();
        fs::write(r.join("Quebrado/.hub/rpg.json"), "{ isso não é json").unwrap();
        fs::create_dir_all(r.join(".oculta")).unwrap();
        fs::write(r.join("solto.md"), "").unwrap();
        fs::write(r.join("Thumbs.db"), "").unwrap();

        let rpgs = listar(r).unwrap();
        let nomes: Vec<_> = rpgs.iter().map(|x| (x.pasta.as_str(), x.nome.as_str())).collect();
        assert_eq!(
            nomes,
            vec![
                ("Campanha 2", "Campanha"),
                ("Heróis", "Heróis"),
                ("Quebrado", "Quebrado"),
            ]
        );
        assert_eq!(rpgs[0].descricao, None);
        assert_eq!(rpgs[0].cor.as_deref(), Some("roxo"));
    }
}
