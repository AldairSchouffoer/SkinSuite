use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, UNIX_EPOCH};

use serde::Deserialize;
use serde_json::{json, Value};
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;

use super::{close, launch, processes, launch_line, process_running, wait_until};
use crate::text::{decode, steam_libraries};
use crate::wallpaper::{
    read_settings, uses_scheme, Effort, Setting, Spread, Values, BASIC, COLORS_ON, SCHEME,
};
use crate::{Adapter, Error, Item, Result};

const NAME: &str = "Wallpaper Engine";
const STEAM_APP: &str = "431960";
const PROCESSES: [&str; 2] = ["wallpaper64.exe", "wallpaper32.exe"];

pub struct WallpaperEngine;

/// Monitor number -> wallpaper file.
type Monitors = BTreeMap<u32, String>;

#[derive(Deserialize)]
struct Project {
    title: Option<String>,
    #[serde(rename = "type")]
    kind: Option<String>,
    file: Option<String>,
    preview: Option<String>,
    contentrating: Option<String>,
    #[serde(default)]
    tags: Vec<String>,
    /// Set on presets: the workshop id of the wallpaper whose settings they change.
    dependency: Option<String>,
}

impl Project {
    fn runs_program(&self) -> bool {
        self.kind.as_ref().is_some_and(|k| k.eq_ignore_ascii_case("application"))
            || self.file.as_ref().is_some_and(|f| f.to_lowercase().ends_with(".exe"))
    }

    /// "Application" wallpapers run arbitrary programs, so leave them out.
    fn allowed(&self) -> bool {
        !self.runs_program() && suitable_for_everyone(self.contentrating.as_deref())
    }

    /// `base` finds the wallpaper a preset changes. Presets usually have no file
    /// of their own, so what they show depends on it.
    fn listed(&self, base: impl FnOnce(&str) -> Option<Project>) -> bool {
        self.allowed()
            && match &self.dependency {
                Some(id) => base(id).is_some_and(|b| b.file.is_some() && b.allowed()),
                None => self.file.is_some(),
            }
    }
}

/// The one user's part of `config.json`.
fn user_part<'a>(config: &'a Value, user: &str) -> Option<&'a Value> {
    config.as_object()?.iter().find(|(name, _)| name.eq_ignore_ascii_case(user)).map(|(_, p)| p)
}

/// What was changed before about a wallpaper, on any monitor. `matches` picks its file.
fn saved_values(config: &Value, user: &str, matches: impl Fn(&str) -> bool) -> Values {
    let files = user_part(config, user).and_then(|p| p["wproperties"].as_object());
    files
        .into_iter()
        .flatten()
        .filter(|(file, _)| matches(file))
        .filter_map(|(_, monitors)| monitors.as_object())
        .flat_map(|monitors| monitors.values())
        .filter_map(Value::as_object)
        .flatten()
        .map(|(name, value)| (name.clone(), value.clone()))
        .collect()
}

fn user_name() -> String {
    std::env::var("USERNAME").unwrap_or_default()
}

pub fn folder() -> Result<PathBuf> {
    Ok(install()?.dir)
}

fn running_install() -> Result<Install> {
    if !process_running(&PROCESSES) {
        return Err(Error::msg("Wallpaper Engine isn't running: start it, then try again"));
    }
    install()
}

pub fn mute(on: bool) -> Result<()> {
    launch(&running_install()?.exe(), &["-control", if on { "mute" } else { "unmute" }])
}

pub fn change(monitor: u32, values: &Values) -> Result<()> {
    // One at a time, or an older value of a slider could arrive last.
    static ORDER: Mutex<()> = Mutex::new(());
    let _turn = ORDER.lock().unwrap_or_else(|e| e.into_inner());
    let install = running_install()?;
    let monitor = install.monitors().map_or(monitor, |m| known_monitor(&m, install.spread(), monitor));
    // Wallpaper Engine cuts the settings out of the line itself, so quotes must stay as they are.
    let json = serde_json::to_string(values)?;
    let line = format!("-control applyProperties -properties RAW~({json})~END -monitor {monitor}");
    launch_line(&install.exe(), &line)
}

