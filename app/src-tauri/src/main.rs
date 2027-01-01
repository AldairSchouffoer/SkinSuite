#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod fonts;
mod icon;
mod media;
mod overlays;
mod scenes;
mod search;
mod sets;
mod sound;
mod store;
mod subscribe;
mod system;
mod update;
mod workshop;

use std::collections::BTreeMap;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use skinsuite_core::wallpaper::{self, Effort, Setting, Spread, Values};
use skinsuite_core::games::{self, Game};
use skinsuite_core::{Engine, Item, Outcome, Profile, Selection, State};

use overlays::{Overlays, Screen, Spot};
use subscribe::Downloads;
use system::OwnUse;
use store::{Layout, SetName, Settings, Store, Widgets};

const WALLPAPERS: &str = "wallpaper-engine";

/// Use of the PC without the main window.
#[derive(Default)]
struct Measured(Mutex<Option<OwnUse>>);

type Shown = CheckMenuItem<tauri::Wry>;

pub struct Shared {
    /// One change at a time; the lock also protects the undo history.
    engine: Arc<Mutex<Engine>>,
    store: Arc<Mutex<Store>>,
    overlays: Mutex<Overlays>,
    system: Mutex<system::Monitor>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

impl Shared {
    pub fn store(&self) -> MutexGuard<'_, Store> {
        lock(&self.store)
    }
    pub fn overlays(&self) -> MutexGuard<'_, Overlays> {
        lock(&self.overlays)
    }
}

type Reply<T> = Result<T, String>;

/// Run slow work off the UI thread, since tools can take seconds to respond.
async fn background<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Reply<T> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| e.to_string())
}

async fn with_engine<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce(&Engine) -> skinsuite_core::Result<T> + Send + 'static,
) -> Reply<T> {
    let engine = app.state::<Shared>().engine.clone();
    background(move || work(&lock(&engine)).map_err(|e| e.to_string())).await?
}

// ---------- widgets ----------

/// What the control window and the desktop windows both need to draw widgets.
#[derive(Serialize)]
struct View {
    settings: Settings,
    screens: Vec<Screen>,
    showing: BTreeMap<u32, String>,
    /// How the wallpapers are spread over the screens.
    spread: Spread,
    layouts: BTreeMap<u32, Layout>,
    sets: Vec<SetName>,
    /// Id of the set on the desktop.
    set: String,
    /// The set that turned on by itself.
    scene: Option<String>,
}

fn view(app: &AppHandle) -> View {
    let shared = app.state::<Shared>();
    let screens = shared.overlays().screens.clone();
    let store = shared.store();
    View {
        settings: store.settings().clone(),
        sets: store.sets(),
        set: store.set().to_string(),
        scene: store.scene().map(|s| s.set.clone()),
        showing: screens
            .iter()
            .filter_map(|s| Some((s.index, store.showing(s.index)?.clone())))
            .collect(),
        spread: store.spread(),
        layouts: screens.iter().map(|s| (s.index, store.layout(s.index))).collect(),
        screens,
    }
}

/// Tell every window except the one that made the change.
pub fn emit_state(app: &AppHandle, except: Option<&str>) {
    let view = view(app);
    for label in app.webview_windows().into_keys() {
        if Some(label.as_str()) != except {
            let _ = app.emit_to(&label, "view", &view);
        }
    }
}

/// Pick up wallpaper changes, including those made in Wallpaper Engine itself.
pub fn notice_wallpaper(app: &AppHandle) {
    let shared = app.state::<Shared>();
    let state = lock(&shared.engine).state();
    let Ok(state) = state else { return };
    let active = state.tools.into_iter().find(|t| t.id == WALLPAPERS).map(|t| t.active);
    if take_showing(app, &active.unwrap_or_default()) {
        emit_state(app, None);
        dress_wallpapers(app);
    }
}

/// Keep what is on the screens now. Returns whether that is something new.
fn take_showing(app: &AppHandle, active: &[String]) -> bool {
    let spread = wallpaper::spread().unwrap_or_default();
    let shared = app.state::<Shared>();
    let mut store = shared.store();
    // Both, whatever the first says.
    store.set_showing(active) | store.set_spread(spread)
}

