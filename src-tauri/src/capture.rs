//! The quick capture box: Ctrl+Alt+Space from any app opens a small box over everything, to jot a
//! thought or look up a word without opening the Neotes window.

use std::{fs, sync::Mutex};

use serde::Serialize;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

use crate::panel;

const LABEL: &str = "capture";
const SIZE: (f64, f64) = (560.0, 380.0);
/// Ctrl+Alt+Space is often taken, by the Claude app among others.
pub const DEFAULT_KEYS: &str = "Ctrl+Alt+J";
const KEYS_FILE: &str = "quick-capture-keys.txt";

/// The keys that open the box, and whether Windows gave them to Neotes.
#[derive(Default)]
pub struct CaptureKeys(Mutex<(String, Option<Shortcut>)>);

#[derive(Clone, Serialize)]
pub struct CaptureKeysState {
    keys: String,
    working: bool,
}

fn saved_keys(app: &AppHandle) -> String {
    app.path()
        .app_config_dir()
        .ok()
        .and_then(|dir| fs::read_to_string(dir.join(KEYS_FILE)).ok())
        .map(|keys| keys.trim().to_string())
        .filter(|keys| !keys.is_empty())
        .unwrap_or_else(|| DEFAULT_KEYS.to_string())
}

fn save_keys(app: &AppHandle, keys: &str) {
    if let Ok(dir) = app.path().app_config_dir() {
        let _ = fs::create_dir_all(&dir);
        let _ = fs::write(dir.join(KEYS_FILE), keys);
    }
}

/// Called once at start. When another app has the keys, the window says so and Settings can change them.
pub fn register_saved(app: &AppHandle) {
    app.manage(CaptureKeys::default());
    let keys = saved_keys(app);
    let shortcut = keys
        .parse::<Shortcut>()
        .ok()
        .filter(|shortcut| app.global_shortcut().register(*shortcut).is_ok());
    if shortcut.is_none() {
        eprintln!("could not register {keys} for quick capture");
        panel::add_blocked_hotkey(app, &capture_label(&keys));
    }
    *app.state::<CaptureKeys>().0.lock().unwrap() = (keys, shortcut);
}

pub fn capture_label(keys: &str) -> String {
    format!("{keys} (quick capture)")
}

/// Whether a pressed shortcut is the one for the box.
pub fn is_capture_shortcut(app: &AppHandle, shortcut: &Shortcut) -> bool {
    app.state::<CaptureKeys>().0.lock().unwrap().1.as_ref() == Some(shortcut)
}

#[tauri::command]
pub fn capture_keys(app: AppHandle) -> CaptureKeysState {
    let now = app.state::<CaptureKeys>();
    let now = now.0.lock().unwrap();
    CaptureKeysState { keys: now.0.clone(), working: now.1.is_some() }
}

/// Moves the box to other keys. Keeps the old ones when the new ones are taken.
#[tauri::command]
pub fn capture_set_keys(app: AppHandle, keys: String) -> Result<CaptureKeysState, String> {
    let shortcut = keys.parse::<Shortcut>().map_err(|_| format!("{keys} is not a key combination"))?;
    let state = app.state::<CaptureKeys>();
    let (old_keys, old) = state.0.lock().unwrap().clone();
    if old == Some(shortcut) {
        return Ok(capture_keys(app.clone()));
    }
    if let Some(old) = old {
        let _ = app.global_shortcut().unregister(old);
    }
    if app.global_shortcut().register(shortcut).is_err() {
        if let Some(old) = old {
            let _ = app.global_shortcut().register(old);
        }
        return Err(format!("Another app is already using {keys}. Try other keys."));
    }
    panel::remove_blocked_hotkey(&app, &capture_label(&old_keys));
    *state.0.lock().unwrap() = (keys.clone(), Some(shortcut));
    save_keys(&app, &keys);
    Ok(CaptureKeysState { keys, working: true })
}

/// Opens the box, or hides it when it is already in front.
pub fn toggle(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(LABEL) {
        if window.is_visible().unwrap_or(false) && window.is_focused().unwrap_or(false) {
            let _ = window.hide();
            return;
        }
        let _ = window.center();
        let _ = window.show();
        let _ = window.set_focus();
        return;
    }
    let made = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html?capture".into()))
        .title("Neotes quick capture")
        .inner_size(SIZE.0, SIZE.1)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .maximizable(false)
        .minimizable(false)
        .center()
        .focused(true)
        .build();
    if let Err(error) = made {
        eprintln!("could not open quick capture: {error}");
    }
}

pub fn is_capture(label: &str) -> bool {
    label == LABEL
}

#[tauri::command]
pub fn capture_hide(app: AppHandle) {
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.hide();
    }
}
