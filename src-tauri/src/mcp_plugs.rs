//! MCP plugs: any task tracker that has an MCP connector can feed the
//! Tasks panel. Which ones you use is a private file on your own Mac
//! (`plugs.json` next to Hyades' settings), never part of a project or
//! this repo, so private trackers stay private.
//!
//! A plug says how to start the tracker's MCP connector, which tool lists
//! its tasks, and where the id and title are in that tool's answer.

use crate::tools::dev_path;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

#[derive(Deserialize, Serialize, Clone, Debug)]
pub struct PlugConfig {
    pub id: String,
    pub name: String,
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    /// The tool that lists tasks, and what to pass it.
    /// Extra settings the connector needs (e.g. a token), as Claude has them.
    #[serde(default, skip_serializing_if = "serde_json::Map::is_empty")]
    pub env: serde_json::Map<String, Value>,
    pub tool: String,
    #[serde(default)]
    pub tool_args: Value,
    pub tasks: TaskMapping,
}

/// Where the tasks are in the tool's answer (which must be JSON).
#[derive(Deserialize, Serialize, Clone, Debug)]
pub struct TaskMapping {
    /// Dotted path to the list, e.g. "cards" or "data.issues". Empty: the answer is the list.
    #[serde(default)]
    pub list: String,
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub id_prefix: String,
    /// Pad number ids with zeros to this width, e.g. 4 → 0012.
    #[serde(default)]
    pub id_width: usize,
    /// Leave out items where this field has one of these values, e.g. column: ["done"].
    #[serde(default)]
    pub skip_field: String,
    #[serde(default)]
    pub skip_values: Vec<String>,
}

/// Most a tracker's connector may send back in one go.
const MAX_OUTPUT: u64 = 8 * 1024 * 1024;

#[derive(Serialize, Debug, PartialEq)]
pub struct PlugTask {
    pub id: String,
    pub title: String,
}

#[derive(Serialize)]
pub struct PlugInfo {
    pub id: String,
    pub name: String,
}

pub fn plugs_file() -> Option<PathBuf> {
    Some(dirs::config_dir()?.join("com.makawasystems.hyades").join("plugs.json"))
}

/// Plugs whose command you've said OK to run, kept next to plugs.json.
pub fn approved_file() -> Option<PathBuf> {
    Some(dirs::config_dir()?.join("com.makawasystems.hyades").join("approved-plugs.json"))
}

/// What exactly a plug runs. If plugs.json changes the command, it needs a new OK.
pub fn fingerprint(plug: &PlugConfig) -> String {
    serde_json::to_string(&json!([plug.id, plug.command, plug.args])).unwrap_or_default()
}

/// The plug's command as one readable line, for the "OK to run?" question.
pub fn command_line(plug: &PlugConfig) -> String {
    std::iter::once(plug.command.as_str()).chain(plug.args.iter().map(String::as_str)).collect::<Vec<_>>().join(" ")
}

fn load_approved(file: &std::path::Path) -> Vec<String> {
    std::fs::read_to_string(file).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

pub fn is_approved(file: &std::path::Path, plug: &PlugConfig) -> bool {
    load_approved(file).contains(&fingerprint(plug))
}

pub fn approve(file: &std::path::Path, plug: &PlugConfig) -> Result<(), String> {
    let mut list = load_approved(file);
    let print = fingerprint(plug);
    if !list.contains(&print) {
        list.push(print);
    }
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(file, serde_json::to_string_pretty(&list).unwrap_or_default()).map_err(|e| e.to_string())
}

pub fn load_plugs() -> Vec<PlugConfig> {
    #[derive(Deserialize)]
    struct File {
        plugs: Vec<PlugConfig>,
    }
    plugs_file()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str::<File>(&t).ok())
        .map(|f| f.plugs)
        .unwrap_or_default()
}

pub fn field<'a>(v: &'a Value, dotted: &str) -> Option<&'a Value> {
    dotted.split('.').filter(|p| !p.is_empty()).try_fold(v, |cur, key| cur.get(key))
}

