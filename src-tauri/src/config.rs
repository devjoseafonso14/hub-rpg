//! Pasta raiz dos RPGs.
//!
//! Fica em `<pasta de config do app>/config.json` (no Windows, `%APPDATA%\app.hubrpg\`),
//! fora do repo. Sem pasta escolhida, o modo dev usa `exemplo/`; o app instalado não usa nada
//! e a tela inicial pede pra escolher.

use crate::error::{HubError, HubResult};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Config {
    pub root: Option<PathBuf>,
}

fn config_file(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join("config.json"))
}

pub fn load(app: &AppHandle) -> Config {
    config_file(app)
        .and_then(|file| std::fs::read_to_string(file).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

pub fn save(app: &AppHandle, config: &Config) -> HubResult<()> {
    let file = config_file(app).ok_or_else(|| HubError::Escrita("config.json".into()))?;
    let erro = || HubError::Escrita(file.display().to_string());
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|_| erro())?;
    }
    let json = serde_json::to_string_pretty(config).map_err(|_| erro())?;
    std::fs::write(&file, json).map_err(|_| erro())
}

/// `exemplo/` do repo, só em modo dev.
fn example_root() -> Option<PathBuf> {
    if !cfg!(debug_assertions) {
        return None;
    }
    let repo = Path::new(env!("CARGO_MANIFEST_DIR")).parent()?;
    let exemplo = repo.join("exemplo");
    exemplo.is_dir().then_some(exemplo)
}

/// Pasta raiz em uso: a escolhida (se ainda existir) ou, em dev, o exemplo.
pub fn root(app: &AppHandle) -> Option<PathBuf> {
    load(app)
        .root
        .filter(|path| path.is_dir())
        .or_else(example_root)
}
