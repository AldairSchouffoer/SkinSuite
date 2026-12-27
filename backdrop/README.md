# Backdrop

Tiago's first version: 16 widgets on top of any Wallpaper Engine wallpaper, with a wallpaper picker.
It is a separate Electron app, kept on this branch as a reference while the widgets move into the Tauri app.

![Backdrop](preview.png)

## Run it

Double-click `Start Backdrop.cmd` on Windows. The first start downloads Electron (about 150 MB).

## Where things are

| File | What it does |
| --- | --- |
| `app/ui/widgets.js` | The widgets. Each is one entry with its settings and its HTML |
| `app/ui/stage.js` | Drag, resize and snapping, shared by the preview and the desktop |
| `app/desktop-layer.js` | Keeps the widget window on the desktop, also after Win+D |
| `app/library.js` | Finds Steam and the wallpapers, sends commands to Wallpaper Engine |
| `app/main.js` | Windows, tray, saved layouts |

`app/node_modules` holds only koffi, which calls Windows functions, so the app starts without Node.js installed.
`tests/interface.js` is the interface test; it needs a prepared folder and won't run on its own yet.

Weather by Open-Meteo.com. Fonts are under the SIL Open Font License (`app/fonts`).
