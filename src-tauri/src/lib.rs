//! Hyades: the Rust side of the app.
//! For now it only opens the window. Build, Run and the editor's
//! language tools will be added here in later PRs.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Hyades");
}
