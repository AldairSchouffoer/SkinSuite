//! Lets profiles and undo switch widget sets, like they switch wallpapers.
//!
//! Undo only goes back to the earlier set. It never discards edits inside one.

use std::sync::{Arc, Mutex, MutexGuard};

use serde_json::Value;
use widgetengine_core::{Adapter, Error, Item, Result, WIDGET_SETS};

use crate::store::{Store, MAIN};

pub struct WidgetSets(pub Arc<Mutex<Store>>);

impl WidgetSets {
    fn store(&self) -> MutexGuard<'_, Store> {
        crate::lock(&self.0)
    }
}

impl Adapter for WidgetSets {
    fn id(&self) -> &'static str {
        WIDGET_SETS
    }
    fn name(&self) -> &'static str {
        "Widgets"
    }
    fn multiple(&self) -> bool {
        false
    }
    fn installed(&self) -> bool {
        true
    }
    fn running(&self) -> bool {
        true
    }
    fn list(&self) -> Result<Vec<Item>> {
        let item = |s: crate::store::SetName| Item {
            id: s.id,
            title: s.name,
            kind: String::new(),
            preview: None,
            tags: Vec::new(),
            added: None,
            video: None,
        };
        Ok(self.store().sets().into_iter().map(item).collect())
    }
    fn active(&self) -> Result<Vec<String>> {
        Ok(vec![self.store().set().to_string()])
    }
    fn missing(&self, _id: &str) -> String {
        "that widget set was deleted or is not on this PC".into()
    }
    fn snapshot(&self) -> Result<Value> {
        Ok(self.store().set().into())
    }
    fn apply(&self, ids: &[String]) -> Result<()> {
        let [id] = ids else { return Err(Error::msg("choose one widget set")) };
        self.store().show_set(id).map_err(Error::msg)
    }
    fn restore(&self, snapshot: &Value) -> Result<()> {
        let id = snapshot.as_str().ok_or_else(|| Error::msg("unexpected undo data"))?;
        let mut store = self.store();
        // The set may be deleted by now. Failing would block every older undo step.
        store.show_set(id).or_else(|_| store.show_set(MAIN)).map_err(Error::msg)
    }
}
