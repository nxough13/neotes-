//! The desktop widget: a small notebook page that sits on the desktop with the icons, under every
//! other window. It can be dragged anywhere, remembers its spot, and opens Neotes when clicked.

use std::fs;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::panel;

const LABEL: &str = "widget";
const FILE: &str = "widget.json";
/// Logical pixels. The page inside is drawn to fit.
const SIZE: (f64, f64) = (300.0, 294.0);
const MARGIN: i32 = 24;

#[derive(Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    on: bool,
    position: Option<(i32, i32)>,
}

impl Default for Saved {
    fn default() -> Self {
        Saved { on: true, position: None }
    }
}

fn load(app: &AppHandle) -> Saved {
    app.path()
        .app_config_dir()
        .ok()
        .and_then(|dir| fs::read_to_string(dir.join(FILE)).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn store(app: &AppHandle, saved: &Saved) {
    if let (Ok(dir), Ok(text)) = (app.path().app_config_dir(), serde_json::to_string_pretty(saved)) {
        let _ = fs::create_dir_all(&dir);
        let _ = fs::write(dir.join(FILE), text);
    }
}

pub fn is_widget(label: &str) -> bool {
    label == LABEL
}

/// Called once at start: shows the widget unless it was turned off.
pub fn open_at_start(app: &AppHandle) {
    if load(app).on {
        show(app);
    }
}

fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.show();
        rest_on_desktop(&window);
        return;
    }
    let made = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html?widget".into()))
        .title("Neotes widget")
        .inner_size(SIZE.0, SIZE.1)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .skip_taskbar(true)
        .maximizable(false)
        .minimizable(false)
        .always_on_bottom(true)
        .focused(false)
        .visible(false)
        .build();
    match made {
        Ok(window) => {
            place(&window);
            rest_on_desktop(&window);
            let _ = window.show();
        }
        Err(error) => eprintln!("could not open the widget: {error}"),
    }
}

/// Where it was left, or the top right corner when that spot is no longer on a screen.
fn place(window: &WebviewWindow) {
    let saved = load(window.app_handle()).position;
    let size = window.outer_size().ok();
    let monitors = window.available_monitors().unwrap_or_default();
    let fits = |(x, y): (i32, i32)| {
        let Some(size) = size else { return false };
        monitors.iter().any(|monitor| {
            let area = monitor.work_area();
            let (left, top) = (area.position.x, area.position.y);
            let (right, bottom) = (left + area.size.width as i32, top + area.size.height as i32);
            x >= left && y >= top && x + size.width as i32 <= right && y + size.height as i32 <= bottom
        })
    };
    let at = match saved.filter(|at| fits(*at)) {
        Some(at) => at,
        None => {
            let Some(monitor) = window.primary_monitor().ok().flatten() else { return };
            let area = monitor.work_area();
            let width = size.map(|size| size.width as i32).unwrap_or(0);
            let margin = (MARGIN as f64 * monitor.scale_factor()) as i32;
            (area.position.x + area.size.width as i32 - width - margin, area.position.y + margin)
        }
    };
    let _ = window.set_position(PhysicalPosition::new(at.0, at.1));
}

/// Keeps it under every window, and owned by the desktop so Win+D (show desktop) leaves it there.
fn rest_on_desktop(window: &WebviewWindow) {
    let _ = window.set_always_on_top(false);
    let _ = window.set_always_on_bottom(true);
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::WindowsAndMessaging::{FindWindowW, GWLP_HWNDPARENT, SetWindowLongPtrW};
        let name: Vec<u16> = "Progman\0".encode_utf16().collect();
        let desktop = unsafe { FindWindowW(name.as_ptr(), std::ptr::null()) };
        if let (false, Ok(hwnd)) = (desktop.is_null(), window.hwnd()) {
            unsafe { SetWindowLongPtrW(hwnd.0 as _, GWLP_HWNDPARENT, desktop as isize) };
        }
    }
}

pub fn remember_place(app: &AppHandle, at: PhysicalPosition<i32>) {
    let mut saved = load(app);
    saved.position = Some((at.x, at.y));
    store(app, &saved);
}

/// Clicked or left: back under the other windows.
pub fn on_blur(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(LABEL) {
        rest_on_desktop(&window);
    }
}

#[tauri::command]
pub fn widget_on(app: AppHandle) -> bool {
    load(&app).on
}

#[tauri::command]
pub fn widget_set_on(app: AppHandle, on: bool) {
    let mut saved = load(&app);
    saved.on = on;
    store(&app, &saved);
    if on {
        show(&app);
    } else if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.destroy();
    }
}

/// Opens Neotes, the same as Ctrl+Alt+Q when it is hidden.
#[tauri::command]
pub fn widget_open(app: AppHandle) {
    panel::reveal(&app);
    on_blur(&app);
}

/// Opens Neotes on "make a neote".
#[tauri::command]
pub fn widget_new(app: AppHandle) {
    panel::reveal(&app);
    let _ = app.emit_to("main", "widget-new", ());
    on_blur(&app);
}
