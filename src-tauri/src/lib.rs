mod commands;
mod config;
mod error;
mod frontmatter;
mod midia;
mod nomes;
mod paths;
mod sort;
mod tree;
mod watcher;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // só o Rust usa o seletor de pasta; o front não recebe permissão de diálogo
        .plugin(tauri_plugin_dialog::init())
        .manage(watcher::Vigia::default())
        .manage(commands::janela::Pendente::default())
        .manage(commands::janela::Mostrada::default())
        .manage(commands::baixar::Baixador::default())
        // fechar a janela com edição ou layout não salvo: o front pergunta antes
        // fechar a mesa no meio de um download cancela ele
        .on_window_event(|janela, evento| {
            commands::janela::ao_fechar(janela, evento);
            commands::baixar::ao_fechar(janela, evento);
        })
        // áudio e vídeo do RPG, aos pedaços (mesa de som e tela da live)
        .register_asynchronous_uri_scheme_protocol("midia", |ctx, pedido, resposta| {
            // sites abertos pelo HUB não leem arquivos do RPG
            if !["main", "mesa", "live"].contains(&ctx.webview_label()) {
                return resposta.respond(midia::negado());
            }
            let app = ctx.app_handle().clone();
            tauri::async_runtime::spawn_blocking(move || resposta.respond(midia::responder(&app, &pedido)));
        })
        .setup(|app| {
            watcher::vigiar(app.handle());
            // a principal abre escondida; se o front não avisar, aparece em 4 s
            commands::janela::reserva_de_mostrar(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::root::get_root,
            commands::root::pick_root,
            commands::rpgs::list_rpgs,
            commands::tree::get_tree,
            commands::file::read_file,
            commands::file::read_file_bytes,
            commands::layouts::list_layouts,
            commands::layouts::load_layout,
            commands::layouts::save_layout,
            commands::layouts::delete_layout,
            commands::moldes::list_moldes,
            commands::moldes::load_molde,
            commands::moldes::save_molde,
            commands::criar::list_templates,
            commands::criar::create_file,
            commands::editar::read_raw,
            commands::busca::read_texts,
            commands::busca::file_info,
            commands::busca::load_cache,
            commands::busca::save_cache,
            commands::editar::write_file,
            commands::editar::write_docx,
            commands::janela::set_pending,
            commands::janela::close_app,
            commands::janela::open_window,
            commands::janela::toggle_fullscreen,
            commands::janela::janela_pronta,
            commands::dados::load_data,
            commands::dados::save_data,
            commands::estado::load_estado,
            commands::estado::save_estado,
            commands::estado::list_estado_orfao,
            commands::estado::delete_estado_orfao,
            commands::pacote::export_rpg,
            commands::pacote::pick_import,
            commands::pacote::import_rpg,
            commands::pacote_ficha::export_ficha,
            commands::pacote_ficha::preview_ficha,
            commands::pacote_ficha::import_ficha,
            commands::pacote_ficha::cancel_ficha,
            commands::site::open_site,
            commands::site::set_sites_dark,
            commands::site::open_site_panel,
            commands::site::place_site_panel,
            commands::site::navigate_site_panel,
            commands::site::close_site_panel,
            commands::site::close_site_panels,
            commands::baixar::tem_ytdlp,
            commands::baixar::baixar_audio,
            commands::baixar::cancelar_download,
        ])
        .build(tauri::generate_context!())
        .expect("erro ao iniciar o HUB de RPG")
        .run(|app, evento| {
            // o app fechou: não deixa um download (yt-dlp) rodando nem a pasta temporária dele
            if let tauri::RunEvent::Exit = evento {
                use tauri::Manager;
                app.state::<commands::baixar::Baixador>().cancelar_e_esperar(std::time::Duration::from_secs(2));
            }
        });
}