pub fn settings(id: &str) -> Result<Vec<Setting>> {
    let install = install()?;
    let dir = install.folder(id).ok_or_else(|| Error::msg("wallpaper not found"))?;
    let read = |dir: &Path| -> Option<Value> {
        serde_json::from_str(&decode(&fs::read(dir.join("project.json")).ok()?)).ok()
    };
    let project = read(&dir).unwrap_or_default();
    // A preset has the settings of the wallpaper it changes.
    let base = project["dependency"].as_str().and_then(|d| read(&install.folder(d)?));
    let config: Value = fs::read(install.dir.join("config.json"))
        .ok()
        .and_then(|t| serde_json::from_str(&decode(&t)).ok())
        .unwrap_or_default();
    let mut saved = project["preset"].as_object().cloned().unwrap_or_default();
    saved.extend(saved_values(&config, &user_name(), |f| install.id_of(f).as_deref() == Some(id)));

    let colors_on = saved.get(COLORS_ON).and_then(Value::as_bool).unwrap_or(false);
    let basic = BASIC.into_iter().map(|name| Setting {
        name: name.into(),
        label: String::new(),
        kind: "slider".into(),
        value: 50.into(),
        default: 50.into(),
        min: Some(0.0),
        max: Some(100.0),
        choices: Vec::new(),
        when: None,
    });
    let mut all: Vec<Setting> = basic.chain(read_settings(base.as_ref().unwrap_or(&project))).collect();
    if all.iter().any(|s| s.name == SCHEME) {
        let from = project["dependency"].as_str().and_then(|d| install.folder(d)).unwrap_or(dir);
        if !uses_scheme(&from) {
            all.retain(|s| s.name != SCHEME);
        }
    }
    for setting in &mut all {
        if setting.name.starts_with("wec_") && !colors_on {
            continue;
        }
        if let Some(value) = saved.get(&setting.name) {
            setting.value = value.clone();
        }
    }
    Ok(all)
}

pub fn spread() -> Result<Spread> {
    Ok(spread_of(&install()?.config()?, &user_name()))
}

/// Spread the wallpapers another way. `monitors` are all that are there, and the
/// wallpaper of monitor `keep` goes on when there is one for all.
///
/// Wallpaper Engine has no command for this and only reads it when it starts, so it restarts.
pub fn set_spread(to: Spread, monitors: &[u32], keep: u32) -> Result<()> {
    running_install()?.respread(to, monitors, |found| found.get(&keep).cloned())
}

pub fn effort() -> Result<Effort> {
    Ok(effort_of(&install()?.config()?, &user_name()))
}

pub fn set_effort(to: &Effort) -> Result<()> {
    let user = user_name();
    running_install()?.edit(|config| take_effort(config, &user, to), |config| effort_of(config, &user) == *to)
}

fn effort_of(config: &Value, user: &str) -> Effort {
    let own = user_part(config, user).and_then(|p| p.pointer("/general/user"));
    let own = own.unwrap_or(&Value::Null);
    Effort {
        quality: own["preset"].as_str().unwrap_or_default().into(),
        fps: own["fps"].as_u64().unwrap_or(30) as u32,
        pause: own["playbackfocus"].as_str().is_some_and(|p| p != "run"),
    }
}

