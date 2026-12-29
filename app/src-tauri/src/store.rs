//! Widget layouts and settings, kept in `~/.config/widgetengine/widgets.json`.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use std::{fs, io};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use widgetengine_core::wallpaper::{Spread, Values};
use widgetengine_core::Selection;

use crate::scenes::Scene;

/// The interface owns the shape of a widget; here it is only stored.
pub type Widgets = Vec<Value>;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// City for the weather widgets.
    pub place: Option<Value>,
    pub units: String,
    pub hour12: bool,
    pub visible: bool,
    /// Changes in the editor go to the desktop right away.
    pub live: bool,
    /// Widgets without movement and blur, for a less powerful PC.
    pub light: bool,
    /// Wallpaper sound is off.
    pub muted: bool,
    /// Screen -> Wallpaper Engine monitor, where the two disagree.
    pub screen_map: BTreeMap<u32, u32>,
    /// When sets turn on by themselves.
    pub scenes: Vec<Scene>,
    /// Looks of widgets that were saved to use again. The interface owns their shape.
    pub presets: Vec<Value>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            place: None,
            units: "c".into(),
            hour12: false,
            visible: true,
            live: true,
            light: false,
            muted: false,
            screen_map: BTreeMap::new(),
            scenes: Vec::new(),
            presets: Vec::new(),
        }
    }
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    settings: Settings,
    /// "<screen>:default" or "<screen>:<wallpaper id>" -> widgets
    layouts: BTreeMap<String, Widgets>,
    /// Extra sets by id. The layouts above are the set called `MAIN`.
    sets: BTreeMap<String, Set>,
    /// The set on the desktop. Empty means `MAIN`.
    set: String,
    /// Wallpaper id -> what was changed about it, such as its brightness.
    looks: BTreeMap<String, Values>,
    /// The set that turned on by itself.
    scene: Option<OnNow>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct OnNow {
    pub set: String,
    /// What to go back to.
    pub before: Selection,
}

/// The set that is always there.
pub const MAIN: &str = "main";

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Set {
    name: String,
    /// Screen -> widgets
    layouts: BTreeMap<u32, Widgets>,
}

#[derive(Serialize)]
pub struct SetName {
    pub id: String,
    pub name: String,
}

#[derive(Serialize)]
pub struct Layout {
    /// Whether this wallpaper has its own widgets instead of the shared ones.
    pub own: bool,
    pub widgets: Widgets,
}

pub struct Store {
    path: PathBuf,
    saved: Saved,
    dirty: bool,
    /// Wallpaper Engine monitor -> wallpaper id. `None` holds "every monitor".
    showing: BTreeMap<Option<u32>, String>,
    spread: Spread,
}

impl Store {
    pub fn open(path: PathBuf) -> Self {
        let saved = match fs::read_to_string(&path) {
            Ok(text) => serde_json::from_str(&text).unwrap_or_else(|_| {
                // Keep a damaged file aside rather than overwriting it.
                let _ = fs::copy(&path, path.with_extension("json.damaged"));
                Saved::default()
            }),
            Err(_) => Saved::default(),
        };
        Self { path, saved, dirty: false, showing: BTreeMap::new(), spread: Spread::default() }
    }

    pub fn settings(&self) -> &Settings {
        &self.saved.settings
    }

    pub fn patch_settings(&mut self, patch: Value) -> Result<(), String> {
        let mut all = serde_json::to_value(&self.saved.settings).map_err(|e| e.to_string())?;
        let (Some(all_map), Value::Object(patch)) = (all.as_object_mut(), patch) else {
            return Err("unexpected settings".into());
        };
        all_map.extend(patch);
        self.saved.settings = serde_json::from_value(all).map_err(|e| e.to_string())?;
        self.dirty = true;
        Ok(())
    }

    /// Take in the active ids from the core. Returns whether anything changed.
    pub fn set_showing(&mut self, active: &[String]) -> bool {
        let showing = active
            .iter()
            .map(|id| match id.rsplit_once('#').map(|(b, n)| (b, n.parse().ok())) {
                Some((base, Some(n))) => (Some(n), base.to_string()),
                _ => (None, id.clone()),
            })
            .collect();
        let changed = self.showing != showing;
        self.showing = showing;
        changed
    }

    /// How the wallpapers are spread over the screens. Returns whether that changed.
    pub fn set_spread(&mut self, spread: Spread) -> bool {
        std::mem::replace(&mut self.spread, spread) != spread
    }

    pub fn spread(&self) -> Spread {
        self.spread
    }

    pub fn scene(&self) -> Option<&OnNow> {
        self.saved.scene.as_ref()
    }

