//! The Steam games on this PC.

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::text::{decode, vdf_value};
use crate::Result;

#[derive(Debug, Clone, Serialize)]
pub struct Game {
    /// Steam's number for it.
    pub id: String,
    pub name: String,
    pub folder: PathBuf,
    /// Seconds since 1970, or 0 when it was never played.
    pub played: u64,
    /// The tall picture Steam shows in its library.
    pub cover: Option<PathBuf>,
}

/// Things Steam installs that aren't games. The first is Wallpaper Engine.
const NOT_GAMES: [&str; 2] = ["431960", "228980"];
const COVERS: [&str; 2] = ["library_600x900.jpg", "library_capsule.jpg"];

/// The last played ones first.
pub fn games() -> Result<Vec<Game>> {
    #[cfg(windows)]
    let (steam, libraries) = crate::windows::wallpaper_engine::steam()?;
    #[cfg(not(windows))]
    let (steam, libraries) = (PathBuf::new(), Vec::new());
    Ok(read(&steam, &libraries))
}

/// `libraries` are the `steamapps` folders.
fn read(steam: &Path, libraries: &[PathBuf]) -> Vec<Game> {
    let covers = steam.join("appcache").join("librarycache");
    let mut games: Vec<Game> = Vec::new();
    for library in libraries {
        for file in fs::read_dir(library).into_iter().flatten().flatten() {
            let name = file.file_name().to_string_lossy().into_owned();
            if !(name.starts_with("appmanifest_") && name.ends_with(".acf")) {
                continue;
            }
            let Ok(bytes) = fs::read(file.path()) else { continue };
            let text = decode(&bytes);
            let get = |key: &str| vdf_value(&text, key);
            let (Some(id), Some(name), Some(dir)) = (get("appid"), get("name"), get("installdir")) else {
                continue;
            };
            let folder = library.join("common").join(dir);
            if NOT_GAMES.contains(&id.as_str())
                || !id.bytes().all(|b| b.is_ascii_digit())
                || games.iter().any(|g| g.id == id)
                || !folder.is_dir()
            {
                continue;
            }
            let played = get("LastPlayed").and_then(|n| n.parse().ok()).unwrap_or(0);
            games.push(Game { cover: cover(&covers, &id), id, name, folder, played });
        }
    }
    games.sort_by(|a, b| b.played.cmp(&a.played).then_with(|| a.name.cmp(&b.name)));
    games
}

/// Steam has kept these in one folder, in a folder per game, and one deeper.
fn cover(covers: &Path, id: &str) -> Option<PathBuf> {
    let own = covers.join(id);
    let deeper = fs::read_dir(&own).into_iter().flatten().flatten().map(|d| d.path()).filter(|p| p.is_dir());
    let mut places = vec![own.clone()];
    places.extend(deeper);
    COVERS
        .iter()
        .flat_map(|name| places.iter().map(move |p| p.join(name)))
        .chain([covers.join(format!("{id}_library_600x900.jpg"))])
        .find(|p| p.is_file())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_games_and_their_covers() {
        let root = std::env::temp_dir().join(format!("we-games-{}", std::process::id()));
        let apps = root.join("steamapps");
        let write = |path: PathBuf, text: &str| {
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, text).unwrap();
        };
        for (id, name, played) in [("10", "Old", 5), ("20", "New \\\"Game\\\"", 9), ("431960", "Wallpaper Engine", 99)] {
            write(
                apps.join(format!("appmanifest_{id}.acf")),
                &format!("\"AppState\"\n{{\n\t\"appid\"\t\t\"{id}\"\n\t\"name\"\t\t\"{name}\"\n\t\"installdir\"\t\t\"{id}\"\n\t\"LastPlayed\"\t\t\"{played}\"\n}}"),
            );
            fs::create_dir_all(apps.join("common").join(id)).unwrap();
        }
        write(root.join("appcache/librarycache/20/abc/library_600x900.jpg"), "x");
        write(root.join("appcache/librarycache/10_library_600x900.jpg"), "x");
        let games = read(&root, &[apps]);
        let _ = fs::remove_dir_all(&root);
        let names: Vec<_> = games.iter().map(|g| g.name.as_str()).collect();
        assert_eq!(names, ["New \"Game\"", "Old"]);
        assert!(games.iter().all(|g| g.cover.is_some()));
    }
}