fn take_effort(config: &mut Value, user: &str, to: &Effort) -> Result<()> {
    let now = effort_of(config, user);
    let part = config
        .as_object_mut()
        .and_then(|users| users.iter_mut().find(|(name, _)| name.eq_ignore_ascii_case(user)))
        .and_then(|(_, p)| p.pointer_mut("/general/user"))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| Error::msg("Wallpaper Engine has no settings yet"))?;
    if to.quality != now.quality {
        // The same as the buttons in Wallpaper Engine's own settings.
        let (msaa, post, reflection, shadows, soft, ssao) = match to.quality.as_str() {
            "low" => ("none", "disabled", false, "low", false, "disabled"),
            "medium" => ("none", "enabled", true, "medium", false, "disabled"),
            "high" => ("x2", "enabled", true, "high", false, "high"),
            "ultra" => ("x2", "ultra", true, "ultra", true, "ultra"),
            _ => return Err(Error::msg("unknown quality")),
        };
        let quality = to.quality.as_str();
        let new = json!({
            "msaa": msaa, "resolution": "full", "postprocessing": post, "reflection": reflection,
            "shadows": shadows, "pcss": soft, "ssao": ssao, "volumetrics": quality, "preset": quality,
        });
        part.extend(new.as_object().cloned().unwrap_or_default());
    }
    part.insert("fps".into(), to.fps.clamp(5, 60).into());
    if to.pause != now.pause {
        part.insert("playbackfocus".into(), if to.pause { "pause" } else { "run" }.into());
    }
    Ok(())
}

/// `wallpaperconfig` of a user, where the wallpapers are.
fn wallpaper_part<'a>(config: &'a mut Value, user: &str) -> Option<&'a mut Value> {
    let users = config.as_object_mut()?;
    let name = users.keys().find(|n| n.eq_ignore_ascii_case(user))?.clone();
    users.get_mut(&name)?.pointer_mut("/general/wallpaperconfig")
}

fn spread_of(config: &Value, user: &str) -> Spread {
    let layout = user_part(config, user).and_then(|p| p.pointer("/general/wallpaperconfig/layout"));
    match layout.and_then(Value::as_u64) {
        Some(1) => Spread::Stretch,
        Some(2) => Spread::Same,
        _ => Spread::Each,
    }
}

/// Change the config to another spread. `pick` chooses what goes on from the present entries.
fn arrange(
    config: &mut Value,
    user: &str,
    to: Spread,
    monitors: &[u32],
    pick: impl FnOnce(&BTreeMap<u32, Value>) -> Option<Value>,
) -> Result<()> {
    parse_monitors(config, user)?; // refuses what it doesn't understand
    let part = wallpaper_part(config, user)
        .ok_or_else(|| Error::msg("Wallpaper Engine has no wallpaper set yet"))?;
    let found: BTreeMap<u32, Value> = part["selectedwallpapers"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(key, entry)| Some((monitor_number(key)?, entry.clone())))
        .collect();
    let main = pick(&found)
        .or_else(|| found.values().next().cloned())
        .ok_or_else(|| Error::msg("Wallpaper Engine has no wallpaper set yet"))?;
    let new: BTreeMap<u32, Value> = match to {
        Spread::Each => monitors
            .iter()
            .map(|n| (*n, found.get(n).unwrap_or(&main).clone()))
            .collect(),
        _ => [(0, main)].into(),
    };
    let files: Vec<(String, String)> = new
        .iter()
        .filter_map(|(n, entry)| Some((format!("Monitor{n}"), entry["file"].as_str()?.to_string())))
        .collect();
    part["layout"] = match to {
        Spread::Each => 0,
        Spread::Stretch => 1,
        Spread::Same => 2,
    }
    .into();
    part["selectedwallpapers"] =
        new.into_iter().map(|(n, entry)| (format!("Monitor{n}"), entry)).collect::<Values>().into();

    // Colours and other settings are kept per monitor, so a new one gets them too.
    let users = config.as_object_mut().into_iter().flatten();
    let own = users.filter(|(name, _)| name.eq_ignore_ascii_case(user)).map(|(_, p)| p).next();
    let Some(settings) = own.and_then(|p| p.get_mut("wproperties")) else { return Ok(()) };
    for (monitor, file) in files {
        let Some(saved) = settings.get_mut(&file).and_then(Value::as_object_mut) else { continue };
        if let (false, Some(any)) = (saved.contains_key(&monitor), saved.values().next().cloned()) {
            saved.insert(monitor, any);
        }
    }
    Ok(())
}

fn monitor_number(key: &str) -> Option<u32> {
    key.strip_prefix("Monitor")?.parse().ok()
}

