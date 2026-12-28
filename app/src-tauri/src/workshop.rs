//! Getting a wallpaper that was found on the Steam Workshop.

use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

/// Opens the page of a wallpaper in the Steam app, where people are signed in and can subscribe.
pub fn open(app: &AppHandle, id: &str) -> Result<(), String> {
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
        return Err("that isn't a wallpaper".into());
    }
    let url = format!("steam://url/CommunityFilePage/{id}");
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}
