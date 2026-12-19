//! Reading and saving files inside the open project.
//!
//! Every path is checked to be inside the project folder, so the editor
//! can never read or write anywhere else on the Mac.

use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

/// Folders that are huge or generated, so the file list skips them.
const SKIPPED: [&str; 5] = ["node_modules", "target", ".git", "dist", ".DS_Store"];

#[derive(Serialize, Debug, PartialEq)]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

/// Resolves `path` and refuses anything outside `root`.
pub fn inside_project(root: &str, path: &str) -> Result<PathBuf, String> {
    let root = fs::canonicalize(root).map_err(|e| format!("Project folder not found: {e}"))?;
    let wanted = Path::new(path);
    let full = if wanted.is_absolute() { wanted.to_path_buf() } else { root.join(wanted) };
    // A file being created doesn't exist yet, so check its folder instead.
    let checked = match fs::canonicalize(&full) {
        Ok(p) => p,
        // A link whose target is missing would let a save create a file
        // wherever it points, even outside the project, so refuse it.
        Err(_) if fs::symlink_metadata(&full).is_ok() => {
            return Err("That file is a link to somewhere that doesn't exist, so Hyades won't save through it".into());
        }
        Err(_) => {
            let parent = full.parent().ok_or("Bad path")?;
            let name = full.file_name().ok_or("Bad path")?;
            fs::canonicalize(parent).map_err(|e| format!("Folder not found: {e}"))?.join(name)
        }
    };
    if checked.starts_with(&root) {
        Ok(checked)
    } else {
        Err("That file is outside the project".into())
    }
}

/// One folder's contents: folders first, then files, A to Z.
pub fn list(root: &str, dir: &str) -> Result<Vec<Entry>, String> {
    let dir = inside_project(root, dir)?;
    let mut entries: Vec<Entry> = fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .filter(|e| !SKIPPED.contains(&e.file_name().to_string_lossy().as_ref()))
        .map(|e| Entry {
            name: e.file_name().to_string_lossy().into_owned(),
            path: e.path().to_string_lossy().into_owned(),
            is_dir: e.file_type().map(|t| t.is_dir()).unwrap_or(false),
        })
        .collect();
    entries.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(entries)
}

#[tauri::command]
pub fn list_dir(root: String, dir: String) -> Result<Vec<Entry>, String> {
    list(&root, &dir)
}

#[tauri::command]
pub fn read_text_file(root: String, path: String) -> Result<String, String> {
    let path = inside_project(&root, &path)?;
    fs::read_to_string(path).map_err(|e| format!("Can't open that file: {e}"))
}

#[tauri::command]
pub fn write_text_file(root: String, path: String, contents: String) -> Result<(), String> {
    let path = inside_project(&root, &path)?;
    save_without_following_links(&path, &contents).map_err(|e| format!("Can't save that file: {e}"))
}

/// Writes the file, but refuses if its name has turned into a link since
/// we checked it, so nothing can slip in between the check and the save.
fn save_without_following_links(path: &Path, contents: &str) -> std::io::Result<()> {
    let mut opts = fs::OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.custom_flags(libc::O_NOFOLLOW);
    }
    opts.open(path)?.write_all(contents.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn project() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join("src")).unwrap();
        fs::create_dir(dir.path().join("node_modules")).unwrap();
        fs::write(dir.path().join("b.txt"), "b").unwrap();
        fs::write(dir.path().join("A.txt"), "a").unwrap();
        dir
    }

    #[test]
    fn lists_folders_first_then_files_a_to_z() {
        let p = project();
        let root = p.path().to_str().unwrap();
        let names: Vec<String> = list(root, root).unwrap().into_iter().map(|e| e.name).collect();
        assert_eq!(names, ["src", "A.txt", "b.txt"]);
    }

    #[test]
    fn skips_node_modules_and_build_folders() {
        let p = project();
        let root = p.path().to_str().unwrap();
        assert!(list(root, root).unwrap().iter().all(|e| e.name != "node_modules"));
    }

    #[test]
    fn saves_and_reopens_a_file() {
        let p = project();
        let root = p.path().to_str().unwrap().to_string();
        write_text_file(root.clone(), "src/new.rs".into(), "fn main() {}".into()).unwrap();
        assert_eq!(read_text_file(root, "src/new.rs".into()).unwrap(), "fn main() {}");
    }

    #[test]
    fn refuses_files_outside_the_project() {
        let p = project();
        let root = p.path().to_str().unwrap().to_string();
        assert!(read_text_file(root.clone(), "../../etc/passwd".into()).is_err());
        assert!(write_text_file(root, "/tmp/hyades-escape.txt".into(), "x".into()).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn refuses_to_save_through_a_dangling_link_that_points_outside() {
        let p = project();
        let outside = tempfile::tempdir().unwrap();
        let target = outside.path().join("planted.txt");
        std::os::unix::fs::symlink(&target, p.path().join("src/trap.txt")).unwrap();
        let root = p.path().to_str().unwrap().to_string();
        assert!(write_text_file(root, "src/trap.txt".into(), "gotcha".into()).is_err());
        assert!(!target.exists(), "nothing should be created outside the project");
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_link_that_points_outside_even_when_its_target_exists() {
        let p = project();
        let outside = tempfile::tempdir().unwrap();
        let target = outside.path().join("real.txt");
        fs::write(&target, "keep me").unwrap();
        std::os::unix::fs::symlink(&target, p.path().join("src/sneaky.txt")).unwrap();
        let root = p.path().to_str().unwrap().to_string();
        assert!(write_text_file(root, "src/sneaky.txt".into(), "gotcha".into()).is_err());
        assert_eq!(fs::read_to_string(&target).unwrap(), "keep me");
    }

    #[cfg(unix)]
    #[test]
    fn save_refuses_when_the_name_is_a_link() {
        let dir = tempfile::tempdir().unwrap();
        let real = dir.path().join("real.txt");
        fs::write(&real, "keep me").unwrap();
        let link = dir.path().join("link.txt");
        std::os::unix::fs::symlink(&real, &link).unwrap();
        assert!(save_without_following_links(&link, "gotcha").is_err());
        assert_eq!(fs::read_to_string(&real).unwrap(), "keep me");
    }
}
