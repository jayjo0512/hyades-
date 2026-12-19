//! The control line: lets Hyades' MCP connector (see `mcp.rs`) drive the
//! running app, so Claude can open files, press Run and read the output.
//!
//! It listens only on this Mac (127.0.0.1), on a random port, and every
//! request must carry a secret token. Port and token live in a file only
//! your user account can read.

use crate::project_files;
use crate::run::{self, OutputLine, Runner};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

const KEEP_LINES: usize = 500;
/// Biggest request body we accept. A whole saved file fits easily.
const MAX_BODY: usize = 8 * 1024 * 1024;
/// Biggest header block we accept. Real requests use a few hundred bytes.
const MAX_HEADERS: u64 = 16 * 1024;
/// A connection that goes quiet this long is dropped.
const IDLE_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10);

/// What the control line needs to know about the window.
#[derive(Default)]
pub struct Control {
    root: Mutex<Option<String>>,
    output: Mutex<VecDeque<String>>,
}

impl Control {
    /// Keeps the newest build output lines for `get_output`.
    pub fn remember(&self, line: &OutputLine) {
        if let Ok(mut out) = self.output.lock() {
            out.push_back(if line.error { format!("[error] {}", line.line) } else { line.line.clone() });
            while out.len() > KEEP_LINES {
                out.pop_front();
            }
        }
    }

    pub fn recent_output(&self, count: usize) -> String {
        let out = self.output.lock().map(|o| o.clone()).unwrap_or_default();
        let skip = out.len().saturating_sub(count);
        let lines: Vec<String> = out.into_iter().skip(skip).collect();
        if lines.is_empty() { "No build output yet.".into() } else { lines.join("\n") }
    }

    fn root(&self) -> Result<String, String> {
        self.root.lock().ok().and_then(|r| r.clone()).ok_or_else(|| "No project is open in Hyades.".into())
    }
}

/// The window tells us which project is open (or none).
#[tauri::command]
pub fn set_open_project(control: tauri::State<Control>, root: Option<String>) {
    if let Ok(mut r) = control.root.lock() {
        *r = root;
    }
}

/// Where the port and token are written. The MCP connector reads it.
pub fn connection_file() -> Option<PathBuf> {
    Some(dirs::config_dir()?.join("com.makawasystems.hyades").join("mcp-connection.json"))
}

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct Connection {
    pub port: u16,
    pub token: String,
}

fn new_token() -> String {
    let mut bytes = [0u8; 24];
    getrandom::fill(&mut bytes).expect("no randomness available");
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn write_connection_file(conn: &Connection) -> std::io::Result<()> {
    let Some(path) = connection_file() else { return Ok(()) };
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600); // readable by your account only
    }
    opts.open(&path)?.write_all(serde_json::to_string(conn).unwrap_or_default().as_bytes())
}

/// One tool call, as the MCP connector sends it.
#[derive(Deserialize)]
pub struct Call {
    pub tool: String,
    #[serde(default)]
    pub args: Value,
}

fn arg<'a>(args: &'a Value, name: &str) -> Result<&'a str, String> {
    args.get(name).and_then(Value::as_str).ok_or_else(|| format!("Missing \"{name}\""))
}

/// Does one tool call against the running app.
fn handle(app: &AppHandle, call: &Call) -> Result<String, String> {
    let control = app.state::<Control>();
    match call.tool.as_str() {
        "current_project" => control.root(),
        "list_files" => {
            let root = control.root()?;
            let dir = call.args.get("dir").and_then(Value::as_str).unwrap_or(&root).to_string();
            let entries = project_files::list(&root, &dir)?;
            Ok(entries.iter().map(|e| if e.is_dir { format!("{}/", e.path) } else { e.path.clone() }).collect::<Vec<_>>().join("\n"))
        }
        "read_file" => project_files::read_text_file(control.root()?, arg(&call.args, "path")?.into()),
        "write_file" => {
            let path = arg(&call.args, "path")?.to_string();
            project_files::write_text_file(control.root()?, path.clone(), arg(&call.args, "contents")?.into())?;
            let _ = app.emit("file-updated", &path);
            Ok(format!("Saved {path}"))
        }
        "open_file" => {
            let root = control.root()?;
            let path = project_files::inside_project(&root, arg(&call.args, "path")?)?;
            let _ = app.emit("open-file-request", path.to_string_lossy());
            Ok("Opened it in the editor.".into())
        }
        "run_app" | "build_app" => {
            let root = control.root()?;
            let task = if call.tool == "run_app" { "dev" } else { "build" };
            let _ = app.emit("run-started", task);
            run::start(app.clone(), &app.state::<Runner>(), &root, task)?;
            Ok(format!("Started `tauri {task}`. Use get_output to watch it."))
        }
        "stop_app" => {
            run::stop(&app.state::<Runner>())?;
            Ok("Stopped.".into())
        }
        "get_output" => {
            let count = call.args.get("lines").and_then(Value::as_u64).unwrap_or(80).min(KEEP_LINES as u64) as usize;
            Ok(control.recent_output(count))
        }
        other => Err(format!("Unknown tool: {other}")),
    }
}