struct Install {
    dir: PathBuf,
    /// (id prefix, folder holding one subfolder per wallpaper)
    sources: Vec<(&'static str, PathBuf)>,
}

/// Steam's folder, and the `steamapps` folder of every library.
pub fn steam() -> Result<(PathBuf, Vec<PathBuf>)> {
    let steam: String = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey("Software\\Valve\\Steam")
        .and_then(|k| k.get_value("SteamPath"))
        .map_err(|_| Error::NotInstalled(NAME))?;
    let vdf = fs::read(Path::new(&steam).join("steamapps/libraryfolders.vdf"))?;
    let libraries =
        steam_libraries(&decode(&vdf)).into_iter().map(|l| Path::new(&l).join("steamapps")).collect();
    Ok((steam.into(), libraries))
}

fn install() -> Result<Install> {
    let (_, libraries) = steam()?;
    let dir = libraries
        .iter()
        .map(|l| l.join("common").join("wallpaper_engine"))
        .find(|d| d.join("wallpaper32.exe").is_file())
        .ok_or(Error::NotInstalled(NAME))?;
    let mut sources: Vec<_> = libraries
        .iter()
        .map(|l| ("", l.join("workshop").join("content").join(STEAM_APP)))
        .collect();
    sources.push(("default/", dir.join("projects").join("defaultprojects")));
    sources.push(("mine/", dir.join("projects").join("myprojects")));
    Ok(Install { dir, sources })
}

fn read_project(dir: &Path) -> Option<Project> {
    serde_json::from_str(&decode(&fs::read(dir.join("project.json")).ok()?)).ok()
}

/// Wallpaper Engine rates items Everyone, Questionable or Mature. Older and
/// built-in items have no rating.
fn suitable_for_everyone(rating: Option<&str>) -> bool {
    rating.is_none_or(|r| r.trim().is_empty() || r.trim().eq_ignore_ascii_case("everyone"))
}

/// `id#1` means "on monitor 1"; a plain id means every monitor.
fn split_monitor(id: &str) -> (&str, Option<u32>) {
    match id.rsplit_once('#').map(|(base, n)| (base, n.parse())) {
        Some((base, Ok(n))) => (base, Some(n)),
        _ => (id, None),
    }
}

/// The monitor to change for a screen. One wallpaper for all screens counts as one monitor.
fn known_monitor(monitors: &Monitors, spread: Spread, wanted: u32) -> u32 {
    match monitors.keys().next() {
        Some(only) if spread != Spread::Each => *only,
        _ => wanted,
    }
}

/// The monitors Wallpaper Engine has seen, also those without a wallpaper.
fn known_locations(config: &Value, user: &str) -> Vec<u32> {
    let map = user_part(config, user).and_then(|p| p.pointer("/general/user/monitormap")?.as_object());
    let locations = map.into_iter().flat_map(|m| m.values());
    locations.filter_map(|m| Some(m["location"].as_u64()? as u32)).collect()
}

/// Write next to the file first, so it is never half there.
fn replace(path: &Path, bytes: &[u8]) -> Result<()> {
    let new = path.with_extension("json.new");
    fs::write(&new, bytes)?;
    Ok(fs::rename(&new, path)?)
}

/// The shortest way to write what each monitor shows.
fn active_ids(monitors: BTreeMap<u32, String>, spread: Spread) -> Vec<String> {
    let first = monitors.values().next().cloned();
    match first {
        // Only one with its own: the other screens may show nothing.
        Some(id) if spread != Spread::Each || monitors.len() > 1 && monitors.values().all(|other| *other == id) => vec![id],
        _ => monitors.into_iter().map(|(n, id)| format!("{id}#{n}")).collect(),
    }
}

/// Compare paths the way Windows does.
fn path_key(path: &Path) -> String {
    path.to_string_lossy().replace('/', "\\").to_lowercase()
}

/// Wallpapers per monitor from Wallpaper Engine's own `config.json`.
fn parse_monitors(config: &Value, user: &str) -> Result<Monitors> {
    let selected = |profile: &Value| {
        profile.pointer("/general/wallpaperconfig/selectedwallpapers")?.as_object().cloned()
    };
    let users = config.as_object().ok_or_else(|| Error::msg("unexpected config format"))?;
    let wallpapers = users
        .iter()
        .find(|(name, _)| name.eq_ignore_ascii_case(user))
        .and_then(|(_, p)| selected(p))
        .or_else(|| users.values().find_map(selected))
        .ok_or_else(|| Error::msg("Wallpaper Engine has no wallpaper set yet"))?;
    wallpapers
        .iter()
        .map(|(key, value)| {
            let number = monitor_number(key);
            let file = value.get("file").and_then(Value::as_str);
            match (number, file) {
                // Undo could not bring a playlist back, so refuse to replace one.
                _ if value.get("playlist").is_some_and(|p| !p.is_null()) => {
                    Err(Error::msg("a playlist is running, which isn't supported yet"))
                }
                (Some(n), Some(f)) => Ok((n, f.to_string())),
                _ => Err(Error::msg(format!("unsupported monitor setup ({key})"))),
            }
        })
        .collect()
}

impl Install {
    fn exe(&self) -> PathBuf {
        let exe64 = self.dir.join("wallpaper64.exe");
        if exe64.is_file() { exe64 } else { self.dir.join("wallpaper32.exe") }
    }

