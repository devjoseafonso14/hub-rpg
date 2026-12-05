//! Sites dentro do HUB: num painel (`painel-*`) ou numa janela separada (`site-*`). É a única parte
//! do HUB que usa a internet, e só quando o mestre abre um site.
//!
//! No painel, o site é um navegador de verdade por cima da janela (muitos sites proíbem `<iframe>`).
//! O front diz onde ele fica e esconde quando algo precisa aparecer na frente.
//!
//! O site fica isolado: o Tauri recusa comandos vindos de endereço de fora, ele não está em nenhuma
//! capability, e o protocolo `midia:` só atende as janelas do HUB.

use crate::error::{HubError, HubResult};
use serde::{Deserialize, Serialize};
use std::hash::{DefaultHasher, Hash, Hasher};
use tauri::webview::{NewWindowFeatures, NewWindowResponse, WebviewBuilder};
use tauri::{Emitter, LogicalPosition, LogicalSize, Manager, Rect, Url, WebviewUrl, WebviewWindowBuilder};
use webview2_com::CallDevToolsProtocolMethodCompletedHandler;
use windows_core::w;

const PREFIXO: &str = "painel-";
const EVENTO_ABA: &str = "hub://nova-aba";
const EVENTO_TITULO: &str = "hub://titulo-do-site";

/// Só site de verdade: `http(s)` e nunca os endereços internos do app (`tauri.localhost`...).
fn permitido(url: &Url) -> bool {
    let interno = url
        .host_str()
        .is_none_or(|h| h == "localhost" || h.ends_with(".localhost"));
    matches!(url.scheme(), "http" | "https") && !interno
}

pub(super) fn ler_url(url: &str) -> HubResult<Url> {
    Url::parse(url)
        .ok()
        .filter(permitido)
        .ok_or_else(|| HubError::CaminhoInvalido(url.to_string()))
}

fn pode_navegar(u: &Url) -> bool {
    permitido(u) || matches!(u.scheme(), "about" | "blob" | "data")
}

/// Janela simples do próprio WebView2.
fn nova_janela(u: Url) -> NewWindowResponse<tauri::Wry> {
    if permitido(&u) || u.scheme() == "about" {
        NewWindowResponse::Allow
    } else {
        NewWindowResponse::Deny
    }
}

/// Num painel: link que abre outra aba vira outro painel (quem abre é o front). Janelinha com
/// tamanho ou em branco (login com Google, por exemplo) continua janela, porque conversa com o site.
fn nova_aba(janela: &tauri::Window, id: &str, u: Url, jeito: &NewWindowFeatures) -> NewWindowResponse<tauri::Wry> {
    if jeito.size().is_some() || !permitido(&u) {
        return nova_janela(u);
    }
    let _ = janela.emit(EVENTO_ABA, Aviso { painel: id, texto: u.as_str() });
    NewWindowResponse::Deny
}

/// Aviso pro painel `painel`: endereço da aba nova ou título da página.
#[derive(Clone, Serialize)]
struct Aviso<'a> {
    painel: &'a str,
    texto: &'a str,
}

