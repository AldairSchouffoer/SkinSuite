use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::profile::file_stem;
use crate::{Adapter, Error, Item, Profile, Result, Selection, ToolStatus};

/// Tool id of the app's widget sets. Only the app can change them, because it keeps them in memory.
pub const WIDGET_SETS: &str = "widgets";

/// State of each changed tool before one apply.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct UndoEntry {
    label: String,
    snapshots: BTreeMap<String, Value>,
}

/// Result for one tool. One failing tool never stops the others.
#[derive(Debug, Clone, Serialize)]
pub struct Outcome {
    pub tool: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct State {
    pub tools: Vec<ToolStatus>,
    pub profiles: Vec<Profile>,
    /// Problems with individual profile files.
    pub warnings: Vec<String>,
    /// Label of the change that undo would revert.
    pub undo: Option<String>,
    pub undo_count: usize,
}

pub struct Engine {
    dir: PathBuf,
    adapters: Vec<Box<dyn Adapter>>,
}

/// The names of the settings folder, now and before, the newest first.
const FOLDER: &str = "skinsuite";
const OLD_FOLDERS: [&str; 2] = ["thunderskin", "widgetengine"];

/// The app had other names before. Its folder moves along the first time,
/// and stays in use when it can't be moved.
fn settings_folder(config: &Path) -> PathBuf {
    let dir = config.join(FOLDER);
    if dir.exists() {
        return dir;
    }
    let Some(old) = OLD_FOLDERS.iter().map(|name| config.join(name)).find(|old| old.is_dir()) else { return dir };
    if fs::rename(&old, &dir).is_err() {
        return old;
    }
    move_pictures(&dir.join("widgets.json"));
    dir
}

/// Widgets name their saved pictures by the whole path, which moved with the folder.
fn move_pictures(saved: &Path) {
    let Ok(text) = fs::read_to_string(saved) else { return };
    // Windows paths are written with two backslashes in the file.
    let mut moved = text.clone();
    for slash in ["\\\\", "/"] {
        let of = |app: &str| format!(".config{slash}{app}{slash}pictures");
        for old in OLD_FOLDERS {
            moved = moved.replace(&of(old), &of(FOLDER));
        }
    }
    if moved != text {
        let _ = fs::write(saved, moved);
    }
}

impl Engine {
    pub fn new(dir: PathBuf, adapters: Vec<Box<dyn Adapter>>) -> Self {
        Self { dir, adapters }
    }

    /// Uses `~/.config/skinsuite`, like a Linux dotfile folder, unless
    /// `SKINSUITE_CONFIG_DIR` names another one.
    pub fn open_default() -> Result<Self> {
        if let Some(dir) = std::env::var_os("SKINSUITE_CONFIG_DIR") {
            return Ok(Self::new(dir.into(), crate::default_adapters()));
        }
        let home = std::env::var_os("USERPROFILE")
            .or_else(|| std::env::var_os("HOME"))
            .ok_or_else(|| Error::msg("could not find your home folder"))?;
        let dir = settings_folder(&Path::new(&home).join(".config"));
        Ok(Self::new(dir, crate::default_adapters()))
    }

    /// Let profiles and undo cover something the app manages itself.
    pub fn add_adapter(&mut self, adapter: Box<dyn Adapter>) {
        self.adapters.push(adapter);
    }

    /// Folder holding everything the app saves.
    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn state(&self) -> Result<State> {
        let tools = self
            .adapters
            .iter()
            .map(|a| {
                let installed = a.installed();
                let (active, error) = match installed.then(|| a.active()) {
                    Some(Ok(active)) => (active, None),
                    Some(Err(e)) => (Vec::new(), Some(e.to_string())),
                    None => (Vec::new(), None),
                };
                ToolStatus {
                    id: a.id(),
                    name: a.name(),
                    installed,
                    running: a.running(),
                    multiple: a.multiple(),
                    active,
                    error,
                }
            })
            .collect();
        let (profiles, warnings) = self.profiles()?;
        let history = self.history()?;
        Ok(State {
            tools,
            profiles,
            warnings,
            undo: history.last().map(|e| e.label.clone()),
            undo_count: history.len(),
        })
    }

    pub fn list(&self, tool: &str) -> Result<Vec<Item>> {
        self.adapter(tool)?.list()
    }

