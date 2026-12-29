//! One transparent window per screen that draws the widgets on the desktop.

use std::collections::HashMap;
use std::time::Duration;

use serde::Serialize;
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

use crate::{emit_state, notice_wallpaper, Shared};

const PREFIX: &str = "overlay-";

#[derive(Clone, PartialEq, Serialize)]
pub struct Screen {
    pub index: u32,
    pub label: String,
    /// Size in CSS pixels, as the interface sees it.
    pub width: f64,
    pub height: f64,
    /// Where Windows has it, to show screens in the order they stand in.
    pub x: i32,
    pub y: i32,
    #[serde(skip)]
    position: PhysicalPosition<i32>,
    #[serde(skip)]
    size: PhysicalSize<u32>,
    #[serde(skip)]
    scale: f64,
}

/// `[left, top, right, bottom]` in CSS pixels.
pub type Spot = [f64; 4];

#[derive(Default)]
pub struct Overlays {
    pub screens: Vec<Screen>,
    /// Places that take clicks; everywhere else they reach the desktop.
    pub spots: HashMap<u32, Vec<Spot>>,
    clickable: Option<u32>,
    /// The window of each screen, as Windows knows it.
    handles: HashMap<u32, isize>,
    /// Windows that stay under ours whatever we do.
    stubborn: HashMap<isize, u32>,
    pub arranging: Option<u32>,
}

impl Overlays {
    fn idle(&self) -> bool {
        self.spots.values().all(Vec::is_empty) && self.clickable.is_none()
    }
}

/// Screens with the main one first, then from left to right.
fn read_screens(app: &AppHandle) -> Vec<Screen> {
    let primary = app.primary_monitor().ok().flatten().map(|m| *m.position());
    let mut monitors = app.available_monitors().unwrap_or_default();
    monitors.sort_by_key(|m| (Some(*m.position()) != primary, m.position().x, m.position().y));
    monitors
        .iter()
        .enumerate()
        .map(|(i, m)| {
            let area = m.work_area();
            // One pixel short, so nothing mistakes it for a full-screen game.
            let size = PhysicalSize::new(area.size.width, area.size.height.saturating_sub(1));
            Screen {
                index: i as u32,
                label: if i == 0 { "Main screen".into() } else { format!("Screen {}", i + 1) },
                width: size.width as f64 / m.scale_factor(),
                height: size.height as f64 / m.scale_factor(),
                x: m.position().x,
                y: m.position().y,
                position: area.position,
                size,
                scale: m.scale_factor(),
            }
        })
        .collect()
}

fn window(app: &AppHandle, index: u32) -> Option<WebviewWindow> {
    app.get_webview_window(&format!("{PREFIX}{index}"))
}

fn place(win: &WebviewWindow, screen: &Screen) {
    // Moving to a screen with another scale resizes the window, so size it last.
    let _ = win.set_position(screen.position);
    let _ = win.set_size(screen.size);
}

fn open(app: &AppHandle, screen: &Screen, visible: bool) -> tauri::Result<()> {
    let url = format!("overlay.html?screen={}", screen.index);
    let win = WebviewWindowBuilder::new(
        app,
        format!("{PREFIX}{}", screen.index),
        WebviewUrl::App(url.into()),
    )
    .title("Widgetengine widgets")
    .transparent(true)
    .decorations(false)
    .shadow(false)
    .resizable(false)
    .skip_taskbar(true)
    .focused(false)
    .focusable(false)
    .visible(false)
    .build()?;
    place(&win, screen);
    win.set_ignore_cursor_events(true)?;
    if visible {
        win.show()?;
    }
    desktop::pin(&win);
    if let Some(handle) = desktop::handle(&win) {
        app.state::<Shared>().overlays().handles.insert(screen.index, handle);
    }
    Ok(())
}

/// Put widgets that ended up over an app back on the desktop. That happens when "show desktop"
/// is turned off again, or when a click on a widget makes Windows raise it.
fn keep_down(app: &AppHandle) {
    let shared = app.state::<Shared>();
    let sunk: Vec<u32> = {
        let mut overlays = shared.overlays();
        let arranging = overlays.arranging;
        let handles = overlays.handles.clone();
        let above = handles.into_iter().filter(|(screen, _)| Some(*screen) != arranging);
        above
            .filter_map(|(screen, handle)| {
                let covered = desktop::covered_app(handle)?;
                // Another program can want to be at the bottom too. Don't fight over it.
                let tries = overlays.stubborn.entry(covered).or_default();
                *tries += 1;
                (*tries <= 20).then_some(screen)
            })
            .collect()
    };
    for win in sunk.into_iter().filter_map(|i| window(app, i)) {
        desktop::pin(&win);
    }
}

