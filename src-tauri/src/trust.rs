//! "Do you trust this project?"
//!
//! Running a project, or even just turning on autocomplete for it, runs code
//! that came with it. So nothing from a project runs until you've said you
//! trust it. Your answers are kept in a file on your own Mac, never in the
//! project, so a project can't vouch for itself.

use std::fs;
use std::path::{Path, PathBuf};

fn trusted_file() -> Result<PathBuf, String> {
    let dir = dirs::config_dir().ok_or("Couldn't find your settings folder.")?;
    Ok(dir.join("com.makawasystems.hyades").join("trusted-projects.json"))
}

/// The folder's real location, so a link or a "../" can't pass for another one.
fn real_path(root: &str) -> Result<String, String> {
    let path = fs::canonicalize(root).map_err(|e| format!("Project folder not found: {e}"))?;
    Ok(path.to_string_lossy().into_owned())
}

fn load(file: &Path) -> Vec<String> {
    fs::read_to_string(file).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

/// Anything unclear (no file, a broken file, a missing folder) counts as "no".
pub fn is_trusted_in(file: &Path, root: &str) -> bool {
    real_path(root).is_ok_and(|p| load(file).contains(&p))
}

pub fn trust_in(file: &Path, root: &str) -> Result<(), String> {
    let path = real_path(root)?;
    let mut list = load(file);
    if list.contains(&path) {
        return Ok(());
    }
    list.push(path);
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    fs::write(file, serde_json::to_string_pretty(&list).map_err(|e| e.to_string())?).map_err(|e| format!("Couldn't save your answer: {e}"))
}

pub fn trust(root: &str) -> Result<(), String> {
    trust_in(&trusted_file()?, root)
}

/// Every place that runs a project's code calls this first.
pub fn require(root: &str) -> Result<(), String> {
    if project_trusted(root.to_string()) {
        Ok(())
    } else {
        Err("You haven't said you trust this project yet, so Hyades won't run anything from it.".into())
    }
}

#[tauri::command]
pub fn project_trusted(root: String) -> bool {
    trusted_file().is_ok_and(|f| is_trusted_in(&f, &root))
}

/// The "Yes, I trust it" button.
#[tauri::command]
pub fn trust_project(root: String) -> Result<(), String> {
    trust(&root)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_project_is_not_trusted_until_you_say_so() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("settings/trusted.json");
        let (mine, other) = (dir.path().join("mine"), dir.path().join("other"));
        fs::create_dir(&mine).unwrap();
        fs::create_dir(&other).unwrap();
        assert!(!is_trusted_in(&file, mine.to_str().unwrap()));
        trust_in(&file, mine.to_str().unwrap()).unwrap();
        assert!(is_trusted_in(&file, mine.to_str().unwrap()));
        assert!(!is_trusted_in(&file, other.to_str().unwrap()));
    }

    #[test]
    fn trusting_a_folder_does_not_trust_what_is_inside_or_above_it() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("trusted.json");
        let (mine, inside) = (dir.path().join("mine"), dir.path().join("mine/downloaded"));
        fs::create_dir_all(&inside).unwrap();
        trust_in(&file, mine.to_str().unwrap()).unwrap();
        assert!(!is_trusted_in(&file, inside.to_str().unwrap()));
        assert!(!is_trusted_in(&file, dir.path().to_str().unwrap()));
    }

    #[test]
    fn a_broken_list_or_a_missing_folder_means_no() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("trusted.json");
        fs::write(&file, "not json").unwrap();
        assert!(!is_trusted_in(&file, dir.path().to_str().unwrap()));
        assert!(!is_trusted_in(&file, "/no/such/folder"));
    }

    #[test]
    fn nothing_runs_from_a_project_you_have_not_trusted() {
        let dir = tempfile::tempdir().unwrap();
        assert!(require(dir.path().to_str().unwrap()).unwrap_err().contains("trust"));
    }
}
