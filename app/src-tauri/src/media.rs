//! What Spotify or another player is playing. Players tell Windows, so this needs no account.

use serde::Serialize;

#[derive(Serialize)]
pub struct Playing {
    title: String,
    artist: String,
    album: String,
    playing: bool,
    /// Seconds. Some players don't say, and then the duration is 0.
    position: f64,
    duration: f64,
    /// Of the player itself, from 0 to 1, when Windows has it.
    volume: Option<f32>,
    /// What it is called, such as "Spotify".
    player: String,
    /// The cover, as a picture file.
    cover: Option<Vec<u8>>,
}

#[cfg(not(windows))]
pub fn now(_cover: bool) -> Option<Playing> {
    None
}

#[cfg(not(windows))]
pub fn press(_button: &str) {}

#[cfg(not(windows))]
pub fn slide(_what: &str, _to: f64) {}

/// `cover` asks for the picture too, which is only needed when the track changes.
#[cfg(windows)]
pub fn now(cover: bool) -> Option<Playing> {
    let session = windows_media::session()?;
    windows_media::read(&session, cover).ok()
}

/// "toggle", "next", "previous", or "open" to bring the player up.
#[cfg(windows)]
pub fn press(button: &str) {
    let Some(session) = windows_media::session() else { return };
    let asked = match button {
        "toggle" => session.TryTogglePlayPauseAsync(),
        "next" => session.TrySkipNextAsync(),
        "previous" => session.TrySkipPreviousAsync(),
        "open" => return player::open(&session),
        _ => return,
    };
    let _ = asked.and_then(|a| a.get());
}

/// Set the "volume" of the player or "seek" in the song. `to` goes from 0 to 1.
#[cfg(windows)]
pub fn slide(what: &str, to: f64) {
    let Some(session) = windows_media::session() else { return };
    let to = to.clamp(0.0, 1.0);
    match what {
        "volume" => player::set_volume(&session, to as f32),
        "seek" => {
            let end = session.GetTimelineProperties().and_then(|l| l.EndTime()).map_or(0, |t| t.Duration);
            let asked = session.TryChangePlaybackPositionAsync((end as f64 * to) as i64);
            let _ = asked.and_then(|a| a.get());
        }
        _ => {}
    }
}

#[cfg(windows)]
mod windows_media {
    use std::time::{Duration, SystemTime, UNIX_EPOCH};

    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };
    use windows::Storage::Streams::DataReader;
    use windows::core::Result;

    use super::Playing;

    /// Windows counts in steps of 100 nanoseconds, and dates from the year 1601.
    const STEPS: f64 = 1e7;
    const FROM_1601: f64 = 11_644_473_600.0;
    const LARGEST_COVER: u64 = 8_000_000;

    fn is_playing(session: &Session) -> bool {
        session.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).is_ok_and(|s| s == Status::Playing)
    }

    /// The player to show: one that is playing, Spotify first, and otherwise the last one used.
    pub fn session() -> Option<Session> {
        let manager = Manager::RequestAsync().ok()?.get().ok()?;
        let all: Vec<Session> = manager.GetSessions().ok()?.into_iter().collect();
        let spotify = |s: &&Session| {
            s.SourceAppUserModelId().is_ok_and(|id| id.to_string().to_lowercase().contains("spotify"))
        };
        all.iter()
            .find(|s| spotify(s) && is_playing(s))
            .or_else(|| all.iter().find(|s| is_playing(s)))
            .or_else(|| all.iter().find(spotify))
            .cloned()
            .or_else(|| manager.GetCurrentSession().ok())
    }

    pub fn read(session: &Session, cover: bool) -> Result<Playing> {
        let about = session.TryGetMediaPropertiesAsync()?.get()?;
        let playing = is_playing(session);
        let (mut position, mut duration) = (0.0, 0.0);
        if let Ok(line) = session.GetTimelineProperties() {
            position = line.Position()?.Duration as f64 / STEPS;
            duration = line.EndTime()?.Duration as f64 / STEPS;
            // Players only report now and then, so add the time since.
            let told = line.LastUpdatedTime()?.UniversalTime as f64 / STEPS - FROM_1601;
            let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or(Duration::ZERO);
            if playing && told > 0.0 {
                position += (now.as_secs_f64() - told).max(0.0);
            }
        }
        Ok(Playing {
            title: about.Title()?.to_string(),
            artist: about.Artist()?.to_string(),
            album: about.AlbumTitle()?.to_string(),
            playing,
            position: position.min(duration),
            duration,
            volume: super::player::volume(session),
            player: super::player::name(session),
            cover: if cover { picture(&about).ok() } else { None },
        })
    }

    fn picture(
        about: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties,
    ) -> Result<Vec<u8>> {
        let stream = about.Thumbnail()?.OpenReadAsync()?.get()?;
        let size = stream.Size()?.min(LARGEST_COVER) as u32;
        let reader = DataReader::CreateDataReader(&stream)?;
        let size = reader.LoadAsync(size)?.get()?;
        let mut bytes = vec![0; size as usize];
        reader.ReadBytes(&mut bytes)?;
        Ok(bytes)
    }
}

