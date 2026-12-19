//! Finds the developer tools a Tauri project needs (cargo, node, rust-analyzer).
//!
//! Mac apps opened from the Dock don't get the Terminal's PATH, so tools
//! installed by rustup or Homebrew would look missing. We add their usual
//! folders to PATH ourselves.

use serde::Serialize;
use std::process::Command;

/// The usual PATH plus where rustup and Homebrew put things.
pub fn dev_path() -> String {
    let mut dirs: Vec<String> = std::env::var("PATH")
        .unwrap_or_default()
        .split(':')
        .filter(|d| !d.is_empty())
        .map(String::from)
        .collect();
    if let Ok(home) = std::env::var("HOME") {
        dirs.push(format!("{home}/.cargo/bin"));
    }
    for extra in ["/opt/homebrew/bin", "/usr/local/bin"] {
        dirs.push(extra.to_string());
    }
    dirs.dedup();
    dirs.join(":")
}

/// A command for a developer tool, with the extended PATH.
pub fn dev_command(program: &str) -> Command {
    let mut cmd = Command::new(program);
    cmd.env("PATH", dev_path());
    cmd
}

/// True when `program --version` runs and succeeds.
pub fn tool_found(program: &str) -> bool {
    dev_command(program)
        .arg("--version")
        .output()
        .map(|out| out.status.success())
        .unwrap_or(false)
}

/// Which build tools were found on this computer.
#[derive(Serialize)]
pub struct ToolCheck {
    pub rust: bool,
    pub node: bool,
    pub rust_analyzer: bool,
    /// Apple's Command Line Tools (the compiler and linker Rust needs on a Mac).
    pub xcode: bool,
}

/// True when Apple's Command Line Tools are installed. Not a thing off the Mac.
pub fn xcode_tools_found() -> bool {
    if !cfg!(target_os = "macos") {
        return true;
    }
    Command::new("xcode-select").arg("-p").output().map(|o| o.status.success()).unwrap_or(false)
}

/// Shown on the Welcome window and the status bar.
#[tauri::command]
pub fn check_tools() -> ToolCheck {
    ToolCheck {
        rust: tool_found("cargo"),
        node: tool_found("node"),
        rust_analyzer: tool_found("rust-analyzer"),
        xcode: xcode_tools_found(),
    }
}

/// The "Install" button for autocomplete: `rustup component add rust-analyzer`.
#[tauri::command]
pub async fn install_rust_analyzer() -> Result<(), String> {
    let out = dev_command("rustup")
        .args(["component", "add", "rust-analyzer"])
        .output()
        .map_err(|e| format!("Couldn't run rustup: {e}"))?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).into_owned())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_tool_is_reported_missing() {
        assert!(!tool_found("hyades-no-such-program"));
    }

    #[test]
    fn installed_tool_is_reported_found() {
        // cargo is running these tests, so it must be installed.
        assert!(tool_found("cargo"));
    }

    #[test]
    fn path_includes_rustup_and_homebrew_folders() {
        let path = dev_path();
        assert!(path.contains(".cargo/bin"));
        assert!(path.contains("/opt/homebrew/bin"));
    }
}
