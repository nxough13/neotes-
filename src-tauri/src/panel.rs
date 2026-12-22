//! The Neotes window: where it sits, how big it is, and whether it is under or over other windows.

use std::{
    fs,
    path::PathBuf,
    sync::{
        Mutex,
        atomic::{AtomicBool, Ordering},
    },
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

use crate::placement::{Corner, Rect, dock as dock_rect, fit, resize};

/// Sizes are in logical pixels, so they look the same on every display scale.
const COMPACT: (f64, f64) = (400.0, 560.0);
const EXPANDED: (f64, f64) = (920.0, 640.0);
const DOCK_MARGIN: f64 = 12.0;

/// Saved to window.json and restored the next time Neotes starts.
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct Settings {
    floating: bool,
    expanded: bool,
    corner: Corner,
    position: Option<(i32, i32)>,
    compact_size: Option<(f64, f64)>,
    expanded_size: Option<(f64, f64)>,
}

impl Settings {
    fn size(&self) -> (f64, f64) {
        if self.expanded {
            self.expanded_size.unwrap_or(EXPANDED)
        } else {
            self.compact_size.unwrap_or(COMPACT)
        }
    }
}

struct Panel {
    settings: Mutex<Settings>,
    blocked_hotkeys: Mutex<Vec<String>>,
    /// Set while a dialog of ours is open, so Widget mode does not send both to the back.
    dialog_open: AtomicBool,
}

/// What the React side needs to draw the header buttons.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PanelState {
    floating: bool,
    expanded: bool,
    corner: Corner,
    blocked_hotkeys: Vec<String>,
}

enum Place {
    /// Where it was last time, or docked if there is no last time.
    Saved,
    Docked,
    /// It was here and is changing size, so keep the nearest corner still.
    Resized(Rect),
}

pub fn init(app: &AppHandle) {
    let settings = settings_path(app)
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default();
    app.manage(Panel {
        settings: Mutex::new(settings),
        blocked_hotkeys: Mutex::new(Vec::new()),
        dialog_open: AtomicBool::new(false),
    });
}

pub fn open_at_start(app: &AppHandle, quiet: bool) {
    let Some(window) = window(app) else { return };
    place(&window, Place::Saved);
    if quiet && !settings(app).floating {
        let _ = window.set_always_on_bottom(true);
        let _ = window.show();
    } else {
        reveal(app);
    }
}

pub fn add_blocked_hotkey(app: &AppHandle, label: &str) {
    app.state::<Panel>()
        .blocked_hotkeys
        .lock()
        .unwrap()
        .push(label.into());
}

pub fn remove_blocked_hotkey(app: &AppHandle, label: &str) {
    app.state::<Panel>()
        .blocked_hotkeys
        .lock()
        .unwrap()
        .retain(|one| one != label);
    let _ = app.emit("panel-state", state(app));
}

/// Brings Neotes in front. In Widget mode it goes back under other windows on blur.
pub fn reveal(app: &AppHandle) {
    let Some(window) = window(app) else { return };
    let _ = window.set_always_on_bottom(false);
    let _ = window.set_always_on_top(settings(app).floating);
    let _ = window.show();
    let _ = window.set_focus();
}

pub fn hide(app: &AppHandle) {
    save(app);
    if let Some(window) = window(app) {
        let _ = window.hide();
    }
}

/// Hides Neotes if you are using it. If it is hidden or covered, brings it up.
pub fn toggle_visible(app: &AppHandle) {
    let Some(window) = window(app) else { return };
    if window.is_visible().unwrap_or(false) && in_use(&window) {
        hide(app);
    } else {
        reveal(app);
    }
}

pub fn toggle_floating(app: &AppHandle) {
    let floating = {
        let panel = app.state::<Panel>();
        let mut settings = panel.settings.lock().unwrap();
        settings.floating = !settings.floating;
        settings.floating
    };
    if let Some(window) = window(app) {
        if floating {
            let _ = window.set_always_on_bottom(false);
            let _ = window.set_always_on_top(true);
        } else {
            let _ = window.set_always_on_top(false);
            if !in_use(&window) {
                let _ = window.set_always_on_bottom(true);
            }
        }
    }
    save(app);
    let _ = app.emit("panel-state", state(app));
}

pub fn dock(app: &AppHandle) {
    if let Some(window) = window(app) {
        place(&window, Place::Docked);
    }
    reveal(app);
}

pub fn on_blur(app: &AppHandle) {
    save(app);
    let Some(window) = window(app) else { return };
    // Focus moving between the window and its own web page also reports a blur.
    let dialog_open = app.state::<Panel>().dialog_open.load(Ordering::Relaxed);
    if !settings(app).floating && !dialog_open && !in_use(&window) {
        let _ = window.set_always_on_bottom(true);
    }
}

pub fn set_dialog_open(app: &AppHandle, open: bool) {
    app.state::<Panel>()
        .dialog_open
        .store(open, Ordering::Relaxed);
    if !open {
        on_blur(app);
    }
}