    pub fn apply(&self, label: &str, selection: &Selection) -> Result<Vec<Outcome>> {
        if selection.is_empty() {
            return Err(Error::msg("nothing is selected"));
        }
        let mut outcomes = Vec::new();
        let mut ready = Vec::new();
        let mut snapshots = BTreeMap::new();
        for (tool, ids) in selection {
            let prepared = self.adapter(tool).and_then(|a| {
                // Profiles can come from other people: only accept installed items.
                let known = a.list()?;
                if let Some(id) = ids.iter().find(|id| !known.iter().any(|i| i.id == a.item_id(id))) {
                    return Err(Error::msg(a.missing(id)));
                }
                Ok((a, a.snapshot()?))
            });
            match prepared {
                Ok((adapter, snapshot)) => {
                    snapshots.insert(tool.clone(), snapshot);
                    ready.push((adapter, ids));
                }
                Err(e) => outcomes.push(Outcome { tool: tool.clone(), error: Some(e.to_string()) }),
            }
        }
        if ready.is_empty() {
            return Ok(outcomes);
        }

        // Saved before anything changes, so a crash midway can still be undone.
        let mut history = self.history()?;
        history.push(UndoEntry { label: label.to_string(), snapshots });
        self.save_history(&history)?;

        for (adapter, ids) in ready {
            outcomes.push(Outcome {
                tool: adapter.id().to_string(),
                error: adapter.apply(ids).err().map(|e| e.to_string()),
            });
        }
        Ok(outcomes)
    }

    /// Revert the latest change.
    pub fn undo(&self) -> Result<Vec<Outcome>> {
        let mut history = self.history()?;
        let entry = history.pop().ok_or_else(|| Error::msg("nothing to undo"))?;
        let (outcomes, failed) = self.restore(&entry.snapshots);
        if !failed.is_empty() {
            history.push(UndoEntry { label: entry.label, snapshots: failed });
        }
        self.save_history(&history)?;
        Ok(outcomes)
    }

    /// Return every tool to how it was before SkinSuite first changed it.
    pub fn restore_original(&self) -> Result<Vec<Outcome>> {
        let mut originals = BTreeMap::new();
        for entry in self.history()? {
            for (tool, snapshot) in entry.snapshots {
                originals.entry(tool).or_insert(snapshot);
            }
        }
        if originals.is_empty() {
            return Err(Error::msg("nothing to restore"));
        }
        let (outcomes, failed) = self.restore(&originals);
        let history = if failed.is_empty() {
            Vec::new()
        } else {
            vec![UndoEntry { label: "Original setup".into(), snapshots: failed }]
        };
        self.save_history(&history)?;
        Ok(outcomes)
    }

    /// Save a profile. Refuses to replace an existing one.
    pub fn save_profile(&self, profile: &Profile) -> Result<()> {
        let stem = file_stem(&profile.name)
            .ok_or_else(|| Error::msg("use a name with letters or numbers"))?;
        if profile.items.is_empty() {
            return Err(Error::msg("nothing is selected"));
        }
        let path = self.dir.join("profiles").join(format!("{stem}.toml"));
        if path.exists() {
            return Err(Error::msg("a profile with that name already exists"));
        }
        write_atomic(&path, &toml::to_string_pretty(profile)?)
    }

    pub fn delete_profile(&self, name: &str) -> Result<()> {
        let stem = file_stem(name).ok_or_else(|| Error::msg("that set no longer exists"))?;
        Ok(fs::remove_file(self.dir.join("profiles").join(format!("{stem}.toml")))?)
    }

    fn profiles(&self) -> Result<(Vec<Profile>, Vec<String>)> {
        let dir = self.dir.join("profiles");
        let (mut profiles, mut warnings) = (Vec::new(), Vec::new());
        if !dir.exists() {
            return Ok((profiles, warnings));
        }
        for entry in fs::read_dir(dir)? {
            let path = entry?.path();
            if path.extension().is_none_or(|e| e != "toml") {
                continue;
            }
            let parsed = fs::read_to_string(&path)
                .map_err(Error::from)
                .and_then(|text| toml::from_str::<Profile>(&text).map_err(Error::from));
            match parsed {
                Ok(profile) => profiles.push(profile),
                Err(e) => warnings.push(format!("{}: {e}", path.display())),
            }
        }
        profiles.sort_by_key(|p| p.name.to_lowercase());
        Ok((profiles, warnings))
    }

    fn restore(
        &self,
        snapshots: &BTreeMap<String, Value>,
    ) -> (Vec<Outcome>, BTreeMap<String, Value>) {
        let (mut outcomes, mut failed) = (Vec::new(), BTreeMap::new());
        for (tool, snapshot) in snapshots {
            let error = self
                .adapter(tool)
                .and_then(|a| a.restore(snapshot))
                .err()
                .map(|e| e.to_string());
            if error.is_some() {
                failed.insert(tool.clone(), snapshot.clone());
            }
            outcomes.push(Outcome { tool: tool.clone(), error });
        }
        (outcomes, failed)
    }

