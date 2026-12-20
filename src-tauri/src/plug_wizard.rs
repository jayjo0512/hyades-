//! "Add a tracker": plugs a task tracker into the Tasks panel without
//! hand-editing plugs.json.
//!
//! 1. Lists the connectors Claude's app already has on this Mac.
//! 2. Looks inside the one you pick: finds the tool that lists tasks, calls
//!    it, and guesses which fields are the number, the title and "done".
//! 3. You check the preview and press Add. Hyades writes plugs.json for you.

use crate::claude_connect::{claude_config_file, read_config};
use crate::mcp_plugs::{approve, approved_file, as_text, field, plugs_file, McpSession, PlugConfig, PlugInfo, TaskMapping};
use serde::Serialize;
use serde_json::{json, Map, Value};
use std::path::Path;

/// Most a tracker's connector may send back while Hyades looks inside.
const MAX_OUTPUT: u64 = 8 * 1024 * 1024;
/// Rows kept for the preview.
const SAMPLE: usize = 50;

/// A connector from Claude's settings that could be a tracker.
#[derive(Serialize, Debug, PartialEq)]
pub struct Candidate {
    pub name: String,
    /// What Hyades would run, shown before anything runs.
    pub command_line: String,
    /// Already in the Tasks panel.
    pub added: bool,
}

/// What Hyades found inside a connector.
#[derive(Serialize, Debug, Default)]
pub struct Scout {
    /// Tools that only read (nothing that creates, changes or deletes).
    pub tools: Vec<String>,
    /// The tool it used, if it found one that works.
    pub tool: Option<String>,
    /// Fields each task has, for the dropdowns.
    pub fields: Vec<String>,
    /// Hyades' best guess at the mapping.
    pub mapping: Option<TaskMapping>,
    /// The first tasks, flattened to text, for the preview.
    pub sample: Vec<Map<String, Value>>,
    /// How many items the tool sent back.
    pub total: usize,
    /// Why it couldn't find tasks, in plain words.
    pub problem: Option<String>,
}

/// A connector entry Hyades can start: it has a command (not a web address).
fn entry_command(entry: &Value) -> Option<(String, Vec<String>, Map<String, Value>)> {
    let command = entry.get("command")?.as_str()?.to_string();
    let args = entry.get("args").and_then(Value::as_array).map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default();
    let env = entry.get("env").and_then(Value::as_object).cloned().unwrap_or_default();
    Some((command, args, env))
}

/// The connectors in Claude's settings, minus Hyades itself.
pub fn candidates_from(config: &Value, added: &[String]) -> Vec<Candidate> {
    let Some(servers) = config.get("mcpServers").and_then(Value::as_object) else { return vec![] };
    servers
        .iter()
        .filter(|(name, _)| name.as_str() != "hyades")
        .filter_map(|(name, entry)| {
            let (command, args, _) = entry_command(entry)?;
            Some(Candidate {
                name: name.clone(),
                command_line: std::iter::once(command).chain(args).collect::<Vec<_>>().join(" "),
                added: added.contains(&slug(name)),
            })
        })
        .collect()
}

/// "My Tracker" → "my-tracker", for the plug's id.
pub fn slug(name: &str) -> String {
    let s: String = name.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' }).collect();
    s.split('-').filter(|p| !p.is_empty()).collect::<Vec<_>>().join("-")
}

const WRITE_WORDS: [&str; 12] = ["create", "add", "draft", "update", "delete", "remove", "write", "set", "move", "edit", "approve", "send"];
const TASK_WORDS: [&str; 8] = ["board", "task", "issue", "card", "ticket", "todo", "backlog", "item"];

fn needs_input(tool: &Value) -> bool {
    tool["inputSchema"]["required"].as_array().is_some_and(|r| !r.is_empty())
}

fn is_write_tool(name: &str) -> bool {
    let n = name.to_lowercase();
    WRITE_WORDS.iter().any(|w| n.split(|c: char| !c.is_ascii_alphanumeric()).any(|part| part == *w))
}

/// Read-only tools, best guess at the task list first.
pub fn rank_tools(tools: &[Value]) -> Vec<String> {
    let mut scored: Vec<(i32, String)> = tools
        .iter()
        .filter_map(|t| {
            let name = t["name"].as_str()?.to_string();
            if is_write_tool(&name) {
                return None;
            }
            let lower = name.to_lowercase();
            let about = t["description"].as_str().unwrap_or("").to_lowercase();
            let mut score = 0;
            score += TASK_WORDS.iter().filter(|w| lower.contains(*w)).count() as i32 * 3;
            score += TASK_WORDS.iter().filter(|w| about.contains(*w)).count() as i32;
            if ["list", "read", "get", "search", "all"].iter().any(|p| lower.starts_with(p)) {
                score += 1;
            }
            if needs_input(t) {
                score -= 5;
            }
            Some((score, name))
        })
        .collect();
    scored.sort_by(|a, b| b.0.cmp(&a.0));
    scored.into_iter().map(|(_, n)| n).collect()
}

