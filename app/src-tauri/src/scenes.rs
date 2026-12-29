//! Sets that turn on by themselves: at a time of day, or while an app or game is open.

use std::path::PathBuf;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
use tauri::{AppHandle, Manager};
use widgetengine_core::games::{self, Game};
use widgetengine_core::Selection;

use crate::store::OnNow;
use crate::{emit_state, lock, notice_wallpaper, Shared, WALLPAPERS};

/// When a set turns on.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Scene {
    /// Name of the set.
    pub set: String,
    pub when: When,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum When {
    /// From one minute of the day until another, which can be past midnight.
    Time {
        from: u16,
        until: u16,
        /// 0 is Sunday. Empty means every day.
        #[serde(default)]
        days: Vec<u8>,
    },
    /// While it is open: "steam" for any Steam game, a Steam number, or a program like "code.exe".
    App { app: String },
}

/// Day of the week from Sunday, and minute of the day.
type Now = (u8, u16);

fn is_time(from: u16, until: u16, days: &[u8], (day, minute): Now) -> bool {
    let on = |d: u8| days.is_empty() || days.contains(&d);
    if from < until {
        return on(day) && (from..until).contains(&minute);
    }
    // Through the night: the early hours belong to the evening before.
    (on(day) && minute >= from) || (on((day + 6) % 7) && minute < until)
}

fn is_open(app: &str, programs: &[PathBuf], games: &[Game]) -> bool {
    let lower = |p: &PathBuf| p.to_string_lossy().to_lowercase().replace('/', "\\");
    let playing = |game: &Game| {
        let folder = format!("{}\\", lower(&game.folder));
        programs.iter().any(|p| lower(p).starts_with(&folder))
    };
    match app {
        "steam" => games.iter().any(playing),
        id if id.bytes().all(|b| b.is_ascii_digit()) => games.iter().any(|g| g.id == id && playing(g)),
        name => {
            let end = format!("\\{}", name.to_lowercase());
            programs.iter().any(|p| lower(p).ends_with(&end))
        }
    }
}

/// The set that should be on now. An open app goes before the time.
fn decide<'a>(scenes: &'a [Scene], now: Now, programs: &[PathBuf], games: &[Game]) -> Option<&'a str> {
    let app = scenes.iter().find(|s| matches!(&s.when, When::App { app } if is_open(app, programs, games)));
    let time = || {
        scenes.iter().find(|s| matches!(&s.when, When::Time { from, until, days } if is_time(*from, *until, days, now)))
    };
    app.or_else(time).map(|s| s.set.as_str())
}

/// What still has to be put on, because Wallpaper Engine wasn't ready.
struct Waiting {
    label: String,
    selection: Selection,
    tries: u32,
}

/// Watches the clock and the open programs for the life of the app.
pub fn run(app: AppHandle) {
    std::thread::spawn(move || {
        let mut system = System::new();
        let mut steam: Option<(Instant, Vec<Game>)> = None;
        let mut last: Option<String> = None;
        let mut waiting: Option<Waiting> = None;
        loop {
            std::thread::sleep(Duration::from_secs(3));
            let shared = app.state::<Shared>();
            let (scenes, on) = {
                let store = shared.store();
                (store.settings().scenes.clone(), store.scene().map(|s| s.set.clone()))
            };
            if scenes.is_empty() && on.is_none() && waiting.is_none() {
                continue; // nothing to watch, so this costs nothing
            }
            let mut programs = Vec::new();
            if scenes.iter().any(|s| matches!(s.when, When::App { .. })) {
                programs = running(&mut system);
                if steam.as_ref().is_none_or(|(at, _)| at.elapsed() > Duration::from_secs(300)) {
                    steam = Some((Instant::now(), games::games().unwrap_or_default()));
                }
            }
            let games = steam.as_ref().map_or(&[][..], |(_, g)| g);
            let wanted = decide(&scenes, clock(), &programs, games).map(String::from);
            // Launchers close and open again, so only believe it the second time.
            let sure = std::mem::replace(&mut last, wanted.clone()) == wanted;
            if sure && wanted != on {
                waiting = switch(&app, wanted);
            }
            waiting = waiting.and_then(|w| put_on(&app, w));
        }
    });
}

/// Note which set is on now, and what has to change for it.
fn switch(app: &AppHandle, wanted: Option<String>) -> Option<Waiting> {
    let shared = app.state::<Shared>();
    let state = lock(&shared.engine).state().ok()?;
    let mut store = shared.store();
    let before = store.scene().map(|s| s.before.clone());
    let Some(set) = wanted else {
        store.set_scene(None);
        let selection = before.filter(|b| !b.is_empty())?;
        return Some(Waiting { label: "Back from a scene".into(), selection, tries: 0 });
    };
    let Some(selection) = state.profiles.iter().find(|p| p.name == set).map(|p| p.items.clone()) else {
        store.forget_scenes(&set);
        return None;
    };
    let before = before.unwrap_or_else(|| {
        let tools = state.tools.into_iter().filter(|t| !t.active.is_empty() || (t.multiple && t.running));
        tools.map(|t| (t.id.to_string(), t.active)).collect()
    });
    store.set_scene(Some(OnNow { set: set.clone(), before }));
    Some(Waiting { label: set, selection, tries: 0 })
}

