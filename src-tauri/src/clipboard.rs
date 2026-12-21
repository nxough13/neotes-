//! Copying a password: it stays out of the Windows clipboard history, and is gone after a while.

use std::{
    sync::atomic::{AtomicU32, Ordering},
    time::Duration,
};

/// Mirrors CLEAR_AFTER_SECONDS in src/lib/secretCopy.ts.
const CLEAR_AFTER: Duration = Duration::from_secs(30);

/// Windows counts every change of the clipboard. This is the count right after the last password
/// was copied, or 0 when there is none to clear.
static COPIED: AtomicU32 = AtomicU32::new(0);

#[tauri::command]
pub fn copy_secret(text: String) -> Result<(), String> {
    copy(text).map_err(|error| error.to_string())?;
    let copied = change_count();
    COPIED.store(copied, Ordering::SeqCst);
    std::thread::spawn(move || {
        std::thread::sleep(CLEAR_AFTER);
        // Unless another password was copied since.
        if COPIED.load(Ordering::SeqCst) == copied {
            clear_secret();
        }
    });
    Ok(())
}

/// Clears the last copied password, unless something else has been copied since.
pub fn clear_secret() {
    let copied = COPIED.swap(0, Ordering::SeqCst);
    if copied != 0
        && copied == change_count()
        && let Err(error) = arboard::Clipboard::new().and_then(|mut clipboard| clipboard.clear())
    {
        eprintln!("could not clear the copied password: {error}");
    }
}

#[cfg(windows)]
fn copy(text: String) -> Result<(), arboard::Error> {
    use arboard::SetExtWindows;
    arboard::Clipboard::new()?
        .set()
        .exclude_from_monitoring()
        .exclude_from_cloud()
        .exclude_from_history()
        .text(text)
}

#[cfg(not(windows))]
fn copy(text: String) -> Result<(), arboard::Error> {
    arboard::Clipboard::new()?.set_text(text)
}

#[cfg(windows)]
fn change_count() -> u32 {
    // SAFETY: takes nothing and only returns a number.
    unsafe { windows_sys::Win32::System::DataExchange::GetClipboardSequenceNumber() }
}

/// Elsewhere there is no count, so the clipboard is always cleared.
#[cfg(not(windows))]
fn change_count() -> u32 {
    1
}
