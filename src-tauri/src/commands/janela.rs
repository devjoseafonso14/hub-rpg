//! Janelas do HUB: a principal, a mesa de som e a tela da live.
//!
//! Fechar a principal sem perder trabalho: o front avisa (`set_pending`) quando tem edição ou
//! layout não salvo. Aí o X não fecha: o Rust segura e manda o evento `hub://fechar`; o front
//! pergunta e, se o mestre confirmar, chama `close_app`. Fechar a principal fecha o app todo.

use crate::error::{HubError, HubResult};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::http::header::HeaderValue;
use tauri::utils::config::{Csp, CspDirectiveSources};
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

/// Quem pode abrir em `<iframe>` na live: só o VDO.Ninja e o servidor reserva dele (câmeras dos portraits).
/// O iframe não chega aos comandos do HUB porque a ACL do Tauri recusa origem remota: nenhuma
/// capability pode ganhar `remote.urls` (no Windows o script do Tauri entra também nos subquadros).
const FRAME_DA_LIVE: [&str; 2] = ["https://vdo.ninja", "https://backup.vdo.ninja"];

/// CSP da tela da live: o mesmo do `tauri.conf.json`, mais `https:` em `img-src` e `media-src`
/// (links de imagem e vídeo da internet). Só acrescenta em diretiva que já existe: sem ela o
/// navegador cai no `default-src 'self'`, que é fechado. Nada muda em `connect-src`, `script-src`...
/// Única exceção: cria `frame-src https://vdo.ninja https://backup.vdo.ninja` (portraits com câmera).
pub fn csp_da_live(csp: &str) -> String {
    let mut mapa: HashMap<String, CspDirectiveSources> = Csp::Policy(csp.to_string()).into();
    mapa.remove(""); // `;` sobrando no fim
    for (nome, fontes) in mapa.iter_mut() {
        let mut lista: Vec<String> = fontes.clone().into();
        lista.retain(|f| !f.is_empty()); // espaço duplo
        if matches!(nome.as_str(), "img-src" | "media-src") && !lista.iter().any(|f| f == "https:") {
            lista.push("https:".into());
        }
        *fontes = CspDirectiveSources::List(lista);
    }
    let frame = mapa.entry("frame-src".into()).or_insert_with(|| CspDirectiveSources::List(Vec::new()));
    let mut lista: Vec<String> = frame.clone().into();
    for site in FRAME_DA_LIVE {
        if !lista.iter().any(|f| f == site) {
            lista.push(site.into());
        }
    }
    *frame = CspDirectiveSources::List(lista);
    Csp::from(mapa).to_string()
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
    let mut builder = WebviewWindowBuilder::new(&app, &janela, url);
    if janela == "live" {
        // Só o builder da live ganha o handler (não confia na URL: toda janela abre o index.html).
        // Só a resposta HTML tem CSP; o resto passa igual. Vale no app servido pelo Tauri, não no Vite.
        builder = builder.on_web_resource_request(|_pedido, resposta| {
            if let Some(csp) = resposta.headers_mut().get_mut("Content-Security-Policy") {
                let nova = csp.to_str().ok().map(csp_da_live).and_then(|c| HeaderValue::from_str(&c).ok());
                if let Some(nova) = nova {
                    *csp = nova;
                }
            }
        });
    }
    builder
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

/// A principal abre escondida (`visible: false` no tauri.conf.json) e só aparece quando o front
/// avisa que a primeira tela está desenhada (`janela_pronta`), ou pela reserva de 4 s se o front falhar.
#[derive(Default)]
pub struct Mostrada(AtomicBool);

/// Janela configurada sem foco (`"focus": false`, como no app de teste): quem abriu o app cuida
/// de mostrar, então o HUB nunca a mostra sozinho. E só mostra uma vez.
pub fn deve_mostrar(foco_configurado: bool, ja_mostrou: bool) -> bool {
    foco_configurado && !ja_mostrou
}

pub fn mostrar_principal(app: &tauri::AppHandle) {
    let foco = app.config().app.windows.iter().find(|w| w.label == "main").map_or(true, |w| w.focus);
    let mostrada = &app.state::<Mostrada>().0;
    if !deve_mostrar(foco, mostrada.load(Ordering::SeqCst)) {
        return;
    }
    // marca só quando vai mostrar de fato (uma chamada ignorada não gasta a vez)
    if mostrada.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst).is_err() {
        return;
    }
    if let Some(janela) = app.get_webview_window("main") {
        let _ = janela.show();
        let _ = janela.set_focus();
    }
}

