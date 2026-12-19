//! Hyades' MCP connector, so Claude (or any MCP app) can drive Hyades.
//!
//! Claude starts it as `Hyades --mcp`. It speaks MCP over stdin/stdout and
//! passes each tool call to the open Hyades window through the control line
//! (see `control.rs`). Hyades must be open for the tools to work.

use crate::control::{connection_file, Connection};
use serde_json::{json, Value};
use std::io::{BufRead, Read, Write};
use std::net::TcpStream;

/// Something that can carry out a tool call. The real one talks to the
/// Hyades window; tests use a stand-in.
pub trait Backend {
    fn call(&self, tool: &str, args: &Value) -> Result<String, String>;
}

/// The tools Claude sees, with what each one needs.
pub fn tools() -> Value {
    let path = json!({ "type": "object", "properties": { "path": { "type": "string", "description": "File path, inside the open project" } }, "required": ["path"] });
    let none = json!({ "type": "object", "properties": {} });
    json!([
        { "name": "current_project", "description": "The folder of the project open in Hyades.", "inputSchema": none },
        { "name": "list_files", "description": "List a folder in the open project (folders end with /). Leave dir out for the top folder.", "inputSchema": { "type": "object", "properties": { "dir": { "type": "string" } } } },
        { "name": "read_file", "description": "Read a text file from the open project.", "inputSchema": path },
        { "name": "write_file", "description": "Save a text file in the open project. The editor updates if the file is open.", "inputSchema": { "type": "object", "properties": { "path": { "type": "string" }, "contents": { "type": "string" } }, "required": ["path", "contents"] } },
        { "name": "open_file", "description": "Open a file in Hyades' editor so the person can see it.", "inputSchema": path },
        { "name": "run_app", "description": "Press Run: build and launch the project with `tauri dev`. Then read get_output.", "inputSchema": none },
        { "name": "build_app", "description": "Press Build: make a release with `tauri build`. Then read get_output.", "inputSchema": none },
        { "name": "stop_app", "description": "Press Stop: end the running app or build.", "inputSchema": none },
        { "name": "get_output", "description": "The newest lines of Build output, errors marked [error].", "inputSchema": { "type": "object", "properties": { "lines": { "type": "integer", "description": "How many lines (default 80, max 500)" } } } }
    ])
}

/// Answers one MCP message. `None` for notifications, which get no reply.
pub fn handle_message(msg: &Value, backend: &dyn Backend) -> Option<Value> {
    let id = msg.get("id")?.clone();
    let method = msg.get("method").and_then(Value::as_str).unwrap_or("");
    let result = match method {
        "initialize" => json!({
            "protocolVersion": msg["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "hyades", "version": env!("CARGO_PKG_VERSION") },
            "instructions": "Drives the Hyades app for Tauri projects. Hyades must be open with a project."
        }),
        "ping" => json!({}),
        "tools/list" => json!({ "tools": tools() }),
        "tools/call" => {
            let name = msg["params"]["name"].as_str().unwrap_or("");
            let args = msg["params"].get("arguments").cloned().unwrap_or(json!({}));
            let (text, is_error) = match backend.call(name, &args) {
                Ok(t) => (t, false),
                Err(t) => (t, true),
            };
            json!({ "content": [{ "type": "text", "text": text }], "isError": is_error })
        }
        _ => {
            return Some(json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": format!("Unknown method: {method}") } }));
        }
    };
    Some(json!({ "jsonrpc": "2.0", "id": id, "result": result }))
}

/// The real backend: sends the call to the open Hyades window.
pub struct HyadesWindow;

impl Backend for HyadesWindow {
    fn call(&self, tool: &str, args: &Value) -> Result<String, String> {
        let not_open = || "Hyades isn't open. Open Hyades and a project, then try again.".to_string();
        let path = connection_file().ok_or_else(not_open)?;
        let conn: Connection = serde_json::from_str(&std::fs::read_to_string(path).map_err(|_| not_open())?).map_err(|_| not_open())?;
        let mut stream = TcpStream::connect(("127.0.0.1", conn.port)).map_err(|_| not_open())?;
        let body = json!({ "tool": tool, "args": args }).to_string();
        write!(stream, "POST /call HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Hyades-Token: {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", conn.token, body.len())
            .map_err(|e| e.to_string())?;
        let mut reply = String::new();
        stream.read_to_string(&mut reply).map_err(|e| e.to_string())?;
        let json_part = reply.split_once("\r\n\r\n").map(|(_, b)| b).unwrap_or("");
        let v: Value = serde_json::from_str(json_part).map_err(|_| "Hyades sent back something unexpected.".to_string())?;
        let text = v["text"].as_str().unwrap_or("").to_string();
        if v["ok"].as_bool() == Some(true) { Ok(text) } else { Err(text) }
    }
}

/// `Hyades --mcp`: one JSON message per line in, one per line out.
pub fn serve_stdio() {
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines().map_while(Result::ok) {
        let Ok(msg) = serde_json::from_str::<Value>(&line) else { continue };
        if let Some(reply) = handle_message(&msg, &HyadesWindow) {
            let _ = writeln!(stdout, "{reply}");
            let _ = stdout.flush();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Fake;
    impl Backend for Fake {
        fn call(&self, tool: &str, args: &Value) -> Result<String, String> {
            match tool {
                "read_file" => Ok(format!("contents of {}", args["path"].as_str().unwrap())),
                _ => Err("No project is open in Hyades.".into()),
            }
        }
    }

    #[test]
    fn introduces_itself_with_tools() {
        let reply = handle_message(&json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": { "protocolVersion": "2025-06-18" } }), &Fake).unwrap();
        assert_eq!(reply["result"]["serverInfo"]["name"], "hyades");
        assert!(reply["result"]["capabilities"]["tools"].is_object());
    }

    #[test]
    fn lists_the_tools_claude_can_use() {
        let reply = handle_message(&json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }), &Fake).unwrap();
        let names: Vec<&str> = reply["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap()).collect();
        assert!(names.contains(&"run_app") && names.contains(&"get_output") && names.contains(&"open_file"));
    }

    #[test]
    fn passes_a_tool_call_through_and_returns_its_text() {
        let msg = json!({ "jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": { "name": "read_file", "arguments": { "path": "src/lib.rs" } } });
        let reply = handle_message(&msg, &Fake).unwrap();
        assert_eq!(reply["result"]["content"][0]["text"], "contents of src/lib.rs");
        assert_eq!(reply["result"]["isError"], false);
    }

    #[test]
    fn reports_tool_errors_as_errors() {
        let msg = json!({ "jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": { "name": "run_app" } });
        assert_eq!(handle_message(&msg, &Fake).unwrap()["result"]["isError"], true);
    }

    #[test]
    fn stays_quiet_for_notifications() {
        assert!(handle_message(&json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }), &Fake).is_none());
    }
}
