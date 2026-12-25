//! Backups as files: saved where the person picks, read back from a picked file, and one made
//! automatically each day in Documents\Neotes backups, keeping the last 7.

use std::{
    fs,
    path::{Path, PathBuf},
};

use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

use crate::panel;

const FOLDER: &str = "Neotes backups";
const AUTO_PREFIX: &str = "Neotes auto backup ";
const KEEP: usize = 7;

fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    let documents = app.path().document_dir().map_err(|error| error.to_string())?;
    Ok(documents.join(FOLDER))
}

/// Returns false when the person cancels.
#[tauri::command]
pub async fn backup_save(app: AppHandle, name: String, text: String) -> Result<bool, String> {
    let mut dialog = app
        .dialog()
        .file()
        .set_title("Save a backup of Neotes")
        .set_file_name(format!("{name}.json"))
        .add_filter("Neotes backup", &["json"]);
    if let Ok(dir) = folder(&app) {
        let _ = fs::create_dir_all(&dir);
        dialog = dialog.set_directory(dir);
    }
    if let Some(window) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&window);
    }
    panel::set_dialog_open(&app, true);
    let picked = dialog.blocking_save_file();
    panel::set_dialog_open(&app, false);
    let Some(file) = picked else { return Ok(false) };
    let path = file.into_path().map_err(|error| error.to_string())?;
    fs::write(path, text).map_err(|error| error.to_string())?;
    Ok(true)
}

/// The text of a backup file the person picks, or None when they cancel.
#[tauri::command]
pub async fn backup_pick(app: AppHandle) -> Result<Option<String>, String> {
    let mut dialog = app
        .dialog()
        .file()
        .set_title("Restore Neotes from a backup")
        .add_filter("Neotes backup", &["json"]);
    if let Ok(dir) = folder(&app) {
        if dir.exists() {
            dialog = dialog.set_directory(dir);
        }
    }
    if let Some(window) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&window);
    }
    panel::set_dialog_open(&app, true);
    let picked = dialog.blocking_pick_file();
    panel::set_dialog_open(&app, false);
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|error| error.to_string())?;
    fs::read_to_string(path).map(Some).map_err(|error| error.to_string())
}

/// Writes today's automatic backup and removes all but the newest 7. `day` is like 2026-12-23.
#[tauri::command]
pub fn backup_auto(app: AppHandle, day: String, text: String) -> Result<(), String> {
    if day.len() != 10 || !day.chars().all(|c| c.is_ascii_digit() || c == '-') {
        return Err("bad day".into());
    }
    let dir = folder(&app)?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    fs::write(dir.join(format!("{AUTO_PREFIX}{day}.json")), text)
        .map_err(|error| error.to_string())?;
    let autos = auto_backups(&dir)?;
    let extra = autos.len().saturating_sub(KEEP);
    for old in autos.into_iter().take(extra) {
        let _ = fs::remove_file(old);
    }
    Ok(())
}

/// The automatic backups in the folder, oldest first. Never the ones the person saved.
fn auto_backups(dir: &Path) -> Result<Vec<PathBuf>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut autos: Vec<PathBuf> = fs::read_dir(dir)
        .map_err(|error| error.to_string())?
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .filter(|path| {
            path.file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.starts_with(AUTO_PREFIX) && name.ends_with(".json"))
        })
        .collect();
    autos.sort();
    Ok(autos)
}

fn delete_auto_backups(dir: &Path) -> Result<(), String> {
    for file in auto_backups(dir)? {
        fs::remove_file(file).map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn backup_auto_count(app: AppHandle) -> Result<usize, String> {
    Ok(auto_backups(&folder(&app)?)?.len())
}

/// For signing out with Remove, when the person ticked it.
#[tauri::command]
pub fn backup_auto_delete(app: AppHandle) -> Result<(), String> {
    delete_auto_backups(&folder(&app)?)
}

/// Shows the backups folder in File Explorer.
#[tauri::command]
pub fn backup_open_folder(app: AppHandle) -> Result<(), String> {
    let dir = folder(&app)?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    tauri_plugin_opener::open_path(dir, None::<&str>).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_automatic_backups_are_deleted() {
        let dir = std::env::temp_dir().join(format!("neotes-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let mine = "Neotes backup 2026-12-23 0910.json";
        for name in ["Neotes auto backup 2026-12-24.json", "Neotes auto backup 2026-12-25.json", mine, "other.txt"] {
            fs::write(dir.join(name), "x").unwrap();
        }
        assert_eq!(auto_backups(&dir).unwrap().len(), 2);
        delete_auto_backups(&dir).unwrap();
        assert_eq!(auto_backups(&dir).unwrap().len(), 0);
        assert!(dir.join(mine).exists() && dir.join("other.txt").exists());
        fs::remove_dir_all(&dir).unwrap();
        assert_eq!(auto_backups(&dir).unwrap().len(), 0);
    }
}
