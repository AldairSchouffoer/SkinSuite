//! Subscribes to Workshop wallpapers through the running Steam app, without opening its window.
//!
//! This uses Steam's own library that comes with Wallpaper Engine. While that is loaded, Steam
//! counts Wallpaper Engine as running, so it happens in a second, short-lived copy of the app.

use std::process::Command;

const FLAG: &str = "--subscribe";
const DONE: i32 = 0;
const NO_STEAM: i32 = 10;
const REFUSED: i32 = 11;
const TOO_SLOW: i32 = 12;

/// Subscribe to a wallpaper and wait for the download.
pub fn ask_helper(id: &str) -> Result<(), String> {
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
        return Err("that isn't a wallpaper".into());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let status = Command::new(exe).args([FLAG, id]).status().map_err(|e| e.to_string())?;
    match status.code() {
        Some(DONE) => Ok(()),
        Some(NO_STEAM) => Err("Steam isn't running. Start Steam and sign in, then try again.".into()),
        Some(TOO_SLOW) => {
            Err("Steam is still downloading it. It will show up in your wallpapers later.".into())
        }
        _ => Err("Steam couldn't download this wallpaper.".into()),
    }
}

/// The exit code, when this copy of the app was started to download a wallpaper.
pub fn run_as_helper() -> Option<i32> {
    let mut args = std::env::args().skip_while(|a| a != FLAG).skip(1);
    let id = args.next()?.parse().ok()?;
    Some(steam::subscribe(id))
}

#[cfg(windows)]
mod steam {
    use std::ffi::{CString, c_char, c_void};
    use std::time::{Duration, Instant};

    use windows::Win32::Foundation::HMODULE;
    use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
    use windows::core::{HSTRING, PCSTR};

    use super::{DONE, NO_STEAM, REFUSED, TOO_SLOW};

    /// Bits of a Workshop item's state.
    const INSTALLED: u32 = 4;
    const BUSY: u32 = 8 | 16 | 32; // needs an update, downloading, waiting

    /// `T` must be the type of the function called `name`.
    unsafe fn function<T: Copy>(library: HMODULE, name: &str) -> Option<T> {
        const { assert!(size_of::<T>() == size_of::<usize>()) };
        let name = CString::new(name).ok()?;
        // SAFETY: the library stays loaded until the process ends, and the caller gives the type.
        unsafe {
            let found = GetProcAddress(library, PCSTR(name.as_ptr().cast()))?;
            Some(std::mem::transmute_copy(&found))
        }
    }

    pub fn subscribe(id: u64) -> i32 {
        let Ok(folder) = widgetengine_core::wallpaper::folder() else { return NO_STEAM };
        let library = folder.join("bin").join("steam_api64.dll");
        // SAFETY: nothing else runs in this process yet, and each type is the one in Steam's
        // own steam_api_flat.h.
        unsafe {
            std::env::set_var("SteamAppId", "431960");
            std::env::set_var("SteamGameId", "431960");
            let Ok(library) = LoadLibraryW(&HSTRING::from(library.as_path())) else {
                return NO_STEAM;
            };
            run(library, id).unwrap_or(REFUSED)
        }
    }

    unsafe fn run(library: HMODULE, id: u64) -> Option<i32> {
        type Ugc = *mut c_void;
        // SAFETY: as in `subscribe`.
        unsafe {
            let init: extern "C" fn(*mut c_char) -> i32 = function(library, "SteamAPI_InitFlat")?;
            let run_callbacks: extern "C" fn() = function(library, "SteamAPI_RunCallbacks")?;
            let shutdown: extern "C" fn() = function(library, "SteamAPI_Shutdown")?;
            // The number in the name goes up when Steam changes this part.
            let ugc: extern "C" fn() -> Ugc =
                (18..40).find_map(|n| function(library, &format!("SteamAPI_SteamUGC_v{n:03}")))?;
            let subscribe: extern "C" fn(Ugc, u64) -> u64 =
                function(library, "SteamAPI_ISteamUGC_SubscribeItem")?;
            let download: extern "C" fn(Ugc, u64, bool) -> bool =
                function(library, "SteamAPI_ISteamUGC_DownloadItem")?;
            let state: extern "C" fn(Ugc, u64) -> u32 =
                function(library, "SteamAPI_ISteamUGC_GetItemState")?;

            let mut message = [0 as c_char; 1024];
            if init(message.as_mut_ptr()) != 0 {
                return Some(NO_STEAM);
            }
            let ugc = ugc();
            if ugc.is_null() {
                shutdown();
                return Some(REFUSED);
            }
            subscribe(ugc, id);
            let start = Instant::now();
            let mut asked = false;
            let code = loop {
                run_callbacks();
                let now = state(ugc, id);
                if now & INSTALLED != 0 && now & BUSY == 0 {
                    break DONE;
                }
                // Subscribing starts the download; asking puts it first in line.
                if !asked && start.elapsed() > Duration::from_secs(2) {
                    asked = true;
                    download(ugc, id, true);
                }
                if now == 0 && start.elapsed() > Duration::from_secs(30) {
                    break REFUSED;
                }
                if start.elapsed() > Duration::from_secs(600) {
                    break TOO_SLOW;
                }
                std::thread::sleep(Duration::from_millis(200));
            };
            shutdown();
            Some(code)
        }
    }
}

#[cfg(not(windows))]
mod steam {
    pub fn subscribe(_: u64) -> i32 {
        super::REFUSED
    }
}