    fn adapter(&self, id: &str) -> Result<&dyn Adapter> {
        self.adapters
            .iter()
            .find(|a| a.id() == id)
            .map(|a| a.as_ref())
            .ok_or_else(|| match id {
                WIDGET_SETS => Error::msg("open SkinSuite to change or undo widget sets"),
                _ => Error::msg(format!("unknown tool \"{id}\"")),
            })
    }

    fn history_path(&self) -> PathBuf {
        self.dir.join("undo.json")
    }

    fn history(&self) -> Result<Vec<UndoEntry>> {
        match fs::read_to_string(self.history_path()) {
            Ok(text) => Ok(serde_json::from_str(&text)?),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
            Err(e) => Err(e.into()),
        }
    }

    fn save_history(&self, history: &[UndoEntry]) -> Result<()> {
        write_atomic(&self.history_path(), &serde_json::to_string_pretty(history)?)
    }
}

/// Write beside the target, then swap, so a crash can't leave half a file.
fn write_atomic(path: &Path, text: &str) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let temp = path.with_extension("tmp");
    fs::write(&temp, text)?;
    fs::rename(&temp, path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};

    use super::*;

    #[derive(Clone)]
    struct Fake {
        id: &'static str,
        active: Arc<Mutex<Vec<String>>>,
        broken: Arc<AtomicBool>,
    }

    impl Fake {
        fn new(id: &'static str) -> Self {
            Self {
                id,
                active: Arc::new(Mutex::new(vec!["original".into()])),
                broken: Arc::default(),
            }
        }
        fn now(&self) -> Vec<String> {
            self.active.lock().unwrap().clone()
        }
    }