/// Finds the biggest list of objects in an answer: (dotted path, the list).
pub fn find_list(answer: &Value) -> Option<(String, &Vec<Value>)> {
    fn walk<'a>(v: &'a Value, path: String, depth: u8, best: &mut Option<(String, &'a Vec<Value>)>) {
        match v {
            Value::Array(items) if items.iter().any(Value::is_object) => {
                if best.as_ref().is_none_or(|(_, b)| items.len() > b.len()) {
                    *best = Some((path, items));
                }
            }
            Value::Object(m) if depth < 3 => {
                for (k, child) in m {
                    let p = if path.is_empty() { k.clone() } else { format!("{path}.{k}") };
                    walk(child, p, depth + 1, best);
                }
            }
            _ => {}
        }
    }
    let mut best = None;
    walk(answer, String::new(), 0, &mut best);
    best
}

/// Each task's simple fields (text and numbers), flattened for the preview.
fn flat(item: &Value) -> Map<String, Value> {
    item.as_object()
        .map(|m| m.iter().filter_map(|(k, v)| as_text(v).map(|t| (k.clone(), Value::String(t)))).collect())
        .unwrap_or_default()
}

fn first_field(fields: &[String], wanted: &[&str]) -> Option<String> {
    wanted.iter().find_map(|w| fields.iter().find(|f| f.eq_ignore_ascii_case(w)).cloned())
}

const DONE_WORDS: [&str; 8] = ["done", "closed", "complete", "completed", "resolved", "archived", "shipped", "cancelled"];

/// Hyades' best guess at which fields are the number, the title and "done".
pub fn guess_mapping(list_path: &str, items: &[Value]) -> (Vec<String>, Option<TaskMapping>) {
    let mut fields: Vec<String> = Vec::new();
    for item in items.iter().take(SAMPLE) {
        for k in flat(item).keys() {
            if !fields.contains(k) {
                fields.push(k.clone());
            }
        }
    }
    let id = first_field(&fields, &["number", "id", "key", "num", "card", "ticket", "issue", "ref"]);
    let title = first_field(&fields, &["title", "name", "summary", "subject", "text", "description"]);
    let (Some(id), Some(title)) = (id.or_else(|| fields.first().cloned()), title) else { return (fields, None) };
    let skip_field = first_field(&fields, &["column", "status", "state", "stage", "lane"]).unwrap_or_default();
    let mut skip_values: Vec<String> = Vec::new();
    if !skip_field.is_empty() {
        for item in items {
            if let Some(v) = field(item, &skip_field).and_then(as_text) {
                if DONE_WORDS.contains(&v.to_lowercase().as_str()) && !skip_values.contains(&v) {
                    skip_values.push(v);
                }
            }
        }
    }
    let mapping = TaskMapping {
        list: list_path.to_string(),
        id,
        title,
        id_prefix: String::new(),
        id_width: 0,
        skip_field: if skip_values.is_empty() { String::new() } else { skip_field },
        skip_values,
    };
    (fields, Some(mapping))
}

/// Reads one tool's answer into a Scout (or says why it couldn't).
pub fn scout_answer(text: &str, scout: &mut Scout) {
    let Ok(answer) = serde_json::from_str::<Value>(text) else {
        scout.problem = Some("That tool answers in plain words, not a list Hyades can read. Try another one.".into());
        return;
    };
    let Some((path, items)) = find_list(&answer) else {
        scout.problem = Some("That tool didn't send back a list of tasks. Try another one.".into());
        return;
    };
    let (fields, mapping) = guess_mapping(&path, items);
    if mapping.is_none() {
        scout.problem = Some("Found a list, but couldn't tell which field is the title. Pick it below.".into());
    }
    scout.total = items.len();
    scout.sample = items.iter().take(SAMPLE).map(flat).collect();
    scout.fields = fields;
    scout.mapping = mapping.or_else(|| {
        Some(TaskMapping { list: path, id: String::new(), title: String::new(), id_prefix: String::new(), id_width: 0, skip_field: String::new(), skip_values: vec![] })
    });
}

fn claude_entry(name: &str) -> Result<(String, Vec<String>, Map<String, Value>), String> {
    let file = claude_config_file().ok_or("Couldn't find Claude's settings")?;
    let config = read_config(&file)?;
    config
        .get("mcpServers")
        .and_then(|s| s.get(name))
        .and_then(entry_command)
        .ok_or_else(|| format!("Claude doesn't have a connector called {name} on this Mac"))
}

