# Building the design

Kept up to date while the design is built on the branch `new-design`.

## Done

- **Look**: colours, corners and Geist in `app/src/styles.css`.
- **Widget styles**: all 12, in `app/src/widgets/looks.css`, `looks.json` and `looks.ts`. The style is saved as
  `look`. Widgets with the old `panel` setting keep working. Tint and the dark text for Plain are read from the
  wallpaper's preview picture in `wall.ts`.
- **Home** (`Home.tsx`): a preview per screen, Next wallpaper, Edit, sets (the saved profiles) and the switches.
- **Live editing** (`live` in the settings, on by default): when off, changes wait in `drafts` in `App.tsx` until
  "Set as wallpaper". When on, that button is hidden because changes show right away.
- **Flow**: the app opens on Home, Edit opens the editor, Discover finds new wallpapers. Back goes to the page you
  came from (`trail` in `App.tsx`).
- **Editor** (`App.tsx`, `Preview.tsx`, `Recent.tsx`, `Library.tsx`, `Widgets.tsx`): widgets are on the right. The row at
  the bottom has recent wallpapers, or matches from the library and the Workshop while searching. "All wallpapers"
  opens the full library. Rainmeter is a tab on the right, shown when it is installed.
  What used to be called a widget set is now a widget layout,
  so it isn't confused with the sets on Home.
- **Arrange on desktop** (`overlay.html`, `overlay.ts`): the bar with styles, size, Remove, widgets, Undo and Done.
- **Done** leaves the editor and says what was saved. The line above the preview says what just changed. With live
  editing off, Apply and Done put the changes on the desktop.
- **Home** shows recent and less recent wallpapers. Sets are behind the Sets button, switches are in Settings, and the
  live editing switch is in the editor. There is no undo for wallpapers: pick an earlier one from the recent ones.
- **Library** (`Library.tsx`) opens from Home and from the editor.
- **Movement**: `glide` in `ui.tsx` changes pages with a view transition, the rest is at the end of `styles.css`.
- **Downloads** (`Downloads.tsx`, `subscribe.rs`): progress and cancel. Cancelling unsubscribes.
- **Light in the background**: closing the main window destroys it, and only the widget windows stay. Settings shows
  what the app used while the window was closed.
- **Discover** (`Discover.tsx`, `src-tauri/src/search.rs`, `subscribe.rs`): searches the Workshop inside the app and needs
  no Steam key. The public Workshop page gives the ids and `GetPublishedFileDetails` the details. Mature and
  questionable wallpapers are left out. "Add to my wallpapers" subscribes through the running Steam app, with the
  `steam_api64.dll` that comes with Wallpaper Engine, so no Steam window opens.
- **Sound and colours** (`Adjust.tsx`, `crates/core/src/wallpaper.rs`): Mute, and per wallpaper its volume, brightness,
  contrast, saturation, hue and the maker's own settings, through Wallpaper Engine's `applyProperties`. Kept in
  `widgets.json` and applied again when the wallpaper comes back.
- **Sharper preview**: a video wallpaper plays its own file in the editor. Others only have a small preview picture.

Checked in a browser with a stand-in for the Rust side, not yet on Windows.

## Left

- Trying it on Windows: the colours read from the wallpaper, the bar on the desktop, searching and downloading in Discover, mute and the colours.
- Discover: Try on desktop.
- The maker's settings ignore their `condition`, so some do nothing until another one is on.
- Glass has no blur on the desktop, as README.md expected.
- History tab with earlier wallpapers (not part of the design).
