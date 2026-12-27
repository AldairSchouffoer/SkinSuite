use std::path::PathBuf;

use serde::Serialize;
use serde_json::Value;

use crate::Result;

/// Something a tool can show: a wallpaper, a skin.
#[derive(Debug, Clone, Serialize)]
pub struct Item {
    /// Stable and free of local paths, so profiles can be shared.
    pub id: String,
    pub title: String,
    pub kind: String,
    pub preview: Option<PathBuf>,
    /// The full video, for wallpapers that are one.
    pub video: Option<PathBuf>,
    pub tags: Vec<String>,
    /// When it arrived on this PC, in milliseconds since 1970.
    pub added: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ToolStatus {
    pub id: &'static str,
    pub name: &'static str,
    pub installed: bool,
    pub running: bool,
    /// Whether several items can be active at once.
    pub multiple: bool,
    pub active: Vec<String>,
    pub error: Option<String>,
}

pub trait Adapter: Send + Sync {
    fn id(&self) -> &'static str;
    fn name(&self) -> &'static str;
    fn multiple(&self) -> bool;
    fn installed(&self) -> bool;
    fn running(&self) -> bool;
    fn list(&self) -> Result<Vec<Item>>;
    fn active(&self) -> Result<Vec<String>>;
    /// The listed item an id refers to, without extras such as a monitor number.
    fn item_id<'a>(&self, id: &'a str) -> &'a str {
        id
    }
    /// What to say when a profile asks for an item that isn't there.
    fn missing(&self, id: &str) -> String {
        format!("\"{id}\" is not installed on this PC")
    }
    /// Everything needed to return to the present state.
    fn snapshot(&self) -> Result<Value>;
    /// Make `ids` active in place of what they replace. Must confirm the tool really changed.
    fn apply(&self, ids: &[String]) -> Result<()>;
    fn restore(&self, snapshot: &Value) -> Result<()>;
}
