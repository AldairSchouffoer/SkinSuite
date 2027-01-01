//! Wallpapers that come with the app: scenes that move with the music, in the
//! colors of the album cover, with the song's words. Made from Spotifast's
//! full screen visualizer; see `visualizer/README.md`.

use std::path::Path;
use std::{fs, io};

use serde_json::{json, Value};

const PAGE: &str = include_str!("../visualizer/page.html");
/// The start of the names of their folders. It keeps the app's first name, because
/// saved setups and Wallpaper Engine's own config point to these folders.
const FOLDER: &str = "widgetengine-";
const SCRIPTS: [&str; 4] = [
    include_str!("../visualizer/sound.js"),
    include_str!("../visualizer/stage.js"),
    include_str!("../visualizer/lyrics.js"),
    include_str!("../visualizer/main.js"),
];
const LICENSE: &str = include_str!("../visualizer/LICENSE-spotifast");

struct Scene {
    name: &'static str,
    /// Its shaders by name, besides the shared ones.
    shaders: &'static [(&'static str, &'static str)],
    preview: &'static [u8],
    /// Where the words hang, in percent from the top.
    words_at: f32,
}

macro_rules! shader {
    ($name:literal) => {
        ($name, include_str!(concat!("../visualizer/", $name, ".glsl")))
    };
}

const SHARED: [(&str, &str); 3] = [shader!("common"), shader!("glow"), shader!("finish")];
const SCENES: [Scene; 4] = [
    Scene {
        name: "Silk",
        shaders: &[shader!("silk")],
        preview: include_bytes!("../visualizer/silk.jpg"),
        words_at: 46.0,
    },
    Scene {
        name: "Liquid",
        shaders: &[shader!("liquid")],
        preview: include_bytes!("../visualizer/liquid.jpg"),
        words_at: 10.0,
    },
    Scene {
        name: "Waves",
        shaders: &[shader!("waves"), shader!("sea"), shader!("crests"), shader!("swells")],
        preview: include_bytes!("../visualizer/waves.jpg"),
        words_at: 12.5,
    },
    Scene {
        name: "Stardust",
        shaders: &[shader!("stardust")],
        preview: include_bytes!("../visualizer/stardust.jpg"),
        words_at: 46.0,
    },
];

impl Scene {
    fn id(&self) -> String {
        self.name.to_lowercase()
    }

    fn page(&self) -> String {
        let shaders: String = SHARED
            .iter()
            .chain(self.shaders)
            .map(|(name, text)| format!("<script type=\"x-shader\" id=\"{name}\">\n{text}</script>\n"))
            .collect();
        PAGE.replace("{{title}}", self.name)
            .replace("{{scene}}", &self.id())
            .replace("{{shaders}}", &shaders)
            // The page has one script, so nothing is handed over between files.
            .replace("{{scripts}}", &SCRIPTS.join("\n").replace("export { findLyrics, sungLine };\n", ""))
    }

    fn project(&self) -> Value {
        let slider = |text: &str, value: f32, min: i32, max: i32| {
            json!({ "type": "slider", "text": text, "value": value, "min": min, "max": max, "fraction": false })
        };
        let switch = |text: &str, value: bool| json!({ "type": "bool", "text": text, "value": value });
        let color = |text: &str, value: &str| {
            json!({ "type": "color", "text": text, "value": value, "condition": "colors.value == \"own\"" })
        };
        let mut shift = slider("Lyrics earlier or later (seconds)", 0.0, -5, 5);
        shift["fraction"] = true.into();
        shift["step"] = 0.1.into();
        shift["precision"] = 1.into();
        let settings = [
            ("movement", slider("How much it moves with the music", 100.0, 20, 200)),
            ("speed", slider("Speed", 100.0, 25, 400)),
            (
                "colors",
                json!({ "type": "combo", "text": "Colors", "value": "cover", "options": [
                    { "label": "From the album cover", "value": "cover" },
                    { "label": "My own", "value": "own" },
                ] }),
            ),
            ("color1", color("First color", "0.45 0.55 1")),
            ("color2", color("Second color", "0.85 0.35 0.95")),
            ("color3", color("Third color", "0.3 0.9 0.9")),
            ("lyrics", switch("Show the lyrics", true)),
            ("lyricsize", slider("Size of the lyrics", 100.0, 50, 250)),
            ("lyricplace", slider("Height of the lyrics (0 is the top)", self.words_at, 5, 95)),
            ("lyriclight", slider("Brightness of the lyrics", 59.0, 10, 100)),
            ("lyricshift", shift),
            ("songname", switch("Show the song's name", false)),
            ("idle", switch("Keep moving when nothing plays", false)),
            ("detail", slider("Detail (lower is lighter for your PC)", 100.0, 40, 100)),
        ];
        let settings: serde_json::Map<_, _> = settings
            .into_iter()
            .enumerate()
            .map(|(order, (name, mut setting))| {
                setting["order"] = order.into();
                (name.to_string(), setting)
            })
            .collect();
        json!({
            "title": format!("{} (music visualizer)", self.name),
            "description": "Moves with your music, in the colors of the album cover. Lyrics come from lrclib.net.",
            "type": "web",
            "file": "index.html",
            "preview": "preview.jpg",
            "contentrating": "Everyone",
            "tags": ["Music", "Visualizer"],
            "general": { "supportsaudioprocessing": true, "properties": settings },
        })
    }
}

/// Puts the wallpapers in `projects`, and leaves files that are right already.
/// Gives how many files changed.
pub fn write(projects: &Path) -> io::Result<usize> {
    let mut changed = 0;
    for scene in &SCENES {
        let folder = projects.join(format!("{FOLDER}{}", scene.id()));
        fs::create_dir_all(&folder)?;
        let project = serde_json::to_string_pretty(&scene.project())?;
        let page = scene.page();
        // The project comes last, because without it there is no wallpaper.
        let files: [(&str, &[u8]); 4] = [
            ("index.html", page.as_bytes()),
            ("preview.jpg", scene.preview),
            ("LICENSE-spotifast.txt", LICENSE.as_bytes()),
            ("project.json", project.as_bytes()),
        ];
        for (name, content) in files {
            let file = folder.join(name);
            if fs::read(&file).ok().as_deref() != Some(content) {
                fs::write(&file, content)?;
                changed += 1;
            }
        }
    }
    Ok(changed)
}

/// Puts them in Wallpaper Engine's own projects, if it is on this PC.
pub fn install() -> crate::Result<usize> {
    let projects = crate::wallpaper::folder()?.join("projects");
    if !projects.is_dir() {
        return Ok(0);
    }
    Ok(write(&projects.join("myprojects"))?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::wallpaper::read_settings;

    #[test]
    fn every_scene_is_a_whole_wallpaper() {
        let folder = std::env::temp_dir().join(format!("visualizer-{}", std::process::id()));
        assert_eq!(write(&folder).unwrap(), 16);
        assert_eq!(write(&folder).unwrap(), 0, "nothing to do the second time");
        for scene in &SCENES {
            let page = scene.page();
            assert!(!page.contains("{{"), "{} has an empty place", scene.name);
            assert!(!page.contains("\nexport "));
            for (name, _) in SHARED.iter().chain(scene.shaders) {
                assert!(page.contains(&format!("id=\"{name}\"")));
            }
            let settings = read_settings(&scene.project());
            assert_eq!(settings.len(), 14);
            assert_eq!(settings[0].name, "movement");
            assert_eq!(settings[3].when, Some(("colors".into(), "own".into())));
        }
        fs::remove_dir_all(folder).unwrap();
    }
}
