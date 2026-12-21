//! The icon next to the clock and its right-click menu.

use tauri::{
    AppHandle,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri_plugin_autostart::ManagerExt;

use crate::panel;

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    // While developing, "start with Windows" would point at a temporary build, so it is greyed out.
    let can_autostart = !cfg!(debug_assertions);
    let starts_with_windows = app.autolaunch().is_enabled().unwrap_or(false);

    let open = MenuItem::with_id(app, "open", "Open Neotes", true, None::<&str>)?;
    let hide = MenuItem::with_id(app, "hide", "Hide", true, None::<&str>)?;
    let dock = MenuItem::with_id(app, "dock", "Move to corner", true, None::<&str>)?;
    let autostart = CheckMenuItem::with_id(
        app,
        "autostart",
        "Start with Windows",
        can_autostart,
        starts_with_windows,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let line = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &hide, &dock, &line, &autostart, &quit])?;

    let mut tray = TrayIconBuilder::with_id("neotes")
        .tooltip("Neotes")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "open" => panel::reveal(app),
            "hide" => panel::hide(app),
            "dock" => panel::dock(app),
            "autostart" => {
                let manager = app.autolaunch();
                let result = if manager.is_enabled().unwrap_or(false) {
                    manager.disable()
                } else {
                    manager.enable()
                };
                if let Err(error) = result {
                    eprintln!("could not change start with Windows: {error}");
                }
                // Show what Windows actually has, even if the change failed.
                let _ = autostart.set_checked(manager.is_enabled().unwrap_or(false));
            }
            "quit" => {
                panel::save(app);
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