/// Looks inside a connector. With `tool`, uses that tool instead of guessing.
pub fn scout(command: &str, args: &[String], env: &Map<String, Value>, tool: Option<String>) -> Result<Scout, String> {
    let mut session = McpSession::start(command, args, env, MAX_OUTPUT)?;
    let tools = session.tools()?;
    let ranked = rank_tools(&tools);
    let mut result = Scout { tools: ranked.clone(), ..Default::default() };
    let pick = tool.or_else(|| ranked.first().cloned());
    let Some(pick) = pick else {
        result.problem = Some("This connector doesn't have a tool that lists things.".into());
        return Ok(result);
    };
    if !ranked.contains(&pick) {
        return Err("Hyades only uses tools that read.".into());
    }
    result.tool = Some(pick.clone());
    match session.call(&pick, &json!({})) {
        Ok(text) => scout_answer(&text, &mut result),
        Err(e) => result.problem = Some(format!("{e}. Try another tool.")),
    }
    Ok(result)
}

/// Saves a plug into plugs.json, replacing one with the same id. Keeps the rest as-is.
pub fn save_plug(file: &Path, plug: &PlugConfig) -> Result<(), String> {
    let mut root: Value = std::fs::read_to_string(file).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_else(|| json!({ "plugs": [] }));
    if !root.get("plugs").is_some_and(Value::is_array) {
        root["plugs"] = json!([]);
    }
    let list = root["plugs"].as_array_mut().expect("just made sure");
    list.retain(|p| p["id"].as_str() != Some(plug.id.as_str()));
    list.push(serde_json::to_value(plug).map_err(|e| e.to_string())?);
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(file, serde_json::to_string_pretty(&root).unwrap_or_default()).map_err(|e| format!("Couldn't save the tracker: {e}"))
}

