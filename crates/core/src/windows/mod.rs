//! Everything that only works on Windows lives in this module.

pub mod rainmeter;
pub mod wallpaper_engine;

use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use windows::Win32::Foundation::{
    CloseHandle, SetHandleInformation, HANDLE_FLAGS, HANDLE_FLAG_INHERIT, HWND, LPARAM, WPARAM,
};
use windows::core::BOOL;
use windows::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindowThreadProcessId, PostMessageW, PostThreadMessageW, WM_CLOSE, WM_QUIT,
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
    !processes(names).is_empty()
}

/// Number and name of every running program with one of these names.
fn processes(names: &[&str]) -> Vec<(u32, String)> {
    // SAFETY: the handle is checked and closed, and `dwSize` is set as required.
    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return Vec::new();
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut found = Vec::new();
        let mut more = Process32FirstW(snapshot, &mut entry).is_ok();
        while more {
            let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(0);
            let exe = String::from_utf16_lossy(&entry.szExeFile[..len]);
            if names.iter().any(|n| exe.eq_ignore_ascii_case(n)) {
                found.push((entry.th32ProcessID, exe));
            }
            more = Process32NextW(snapshot, &mut entry).is_ok();
        }
        let _ = CloseHandle(snapshot);
        found
    }
}

/// Close these programs: first ask like Windows does, and only then insist.
fn close(names: &[&str]) -> Result<()> {
    let gone = || !process_running(names);
    for message in [WM_CLOSE, WM_QUIT] {
        let pids: Vec<u32> = processes(names).into_iter().map(|(pid, _)| pid).collect();
        for (window, _, thread) in windows_of(&pids) {
            // SAFETY: posting to a window or thread that is gone by now only fails.
            unsafe {
                let _ = if message == WM_CLOSE {
                    PostMessageW(Some(window), WM_CLOSE, WPARAM(0), LPARAM(0))
                } else {
                    PostThreadMessageW(thread, WM_QUIT, WPARAM(0), LPARAM(0))
                };
            }
        }
        if wait_until("still open", 4, gone).is_ok() {
            return Ok(());
        }
    }
    for (pid, _) in processes(names) {
        // SAFETY: the handle is checked and closed.
        unsafe {
            if let Ok(process) = OpenProcess(PROCESS_TERMINATE, false, pid) {
                let _ = TerminateProcess(process, 0);
                let _ = CloseHandle(process);
            }
        }
    }
    wait_until("it didn't close", 5, gone)
}

/// The windows of these programs, each with its program and thread.
fn windows_of(pids: &[u32]) -> Vec<(HWND, u32, u32)> {
    unsafe extern "system" fn add(window: HWND, all: LPARAM) -> BOOL {
        let mut pid = 0;
        // SAFETY: `all` is the list below, which outlives EnumWindows.
        unsafe {
            let thread = GetWindowThreadProcessId(window, Some(&mut pid));
            (*(all.0 as *mut Vec<(HWND, u32, u32)>)).push((window, pid, thread));
        }
        true.into()
    }
    let mut all: Vec<(HWND, u32, u32)> = Vec::new();
    // SAFETY: the callback only runs during this call.
    let _ = unsafe { EnumWindows(Some(add), LPARAM(&raw mut all as isize)) };
    all.retain(|(_, pid, _)| pids.contains(pid));
    all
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
