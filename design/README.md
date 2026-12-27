# New design

This folder describes how the app should look and work. Nothing here is wired
into the app yet. The screenshots are the target. The files in `source/` hold the
exact sizes, colours and wording.

| File | What it is |
| --- | --- |
| `screens/` | Screenshots at 1440 px wide |
| `source/*.html` | The markup and logic behind each screen |
| `widget-styles.css` | 12 widget styles, written for the classes in `app/src/widgets/widgets.css` |
| `widget-styles.json` | Name, font, colours and scale of each style |

The `source` files come from a design tool. Read them, don't run them: `{{ }}`,
`sc-for` and `sc-if` are that tool's template tags, and the images in `sample/`
are not included.

## The flow

There are three screens, all in the one main window:

```
Home  ->  Edit      ->  Editor  ->  Arrange on desktop
Home  ->  Discover
Editor <-> Discover, and both have a Home button
```

### 1. Home (`screens/1-home.png`)

This is what opens first.

- One live preview per screen, with the wallpaper and its widgets. With one
  screen, show one large preview.
- **Next wallpaper** changes that screen only. **Edit** opens the editor on that
  screen.
- **Your sets** are the saved profiles: one click changes the wallpapers and
  widgets on every screen. The active one has a white outline and says "On now".
- Switches: Show widgets, Live editing, Start with Windows.

### 2. Editor (`screens/2-editor.png`, `2b-editor-widgets.png`)

- Large preview in the middle. Click a widget to select it, drag to move it.
- The right panel shows the selected widget: style, size, opacity, position and
  Remove. Add the widget's own settings (`fields` in `widgets.js`) below the
  opacity slider and let the panel scroll. With nothing selected it says "Click a
  widget in the preview to change it, or drag it to move it."
- The strip below switches between **Wallpapers** (search and type filter) and
  **Widgets** (click to add or remove). It has to stay fast with hundreds of
  wallpapers, so only draw the visible ones.
- "Own widgets for this wallpaper" is the existing own-layout switch.

### 2c. Arrange on desktop (`screens/2c-arrange-on-desktop.png`)

The main window hides and the widgets become draggable on the real desktop. A
tray at the bottom has the styles, size, Remove, the widgets, Undo and Done.

### 3. Discover (`screens/3-discover.png`)

Browse wallpapers and widgets that other people made.

- Search, a switch for Everything, Wallpapers or Widgets, and mood filters.
- Selecting something shows it in the right panel. A widget is previewed on top of
  the current wallpaper.
- **Try on desktop** shows it for real without saving. **Add to library** keeps it.

This screen needs things that don't exist yet, so build it last:

- **Wallpapers:** Steam's `IPublishedFileService/QueryFiles` can search the
  Workshop and needs a Steam Web API key. Don't ship a key inside the app.
  Whether the app can subscribe to an item itself is not checked. Opening the
  item in Steam is the safe fallback.
- **Widgets:** there is no place to share them yet. A reviewed folder in a GitHub
  repo is a simple start. A shared widget is code from a stranger, so run it in a
  sandboxed frame without access to the Tauri commands, and review it first.

## Look

These map onto the variables at the top of `app/src/styles.css`.

| Variable | Value |
| --- | --- |
| `--bg` | `#1b1c1f` |
| `--surface` | `#27292d` |
| `--raised` | `#303338` |
| `--line` | `#7b7f88` for button outlines, `#43464d` for dividers |
| `--text` | `#f3f3f1` |
| `--muted` | `#b4b6bb` |
| `--accent-ui` | `#f3f3f1`, so the main button is white with `#1b1c1f` text |
| `--radius` | `6px` for panels and pictures |
| `--radius-small` | `4px` for buttons and fields |
| `--font-ui` | Geist (open licence, add it to `app/public/fonts`), then Segoe UI |

- **Corners stay small.** 4 to 6 px everywhere, no pill shapes. Only dials and
  other round things are round.
- The interface has no colour of its own. The colour comes from the wallpapers.
- Selected things get a 2 px `#f3f3f1` outline with a 2 to 3 px gap.
- Buttons are 44 to 48 px high. Titles are Geist 600 with slightly tight spacing.

## Widget styles

`screens/4-widget-styles.png` shows all 12. New: Glass, Hairline, Magazine,
Poster, Flip board, Terminal, Pocket LCD, Notebook. Basics: Plain, Dark, Light,
Tint.

To add them:

1. Load `widget-styles.css` after `widgets.css`.
2. Save the chosen style with each widget, under a new key such as `look`. Don't
   call it `style`: the clock already uses that for its layout.
3. In `styleWidget` in `stage.js`, add the class `style-<id>`. Leave out the
   `panel-*` class, except for Plain, which keeps `panel-none`.
4. When someone picks a style, copy its font, colour and accent from
   `widget-styles.json` into the widget. They can still change them afterwards.
   Multiply the widget's size by the style's `scale` when drawing it.
5. Widgets saved with the old `panel` setting: `none` becomes Plain, `dark`
   becomes Dark and `light` becomes Light.

Good to know:

- **Glass** blurs what is behind it with `backdrop-filter`. On the desktop the
  widgets are in their own window, so the browser can't see the wallpaper and
  there will probably be no blur, only the see-through dark panel. That still
  reads well. A real blur would need a blurred copy of the wallpaper behind the
  widget, which only works for still wallpapers.
- **Tint** needs `--tint`: a deep colour picked from the wallpaper's preview image.
  Keep it dark enough for white text.
- **Plain** on a light wallpaper needs dark text. Add the class `ink-dark` then.
- The styles are drawn for the clock, date, weather, forecast, sun, PC status,
  countdown and to-do widgets. Check the others when you add them.

## Sample content

The wallpapers, names, makers, sets, city, weather, tasks and PC figures in the
screens are made up. Use the real data.

## Still open

- Rainmeter skins, saving a profile, undo for wallpaper changes, Help and
  Settings exist in the app but have no new screens. Keep them working. Skins
  could be a third tab next to Wallpapers and Widgets.

## Suggested order

1. Colours, corners and font in `styles.css`.
2. Widget styles.
3. Editor layout.
4. Home.
5. Discover.