/// Called on every move and resize; written to disk later by `save`.
pub fn remember_frame(app: &AppHandle) {
    let Some(window) = window(app) else { return };
    if !window.is_visible().unwrap_or(false) || window.is_minimized().unwrap_or(true) {
        return;
    }
    let (Some(rect), Ok(scale)) = (frame(&window), window.scale_factor()) else {
        return;
    };
    let size = (rect.width as f64 / scale, rect.height as f64 / scale);
    let panel = app.state::<Panel>();
    let mut settings = panel.settings.lock().unwrap();
    settings.position = Some((rect.x, rect.y));
    if settings.expanded {
        settings.expanded_size = Some(size);
    } else {
        settings.compact_size = Some(size);
    }
}

pub fn save(app: &AppHandle) {
    let Some(path) = settings_path(app) else {
        return;
    };
    let Ok(text) = serde_json::to_string_pretty(&settings(app)) else {
        return;
    };
    if let Some(folder) = path.parent() {
        let _ = fs::create_dir_all(folder);
    }
    if let Err(error) = fs::write(&path, text) {
        eprintln!("could not save {}: {error}", path.display());
    }
}

#[tauri::command]
pub fn panel_state(app: AppHandle) -> PanelState {
    state(&app)
}

#[tauri::command]
pub fn panel_toggle_floating(app: AppHandle) {
    toggle_floating(&app);
}

#[tauri::command]
pub fn panel_set_expanded(app: AppHandle, expanded: bool) {
    if settings(&app).expanded == expanded {
        return;
    }
    let Some(window) = window(&app) else { return };
    let Some(before) = frame(&window) else { return };
    {
        let panel = app.state::<Panel>();
        let mut settings = panel.settings.lock().unwrap();
        settings.expanded = expanded;
    }
    place(&window, Place::Resized(before));
    save(&app);
    let _ = app.emit("panel-state", state(&app));
}

#[tauri::command]
pub fn panel_hide(app: AppHandle) {
    hide(&app);
}

#[tauri::command]
pub fn panel_dock(app: AppHandle, corner: Corner) {
    app.state::<Panel>().settings.lock().unwrap().corner = corner;
    if let Some(window) = window(&app) {
        place(&window, Place::Docked);
    }
    save(&app);
    let _ = app.emit("panel-state", state(&app));
}

fn window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

/// A copy, so the lock is never held while calling into the window.
fn settings(app: &AppHandle) -> Settings {
    app.state::<Panel>().settings.lock().unwrap().clone()
}

fn state(app: &AppHandle) -> PanelState {
    let settings = settings(app);
    PanelState {
        floating: settings.floating,
        expanded: settings.expanded,
        corner: settings.corner,
        blocked_hotkeys: app.state::<Panel>().blocked_hotkeys.lock().unwrap().clone(),
    }
}

fn settings_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|folder| folder.join("window.json"))
}

fn frame(window: &WebviewWindow) -> Option<Rect> {
    let position = window.outer_position().ok()?;
    let size = window.inner_size().ok()?;
    Some(Rect {
        x: position.x,
        y: position.y,
        width: size.width as i32,
        height: size.height as i32,
    })
}

fn place(window: &WebviewWindow, target: Place) {
    let settings = settings(window.app_handle());

    // A point that tells us which monitor to use.
    let point = match target {
        Place::Saved => settings.position.map(|(x, y)| (x + 40, y + 40)),
        Place::Resized(rect) => Some((rect.x + rect.width / 2, rect.y + rect.height / 2)),
        Place::Docked => None,
    };
    let monitors = window.available_monitors().unwrap_or_default();
    let on_point = point.and_then(|(x, y)| {
        monitors
            .into_iter()
            .find(|monitor| work_area(monitor).contains(x, y))
    });
    // If that monitor was unplugged, dock on the main one.
    let found = on_point.is_some();
    let Some(monitor) = on_point.or_else(|| window.primary_monitor().ok().flatten()) else {
        return;
    };

    let area = work_area(&monitor);
    let scale = monitor.scale_factor();
    let (width, height) = settings.size();
    let (width, height) = (
        (width * scale).round() as i32,
        (height * scale).round() as i32,
    );
    let margin = (DOCK_MARGIN * scale).round() as i32;
    let docked = dock_rect(area, settings.corner, margin, width, height);

    let wanted = match (target, settings.position) {
        (Place::Resized(rect), _) if found => resize(rect, area, width, height),
        (Place::Saved, Some((x, y))) if found => Rect {
            x,
            y,
            width,
            height,
        },
        _ => docked,
    };
    let rect = fit(wanted, area);
    // Position first, so a different display scale is already in effect when the size is set.
    let _ = window.set_position(PhysicalPosition::new(rect.x, rect.y));
    let _ = window.set_size(PhysicalSize::new(rect.width as u32, rect.height as u32));
}

/// The monitor without the taskbar.
fn work_area(monitor: &tauri::Monitor) -> Rect {
    let area = monitor.work_area();
    Rect {
        x: area.position.x,
        y: area.position.y,
        width: area.size.width as i32,
        height: area.size.height as i32,
    }
}

/// True when Neotes is the window you are typing in.
#[cfg(windows)]
fn in_use(window: &WebviewWindow) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    let foreground = unsafe { GetForegroundWindow() };
    window
        .hwnd()
        .is_ok_and(|hwnd| hwnd.0 as isize == foreground as isize)
}

#[cfg(not(windows))]
fn in_use(window: &WebviewWindow) -> bool {
    window.is_focused().unwrap_or(false)
}
