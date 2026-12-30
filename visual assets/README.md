# Portfolio pictures

| Folder | What is in it |
| --- | --- |
| `showcase/` | Finished pictures, 2880 x 1620. Start with `1-cover.png`. `social-1280x640.png` is for link previews and GitHub |
| `screens/` | Plain screenshots of every page, and six whole desktops |
| `logo/` | The bolt from the Penpot file: with the name, alone, and as an icon in every color, as SVG and PNG |
| `source/` | The scripts that make all of it |

## Text you can use

> **ThunderSkin** is a Windows app that brings live wallpapers and widgets together. Pick a wallpaper for each
> screen, put widgets on top, and change everything in a live preview or right on the desktop. It works with
> Wallpaper Engine and Rainmeter. Built with Rust, Tauri, React and TypeScript. In development.

The first interface and its 16 widgets come from Tiago's `backdrop` branch, so credit Tiago too.

## Good to know

- The interface in the pictures is the real one, running in a browser. The wallpapers, weather, tasks and PC figures
  are samples, and the window's title bar is drawn on.
- The wallpapers were drawn for this. Don't publish pictures with wallpapers from the Steam Workshop without asking
  their makers.

## Make them again

After the interface changes, with Chrome installed and `npm install` done in `app`:

```powershell
cd "visual assets/source"
npm install
npm run build
```

`node screens.mjs home` or `node images.mjs cover` makes only the ones with that word in the name.
The sample content is in `sample.mjs`.
