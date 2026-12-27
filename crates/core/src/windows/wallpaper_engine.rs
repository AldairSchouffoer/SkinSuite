use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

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
    /// Set on presets: the workshop id of the wallpaper whose settings they change.
    dependency: Option<String>,
}

impl Project {
    fn runs_program(&self) -> bool {
        self.kind.as_ref().is_some_and(|k| k.eq_ignore_ascii_case("application"))
            || self.file.as_ref().is_some_and(|f| f.to_lowercase().ends_with(".exe"))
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
                // "Application" wallpapers run arbitrary programs, so leave them out.
                // Presets usually have no file of their own, so check the wallpaper they change.
                let base = match &project.dependency {
                    Some(id) => install.folder(id).and_then(|d| read_project(&d)),
                    None => None,
                };
                let unusable = match &project.dependency {
                    Some(_) => base.is_none_or(|b| b.runs_program()),
                    None => project.file.is_none(),
                };
                if unusable || project.runs_program() {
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
                });
            }
        }
        items.sort_by_key(|i| i.title.to_lowercase());
        Ok(items)
    }
    fn active(&self) -> Result<Vec<String>> {
        let install = install()?;
        let mut ids: Vec<String> =
            install.monitors()?.values().filter_map(|f| install.id_of(f)).collect();
        ids.sort();
        ids.dedup();
        Ok(ids)
    }
    fn snapshot(&self) -> Result<Value> {
        Ok(serde_json::to_value(install()?.monitors()?)?)
    }
    fn apply(&self, ids: &[String]) -> Result<()> {
        let [id] = ids else {
            return Err(Error::msg("choose one wallpaper"));
        };
        let install = install()?;
        let file = install
            .folder(id)
            .ok_or_else(|| Error::msg("wallpaper not found"))?
            .join("project.json")
            .to_string_lossy()
            .into_owned();
        let wanted = install.monitors()?.into_keys().map(|m| (m, file.clone())).collect();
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
    fn refuses_states_it_cannot_undo() {
        let c = config(json!({ "Monitor0": { "file": "C:/a/x.mp4", "playlist": { "name": "p" } } }));
        assert!(parse_monitors(&c, "sam").is_err());
    }
}
