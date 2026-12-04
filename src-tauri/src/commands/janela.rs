//! Janelas do HUB: a principal, a mesa de som e a tela da live.
//!
//! Fechar a principal sem perder trabalho: o front avisa (`set_pending`) quando tem edição ou
//! layout não salvo. Aí o X não fecha: o Rust segura e manda o evento `hub://fechar`; o front
//! pergunta e, se o mestre confirmar, chama `close_app`. Fechar a principal fecha o app todo.

use crate::error::{HubError, HubResult};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder, Window, WindowEvent};

pub const EVENTO_FECHAR: &str = "hub://fechar";
pub const EVENTO_LIVE_FECHOU: &str = "hub://live-fechou";

#[derive(Default)]
pub struct Pendente(AtomicBool);

pub fn ao_fechar(janela: &Window, evento: &WindowEvent) {
    match (janela.label(), evento) {
        ("main", WindowEvent::CloseRequested { api, .. }) => {
            if janela.state::<Pendente>().0.load(Ordering::SeqCst) {
                api.prevent_close();
                let _ = janela.emit(EVENTO_FECHAR, ());
            }
        }
        ("main", WindowEvent::Destroyed) => janela.app_handle().exit(0),
        ("live", WindowEvent::Destroyed) => {
            let _ = janela.app_handle().emit(EVENTO_LIVE_FECHOU, ());
        }
        _ => {}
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

/// Opções do WebView2: as mesmas da janela principal (tauri.conf.json), senão a janela não abre.
/// `AudioServiceOutOfProcess` desligado: sem isso o som sai de um processo "neto" do HUB, e o
/// Windows não inclui ele quando o Discord/OBS captura o áudio do app (a live fica muda).
pub fn opcoes_webview(app: &tauri::AppHandle) -> String {
    let principal = app.config().app.windows.first();
    principal.and_then(|j| j.additional_browser_args.clone()).unwrap_or_default()
}

/// Abre a mesa de som ou a tela da live (ou traz pra frente, se já estiver aberta).
/// `async` de propósito: criar janela num comando comum trava o WebView2.
#[tauri::command]
pub async fn open_window(app: tauri::AppHandle, janela: String) -> HubResult<()> {
    let (titulo, largura, altura) = match janela.as_str() {
        "mesa" => ("HUB de RPG - Mesa de som", 1000.0, 720.0),
        "live" => ("HUB de RPG - Live", 1280.0, 720.0),
        _ => return Err(HubError::CaminhoInvalido(janela)),
    };
    if let Some(aberta) = app.get_window(&janela) {
        let _ = aberta.unminimize();
        let _ = aberta.set_focus();
        return Ok(());
    }
    let url = WebviewUrl::App(format!("index.html?janela={janela}").into());
    WebviewWindowBuilder::new(&app, &janela, url)
        .additional_browser_args(&opcoes_webview(&app))
        .title(titulo)
        .inner_size(largura, altura)
        .min_inner_size(480.0, 320.0)
        .disable_drag_drop_handler()
        .build()
        .map(|_| ())
        .map_err(|e| HubError::Leitura(format!("janela {janela} ({e})")))
}

/// Tela cheia da live (liga/desliga).
#[tauri::command]
pub async fn toggle_fullscreen(janela: tauri::WebviewWindow) {
    if janela.label() == "live" {
        let cheia = janela.is_fullscreen().unwrap_or(false);
        let _ = janela.set_fullscreen(!cheia);
    }
}