/// Reserva: se em 4 s o front não avisou, mostra mesmo assim. Roda uma vez e acaba.
pub fn reserva_de_mostrar(app: &tauri::AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(4));
        mostrar_principal(&app);
    });
}

/// O front da principal avisa que a primeira tela está desenhada. Outras janelas: nada.
#[tauri::command]
pub fn janela_pronta(janela: tauri::WebviewWindow) {
    if janela.label() == "main" {
        mostrar_principal(janela.app_handle());
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn so_mostra_com_foco_e_uma_vez() {
        assert!(deve_mostrar(true, false));
        assert!(!deve_mostrar(true, true));
        assert!(!deve_mostrar(false, false));
        assert!(!deve_mostrar(false, true));
    }
    use std::collections::BTreeMap;

    /// CSP como mapa diretiva → fontes (o parser pode mudar a ordem e os espaços).
    fn mapa(csp: &str) -> BTreeMap<String, Vec<String>> {
        csp.split(';')
            .map(str::trim)
            .filter(|d| !d.is_empty())
            .map(|d| {
                let mut t = d.split_whitespace().map(String::from);
                (t.next().unwrap(), t.collect())
            })
            .collect()
    }

    fn csp_do_config() -> String {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../../tauri.conf.json")).expect("tauri.conf.json");
        conf["app"]["security"]["csp"].as_str().expect("csp no tauri.conf.json").to_string()
    }

    #[test]
    fn csp_da_live_so_abre_imagem_video_e_camera() {
        let original = mapa(&csp_do_config());
        let mut live = mapa(&csp_da_live(&csp_do_config()));
        // a única diretiva nova: o iframe das câmeras (portraits), só o VDO.Ninja
        assert_eq!(live.remove("frame-src"), Some(vec!["https://vdo.ninja".to_string(), "https://backup.vdo.ninja".to_string()]));
        assert_eq!(original.keys().collect::<Vec<_>>(), live.keys().collect::<Vec<_>>());
        for (nome, fontes) in &original {
            let mut esperado = fontes.clone();
            if nome == "img-src" || nome == "media-src" {
                esperado.push("https:".into());
            }
            assert_eq!(&live[nome], &esperado, "{nome}");
        }
        for nome in ["connect-src", "script-src", "default-src"] {
            assert!(!live[nome].iter().any(|f| f.contains("https")), "{nome}");
        }
        assert!(!original.contains_key("frame-src"));
    }

    #[test]
    fn csp_da_live_so_cria_o_frame_src() {
        let live = mapa(&csp_da_live("default-src 'self'; script-src 'self';"));
        assert_eq!(live.len(), 3);
        assert_eq!(live["default-src"], vec!["'self'"]);
        assert_eq!(live["frame-src"], vec!["https://vdo.ninja", "https://backup.vdo.ninja"]);
        // aplicar duas vezes não repete
        let duas = mapa(&csp_da_live(&csp_da_live("img-src 'self'")));
        assert_eq!(duas["img-src"], vec!["'self'", "https:"]);
        assert_eq!(duas["frame-src"], vec!["https://vdo.ninja", "https://backup.vdo.ninja"]);
        // frame-src que já existe só ganha o VDO.Ninja
        assert_eq!(mapa(&csp_da_live("frame-src 'self'"))["frame-src"], vec!["'self'", "https://vdo.ninja", "https://backup.vdo.ninja"]);
    }
}
