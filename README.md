# ThunderSkin
Bringing widgets and wallpapers closer.

One app for your desktop: pick Wallpaper Engine wallpapers per screen, place
widgets on top of them, and turn Rainmeter skins on and off. Wallpaper, skin and
profile changes can be undone.

The interface and its 16 widgets come from Tiago's `backdrop` branch, moved from
Electron to Tauri.

## Run it

You need Windows 10 or 11, [Rust](https://rustup.rs), Microsoft C++ Build Tools
and Node.js, plus Wallpaper Engine and/or Rainmeter.

```powershell
cd app
npm install
npm run tauri dev
```

Closing the window keeps your widgets on the desktop. Quit from the icon next to
the clock. Run the tests with `cargo test`.

## Command line

```powershell
cargo run -p thunderctl -- status
cargo run -p thunderctl -- list rainmeter clock
cargo run -p thunderctl -- apply "My profile"
cargo run -p thunderctl -- undo
```

## Your files

Everything is saved in `~/.config/thunderskin`. Set `THUNDERSKIN_CONFIG_DIR` to
use another folder, for example while testing.

- `widgets.json`: widgets, widget sets and settings.
- `profiles/*.toml`: wallpapers, widget sets and skins to switch to together. Items are named
  by id, so profiles never include other people's content. Tools you leave out
  are not touched, and `#1` limits a wallpaper to one monitor.

```toml
name = "Beach clock"

[items]
wallpaper-engine = ["default/beach#0", "1345100339#1"]
rainmeter = ['illustro\Clock\Clock.ini']
```

## Where things are

| Path | What it does |
| --- | --- |
| `app/src/widgets/widgets.js` | The widgets. Each is one entry with its settings and its HTML |
| `app/src/widgets/stage.js` | Drag, resize and snapping, shared by the preview and the desktop |
| `app/src/App.tsx` | The main window |
| `app/src/overlay.ts` | The widgets on the desktop |
| `app/src-tauri/src/overlays.rs` | Keeps the widget windows on the desktop, also after Win+D |
| `app/src-tauri/src/store.rs` | Saved widgets and settings |
| `app/src-tauri/src/sets.rs` | Lets profiles and undo switch widget sets |
| `crates/core` | Wallpaper Engine and Rainmeter adapters, profiles and undo |
| `crates/cli` | The `thunderctl` command |

To add a widget, add an entry to `widgets.js`. To support another tool, implement
`Adapter` in the core and add it to `default_adapters`.

## Known limits

- `thunderctl` can't switch or undo widget sets, because the app keeps those.
- Wallpaper Engine must be running, and playlists aren't supported yet.
- Wallpapers rated Questionable or Mature are never shown.
- "Application" wallpapers are hidden because they run arbitrary programs.

Weather by [Open-Meteo.com](https://open-meteo.com), free for non-commercial use.
Fonts are under the SIL Open Font License (`app/public/fonts`).
