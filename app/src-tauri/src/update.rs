//! Changing to a new version by itself.
//!
//! Put `Widgetengine.new.exe` beside the app, and it takes the app's place and opens.
//! The version before it stays as `Widgetengine.old.exe`.

use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::time::Duration;

use sysinfo::{Pid, ProcessesToUpdate, System};
use tauri::{AppHandle, Manager};

use crate::Shared;

const AFTER: &str = "--after";

/// The editor has changes that aren't on the desktop yet, and they would be lost.
#[derive(Default)]
pub struct Hold(pub AtomicBool);

pub fn run(app: AppHandle) {
    let Ok(exe) = std::env::current_exe() else { return };
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(2));
        let new = beside(&exe, "new");
        if !new.exists() || app.state::<Hold>().0.load(Relaxed) || busy() {
            continue;
        }
        let _ = app.state::<Shared>().store().flush();
        match swap(&exe) {
            Ok(()) => {
                let me = std::process::id().to_string();
                match Command::new(&exe).args([AFTER, &me]).spawn() {
                    Ok(_) => return app.exit(0),
                    Err(e) => eprintln!("could not open the new version: {e}"),
                }
                let _ = std::fs::rename(beside(&exe, "old"), &exe);
            }
            Err(e) => eprintln!("could not change to the new version: {e}"),
        }
        std::thread::sleep(Duration::from_secs(30));
    });
}

/// `Widgetengine.exe` becomes `Widgetengine.<kind>.exe`.
fn beside(exe: &Path, kind: &str) -> PathBuf {
    exe.with_extension(format!("{kind}.exe"))
}

/// Windows lets a program that is running change its name, only not be overwritten.
fn swap(exe: &Path) -> std::io::Result<()> {
    let (old, new) = (beside(exe, "old"), beside(exe, "new"));
    let _ = std::fs::remove_file(&old);
    std::fs::rename(exe, &old)?;
    std::fs::rename(&new, exe).inspect_err(|_| {
        let _ = std::fs::rename(&old, exe);
    })
}

/// Only one copy can be open, so a new version first waits until the old one is gone.
pub fn wait_for_old() {
    let mut args = std::env::args().skip_while(|a| a != AFTER).skip(1);
    let Some(pid) = args.next().and_then(|p| p.parse().ok()).map(Pid::from_u32) else { return };
    let mut system = System::new();
    for _ in 0..100 {
        system.refresh_processes(ProcessesToUpdate::Some(&[pid]), true);
        if system.process(pid).is_none() {
            return;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

/// A game or presentation fills the screen, and a window opening would get in its way.
#[cfg(windows)]
pub fn busy() -> bool {
    use windows::Win32::UI::Shell::{
        SHQueryUserNotificationState, QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
    };
    // SAFETY: only asks.
    let state = unsafe { SHQueryUserNotificationState() };
    state.is_ok_and(|s| [QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN].contains(&s))
}

#[cfg(not(windows))]
pub fn busy() -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_version_takes_the_place_of_the_old_one() {
        let dir = std::env::temp_dir().join(format!("widgetengine-update-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("Widgetengine.exe");
        let read = |path: &Path| std::fs::read_to_string(path).unwrap();
        for (path, text) in [(exe.clone(), "2"), (beside(&exe, "new"), "3"), (beside(&exe, "old"), "1")] {
            std::fs::write(path, text).unwrap();
        }
        swap(&exe).unwrap();
        assert_eq!((read(&exe).as_str(), read(&dir.join("Widgetengine.old.exe")).as_str()), ("3", "2"));
        // Without a new version, everything stays.
        assert!(swap(&exe).is_err());
        assert_eq!(read(&exe), "3");
        std::fs::remove_dir_all(dir).unwrap();
    }
}
