//! Saved links: reading a page's name and icon, and opening a link in the browser.
//!
//! The web view may not read other websites itself, so this fetches them. Nothing in a page runs:
//! the app only reads its text.

use std::time::Duration;

use base64::{Engine, prelude::BASE64_STANDARD};
use reqwest::{Client, Response, Url, header::CONTENT_TYPE};

/// Names and icons are in the first part of a page, so the rest is not needed.
const PAGE_LIMIT: usize = 512 * 1024;
const ICON_LIMIT: usize = 512 * 1024;

/// Mirrors Page in src/lib/websites.ts.
#[derive(serde::Serialize)]
pub struct Page {
    html: String,
    /// Where it was found in the end, for icons with a relative address.
    url: String,
}

#[tauri::command]
pub async fn website_page(url: String) -> Result<Page, String> {
    let mut response = get(&url).await?;
    let url = response.url().to_string();
    let charset = content_type(&response)
        .split("charset=")
        .nth(1)
        .and_then(|name| encoding_rs::Encoding::for_label(name.trim_matches(['"', ' ']).as_bytes()))
        .unwrap_or(encoding_rs::UTF_8);
    let bytes = read(&mut response, PAGE_LIMIT).await?;
    let html = charset.decode(&bytes).0.into_owned();
    Ok(Page { html, url })
}

/// Returns the picture as a data: address.
#[tauri::command]
pub async fn website_icon(url: String) -> Result<String, String> {
    let mut response = get(&url).await?;
    let kind = content_type(&response);
    let kind = kind.split(';').next().unwrap_or_default().to_owned();
    if !kind.starts_with("image/") {
        return Err(format!("not a picture: {kind}"));
    }
    let bytes = read(&mut response, ICON_LIMIT + 1).await?;
    if bytes.len() > ICON_LIMIT {
        return Err("the picture is too big".into());
    }
    Ok(format!(
        "data:{kind};base64,{}",
        BASE64_STANDARD.encode(bytes)
    ))
}

#[tauri::command]
pub fn website_open(url: String) -> Result<(), String> {
    let url = web_address(&url)?;
    tauri_plugin_opener::open_url(url, None::<&str>).map_err(|error| error.to_string())
}

/// Only websites. Windows would also open files and programs.
fn web_address(url: &str) -> Result<Url, String> {
    let url = Url::parse(url).map_err(|error| error.to_string())?;
    match url.scheme() {
        "http" | "https" => Ok(url),
        other => Err(format!("not a website: {other}")),
    }
}

async fn get(url: &str) -> Result<Response, String> {
    let client = Client::builder()
        .timeout(Duration::from_secs(10))
        // Some sites turn away visitors that do not say what they are.
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Neotes")
        .build()
        .map_err(|error| error.to_string())?;
    client
        .get(web_address(url)?)
        .send()
        .await
        .and_then(Response::error_for_status)
        .map_err(|error| error.to_string())
}

fn content_type(response: &Response) -> String {
    response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
        .to_lowercase()
}

/// Stops after `limit` bytes, however much the site wants to send.
async fn read(response: &mut Response, limit: usize) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    while bytes.len() < limit {
        match response.chunk().await.map_err(|error| error.to_string())? {
            Some(chunk) => bytes.extend_from_slice(&chunk),
            None => break,
        }
    }
    bytes.truncate(limit);
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{Read, Write},
        net::TcpListener,
    };
    use tauri::async_runtime::block_on;

    /// A website on this computer that gives one answer.
    fn site(kind: &'static str, body: &'static [u8]) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let _ = stream.read(&mut [0; 2048]);
            let head = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nContent-Length: {}\r\n\r\n",
                body.len()
            );
            stream.write_all(head.as_bytes()).unwrap();
            stream.write_all(body).unwrap();
        });
        format!("http://{address}/")
    }

    #[test]
    fn a_page_is_read_in_its_own_letters() {
        let url = site("text/html; charset=windows-1252", b"<title>Caf\xe9</title>");
        let page = block_on(website_page(url.clone())).unwrap();
        assert_eq!(page.html, "<title>Café</title>");
        assert_eq!(page.url, url);
    }

    #[test]
    fn an_icon_must_be_a_picture() {
        let icon = block_on(website_icon(site("image/png", b"png"))).unwrap();
        assert_eq!(icon, "data:image/png;base64,cG5n");
        assert!(block_on(website_icon(site("text/html", b"<p>"))).is_err());
    }

    #[test]
    fn only_websites_open() {
        assert!(web_address("https://example.com/a?b=1").is_ok());
        for bad in [
            "file:///C:/Windows/notepad.exe",
            "ms-settings:about",
            "C:\\a.exe",
            "calc",
        ] {
            assert!(web_address(bad).is_err(), "{bad}");
        }
    }

    /// Uses the internet: `cargo test -- --ignored`
    #[test]
    #[ignore]
    fn a_real_website_answers() {
        let page = block_on(website_page("https://excalidraw.com".into())).unwrap();
        assert!(page.html.contains("<title>"), "{}", page.html);
        let icon = block_on(website_icon("https://github.com/favicon.ico".into())).unwrap();
        assert!(icon.starts_with("data:image/"));
    }
}