pub fn as_text(v: &Value) -> Option<String> {
    match v {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

/// Turns a tool's JSON answer into tasks, using the plug's mapping.
pub fn map_tasks(answer: &Value, m: &TaskMapping) -> Result<Vec<PlugTask>, String> {
    let list = field(answer, &m.list).and_then(Value::as_array).ok_or("Couldn't find the task list in the answer")?;
    Ok(list
        .iter()
        .filter(|item| {
            m.skip_field.is_empty()
                || !field(item, &m.skip_field).and_then(as_text).is_some_and(|v| m.skip_values.contains(&v))
        })
        .filter_map(|item| {
            let raw = field(item, &m.id).and_then(as_text)?;
            let id = match raw.parse::<u64>() {
                Ok(n) if m.id_width > 0 => format!("{:0width$}", n, width = m.id_width),
                _ => raw,
            };
            Some(PlugTask { id: format!("{}{}", m.id_prefix, id), title: field(item, &m.title).and_then(as_text)? })
        })
        .collect())
}

/// Starts an MCP connector, calls one tool, and returns its text answer.
pub fn call_tool(command: &str, args: &[String], env: &serde_json::Map<String, Value>, tool: &str, tool_args: &Value) -> Result<String, String> {
    McpSession::start(command, args, env, MAX_OUTPUT)?.call(tool, tool_args)
}

/// Same, but stops listening once the connector has sent `max_output` bytes.
#[cfg(test)]
pub fn call_tool_capped(command: &str, args: &[String], tool: &str, tool_args: &Value, max_output: u64) -> Result<String, String> {
    McpSession::start(command, args, &serde_json::Map::new(), max_output)?.call(tool, tool_args)
}

/// A running MCP connector Hyades is talking to. Stopped when dropped.
pub struct McpSession {
    child: std::process::Child,
    stdin: std::process::ChildStdin,
    rx: mpsc::Receiver<Value>,
    next_id: u64,
}

impl McpSession {
    /// Starts the connector and says hello.
    pub fn start(command: &str, args: &[String], env: &serde_json::Map<String, Value>, max_output: u64) -> Result<Self, String> {
        let mut cmd = Command::new(command);
        cmd.args(args).env("PATH", dev_path()).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        for (k, v) in env {
            if let Some(v) = v.as_str() {
                cmd.env(k, v);
            }
        }
        let mut child = cmd.spawn().map_err(|e| format!("Couldn't start {command}: {e}"))?;
        let stdin = child.stdin.take().ok_or("No stdin")?;
        let stdout = child.stdout.take().ok_or("No stdout")?;
        let (tx, rx) = mpsc::channel::<Value>();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout.take(max_output)).lines().map_while(Result::ok) {
                if let Ok(v) = serde_json::from_str::<Value>(&line) {
                    if tx.send(v).is_err() {
                        break;
                    }
                }
            }
        });
        let mut session = McpSession { child, stdin, rx, next_id: 1 };
        session.request("initialize", json!({
            "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": { "name": "hyades", "version": env!("CARGO_PKG_VERSION") } }))?;
        session.send(json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }))?;
        Ok(session)
    }

    fn send(&mut self, v: Value) -> Result<(), String> {
        writeln!(self.stdin, "{v}").and_then(|_| self.stdin.flush()).map_err(|e| e.to_string())
    }

    /// Sends one request and waits for its answer.
    pub fn request(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id;
        self.next_id += 1;
        self.send(json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }))?;
        loop {
            let v = self.rx.recv_timeout(Duration::from_secs(20)).map_err(|e| match e {
                mpsc::RecvTimeoutError::Timeout => "The tracker's connector didn't answer".to_string(),
                mpsc::RecvTimeoutError::Disconnected => "The tracker's connector stopped, or sent back too much".to_string(),
            })?;
            if v["id"] == id {
                if let Some(err) = v.get("error") {
                    return Err(format!("The tracker said: {}", err["message"].as_str().unwrap_or("error")));
                }
                return Ok(v["result"].clone());
            }
        }
    }

    /// The connector's tools, as it lists them.
    pub fn tools(&mut self) -> Result<Vec<Value>, String> {
        Ok(self.request("tools/list", json!({}))?["tools"].as_array().cloned().unwrap_or_default())
    }

    /// Calls one tool and returns its text answer.
    pub fn call(&mut self, tool: &str, tool_args: &Value) -> Result<String, String> {
        let result = self.request("tools/call", json!({ "name": tool, "arguments": tool_args }))?;
        let text: String = result["content"]
            .as_array()
            .map(|parts| parts.iter().filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join(""))
            .unwrap_or_default();
        if result["isError"].as_bool() == Some(true) {
            return Err(format!("The tracker said: {text}"));
        }
        Ok(text)
    }
}

