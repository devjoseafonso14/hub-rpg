//! Dados que o front guarda em cada RPG, dentro da `.hub/`:
//! - `mesa`: listas da mesa de som (`.hub/som/mesa.json`). Só marcações (volume, loop, início e
//!   fim); os arquivos de áudio não são alterados;
//! - `sites`: sites favoritos (`.hub/sites.json`);
//! - `portraits`: portraits com câmera da live e os arranjos deles (`.hub/portraits.json`);
//! - `rpg`: nome, descrição, capa, cor e o card da tela inicial (`.hub/rpg.json`). O front troca a
//!   cor e as informações do card (nome, descrição, sistema, mestre, jogadores), sempre juntando com o
//!   que já está no arquivo.

use crate::error::{HubError, HubResult};
use crate::paths;
use serde_json::Value;
use std::path::{Path, PathBuf};

/// (pasta dentro da `.hub`, arquivo)
fn lugar(nome: &str) -> HubResult<(&'static str, &'static str)> {
    match nome {
        "mesa" => Ok(("som", "mesa.json")),
        "sites" => Ok(("", "sites.json")),
        "portraits" => Ok(("", "portraits.json")),
        "rpg" => Ok(("", "rpg.json")),
        _ => Err(HubError::CaminhoInvalido(nome.to_string())),
    }
}

/// A pasta do arquivo (criando, se pedir), conferindo que não é atalho pra fora do RPG.
fn pasta(raiz: &Path, rpg: &str, sub: &str, criar: bool) -> HubResult<Option<PathBuf>> {
    let base = paths::pasta_rpg(raiz, rpg)?;
    let dir = base.join(".hub").join(sub);
    if criar {
        std::fs::create_dir_all(&dir).map_err(|_| HubError::Escrita(".hub".into()))?;
    } else if !dir.is_dir() {
        return Ok(None);
    }
    let real = dir.canonicalize().map_err(|_| HubError::Leitura(".hub".into()))?;
    if !real.starts_with(&base) {
        return Err(HubError::ForaDaRaiz(".hub".into()));
    }
    Ok(Some(real))
}

/// `None` = ainda não tem. Arquivo estragado dá erro (o front não grava por cima dele).
pub fn ler(raiz: &Path, rpg: &str, nome: &str) -> HubResult<Option<Value>> {
    let (sub, arquivo) = lugar(nome)?;
    let Some(dir) = pasta(raiz, rpg, sub, false)? else {
        return Ok(None);
    };
    let caminho = dir.join(arquivo);
    if !caminho.exists() {
        return Ok(None);
    }
    let texto = std::fs::read_to_string(&caminho).map_err(|_| HubError::Leitura(arquivo.into()))?;
    serde_json::from_str(texto.trim_start_matches('\u{feff}'))
        .map(Some)
        .map_err(|_| HubError::Leitura(format!("{arquivo} (JSON inválido)")))
}

pub fn gravar(raiz: &Path, rpg: &str, nome: &str, dados: &Value) -> HubResult<()> {
    let (sub, arquivo) = lugar(nome)?;
    let dir = pasta(raiz, rpg, sub, true)?.expect("criada acima");
    gravar_json(&dir, arquivo, dados)
}

/// Grava `dir/arquivo` por um temporário oculto (`.arquivo.tmp`, que o watcher ignora) e troca:
/// quem lê nunca pega o arquivo pela metade.
pub(crate) fn gravar_json(dir: &Path, arquivo: &str, dados: &Value) -> HubResult<()> {
    let erro = || HubError::Escrita(arquivo.into());
    let json = serde_json::to_string_pretty(dados).map_err(|_| erro())?;
    let tmp = dir.join(format!(".{arquivo}.tmp"));
    std::fs::write(&tmp, json).map_err(|_| erro())?;
    std::fs::rename(&tmp, dir.join(arquivo)).map_err(|_| {
        let _ = std::fs::remove_file(&tmp);
        erro()
    })
}

#[tauri::command]
pub fn load_data(app: tauri::AppHandle, rpg: String, nome: String) -> HubResult<Option<Value>> {
    ler(&super::raiz(&app)?, &rpg, &nome)
}

#[tauri::command]
pub fn save_data(app: tauri::AppHandle, rpg: String, nome: String, dados: Value) -> HubResult<()> {
    gravar(&super::raiz(&app)?, &rpg, &nome, &dados)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn grava_e_le() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir(d.path().join("R")).unwrap();
        assert_eq!(ler(d.path(), "R", "mesa").unwrap(), None);
        let mesa = json!({ "versao": 1, "listas": [{ "nome": "Cidade" }] });
        gravar(d.path(), "R", "mesa", &mesa).unwrap();
        gravar(d.path(), "R", "sites", &json!([])).unwrap();
        assert!(d.path().join("R/.hub/som/mesa.json").is_file());
        assert!(d.path().join("R/.hub/sites.json").is_file());
        assert_eq!(ler(d.path(), "R", "mesa").unwrap(), Some(mesa));
        assert!(gravar(d.path(), "..", "mesa", &json!({})).is_err());
        assert!(gravar(d.path(), "R", "../x", &json!({})).is_err());
    }

    #[test]
    fn grava_e_le_portraits() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir(d.path().join("R")).unwrap();
        assert_eq!(ler(d.path(), "R", "portraits").unwrap(), None);
        let p = json!({ "versao": 1, "portraits": [], "arranjos": [], "atual": "Todos" });
        gravar(d.path(), "R", "portraits", &p).unwrap();
        assert!(d.path().join("R/.hub/portraits.json").is_file());
        assert_eq!(ler(d.path(), "R", "portraits").unwrap(), Some(p));
    }

    #[test]
    fn json_estragado_da_erro() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(d.path().join("R/.hub/som")).unwrap();
        std::fs::write(d.path().join("R/.hub/som/mesa.json"), "{ opa").unwrap();
        assert!(matches!(ler(d.path(), "R", "mesa"), Err(HubError::Leitura(_))));
    }
}
