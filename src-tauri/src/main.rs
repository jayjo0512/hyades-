// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `Hyades --mcp` runs the MCP connector for Claude instead of the window.
    if std::env::args().any(|a| a == "--mcp") {
        hyades_lib::serve_mcp();
    } else {
        hyades_lib::run()
    }
}
