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
    /// Everything needed to return to the present state.
    fn snapshot(&self) -> Result<Value>;
    /// Make exactly `ids` active. Must confirm the tool really changed.
    fn apply(&self, ids: &[String]) -> Result<()>;
    fn restore(&self, snapshot: &Value) -> Result<()>;
}
