//! The Welcome window's "New Tauri project" and "Clone from GitHub" buttons.
//!
//! New: runs Tauri's official project maker (create-tauri-app, React +
//! TypeScript) with no questions, then installs its packages.
//! Clone: copies a GitHub repo down with git. Its packages wait until you've
//! said you trust the project, because installing them can run its code.
//!
//! Names and repos are checked letter by letter before they go anywhere
//! near a command, and they're always passed as single arguments, never
//! through a shell.

use crate::run::package_manager;
use crate::tools::dev_command;
use std::path::{Path, PathBuf};

/// Project names: lowercase letters, numbers and dashes, like `my-app`.
pub fn valid_name(name: &str) -> bool {
    let n = name.len();
    (1..=64).contains(&n)
        && name.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        && !name.starts_with('-')
        && !name.ends_with('-')
}

/// "owner/repo", "https://github.com/owner/repo(.git)" or "git@github.com:owner/repo.git"
/// → ("owner", "repo"). None for anything else.
pub fn parse_github(input: &str) -> Option<(String, String)> {
    let s = input.trim().trim_end_matches('/');
    let s = s
        .strip_prefix("https://github.com/")
        .or_else(|| s.strip_prefix("http://github.com/"))
        .or_else(|| s.strip_prefix("github.com/"))
        .or_else(|| s.strip_prefix("git@github.com:"))
        .unwrap_or(s);
    let s = s.strip_suffix(".git").unwrap_or(s);
    let (owner, repo) = s.split_once('/')?;
    let ok = |part: &str| {
        !part.is_empty()
            && part.len() <= 100
            && !part.starts_with('.')
            && !part.starts_with('-')
            && part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.')
    };
    (ok(owner) && ok(repo)).then(|| (owner.to_string(), repo.to_string()))
}

/// Where the new project will go. Refuses a folder that's already there.
fn target(parent: &str, name: &str) -> Result<PathBuf, String> {
    let parent = Path::new(parent);
    if !parent.is_dir() {
        return Err("That folder doesn't exist.".into());
    }
    let target = parent.join(name);
    if target.exists() {
        return Err(format!("There's already a folder called {name} there. Pick another name."));
    }
    Ok(target)
}

fn run_in(dir: &Path, program: &str, args: &[&str]) -> Result<(), String> {
    let out = dev_command(program).current_dir(dir).args(args).output().map_err(|e| format!("Couldn't run {program}: {e}"))?;
    if out.status.success() {
        Ok(())
    } else {
        let err = String::from_utf8_lossy(&out.stderr);
        let last: Vec<&str> = err.lines().rev().take(6).collect();
        Err(last.into_iter().rev().collect::<Vec<_>>().join("\n"))
    }
}

/// Installs the project's packages with whatever package manager it uses.
fn install_packages(project: &Path) -> Result<(), String> {
    if !project.join("package.json").exists() {
        return Ok(());
    }
    run_in(project, package_manager(project), &["install"]).map_err(|e| format!("Couldn't install the project's packages: {e}"))
}

pub fn create(parent: &str, name: &str) -> Result<PathBuf, String> {
    if !valid_name(name) {
        return Err("Use lowercase letters, numbers and dashes, like my-app.".into());
    }
    let target = target(parent, name)?;
    let identifier = format!("com.{}.app", name.replace('-', ""));
    run_in(
        Path::new(parent),
        "npm",
        &["create", "tauri-app@latest", name, "--", "--template", "react-ts", "--manager", "npm", "--identifier", &identifier, "--yes"],
    )
    .map_err(|e| format!("Tauri's project maker had a problem: {e}"))?;
    if !target.join("src-tauri").is_dir() {
        return Err("The project maker finished but didn't make a Tauri project.".into());
    }
    install_packages(&target)?;
    Ok(target)
}

pub fn clone(parent: &str, repo: &str) -> Result<PathBuf, String> {
    let (owner, name) = parse_github(repo).ok_or("That doesn't look like a GitHub repo. Try owner/repo or its github.com link.")?;
    let target = target(parent, &name)?;
    let url = format!("https://github.com/{owner}/{name}.git");
    let target_text = target.to_string_lossy().into_owned();
    run_in(Path::new(parent), "git", &["clone", "--", &url, &target_text])
        .map_err(|e| format!("Couldn't copy it from GitHub (is it public, and spelled right?): {e}"))?;
    Ok(target)
}