    impl Adapter for Fake {
        fn id(&self) -> &'static str {
            self.id
        }
        fn name(&self) -> &'static str {
            self.id
        }
        fn multiple(&self) -> bool {
            true
        }
        fn installed(&self) -> bool {
            true
        }
        fn running(&self) -> bool {
            true
        }
        fn list(&self) -> Result<Vec<Item>> {
            Ok(["original", "a", "b"]
                .map(|id| Item {
                    id: id.into(),
                    title: id.into(),
                    kind: String::new(),
                    preview: None,
                    tags: Vec::new(),
                    added: None,
                    video: None,
                })
                .into())
        }
        fn active(&self) -> Result<Vec<String>> {
            Ok(self.now())
        }
        fn snapshot(&self) -> Result<Value> {
            Ok(serde_json::to_value(self.now())?)
        }
        fn apply(&self, ids: &[String]) -> Result<()> {
            if self.broken.load(Ordering::SeqCst) {
                return Err(Error::msg("broken"));
            }
            *self.active.lock().unwrap() = ids.to_vec();
            Ok(())
        }
        fn restore(&self, snapshot: &Value) -> Result<()> {
            self.apply(&serde_json::from_value::<Vec<String>>(snapshot.clone())?)
        }
    }

    fn setup() -> (tempfile::TempDir, Fake, Fake, Engine) {
        let dir = tempfile::tempdir().unwrap();
        let (x, y) = (Fake::new("x"), Fake::new("y"));
        let engine = Engine::new(
            dir.path().into(),
            vec![Box::new(x.clone()), Box::new(y.clone())],
        );
        (dir, x, y, engine)
    }

    fn pick(pairs: &[(&str, &str)]) -> Selection {
        pairs.iter().map(|(t, i)| (t.to_string(), vec![i.to_string()])).collect()
    }

    #[test]
    fn undo_steps_back_one_change_at_a_time() {
        let (_dir, x, y, engine) = setup();
        engine.apply("1", &pick(&[("x", "a"), ("y", "a")])).unwrap();
        engine.apply("2", &pick(&[("x", "b")])).unwrap();
        engine.undo().unwrap();
        assert_eq!((x.now(), y.now()), (vec!["a".to_string()], vec!["a".to_string()]));
        engine.undo().unwrap();
        assert_eq!((x.now(), y.now()), (vec!["original".to_string()], vec!["original".to_string()]));
        assert!(engine.undo().is_err());
    }

    #[test]
    fn restore_original_skips_intermediate_states() {
        let (_dir, x, y, engine) = setup();
        engine.apply("1", &pick(&[("x", "a")])).unwrap();
        engine.apply("2", &pick(&[("x", "b"), ("y", "b")])).unwrap();
        engine.restore_original().unwrap();
        assert_eq!(x.now(), ["original"]);
        assert_eq!(y.now(), ["original"]);
        assert_eq!(engine.state().unwrap().undo_count, 0);
    }

    #[test]
    fn one_broken_tool_does_not_stop_the_other() {
        let (_dir, x, y, engine) = setup();
        x.broken.store(true, Ordering::SeqCst);
        let out = engine.apply("1", &pick(&[("x", "a"), ("y", "a")])).unwrap();
        assert!(out.iter().any(|o| o.tool == "x" && o.error.is_some()));
        assert_eq!(y.now(), ["a"]);
    }

    #[test]
    fn failed_undo_can_be_retried() {
        let (_dir, x, y, engine) = setup();
        engine.apply("1", &pick(&[("x", "a"), ("y", "a")])).unwrap();
        x.broken.store(true, Ordering::SeqCst);
        engine.undo().unwrap();
        assert_eq!(y.now(), ["original"]);
        x.broken.store(false, Ordering::SeqCst);
        engine.undo().unwrap();
        assert_eq!(x.now(), ["original"]);
    }

    #[test]
    fn widget_sets_wait_for_the_app() {
        let (dir, x, y, engine) = setup();
        // The app has widget sets, the command line doesn't.
        let mut app = Engine::new(dir.path().into(), vec![Box::new(x.clone())]);
        let sets = Fake { id: WIDGET_SETS, ..y.clone() };
        app.add_adapter(Box::new(sets.clone()));
        app.apply("1", &pick(&[("x", "a"), (WIDGET_SETS, "a")])).unwrap();

        let out = engine.undo().unwrap();
        let error = out.iter().find(|o| o.tool == WIDGET_SETS).unwrap().error.clone().unwrap();
        assert!(error.contains("open SkinSuite"), "{error}");
        assert_eq!((x.now(), sets.now()), (vec!["original".to_string()], vec!["a".to_string()]));

        app.undo().unwrap();
        assert_eq!(sets.now(), ["original"]);
        assert_eq!(app.state().unwrap().undo_count, 0);
    }

    #[test]
    fn unknown_items_change_nothing() {
        let (_dir, x, _y, engine) = setup();
        let out = engine.apply("1", &pick(&[("x", "C:\\evil.exe")])).unwrap();
        assert!(out[0].error.is_some());
        assert_eq!(x.now(), ["original"]);
        assert_eq!(engine.state().unwrap().undo_count, 0);
    }

    #[test]
    fn profiles_round_trip_and_are_not_overwritten() {
        let (dir, _x, _y, engine) = setup();
        let profile = Profile { name: "Late night".into(), items: pick(&[("x", "a\\b.ini")]) };
        engine.save_profile(&profile).unwrap();
        assert!(engine.save_profile(&profile).is_err());
        fs::write(dir.path().join("profiles/bad.toml"), "nope").unwrap();
        let state = engine.state().unwrap();
        assert_eq!(state.profiles, [profile]);
        assert_eq!(state.warnings.len(), 1);
    }

    #[test]
    fn settings_from_an_old_name_move_along_once() {
        for name in OLD_FOLDERS {
            let config = tempfile::tempdir().unwrap();
            let (old, new) = (config.path().join(name), config.path().join(FOLDER));
            assert_eq!(settings_folder(config.path()), new);

            fs::create_dir(&old).unwrap();
            let path = |app: &str| format!(r"C:\\x\\.config\\{app}\\pictures\\a.webp");
            fs::write(old.join("widgets.json"), path(name)).unwrap();
            assert_eq!(settings_folder(config.path()), new);
            assert_eq!(fs::read_to_string(new.join("widgets.json")).unwrap(), path(FOLDER));
            fs::write(new.join("widgets.json"), "mine").unwrap();
            assert!(!old.exists());

            // An old folder that comes back never replaces the new one.
            fs::create_dir(&old).unwrap();
            assert_eq!(settings_folder(config.path()), new);
            assert_eq!(fs::read_to_string(new.join("widgets.json")).unwrap(), "mine");
        }
    }

    #[test]
    fn the_newest_old_name_goes_first() {
        let config = tempfile::tempdir().unwrap();
        for name in OLD_FOLDERS {
            fs::create_dir(config.path().join(name)).unwrap();
            fs::write(config.path().join(name).join("from"), name).unwrap();
        }
        let dir = settings_folder(config.path());
        assert_eq!(fs::read_to_string(dir.join("from")).unwrap(), OLD_FOLDERS[0]);
    }
}
