//! "Set up my Mac": installs the free tools a Tauri app needs, so nobody
//! has to hunt them down or open Terminal.
//!
//! - Apple's Command Line Tools: opens Apple's own installer window.
//! - Rust: runs the official rustup installer quietly (with rust-analyzer,
//!   so autocomplete works too).
//! - Node: downloads the official LTS installer from nodejs.org and opens it.
//!
//! Every command here is fixed text. Nothing typed by a person or read from a
//! project ever ends up in one.

use crate::tools::dev_command;
use serde_json::Value;

/// The official Rust installer, quiet, with autocomplete included.
const RUSTUP: &str = "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --component rust-analyzer";

/// From nodejs.org's release list: the newest LTS version and its Mac installer.
pub fn latest_lts_pkg(index: &Value) -> Option<(String, String)> {
    let release = index.as_array()?.iter().find(|r| r["lts"].is_string())?;
    let version = release["version"].as_str()?.to_string();
    if !version.starts_with('v') || !version[1..].chars().all(|c| c.is_ascii_digit() || c == '.') {
        return None; // only ever build a URL from a plain version like v22.12.0
    }
    let url = format!("https://nodejs.org/dist/{version}/node-{version}.pkg");
    Some((version, url))
}

fn run(program: &str, args: &[&str]) -> Result<String, String> {
    let out = dev_command(program).args(args).output().map_err(|e| format!("Couldn't run {program}: {e}"))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

fn install_xcode_tools() -> Result<(), String> {
    // Opens Apple's "install the command line developer tools?" window.
    // It says "already installed" as an error, which is fine.
    match run("xcode-select", &["--install"]) {
        Ok(_) => Ok(()),
        Err(e) if e.contains("already installed") => Ok(()),
        Err(e) => Err(format!("Couldn't open Apple's installer: {e}")),
    }
}

fn install_rust() -> Result<(), String> {
    run("sh", &["-c", RUSTUP]).map(|_| ()).map_err(|e| format!("Rust didn't install: {e}"))
}

fn install_node() -> Result<(), String> {
    let index = run("curl", &["-fsSL", "https://nodejs.org/dist/index.json"]).map_err(|e| format!("Couldn't reach nodejs.org: {e}"))?;
    let index: Value = serde_json::from_str(&index).map_err(|_| "nodejs.org sent something unexpected".to_string())?;
    let (version, url) = latest_lts_pkg(&index).ok_or("Couldn't find Node's latest LTS installer")?;
    let pkg = std::env::temp_dir().join(format!("node-{version}.pkg"));
    let pkg_path = pkg.to_string_lossy().into_owned();
    run("curl", &["-fsSL", "--proto", "=https", "-o", &pkg_path, &url]).map_err(|e| format!("Couldn't download Node: {e}"))?;
    // macOS Installer checks the package's signature and walks you through it.
    run("open", &[&pkg_path]).map(|_| ()).map_err(|e| format!("Couldn't open the Node installer: {e}"))
}

/// Installs one tool: "xcode", "rust" or "node".
#[tauri::command]
pub async fn install_tool(tool: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || match tool.as_str() {
        "xcode" if cfg!(target_os = "macos") => install_xcode_tools(),
        "node" if cfg!(target_os = "macos") => install_node(),
        "rust" => install_rust(),
        "xcode" | "node" => Err("This button only works on a Mac for now.".into()),
        other => Err(format!("Hyades doesn't know how to install {other}")),
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn picks_the_newest_lts_node_installer() {
        let index = json!([
            { "version": "v25.1.0", "lts": false },
            { "version": "v24.11.1", "lts": "Krypton" },
            { "version": "v22.21.0", "lts": "Jod" }
        ]);
        assert_eq!(latest_lts_pkg(&index), Some(("v24.11.1".into(), "https://nodejs.org/dist/v24.11.1/node-v24.11.1.pkg".into())));
    }

    #[test]
    fn refuses_a_node_version_that_isnt_a_plain_number() {
        let index = json!([{ "version": "v24.1.0/../../evil", "lts": "Krypton" }]);
        assert_eq!(latest_lts_pkg(&index), None);
    }

    #[test]
    fn says_so_when_theres_no_lts_release() {
        assert_eq!(latest_lts_pkg(&json!([{ "version": "v25.0.0", "lts": false }])), None);
        assert_eq!(latest_lts_pkg(&json!({ "not": "a list" })), None);
    }

    #[test]
    fn refuses_tools_it_doesnt_know() {
        let err = tauri::async_runtime::block_on(install_tool("photoshop".into())).unwrap_err();
        assert!(err.contains("doesn't know"));
    }
}
