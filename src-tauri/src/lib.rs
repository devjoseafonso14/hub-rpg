mod commands;
mod config;
mod error;
mod frontmatter;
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
        // fechar a janela com edição ou layout não salvo: o front pergunta antes
        .on_window_event(commands::janela::ao_fechar)
        .setup(|app| {
            watcher::vigiar(app.handle());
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
            commands::criar::list_templates,
            commands::criar::create_file,
            commands::editar::read_raw,
            commands::busca::read_texts,
            commands::busca::file_info,
            commands::busca::load_cache,
            commands::busca::save_cache,
            commands::editar::write_file,
            commands::janela::set_pending,
            commands::janela::close_app,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o HUB de RPG");
}
