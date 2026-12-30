// Puts the screenshots and the logo together in pictures for a portfolio.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launch } from "./browser.mjs";
import { COLORS, files, icon } from "./logo.mjs";

const out = fileURLToPath(new URL("../showcase/", import.meta.url));
mkdirSync(out, { recursive: true });
const at = (path) => new URL(path, import.meta.url).href;
const wall = (name) => at(`./wallpapers/${name}.jpg`);
const screen = (name) => at(`../screens/${name}.png`);

const CSS = `
@font-face { font-family: Geist; src: url(${at("../../app/public/fonts/geist.woff2")}); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
body { width: 1920px; height: 1080px; overflow: hidden; position: relative; background: #1b1c1f center / cover; color: #f3f3f1; font: 30px/1.4 Geist; }
h1 { font-size: 76px; line-height: 1.05; font-weight: 600; letter-spacing: -.04em; text-wrap: balance; }
p { color: #b4b6bb; text-wrap: pretty; }
.window { position: absolute; border-radius: 10px; overflow: hidden; background: #1b1c1f; box-shadow: 0 0 0 1px rgb(255 255 255 / .14), 0 40px 90px rgb(8 6 30 / .55); }
.window::before { content: "ThunderSkin"; display: block; padding: 0 16px; font: 16px/38px "Segoe UI"; background: #131416; color: #d9d9d6; }
.window svg { position: absolute; right: 0; top: 0; width: 138px; height: 38px; stroke: #d9d9d6; fill: none; }
.window img { display: block; width: 100%; }
.logo svg { display: block; height: 100%; }
`;
const win = (shot, style) => `<div class="window" style="${style}"><svg viewBox="0 0 138 38"><path d="M18 19.500h10M64.500 14.500h9v9h-9zM110 14.500l10 10M120 14.500l-10 10"/></svg><img src="${screen(shot)}"></div>`;
const logo = (name, height, style = "") => `<div class="logo" style="height:${height}px;${style}">${files[name]}</div>`;
const LINE = "Live wallpapers per screen, with widgets on top. One app for your Windows desktop.";

const STYLES = ["plain", "dark", "light", "tint", "glass", "hairline", "magazine", "poster", "flip", "terminal", "lcd", "notebook"];
const NAMES = { flip: "Flip board", lcd: "Pocket LCD" };
const title = (s) => NAMES[s] ?? s[0].toUpperCase() + s.slice(1);

const PICTURES = {
  "1-cover": `<style>body { background-image: url(${wall("dusk")}); }</style>
    ${logo("logo-white", 104, "position:absolute;left:96px;top:92px")}
    <p style="position:absolute;left:96px;top:232px;width:640px;font-size:34px;line-height:1.35;color:#fff">${LINE}</p>
    ${win("2-editor-widget-style", "left:800px;top:260px;width:1340px")}`,

  "2-editor": `<style>body { background-image: url(${wall("aurora")}); }</style>
    ${win("3-editor-add-widgets", "left:240px;top:60px;width:1440px")}`,

  "3-widget-styles": `<style>
      body { display: grid; grid-template: 1fr / 500px 1fr; }
      .text { padding: 84px 40px 84px 84px; display: flex; flex-direction: column; justify-content: space-between; }
      .grid { display: grid; grid-template-columns: repeat(4, 1fr); grid-template-rows: repeat(3, 1fr); gap: 6px; }
      .grid div { position: relative; overflow: hidden; background: center / cover; }
      .grid span { position: absolute; left: 14px; bottom: 12px; padding: 5px 12px; border-radius: 4px; background: #1b1c1f; font: 600 20px/1.3 Geist; }
    </style>
    <div class="text"><div><h1>12 widget styles</h1><p style="margin-top:28px">Each style sets the font, colors and background. Tint takes its color from the wallpaper.</p></div>${logo("logo-white", 52)}</div>
    <div class="grid">${STYLES.map((s) => `<div style="background-image:url(${at(`./.work/style-${s}.png`)})"><span>${title(s)}</span></div>`).join("")}</div>`,

  "4-desktops": `<style>body { display: grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); gap: 6px; } div { background: center / cover; } .big { grid-area: 1 / 1 / 3 / 3; }</style>
    ${["dusk", "whale", "aurora", "pines", "fuji", "planet"].map((d, i) => `<div class="${i ? "" : "big"}" style="background-image:url(${screen(`desktop-${d}`)})"></div>`).join("")}`,

  "5-discover": `<style>body { background-image: url(${wall("desert")}); }</style>
    ${win("5-discover", "left:240px;top:60px;width:1440px")}`,

  "6-logo": `<style>
      body { display: grid; grid-template: minmax(0, 1fr) / 760px 1fr; }
      .text { padding: 84px 60px 84px 84px; display: flex; flex-direction: column; justify-content: space-between; }
      .marks { display: grid; grid-template-columns: repeat(4, 220px); gap: 46px; align-content: center; justify-content: center; }
      .marks svg { display: block; width: 220px; }
    </style>
    <div class="text">${logo("logo-white", 92)}<div><h1>One bolt, twelve color versions</h1><p style="margin-top:28px">The logo is a lightning bolt cut out of a circle. Deep water is the main version.</p></div></div>
    <div class="marks">${Object.keys(COLORS).filter((c) => c !== "teal-and-black").map((c) => `<div>${icon(c)}</div>`).join("")}</div>`,

  "social-1280x640": `<style>body { width: 1280px; height: 640px; background-image: url(${wall("dusk")}); }</style>
    ${logo("logo-white", 78, "position:absolute;left:64px;top:60px")}
    <p style="position:absolute;left:64px;top:168px;width:410px;font-size:26px;color:#fff">${LINE}</p>
    ${win("2-editor-widget-style", "left:520px;top:172px;width:860px")}`,
};

const words = process.argv.slice(2);
const todo = Object.entries(PICTURES).filter(([name]) => !words.length || words.some((w) => name.includes(w)));
await Promise.all([1, 2, 3].map(async () => {
  const browser = await launch();
  const page = await browser.newPage();
  for (let job; (job = todo.shift()); ) {
    const [name, body] = job;
    const social = name.startsWith("social");
    const html = fileURLToPath(new URL(`./.work/${name}.html`, import.meta.url));
    writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>${CSS}</style><body>${body}`);
    await page.setViewport(social ? { width: 1280, height: 640, deviceScaleFactor: 1 } : { width: 1920, height: 1080, deviceScaleFactor: 1.5 });
    await page.goto(pathToFileURL(html).href, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${out}${name}.png` });
    rmSync(html);
  }
  await browser.close();
}));