pub fn remove_plug(file: &Path, id: &str) -> Result<(), String> {
    let Some(mut root) = std::fs::read_to_string(file).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) else { return Ok(()) };
    if let Some(list) = root.get_mut("plugs").and_then(Value::as_array_mut) {
        list.retain(|p| p["id"].as_str() != Some(id));
    }
    std::fs::write(file, serde_json::to_string_pretty(&root).unwrap_or_default()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn tracker_candidates() -> Result<Vec<Candidate>, String> {
    let file = claude_config_file().ok_or("Couldn't find Claude's settings")?;
    let added: Vec<String> = crate::mcp_plugs::load_plugs().into_iter().map(|p| p.id).collect();
    Ok(candidates_from(&read_config(&file)?, &added))
}

#[tauri::command]
pub async fn scout_tracker(name: String, tool: Option<String>) -> Result<Scout, String> {
    let (command, args, env) = claude_entry(&name)?;
    tauri::async_runtime::spawn_blocking(move || scout(&command, &args, &env, tool)).await.map_err(|e| e.to_string())?
}

/// You pressed Add after seeing the command and the preview: save it and OK it.
#[tauri::command]
pub fn add_tracker(name: String, tool: String, tasks: TaskMapping) -> Result<PlugInfo, String> {
    let (command, args, env) = claude_entry(&name)?;
    if is_write_tool(&tool) {
        return Err("Hyades only uses tools that read.".into());
    }
    let plug = PlugConfig { id: slug(&name), name: name.clone(), command, args, env, tool, tool_args: Value::Null, tasks };
    save_plug(&plugs_file().ok_or("Can't find Hyades' settings folder")?, &plug)?;
    approve(&approved_file().ok_or("Can't find Hyades' settings folder")?, &plug)?;
    Ok(PlugInfo { id: plug.id, name })
}

#[tauri::command]
pub fn remove_tracker(id: String) -> Result<(), String> {
    remove_plug(&plugs_file().ok_or("Can't find Hyades' settings folder")?, &id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_claudes_connectors_but_not_hyades_or_web_ones() {
        let config = json!({ "mcpServers": {
            "hyades": { "command": "/Applications/Hyades.app/Contents/MacOS/hyades", "args": ["--mcp"] },
            "Cairn": { "command": "/usr/local/bin/cairn", "args": ["--mcp"] },
            "web": { "url": "https://example.com/mcp" }
        } });
        let list = candidates_from(&config, &["cairn".into()]);
        assert_eq!(list, [Candidate { name: "Cairn".into(), command_line: "/usr/local/bin/cairn --mcp".into(), added: true }]);
        assert!(candidates_from(&json!({}), &[]).is_empty());
    }

    #[test]
    fn picks_the_board_tool_and_never_a_write_tool() {
        let tools = vec![
            json!({ "name": "draft_card", "description": "Draft a new card on the board" }),
            json!({ "name": "read_decisions", "description": "Read the rules" }),
            json!({ "name": "read_board", "description": "Read the board's cards" }),
            json!({ "name": "delete_task" }),
        ];
        let ranked = rank_tools(&tools);
        assert_eq!(ranked.first().map(String::as_str), Some("read_board"));
        assert!(!ranked.iter().any(|t| t == "draft_card" || t == "delete_task"));
    }

    #[test]
    fn tools_that_need_input_rank_lower() {
        let tools = vec![json!({ "name": "get_issue", "inputSchema": { "required": ["id"] } }), json!({ "name": "list_issues" })];
        assert_eq!(rank_tools(&tools)[0], "list_issues");
    }

    #[test]
    fn guesses_number_title_and_done_from_a_board() {
        let answer = json!({ "board": "Hyades", "cards": [
            { "number": 170, "title": "Symlink fix", "column": "Done" },
            { "number": 175, "title": "Add a tracker", "column": "In progress", "tags": ["ui"] }
        ] });
        let mut scout = Scout::default();
        scout_answer(&answer.to_string(), &mut scout);
        let m = scout.mapping.unwrap();
        assert_eq!((m.list.as_str(), m.id.as_str(), m.title.as_str()), ("cards", "number", "title"));
        assert_eq!((m.skip_field.as_str(), m.skip_values.clone()), ("column", vec!["Done".to_string()]));
        assert_eq!(scout.total, 2);
        assert_eq!(scout.sample[1]["number"], "175");
        assert!(scout.problem.is_none());
    }

    #[test]
    fn finds_a_list_inside_a_nested_answer() {
        let answer = json!({ "data": { "issues": [{ "key": "HYD-7", "summary": "Tray icon" }] } });
        let (path, items) = find_list(&answer).unwrap();
        assert_eq!((path.as_str(), items.len()), ("data.issues", 1));
        let (_, m) = guess_mapping(&path, items);
        assert_eq!(m.unwrap().title, "summary");
    }

    #[test]
    fn explains_a_tool_that_answers_in_words() {
        let mut scout = Scout::default();
        scout_answer("Here are your tasks: buy milk", &mut scout);
        assert!(scout.problem.unwrap().contains("plain words"));
    }

    #[test]
    fn saves_a_plug_and_keeps_the_others() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("plugs.json");
        std::fs::write(&file, r#"{"plugs":[{"id":"other","name":"Other","command":"/x","tool":"t","tasks":{"id":"id","title":"t"}}]}"#).unwrap();
        let (_, m) = guess_mapping("cards", &[json!({ "number": 1, "title": "x" })]);
        let plug = PlugConfig { id: slug("My Cairn!"), name: "My Cairn!".into(), command: "/c".into(), args: vec![], env: Map::new(), tool: "read_board".into(), tool_args: Value::Null, tasks: m.unwrap() };
        save_plug(&file, &plug).unwrap();
        save_plug(&file, &plug).unwrap(); // saving twice doesn't make two
        let saved: Value = serde_json::from_str(&std::fs::read_to_string(&file).unwrap()).unwrap();
        let ids: Vec<&str> = saved["plugs"].as_array().unwrap().iter().map(|p| p["id"].as_str().unwrap()).collect();
        assert_eq!(ids, ["other", "my-cairn"]);
        remove_plug(&file, "my-cairn").unwrap();
        let saved: Value = serde_json::from_str(&std::fs::read_to_string(&file).unwrap()).unwrap();
        assert_eq!(saved["plugs"].as_array().unwrap().len(), 1);
    }

    /// A pretend tracker connector in sh: lists two tools, answers read_board.
    #[cfg(unix)]
    #[test]
    fn looks_inside_a_real_connector() {
        let script = r#"while read line; do
          case "$line" in
            *'"id":1'*) echo '{"jsonrpc":"2.0","id":1,"result":{"capabilities":{}}}' ;;
            *'"id":2'*) echo '{"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"draft_card"},{"name":"read_board","description":"cards on the board"}]}}' ;;
            *'"id":3'*) echo '{"jsonrpc":"2.0","id":3,"result":{"content":[{"type":"text","text":"{\"cards\":[{\"number\":5,\"title\":\"Hi\"}]}"}]}}' ;;
          esac
        done"#;
        let scout = scout("sh", &["-c".into(), script.into()], &Map::new(), None).unwrap();
        assert_eq!(scout.tool.as_deref(), Some("read_board"));
        assert_eq!(scout.tools, ["read_board"]);
        assert_eq!(scout.mapping.unwrap().id, "number");
    }
}
