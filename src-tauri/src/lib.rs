//! Hyades: the Rust side of the app.

mod claude_connect;
mod clean_line;
mod control;
mod git;
mod lsp;
mod mcp;
mod mcp_plugs;
mod menu;
mod new_project;
mod plug_wizard;
mod project_files;
mod run;
mod setup_mac;
mod tools;
mod trust;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(lsp::Lsp::default())
        .manage(run::Runner::default())
        .manage(control::Control::default())
        .setup(|app| {
            control::start(app.handle().clone());
            menu::install(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            tools::check_tools,
            tools::install_rust_analyzer,
            setup_mac::install_tool,
            new_project::create_project,
            new_project::clone_project,
            new_project::install_missing_packages,
            trust::project_trusted,
            trust::trust_project,
            project_files::list_dir,
            project_files::read_text_file,
            project_files::write_text_file,
            git::git_github_repo,
            git::git_current_branch,
            git::git_start_branch,
            git::git_push_branch,
            git::git_changed_files,
            git::git_commit_all,
            git::git_secret_suspects,
            git::git_file_diff,
            control::set_open_project,
            claude_connect::claude_status,
            claude_connect::connect_claude,
            claude_connect::disconnect_claude,
            mcp_plugs::list_mcp_plugs,
            mcp_plugs::mcp_plug_tasks,
            mcp_plugs::mcp_plug_needs_ok,
            mcp_plugs::approve_mcp_plug,
            plug_wizard::tracker_candidates,
            plug_wizard::scout_tracker,
            plug_wizard::add_tracker,
            plug_wizard::remove_tracker,
            run::run_app,
            run::build_app,
            run::stop_app,
            lsp::lsp_start,
            lsp::lsp_send,
            lsp::lsp_stop,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Hyades");
}

/// `Hyades --mcp`: the MCP connector Claude starts (see `mcp.rs`).
pub fn serve_mcp() {
    mcp::serve_stdio();
}
