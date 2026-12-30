// The logo from the Penpot file "WidgetEngine": a bolt cut out of a circle, in the colors that were made for it there.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.mjs";

const word = JSON.parse(readFileSync(new URL("./wordmark.json", import.meta.url)));
const LIGHT = "#f3f3f1";
const DARK = "#1b1c1f";

/** On a square of 772. The icon around it is 1064, with corners of 236. */
export const BOLT = "M520.12 40.57C525.43 32.99 535.38 30.25 543.82 34.05C719.04 113 809.34 308.96 755.51 493.47C701.68 677.97 520.18 794.62 330 766.95C323.38 765.99 317.73 761.66 315.08 755.52C312.43 749.38 313.15 742.3 316.99 736.82L524.87 439.92C533.81 427.15 524.67 409.59 509.08 409.59L214.86 409.59C208.57 409.59 202.68 412.66 199.07 417.81L185.58 437.08C176.63 449.86 185.77 467.41 201.36 467.41L398.02 467.41C413.61 467.41 422.75 484.97 413.8 497.74L250.88 730.43C245.57 738.01 235.62 740.75 227.18 736.95C51.96 658 -38.34 462.04 15.49 277.53C69.32 93.03 250.82 -23.62 441 4.05C447.62 5.01 453.27 9.34 455.92 15.48C458.57 21.62 457.85 28.7 454.01 34.18L246.13 331.08C237.19 343.85 246.33 361.41 261.92 361.41L556.14 361.41C562.43 361.41 568.32 358.34 571.93 353.19L585.42 333.92C594.37 321.14 585.23 303.59 569.64 303.59L372.98 303.59C357.39 303.59 348.25 286.03 357.2 273.26Z";

/** Background and bolt, from top to bottom. The first is the main one. */
export const COLORS = {
  "deep-water": [["#0e4c92", "#041c3f"], ["#b5f3ec", "#4cc9d9"]],
  "teal-and-black": [["#7fe3df", "#1b9bc0", "#0c4a86"], ["#000000"]],
  "shallow-water": [["#c9f5f0", "#6fd3db"], ["#0b2f5e"]],
  "app-blue": [["#2f5bff", "#1733b0"], ["#ffffff"]],
  "paper-and-blue": [["#f7f8fc", "#cdd3e3"], ["#1f45e0", "#122b96"]],
  "red-dunes": [["#ffd9a0", "#f58a5b"], ["#4a1220"]],
  "desert-night": [["#7a1f2b", "#2b0a18"], ["#ffe0b0", "#ff9a62"]],
  "dusk-lake": [["#ffc8a2", "#f0808f"], ["#2e1650"]],
  "ringed-planet": [["#3b1c6b", "#140a2e"], ["#ffc2d4", "#f27ba5"]],
  "misty-pines": [["#e6f2e4", "#a3cdb5"], ["#17402f"]],
  "pine-night": [["#1f5a45", "#0a2720"], ["#fff6d6"]],
  "rainy-city": [["#22364f", "#0a111c"], ["#ffd977", "#ffae2b"]],
  "coral-reef": [["#0f5c78", "#06283d"], ["#ffc2ae", "#ff7d6b"]],
};

const SHIFT = 146;
const paint = (id, colors) => {
  if (colors.length === 1) return ["", colors[0]];
  // Three colors have the middle one at 55%.
  const stops = colors.map((c, i) => `<stop offset="${i === 0 ? 0 : i === colors.length - 1 ? 1 : 0.55}" stop-color="${c}"/>`).join("");
  return [`<linearGradient id="${id}" x2="0" y2="1">${stops}</linearGradient>`, `url(#${id})`];
};
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>\n`;
const tile = (color) => {
  const [a, back] = paint(`${color}-back`, COLORS[color][0]);
  const [b, bolt] = paint(`${color}-bolt`, COLORS[color][1]);
  return `<defs>${a}${b}</defs><rect width="1064" height="1064" rx="236" fill="${back}"/><path transform="translate(${SHIFT} ${SHIFT})" fill="${bolt}" d="${BOLT}"/>`;
};
export const icon = (color) => svg(1064, 1064, tile(color));

// The mark is 64 high, and the name sits on the middle of it.
const [x0, , x1] = word.bounds;
const size = 30 / word.cap;
const name = (fill, x, middle) => `<path fill="${fill}" transform="translate(${+(x - x0 * size).toFixed(2)} ${+(middle + (word.cap * size) / 2).toFixed(2)}) scale(${size.toFixed(5)})" d="${word.path}"/>`;
const wide = Math.ceil((x1 - x0) * size);
const both = (mark, ink) => svg(82 + wide, 64, mark + name(ink, 82, 32));
const alone = (ink) => svg(wide, 40, name(ink, 0, 17));
const small = `<g transform="scale(${64 / 1064})">${tile("deep-water")}</g>`;
const plain = (fill) => `<path transform="scale(${64 / 772})" fill="${fill}" d="${BOLT}"/>`;

export const files = {
  "mark-white": svg(772, 772, `<path fill="${LIGHT}" d="${BOLT}"/>`), "mark-black": svg(772, 772, `<path fill="${DARK}" d="${BOLT}"/>`),
  "logo-color-on-dark": both(small, LIGHT), "logo-color-on-light": both(small, DARK),
  "logo-white": both(plain(LIGHT), LIGHT), "logo-black": both(plain(DARK), DARK),
  "name-white": alone(LIGHT), "name-black": alone(DARK),
  ...Object.fromEntries(Object.keys(COLORS).map((c) => [`icon-${c}`, icon(c)])),
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = fileURLToPath(new URL("../logo/", import.meta.url));
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  // The app uses the main one too. Run `npx tauri icon icon.svg` in `app` after changing it.
  writeFileSync(new URL("../../app/icon.svg", import.meta.url), icon("deep-water"));
  const browser = await launch();
  const page = await browser.newPage();
  const png = async (body, width, file) => {
    const [, , w, h] = body.match(/viewBox="([^"]+)"/)[1].split(" ").map(Number);
    const height = Math.round((width * h) / w);
    await page.setViewport({ width, height });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${width}px;height:${height}px}</style>${body}`);
    await page.screenshot({ path: out + file, omitBackground: true });
  };
  for (const [file, body] of Object.entries(files)) {
    writeFileSync(`${out}${file}.svg`, body);
    await png(body, file.startsWith("logo") || file.startsWith("name") ? 2000 : 1024, `${file}.png`);
  }
  for (const s of [32, 180]) await png(icon("deep-water"), s, `favicon-${s}.png`);
  await browser.close();
}
