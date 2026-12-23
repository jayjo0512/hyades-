//! The bridge between the editor and rust-analyzer, which powers autocomplete.
//!
//! rust-analyzer is a "language server": it talks in JSON messages, each one
//! starting with a `Content-Length` header. The editor sends messages here,
//! we pass them to rust-analyzer, and its replies come back as `lsp-message`
//! events.

use crate::tools::dev_command;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Stdio};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};

/// The running rust-analyzer, if any.
#[derive(Default)]
pub struct Lsp {
    inner: Mutex<Option<Running>>,
}

struct Running {
    child: Child,
    stdin: ChildStdin,
    root: String,
}

/// Wraps a message in the header rust-analyzer expects.
pub fn frame(body: &str) -> Vec<u8> {
    format!("Content-Length: {}\r\n\r\n{}", body.len(), body).into_bytes()
}

/// Reads one framed message. `None` when the stream has ended.
pub fn read_message(reader: &mut impl BufRead) -> Option<String> {
    let mut length = None;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).ok()? == 0 {
            return None;
        }
        let line = line.trim_end();
        if line.is_empty() {
            break;
        }
        if let Some(n) = line.strip_prefix("Content-Length:") {
            length = n.trim().parse::<usize>().ok();
        }
    }
    let mut body = vec![0; length?];
    reader.read_exact(&mut body).ok()?;
    String::from_utf8(body).ok()
}

/// The editor doesn't know the project folder, so we fill it in on the
/// first ("initialize") message. That's how rust-analyzer finds Cargo.toml.
pub fn add_project_folder(message: &str, root: &str) -> String {
    let Ok(mut value) = serde_json::from_str::<Value>(message) else {
        return message.to_string();
    };
    if value["method"] == "initialize" {
        let uri = format!("file://{}", root);
        let name = root.rsplit('/').next().unwrap_or(root);
        value["params"]["rootUri"] = json!(uri);
        value["params"]["workspaceFolders"] = json!([{ "uri": uri, "name": name }]);
    }
    value.to_string()
}

/// Starts rust-analyzer for a project (or keeps the one already running).
#[tauri::command]
pub fn lsp_start(app: AppHandle, lsp: State<Lsp>, root: String) -> Result<(), String> {
    // rust-analyzer runs the project's build scripts, so this counts as running it.
    crate::trust::require(&root)?;
    let mut slot = lsp.inner.lock().map_err(|e| e.to_string())?;
    if let Some(running) = slot.as_mut() {
        if running.root == root && running.child.try_wait().ok().flatten().is_none() {
            return Ok(());
        }
        let _ = running.child.kill();
    }

    let mut child = dev_command("rust-analyzer")
        .current_dir(&root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Couldn't start rust-analyzer: {e}"))?;

    let stdin = child.stdin.take().ok_or("No stdin")?;
    let stdout = child.stdout.take().ok_or("No stdout")?;
    std::thread::spawn(move || {
        let mut reader = BufReader::new(stdout);
        while let Some(message) = read_message(&mut reader) {
            let _ = app.emit("lsp-message", message);
        }
        let _ = app.emit("lsp-closed", ());
    });

    *slot = Some(Running { child, stdin, root });
    Ok(())
}

/// Passes one message from the editor to rust-analyzer.
#[tauri::command]
pub fn lsp_send(lsp: State<Lsp>, message: String) -> Result<(), String> {
    let mut slot = lsp.inner.lock().map_err(|e| e.to_string())?;
    let running = slot.as_mut().ok_or("rust-analyzer isn't running")?;
    let message = add_project_folder(&message, &running.root);
    running.stdin.write_all(&frame(&message)).map_err(|e| e.to_string())?;
    running.stdin.flush().map_err(|e| e.to_string())
}

/// Stops rust-analyzer, e.g. when the project closes.
#[tauri::command]
pub fn lsp_stop(lsp: State<Lsp>) -> Result<(), String> {
    let mut slot = lsp.inner.lock().map_err(|e| e.to_string())?;
    if let Some(mut running) = slot.take() {
        let _ = running.child.kill();
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn frames_a_message_with_its_length() {
        assert_eq!(frame("{}"), b"Content-Length: 2\r\n\r\n{}".to_vec());
    }

    #[test]
    fn reads_messages_back_to_back() {
        let mut bytes = frame(r#"{"id":1}"#);
        bytes.extend(frame(r#"{"id":2}"#));
        let mut reader = Cursor::new(bytes);
        assert_eq!(read_message(&mut reader).as_deref(), Some(r#"{"id":1}"#));
        assert_eq!(read_message(&mut reader).as_deref(), Some(r#"{"id":2}"#));
        assert_eq!(read_message(&mut reader), None);
    }

    #[test]
    fn counts_length_in_bytes_not_letters() {
        let body = r#"{"text":"café ★"}"#;
        let mut reader = Cursor::new(frame(body));
        assert_eq!(read_message(&mut reader).as_deref(), Some(body));
    }

    #[test]
    fn tells_rust_analyzer_which_folder_is_the_project() {
        let init = r#"{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"rootUri":null}}"#;
        let out: Value = serde_json::from_str(&add_project_folder(init, "/Users/jay/demo")).unwrap();
        assert_eq!(out["params"]["rootUri"], "file:///Users/jay/demo");
        assert_eq!(out["params"]["workspaceFolders"][0]["name"], "demo");
    }

    #[test]
    fn leaves_other_messages_alone() {
        let msg = r#"{"jsonrpc":"2.0","method":"initialized","params":{}}"#;
        let out: Value = serde_json::from_str(&add_project_folder(msg, "/p")).unwrap();
        assert!(out["params"].get("rootUri").is_none());
    }

    /// Talks to a real rust-analyzer. Skipped when it isn't installed.
    #[test]
    fn rust_analyzer_answers_and_offers_autocomplete() {
        if !crate::tools::tool_found("rust-analyzer") {
            eprintln!("rust-analyzer not installed; skipping");
            return;
        }
        let project = env!("CARGO_MANIFEST_DIR");
        let mut child = dev_command("rust-analyzer")
            .current_dir(project)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let init = r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"processId":null,"rootUri":null,"capabilities":{}}}"#;
        let msg = add_project_folder(init, project);
        child.stdin.as_mut().unwrap().write_all(&frame(&msg)).unwrap();

        let mut reader = BufReader::new(child.stdout.take().unwrap());
        let reply: Value = loop {
            let m: Value = serde_json::from_str(&read_message(&mut reader).expect("no reply")).unwrap();
            if m["id"] == 1 {
                break m;
            }
        };
        let _ = child.kill();
        assert!(reply["result"]["capabilities"]["completionProvider"].is_object());
    }
}
