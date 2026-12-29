//! Widgetengine core: one interface over several desktop customization tools.
//!
//! Each tool is an [`Adapter`]. The [`Engine`] applies selections across them,
//! recording the previous state on disk first so every change can be undone.

mod adapter;
mod engine;
mod error;
pub mod games;
mod profile;
mod text;
pub mod visualizer;
pub mod wallpaper;

#[cfg(windows)]
mod windows;

pub use adapter::{Adapter, Item, ToolStatus};
pub use engine::{Engine, Outcome, State, WIDGET_SETS};
pub use error::{Error, Result};
pub use profile::{Profile, Selection};

/// Every adapter available on this platform.
pub fn default_adapters() -> Vec<Box<dyn Adapter>> {
    #[cfg(windows)]
    {
        vec![
            Box::new(windows::wallpaper_engine::WallpaperEngine),
            Box::new(windows::rainmeter::Rainmeter),
        ]
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}
