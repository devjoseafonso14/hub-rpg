//! `get_tree`: árvore da sidebar de um RPG.

use crate::error::HubResult;
use crate::paths;
use crate::tree::{self, No};

#[tauri::command]
pub fn get_tree(app: tauri::AppHandle, rpg: String) -> HubResult<Vec<No>> {
    let pasta = paths::pasta_rpg(&super::raiz(&app)?, &rpg)?;
    tree::montar(&pasta)
}
