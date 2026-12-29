//! Sound, colours and settings of the wallpapers Wallpaper Engine shows.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

#[cfg(not(windows))]
use crate::Error;
use crate::Result;

/// Setting name -> value.
pub type Values = Map<String, Value>;

/// One thing that can be changed about a wallpaper.
#[derive(Debug, Clone, Serialize)]
pub struct Setting {
    pub name: String,
    pub label: String,
    /// "bool", "slider", "color", "combo" or "textinput".
    pub kind: String,
    pub value: Value,
    pub default: Value,
    pub min: Option<f64>,
    pub max: Option<f64>,
    /// The choices of a "combo": label and value.
    pub choices: Vec<(String, Value)>,
    /// Only counts while this other setting has this value.
    pub when: Option<(String, String)>,
}

/// How the wallpapers are spread over the screens.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Spread {
    /// Each screen has its own.
    #[default]
    Each,
    /// One wallpaper across all screens.
    Stretch,
    /// The same one on every screen.
    Same,
}

/// Settings every wallpaper has. 50 is the middle: no change.
pub const BASIC: [&str; 5] = ["volume", "wec_brs", "wec_con", "wec_sa", "wec_hue"];
/// Turns the four colour settings on.
pub const COLORS_ON: &str = "wec_e";

/// The settings in a `project.json` that the interface can show, in the maker's order.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn read_settings(project: &Value) -> Vec<Setting> {
    let Some(all) = project.pointer("/general/properties").and_then(Value::as_object) else {
        return Vec::new();
    };
    let mut all: Vec<_> = all.iter().collect();
    all.sort_by_key(|(_, p)| p["order"].as_i64().unwrap_or(i64::MAX));
    all.into_iter()
        .filter_map(|(name, p)| {
            let kind = p["type"].as_str()?.to_lowercase();
            if !["bool", "slider", "color", "combo", "textinput"].contains(&kind.as_str()) {
                return None;
            }
            let choices = p["options"].as_array().into_iter().flatten();
            Some(Setting {
                name: name.clone(),
                label: label(p["text"].as_str().unwrap_or(name)),
                kind,
                value: p["value"].clone(),
                default: p["value"].clone(),
                min: p["min"].as_f64(),
                max: p["max"].as_f64(),
                choices: choices
                    .map(|c| (label(c["label"].as_str().unwrap_or_default()), c["value"].clone()))
                    .collect(),
                when: p["condition"].as_str().and_then(only_when),
            })
        })
        .collect()
}

/// Reads `mode.value == "own"`. Conditions can be any script, and others are left out.
fn only_when(condition: &str) -> Option<(String, String)> {
    let (name, value) = condition.split_once("==")?;
    let name = name.trim().strip_suffix(".value")?;
    let value = value.trim_start_matches('=').trim();
    let inner = value.strip_prefix(['"', '\''])?.strip_suffix(['"', '\''])?;
    let simple = |text: &str| text.chars().all(|c| c.is_alphanumeric() || "_- ".contains(c));
    (simple(name) && simple(inner)).then(|| (name.into(), inner.into()))
}

/// Labels can hold HTML, or the name of a text inside Wallpaper Engine.
fn label(text: &str) -> String {
    let mut plain = String::new();
    let mut in_tag = false;
    for c in text.chars() {
        match c {
            '<' => in_tag = true,
            '>' if in_tag => {
                in_tag = false;
                plain.push(' ');
            }
            _ if !in_tag => plain.push(c),
            _ => {}
        }
    }
    let plain = plain.split_whitespace().collect::<Vec<_>>().join(" ");
    match plain.strip_prefix("ui_") {
        Some(key) => {
            let key = key.strip_prefix("browse_properties_").unwrap_or(key).replace('_', " ");
            let mut chars = key.chars();
            chars.next().map(|c| c.to_uppercase().chain(chars).collect()).unwrap_or_default()
        }
        None => plain,
    }
}

/// The settings of a wallpaper, with the values Wallpaper Engine has for them now.
/// The first ones are [`BASIC`].
pub fn settings(id: &str) -> Result<Vec<Setting>> {
    #[cfg(windows)]
    return crate::windows::wallpaper_engine::settings(id);
    #[cfg(not(windows))]
    Err(Error::msg(format!("no settings for {id} on this system")))
}

/// Change settings of the wallpaper on a monitor.
pub fn change(monitor: u32, values: &Values) -> Result<()> {
    #[cfg(windows)]
    return crate::windows::wallpaper_engine::change(monitor, values);
    #[cfg(not(windows))]
    Err(Error::msg(format!("can't change {} settings on monitor {monitor}", values.len())))
}

/// Turn the sound of all wallpapers off or on.
pub fn mute(on: bool) -> Result<()> {
    #[cfg(windows)]
    return crate::windows::wallpaper_engine::mute(on);
    #[cfg(not(windows))]
    Err(Error::msg(format!("can't set mute to {on} on this system")))
}

/// How the wallpapers are spread over the screens now.
pub fn spread() -> Result<Spread> {
    #[cfg(windows)]
    return crate::windows::wallpaper_engine::spread();
    #[cfg(not(windows))]
    Err(Error::NotInstalled("Wallpaper Engine"))
}

/// Spread them another way. Wallpaper Engine restarts for this, which takes some seconds.
/// The wallpaper of monitor `keep` stays when there is one for all `monitors`.
pub fn set_spread(to: Spread, monitors: &[u32], keep: u32) -> Result<()> {
    #[cfg(windows)]
    return crate::windows::wallpaper_engine::set_spread(to, monitors, keep);
    #[cfg(not(windows))]
    Err(Error::msg(format!("can't set {to:?} on {monitors:?}, keeping {keep}, on this system")))
}

/// Where Wallpaper Engine is installed.
pub fn folder() -> Result<PathBuf> {
    #[cfg(windows)]
    return crate::windows::wallpaper_engine::folder();
    #[cfg(not(windows))]
    Err(Error::NotInstalled("Wallpaper Engine"))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn reads_the_settings_of_a_wallpaper() {
        let project = json!({ "general": { "properties": {
            "b": { "order": 2, "text": "<hr>Speed<br>of rain", "type": "slider", "min": 0, "max": 9, "value": 3 },
            "schemecolor": { "order": 0, "text": "ui_browse_properties_scheme_color", "type": "color", "value": "0 0 1" },
            "link": { "order": 1, "text": "Buy me a drink" },
            "c": { "order": 3, "text": "Mode", "type": "combo", "value": "1", "options": [{ "label": "Day", "value": "1" }] }
        } } });
        let settings = read_settings(&project);
        let labels: Vec<_> = settings.iter().map(|s| s.label.as_str()).collect();
        assert_eq!(labels, ["Scheme color", "Speed of rain", "Mode"]);
        assert_eq!((settings[1].max, &settings[1].value), (Some(9.0), &json!(3)));
        assert_eq!(settings[2].choices, [("Day".to_string(), json!("1"))]);
        assert!(read_settings(&json!({})).is_empty());
    }
}
