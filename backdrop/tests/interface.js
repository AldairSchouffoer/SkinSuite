const { _electron } = require('playwright-core');
const fs = require('fs'), assert = require('assert');
const F = '/tmp/fx', UD = F + '/ud';
fs.rmSync(UD, { recursive: true, force: true }); fs.mkdirSync(UD, { recursive: true }); fs.rmSync(F+'/calls.log',{force:true});
fs.writeFileSync(UD + '/state.json', JSON.stringify({ settings: { steamPath: F } }));
const launch = () => _electron.launch({ executablePath: __dirname + '/../node_modules/electron/dist/electron', args: ['--no-sandbox', '--user-data-dir=' + UD, __dirname + '/../app'], env: { ...process.env, PATH: F + '/bin:' + process.env.PATH } });
const mock = ({ net }) => {
  const day = (i) => new Date(Date.now() + i * 864e5).toISOString().slice(0, 10);
  const real = net.fetch.bind(net);
  net.fetch = async (u, o) => {
    const j = (x) => new Response(JSON.stringify(x));
    if (String(u).includes('geocoding')) return j({ results: [{ name: 'Porto', admin1: 'Porto', country: 'Portugal', latitude: 41, longitude: -8 }] });
    if (String(u).includes('forecast')) return j({ current: { temperature_2m: 14.4, apparent_temperature: 13, relative_humidity_2m: 71, weather_code: 61, wind_speed_10m: 18, is_day: 1 }, daily: { time: [0,1,2,3,4,5].map(day), weather_code: [61,3,0,71,95,45], temperature_2m_max: [15,16,17,3,12,11], temperature_2m_min: [9,8,7,-2,6,5], precipitation_probability_max: [80,1,1,1,1,1], sunrise: [0,1,2,3,4,5].map((i) => day(i) + 'T07:55'), sunset: [0,1,2,3,4,5].map((i) => day(i) + 'T17:12') } });
    return real(u, o);
  };
};
(async () => {
  let app = await launch(); await app.evaluate(mock);
  const errs = [];
  const find = async (n) => { for (let i = 0; i < 50; i++) { const w = app.windows().find((x) => x.url().includes(n)); if (w) return w; await new Promise((r) => setTimeout(r, 200)); } throw Error('no ' + n); };
  let c = await find('control'), o = await find('overlay');
  for (const w of [c, o]) { w.on('pageerror', (e) => errs.push(String(e))); w.on('console', (m) => m.type() === 'error' && errs.push(m.text())); }
  await c.waitForSelector('.wall');
  await c.waitForTimeout(1200); await c.screenshot({ path: F + '/1-empty.png' });
  assert.equal(await c.locator('.wall').count(), 8);
  await c.fill('#search', 'rain'); const n = await c.locator('.wall').count(); console.log('search rain', n); await c.fill('#search', '');
  await c.locator('.wall', { hasText: 'Cyberpunk City' }).click(); await c.waitForTimeout(700);
  console.log(fs.readFileSync(F + '/calls.log', 'utf8').split('\n').filter((l) => l.includes('open')));
  await c.click('[aria-label="Add Weather"]'); await c.waitForSelector('dialog[open]');
  await c.fill('#place', 'porto'); await c.click('#place-form button'); await c.click('#places button'); await c.waitForTimeout(500);
  await c.screenshot({ path: F + '/2-settings.png' }); await c.click('#settings-close');
  for (const w of ['Clock', '5-day forecast', 'To-do list', 'PC status', 'Month', 'Sunrise and sunset', 'Note']) {
    if (await c.getByText('All widgets', { exact: true }).count()) await c.getByText('All widgets', { exact: true }).click();
    await c.click(`[aria-label="Add ${w}"]`);
  }
  await c.waitForTimeout(400); await c.screenshot({ path: F + '/3-full.png' });
  // no overlaps after auto placement
  const boxes = await c.$$eval('#stage .widget', (a) => a.map((n) => [n.offsetLeft, n.offsetTop, n.offsetWidth, n.offsetHeight, n.className]));
  for (let i = 0; i < boxes.length; i++) for (let k = i + 1; k < boxes.length; k++) { const [a, b] = [boxes[i], boxes[k]]; if (a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]) console.log('OVERLAP', a, b); }
  assert.equal(await o.locator('.widget').count(), 8);
  // drag + key + resize sync to the desktop
  const clock = c.locator('#stage .t-clock'); const b = await clock.boundingBox();
  await c.mouse.move(b.x + 20, b.y + 10); await c.mouse.down(); await c.mouse.move(b.x - 60, b.y + 130, { steps: 8 }); await c.mouse.up(); await c.waitForTimeout(200);
  const g = await c.locator('.selected .grip').boundingBox();
  await c.mouse.move(g.x + 5, g.y + 5); await c.mouse.down(); await c.mouse.move(g.x + 45, g.y + 25, { steps: 5 }); await c.mouse.up(); await c.waitForTimeout(200);
  const pos = (p) => p.$eval('.t-clock', (n) => [n.style.left, n.style.top, n.style.fontSize].join());
  assert.equal(await pos(c), await pos(o)); console.log('synced', await pos(o));
  await c.screenshot({ path: F + '/4-inspector.png' });
  // tick a task on the desktop
  await o.click('[data-tick]'); await c.waitForTimeout(200); assert.equal(await c.locator('#stage .done').count(), 1);
  // remove + undo
  await c.keyboard.press('Delete'); assert.equal(await c.locator('#stage .t-clock').count(), 0);
  await c.click('#toast button'); assert.equal(await c.locator('#stage .t-clock').count(), 1);
  // own layout per wallpaper
  await c.click('footer .switch'); await c.waitForTimeout(200);
  await c.locator('#stage .t-note').click(); await c.keyboard.press('Delete'); await c.waitForTimeout(200);
  await c.locator('.wall', { hasText: 'Dune' }).click(); await c.waitForTimeout(700); assert.equal(await o.locator('.widget').count(), 8);
  await c.locator('.wall', { hasText: 'Cyberpunk City' }).click(); await c.waitForTimeout(700); assert.equal(await o.locator('.widget').count(), 7);
  // arrange on desktop
  await c.click('#arrange'); await o.waitForSelector('#done:visible'); await o.waitForTimeout(400); await o.screenshot({ path: F + '/5-arrange.png' });
  await o.click('#done'); await o.waitForTimeout(300); assert(!(await o.isVisible('#done')));
  // restart keeps everything
  await app.evaluate(({ app }) => app.quit()).catch(() => {}); await new Promise((r) => setTimeout(r, 1500));
  app = await launch(); o = await find('overlay'); await o.waitForSelector('.widget'); assert.equal(await o.locator('.widget').count(), 7);
  await app.evaluate(({ app }) => app.quit()).catch(() => {});
  console.log('errors', errs); console.log('ALL OK'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
