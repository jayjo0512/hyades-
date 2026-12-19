//! Hyades: the Rust side of the app.

mod lsp;
mod project_files;
mod tools;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(lsp::Lsp::default())
        .invoke_handler(tauri::generate_handler![
            tools::check_tools,
            tools::install_rust_analyzer,
            project_files::list_dir,
            project_files::read_text_file,
            project_files::write_text_file,
            lsp::lsp_start,
            lsp::lsp_send,
            lsp::lsp_stop,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Hyades");
}
