//! Steam's own Workshop pages in a window of the app, for finding new wallpapers.

use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const LABEL: &str = "workshop";
const BROWSE: &str = "https://steamcommunity.com/workshop/browse/?appid=431960&browsesort=trend&section=readytouseitems";

/// Adds a button to the page of a wallpaper. It hands the wallpaper to the Steam app, where
/// people are already signed in and can subscribe.
const GET_BUTTON: &str = r#"
if (window === window.top) {
  const button = document.createElement("button");
  button.textContent = "Get this wallpaper";
  button.style.cssText = "position:fixed;right:24px;bottom:24px;z-index:99999;height:52px;padding:0 24px;border:0;border-radius:4px;background:#f3f3f1;color:#1b1c1f;font:700 16px 'Segoe UI',sans-serif;cursor:pointer;box-shadow:0 4px 20px rgb(0 0 0 / .5)";
  const wallpaper = () =>
    location.pathname.includes("/filedetails") && new URLSearchParams(location.search).get("id");
  button.addEventListener("click", () => {
    location.href = "steam://url/CommunityFilePage/" + wallpaper();
  });
  // Steam changes pages without loading them again, so keep looking.
  setInterval(() => {
    if (!wallpaper()) button.remove();
    else if (!button.isConnected) document.body?.append(button);
  }, 400);
}
"#;

fn is_steam(url: &Url) -> bool {
    let host = url.host_str().unwrap_or_default();
    url.scheme() == "https"
        && ["steamcommunity.com", "steampowered.com"]
            .iter()
            .any(|site| host == *site || host.ends_with(&format!(".{site}")))
}

/// The page of one wallpaper in the Steam app. Nothing else may be opened from the window.
fn is_wallpaper(url: &Url) -> bool {
    url.as_str().strip_prefix("steam://url/CommunityFilePage/").is_some_and(|id| {
        !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit())
    })
}

/// Must not run on the main thread, which has to make the window.
pub fn open(app: &AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(LABEL) {
        let _ = win.unminimize();
        return win.set_focus().map_err(|e| e.to_string());
    }
    let url = Url::parse(BROWSE).map_err(|e| e.to_string())?;
    let opener = app.clone();
    WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
        .title("Discover wallpapers")
        .inner_size(1240.0, 840.0)
        .initialization_script(GET_BUTTON)
        .on_navigation(move |url| {
            if is_wallpaper(url) {
                let _ = opener.opener().open_url(url.as_str(), None::<&str>);
            }
            is_steam(url)
        })
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_steam_pages_and_wallpapers_open() {
        let url = |text: &str| Url::parse(text).unwrap();
        assert!(is_steam(&url(BROWSE)));
        assert!(is_steam(&url("https://login.steampowered.com/x")));
        assert!(!is_steam(&url("https://steamcommunity.com.example.org/")));
        assert!(!is_steam(&url("http://steamcommunity.com/")));
        assert!(is_wallpaper(&url("steam://url/CommunityFilePage/123")));
        assert!(!is_wallpaper(&url("steam://url/CommunityFilePage/")));
        assert!(!is_wallpaper(&url("steam://run/431960")));
    }
}