impl Drop for McpSession {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// The MCP plugs set up on this Mac (names only; commands stay on the Rust side).
#[tauri::command]
pub fn list_mcp_plugs() -> Vec<PlugInfo> {
    load_plugs().into_iter().map(|p| PlugInfo { id: p.id, name: p.name }).collect()
}

fn find_plug(id: &str) -> Result<PlugConfig, String> {
    load_plugs().into_iter().find(|p| p.id == id).ok_or_else(|| "That plug isn't set up on this Mac".into())
}

/// The command a plug would run, if you haven't OK'd it yet (None once you have).
#[tauri::command]
pub fn mcp_plug_needs_ok(id: String) -> Result<Option<String>, String> {
    let plug = find_plug(&id)?;
    let file = approved_file().ok_or("Can't find Hyades' settings folder")?;
    Ok(if is_approved(&file, &plug) { None } else { Some(command_line(&plug)) })
}

/// You said OK: remember it so Hyades doesn't ask again for this exact command.
#[tauri::command]
pub fn approve_mcp_plug(id: String) -> Result<(), String> {
    let plug = find_plug(&id)?;
    approve(&approved_file().ok_or("Can't find Hyades' settings folder")?, &plug)
}

/// A plug's open tasks. Never runs a command you haven't OK'd.
#[tauri::command]
pub async fn mcp_plug_tasks(id: String) -> Result<Vec<PlugTask>, String> {
    let plug = find_plug(&id)?;
    if !approved_file().is_some_and(|f| is_approved(&f, &plug)) {
        return Err("Hyades needs your OK before it runs this plug's command".into());
    }
    let args = if plug.tool_args.is_null() { json!({}) } else { plug.tool_args.clone() };
    let text = tauri::async_runtime::spawn_blocking(move || call_tool(&plug.command, &plug.args, &plug.env, &plug.tool, &args).map(|t| (t, plug)))
        .await
        .map_err(|e| e.to_string())??;
    let (text, plug) = text;
    let answer: Value = serde_json::from_str(&text).map_err(|_| "The tracker's answer wasn't JSON".to_string())?;
    map_tasks(&answer, &plug.tasks)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn board_mapping() -> TaskMapping {
        TaskMapping {
            list: "cards".into(),
            id: "number".into(),
            title: "title".into(),
            id_prefix: "T-".into(),
            id_width: 4,
            skip_field: "column".into(),
            skip_values: vec!["done".into()],
        }
    }

    #[test]
    fn maps_a_trackers_answer_to_tasks_and_skips_done_ones() {
        let answer = json!({ "cards": [
            { "number": 12, "title": "Window too small", "column": "todo" },
            { "number": 13, "title": "Shipped thing", "column": "done" }
        ] });
        assert_eq!(map_tasks(&answer, &board_mapping()).unwrap(), [PlugTask { id: "T-0012".into(), title: "Window too small".into() }]);
    }

    #[test]
    fn finds_lists_inside_nested_answers() {
        let m = TaskMapping { list: "data.issues".into(), id: "key".into(), title: "summary".into(), id_prefix: String::new(), id_width: 0, skip_field: String::new(), skip_values: vec![] };
        let answer = json!({ "data": { "issues": [{ "key": "HYD-7", "summary": "Add tray icon" }] } });
        assert_eq!(map_tasks(&answer, &m).unwrap()[0].id, "HYD-7");
    }

    #[test]
    fn explains_when_the_list_isnt_there() {
        assert!(map_tasks(&json!({ "nope": [] }), &board_mapping()).is_err());
    }

    fn sample_plug(command: &str) -> PlugConfig {
        PlugConfig { id: "mine".into(), name: "Mine".into(), command: command.into(), args: vec!["--mcp".into()], env: Default::default(), tool: "read_board".into(), tool_args: Value::Null, tasks: board_mapping() }
    }

    #[test]
    fn asks_before_running_a_plug_and_remembers_the_ok() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("approved-plugs.json");
        let plug = sample_plug("/usr/local/bin/tracker");
        assert!(!is_approved(&file, &plug));
        approve(&file, &plug).unwrap();
        assert!(is_approved(&file, &plug));
        assert_eq!(command_line(&plug), "/usr/local/bin/tracker --mcp");
    }

    #[test]
    fn asks_again_when_a_plugs_command_changes() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("approved-plugs.json");
        approve(&file, &sample_plug("/usr/local/bin/tracker")).unwrap();
        assert!(!is_approved(&file, &sample_plug("/tmp/something-else")));
    }

    /// A pretend connector that floods out junk and never answers properly.
    #[cfg(unix)]
    #[test]
    fn stops_listening_when_a_connector_sends_too_much() {
        let script = "yes aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa | tr -d '\\n'";
        let started = std::time::Instant::now();
        let err = call_tool_capped("sh", &["-c".into(), script.into()], "read_board", &json!({}), 64 * 1024).unwrap_err();
        assert!(err.contains("too much"), "{err}");
        assert!(started.elapsed() < Duration::from_secs(10));
    }

    /// A tiny pretend MCP connector written in sh, answering by message id.
    #[cfg(unix)]
    #[test]
    fn calls_a_tool_on_a_real_mcp_connector() {
        let script = r#"while read line; do
          case "$line" in
            *'"id":1'*) echo '{"jsonrpc":"2.0","id":1,"result":{"capabilities":{}}}' ;;
            *'"id":2'*) echo '{"jsonrpc":"2.0","id":2,"result":{"content":[{"type":"text","text":"{\"cards\":[]}"}]}}' ;;
          esac
        done"#;
        let text = call_tool("sh", &["-c".into(), script.into()], &serde_json::Map::new(), "read_board", &json!({})).unwrap();
        assert_eq!(text, r#"{"cards":[]}"#);
    }
}
