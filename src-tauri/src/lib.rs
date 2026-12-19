//! Hyades: the Rust side of the app.

mod project_files;
mod tools;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            tools::check_tools,
            project_files::list_dir,
            project_files::read_text_file,
            project_files::write_text_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Hyades");
}