/// Match the windows to the connected screens. Also restores windows that
/// disappeared, which happens when Explorer restarts.
pub fn sync(app: &AppHandle) {
    let shared = app.state::<Shared>();
    let screens = read_screens(app);
    if screens.is_empty() {
        return; // Nothing is connected, for example while the PC wakes up.
    }
    let changed = {
        let mut overlays = shared.overlays();
        let changed = overlays.screens != screens;
        overlays.screens = screens.clone();
        changed
    };
    let visible = shared.store().settings().visible;
    for label in app.webview_windows().into_keys() {
        let index = label.strip_prefix(PREFIX).and_then(|n| n.parse::<usize>().ok());
        if index.is_some_and(|i| i >= screens.len()) {
            if let Some(win) = app.get_webview_window(&label) {
                let _ = win.destroy();
            }
        }
    }
    for screen in &screens {
        match window(app, screen.index) {
            Some(win) if changed => place(&win, screen),
            Some(_) => {}
            None => {
                if let Err(e) = open(app, screen, visible) {
                    eprintln!("could not open widgets on {}: {e}", screen.label);
                }
            }
        }
    }
    if changed {
        emit_state(app, None);
    }
}

pub fn set_visible(app: &AppHandle, visible: bool) {
    for (label, win) in app.webview_windows() {
        if label.starts_with(PREFIX) {
            let _ = if visible { win.show() } else { win.hide() };
            if visible {
                desktop::pin(&win);
            }
        }
    }
}

/// Bring one screen's widgets to the front for editing, or finish with `None`.
pub fn arrange(app: &AppHandle, index: Option<u32>) {
    let shared = app.state::<Shared>();
    let previous = std::mem::replace(&mut shared.overlays().arranging, index);
    if let Some(win) = previous.and_then(|i| window(app, i)) {
        let _ = win.emit_to(win.label(), "mode", "live");
        let _ = win.set_always_on_top(false);
        let _ = win.set_focusable(false);
        let _ = win.set_ignore_cursor_events(true);
        if !shared.store().settings().visible {
            let _ = win.hide();
        }
        desktop::pin(&win);
    }
    match index.and_then(|i| window(app, i)) {
        Some(win) => {
            if let Some(main) = app.get_webview_window("main") {
                let _ = main.hide();
            }
            let _ = win.set_ignore_cursor_events(false);
            let _ = win.set_focusable(true);
            let _ = win.set_always_on_top(true);
            let _ = win.show();
            let _ = win.set_focus();
            let _ = win.emit_to(win.label(), "mode", "arrange");
        }
        None => {
            shared.overlays().arranging = None;
            crate::show_main(app);
        }
    }
}

/// Let clicks through except on tasks and shortcuts.
fn follow_cursor(app: &AppHandle) {
    let shared = app.state::<Shared>();
    // Nearly always there is nothing to click, and then this costs nothing.
    if shared.overlays().idle() {
        return;
    }
    // Asking for the pointer waits for the main thread, which may itself be
    // waiting for our lock. So never ask while holding it.
    let cursor = app.cursor_position();
    let (before, now) = {
        let mut overlays = shared.overlays();
        if overlays.idle() || overlays.arranging.is_some() {
            overlays.clickable = None;
            return;
        }
        // Dragging a slider goes on outside the widget.
        if overlays.clickable.is_some() && desktop::pressed() {
            return;
        }
        let Ok(cursor) = cursor else { return };
        let over = overlays.screens.iter().find(|s| {
            let x = (cursor.x - s.position.x as f64) / s.scale;
            let y = (cursor.y - s.position.y as f64) / s.scale;
            overlays.spots.get(&s.index).is_some_and(|spots| {
                spots.iter().any(|[l, t, r, b]| x >= *l && x < *r && y >= *t && y < *b)
            })
        });
        let now = over.map(|s| s.index);
        (std::mem::replace(&mut overlays.clickable, now), now)
    };
    if before != now {
        for (index, through) in [(before, true), (now, false)] {
            if let Some(win) = index.and_then(|i| window(app, i)) {
                let _ = win.set_ignore_cursor_events(through);
                if through {
                    // The window doesn't notice by itself that the pointer left.
                    let _ = win.emit_to(win.label(), "away", ());
                }
                desktop::unlist(&win);
            }
        }
    }
}

/// Background upkeep for the life of the app.
pub fn run(app: AppHandle) {
    std::thread::spawn(move || {
        let mut quiet = false;
        for tick in 0u64.. {
            follow_cursor(&app);
            if tick % 4 == 0 {
                keep_down(&app);
            }
            if tick % 1200 == 0 {
                app.state::<Shared>().overlays().stubborn.clear();
            }
            if tick % 10 == 0 {
                if let Err(e) = app.state::<Shared>().store().flush() {
                    eprintln!("could not save widgets: {e}");
                }
            }
            if tick % 40 == 0 {
                sync(&app);
                // Nothing on the desktop needs to move behind a full-screen game.
                let busy = crate::update::busy();
                if busy != quiet || tick % 1200 == 0 {
                    quiet = busy;
                    let _ = app.emit("quiet", quiet);
                }
            }
            if tick % 600 == 0 {
                notice_wallpaper(&app);
            }
            std::thread::sleep(Duration::from_millis(50));
        }
    });
}

