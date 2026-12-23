//! The Run, Stop and Build buttons: runs the project's own Tauri commands
//! (`tauri dev` and `tauri build`) and streams what they print to the
//! Build output panel.

use crate::clean_line::{clean, is_problem};
use crate::tools::dev_path;
use serde::Serialize;
use std::io::{BufRead, BufReader, Read};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

/// Which package manager the project uses, from its lockfile.
pub fn package_manager(root: &Path) -> &'static str {
    if root.join("pnpm-lock.yaml").exists() {
        "pnpm"
    } else if root.join("yarn.lock").exists() {
        "yarn"
    } else if root.join("bun.lockb").exists() || root.join("bun.lock").exists() {
        "bun"
    } else {
        "npm"
    }
}

/// The command for "run" (`tauri dev`) or "build" (`tauri build`).
pub fn tauri_command(root: &Path, task: &str) -> Vec<String> {
    let pm = package_manager(root);
    let mut args = vec![pm.to_string(), "run".into(), "tauri".into(), task.into()];
    if pm == "npm" {
        // npm needs `--` before arguments meant for the script itself.
        args = vec!["npm".into(), "run".into(), "tauri".into(), "--".into(), task.into()];
    }
    args
}

#[derive(Clone, Serialize)]
pub struct OutputLine {
    pub line: String,
    pub error: bool,
}

/// Starts a command and hands every line it prints to `on_line`, then
/// its exit code to `on_exit`. Kept apart from Tauri so it can be tested.
pub fn spawn_streaming(
    mut cmd: Command,
    on_line: impl Fn(OutputLine) + Send + Sync + 'static,
    on_exit: impl FnOnce(Option<i32>) + Send + 'static,
) -> std::io::Result<Arc<Mutex<Child>>> {
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped()).stdin(Stdio::null());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0); // so Stop can end the whole family of processes
    }
    let mut child = cmd.spawn()?;
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let on_line = Arc::new(on_line);

    let pipe = |reader: Option<Box<dyn Read + Send>>, error: bool, on_line: Arc<dyn Fn(OutputLine) + Send + Sync>| {
        std::thread::spawn(move || {
            if let Some(r) = reader {
                for line in BufReader::new(r).lines().map_while(Result::ok) {
                    on_line(OutputLine { line, error });
                }
            }
        })
    };
    let out = pipe(stdout.map(|s| Box::new(s) as Box<dyn Read + Send>), false, on_line.clone());
    let err = pipe(stderr.map(|s| Box::new(s) as Box<dyn Read + Send>), true, on_line);

    let child = Arc::new(Mutex::new(child));
    let watched = child.clone();
    std::thread::spawn(move || {
        let _ = out.join();
        let _ = err.join();
        let code = loop {
            if let Ok(mut c) = watched.lock() {
                if let Ok(Some(status)) = c.try_wait() {
                    break status.code();
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        };
        on_exit(code);
    });
    Ok(child)
}

/// Ends a running command and everything it started.
pub fn stop_child(child: &Arc<Mutex<Child>>) {
    if let Ok(mut c) = child.lock() {
        #[cfg(unix)]
        // SAFETY: killpg only sends a signal; the group id is our child's own
        // (set with process_group(0) when it started).
        unsafe {
            libc::killpg(c.id() as libc::pid_t, libc::SIGTERM);
        }
        let _ = c.kill();
    }
}

/// The one thing running right now (run or build), if any.
#[derive(Default)]
pub struct Runner {
    current: Mutex<Option<Arc<Mutex<Child>>>>,
}

pub fn start(app: AppHandle, runner: &Runner, root: &str, task: &str) -> Result<(), String> {
    crate::trust::require(root)?;
    let mut current = runner.current.lock().map_err(|e| e.to_string())?;
    if let Some(old) = current.take() {
        stop_child(&old);
    }
    let root_path = Path::new(root);
    if !root_path.join("package.json").exists() {
        return Err("This folder has no package.json, so Hyades doesn't know how to run it yet.".into());
    }
    let args = tauri_command(root_path, task);
    let mut cmd = Command::new(&args[0]);
    cmd.args(&args[1..]).current_dir(root).env("PATH", dev_path());

    let lines_app = app.clone();
    let child = spawn_streaming(
        cmd,
        move |raw| {
            let text = clean(&raw.line);
            let line = OutputLine { error: raw.error && is_problem(&text), line: text };
            lines_app.state::<crate::control::Control>().remember(&line);
            let _ = lines_app.emit("run-output", line);
        },
        move |code| {
            let _ = app.emit("run-exit", code);
        },
    )
    .map_err(|e| format!("Couldn't start {}: {e}", args.join(" ")))?;
    *current = Some(child);
    Ok(())
}

#[tauri::command]
pub fn run_app(app: AppHandle, runner: State<Runner>, root: String) -> Result<(), String> {
    start(app, &runner, &root, "dev")
}

#[tauri::command]
pub fn build_app(app: AppHandle, runner: State<Runner>, root: String) -> Result<(), String> {
    start(app, &runner, &root, "build")
}

pub fn stop(runner: &Runner) -> Result<(), String> {
    if let Some(child) = runner.current.lock().map_err(|e| e.to_string())?.take() {
        stop_child(&child);
    }
    Ok(())
}

#[tauri::command]
pub fn stop_app(runner: State<Runner>) -> Result<(), String> {
    stop(&runner)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::Duration;

    #[test]
    fn picks_the_package_manager_from_the_lockfile() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(package_manager(dir.path()), "npm");
        std::fs::write(dir.path().join("pnpm-lock.yaml"), "").unwrap();
        assert_eq!(package_manager(dir.path()), "pnpm");
    }

    #[test]
    fn runs_tauri_dev_through_the_projects_own_script() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(tauri_command(dir.path(), "dev"), ["npm", "run", "tauri", "--", "dev"]);
        std::fs::write(dir.path().join("yarn.lock"), "").unwrap();
        assert_eq!(tauri_command(dir.path(), "build"), ["yarn", "run", "tauri", "build"]);
    }

    #[test]
    fn streams_every_line_and_the_exit_code() {
        let (tx, rx) = mpsc::channel();
        let (done_tx, done_rx) = mpsc::channel();
        let mut cmd = Command::new("sh");
        cmd.args(["-c", "echo Compiling; echo oops >&2; exit 3"]);
        spawn_streaming(cmd, move |l| tx.send((l.line, l.error)).unwrap(), move |code| done_tx.send(code).unwrap()).unwrap();

        assert_eq!(done_rx.recv_timeout(Duration::from_secs(5)).unwrap(), Some(3));
        let mut lines: Vec<(String, bool)> = rx.try_iter().collect();
        lines.sort();
        assert_eq!(lines, [("Compiling".to_string(), false), ("oops".to_string(), true)]);
    }

    #[test]
    fn stop_ends_a_running_command() {
        let (done_tx, done_rx) = mpsc::channel();
        let mut cmd = Command::new("sh");
        cmd.args(["-c", "sleep 30"]);
        let child = spawn_streaming(cmd, |_| {}, move |code| done_tx.send(code).unwrap()).unwrap();
        stop_child(&child);
        assert!(done_rx.recv_timeout(Duration::from_secs(5)).is_ok());
    }
}
