// Takes the screenshots of the app and of whole desktops.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { desktop, open, placeWidgets, serve, settle } from "./app.mjs";
import { launch } from "./browser.mjs";
import { DESKTOPS, widget } from "./sample.mjs";

const out = fileURLToPath(new URL("../screens/", import.meta.url));
const work = fileURLToPath(new URL("./.work/", import.meta.url));
for (const dir of [out, work]) mkdirSync(dir, { recursive: true });

const server = await serve();
const WINDOW = { width: 1440, height: 900 };
const press = async (page, text) => {
  await page.evaluate((text) => {
    const node = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === text);
    if (!node) throw new Error(`No button "${text}"`);
    node.click();
  }, text);
  await settle(page);
};
const save = async (page, path) => { await page.screenshot({ path }); await page.close(); console.log(path.split(/[\\/]/).pop()); };
const app = (steps, name, on) => [name, async (browser) => {
  const page = await open(browser, "/", { ...WINDOW, on });
  await steps(page);
  await save(page, `${out}${name}.png`);
}];
const pick = async (page, type) => {
  const box = await (await page.$(`#fit .t-${type}`)).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + 8);
  await settle(page);
};

const jobs = [
  app(async () => {}, "1-home"),
  app(async (p) => { await press(p, "Edit"); await pick(p, "todo"); }, "2-editor-widget-style"),
  app(async (p) => { await press(p, "Edit"); }, "3-editor-add-widgets", "pines"),
  app(async (p) => { await press(p, "Edit"); await press(p, "Wallpaper"); }, "4-editor-wallpaper", "aurora"),
  app(async (p) => { await press(p, "Discover"); await p.evaluate(() => document.activeElement.blur()); }, "5-discover"),
  app(async (p) => { await press(p, "Library"); await p.evaluate(() => document.activeElement.blur()); }, "6-library"),
  ["7-arrange-on-desktop", async (browser) => {
    const page = await desktop(browser, "dusk", { width: 1920, height: 1080, sharp: 1.5 });
    await page.evaluate(() => sendEvent("mode", "arrange"));
    const box = await (await page.$(".t-weather")).boundingBox();
    await page.mouse.click(box.x + 20, box.y + 10);
    await settle(page);
    await save(page, `${out}7-arrange-on-desktop.png`);
  }],
  ...Object.keys(DESKTOPS).map((on) => [`desktop-${on}`, async (browser) =>
    save(await desktop(browser, on, { width: 1920, height: 1080, sharp: 4 / 3 }), `${out}desktop-${on}.png`)]),
  // One small desktop for each widget style.
  ...[
    ["plain", "clock", "dusk"], ["dark", "weather", "whale"], ["light", "calendar", "balloons"], ["tint", "countdown", "autumn"],
    ["glass", "sun", "desert"], ["hairline", "system", "lighthouse"], ["magazine", "clock", "paper"], ["poster", "date", "waves"],
    ["flip", "clock", "planet"], ["terminal", "system", "aurora"], ["lcd", "clock", "koi"], ["notebook", "todo", "rain"],
  ].map(([look, type, on]) => [`style-${look}`, async (browser) => {
    const big = { clock: 215, date: 250, countdown: 250, weather: 180, system: 190, calendar: 165, sun: 210, todo: 180 }[type];
    const page = await desktop(browser, on, { width: 640, height: 480, sharp: 2 }, { [on]: [widget(type, look, 0, 0, big)] });
    await page.addStyleTag({ content: ".widget { left: 50% !important; top: 50% !important; translate: -50% -50%; }" });
    await save(page, `${work}style-${look}.png`);
  }]),
];
// `node screens.mjs editor desktop` takes only the ones with those words in the name.
const words = process.argv.slice(2);
const todo = jobs.filter(([name]) => !words.length || words.some((w) => name.includes(w)));
const failed = [];
const first = await launch();
await placeWidgets(first, DESKTOPS);
await first.close();
// A tab has to be in front for a picture, so each lane has its own browser.
await Promise.all([1, 2, 3].map(async () => {
  const browser = await launch();
  for (let job; (job = todo.shift()); ) await job[1](browser).catch((e) => failed.push([job[0], e]));
  await browser.close();
}));
await server.close();
failed.forEach(([name, e]) => console.error(name, e));
process.exit(failed.length ? 1 : 0);
