//! The Mac menu bar: File, Edit, View, Product, Window and Help, with the
//! shortcuts Xcode people expect (⌘R runs, ⌘B builds, ⌘. stops).
//!
//! Hyades' own items send a "menu" event to the window with the item's id;
//! the front end does the work (see `src/menu.ts`). Zoom and Help are done
//! right here. Cut, copy, paste, minimize and friends are the Mac's own.

use std::sync::Mutex;
use tauri::menu::{AboutMetadataBuilder, Menu, MenuItemBuilder, SubmenuBuilder};
use tauri::{App, AppHandle, Emitter, Manager, Runtime, Wry};

/// One of Hyades' own menu items: id, label, shortcut ("" for none).
pub type Item = (&'static str, &'static str, &'static str);

pub const FILE: &[Item] = &[
    ("new_project", "New Tauri Project…", "CmdOrCtrl+N"),
    ("open_folder", "Open Folder…", "CmdOrCtrl+O"),
    ("clone", "Clone from GitHub…", "Shift+CmdOrCtrl+O"),
    ("-", "", ""),
    ("save", "Save", "CmdOrCtrl+S"),
    ("save_all", "Save All", "Alt+CmdOrCtrl+S"),
    ("-", "", ""),
    ("close_file", "Close File", "CmdOrCtrl+W"),
    ("close_project", "Close Project", "Shift+CmdOrCtrl+W"),
];

/// Undo and redo are Hyades' own so they reach the code editor's history.
pub const EDIT_TOP: &[Item] = &[("undo", "Undo", "CmdOrCtrl+Z"), ("redo", "Redo", "Shift+CmdOrCtrl+Z")];

pub const EDIT_BOTTOM: &[Item] = &[
    ("find", "Find…", "CmdOrCtrl+F"),
    ("replace", "Find and Replace…", "Alt+CmdOrCtrl+F"),
    ("go_to_line", "Go to Line…", "CmdOrCtrl+L"),
    ("comment", "Comment Selection", "CmdOrCtrl+/"),
];

pub const VIEW: &[Item] = &[
    ("toggle_files", "Show/Hide Files", "CmdOrCtrl+1"),
    ("toggle_tasks", "Show/Hide Tasks", "CmdOrCtrl+2"),
    ("toggle_output", "Show/Hide Build Output", "Shift+CmdOrCtrl+Y"),
    ("-", "", ""),
    ("zoom_in", "Zoom In", "CmdOrCtrl+="),
    ("zoom_out", "Zoom Out", "CmdOrCtrl+-"),
    ("zoom_reset", "Actual Size", "CmdOrCtrl+0"),
];

pub const PRODUCT: &[Item] = &[
    ("run", "Run", "CmdOrCtrl+R"),
    ("build", "Build Release", "CmdOrCtrl+B"),
    ("stop", "Stop", "CmdOrCtrl+."),
    ("-", "", ""),
    ("set_up_mac", "Set Up My Mac…", ""),
];

pub const HELP: &[Item] = &[
    ("help_hyades", "Hyades on GitHub", ""),
    ("help_issue", "Report a Problem…", ""),
    ("help_tauri", "Tauri Docs", ""),
];

/// Where each Help item goes.
pub fn help_url(id: &str) -> Option<&'static str> {
    match id {
        "help_hyades" => Some("https://github.com/jayjo0512/hyades-"),
        "help_issue" => Some("https://github.com/jayjo0512/hyades-/issues/new"),
        "help_tauri" => Some("https://v2.tauri.app/start/"),
        _ => None,
    }
}

/// How big the window's contents are: 1.0 is actual size.
#[derive(Default)]
pub struct Zoom(Mutex<Option<f64>>);

pub fn next_zoom(now: f64, id: &str) -> Option<f64> {
    let z = match id {
        "zoom_in" => now + 0.1,
        "zoom_out" => now - 0.1,
        "zoom_reset" => 1.0,
        _ => return None,
    };
    Some((z.clamp(0.5, 2.0) * 10.0).round() / 10.0)
}

fn add<'a, R: Runtime, M: Manager<R>>(mut sub: SubmenuBuilder<'a, R, M>, items: &[Item], app: &'a M) -> tauri::Result<SubmenuBuilder<'a, R, M>> {
    for &(id, label, keys) in items {
        if id == "-" {
            sub = sub.separator();
            continue;
        }
        let mut item = MenuItemBuilder::with_id(id, label);
        if !keys.is_empty() {
            item = item.accelerator(keys);
        }
        sub = sub.item(&item.build(app)?);
    }
    Ok(sub)
}

