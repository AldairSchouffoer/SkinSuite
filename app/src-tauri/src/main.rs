#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::{Arc, Mutex};

use tauri::Manager;
use widgetengine_core::{Engine, Item, Outcome, Profile, Selection, State};

/// One change at a time; the lock also protects the undo history.
struct Shared(Arc<Mutex<Engine>>);

/// Run engine work off the UI thread, since tools can take seconds to respond.
async fn with_engine<T: Send + 'static>(
    shared: tauri::State<'_, Shared>,
    work: impl FnOnce(&Engine) -> widgetengine_core::Result<T> + Send + 'static,
) -> Result<T, String> {
    let engine = shared.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let engine = engine.lock().unwrap_or_else(|e| e.into_inner());
        work(&engine).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_state(shared: tauri::State<'_, Shared>) -> Result<State, String> {
    with_engine(shared, |e| e.state()).await
}

#[tauri::command]
async fn list_items(
    app: tauri::AppHandle,
    shared: tauri::State<'_, Shared>,
    tool: String,
) -> Result<Vec<Item>, String> {
    let items = with_engine(shared, move |e| e.list(&tool)).await?;
    // The interface may only read the preview images themselves.
    let scope = app.asset_protocol_scope();
    for preview in items.iter().filter_map(|i| i.preview.as_ref()) {
        scope.allow_file(preview).map_err(|e| e.to_string())?;
    }
    Ok(items)
}

#[tauri::command]
async fn apply(
    shared: tauri::State<'_, Shared>,
    label: String,
    selection: Selection,
) -> Result<Vec<Outcome>, String> {
    with_engine(shared, move |e| e.apply(&label, &selection)).await
}

#[tauri::command]
async fn undo(shared: tauri::State<'_, Shared>) -> Result<Vec<Outcome>, String> {
    with_engine(shared, |e| e.undo()).await
}

#[tauri::command]
async fn restore_original(shared: tauri::State<'_, Shared>) -> Result<Vec<Outcome>, String> {
    with_engine(shared, |e| e.restore_original()).await
}

#[tauri::command]
async fn save_profile(shared: tauri::State<'_, Shared>, profile: Profile) -> Result<(), String> {
    with_engine(shared, move |e| e.save_profile(&profile)).await
}

fn main() {
    let engine = Engine::open_default().expect("could not open the settings folder");
    tauri::Builder::default()
        .manage(Shared(Arc::new(Mutex::new(engine))))
        .invoke_handler(tauri::generate_handler![
            get_state,
            list_items,
            apply,
            undo,
            restore_original,
            save_profile
        ])
        .run(tauri::generate_context!())
        .expect("could not start Widgetengine");
}
