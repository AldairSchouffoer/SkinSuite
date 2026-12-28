//! Everything that only works on Windows lives in this module.

pub mod rainmeter;
pub mod wallpaper_engine;

use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use windows::Win32::Foundation::{
    CloseHandle, SetHandleInformation, HANDLE_FLAGS, HANDLE_FLAG_INHERIT,
};
use windows::Win32::System::Console::{
    GetStdHandle, STD_ERROR_HANDLE, STD_INPUT_HANDLE, STD_OUTPUT_HANDLE,
};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};

use crate::{Error, Result};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn process_running(names: &[&str]) -> bool {
    // SAFETY: the handle is checked and closed, and `dwSize` is set as required.
    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return false;
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut found = false;
        let mut more = Process32FirstW(snapshot, &mut entry).is_ok();
        while more && !found {
            let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(0);
            let exe = String::from_utf16_lossy(&entry.szExeFile[..len]);
            found = names.iter().any(|n| exe.eq_ignore_ascii_case(n));
            more = Process32NextW(snapshot, &mut entry).is_ok();
        }
        let _ = CloseHandle(snapshot);
        found
    }
}

/// Stop launched tools from inheriting our input and output. Otherwise a script
/// reading our output would wait until a long-running tool like Rainmeter closes.
fn keep_std_handles_private() {
    for id in [STD_INPUT_HANDLE, STD_OUTPUT_HANDLE, STD_ERROR_HANDLE] {
        // SAFETY: only changes a flag on handles this process owns; without a
        // console the calls fail harmlessly.
        unsafe {
            if let Ok(handle) = GetStdHandle(id) {
                let _ = SetHandleInformation(handle, HANDLE_FLAG_INHERIT.0, HANDLE_FLAGS(0));
            }
        }
    }
}

/// Start a program without waiting for it or showing a console.
fn launch(exe: &Path, args: &[&str]) -> Result<()> {
    keep_std_handles_private();
    Command::new(exe)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()?;
    Ok(())
}

/// Run a program with its arguments exactly as written, for tools that read the whole line themselves.
fn launch_line(exe: &Path, line: &str) -> Result<()> {
    keep_std_handles_private();
    let mut child = Command::new(exe)
        .raw_arg(line)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()?;
    // It passes the line on and stops. Not worth failing over when that takes long.
    let _ = wait_until("no answer", 2, || !matches!(child.try_wait(), Ok(None)));
    Ok(())
}

/// Poll until `check` holds; the tools don't report success themselves.
fn wait_until(what: &str, seconds: u64, mut check: impl FnMut() -> bool) -> Result<()> {
    let deadline = Instant::now() + Duration::from_secs(seconds);
    while !check() {
        if Instant::now() > deadline {
            return Err(Error::msg(format!("{what} (waited {seconds} seconds)")));
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    Ok(())
}