fn build(app: &App) -> tauri::Result<Menu<Wry>> {
    let about = AboutMetadataBuilder::new()
        .name(Some("Hyades"))
        .version(Some(env!("CARGO_PKG_VERSION")))
        .comments(Some("A free workshop for building Tauri apps"))
        .website(Some("https://github.com/jayjo0512/hyades-"))
        .license(Some("MIT"))
        .build();

    let app_menu = SubmenuBuilder::new(app, "Hyades")
        .about(Some(about))
        .separator()
        .item(&MenuItemBuilder::with_id("settings", "Settings…").accelerator("CmdOrCtrl+,").build(app)?)
        .item(&MenuItemBuilder::with_id("check_updates", "Check for Updates…").build(app)?)
        .separator()
        .services()
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .quit()
        .build()?;

    let file = add(SubmenuBuilder::new(app, "File"), FILE, app)?.build()?;
    let edit = add(SubmenuBuilder::new(app, "Edit"), EDIT_TOP, app)?.separator().cut().copy().paste().select_all().separator();
    let edit = add(edit, EDIT_BOTTOM, app)?.build()?;
    let view = add(SubmenuBuilder::new(app, "View"), VIEW, app)?.separator().fullscreen().build()?;
    let product = add(SubmenuBuilder::new(app, "Product"), PRODUCT, app)?.build()?;
    let window = SubmenuBuilder::new(app, "Window").minimize().maximize().separator().bring_all_to_front().build()?; // ⌘W is Close File
    let help = add(SubmenuBuilder::new(app, "Help"), HELP, app)?.build()?;

    Menu::with_items(app, &[&app_menu, &file, &edit, &view, &product, &window, &help])
}

fn on_item(app: &AppHandle, id: &str) {
    if let Some(url) = help_url(id) {
        let _ = tauri_plugin_opener::open_url(url, None::<&str>);
        return;
    }
    if id.starts_with("zoom_") {
        let state = app.state::<Zoom>();
        let mut zoom = state.0.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(z) = next_zoom(zoom.unwrap_or(1.0), id) {
            if let Some(w) = app.get_webview_window("main") {
                if w.set_zoom(z).is_ok() {
                    *zoom = Some(z);
                }
            }
        }
        return;
    }
    let _ = app.emit("menu", id);
}

/// Puts the menu bar up and answers its clicks.
pub fn install(app: &App) -> tauri::Result<()> {
    app.manage(Zoom::default());
    app.set_menu(build(app)?)?;
    app.on_menu_event(|app, event| on_item(app, event.id().as_ref()));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn all() -> Vec<Item> {
        [FILE, EDIT_TOP, EDIT_BOTTOM, VIEW, PRODUCT, HELP].concat().into_iter().filter(|i| i.0 != "-").collect()
    }

    #[test]
    fn every_menu_item_has_its_own_id_and_shortcut() {
        let items = all();
        let mut ids: Vec<_> = items.iter().map(|i| i.0).collect();
        ids.sort();
        let before = ids.len();
        ids.dedup();
        assert_eq!(before, ids.len(), "two menu items share an id");
        let mut keys: Vec<_> = items.iter().map(|i| i.2).filter(|k| !k.is_empty()).collect();
        keys.sort();
        let before = keys.len();
        keys.dedup();
        assert_eq!(before, keys.len(), "two menu items share a shortcut");
    }

    #[test]
    fn xcode_shortcuts_run_build_and_stop() {
        assert!(PRODUCT.contains(&("run", "Run", "CmdOrCtrl+R")));
        assert!(PRODUCT.contains(&("build", "Build Release", "CmdOrCtrl+B")));
        assert!(PRODUCT.contains(&("stop", "Stop", "CmdOrCtrl+.")));
    }

    #[test]
    fn every_help_item_goes_somewhere_safe() {
        for (id, _, _) in HELP {
            assert!(help_url(id).is_some_and(|u| u.starts_with("https://")), "{id}");
        }
    }

    #[test]
    fn zoom_steps_and_stays_in_bounds() {
        assert_eq!(next_zoom(1.0, "zoom_in"), Some(1.1));
        assert_eq!(next_zoom(1.0, "zoom_out"), Some(0.9));
        assert_eq!(next_zoom(1.7, "zoom_reset"), Some(1.0));
        assert_eq!(next_zoom(2.0, "zoom_in"), Some(2.0));
        assert_eq!(next_zoom(0.5, "zoom_out"), Some(0.5));
        assert_eq!(next_zoom(1.0, "save"), None);
    }
}