    pub fn set_scene(&mut self, scene: Option<OnNow>) {
        self.saved.scene = scene;
        self.dirty = true;
    }

    /// Drop the rules of a set that is gone.
    pub fn forget_scenes(&mut self, set: &str) {
        self.saved.settings.scenes.retain(|s| s.set != set);
        self.dirty = true;
    }

    pub fn monitor(&self, screen: u32) -> u32 {
        self.saved.settings.screen_map.get(&screen).copied().unwrap_or(screen)
    }

    pub fn showing(&self, screen: u32) -> Option<&String> {
        self.showing.get(&Some(self.monitor(screen))).or_else(|| self.showing.get(&None))
    }

    pub fn look(&self, wallpaper: &str) -> Option<&Values> {
        self.saved.looks.get(wallpaper)
    }

    pub fn change_look(&mut self, wallpaper: &str, values: Values) {
        self.saved.looks.entry(wallpaper.into()).or_default().extend(values);
        self.dirty = true;
    }

    pub fn forget_look(&mut self, wallpaper: &str) {
        self.saved.looks.remove(wallpaper);
        self.dirty = true;
    }

    fn own_key(&self, screen: u32) -> Option<String> {
        self.showing(screen).map(|id| format!("{screen}:{id}"))
    }

    fn key(&self, screen: u32) -> String {
        self.own_key(screen)
            .filter(|k| self.saved.layouts.contains_key(k))
            .unwrap_or_else(|| format!("{screen}:default"))
    }

    pub fn sets(&self) -> Vec<SetName> {
        let main = SetName { id: MAIN.into(), name: "My widgets".into() };
        let others =
            self.saved.sets.iter().map(|(id, s)| SetName { id: id.clone(), name: s.name.clone() });
        std::iter::once(main).chain(others).collect()
    }

    pub fn set(&self) -> &str {
        if self.saved.sets.contains_key(&self.saved.set) { &self.saved.set } else { MAIN }
    }

    pub fn show_set(&mut self, id: &str) -> Result<(), String> {
        if id != MAIN && !self.saved.sets.contains_key(id) {
            return Err("that widget set no longer exists".into());
        }
        self.saved.set = id.into();
        self.dirty = true;
        Ok(())
    }

    /// `copy` lists the screens whose widgets the new set starts with.
    pub fn add_set(&mut self, name: &str, copy: &[u32]) -> Result<String, String> {
        let name = self.free_name(name, None)?;
        // Never reused, so an old profile can't end up showing a different set.
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
        let id = format!("set-{}", now.as_nanos());
        let layouts = copy.iter().map(|s| (*s, self.layout(*s).widgets)).collect();
        self.saved.sets.insert(id.clone(), Set { name, layouts });
        self.dirty = true;
        Ok(id)
    }

    pub fn rename_set(&mut self, id: &str, name: &str) -> Result<(), String> {
        let name = self.free_name(name, Some(id))?;
        self.saved.sets.get_mut(id).ok_or("that widget set no longer exists")?.name = name;
        self.dirty = true;
        Ok(())
    }

    pub fn delete_set(&mut self, id: &str) {
        self.saved.sets.remove(id);
        self.dirty = true;
    }

    fn free_name(&self, name: &str, except: Option<&str>) -> Result<String, String> {
        let name = name.trim();
        if name.is_empty() {
            return Err("give the widget set a name".into());
        }
        let taken = self
            .sets()
            .iter()
            .any(|s| Some(s.id.as_str()) != except && s.name.to_lowercase() == name.to_lowercase());
        if taken { Err(format!("there already is a set called \"{name}\"")) } else { Ok(name.into()) }
    }

    pub fn layout(&self, screen: u32) -> Layout {
        if let Some(set) = self.saved.sets.get(&self.saved.set) {
            let widgets = set.layouts.get(&screen).cloned().unwrap_or_default();
            return Layout { own: false, widgets };
        }
        let key = self.key(screen);
        Layout {
            own: !key.ends_with(":default"),
            widgets: self.saved.layouts.get(&key).cloned().unwrap_or_default(),
        }
    }

    pub fn set_layout(&mut self, screen: u32, widgets: Widgets) {
        self.dirty = true;
        if let Some(set) = self.saved.sets.get_mut(&self.saved.set) {
            set.layouts.insert(screen, widgets);
            return;
        }
        self.saved.layouts.insert(self.key(screen), widgets);
    }

    pub fn set_own(&mut self, screen: u32, own: bool) {
        if self.set() != MAIN {
            return;
        }
        let Some(key) = self.own_key(screen) else { return };
        if own {
            let shared = self.layout(screen).widgets;
            self.saved.layouts.entry(key).or_insert(shared);
        } else {
            self.saved.layouts.remove(&key);
        }
        self.dirty = true;
    }