    fn config(&self) -> Result<Value> {
        Ok(serde_json::from_str(&decode(&fs::read(self.dir.join("config.json"))?))?)
    }

    fn monitors(&self) -> Result<Monitors> {
        parse_monitors(&self.config()?, &user_name())
    }

    fn spread(&self) -> Spread {
        self.config().map(|c| spread_of(&c, &user_name())).unwrap_or_default()
    }

    fn respread(
        &self,
        to: Spread,
        monitors: &[u32],
        pick: impl Fn(&BTreeMap<u32, Value>) -> Option<Value>,
    ) -> Result<()> {
        let user = user_name();
        self.edit(
            |config| arrange(config, &user, to, monitors, &pick),
            |config| spread_of(config, &user) == to,
        )
    }

    /// Change the config. Wallpaper Engine only reads it when it starts, so it restarts.
    fn edit(
        &self,
        change: impl Fn(&mut Value) -> Result<()>,
        done: impl Fn(&Value) -> bool,
    ) -> Result<()> {
        let path = self.dir.join("config.json");
        // Try it first, so nothing closes when it can't work.
        change(&mut self.config()?)?;
        // The same program again: Wallpaper Engine has a 32 and a 64 bit one.
        let exe = processes(&PROCESSES).first().map_or_else(|| self.exe(), |(_, name)| self.dir.join(name));
        let start = || launch(&exe, &["-silent"]);
        close(&PROCESSES).map_err(|e| Error::msg(format!("Wallpaper Engine has to restart for this, but {e}")))?;

        // It can save its config while it closes, so read it only now.
        let before = fs::read(&path);
        let write = || -> Result<()> {
            let mut config = self.config()?;
            change(&mut config)?;
            fs::write(self.dir.join("config.before-widgetengine.json"), before.as_ref().map_err(|e| Error::msg(e.to_string()))?)?;
            replace(&path, &serde_json::to_vec_pretty(&config)?)
        };
        let written = write();
        // Whatever happened, the wallpapers come back.
        let started = start().and_then(|()| {
            std::thread::sleep(Duration::from_secs(3));
            wait_until("Wallpaper Engine didn't start again", 20, || process_running(&PROCESSES))
        });
        written?;
        if started.is_ok() && self.config().is_ok_and(|c| done(&c)) {
            return Ok(());
        }
        if let Ok(before) = &before {
            close(&PROCESSES)?;
            replace(&path, before)?;
            start()?;
        }
        started?;
        Err(Error::msg("Wallpaper Engine didn't take the change, so it is as it was"))
    }

    fn folder(&self, id: &str) -> Option<PathBuf> {
        self.sources.iter().find_map(|(prefix, root)| {
            let name = id.strip_prefix(prefix)?;
            let dir = root.join(name);
            (!name.contains(['/', '\\']) && dir.join("project.json").is_file()).then_some(dir)
        })
    }

