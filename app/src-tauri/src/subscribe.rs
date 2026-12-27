//! Subscribes to Workshop wallpapers through the running Steam app, without opening its window.
//!
//! This uses Steam's own library that comes with Wallpaper Engine. While that is loaded, Steam
//! counts Wallpaper Engine as running, so it happens in a second, short-lived copy of the app.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::process::{ChildStdin, Command, Stdio};
use std::sync::Mutex;

const FLAG: &str = "--subscribe";
/// What the app writes to the helper to stop a download.
const CANCEL: &str = "cancel";
const DONE: i32 = 0;
const NO_STEAM: i32 = 10;
const REFUSED: i32 = 11;
const TOO_SLOW: i32 = 12;
const CANCELLED: i32 = 13;

/// The downloads going on now, by wallpaper.
#[derive(Default)]
pub struct Downloads(Mutex<HashMap<String, ChildStdin>>);

impl Downloads {
    fn all(&self) -> std::sync::MutexGuard<'_, HashMap<String, ChildStdin>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Subscribe to a wallpaper and wait for the download. `progress` gets the bytes that
    /// arrived and the bytes in total. False when it was cancelled.
    pub fn get(&self, id: &str, progress: impl Fn(u64, u64)) -> Result<bool, String> {
        if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
            return Err("that isn't a wallpaper".into());
        }
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let mut helper = Command::new(exe)
            .args([FLAG, id])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .map_err(|e| e.to_string())?;
        if let Some(input) = helper.stdin.take() {
            self.all().insert(id.to_string(), input);
        }
        for line in helper.stdout.take().into_iter().flat_map(|o| BufReader::new(o).lines()) {
            let Ok(line) = line else { break };
            if let Some((done, total)) = read_progress(&line) {
                progress(done, total);
            }
        }
        let status = helper.wait();
        self.all().remove(id);
        match status.map_err(|e| e.to_string())?.code() {
            Some(DONE) => Ok(true),
            Some(CANCELLED) => Ok(false),
            Some(NO_STEAM) => Err("Steam isn't running. Start Steam and sign in, then try again.".into()),
            Some(TOO_SLOW) => {
                Err("Steam is still downloading it. It will show up in your wallpapers later.".into())
            }
            _ => Err("Steam couldn't download this wallpaper.".into()),
        }
    }

    pub fn cancel(&self, id: &str) {
        if let Some(input) = self.all().get_mut(id) {
            let _ = writeln!(input, "{CANCEL}");
        }
    }
}

fn read_progress(line: &str) -> Option<(u64, u64)> {
    let (done, total) = line.split_once(' ')?;
    Some((done.parse().ok()?, total.parse().ok()?))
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
    use std::io::Write;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::time::{Duration, Instant};

    use windows::Win32::Foundation::HMODULE;
    use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
    use windows::core::{HSTRING, PCSTR};

    use super::{CANCEL, CANCELLED, DONE, NO_STEAM, REFUSED, TOO_SLOW};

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

    /// Becomes true when the app asks to stop. Not when the app itself stops.
    fn listen_for_cancel() -> Arc<AtomicBool> {
        let cancelled = Arc::new(AtomicBool::new(false));
        let set = cancelled.clone();
        std::thread::spawn(move || {
            if std::io::stdin().lines().any(|l| l.is_ok_and(|l| l.trim() == CANCEL)) {
                set.store(true, Ordering::Relaxed);
            }
        });
        cancelled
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
            let unsubscribe: extern "C" fn(Ugc, u64) -> u64 =
                function(library, "SteamAPI_ISteamUGC_UnsubscribeItem")?;
            let download_info: extern "C" fn(Ugc, u64, *mut u64, *mut u64) -> bool =
                function(library, "SteamAPI_ISteamUGC_GetItemDownloadInfo")?;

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
            let mut told = (0, 0);
            let cancelled = listen_for_cancel();
            let code = loop {
                run_callbacks();
                let now = state(ugc, id);
                if now & INSTALLED != 0 && now & BUSY == 0 {
                    break DONE;
                }
                if cancelled.load(Ordering::Relaxed) {
                    unsubscribe(ugc, id);
                    // Steam needs a moment to hear it.
                    for _ in 0..10 {
                        run_callbacks();
                        std::thread::sleep(Duration::from_millis(100));
                    }
                    break CANCELLED;
                }
                let (mut done, mut total) = (0, 0);
                if download_info(ugc, id, &mut done, &mut total) && total > 0 && told != (done, total) {
                    told = (done, total);
                    // The app may be gone; the download still finishes.
                    let _ = writeln!(std::io::stdout(), "{done} {total}");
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
