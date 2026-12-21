//! Finishes signing in: the link in the email opens in the browser, which is then sent to a small
//! web page served here, on this computer only. What comes with it is passed on to the app.

use std::{
    io::{BufRead, BufReader, Write},
    net::{TcpListener, TcpStream},
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};

use tauri::{AppHandle, Emitter};

use crate::panel;

/// Must be in the project's Redirect URLs on Supabase.
const ADDRESS: &str = "127.0.0.1:43110";

const OLD_LINK: &str =
    "This link is too old or was already used. Go back to Neotes and send a new one.";

static WAITING: AtomicBool = AtomicBool::new(false);

/// Starts waiting for the link to be clicked. Returns the address the link should lead to.
#[tauri::command]
pub fn sign_in_wait(app: AppHandle) -> Result<String, String> {
    if !WAITING.swap(true, Ordering::SeqCst) {
        let listener = TcpListener::bind(ADDRESS).map_err(|error| {
            WAITING.store(false, Ordering::SeqCst);
            format!("Another app is using what signing in needs ({ADDRESS}): {error}")
        })?;
        std::thread::spawn(move || {
            // Browsers also ask for things like an icon, so keep going until the real answer.
            let query = listener.incoming().flatten().find_map(answer);
            drop(listener);
            WAITING.store(false, Ordering::SeqCst);
            if let Some(query) = query {
                let _ = app.emit("sign-in", query);
                let handle = app.clone();
                let _ = app.run_on_main_thread(move || panel::reveal(&handle));
            }
        });
    }
    Ok(format!("http://{ADDRESS}"))
}

/// Answers one request. Returns its query if it came from the sign-in link.
fn answer(mut stream: TcpStream) -> Option<String> {
    stream.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    let mut request = String::new();
    BufReader::new(&stream).read_line(&mut request).ok()?;
    let query = sign_in_query(&request);
    let (status, text) = match query {
        Some(query) if query.contains("code=") && !query.contains("error=") => {
            ("200 OK", "You can close this page and go back to Neotes.")
        }
        Some(_) => ("200 OK", OLD_LINK),
        // Supabase puts the reason after a "#", which browsers keep to themselves.
        None if request.starts_with("GET / ") => ("200 OK", OLD_LINK),
        None => ("404 Not Found", "Nothing here."),
    };
    let page = format!(
        "<!doctype html><meta charset=utf-8><title>Neotes</title>\
         <body style=\"font:20px sans-serif;padding:3rem\">{text}"
    );
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\n\
         Content-Length: {}\r\nConnection: close\r\n\r\n{page}",
        page.len()
    );
    query.map(str::to_owned)
}

/// From "GET /?code=123 HTTP/1.1", returns "code=123".
fn sign_in_query(request: &str) -> Option<&str> {
    let target = request.strip_prefix("GET ")?.split(' ').next()?;
    let query = target.strip_prefix("/?")?;
    query
        .split('&')
        .any(|part| part.starts_with("code=") || part.starts_with("error="))
        .then_some(query)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    #[test]
    fn the_browser_gets_a_page_and_the_app_gets_the_code() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let mut browser = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        write!(browser, "GET /?code=abc HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
        let query = answer(listener.accept().unwrap().0);
        assert_eq!(query.as_deref(), Some("code=abc"));
        let mut page = String::new();
        // Windows may report a reset after the page has arrived.
        let _ = browser.read_to_string(&mut page);
        assert!(page.starts_with("HTTP/1.1 200 OK"), "{page}");
        assert!(page.contains("go back to Neotes"));
    }

    #[test]
    fn only_the_sign_in_link_counts() {
        assert_eq!(
            sign_in_query("GET /?code=a-1 HTTP/1.1\r\n"),
            Some("code=a-1")
        );
        assert_eq!(
            sign_in_query("GET /?error=x&error_code=otp_expired HTTP/1.1\r\n"),
            Some("error=x&error_code=otp_expired")
        );
        assert_eq!(sign_in_query("GET / HTTP/1.1\r\n"), None);
        assert_eq!(sign_in_query("GET /favicon.ico HTTP/1.1\r\n"), None);
        assert_eq!(sign_in_query("GET /?x=1 HTTP/1.1\r\n"), None);
        assert_eq!(sign_in_query("POST /?code=1 HTTP/1.1\r\n"), None);
    }
}