/// Give the wallpapers on the screens the brightness and other settings chosen for them.
fn dress_wallpapers(app: &AppHandle) {
    let shared = app.state::<Shared>();
    let screens: Vec<u32> = shared.overlays().screens.iter().map(|s| s.index).collect();
    let looks: Vec<(u32, Values)> = {
        let store = shared.store();
        let look = |s: u32| Some((store.monitor(s), store.look(store.showing(s)?)?.clone()));
        screens.into_iter().filter_map(look).collect()
    };
    for (monitor, values) in looks {
        if let Err(e) = wallpaper::change(monitor, &values) {
            eprintln!("could not change the wallpaper: {e}");
        }
    }
}

#[tauri::command]
fn get_view(app: AppHandle) -> View {
    view(&app)
}

#[tauri::command]
fn save_layout(app: AppHandle, window: WebviewWindow, screen: u32, widgets: Widgets) {
    app.state::<Shared>().store().set_layout(screen, widgets);
    emit_state(&app, Some(window.label()));
}

#[tauri::command]
fn set_own_layout(app: AppHandle, screen: u32, own: bool) {
    app.state::<Shared>().store().set_own(screen, own);
    emit_state(&app, None);
}

#[tauri::command]
fn add_set(app: AppHandle, name: String, copy: bool) -> Reply<String> {
    let shared = app.state::<Shared>();
    let screens: Vec<u32> = shared.overlays().screens.iter().map(|s| s.index).collect();
    let id = shared.store().add_set(&name, if copy { &screens } else { &[] })?;
    emit_state(&app, None);
    Ok(id)
}

#[tauri::command]
fn rename_set(app: AppHandle, id: String, name: String) -> Reply<()> {
    app.state::<Shared>().store().rename_set(&id, &name)?;
    emit_state(&app, None);
    Ok(())
}

#[tauri::command]
fn delete_set(app: AppHandle, id: String) {
    app.state::<Shared>().store().delete_set(&id);
    emit_state(&app, None);
}

#[tauri::command]
async fn save_settings(app: AppHandle, patch: Value) -> Reply<()> {
    let visible = {
        let shared = app.state::<Shared>();
        let mut store = shared.store();
        let before = store.settings().visible;
        store.patch_settings(patch)?;
        let after = store.settings().visible;
        (before != after).then_some(after)
    };
    if let Some(visible) = visible {
        overlays::set_visible(&app, visible);
        let _ = app.state::<Shown>().set_checked(visible);
    }
    emit_state(&app, None);
    Ok(())
}

#[tauri::command]
async fn arrange(app: AppHandle, screen: Option<u32>) {
    overlays::arrange(&app, screen);
}

#[tauri::command]
fn set_spots(app: AppHandle, screen: u32, spots: Vec<Spot>) {
    app.state::<Shared>().overlays().spots.insert(screen, spots);
}

#[tauri::command]
async fn system_stats(app: AppHandle) -> Reply<system::Stats> {
    background(move || lock(&app.state::<Shared>().system).read()).await
}

#[tauri::command]
async fn file_icon(path: String) -> Reply<Option<Vec<u8>>> {
    background(move || icon::png(&path)).await
}

#[tauri::command]
async fn pick_photos(app: AppHandle, window: WebviewWindow) -> Reply<Vec<String>> {
    let handle = app.clone();
    let picked = background(move || {
        app.dialog()
            .file()
            .set_parent(&window)
            .set_title("Choose pictures")
            .add_filter("Pictures", &["jpg", "jpeg", "png", "webp", "gif", "avif"])
            .blocking_pick_files()
    })
    .await?;
    let mut paths = Vec::new();
    for path in picked.into_iter().flatten().filter_map(|p| p.into_path().ok()) {
        // The interface may only read files chosen here.
        handle.asset_protocol_scope().allow_file(&path).map_err(|e| e.to_string())?;
        paths.push(path.to_string_lossy().into_owned());
    }
    Ok(paths)
}

/// The most a widget file may hold, pictures included.
const FILE_LIMIT: u64 = 50 * 1024 * 1024;

/// Save a widget someone made as a file, to share or keep. False when they cancelled.
#[tauri::command]
async fn save_widget(app: AppHandle, window: WebviewWindow, name: String, text: String) -> Reply<bool> {
    let safe: String = name.chars().map(|c| if c.is_alphanumeric() || " -_".contains(c) { c } else { '-' }).collect();
    let picked = background(move || {
        app.dialog()
            .file()
            .set_parent(&window)
            .set_title("Save your widget")
            .add_filter("Widget", &["widget"])
            .set_file_name(format!("{}.widget", safe.trim()))
            .blocking_save_file()
    })
    .await?;
    let Some(path) = picked.and_then(|p| p.into_path().ok()) else { return Ok(false) };
    std::fs::write(path, text).map_err(|e| e.to_string())?;
    Ok(true)
}