    fn configs<'a>(&'a self, kind: &'a str) -> impl Iterator<Item = &'a Value> {
        self.saved
            .layouts
            .values()
            .chain(self.saved.sets.values().flat_map(|s| s.layouts.values()))
            .flatten()
            .filter(move |w| w["type"] == kind)
            .map(|w| &w["cfg"])
    }

    pub fn photos(&self) -> Vec<String> {
        // Widgets saved by older versions have one `path`.
        self.configs("photo")
            .flat_map(|c| c["paths"].as_array().into_iter().flatten().chain(c.get("path")))
            .chain(self.configs("custom").flat_map(|c| c["layers"].as_array().into_iter().flatten()).filter_map(|l| l.get("path")))
            .filter_map(|p| p.as_str().map(String::from))
            .collect()
    }

    pub fn has_shortcut(&self, target: &str) -> bool {
        self.configs("shortcuts")
            .filter_map(|c| c["items"].as_array())
            .flatten()
            .any(|s| s["path"] == target)
    }

    /// Write changes, if any. Called often, so dragging doesn't write each step.
    pub fn flush(&mut self) -> io::Result<()> {
        if !self.dirty {
            return Ok(());
        }
        if let Some(dir) = self.path.parent() {
            fs::create_dir_all(dir)?;
        }
        let temp = self.path.with_extension("json.tmp");
        fs::write(&temp, serde_json::to_string_pretty(&self.saved)?)?;
        fs::rename(&temp, &self.path)?;
        self.dirty = false;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn store() -> Store {
        Store::open(std::env::temp_dir().join("widgetengine-test-does-not-exist.json"))
    }

    #[test]
    fn wallpapers_can_keep_their_own_widgets() {
        let mut s = store();
        s.set_showing(&["a#0".into(), "b#1".into()]);
        s.set_layout(0, vec![json!({"type": "clock"})]);
        s.set_own(0, true);
        s.set_layout(0, vec![]);
        assert!(s.layout(0).own && s.layout(0).widgets.is_empty());
        s.set_showing(&["b".into()]);
        assert!(!s.layout(0).own);
        assert_eq!(s.layout(0).widgets.len(), 1);
        s.set_showing(&["a".into()]);
        s.set_own(0, false);
        assert_eq!(s.layout(0).widgets.len(), 1);
    }

    #[test]
    fn sets_keep_their_widgets_apart() {
        let mut s = store();
        s.set_showing(&["a".into()]);
        s.set_layout(0, vec![json!({"type": "clock"})]);
        let work = s.add_set("Work", &[0]).unwrap();
        assert!(s.add_set(" work ", &[]).is_err(), "names are unique");
        s.show_set(&work).unwrap();
        s.set_layout(0, vec![]);
        s.set_own(0, true);
        assert!(!s.layout(0).own && s.layout(0).widgets.is_empty());
        s.show_set(MAIN).unwrap();
        assert_eq!(s.layout(0).widgets.len(), 1);
        s.show_set(&work).unwrap();
        s.delete_set(&work);
        assert_eq!((s.set(), s.layout(0).widgets.len()), (MAIN, 1));
        assert!(s.show_set(&work).is_err());
    }

    #[test]
    fn changes_to_a_wallpaper_add_up() {
        let mut s = store();
        let values = |v: Value| v.as_object().unwrap().clone();
        s.change_look("a", values(json!({"wec_brs": 60, "volume": 5})));
        s.change_look("a", values(json!({"volume": 0})));
        assert_eq!(s.look("a").unwrap(), &values(json!({"wec_brs": 60, "volume": 0})));
        s.forget_look("a");
        assert!(s.look("a").is_none());
    }

    #[test]
    fn screens_can_be_mapped_to_other_monitors() {
        let mut s = store();
        s.set_showing(&["a#0".into(), "b#1".into()]);
        s.patch_settings(json!({"screenMap": {"0": 1, "1": 0}})).unwrap();
        assert_eq!(s.showing(0).unwrap(), "b");
        assert!(s.settings().visible, "a patch keeps other settings");
    }

    #[test]
    fn only_saved_shortcuts_can_be_opened() {
        let mut s = store();
        s.set_layout(0, vec![json!({"type": "shortcuts", "cfg": {"items": [{"path": "C:\\a.lnk"}]}})]);
        assert!(s.has_shortcut("C:\\a.lnk"));
        assert!(!s.has_shortcut("C:\\b.exe"));
    }
}
