//! The quick capture box: Ctrl+Alt+Space from any app opens a small box over everything, to jot a
//! thought or look up a word without opening the Neotes window.

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

const LABEL: &str = "capture";
const SIZE: (f64, f64) = (560.0, 380.0);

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
