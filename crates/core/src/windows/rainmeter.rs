use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use winreg::enums::HKEY_LOCAL_MACHINE;
use winreg::RegKey;

use super::{launch, process_running, wait_until};
use crate::text::{decode, ini_entries};
use crate::{Adapter, Error, Item, Result};

const NAME: &str = "Rainmeter";

pub struct Rainmeter;

#[derive(Serialize, Deserialize)]
struct Snapshot {
    running: bool,
    active: Vec<String>,
}

struct Install {
    exe: PathBuf,
    settings: PathBuf,
}

fn install() -> Result<Install> {
    let machine = RegKey::predef(HKEY_LOCAL_MACHINE);
    let exe = ["SOFTWARE\\Rainmeter", "SOFTWARE\\WOW6432Node\\Rainmeter"]
        .iter()
        .filter_map(|key| machine.open_subkey(key).ok()?.get_value::<String, _>("").ok())
        .map(PathBuf::from)
        .chain(std::env::var_os("ProgramFiles").map(|p| Path::new(&p).join("Rainmeter")))
        .map(|dir| dir.join("Rainmeter.exe"))
        .find(|exe| exe.is_file())
        .ok_or(Error::NotInstalled(NAME))?;
    // A portable install keeps its settings beside the program.
    let portable = exe.with_file_name("Rainmeter.ini");
    let settings = if portable.is_file() {
        portable
    } else {
        let appdata = std::env::var_os("APPDATA").ok_or(Error::NotInstalled(NAME))?;
        Path::new(&appdata).join("Rainmeter").join("Rainmeter.ini")
    };
    Ok(Install { exe, settings })
}

impl Install {
    fn entries(&self) -> Result<Vec<(String, String, String)>> {
        let bytes = fs::read(&self.settings).map_err(|_| {
            Error::msg("Rainmeter has no settings yet: open it once, then try again")
        })?;
        Ok(ini_entries(&decode(&bytes)))
    }

    fn skins_dir(&self) -> Result<PathBuf> {
        self.entries()?
            .into_iter()
            .find(|(s, k, _)| s == "Rainmeter" && k.eq_ignore_ascii_case("SkinPath"))
            .map(|(_, _, v)| PathBuf::from(v))
            .ok_or_else(|| Error::msg("Rainmeter's skin folder is not set"))
    }

    fn active(&self) -> Result<Vec<String>> {
        let skins = self.skins_dir()?;
        let mut active = Vec::new();
        for (config, key, value) in self.entries()? {
            if !key.eq_ignore_ascii_case("Active") {
                continue;
            }
            // `Active` is the 1-based position of the file within its folder.
            let index: usize = value.parse().unwrap_or(0);
            if index > 0 {
                if let Some(file) = ini_files(&skins.join(&config)).get(index - 1) {
                    active.push(format!("{config}\\{file}"));
                }
            }
        }
        active.sort();
        Ok(active)
    }

    fn set_active(&self, ids: &[String]) -> Result<()> {
        let mut wanted = BTreeMap::new();
        for id in ids {
            let (config, file) = split_id(id)?;
            if wanted.insert(config.to_lowercase(), (config, file)).is_some() {
                return Err(Error::msg(format!("only one version of \"{config}\" can be shown")));
            }
        }
        if !process_running(&["Rainmeter.exe"]) {
            if ids.is_empty() {
                return Ok(()); // Closed already shows no skins.
            }
            launch(&self.exe, &[])?;
            wait_until("Rainmeter did not start", 10, || process_running(&["Rainmeter.exe"]))?;
            // Its command window appears shortly after the process does.
            std::thread::sleep(Duration::from_millis(1500));
        }
        let current = self.active()?;
        for id in &current {
            let (config, _) = split_id(id)?;
            if !wanted.contains_key(&config.to_lowercase()) {
                launch(&self.exe, &["!DeactivateConfig", config])?;
            }
        }
        for (id, (config, file)) in ids.iter().map(|id| (id, split_id(id).unwrap())) {
            if !current.iter().any(|c| same(c, id)) {
                launch(&self.exe, &["!ActivateConfig", config, file])?;
            }
        }
        let target = normalized(ids);
        wait_until("Rainmeter did not confirm the change", 10, || {
            self.active().is_ok_and(|now| normalized(&now) == target)
        })
    }
}

fn same(a: &str, b: &str) -> bool {
    a.to_lowercase() == b.to_lowercase()
}

fn normalized(ids: &[String]) -> BTreeSet<String> {
    ids.iter().map(|id| id.to_lowercase()).collect()
}

fn split_id(id: &str) -> Result<(&str, &str)> {
    id.rsplit_once('\\').ok_or_else(|| Error::msg(format!("\"{id}\" is not a skin")))
}

/// Skin files in one folder, in the order Rainmeter numbers them.
fn ini_files(dir: &Path) -> Vec<String> {
    let mut files: Vec<String> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().is_file())
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| n.to_lowercase().ends_with(".ini"))
        .collect();
    files.sort_by_key(|n| n.to_uppercase());
    files
}

fn collect(dir: &Path, config: &str, out: &mut Vec<Item>) {
    if !config.is_empty() {
        for file in ini_files(dir) {
            out.push(Item {
                id: format!("{config}\\{file}"),
                title: file[..file.len() - 4].to_string(),
                kind: config.to_string(),
                preview: None,
                video: None,
                tags: Vec::new(),
                added: None,
            });
        }
    }
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        // `@` folders hold resources and backups, not skins.
        if entry.file_type().is_ok_and(|t| t.is_dir()) && !name.starts_with('@') {
            let child = if config.is_empty() { name } else { format!("{config}\\{name}") };
            collect(&entry.path(), &child, out);
        }
    }
}

impl Adapter for Rainmeter {
    fn id(&self) -> &'static str {
        "rainmeter"
    }
    fn name(&self) -> &'static str {
        NAME
    }
    fn multiple(&self) -> bool {
        true
    }
    fn installed(&self) -> bool {
        install().is_ok()
    }
    fn running(&self) -> bool {
        process_running(&["Rainmeter.exe"])
    }
    fn list(&self) -> Result<Vec<Item>> {
        let mut items = Vec::new();
        collect(&install()?.skins_dir()?, "", &mut items);
        items.sort_by_key(|i| i.id.to_lowercase());
        Ok(items)
    }
    fn active(&self) -> Result<Vec<String>> {
        if !self.running() {
            return Ok(Vec::new());
        }
        install()?.active()
    }
    fn snapshot(&self) -> Result<Value> {
        // Skins saved as active matter even while Rainmeter is closed.
        let snapshot = Snapshot { running: self.running(), active: install()?.active()? };
        Ok(serde_json::to_value(snapshot)?)
    }
    fn apply(&self, ids: &[String]) -> Result<()> {
        install()?.set_active(ids)
    }
    fn restore(&self, snapshot: &Value) -> Result<()> {
        let old: Snapshot = serde_json::from_value(snapshot.clone())?;
        let install = install()?;
        install.set_active(&old.active)?;
        if !old.running {
            launch(&install.exe, &["!Quit"])?;
            wait_until("Rainmeter did not close", 10, || !self.running())?;
        }
        Ok(())
    }
}
