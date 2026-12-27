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
- **Editor** (`App.tsx`, `Preview.tsx`, `Library.tsx`, `Widgets.tsx`): changed after Tiago tried it. All wallpapers
  are on the left, the preview is in the middle and the widgets are on the right, instead of a row at the bottom.
  The app opens here, and Home is one click away. Rainmeter is a tab on the right, shown when it is installed. What used to be called a widget set is now a widget layout,
  so it isn't confused with the sets on Home.
- **Arrange on desktop** (`overlay.html`, `overlay.ts`): the bar with styles, size, Remove, widgets, Undo and Done.
- **Discover** (`src-tauri/src/workshop.rs`): opens the Wallpaper Engine Workshop on Steam's website in a window of
  the app. "Get this wallpaper" on a wallpaper's page opens it in Steam, where people are signed in already. This
  needs no Steam key.

Checked in a browser with a stand-in for the Rust side, not yet on Windows.

## Left

- Trying it on Windows: the colours read from the wallpaper, the bar on the desktop, the Discover window.
- Discover in the design's own look, with results in the app. This needs a Steam Web API key, see "Discover" in
  README.md.
- Glass has no blur on the desktop, as README.md expected.
- History tab with earlier wallpapers (not part of the design).
