//! Comandos que o front chama com `invoke()`. Cada um é uma casca fina:
//! pega a pasta raiz e chama a função testável do mesmo arquivo.

pub mod baixar;
pub mod busca;
pub mod criar;
pub mod dados;
pub mod editar;
pub mod estado;
pub mod janela;
pub mod file;
pub mod layouts;
pub mod moldes;
pub mod pacote;
pub mod pacote_ficha;
pub mod root;
pub mod rpgs;
pub mod site;
pub mod tree;

use crate::config;
use crate::error::{HubError, HubResult};
use std::path::PathBuf;

fn raiz(app: &tauri::AppHandle) -> HubResult<PathBuf> {
    config::root(app).ok_or(HubError::SemPasta)
}
