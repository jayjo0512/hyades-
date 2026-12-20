//! "Connect to Claude": one button that hooks Hyades' MCP connector into
//! the Claude desktop app, so nobody has to hand-edit a JSON file.
//!
//! It adds (or fixes) one entry, `hyades`, in Claude's
//! `claude_desktop_config.json` and leaves everything else in that file alone.
//! The old file is kept next to it as `claude_desktop_config.json.bak`.

use serde::Serialize;
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};

const ENTRY: &str = "hyades";

/// Where the Claude desktop app keeps its settings.
pub fn claude_config_file() -> Option<PathBuf> {
    Some(dirs::config_dir()?.join("Claude").join("claude_desktop_config.json"))
}

/// What the Settings window shows.
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum ClaudeStatus {
    /// Claude's app isn't on this Mac (its settings folder doesn't exist).
    NoClaude,
    NotConnected,
    Connected,
    /// Connected, but to a Hyades somewhere else (e.g. it was moved).
    NeedsFix,
}

/// How Claude should start this copy of Hyades.
pub fn our_entry(exe: &str) -> Value {
    json!({ "command": exe, "args": ["--mcp"] })
}

/// Looks at Claude's settings and says whether Hyades is hooked up.
pub fn status_of(config: &Value, exe: &str) -> ClaudeStatus {
    match config.get("mcpServers").and_then(|s| s.get(ENTRY)) {
        None => ClaudeStatus::NotConnected,
        Some(e) if *e == our_entry(exe) => ClaudeStatus::Connected,
        Some(_) => ClaudeStatus::NeedsFix,
    }
}

/// Claude's settings with Hyades added. Everything else stays as it was.
/// Refuses a file that isn't a JSON object, so nothing gets clobbered.
pub fn with_hyades(config: Value, exe: &str) -> Result<Value, String> {
    let mut root = match config {
        Value::Null => Map::new(),
        Value::Object(m) => m,
        _ => return Err("Claude's settings file isn't in a shape Hyades understands, so it was left alone.".into()),
    };
    let servers = root.entry("mcpServers").or_insert_with(|| json!({}));
    let Some(servers) = servers.as_object_mut() else {
        return Err("Claude's mcpServers setting isn't in a shape Hyades understands, so it was left alone.".into());
    };
    servers.insert(ENTRY.into(), our_entry(exe));
    Ok(Value::Object(root))
}

/// Claude's settings with Hyades taken out.
pub fn without_hyades(mut config: Value) -> Value {
    if let Some(servers) = config.get_mut("mcpServers").and_then(Value::as_object_mut) {
        servers.remove(ENTRY);
    }
    config
}

pub fn read_config(file: &Path) -> Result<Value, String> {
    match std::fs::read_to_string(file) {
        Ok(text) if text.trim().is_empty() => Ok(Value::Null),
        Ok(text) => serde_json::from_str(&text).map_err(|_| "Claude's settings file has a typo in it, so Hyades left it alone.".to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Value::Null),
        Err(e) => Err(format!("Couldn't read Claude's settings: {e}")),
    }
}

fn write_config(file: &Path, config: &Value) -> Result<(), String> {
    if file.exists() {
        let backup = file.with_extension("json.bak");
        std::fs::copy(file, &backup).map_err(|e| format!("Couldn't back up Claude's settings: {e}"))?;
    }
    let text = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    // Write next to it, then swap, so a crash never leaves half a file.
    let tmp = file.with_extension("json.hyades-tmp");
    std::fs::write(&tmp, text + "\n").map_err(|e| format!("Couldn't save Claude's settings: {e}"))?;
    std::fs::rename(&tmp, file).map_err(|e| format!("Couldn't save Claude's settings: {e}"))
}

fn this_exe() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| format!("Couldn't find Hyades itself: {e}"))?;
    Ok(exe.canonicalize().unwrap_or(exe).to_string_lossy().into_owned())
}

pub fn status_in(file: &Path, exe: &str) -> Result<ClaudeStatus, String> {
    if !file.parent().is_some_and(Path::exists) {
        return Ok(ClaudeStatus::NoClaude);
    }
    Ok(status_of(&read_config(file)?, exe))
}

