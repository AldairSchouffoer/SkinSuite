# widgetengine
Bringing widgets and wallpapers closer.

One app to control the desktop customization tools you already use. This early
prototype switches Rainmeter skins and Wallpaper Engine wallpapers together,
saves combinations as profiles, and can undo every change.

## Run it

You need Windows 10 or 11, [Rust](https://rustup.rs), Microsoft C++ Build Tools
and Node.js, plus Rainmeter and/or Wallpaper Engine.

```powershell
cd app
npm install
npm run tauri dev
```

Run the tests with `cargo test`.

## Command line

```powershell
cargo run -p widgetctl -- status
cargo run -p widgetctl -- list rainmeter clock
cargo run -p widgetctl -- apply "My profile"
cargo run -p widgetctl -- undo
```

## Profiles

Profiles are text files in `~/.config/widgetengine/profiles`. They name items by
id and never include other people's content. Tools you leave out are not touched.

```toml
name = "Beach clock"

[items]
wallpaper-engine = ["default/beach"]
rainmeter = ['illustro\Clock\Clock.ini']
```

## Layout

- `crates/core`: adapters, profiles and undo. Windows code stays in `src/windows`.
- `crates/cli`: the `widgetctl` command.
- `app`: the Tauri and React interface.

To support another tool, implement `Adapter` and add it to `default_adapters`.

## Known limits

- A wallpaper is applied to every monitor.
- Wallpaper Engine must be running, and playlists aren't supported yet.
- Wallpapers rated Questionable or Mature are never shown.
- "Application" wallpapers are hidden because they run arbitrary programs.
