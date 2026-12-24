//! The phone app's own commands: saving and opening files through Android's file picker, and
//! the files the home screen widget reads (widget.json) and writes (widget-actions.json).
//! Both sit in the app's private data folder, which Android's widget code also opens.

use std::{
    fs,
    io::{Read, Write},
    path::PathBuf,
};

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Manager, Runtime, Wry,
    plugin::{Builder, PluginHandle, TauriPlugin},
};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_fs::{FsExt, OpenOptions};

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|error| error.to_string())?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir)
}

/// Asks where to save, then writes there. False when the person cancels.
async fn save_as(app: &AppHandle, file_name: String, text: String) -> Result<bool, String> {
    let Some(file) = app.dialog().file().set_file_name(file_name).blocking_save_file() else {
        return Ok(false);
    };
    let mut options = OpenOptions::new();
    options.write(true).create(true).truncate(true);
    let mut out = app
        .fs()
        .open(file, options)
        .map_err(|error| error.to_string())?;
    out.write_all(text.as_bytes())
        .map_err(|error| error.to_string())?;
    Ok(true)
}

#[tauri::command]
pub async fn backup_save(app: AppHandle, name: String, text: String) -> Result<bool, String> {
    save_as(&app, format!("{name}.json"), text).await
}

#[tauri::command]
pub async fn export_note(
    app: AppHandle,
    name: String,
    extension: String,
    text: String,
) -> Result<bool, String> {
    save_as(&app, format!("{name}.{extension}"), text).await
}

/// The text of a backup file the person picks, or None when they cancel.
#[tauri::command]
pub async fn backup_pick(app: AppHandle) -> Result<Option<String>, String> {
    let Some(file) = app.dialog().file().blocking_pick_file() else {
        return Ok(None);
    };
    let mut options = OpenOptions::new();
    options.read(true);
    let mut text = String::new();
    app.fs()
        .open(file, options)
        .and_then(|mut input| input.read_to_string(&mut text))
        .map_err(|error| error.to_string())?;
    Ok(Some(text))
}

/// What the widget shows. Written by the app whenever neotes change.
#[tauri::command]
pub fn widget_save(app: AppHandle, json: String) -> Result<(), String> {
    let dir = data_dir(&app)?;
    let part = dir.join("widget.json.part");
    fs::write(&part, json).map_err(|error| error.to_string())?;
    fs::rename(part, dir.join("widget.json")).map_err(|error| error.to_string())
}

/// What was done on the widget while the app was away, such as ticked to-dos, as a JSON list.
/// Reading them clears them.
#[tauri::command]
pub fn widget_take_actions(app: AppHandle) -> Result<String, String> {
    let path = data_dir(&app)?.join("widget-actions.json");
    let Ok(text) = fs::read_to_string(&path) else {
        return Ok("[]".into());
    };
    let _ = fs::remove_file(path);
    Ok(text)
}

/// WidgetPlugin.kt, in the Android project: whether the widget is on the home screen, and
/// asking the launcher to add it.
struct WidgetPin<R: Runtime>(PluginHandle<R>);

pub fn widget_plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("neotes-widget")
        .setup(|app, api| {
            // Never stops the app from starting: without it, only the widget offer is missing.
            match api.register_android_plugin("com.nxough13.neotes", "WidgetPlugin") {
                Ok(handle) => {
                    app.manage(WidgetPin(handle));
                }
                Err(error) => eprintln!("widget plugin not loaded: {error}"),
            }
            Ok(())
        })
        .build()
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WidgetStatus {
    placed: bool,
    can_add: bool,
}

#[derive(Deserialize)]
struct Asked {
    asked: bool,
}

#[tauri::command]
pub fn widget_status(app: AppHandle) -> Result<WidgetStatus, String> {
    app.try_state::<WidgetPin<Wry>>()
        .ok_or("The widget bridge is not loaded")?
        .0
        .run_mobile_plugin("status", ())
        .map_err(|error| error.to_string())
}

/// Shows Android's "Add to home screen" popup. False when this phone's launcher cannot.
#[tauri::command]
pub fn widget_add(app: AppHandle) -> Result<bool, String> {
    app.try_state::<WidgetPin<Wry>>()
        .ok_or("The widget bridge is not loaded")?
        .0
        .run_mobile_plugin::<Asked>("add", ())
        .map(|answer| answer.asked)
        .map_err(|error| error.to_string())
}