/// The text of a widget file. The interface decides what in it is allowed.
#[tauri::command]
async fn open_widget(app: AppHandle, window: WebviewWindow) -> Reply<Option<String>> {
    let picked = background(move || {
        let dialog = app.dialog().file().set_parent(&window).set_title("Open a widget");
        dialog.add_filter("Widget", &["widget"]).blocking_pick_file()
    })
    .await?;
    let Some(path) = picked.and_then(|p| p.into_path().ok()) else { return Ok(None) };
    if std::fs::metadata(&path).map_err(|e| e.to_string())?.len() > FILE_LIMIT {
        return Err("that file is too large for a widget".into());
    }
    std::fs::read_to_string(path).map(Some).map_err(|_| "that isn't a widget file".into())
}

/// Keep a picture that came with a widget file, and give its path.
#[tauri::command]
async fn keep_picture(app: AppHandle, bytes: Vec<u8>) -> Reply<String> {
    if !(bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP")) {
        return Err("that isn't a picture".into());
    }
    let mut hasher = DefaultHasher::new();
    bytes.hash(&mut hasher);
    let dir = lock(&app.state::<Shared>().engine).dir().join("pictures");
    let path = dir.join(format!("{:016x}.webp", hasher.finish()));
    std::fs::create_dir_all(&dir).and_then(|()| std::fs::write(&path, bytes)).map_err(|e| e.to_string())?;
    app.asset_protocol_scope().allow_file(&path).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
async fn list_fonts() -> Reply<Vec<String>> {
    background(fonts::all).await
}

/// What a music player is playing now.
#[tauri::command]
async fn playing(cover: bool) -> Reply<Option<media::Playing>> {
    background(move || media::now(cover)).await
}

#[tauri::command]
async fn press_player(button: String) -> Reply<()> {
    background(move || media::press(&button)).await
}

#[tauri::command]
async fn slide_player(what: String, to: f64) -> Reply<()> {
    background(move || media::slide(&what, to)).await
}

/// A window with a visualizer says when it wants the sound, and when it doesn't any more.
#[tauri::command]
fn hear_sound(app: AppHandle, window: WebviewWindow, on: bool) {
    sound::listen(&app, window.label().into(), on);
}

#[derive(Serialize)]
struct Shortcut {
    path: String,
    name: String,
}

#[tauri::command]
async fn pick_shortcuts(app: AppHandle, window: WebviewWindow) -> Reply<Vec<Shortcut>> {
    let picked = background(move || {
        let mut dialog = app.dialog().file().set_parent(&window).set_title("Choose apps or files");
        if let Some(data) = std::env::var_os("ProgramData") {
            let menu = Path::new(&data).join("Microsoft\\Windows\\Start Menu\\Programs");
            dialog = dialog.set_directory(menu);
        }
        dialog.blocking_pick_files()
    })
    .await?;
    let paths = picked.unwrap_or_default().into_iter().filter_map(|p| p.into_path().ok());
    Ok(paths
        .map(|p| Shortcut {
            name: p.file_stem().unwrap_or_default().to_string_lossy().into_owned(),
            path: p.to_string_lossy().into_owned(),
        })
        .collect())
}

/// Only opens things the person added to a Shortcuts widget.
#[tauri::command]
async fn launch(app: AppHandle, target: String) -> Reply<()> {
    if !app.state::<Shared>().store().has_shortcut(&target) {
        return Err("that shortcut is no longer saved".into());
    }
    app.opener().open_path(target, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
async fn steam_games(app: AppHandle) -> Reply<Vec<Game>> {
    let games = background(games::games).await?.map_err(|e| e.to_string())?;
    let scope = app.asset_protocol_scope();
    for cover in games.iter().filter_map(|g| g.cover.as_ref()) {
        scope.allow_file(cover).map_err(|e| e.to_string())?;
    }
    Ok(games)
}

#[tauri::command]
async fn play_game(app: AppHandle, id: String) -> Reply<()> {
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
        return Err("that isn't a game".into());
    }
    app.opener().open_url(format!("steam://rungameid/{id}"), None::<&str>).map_err(|e| e.to_string())
}

/// The programs with a window open, to choose one for a scene.
#[tauri::command]
async fn open_programs() -> Reply<Vec<String>> {
    background(scenes::open_programs).await
}

#[tauri::command]
async fn open_in_steam(app: AppHandle, id: String) -> Reply<()> {
    workshop::open(&app, &id)
}

#[tauri::command]
async fn search_workshop(text: String, sort: String, page: u32, no_anime: bool) -> Reply<Vec<search::Found>> {
    background(move || search::search(text.trim(), &sort, page, no_anime)).await?
}

/// Subscribe to a wallpaper and wait until Steam has downloaded it. False when it was cancelled.
#[tauri::command]
async fn download_wallpaper(app: AppHandle, id: String) -> Reply<bool> {
    background(move || {
        app.state::<Downloads>().get(&id, |done, total| {
            let _ = app.emit_to("main", "download", (&id, done, total));
        })
    })
    .await?
}

#[tauri::command]
fn cancel_download(downloads: tauri::State<Downloads>, id: String) {
    downloads.cancel(&id);
}

/// What the app took while its window was closed, once that is known.
#[tauri::command]
fn background_use(measured: tauri::State<Measured>) -> Option<OwnUse> {
    lock(&measured.0).clone()
}

#[tauri::command]
async fn mute(app: AppHandle, on: bool) -> Reply<()> {
    background(move || wallpaper::mute(on)).await?.map_err(|e| e.to_string())?;
    app.state::<Shared>().store().patch_settings(serde_json::json!({ "muted": on }))?;
    emit_state(&app, None);
    Ok(())
}

#[tauri::command]
async fn wallpaper_settings(app: AppHandle, id: String) -> Reply<Vec<Setting>> {
    let look = app.state::<Shared>().store().look(&id).cloned().unwrap_or_default();
    let mut all =
        background(move || wallpaper::settings(&id)).await?.map_err(|e| e.to_string())?;
    for setting in &mut all {
        if let Some(value) = look.get(&setting.name) {
            setting.value = value.clone();
        }
    }
    Ok(all)
}

/// Change the wallpaper on a screen. `keep` is false to go back to how it was made.
#[tauri::command]
async fn change_wallpaper(app: AppHandle, screen: u32, id: String, values: Values, keep: bool) -> Reply<()> {
    let monitor = {
        let shared = app.state::<Shared>();
        let mut store = shared.store();
        if keep {
            store.change_look(&id, values.clone());
        } else {
            store.forget_look(&id);
        }
        // Another wallpaper can be on by now.
        (store.showing(screen) == Some(&id)).then(|| store.monitor(screen))
    };
    match monitor {
        Some(n) => background(move || wallpaper::change(n, &values)).await?.map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

#[tauri::command]
fn get_startup(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_startup(app: AppHandle, on: bool) -> Reply<()> {
    let auto = app.autolaunch();
    if on { auto.enable() } else { auto.disable() }.map_err(|e| e.to_string())
}

/// A new version waits while the editor has changes that aren't on the desktop yet.
#[tauri::command]
fn hold_update(hold: tauri::State<update::Hold>, on: bool) {
    hold.0.store(on, std::sync::atomic::Ordering::Relaxed);
}

// ---------- tools, profiles and undo ----------

#[tauri::command]
async fn get_state(app: AppHandle) -> Reply<State> {
    let state = with_engine(&app, |e| e.state()).await?;
    let active = state.tools.iter().find(|t| t.id == WALLPAPERS).map(|t| t.active.clone());
    if take_showing(&app, &active.unwrap_or_default()) {
        emit_state(&app, None);
        background(move || dress_wallpapers(&app)).await?;
    }
    Ok(state)
}

#[tauri::command]
async fn list_items(app: AppHandle, tool: String) -> Reply<Vec<Item>> {
    let items = with_engine(&app, move |e| e.list(&tool)).await?;
    // The interface may only read the previews and videos themselves.
    let scope = app.asset_protocol_scope();
    for file in items.iter().flat_map(|i| [&i.preview, &i.video]).flatten() {
        scope.allow_file(file).map_err(|e| e.to_string())?;
    }
    Ok(items)
}

/// Show a wallpaper on one screen.
#[tauri::command]
async fn apply_wallpaper(app: AppHandle, screen: u32, id: String) -> Reply<Vec<Outcome>> {
    let monitor = app.state::<Shared>().store().monitor(screen);
    let selection = Selection::from([(WALLPAPERS.to_string(), vec![format!("{id}#{monitor}")])]);
    with_engine(&app, move |e| e.apply("Wallpaper", &selection)).await
}

#[tauri::command]
async fn get_effort() -> Reply<Effort> {
    background(wallpaper::effort).await?.map_err(|e| e.to_string())
}

/// How much work wallpapers may be. Wallpaper Engine restarts for this.
#[tauri::command]
async fn set_effort(app: AppHandle, to: Effort) -> Reply<()> {
    with_engine(&app, move |_| wallpaper::set_effort(&to)).await?;
    if app.state::<Shared>().store().settings().muted {
        let _ = background(|| wallpaper::mute(true)).await?;
    }
    Ok(())
}

/// Give each screen its own wallpaper, or one to all of them. `screen` is the one whose wallpaper stays.
#[tauri::command]
async fn spread_wallpapers(app: AppHandle, to: Spread, screen: u32) -> Reply<()> {
    let (monitors, keep, muted) = {
        let shared = app.state::<Shared>();
        let screens: Vec<u32> = shared.overlays().screens.iter().map(|s| s.index).collect();
        let store = shared.store();
        let monitors: Vec<u32> = screens.into_iter().map(|s| store.monitor(s)).collect();
        (monitors, store.monitor(screen), store.settings().muted)
    };
    with_engine(&app, move |_| wallpaper::set_spread(to, &monitors, keep)).await?;
    background(move || {
        // Wallpaper Engine forgets about muting when it restarts.
        if muted {
            let _ = wallpaper::mute(true);
        }
        notice_wallpaper(&app);
    })
    .await
}

#[tauri::command]
async fn apply(app: AppHandle, label: String, selection: Selection) -> Reply<Vec<Outcome>> {
    let done = with_engine(&app, move |e| e.apply(&label, &selection)).await;
    emit_state(&app, None); // the widget set may have changed
    done
}

#[tauri::command]
async fn restore_original(app: AppHandle) -> Reply<Vec<Outcome>> {
    let done = with_engine(&app, |e| e.restore_original()).await;
    emit_state(&app, None);
    done
}

#[tauri::command]
async fn save_profile(app: AppHandle, profile: Profile) -> Reply<()> {
    with_engine(&app, move |e| e.save_profile(&profile)).await
}

#[tauri::command]
async fn delete_profile(app: AppHandle, name: String) -> Reply<()> {
    let set = name.clone();
    with_engine(&app, move |e| e.delete_profile(&name)).await?;
    app.state::<Shared>().store().forget_scenes(&set);
    emit_state(&app, None);
    Ok(())
}

// ---------- start ----------

pub fn show_main(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }
    // Windows can't make a window while it handles an event, so not on this thread.
    let app = app.clone();
    std::thread::spawn(move || {
        if let Err(e) = open_main(&app) {
            eprintln!("could not open the window: {e}");
        }
    });
}

fn open_main(app: &AppHandle) -> tauri::Result<()> {
    WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
        .title("SkinSuite")
        .inner_size(1360.0, 840.0)
        .min_inner_size(1040.0, 640.0)
        // The app draws its own small buttons, so there is no title bar.
        .decorations(false)
        .maximized(true)
        .build()?;
    Ok(())
}

/// See what the app takes once its window has been closed for a while.
fn measure_later(app: AppHandle) {
    std::thread::spawn(move || {
        let closed = || app.get_webview_window("main").is_none();
        std::thread::sleep(Duration::from_secs(60));
        if !closed() {
            return;
        }
        let found = system::own_use(Duration::from_secs(10));
        if closed() {
            *lock(&app.state::<Measured>().0) = Some(found);
        }
    });
}

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let visible = app.state::<Shared>().store().settings().visible;
    let open = MenuItem::with_id(app, "open", "Open SkinSuite", true, None::<&str>)?;
    let shown =
        CheckMenuItem::with_id(app, "visible", "Show widgets", true, visible, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let line = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &shown, &line, &quit])?;
    app.manage::<Shown>(shown);
    let mut tray = TrayIconBuilder::new()
        .tooltip("SkinSuite")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "visible" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    let visible = !app.state::<Shared>().store().settings().visible;
                    let _ = save_settings(app, serde_json::json!({ "visible": visible })).await;
                });
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

/// The recent wallpapers and the theme are in the window's own data, in a folder with
/// the app's identifier. It moves along from the app's earlier name, ThunderSkin.
fn move_window_data() {
    // A test copy must not touch the real one.
    if std::env::var_os("SKINSUITE_CONFIG_DIR").is_some() {
        return;
    }
    let Some(local) = std::env::var_os("LOCALAPPDATA").map(std::path::PathBuf::from) else { return };
    let (old, new) = (local.join("dev.thunderskin.desktop"), local.join("dev.skinsuite.desktop"));
    if new.exists() || !old.is_dir() {
        return;
    }
    // After an update, the old version's window can hold on to it for a moment.
    for _ in 0..20 {
        if std::fs::rename(&old, &new).is_ok() {
            return;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

fn main() {
    // The app starts itself like this to download a wallpaper, see subscribe.rs.
    if let Some(code) = subscribe::run_as_helper() {
        std::process::exit(code);
    }
    update::wait_for_old();
    move_window_data();
    let mut engine = Engine::open_default().expect("could not open the settings folder");
    let store = Store::open(engine.dir().join("widgets.json"));
    let photos = store.photos();
    let store = Arc::new(Mutex::new(store));
    engine.add_adapter(Box::new(sets::WidgetSets(store.clone())));
    let shared = Shared {
        engine: Arc::new(Mutex::new(engine)),
        store,
        overlays: Mutex::default(),
        system: Mutex::new(system::Monitor::new()),
    };
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show_main(app)))
        .plugin(tauri_plugin_autostart::Builder::new().args(["--hidden"]).build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(shared)
        .manage(Downloads::default())
        .manage(Measured::default())
        .manage(update::Hold::default())
        .manage(sound::Listeners::default())
        .setup(move |app| {
            for photo in &photos {
                let _ = app.asset_protocol_scope().allow_file(photo);
            }
            // Before the wallpapers are listed for the first time.
            if let Err(error) = skinsuite_core::visualizer::install() {
                eprintln!("the visualizer wallpapers couldn't be put in Wallpaper Engine: {error}");
            }
            build_tray(app)?;
            if !std::env::args().any(|a| a == "--hidden") {
                open_main(app.handle())?;
            }
            overlays::run(app.handle().clone());
            scenes::run(app.handle().clone());
            update::run(app.handle().clone());
            // The app may have moved to another folder since this was turned on.
            let auto = app.autolaunch();
            if !cfg!(debug_assertions) && auto.is_enabled().unwrap_or(false) {
                let _ = auto.enable();
            }
            // Wallpaper Engine forgets about muting when it restarts.
            if app.state::<Shared>().store().settings().muted {
                std::thread::spawn(|| wallpaper::mute(true));
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the main window frees its memory. The widgets go on; Quit is in the tray.
            if matches!(event, tauri::WindowEvent::Destroyed) && window.label() == "main" {
                // Changes that weren't used are gone with the window.
                window.state::<update::Hold>().0.store(false, std::sync::atomic::Ordering::Relaxed);
                measure_later(window.app_handle().clone());
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_view,
            save_layout,
            add_set,
            rename_set,
            delete_set,
            set_own_layout,
            save_settings,
            arrange,
            set_spots,
            system_stats,
            file_icon,
            pick_photos,
            save_widget,
            open_widget,
            keep_picture,
            list_fonts,
            playing,
            press_player,
            slide_player,
            hear_sound,
            pick_shortcuts,
            launch,
            steam_games,
            play_game,
            open_programs,
            open_in_steam,
            search_workshop,
            download_wallpaper,
            cancel_download,
            background_use,
            mute,
            wallpaper_settings,
            change_wallpaper,
            get_startup,
            set_startup,
            hold_update,
            get_state,
            list_items,
            apply_wallpaper,
            spread_wallpapers,
            get_effort,
            set_effort,
            apply,
            restore_original,
            save_profile,
            delete_profile
        ])
        .build(tauri::generate_context!())
        .expect("could not start SkinSuite")
        .run(|app, event| match event {
            // Without a code it is only because no window is open.
            tauri::RunEvent::ExitRequested { code: None, api, .. } => api.prevent_exit(),
            tauri::RunEvent::Exit => {
                let _ = app.state::<Shared>().store().flush();
            }
            _ => {}
        });
}
