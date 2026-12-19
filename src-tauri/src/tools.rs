//! Checks that the tools a Tauri project needs are installed.

use serde::Serialize;
use std::process::Command;

/// Which build tools were found on this computer.
#[derive(Serialize)]
pub struct ToolCheck {
    pub rust: bool,
    pub node: bool,
}

/// True when `program --version` runs and succeeds.
pub fn tool_found(program: &str) -> bool {
    Command::new(program)
        .arg("--version")
        .output()
        .map(|out| out.status.success())
        .unwrap_or(false)
}

/// Shown on the Welcome window: "Rust and Node found" or what's missing.
#[tauri::command]
pub fn check_tools() -> ToolCheck {
    ToolCheck {
        rust: tool_found("cargo"),
        node: tool_found("node"),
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
}
