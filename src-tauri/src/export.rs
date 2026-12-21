//! Saving a note as a file, at a place picked in the usual Windows "Save as" window.

use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

use crate::panel;

/// Returns false when the person cancels. `extension` is "txt" or "md".
///
/// Async, because waiting for the dialog on the main thread would freeze the app.
#[tauri::command]
pub async fn export_note(
    app: AppHandle,
    name: String,
    extension: String,
    text: String,
) -> Result<bool, String> {
    let kind = if extension == "md" {
        "Markdown"
    } else {
        "Text"
    };
    let mut dialog = app
        .dialog()
        .file()
        .set_title("Export note")
        .set_file_name(format!("{name}.{extension}"))
        .add_filter(kind, &[extension.as_str()]);
    if let Some(window) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&window);
    }

    panel::set_dialog_open(&app, true);
    let picked = dialog.blocking_save_file();
    panel::set_dialog_open(&app, false);

    let Some(file) = picked else { return Ok(false) };
    let path = file.into_path().map_err(|error| error.to_string())?;
    std::fs::write(path, text).map_err(|error| error.to_string())?;
    Ok(true)
}
