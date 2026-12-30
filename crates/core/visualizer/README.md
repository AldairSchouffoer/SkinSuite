# The visualizer wallpapers

Silk, Liquid, Waves and Stardust: web wallpapers that the app puts in Wallpaper
Engine's own projects. `src/visualizer.rs` fills `page.html` with the parts below.

- `*.glsl`: the scenes, taken unchanged from Spotifast's full screen visualizer.
- `sound.js`: what the sound does to a scene (from `watch/sound.rs`).
- `stage.js`: draws a scene on the graphics card (from `watch/stage.rs`).
- `lyrics.js`: finds a song's words on LRCLIB (from `lyrics.rs`).
- `main.js`: the settings, the song that plays, colors and frames.
- `silk.jpg` and so on: the pictures shown in the library.

Spotifast is under the MIT license: see `LICENSE-spotifast`.

To look at them without Wallpaper Engine, write them to a folder with
`cargo run -p widgetengine-core --example visualizer -- <folder>` and open an `index.html`.
