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
        "efeitos" => Ok(("", "efeitos.json")),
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

pub(crate) const MAX_PADROES: usize = 100;
const MAX_PADRAO: usize = 200;
pub(crate) const MAX_EFEITOS_BYTES: usize = 32 * 1024;

/// Fase F: um padrão de efeito tem um `{campo}`, um `{n}` ou um `{dado}`, nenhuma outra chave e
/// alguma letra fixa (a mesma regra do `efeitos.js`).
pub(crate) fn padrao_ok(p: &str) -> bool {
    if p.trim().is_empty() || p.chars().count() > MAX_PADRAO {
        return false;
    }
    let campo = p.matches("{campo}").count();
    let valor = p.matches("{n}").count() + p.matches("{dado}").count();
    let fixo = p.replace("{campo}", "").replace("{n}", "").replace("{dado}", "");
    campo == 1 && valor == 1 && !fixo.contains(['{', '}']) && fixo.chars().any(char::is_alphabetic)
}

/// Confere o que tem formato conhecido antes de gravar (hoje: os padrões de efeito).
fn conferir(nome: &str, dados: &Value) -> HubResult<()> {
    if nome != "efeitos" {
        return Ok(());
    }
    let erro = |m: &str| HubError::Escrita(format!("efeitos.json ({m})"));
    let obj = dados.as_object().ok_or_else(|| erro("não é um objeto"))?;
    if obj.get("versao").and_then(Value::as_u64) != Some(1) || obj.keys().any(|k| k != "versao" && k != "padroes") {
        return Err(erro("formato"));
    }
    let padroes = obj.get("padroes").and_then(Value::as_array).ok_or_else(|| erro("padrões"))?;
    if padroes.len() > MAX_PADROES || !padroes.iter().all(|p| p.as_str().is_some_and(padrao_ok)) {
        return Err(erro("padrão inválido"));
    }
    if serde_json::to_string(dados).map(|s| s.len()).unwrap_or(usize::MAX) > MAX_EFEITOS_BYTES {
        return Err(erro("grande demais"));
    }
    Ok(())
}

pub fn gravar(raiz: &Path, rpg: &str, nome: &str, dados: &Value) -> HubResult<()> {
    let (sub, arquivo) = lugar(nome)?;
    conferir(nome, dados)?;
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
    fn grava_e_confere_efeitos() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir(d.path().join("R")).unwrap();
        assert_eq!(ler(d.path(), "R", "efeitos").unwrap(), None);
        let e = json!({ "versao": 1, "padroes": ["Aumenta {campo} em +{n}", "Aumenta o dano em +{dado} da {campo}"] });
        gravar(d.path(), "R", "efeitos", &e).unwrap();
        assert!(d.path().join("R/.hub/efeitos.json").is_file());
        assert_eq!(ler(d.path(), "R", "efeitos").unwrap(), Some(e));
        for ruim in [
            json!({ "versao": 1, "padroes": ["Aumenta em +{n}"] }),
            json!({ "versao": 1, "padroes": ["Aumenta {campo} em +"] }),
            json!({ "versao": 1, "padroes": ["{campo} {n}"] }),
            json!({ "versao": 1, "padroes": ["Aumenta {campo} {campo} em {n}"] }),
            json!({ "versao": 1, "padroes": ["Aumenta {campo} em {n} {x}"] }),
            json!({ "versao": 1, "padroes": [1] }),
            json!({ "versao": 2, "padroes": [] }),
            json!({ "versao": 1, "padroes": [], "x": 1 }),
            json!({ "versao": 1, "padroes": [format!("Aumenta {{campo}} em {{n}}{}", "a".repeat(200))] }),
            json!({ "versao": 1, "padroes": vec!["Aumenta {campo} em {n}"; 101] }),
        ] {
            assert!(gravar(d.path(), "R", "efeitos", &ruim).is_err(), "{ruim}");
        }
        // o que estava gravado não mudou
        assert_eq!(ler(d.path(), "R", "efeitos").unwrap().unwrap()["padroes"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn json_estragado_da_erro() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(d.path().join("R/.hub/som")).unwrap();
        std::fs::write(d.path().join("R/.hub/som/mesa.json"), "{ opa").unwrap();
        assert!(matches!(ler(d.path(), "R", "mesa"), Err(HubError::Leitura(_))));
    }
}