pub fn connect_in(file: &Path, exe: &str) -> Result<(), String> {
    if !file.parent().is_some_and(Path::exists) {
        return Err("Claude's app isn't on this Mac yet. Install it from claude.ai/download, then press Connect again.".into());
    }
    write_config(file, &with_hyades(read_config(file)?, exe)?)
}

pub fn disconnect_in(file: &Path) -> Result<(), String> {
    let config = read_config(file)?;
    if config.is_null() {
        return Ok(());
    }
    write_config(file, &without_hyades(config))
}

fn config_file() -> Result<PathBuf, String> {
    claude_config_file().ok_or_else(|| "Couldn't find your settings folder.".to_string())
}

#[tauri::command]
pub fn claude_status() -> Result<ClaudeStatus, String> {
    status_in(&config_file()?, &this_exe()?)
}

#[tauri::command]
pub fn connect_claude() -> Result<(), String> {
    connect_in(&config_file()?, &this_exe()?)
}

#[tauri::command]
pub fn disconnect_claude() -> Result<(), String> {
    disconnect_in(&config_file()?)
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXE: &str = "/Applications/Hyades.app/Contents/MacOS/hyades";

    #[test]
    fn adds_hyades_and_keeps_other_connectors() {
        let before = json!({ "mcpServers": { "cairn": { "command": "/x/cairn" } }, "theme": "dark" });
        let after = with_hyades(before, EXE).unwrap();
        assert_eq!(after["mcpServers"]["cairn"]["command"], "/x/cairn");
        assert_eq!(after["theme"], "dark");
        assert_eq!(after["mcpServers"]["hyades"], our_entry(EXE));
    }

    #[test]
    fn starts_a_fresh_settings_file_when_claude_has_none() {
        let after = with_hyades(Value::Null, EXE).unwrap();
        assert_eq!(status_of(&after, EXE), ClaudeStatus::Connected);
    }

    #[test]
    fn leaves_a_strange_settings_file_alone() {
        assert!(with_hyades(json!([1, 2]), EXE).is_err());
        assert!(with_hyades(json!({ "mcpServers": "oops" }), EXE).is_err());
    }

    #[test]
    fn notices_when_hyades_was_moved() {
        let config = with_hyades(Value::Null, "/Users/j/Downloads/Hyades.app/Contents/MacOS/hyades").unwrap();
        assert_eq!(status_of(&config, EXE), ClaudeStatus::NeedsFix);
        assert_eq!(status_of(&json!({}), EXE), ClaudeStatus::NotConnected);
    }

    #[test]
    fn disconnect_only_removes_hyades() {
        let config = with_hyades(json!({ "mcpServers": { "cairn": {} } }), EXE).unwrap();
        let after = without_hyades(config);
        assert!(after["mcpServers"].get("hyades").is_none());
        assert!(after["mcpServers"].get("cairn").is_some());
    }

    #[test]
    fn connect_writes_the_file_and_keeps_a_backup() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("claude_desktop_config.json");
        std::fs::write(&file, r#"{"mcpServers":{"cairn":{"command":"/x"}}}"#).unwrap();
        assert_eq!(status_in(&file, EXE).unwrap(), ClaudeStatus::NotConnected);
        connect_in(&file, EXE).unwrap();
        assert_eq!(status_in(&file, EXE).unwrap(), ClaudeStatus::Connected);
        assert!(dir.path().join("claude_desktop_config.json.bak").exists());
        disconnect_in(&file).unwrap();
        assert_eq!(status_in(&file, EXE).unwrap(), ClaudeStatus::NotConnected);
    }

    #[test]
    fn says_so_when_claude_isnt_installed() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("Claude").join("claude_desktop_config.json");
        assert_eq!(status_in(&file, EXE).unwrap(), ClaudeStatus::NoClaude);
        assert!(connect_in(&file, EXE).unwrap_err().contains("claude.ai/download"));
    }

    #[test]
    fn wont_touch_a_settings_file_with_a_typo() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("claude_desktop_config.json");
        std::fs::write(&file, "{ not json").unwrap();
        assert!(connect_in(&file, EXE).is_err());
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "{ not json");
    }
}
