#[cfg(desktop)]
mod backup;
#[cfg(desktop)]
mod capture;
#[cfg(desktop)]
mod clipboard;
#[cfg(desktop)]
mod export;
#[cfg(mobile)]
mod mobile;
#[cfg(desktop)]
mod panel;
#[cfg(desktop)]
mod placement;
#[cfg(desktop)]
mod sign_in;
#[cfg(desktop)]
mod tray;
#[cfg(desktop)]
mod website;
#[cfg(desktop)]
mod widget;

#[cfg(desktop)]
use tauri::{Manager, WindowEvent};
#[cfg(desktop)]
use tauri_plugin_autostart::MacosLauncher;
#[cfg(desktop)]
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// Passed by Windows at sign-in, so Neotes can start quietly under other windows.
#[cfg(desktop)]
const AUTOSTART_FLAG: &str = "--autostart";

/// The phone app: one full-screen window, and a home screen widget drawn by Android.
#[cfg(mobile)]
#[tauri::mobile_entry_point]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(mobile::widget_plugin())
        .invoke_handler(tauri::generate_handler![
            mobile::widget_status,
            mobile::widget_add,
            mobile::backup_save,
            mobile::backup_pick,
            mobile::export_note,
            mobile::widget_save,
            mobile::widget_take_actions,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Neotes");
}

#[cfg(desktop)]
pub fn run() {
    let show_hide = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyQ);
    let switch_mode = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyW);

    tauri::Builder::default()
        // Must be the first plugin: opening Neotes twice shows the running one instead.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            panel::reveal(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![AUTOSTART_FLAG]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    if shortcut == &show_hide {
                        panel::toggle_visible(app);
                    } else if shortcut == &switch_mode {
                        panel::toggle_floating(app);
                    } else if capture::is_capture_shortcut(app, shortcut) {
                        capture::toggle(app);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            panel::panel_state,
            panel::panel_toggle_floating,
            panel::panel_set_expanded,
            panel::panel_hide,
            panel::panel_dock,
            capture::capture_hide,
            capture::capture_keys,
            capture::capture_set_keys,
            tray::autostart_state,
            tray::autostart_set,
            export::export_note,
            backup::backup_save,
            backup::backup_pick,
            backup::backup_auto,
            backup::backup_auto_count,
            backup::backup_auto_delete,
            backup::backup_open_folder,
            sign_in::sign_in_wait,
            clipboard::copy_secret,
            website::website_page,
            website::website_icon,
            website::website_open,
            widget::widget_on,
            widget::widget_set_on,
            widget::widget_open,
            widget::widget_new,
        ])
        .setup(move |app| {
            let handle = app.handle();
            panel::init(handle);

            // Another program may already own a hotkey. Neotes still works from the tray.
            for (shortcut, label) in [
                (show_hide, "Ctrl+Alt+Q"),
                (switch_mode, "Ctrl+Alt+W"),
            ] {
                if let Err(error) = app.global_shortcut().register(shortcut) {
                    eprintln!("could not register {label}: {error}");
                    panel::add_blocked_hotkey(handle, label);
                }
            }

            capture::register_saved(handle);
            tray::create(handle)?;
            let quiet = std::env::args().any(|arg| arg == AUTOSTART_FLAG);
            panel::open_at_start(handle, quiet);
            widget::open_at_start(handle);
            Ok(())
        })
        .on_window_event(|window, event| {
            let app = window.app_handle();
            if widget::is_widget(window.label()) {
                match event {
                    WindowEvent::Focused(false) => widget::on_blur(app),
                    WindowEvent::CloseRequested { api, .. } => api.prevent_close(),
                    WindowEvent::Moved(at) => widget::remember_place(app, *at),
                    _ => {}
                }
                return;
            }
            // The quick capture box hides when it is left, and is never closed for good.
            if capture::is_capture(window.label()) {
                match event {
                    WindowEvent::Focused(false) => {
                        let _ = window.hide();
                    }
                    WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                    WindowEvent::Moved(at) => {
                        if let Some(webview) = app.get_webview_window(window.label()) {
                            capture::remember_place(&webview, *at);
                        }
                    }
                    _ => {}
                }
                return;
            }
            match event {
                WindowEvent::Moved(_) | WindowEvent::Resized(_) => panel::remember_frame(app),
                WindowEvent::Focused(false) => panel::on_blur(app),
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    panel::hide(app);
                }
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Neotes");
}
