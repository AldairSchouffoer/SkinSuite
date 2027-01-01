# SkinSuite: context for Claude

Handover of the work so far, last updated 1 January 2027. This repo is public: never add keys,
email addresses or other personal details here. How to run the app and where things are is in
`README.md`. The design is in `design/`, its progress in `design/PROGRESS.md`, and pictures and
logos in `visual assets/`.

## What we are making

One Windows app that brings Wallpaper Engine, Rainmeter and our own widgets together, and makes
Windows as easy to customise as Linux. It may come to the Mac later. It was called Widgetengine
until 30 December 2026 and ThunderSkin until 1 January 2027, so older notes use those names. The visualizer
wallpapers keep `widgetengine-` in their folder names, because saved setups point to them.

Alda builds with Claude. Tiago does too, with less time, so mostly tests, reviews and small fixes.

## Decisions

- Rust core, Tauri 2, and React with TypeScript. The Electron version (`backdrop`) was only a start.
- Control the installed tools and never copy or bundle their content. Each tool is an `Adapter`,
  and one that fails must not stop the others.
- Wallpapers rated Questionable or Mature stay out completely, without a setting to show them.
  Wallpapers that run programs stay out too.
- Changes save the old state first. The design removed the undo button for wallpapers in favour of
  the recent ones. Alda and Tiago have not confirmed that yet.
- Closing the window keeps the widgets on the desktop on purpose. Quit is in the tray.
- Leave the real taskbar and Start menu alone. Injecting code into Explorer is fragile.

## How we work

- One change at a time: a branch from `main`, then a pull request. Alda loses track of many open
  branches, so keep it to one and explain in plain words.
- `main` is the real app. GitHub builds `SkinSuite.exe` from it for the `preview` release.
- The older branches are all merged or replaced. Don't build on them.

## Testing

- `cargo test` in the root, `npm run build` in `app`. Tests don't cover the real desktop.
- Set `SKINSUITE_CONFIG_DIR` to a temporary folder, or a test changes the real setup and undo steps.
- Only one copy runs at a time. For a test copy beside the real app, build with another
  `identifier` and `CARGO_TARGET_DIR`. It draws its own widgets over the real ones, so say so
  first and always close it.
- Trying wallpapers and skins needs Windows with Wallpaper Engine and Rainmeter running.

## Where it stands

On 30 December 2026 all 27 tests passed and the interface built. The new design is on `main`.

Not tried on Windows yet:

- Discover: searching, downloading and cancelling. A download changes the person's Steam subscriptions.
- Mute, colours and wallpaper settings, and the new bar for arranging widgets.
- The installer, Start with Windows, the web page widget, and opening a shortcut by clicking it.

Known problems:

- **The app froze once** on 28 December 2026, before the new design, and Windows closed it. The cause
  is unknown. One unproven lead: `desktop::pin` in `overlays.rs` makes Explorer's desktop window the
  owner of ours, so a stuck Explorer could block us too.
- Workshop search reads Steam's public web page, so it can break when that page changes.
- `subscribe.rs` connects to Steam as Wallpaper Engine. Check whether Steam allows it before a
  public release.
- Open-Meteo weather is free for non-commercial use only.
- The repo has no licence yet.

## Next

1. Test the new design on Windows.
2. Find the cause of the freeze.
3. Explain it when Wallpaper Engine treats two screens as one. Tiago's PC does this, Alda's doesn't.
4. Slow Rainmeter tab, skin list without internal parts, and skin previews.
5. History tab, battery widget, a shared test of the real app, and the installer.
6. Later: smart lights, hotkeys, a launcher and window tiling.