#[tauri::command]
pub async fn create_project(parent: String, name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = create(&parent, &name)?.to_string_lossy().into_owned();
        crate::trust::trust(&path)?; // you just made it, from Tauri's own starter
        Ok(path)
    })
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn clone_project(parent: String, repo: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || clone(&parent, &repo).map(|p| p.to_string_lossy().into_owned()))
        .await
        .map_err(|e| e.to_string())?
}

/// After you've said you trust a project: installs its packages if they aren't there yet.
#[tauri::command]
pub async fn install_missing_packages(root: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::trust::require(&root)?;
        let project = Path::new(&root);
        if project.join("node_modules").exists() {
            return Ok(());
        }
        install_packages(project)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_plain_project_names_only() {
        for good in ["my-app", "app2", "a"] {
            assert!(valid_name(good), "{good}");
        }
        for bad in ["", "My App", "-app", "app-", "../evil", "a;rm -rf", "ünicode", &"a".repeat(65)] {
            assert!(!valid_name(bad), "{bad}");
        }
    }

    #[test]
    fn understands_the_ways_people_write_a_github_repo() {
        let want = Some(("jayjo0512".to_string(), "hyades-".to_string()));
        for input in ["jayjo0512/hyades-", "https://github.com/jayjo0512/hyades-", "https://github.com/jayjo0512/hyades-.git", "github.com/jayjo0512/hyades-/", "git@github.com:jayjo0512/hyades-.git"] {
            assert_eq!(parse_github(input), want, "{input}");
        }
    }

    #[test]
    fn refuses_things_that_arent_github_repos() {
        for bad in ["https://evil.com/a/b", "just-a-name", "a/b/c", "--upload-pack=x/y", "../a/b", "a/b;rm", "owner/"] {
            assert_eq!(parse_github(bad), None, "{bad}");
        }
    }

    #[test]
    fn wont_make_a_project_on_top_of_an_existing_folder() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("taken")).unwrap();
        let err = create(dir.path().to_str().unwrap(), "taken").unwrap_err();
        assert!(err.contains("already a folder"), "{err}");
    }

    #[test]
    fn explains_a_bad_project_name() {
        let dir = tempfile::tempdir().unwrap();
        assert!(create(dir.path().to_str().unwrap(), "My App").unwrap_err().contains("lowercase"));
    }

    #[test]
    fn clones_a_repo_into_a_folder_named_after_it() {
        // A local stand-in for GitHub: clone() only ever builds github.com URLs,
        // so check the folder rule and the URL check here, and the real clone below.
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("hyades-")).unwrap();
        let err = clone(dir.path().to_str().unwrap(), "jayjo0512/hyades-").unwrap_err();
        assert!(err.contains("already a folder"), "{err}");
        assert!(clone(dir.path().to_str().unwrap(), "not a repo").unwrap_err().contains("doesn't look like"));
    }

    /// Needs the internet: `cargo test -- --ignored`
    #[test]
    #[ignore]
    fn makes_a_real_tauri_project_ready_to_run() {
        let dir = tempfile::tempdir().unwrap();
        let path = create(dir.path().to_str().unwrap(), "hello-tauri").unwrap();
        assert!(path.join("src-tauri/tauri.conf.json").exists());
        assert!(path.join("node_modules/@tauri-apps/cli").exists());
    }

    /// Needs the internet: `cargo test -- --ignored`
    #[test]
    #[ignore]
    fn clones_a_real_github_repo() {
        let dir = tempfile::tempdir().unwrap();
        let path = clone(dir.path().to_str().unwrap(), "https://github.com/tauri-apps/create-tauri-app").unwrap();
        assert!(path.ends_with("create-tauri-app"));
        assert!(path.join(".git").exists());
        assert!(!path.join("node_modules").exists(), "packages wait until the project is trusted");
    }
}
