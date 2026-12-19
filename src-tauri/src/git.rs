//! The git steps behind the Tasks panel: which GitHub repo this is,
//! starting a branch for a task, and sending it for review.

use crate::tools::dev_command;

/// Runs git inside the project and returns what it printed.
fn git(root: &str, args: &[&str]) -> Result<String, String> {
    let out = dev_command("git")
        .current_dir(root)
        .args(args)
        .output()
        .map_err(|e| format!("Couldn't run git: {e}"))?;
    if out.status.success() {
        // Only trim the end: `git status` lines start with a meaningful space.
        Ok(String::from_utf8_lossy(&out.stdout).trim_end().to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

/// Branch names Hyades makes look like `12-window-too-small`. Anything
/// else is refused, so a task title can never sneak in a git option.
pub fn safe_branch(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 80
        && !name.starts_with('-')
        && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// "owner/repo" from a GitHub remote, https or ssh.
pub fn github_repo(remote: &str) -> Option<String> {
    let rest = remote
        .strip_prefix("https://github.com/")
        .or_else(|| remote.strip_prefix("git@github.com:"))
        .or_else(|| remote.strip_prefix("ssh://git@github.com/"))?;
    let rest = rest.trim_end_matches('/').trim_end_matches(".git");
    let mut parts = rest.split('/');
    let (owner, repo) = (parts.next()?, parts.next()?);
    if owner.is_empty() || repo.is_empty() || parts.next().is_some() {
        return None;
    }
    Some(format!("{owner}/{repo}"))
}

/// The project's GitHub repo, or nothing if it isn't on GitHub.
#[tauri::command]
pub fn git_github_repo(root: String) -> Option<String> {
    git(&root, &["remote", "get-url", "origin"]).ok().and_then(|url| github_repo(&url))
}

#[tauri::command]
pub fn git_current_branch(root: String) -> Result<String, String> {
    git(&root, &["rev-parse", "--abbrev-ref", "HEAD"])
}

/// "Start work": switch to the task's branch, making it if it's new.
#[tauri::command]
pub fn git_start_branch(root: String, name: String) -> Result<(), String> {
    if !safe_branch(&name) {
        return Err(format!("Not a safe branch name: {name}"));
    }
    if git(&root, &["switch", &name]).is_ok() {
        return Ok(());
    }
    git(&root, &["switch", "-c", &name]).map(|_| ())
}

#[derive(serde::Serialize, Debug, PartialEq)]
pub struct ChangedFile {
    pub path: String,
    /// "added", "modified", "deleted" or "renamed"
    pub status: String,
}

/// Reads `git status --porcelain` into a list of changed files.
pub fn parse_status(porcelain: &str) -> Vec<ChangedFile> {
    porcelain
        .lines()
        .filter(|l| l.len() > 3)
        .map(|l| {
            let code = &l[..2];
            let path = l[3..].rsplit(" -> ").next().unwrap_or(&l[3..]).trim_matches('"').to_string();
            let status = if code.contains('?') || code.contains('A') {
                "added"
            } else if code.contains('D') {
                "deleted"
            } else if code.contains('R') {
                "renamed"
            } else {
                "modified"
            };
            ChangedFile { path, status: status.into() }
        })
        .collect()
}

/// Every file changed since the last commit, new files included.
#[tauri::command]
pub fn git_changed_files(root: String) -> Result<Vec<ChangedFile>, String> {
    git(&root, &["status", "--porcelain", "--untracked-files=all"]).map(|s| parse_status(&s))
}

/// Saves all changes as one commit with the person's own words.
/// Returns false when there was nothing to commit.
#[tauri::command]
pub fn git_commit_all(root: String, message: String) -> Result<bool, String> {
    let message = message.trim();
    if message.is_empty() {
        return Err("Say what you changed first.".into());
    }
    if message.len() > 5000 {
        return Err("That message is too long for a commit.".into());
    }
    if git(&root, &["status", "--porcelain", "--untracked-files=all"])?.is_empty() {
        return Ok(false);
    }
    git(&root, &["add", "--all"])?;
    // The message is passed as one argument, never through a shell.
    git(&root, &["commit", "--quiet", "-m", message]).map(|_| true)
}

/// Does this file name look like it holds a secret (keys, passwords, tokens)?
pub fn looks_like_secret_name(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path).to_ascii_lowercase();
    let examples = [".example", ".sample", ".template", ".dist"];
    if name == ".env" || (name.starts_with(".env.") && !examples.iter().any(|e| name.ends_with(e))) {
        return true;
    }
    let exact = ["id_rsa", "id_dsa", "id_ecdsa", "id_ed25519", "credentials.json", "service-account.json", ".npmrc", ".netrc", ".pypirc"];
    let endings = [".pem", ".key", ".p12", ".pfx", ".keystore", ".jks", ".p8"];
    exact.contains(&name.as_str()) || endings.iter().any(|e| name.ends_with(e))
}

/// Does this text contain something shaped like a private key or an API token?
pub fn looks_like_secret_text(text: &str) -> bool {
    if text.contains("PRIVATE KEY-----") {
        return true;
    }
    // Well-known token shapes: GitHub, Slack, AWS, Stripe live keys, Anthropic, OpenAI.
    let prefixes = ["ghp_", "gho_", "ghs_", "github_pat_", "xoxb-", "xoxp-", "AKIA", "sk_live_", "sk-ant-", "sk-proj-"];
    text.split(|c: char| !(c.is_ascii_alphanumeric() || c == '_' || c == '-'))
        .any(|word| word.len() >= 20 && prefixes.iter().any(|p| word.starts_with(p)))
}

/// Changed files that look like secrets, so you can be asked before they're committed.
#[tauri::command]
pub fn git_secret_suspects(root: String) -> Result<Vec<String>, String> {
    let status = git(&root, &["status", "--porcelain", "--untracked-files=all"])?;
    Ok(parse_status(&status)
        .into_iter()
        .filter(|f| f.status != "deleted")
        .filter(|f| {
            looks_like_secret_name(&f.path)
                || std::fs::File::open(std::path::Path::new(&root).join(&f.path))
                    .and_then(|file| {
                        use std::io::Read;
                        let mut start = Vec::new();
                        file.take(256 * 1024).read_to_end(&mut start).map(|_| start)
                    })
                    .is_ok_and(|bytes| looks_like_secret_text(&String::from_utf8_lossy(&bytes)))
        })
        .map(|f| f.path)
        .collect())
}

/// The changes in one file since the last commit, as a unified diff.
/// New files show every line as added.
#[tauri::command]
pub fn git_file_diff(root: String, path: String) -> Result<String, String> {
    // Same rule as the editor: only files inside the project.
    let full = crate::project_files::inside_project(&root, &path)?;
    let rel = full
        .strip_prefix(std::fs::canonicalize(&root).map_err(|e| e.to_string())?)
        .map_err(|_| "That file is outside the project")?
        .to_string_lossy()
        .into_owned();
    let tracked = git(&root, &["ls-files", "--error-unmatch", "--", &rel]).is_ok();
    if tracked {
        return git(&root, &["diff", "HEAD", "--", &rel]);
    }
    // `git diff --no-index` exits with 1 when the files differ, which is the normal case here.
    let out = crate::tools::dev_command("git")
        .current_dir(&root)
        .args(["diff", "--no-index", "--", "/dev/null", &rel])
        .output()
        .map_err(|e| format!("Couldn't run git: {e}"))?;
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

/// "Send for review": push the branch. The app then opens GitHub's
/// pull request page for it in the browser.
#[tauri::command]
pub fn git_push_branch(root: String, name: String) -> Result<(), String> {
    if !safe_branch(&name) {
        return Err(format!("Not a safe branch name: {name}"));
    }
    git(&root, &["push", "-u", "origin", &name]).map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn repo() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().to_str().unwrap();
        for args in [
            vec!["init", "-q", "-b", "main"],
            vec!["config", "user.email", "test@example.com"],
            vec!["config", "user.name", "Test"],
            vec!["commit", "-q", "--allow-empty", "-m", "start"],
            vec!["remote", "add", "origin", "https://github.com/jayjo0512/hyades-demo.git"],
        ] {
            git(root, &args).unwrap();
        }
        dir
    }

    #[test]
    fn finds_the_github_repo_from_https_and_ssh() {
        assert_eq!(github_repo("https://github.com/jayjo0512/hyades-.git").as_deref(), Some("jayjo0512/hyades-"));
        assert_eq!(github_repo("git@github.com:tauri-apps/tauri.git").as_deref(), Some("tauri-apps/tauri"));
        assert_eq!(github_repo("https://gitlab.com/someone/thing"), None);
    }

    #[test]
    fn refuses_unsafe_branch_names() {
        assert!(safe_branch("12-window-too-small"));
        assert!(!safe_branch("--upload-pack=evil"));
        assert!(!safe_branch("main; rm -rf"));
        assert!(!safe_branch(""));
    }

    #[test]
    fn starts_a_branch_for_a_task_and_switches_back_to_it() {
        let dir = repo();
        let root = dir.path().to_str().unwrap().to_string();
        git_start_branch(root.clone(), "12-window-too-small".into()).unwrap();
        assert_eq!(git_current_branch(root.clone()).unwrap(), "12-window-too-small");
        git(&root, &["switch", "-q", "main"]).unwrap();
        git_start_branch(root.clone(), "12-window-too-small".into()).unwrap();
        assert_eq!(git_current_branch(root).unwrap(), "12-window-too-small");
    }

    #[test]
    fn lists_changed_new_and_deleted_files() {
        let list = parse_status(" M src/lib.rs\n?? src/new.rs\n D old.txt\nR  a.rs -> b.rs\n");
        let pairs: Vec<(&str, &str)> = list.iter().map(|c| (c.path.as_str(), c.status.as_str())).collect();
        assert_eq!(pairs, [("src/lib.rs", "modified"), ("src/new.rs", "added"), ("old.txt", "deleted"), ("b.rs", "renamed")]);
    }

    #[test]
    fn commits_every_change_with_the_persons_message() {
        let dir = repo();
        let root = dir.path().to_str().unwrap().to_string();
        std::fs::write(dir.path().join("notes.txt"), "hello").unwrap();
        assert_eq!(git_changed_files(root.clone()).unwrap().len(), 1);
        assert!(git_commit_all(root.clone(), "Add notes; \"quoted\" $(not run)".into()).unwrap());
        assert!(git_changed_files(root.clone()).unwrap().is_empty());
        assert_eq!(git(&root, &["log", "-1", "--format=%s"]).unwrap(), "Add notes; \"quoted\" $(not run)");
    }

    #[test]
    fn shows_added_and_removed_lines_in_a_changed_file() {
        let dir = repo();
        let root = dir.path().to_str().unwrap().to_string();
        std::fs::write(dir.path().join("a.txt"), "one\ntwo\n").unwrap();
        git_commit_all(root.clone(), "Add a".into()).unwrap();
        std::fs::write(dir.path().join("a.txt"), "one\nthree\n").unwrap();
        let diff = git_file_diff(root, "a.txt".into()).unwrap();
        assert!(diff.lines().any(|l| l == "-two") && diff.lines().any(|l| l == "+three"));
    }

    #[test]
    fn shows_every_line_of_a_new_file_as_added() {
        let dir = repo();
        let root = dir.path().to_str().unwrap().to_string();
        std::fs::write(dir.path().join("new.rs"), "fn main() {}\n").unwrap();
        assert!(git_file_diff(root, "new.rs".into()).unwrap().contains("+fn main() {}"));
    }

    #[test]
    fn wont_diff_files_outside_the_project() {
        let dir = repo();
        assert!(git_file_diff(dir.path().to_str().unwrap().into(), "../../etc/passwd".into()).is_err());
    }

    #[test]
    fn says_when_there_is_nothing_to_commit() {
        let dir = repo();
        let root = dir.path().to_str().unwrap().to_string();
        assert!(!git_commit_all(root, "Nothing".into()).unwrap());
    }

    #[test]
    fn needs_a_message_to_commit() {
        let dir = repo();
        assert!(git_commit_all(dir.path().to_str().unwrap().into(), "   ".into()).is_err());
    }

    #[test]
    fn reads_the_projects_github_repo() {
        let dir = repo();
        let root = dir.path().to_str().unwrap().to_string();
        assert_eq!(git_github_repo(root).as_deref(), Some("jayjo0512/hyades-demo"));
    }

    #[test]
    fn spots_file_names_that_usually_hold_secrets() {
        for name in [".env", "config/.env.local", "keys/server.pem", "id_ed25519", "AuthKey_ABC.p8", ".npmrc"] {
            assert!(looks_like_secret_name(name), "{name}");
        }
        for name in [".env.example", "src/lib.rs", "README.md", "env.ts"] {
            assert!(!looks_like_secret_name(name), "{name}");
        }
    }

    #[test]
    fn spots_keys_and_tokens_inside_files() {
        assert!(looks_like_secret_text("-----BEGIN OPENSSH PRIVATE KEY-----\nabc"));
        assert!(looks_like_secret_text("const token = \"ghp_abcdefghijklmnopqrstuvwxyz0123\";"));
        assert!(!looks_like_secret_text("const ghp = 'short'; // just code"));
    }

    #[test]
    fn lists_changed_files_that_look_like_secrets() {
        let dir = repo();
        let root = dir.path().to_str().unwrap().to_string();
        std::fs::write(dir.path().join(".env"), "API_KEY=1").unwrap();
        std::fs::write(dir.path().join("config.ts"), "export const key = 'sk-ant-abcdefghijklmnopqrstuvwxyz';").unwrap();
        std::fs::write(dir.path().join("main.rs"), "fn main() {}").unwrap();
        let mut found = git_secret_suspects(root).unwrap();
        found.sort();
        assert_eq!(found, [".env", "config.ts"]);
    }

    #[test]
    fn keeps_the_first_changed_files_name_whole() {
        let dir = repo();
        let root = dir.path().to_str().unwrap().to_string();
        std::fs::write(dir.path().join("lib.rs"), "one").unwrap();
        git(&root, &["add", "lib.rs"]).unwrap();
        git(&root, &["commit", "-q", "-m", "add lib"]).unwrap();
        std::fs::write(dir.path().join("lib.rs"), "two").unwrap();
        let changed = git_changed_files(root).unwrap();
        assert_eq!(changed[0].path, "lib.rs");
        assert_eq!(changed[0].status, "modified");
    }
}