/// Returns what to try again later.
fn put_on(app: &AppHandle, mut what: Waiting) -> Option<Waiting> {
    let done = lock(&app.state::<Shared>().engine).apply(&what.label, &what.selection);
    notice_wallpaper(app);
    emit_state(app, None);
    let failed = match done {
        Ok(outcomes) => outcomes.iter().any(|o| o.tool == WALLPAPERS && o.error.is_some()),
        Err(_) => true,
    };
    what.tries += 1;
    // Right after Windows starts, Wallpaper Engine can take a while.
    what.selection.retain(|tool, _| tool == WALLPAPERS);
    (failed && what.tries < 20 && !what.selection.is_empty()).then_some(what)
}

fn running(system: &mut System) -> Vec<PathBuf> {
    let kind = ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet);
    system.refresh_processes_specifics(ProcessesToUpdate::All, true, kind);
    let path = |p: &sysinfo::Process| p.exe().map_or_else(|| PathBuf::from("\\").join(p.name()), Into::into);
    system.processes().values().map(path).collect()
}

/// File names of the programs with a window, such as "code.exe".
pub fn open_programs() -> Vec<String> {
    let mut system = System::new();
    running(&mut system);
    let mut names: Vec<String> = with_windows()
        .into_iter()
        .filter(|pid| *pid != std::process::id())
        .filter_map(|pid| system.process(sysinfo::Pid::from_u32(pid)))
        .map(|p| p.name().to_string_lossy().into_owned())
        .filter(|n| !["explorer.exe", "ApplicationFrameHost.exe", "TextInputHost.exe"].contains(&n.as_str()))
        .collect();
    names.sort_by_key(|n| n.to_lowercase());
    names.dedup();
    names
}

#[cfg(windows)]
fn with_windows() -> Vec<u32> {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowLongPtrW, GetWindowTextLengthW, GetWindowThreadProcessId,
        IsWindowVisible, GWL_EXSTYLE, WS_EX_TOOLWINDOW,
    };

    unsafe extern "system" fn note(window: HWND, found: LPARAM) -> BOOL {
        // SAFETY: `found` is the list below, which outlives the call. The rest only reads.
        unsafe {
            let tool = GetWindowLongPtrW(window, GWL_EXSTYLE) & WS_EX_TOOLWINDOW.0 as isize != 0;
            if IsWindowVisible(window).as_bool() && !tool && GetWindowTextLengthW(window) > 0 {
                let mut pid = 0;
                GetWindowThreadProcessId(window, Some(&mut pid));
                (*(found.0 as *mut Vec<u32>)).push(pid);
            }
        }
        true.into()
    }
    let mut found: Vec<u32> = Vec::new();
    // SAFETY: `note` gets the list as a pointer, and only runs during this call.
    let _ = unsafe { EnumWindows(Some(note), LPARAM(&raw mut found as isize)) };
    found
}

#[cfg(not(windows))]
fn with_windows() -> Vec<u32> {
    Vec::new()
}

#[cfg(windows)]
fn clock() -> Now {
    // SAFETY: only reads the clock.
    let now = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
    (now.wDayOfWeek as u8, now.wHour * 60 + now.wMinute)
}

#[cfg(not(windows))]
fn clock() -> Now {
    let seconds = std::time::UNIX_EPOCH.elapsed().map_or(0, |t| t.as_secs());
    // 1 January 1970 was a Thursday.
    (((seconds / 86_400 + 4) % 7) as u8, (seconds / 60 % 1440) as u16)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn time(set: &str, from: u16, until: u16, days: &[u8]) -> Scene {
        Scene { set: set.into(), when: When::Time { from, until, days: days.into() } }
    }
    fn app(set: &str, app: &str) -> Scene {
        Scene { set: set.into(), when: When::App { app: app.into() } }
    }

    #[test]
    fn times_can_go_past_midnight() {
        let night = [time("Night", 22 * 60, 6 * 60, &[5])]; // Friday
        let at = |day, hour: u16| decide(&night, (day, hour * 60), &[], &[]);
        assert_eq!(at(5, 23), Some("Night"));
        assert_eq!(at(6, 5), Some("Night"), "Saturday morning belongs to Friday");
        assert_eq!((at(5, 5), at(6, 23), at(6, 6)), (None, None, None));
        let all_day = [time("Work", 0, 0, &[])];
        assert_eq!(decide(&all_day, (3, 700), &[], &[]), Some("Work"));
    }

    #[test]
    fn an_open_app_goes_before_the_time() {
        let games = [Game {
            id: "20".into(),
            name: "A".into(),
            folder: "C:\\Steam/steamapps\\common\\Half Life".into(),
            played: 0,
            cover: None,
        }];
        let scenes = [time("Day", 0, 0, &[]), app("Code", "Code.exe"), app("Play", "steam")];
        let on = |path: &str| decide(&scenes, (1, 1), &[path.into()], &games).unwrap().to_string();
        assert_eq!(on("c:\\apps\\code.exe"), "Code");
        assert_eq!(on("c:\\steam\\steamapps\\common\\half life\\hl.exe"), "Play");
        assert_eq!(on("c:\\steam\\steamapps\\common\\half life 2\\hl.exe"), "Day");
        assert!(is_open("20", &["C:\\steam\\steamapps\\common\\Half Life\\hl.exe".into()], &games));
    }

    #[test]
    fn is_saved_in_a_plain_form() {
        let text = r#"{"set":"A","when":{"kind":"time","from":60,"until":120}}"#;
        assert_eq!(serde_json::from_str::<Scene>(text).unwrap(), time("A", 60, 120, &[]));
    }
}
