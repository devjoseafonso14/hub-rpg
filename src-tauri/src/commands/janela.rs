//! Fechar a janela sem perder trabalho.
//!
//! O front avisa (`set_pending`) quando tem edição ou layout não salvo. Aí o X da janela
//! não fecha: o Rust segura e manda o evento `hub://fechar`; o front pergunta e, se o
//! mestre confirmar, chama `close_app`.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager, Window, WindowEvent};

pub const EVENTO_FECHAR: &str = "hub://fechar";

#[derive(Default)]
pub struct Pendente(AtomicBool);

pub fn ao_fechar(janela: &Window, evento: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = evento {
        if janela.state::<Pendente>().0.load(Ordering::SeqCst) {
            api.prevent_close();
            let _ = janela.emit(EVENTO_FECHAR, ());
        }
    }
}

#[tauri::command]
pub fn set_pending(pendente: tauri::State<Pendente>, valor: bool) {
    pendente.0.store(valor, Ordering::SeqCst);
}

#[tauri::command]
pub fn close_app(app: tauri::AppHandle) {
    app.state::<Pendente>().0.store(false, Ordering::SeqCst);
    app.exit(0);
}