/// Reads one small HTTP request: (token header, body).
/// Gives up on oversized headers or bodies instead of reading forever.
pub fn read_request(stream: &mut impl Read) -> Option<(Option<String>, String)> {
    let mut reader = BufReader::new(stream);
    let mut token = None;
    let mut length = 0usize;
    {
        let mut headers = (&mut reader).take(MAX_HEADERS);
        loop {
            let mut line = String::new();
            if headers.read_line(&mut line).ok()? == 0 || !line.ends_with('\n') {
                return None; // closed early, or the headers ran past the limit
            }
            let line = line.trim_end();
            if line.is_empty() {
                break;
            }
            if let Some((name, value)) = line.split_once(':') {
                match name.trim().to_ascii_lowercase().as_str() {
                    "x-hyades-token" => token = Some(value.trim().to_string()),
                    "content-length" => length = value.trim().parse().ok()?,
                    _ => {}
                }
            }
        }
    }
    if length > MAX_BODY {
        return None; // nothing we send is anywhere near this big
    }
    let mut body = vec![0; length];
    reader.read_exact(&mut body).ok()?;
    Some((token, String::from_utf8(body).ok()?))
}

fn respond(stream: &mut TcpStream, status: &str, body: &Value) {
    let text = body.to_string();
    let _ = write!(stream, "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{text}", text.len());
}

/// Same-length comparison that doesn't stop at the first different letter.
pub fn token_matches(given: Option<&str>, expected: &str) -> bool {
    let Some(given) = given else { return false };
    given.len() == expected.len() && given.bytes().zip(expected.bytes()).fold(0u8, |acc, (a, b)| acc | (a ^ b)) == 0
}

/// Starts the control line in the background when Hyades opens.
pub fn start(app: AppHandle) {
    let Ok(listener) = TcpListener::bind("127.0.0.1:0") else { return };
    let Ok(addr) = listener.local_addr() else { return };
    let conn = Connection { port: addr.port(), token: new_token() };
    if write_connection_file(&conn).is_err() {
        return;
    }
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let app = app.clone();
            let token = conn.token.clone();
            std::thread::spawn(move || {
                let mut stream = stream;
                // A slow or stuck client can't hold a thread open forever.
                let _ = stream.set_read_timeout(Some(IDLE_TIMEOUT));
                let _ = stream.set_write_timeout(Some(IDLE_TIMEOUT));
                let Some((given, body)) = read_request(&mut stream) else { return };
                if !token_matches(given.as_deref(), &token) {
                    return respond(&mut stream, "403 Forbidden", &json!({ "ok": false, "text": "Wrong token" }));
                }
                let reply = match serde_json::from_str::<Call>(&body) {
                    Ok(call) => match handle(&app, &call) {
                        Ok(text) => json!({ "ok": true, "text": text }),
                        Err(text) => json!({ "ok": false, "text": text }),
                    },
                    Err(e) => json!({ "ok": false, "text": format!("Bad request: {e}") }),
                };
                respond(&mut stream, "200 OK", &reply);
            });
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn reads_the_token_and_body_of_a_request() {
        let raw = "POST /call HTTP/1.1\r\nX-Hyades-Token: abc\r\nContent-Length: 17\r\n\r\n{\"tool\":\"ping\"} x";
        let (token, body) = read_request(&mut Cursor::new(raw)).unwrap();
        assert_eq!(token.as_deref(), Some("abc"));
        assert_eq!(body, "{\"tool\":\"ping\"} x");
    }

    #[test]
    fn refuses_a_body_bigger_than_the_limit() {
        let raw = format!("POST /call HTTP/1.1\r\nX-Hyades-Token: abc\r\nContent-Length: {}\r\n\r\n", MAX_BODY + 1);
        assert!(read_request(&mut Cursor::new(raw)).is_none());
    }

    #[test]
    fn refuses_headers_that_never_end() {
        let raw = format!("POST /call HTTP/1.1\r\nX-Junk: {}\r\n\r\n{{}}", "a".repeat(MAX_HEADERS as usize));
        assert!(read_request(&mut Cursor::new(raw)).is_none());
    }

    #[test]
    fn refuses_a_request_that_stops_in_the_middle() {
        let raw = "POST /call HTTP/1.1\r\nX-Hyades-Token: abc\r\nContent-Length: 50\r\n\r\n{\"tool\"";
        assert!(read_request(&mut Cursor::new(raw)).is_none());
    }

    #[test]
    fn only_the_exact_token_gets_in() {
        assert!(token_matches(Some("s3cret"), "s3cret"));
        assert!(!token_matches(Some("s3cres"), "s3cret"));
        assert!(!token_matches(Some("s3"), "s3cret"));
        assert!(!token_matches(None, "s3cret"));
    }

    #[test]
    fn keeps_the_newest_output_lines_and_marks_errors() {
        let c = Control::default();
        for i in 0..600 {
            c.remember(&OutputLine { line: format!("line {i}"), error: i == 599 });
        }
        let out = c.recent_output(2);
        assert_eq!(out, "line 598\n[error] line 599");
        assert_eq!(c.output.lock().unwrap().len(), KEEP_LINES);
    }

    #[test]
    fn tokens_are_long_and_different_each_time() {
        let (a, b) = (new_token(), new_token());
        assert_eq!(a.len(), 48);
        assert_ne!(a, b);
    }
}