/// Modo escuro do próprio navegador: avisa que a pessoa prefere escuro e escurece quem não tem tema.
fn escurecer(site: &tauri::Webview, escuro: bool) -> tauri::Result<()> {
    site.with_webview(move |w| unsafe {
        let (media, auto) = if escuro {
            (
                w!(r#"{"features":[{"name":"prefers-color-scheme","value":"dark"}]}"#),
                w!(r#"{"enabled":true}"#),
            )
        } else {
            (w!(r#"{"features":[]}"#), w!("{}"))
        };
        let pronto = || CallDevToolsProtocolMethodCompletedHandler::create(Box::new(|_, _| Ok(())));
        if let Ok(w) = w.controller().CoreWebView2() {
            let _ = w.CallDevToolsProtocolMethod(w!("Emulation.setEmulatedMedia"), media, &pronto());
            let _ = w.CallDevToolsProtocolMethod(w!("Emulation.setAutoDarkModeOverride"), auto, &pronto());
        }
    })
}

/// Liga ou desliga o modo escuro nos sites abertos, em todas as janelas.
#[tauri::command]
pub async fn set_sites_dark(app: tauri::AppHandle, escuro: bool) {
    for (rotulo, site) in app.webviews() {
        if rotulo.starts_with(PREFIXO) || rotulo.starts_with("site-") {
            let _ = escurecer(&site, escuro);
        }
    }
}

// ---------- janela separada ----------

#[tauri::command]
pub async fn open_site(app: tauri::AppHandle, url: String, escuro: bool) -> HubResult<()> {
    let destino = ler_url(&url)?;
    let mut h = DefaultHasher::new();
    destino.as_str().hash(&mut h);
    let rotulo = format!("site-{:x}", h.finish());
    if let Some(aberta) = app.get_webview_window(&rotulo) {
        let _ = aberta.unminimize();
        let _ = aberta.set_focus();
        return Ok(());
    }
    WebviewWindowBuilder::new(&app, &rotulo, WebviewUrl::External(destino.clone()))
        .additional_browser_args(&super::janela::opcoes_webview(&app))
        .title(destino.host_str().unwrap_or("Site"))
        .inner_size(1200.0, 800.0)
        .disable_drag_drop_handler()
        .on_document_title_changed(|janela, titulo| {
            let _ = janela.set_title(&titulo);
        })
        .on_navigation(pode_navegar)
        .on_new_window(|u, _| nova_janela(u))
        .build()
        .and_then(|j| if escuro { escurecer(j.as_ref(), true) } else { Ok(()) })
        .map_err(|e| HubError::Leitura(format!("{url} ({e})")))
}

// ---------- dentro de um painel ----------

/// Onde o painel está na janela (pixels do CSS).
#[derive(Debug, Deserialize)]
pub struct Area {
    x: f64,
    y: f64,
    largura: f64,
    altura: f64,
}

impl Area {
    fn posicao(&self) -> LogicalPosition<f64> {
        LogicalPosition::new(self.x, self.y)
    }
    fn tamanho(&self) -> LogicalSize<f64> {
        LogicalSize::new(self.largura.max(1.0), self.altura.max(1.0))
    }
}

/// Navegador de um painel desta janela (nunca a tela do próprio HUB).
fn painel(janela: &tauri::Window, id: &str) -> HubResult<tauri::Webview> {
    let rotulo = format!("{PREFIXO}{id}");
    janela
        .webviews()
        .into_iter()
        .find(|w| w.label() == rotulo)
        .ok_or_else(|| HubError::NaoEncontrado(rotulo))
}

fn falhou(e: tauri::Error) -> HubError {
    HubError::Leitura(format!("site ({e})"))
}

#[tauri::command]
pub async fn open_site_panel(janela: tauri::Window, id: String, url: String, area: Area, escuro: bool) -> HubResult<()> {
    let destino = ler_url(&url)?;
    let (aba, titulo) = ((janela.clone(), id.clone()), (janela.clone(), id.clone()));
    let site = WebviewBuilder::new(format!("{PREFIXO}{id}"), WebviewUrl::External(destino))
        .additional_browser_args(&super::janela::opcoes_webview(janela.app_handle()))
        .disable_drag_drop_handler()
        .focused(false)
        .on_navigation(pode_navegar)
        .on_document_title_changed(move |_, t| {
            let _ = titulo.0.emit(EVENTO_TITULO, Aviso { painel: &titulo.1, texto: &t });
        })
        .on_new_window(move |u, jeito| nova_aba(&aba.0, &aba.1, u, &jeito));
    janela
        .add_child(site, area.posicao(), area.tamanho())
        .and_then(|s| if escuro { escurecer(&s, true) } else { Ok(()) })
        .map_err(falhou)
}

/// Com `area`, mostra ali; sem, esconde (o site continua rodando e tocando).
#[tauri::command]
pub async fn place_site_panel(janela: tauri::Window, id: String, area: Option<Area>) -> HubResult<()> {
    let site = painel(&janela, &id)?;
    match area {
        Some(a) => site
            .set_bounds(Rect { position: a.posicao().into(), size: a.tamanho().into() })
            .and_then(|_| site.show()),
        None => site.hide(),
    }
    .map_err(falhou)
}

#[tauri::command]
pub async fn navigate_site_panel(janela: tauri::Window, id: String, acao: String) -> HubResult<()> {
    let site = painel(&janela, &id)?;
    match acao.as_str() {
        "voltar" => site.eval("history.back()"),
        "avancar" => site.eval("history.forward()"),
        "recarregar" => site.reload(),
        _ => return Err(HubError::CaminhoInvalido(acao)),
    }
    .map_err(falhou)
}

#[tauri::command]
pub async fn close_site_panel(janela: tauri::Window, id: String) -> HubResult<()> {
    painel(&janela, &id)?.close().map_err(falhou)
}

/// Fecha todos desta janela (a tela do HUB recarregou e perdeu os painéis).
#[tauri::command]
pub async fn close_site_panels(janela: tauri::Window) {
    for site in janela.webviews() {
        if site.label().starts_with(PREFIXO) {
            let _ = site.close();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn so_abre_site_de_fora() {
        let ok = |u: &str| Url::parse(u).is_ok_and(|u| permitido(&u));
        assert!(ok("https://tabletopaudio.com/"));
        assert!(ok("https://app.roll20.net/sessions/new"));
        for ruim in [
            "http://tauri.localhost/",
            "http://midia.localhost/x",
            "http://localhost:1420/",
            "file:///C:/Windows/win.ini",
            "javascript:alert(1)",
            "data:text/html,x",
            "tabletopaudio.com",
        ] {
            assert!(!ok(ruim), "{ruim}");
        }
    }
}