    fn id_of(&self, file: &str) -> Option<String> {
        let dir = path_key(Path::new(file).parent()?);
        self.sources.iter().find_map(|(prefix, root)| {
            let name = dir.strip_prefix(&path_key(root))?.strip_prefix('\\')?;
            Some(format!("{prefix}{name}"))
        })
    }

    fn show(&self, wanted: &Monitors) -> Result<()> {
        if !process_running(&PROCESSES) {
            return Err(Error::msg("Wallpaper Engine isn't running: start it, then try again"));
        }
        let folder = |file: &str| Path::new(file).parent().map(path_key);
        let current = self.monitors()?;
        let mut files = wanted.values().map(|f| folder(f));
        let first = files.next();
        let one;
        let wanted = if self.spread() == Spread::Each {
            wanted
        } else if files.all(|f| Some(f) == first) {
            // One wallpaper for all screens is one monitor.
            let file = wanted.values().next().cloned();
            one = current.keys().next().copied().zip(file).into_iter().collect();
            &one
        } else {
            // Two wallpapers only fit when each screen has its own.
            let monitors: Vec<u32> = wanted.keys().copied().collect();
            self.respread(Spread::Each, &monitors, |_| None)?;
            wanted
        };
        let current = self.monitors()?;
        for (monitor, file) in wanted {
            if current.get(monitor).is_some_and(|c| folder(c) == folder(file)) {
                continue;
            }
            // Opening the project keeps the title and settings; loose files have none.
            let project = Path::new(file).with_file_name("project.json");
            let target = if project.is_file() { project } else { PathBuf::from(file) };
            launch(
                &self.exe(),
                &["-control", "openWallpaper", "-file", &target.to_string_lossy(), "-monitor", &monitor.to_string()],
            )?;
            wait_until("Wallpaper Engine did not confirm the change", 12, || {
                self.monitors()
                    .is_ok_and(|now| now.get(monitor).is_some_and(|n| folder(n) == folder(file)))
            })?;
        }
        Ok(())
    }
}

impl Adapter for WallpaperEngine {
    fn id(&self) -> &'static str {
        "wallpaper-engine"
    }
    fn name(&self) -> &'static str {
        NAME
    }
    fn multiple(&self) -> bool {
        false
    }
    fn installed(&self) -> bool {
        install().is_ok()
    }
    fn running(&self) -> bool {
        process_running(&PROCESSES)
    }
    fn list(&self) -> Result<Vec<Item>> {
        let mut items = Vec::new();
        let install = install()?;
        for (prefix, root) in &install.sources {
            for entry in fs::read_dir(root).into_iter().flatten().flatten() {
                let dir = entry.path();
                let Some(project) = read_project(&dir) else { continue };
                if !project.listed(|id| read_project(&install.folder(id)?)) {
                    continue;
                }
                let kind = match project.kind {
                    Some(kind) => kind.to_lowercase(),
                    None if project.dependency.is_some() => "preset".into(),
                    None => String::new(),
                };
                let name = entry.file_name().to_string_lossy().to_lowercase();
                items.push(Item {
                    title: project.title.unwrap_or_else(|| name.clone()),
                    id: format!("{prefix}{name}"),
                    video: project
                        .file
                        .filter(|_| kind == "video")
                        .map(|f| dir.join(f))
                        .filter(|f| f.is_file()),
                    preview: project.preview.map(|p| dir.join(p)).filter(|p| p.is_file()),
                    kind,
                    tags: project.tags,
                    added: entry
                        .metadata()
                        .and_then(|m| m.created())
                        .ok()
                        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                        .map(|d| d.as_millis() as u64),
                });
            }
        }
        items.sort_by_key(|i| i.title.to_lowercase());
        Ok(items)
    }
    fn active(&self) -> Result<Vec<String>> {
        let install = install()?;
        let spread = install.spread();
        Ok(active_ids(
            install
                .monitors()?
                .into_iter()
                .filter_map(|(n, file)| Some((n, install.id_of(&file)?)))
                .collect(),
            spread,
        ))
    }
    fn item_id<'a>(&self, id: &'a str) -> &'a str {
        split_monitor(id).0
    }
    fn snapshot(&self) -> Result<Value> {
        Ok(serde_json::to_value(install()?.monitors()?)?)
    }
    fn apply(&self, ids: &[String]) -> Result<()> {
        if ids.is_empty() {
            return Err(Error::msg("choose a wallpaper"));
        }
        let install = install()?;
        let current = install.monitors()?;
        let monitors: Vec<u32> = current.keys().copied().collect();
        let known = known_locations(&install.config()?, &user_name());
        // Only different wallpapers make each screen its own, not one picked for a screen.
        let several = ids.iter().map(|id| split_monitor(id)).any(|(id, n)| {
            n.is_some() && split_monitor(&ids[0]).0 != id
        });
        let spread = if several { Spread::Each } else { install.spread() };
        let mut wanted = Monitors::new();
        for id in ids {
            let (id, monitor) = split_monitor(id);
            let file = install
                .folder(id)
                .ok_or_else(|| Error::msg("wallpaper not found"))?
                .join("project.json")
                .to_string_lossy()
                .into_owned();
            match monitor.map(|n| known_monitor(&current, spread, n)) {
                Some(n) if monitors.contains(&n) || known.contains(&n) => {
                    wanted.insert(n, file);
                }
                Some(n) => {
                    let text = format!("Wallpaper Engine has no monitor {}", n + 1);
                    return Err(Error::msg(text));
                }
                None => wanted.extend(monitors.iter().map(|n| (*n, file.clone()))),
            }
        }
        install.show(&wanted)
    }
    fn restore(&self, snapshot: &Value) -> Result<()> {
        install()?.show(&serde_json::from_value(snapshot.clone())?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(monitors: Value) -> Value {
        json!({ "?installdirectory": "C:/we", "Sam": { "general": { "wallpaperconfig": { "selectedwallpapers": monitors } } } })
    }

    #[test]
    fn reads_each_monitor() {
        let c = config(json!({ "Monitor0": { "file": "C:/a/x.mp4" }, "Monitor1": { "file": "C:/b/y.mp4" } }));
        let monitors = parse_monitors(&c, "sam").unwrap();
        assert_eq!(monitors[&0], "C:/a/x.mp4");
        assert_eq!(monitors[&1], "C:/b/y.mp4");
    }

    #[test]
    fn finds_what_was_changed_before() {
        let c = json!({ "Sam": { "wproperties": {
            "C:/w/1/x.mp4": { "Monitor0": { "volume": 0, "wec_brs": 60 } },
            "C:/w/2/y.mp4": { "Monitor0": { "volume": 9 } }
        } } });
        let values = saved_values(&c, "sam", |f| f.contains("/1/"));
        assert_eq!((&values["volume"], values.len()), (&json!(0), 2));
        assert!(saved_values(&c, "kim", |_| true).is_empty());
    }

    #[test]
    fn one_wallpaper_for_all_screens_is_one_monitor() {
        let one = Monitors::from([(0, "a".into())]);
        let two = Monitors::from([(0, "a".into()), (1, "b".into())]);
        assert_eq!(known_monitor(&one, Spread::Same, 1), 0);
        assert_eq!(known_monitor(&one, Spread::Each, 1), 1);
        assert_eq!(known_monitor(&two, Spread::Each, 1), 1);
    }

    #[test]
    fn changes_how_much_work_it_is() {
        let mut c = json!({ "Sam": { "general": { "user": { "fps": 30, "preset": "low", "msaa": "none", "playbackfocus": "run", "language": "x" } } } });
        let mut to = effort_of(&c, "sam");
        assert_eq!(to, Effort { quality: "low".into(), fps: 30, pause: false });
        to = Effort { quality: "high".into(), fps: 60, pause: true };
        take_effort(&mut c, "sam", &to).unwrap();
        assert_eq!(effort_of(&c, "sam"), to);
        let own = &c["Sam"]["general"]["user"];
        assert_eq!((&own["msaa"], &own["playbackfocus"], &own["language"]), (&json!("x2"), &json!("pause"), &json!("x")));
        to.quality = "odd".into();
        assert!(take_effort(&mut c, "sam", &to).is_err());
    }

    #[test]
    fn spreads_wallpapers_another_way() {
        let mut c = json!({ "Sam": {
            "general": { "wallpaperconfig": { "layout": 2, "profile": null,
                "selectedwallpapers": { "Monitor0": { "file": "C:/a/x.mp4", "local": 1 } } }, "other": 1.5 },
            "wproperties": { "C:/a/x.mp4": { "Monitor0": { "wec_brs": 60 } } }
        }, "version": 3 });
        assert_eq!(spread_of(&c, "sam"), Spread::Same);
        arrange(&mut c, "sam", Spread::Each, &[0, 1], |_| None).unwrap();
        assert_eq!(spread_of(&c, "sam"), Spread::Each);
        let monitors = parse_monitors(&c, "sam").unwrap();
        assert_eq!((monitors.len(), monitors[&1].as_str()), (2, "C:/a/x.mp4"));
        assert_eq!(c["Sam"]["wproperties"]["C:/a/x.mp4"]["Monitor1"]["wec_brs"], 60);
        assert_eq!((&c["Sam"]["general"]["other"], &c["version"]), (&json!(1.5), &json!(3)));

        c["Sam"]["general"]["wallpaperconfig"]["selectedwallpapers"]["Monitor1"]["file"] = "C:/b/y.mp4".into();
        arrange(&mut c, "sam", Spread::Stretch, &[0, 1], |all| all.get(&1).cloned()).unwrap();
        assert_eq!(spread_of(&c, "sam"), Spread::Stretch);
        assert_eq!(parse_monitors(&c, "sam").unwrap(), Monitors::from([(0, "C:/b/y.mp4".into())]));
    }

    #[test]
    fn ids_can_name_a_monitor() {
        assert_eq!(split_monitor("default/beach#1"), ("default/beach", Some(1)));
        assert_eq!(split_monitor("mine/a#b"), ("mine/a#b", None));
        let ids = |a: &str, b: &str| active_ids([(0, a.into()), (1, b.into())].into(), Spread::Each);
        assert_eq!(active_ids([(0, "x".into())].into(), Spread::Each), ["x#0"]);
        assert_eq!(active_ids([(0, "x".into())].into(), Spread::Same), ["x"]);
        assert_eq!(ids("x", "x"), ["x"]);
        assert_eq!(ids("x", "y"), ["x#0", "y#1"]);
    }

    #[test]
    fn presets_follow_the_wallpaper_they_change() {
        let project = |v: Value| serde_json::from_value::<Project>(v).unwrap();
        let preset = project(json!({ "dependency": "1" }));
        let base = |v: Value| move |_: &str| Some(project(v));
        assert!(preset.listed(base(json!({ "type": "scene", "file": "scene.json" }))));
        assert!(!preset.listed(base(json!({ "type": "application", "file": "a.exe" }))));
        assert!(!preset.listed(base(json!({ "file": "a.mp4", "contentrating": "Mature" }))));
        assert!(!preset.listed(|_| None), "the wallpaper it changes is not downloaded");
        assert!(!project(json!({ "type": "scene" })).listed(|_| None));
    }

    #[test]
    fn leaves_out_adult_ratings() {
        assert!(suitable_for_everyone(Some("Everyone")));
        assert!(suitable_for_everyone(None));
        assert!(!suitable_for_everyone(Some("Questionable")));
        assert!(!suitable_for_everyone(Some("Mature")));
    }

    #[test]
    fn refuses_states_it_cannot_undo() {
        let c = config(json!({ "Monitor0": { "file": "C:/a/x.mp4", "playlist": { "name": "p" } } }));
        assert!(parse_monitors(&c, "sam").is_err());
    }
}
