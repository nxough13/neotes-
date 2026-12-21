//! The icon next to the clock and its right-click menu.

use tauri::{
    AppHandle, Manager, State, Wry,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri_plugin_autostart::ManagerExt;

use crate::{clipboard, panel};

/// The menu line, kept so that it always matches the switch in Settings.
pub struct AutostartItem(CheckMenuItem<Wry>);

#[derive(serde::Serialize)]
pub struct AutostartState {
    available: bool,
    on: bool,
}

/// While developing, "start with Windows" would point at a temporary build, so it is off limits.
const CAN_AUTOSTART: bool = !cfg!(debug_assertions);

#[tauri::command]
pub fn autostart_state(app: AppHandle) -> AutostartState {
    AutostartState {
        available: CAN_AUTOSTART,
        on: app.autolaunch().is_enabled().unwrap_or(false),
    }
}

/// Returns what Windows actually has afterwards.
#[tauri::command]
pub fn autostart_set(app: AppHandle, item: State<AutostartItem>, on: bool) -> AutostartState {
    if CAN_AUTOSTART {
        let manager = app.autolaunch();
        let result = if on {
            manager.enable()
        } else {
            manager.disable()
        };
        if let Err(error) = result {
            eprintln!("could not change start with Windows: {error}");
        }
    }
    let state = autostart_state(app);
    let _ = item.0.set_checked(state.on);
    state
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let starts_with_windows = app.autolaunch().is_enabled().unwrap_or(false);

    let open = MenuItem::with_id(app, "open", "Open Neotes", true, None::<&str>)?;
    let hide = MenuItem::with_id(app, "hide", "Hide", true, None::<&str>)?;
    let dock = MenuItem::with_id(app, "dock", "Move to corner", true, None::<&str>)?;
    let autostart = CheckMenuItem::with_id(
        app,
        "autostart",
        "Start with Windows",
        CAN_AUTOSTART,
        starts_with_windows,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let line = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &hide, &dock, &line, &autostart, &quit])?;

    app.manage(AutostartItem(autostart));

    let mut tray = TrayIconBuilder::with_id("neotes")
        .tooltip("Neotes")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => panel::reveal(app),
            "hide" => panel::hide(app),
            "dock" => panel::dock(app),
            "autostart" => {
                let on = !app.autolaunch().is_enabled().unwrap_or(false);
                autostart_set(app.clone(), app.state(), on);
            }
            "quit" => {
                panel::save(app);
                clipboard::clear_secret();
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                panel::reveal(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}