#[cfg(windows)]
mod desktop {
    use tauri::WebviewWindow;
    use windows::core::w;
    use windows::Win32::Foundation::{HWND, RECT};
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowW, GetClassNameW, GetWindow, GetWindowLongPtrW, GetWindowRect, IsIconic,
        IsWindowVisible, SetWindowLongPtrW, SetWindowPos, GWLP_HWNDPARENT, GWL_EXSTYLE,
        GW_HWNDNEXT, HWND_BOTTOM, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, WS_EX_APPWINDOW,
        WS_EX_TOOLWINDOW,
    };

    pub fn handle(win: &WebviewWindow) -> Option<isize> {
        win.hwnd().ok().map(|h| h.0 as isize)
    }

    /// The app window right under ours, or `None` when ours lies on the desktop as it should.
    pub fn covered_app(ours: isize) -> Option<isize> {
        let mut at = HWND(ours as *mut _);
        // SAFETY: these only read. A window that is gone ends the search or is skipped.
        unsafe {
            if !IsWindowVisible(at).as_bool() {
                return None;
            }
            for _ in 0..500 {
                at = GetWindow(at, GW_HWNDNEXT).ok()?;
                let mut name = [0; 32];
                let length = GetClassNameW(at, &mut name).max(0) as usize;
                if matches!(String::from_utf16_lossy(&name[..length]).as_str(), "Progman" | "WorkerW") {
                    return None;
                }
                let style = GetWindowLongPtrW(at, GWL_EXSTYLE);
                if !IsWindowVisible(at).as_bool()
                    || IsIconic(at).as_bool()
                    || style & WS_EX_TOOLWINDOW.0 as isize != 0
                {
                    continue;
                }
                // Store apps leave hidden windows that still count as visible.
                let mut cloaked = 0u32;
                let _ = DwmGetWindowAttribute(at, DWMWA_CLOAKED, (&raw mut cloaked).cast(), 4);
                let mut area = RECT::default();
                let _ = GetWindowRect(at, &mut area);
                if cloaked == 0 && area.right > area.left && area.bottom > area.top {
                    return Some(at.0 as isize);
                }
            }
        }
        None
    }

    /// Whether the left mouse button is down.
    pub fn pressed() -> bool {
        // SAFETY: only asks.
        unsafe { GetAsyncKeyState(i32::from(VK_LBUTTON.0)) < 0 }
    }

    /// Keep a window out of Alt+Tab and Task View. Tauri sets the window styles
    /// again when it changes what a window does with clicks, so repeat this then.
    pub fn unlist(win: &WebviewWindow) {
        let target = win.clone();
        let _ = win.run_on_main_thread(move || {
            let Ok(hwnd) = target.hwnd().map(|h| HWND(h.0)) else { return };
            // SAFETY: `hwnd` is our own live window.
            unsafe {
                let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
                let style = style & !(WS_EX_APPWINDOW.0 as isize) | WS_EX_TOOLWINDOW.0 as isize;
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style);
            }
        });
    }

    /// Keep a window under every app and above the wallpaper, also after Win+D.
    pub fn pin(win: &WebviewWindow) {
        unlist(win);
        let target = win.clone();
        // Window ownership may only be changed from the thread that made it.
        let _ = win.run_on_main_thread(move || {
            // Tauri may use another version of the `windows` crate than we do.
            let Ok(hwnd) = target.hwnd().map(|h| HWND(h.0)) else { return };
            // SAFETY: `hwnd` is our own live window; a missing desktop is skipped.
            unsafe {
                if let Ok(desktop) = FindWindowW(w!("Progman"), None) {
                    SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, desktop.0 as isize);
                }
                let keep = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE;
                let _ = SetWindowPos(hwnd, Some(HWND_BOTTOM), 0, 0, 0, 0, keep);
            }
        });
    }
}

#[cfg(not(windows))]
mod desktop {
    pub fn pin(win: &tauri::WebviewWindow) {
        let _ = win.set_always_on_bottom(true);
    }
    pub fn unlist(_: &tauri::WebviewWindow) {}
    pub fn pressed() -> bool {
        false
    }
    pub fn handle(_: &tauri::WebviewWindow) -> Option<isize> {
        None
    }
    pub fn covered_app(_: isize) -> Option<isize> {
        None
    }
}