/// The program a session belongs to: its window and its volume.
#[cfg(windows)]
mod player {
    use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
    use windows::core::{Interface, Result, BOOL, HSTRING};
    use windows::Media::Control::GlobalSystemMediaTransportControlsSession as Session;
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::Media::Audio::{
        IAudioSessionControl2, IAudioSessionManager2, ISimpleAudioVolume,
    };
    use windows::Win32::System::Com::CLSCTX_ALL;
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsIconic,
        IsWindowVisible, SetForegroundWindow, ShowWindow, SW_RESTORE, SW_SHOWNORMAL,
    };

    /// Part of the id Windows has for a player, its name, and its program.
    const KNOWN: [(&str, &str, &str); 9] = [
        ("spotify", "Spotify", "spotify.exe"),
        ("chrome", "Chrome", "chrome.exe"),
        ("msedge", "Edge", "msedge.exe"),
        ("firefox", "Firefox", "firefox.exe"),
        ("308046b0af4a39cb", "Firefox", "firefox.exe"),
        ("brave", "Brave", "brave.exe"),
        ("vivaldi", "Vivaldi", "vivaldi.exe"),
        ("opera", "Opera", "opera.exe"),
        ("applemusic", "Apple Music", "applemusic.exe"),
    ];

    fn id(session: &Session) -> String {
        session.SourceAppUserModelId().map(|s| s.to_string()).unwrap_or_default()
    }

    fn known(id: &str) -> Option<(&'static str, &'static str)> {
        let id = id.to_lowercase();
        KNOWN.iter().find(|(part, ..)| id.contains(part)).map(|(_, name, program)| (*name, *program))
    }

    pub fn name(session: &Session) -> String {
        let id = id(session);
        if let Some((name, _)) = known(&id) {
            return name.into();
        }
        match id.strip_suffix(".exe") {
            Some(program) => program.rsplit('\\').next().unwrap_or(program).into(),
            None => "the player".into(),
        }
    }

    fn program(session: &Session) -> Option<String> {
        let id = id(session);
        let own = || id.to_lowercase().ends_with(".exe").then(|| id.rsplit('\\').next().unwrap_or(&id).to_lowercase());
        known(&id).map(|(_, program)| program.to_string()).or_else(own)
    }

    /// Calls `each` for every sound this program makes.
    fn sounds(session: &Session, mut each: impl FnMut(&ISimpleAudioVolume) -> Result<()>) -> Option<()> {
        let program = program(session)?;
        let mut system = System::new();
        // SAFETY: plain calls on objects that live until the end of this function.
        unsafe {
            let manager: IAudioSessionManager2 = crate::sound::device().ok()?.Activate(CLSCTX_ALL, None).ok()?;
            let all = manager.GetSessionEnumerator().ok()?;
            for i in 0..all.GetCount().ok()? {
                let Ok(control) = all.GetSession(i).and_then(|s| s.cast::<IAudioSessionControl2>()) else { continue };
                let Ok(pid) = control.GetProcessId() else { continue };
                let pid = Pid::from_u32(pid);
                system.refresh_processes_specifics(ProcessesToUpdate::Some(&[pid]), true, ProcessRefreshKind::nothing());
                let same = system.process(pid).is_some_and(|p| p.name().to_string_lossy().to_lowercase() == program);
                if same {
                    let _ = control.cast::<ISimpleAudioVolume>().and_then(|v| each(&v));
                }
            }
        }
        Some(())
    }

    pub fn volume(session: &Session) -> Option<f32> {
        let mut found = None;
        sounds(session, |v| {
            // SAFETY: only reads.
            let now = unsafe { v.GetMasterVolume()? };
            found = Some(found.map_or(now, |f: f32| f.max(now)));
            Ok(())
        })?;
        found
    }

    pub fn set_volume(session: &Session, to: f32) {
        // SAFETY: `to` is between 0 and 1, and no event id is given.
        sounds(session, |v| unsafe { v.SetMasterVolume(to, std::ptr::null()) });
    }

    struct Window {
        handle: HWND,
        pid: u32,
        title: String,
    }

    unsafe extern "system" fn note(handle: HWND, found: LPARAM) -> BOOL {
        // SAFETY: `found` is the list in `open`, which outlives the call. The rest only reads.
        unsafe {
            if IsWindowVisible(handle).as_bool() && GetWindowTextLengthW(handle) > 0 {
                let mut text = [0; 512];
                let length = GetWindowTextW(handle, &mut text).max(0) as usize;
                let mut pid = 0;
                GetWindowThreadProcessId(handle, Some(&mut pid));
                let title = String::from_utf16_lossy(&text[..length]);
                (*(found.0 as *mut Vec<Window>)).push(Window { handle, pid, title });
            }
        }
        true.into()
    }

    /// Bring the player to the front, or start it when it has no window.
    pub fn open(session: &Session) {
        let song = session.TryGetMediaPropertiesAsync().and_then(|a| a.get()).and_then(|p| p.Title());
        let song = song.map(|t| t.to_string()).unwrap_or_default();
        let mut windows: Vec<Window> = Vec::new();
        // SAFETY: `note` only runs during this call.
        let _ = unsafe { EnumWindows(Some(note), LPARAM(&raw mut windows as isize)) };
        let program = program(session);
        let mut system = System::new();
        system.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing());
        windows.retain(|w| {
            let name = system.process(Pid::from_u32(w.pid)).map(|p| p.name().to_string_lossy().to_lowercase());
            name.is_some() && name == program
        });
        // A browser can have several windows. The tab that plays often gives its window the name.
        let best = windows.iter().find(|w| !song.is_empty() && w.title.contains(&song)).or(windows.first());
        // SAFETY: a window that is gone by now makes these fail, nothing more.
        unsafe {
            match best {
                Some(w) => {
                    if IsIconic(w.handle).as_bool() {
                        let _ = ShowWindow(w.handle, SW_RESTORE);
                    }
                    let _ = SetForegroundWindow(w.handle);
                }
                None => {
                    let app = HSTRING::from(format!("shell:AppsFolder\\{}", id(session)));
                    ShellExecuteW(None, None, &app, None, None, SW_SHOWNORMAL);
                }
            }
        }
    }
}
