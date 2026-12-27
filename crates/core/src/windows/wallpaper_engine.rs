use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::Deserialize;
use serde_json::Value;
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;

use super::{launch, process_running, wait_until};
use crate::text::{decode, steam_libraries};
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

struct Install {
    dir: PathBuf,
    /// (id prefix, folder holding one subfolder per wallpaper)
    sources: Vec<(&'static str, PathBuf)>,
}

fn install() -> Result<Install> {
    let steam: String = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey("Software\\Valve\\Steam")
        .and_then(|k| k.get_value("SteamPath"))
        .map_err(|_| Error::NotInstalled(NAME))?;
    let vdf = fs::read(Path::new(&steam).join("steamapps/libraryfolders.vdf"))?;
    let libraries: Vec<PathBuf> =
        steam_libraries(&decode(&vdf)).into_iter().map(|l| Path::new(&l).join("steamapps")).collect();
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

/// The shortest way to write what each monitor shows.
fn active_ids(monitors: BTreeMap<u32, String>) -> Vec<String> {
    let first = monitors.values().next().cloned();
    match first {
        Some(id) if monitors.values().all(|other| *other == id) => vec![id],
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
            let number = key.strip_prefix("Monitor").and_then(|n| n.parse().ok());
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

    fn monitors(&self) -> Result<Monitors> {
        let config: Value = serde_json::from_str(&decode(&fs::read(self.dir.join("config.json"))?))?;
        parse_monitors(&config, &std::env::var("USERNAME").unwrap_or_default())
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
                    kind,
                    preview: project.preview.map(|p| dir.join(p)).filter(|p| p.is_file()),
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
        Ok(active_ids(
            install
                .monitors()?
                .into_iter()
                .filter_map(|(n, file)| Some((n, install.id_of(&file)?)))
                .collect(),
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
        let monitors: Vec<u32> = install.monitors()?.into_keys().collect();
        let mut wanted = Monitors::new();
        for id in ids {
            let (id, monitor) = split_monitor(id);
            let file = install
                .folder(id)
                .ok_or_else(|| Error::msg("wallpaper not found"))?
                .join("project.json")
                .to_string_lossy()
                .into_owned();
            match monitor {
                Some(n) if monitors.contains(&n) => {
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
    use serde_json::json;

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
    fn ids_can_name_a_monitor() {
        assert_eq!(split_monitor("default/beach#1"), ("default/beach", Some(1)));
        assert_eq!(split_monitor("mine/a#b"), ("mine/a#b", None));
        let ids = |a: &str, b: &str| active_ids([(0, a.into()), (1, b.into())].into());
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
