//! `get_root` e `pick_root`: qual pasta de RPGs está em uso, e trocar por outra.

use crate::config::{self, Config};
use crate::error::{HubError, HubResult};
use tauri_plugin_dialog::DialogExt;

/// Pasta raiz em uso, ou `None` se nenhuma foi escolhida.
#[tauri::command]
pub fn get_root(app: tauri::AppHandle) -> Option<String> {
    config::root(&app).map(|path| path.display().to_string())
}

/// Abre o seletor de pasta do sistema e salva a escolha.
/// Devolve a pasta nova, ou `None` se a pessoa cancelou.
///
/// O seletor roda no Rust: o front nunca manda um caminho de pasta pra cá.
/// `async` porque o seletor bloqueia e não pode rodar na thread principal.
#[tauri::command]
pub async fn pick_root(app: tauri::AppHandle) -> HubResult<Option<String>> {
    let mut seletor = app
        .dialog()
        .file()
        .set_title("Escolha a pasta onde ficam seus RPGs");
    if let Some(atual) = config::root(&app) {
        seletor = seletor.set_directory(atual);
    }
    let Some(escolha) = seletor.blocking_pick_folder() else {
        return Ok(None);
    };
    let pasta = escolha
        .into_path()
        .map_err(|_| HubError::CaminhoInvalido("pasta escolhida".into()))?;
    if !pasta.is_dir() {
        return Err(HubError::NaoEncontrado(pasta.display().to_string()));
    }
    config::save(&app, &Config { root: Some(pasta.clone()) })?;
    crate::watcher::vigiar(&app); // passa a vigiar a pasta nova
    Ok(Some(pasta.display().to_string()))
}
