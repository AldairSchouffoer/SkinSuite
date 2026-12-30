// Draws the sample wallpapers. They are original, so the pictures can be published:
// wallpapers from the Steam Workshop belong to the people who made them.
import { mkdirSync, writeFileSync } from "node:fs";
import { launch } from "./browser.mjs";

const out = new URL("./wallpapers/", import.meta.url);
mkdirSync(out, { recursive: true });

function draw(name) {
  const W = 2560, H = 1440;
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const c = canvas.getContext("2d");
  let seed = [...name].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (a, b) => a + (b - a) * rnd();
  const fade = (stops, y0 = 0, y1 = H) => {
    const g = c.createLinearGradient(0, y0, 0, y1);
    stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
    return g;
  };
  const sky = (...stops) => { c.fillStyle = fade(stops); c.fillRect(0, 0, W, H); };
  const disc = (x, y, r, fill) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  const glow = (x, y, r, rgb, a) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  };
  const stars = (n, bottom = H * 0.6) => {
    for (let i = 0; i < n; i++) disc(rnd() * W, rnd() * bottom, between(0.8, 2.6), `rgba(255,255,255,${between(0.25, 0.95)})`);
  };
  // A line of hills as a function of x. `rough` adds smaller and smaller bumps.
  const line = (y, tall, wide, rough = 4) => {
    const waves = Array.from({ length: rough }, (_, i) => [rnd() * 9, wide / 2 ** i, tall / 2.1 ** i]);
    return (x) => y + waves.reduce((sum, [shift, w, h]) => sum + Math.sin(x / w + shift) * h, 0);
  };
  // Sharp mountains from random midpoints.
  const peaks = (y, tall, jag = 0.52, n = 512) => {
    const p = new Array(n + 1).fill(0);
    p[0] = between(-0.4, 0.4); p[n] = between(-0.4, 0.4);
    for (let step = n, size = 1; step > 1; step /= 2, size *= jag)
      for (let i = step / 2; i < n; i += step) p[i] = (p[i - step / 2] + p[i + step / 2]) / 2 + between(-size, size);
    return (x) => { const at = Math.min(n - 0.001, Math.max(0, (x / W) * n)), i = Math.floor(at); return y - (p[i] + (p[i + 1] - p[i]) * (at - i)) * tall; };
  };
  const land = (f, fill, bottom = H) => {
    c.fillStyle = fill; c.beginPath(); c.moveTo(0, bottom);
    for (let x = 0; x <= W; x += 4) c.lineTo(x, f(x));
    c.lineTo(W, bottom); c.fill();
  };
  const pine = (x, y, h, fill) => {
    c.fillStyle = fill; const tiers = 7;
    c.beginPath(); c.moveTo(x, y - h);
    for (let i = 1; i <= tiers; i++) { const w = (h * 0.21 * i) / tiers, ty = y - h + (h * 0.95 * i) / tiers; c.lineTo(x + w, ty); c.lineTo(x + w * 0.52, ty - h * 0.018); }
    c.lineTo(x + h * 0.02, y - h * 0.05); c.lineTo(x + h * 0.02, y + 20); c.lineTo(x - h * 0.02, y + 20);
    for (let i = tiers; i >= 1; i--) { const w = (h * 0.21 * i) / tiers, ty = y - h + (h * 0.95 * i) / tiers; c.lineTo(x - w * 0.52, ty - h * 0.018); c.lineTo(x - w, ty); }
    c.fill();
  };
  const forest = (f, fill, gap, lo, hi) => { land(f, fill); for (let x = -40; x < W + 40; x += gap * between(0.5, 1.5)) { const h = between(lo, hi); pine(x, f(x) + h * 0.09, h, fill); }; };
  const cloud = (x, y, s, fill) => {
    c.fillStyle = fill; c.beginPath();
    for (const [dx, dy, r] of [[-150, 0, 50], [-80, -34, 74], [20, -58, 96], [112, -22, 68], [172, 6, 44]]) { c.moveTo(x + dx * s + r * s, y + dy * s); c.arc(x + dx * s, y + dy * s, r * s, 0, 7); }
    // One path, so see-through clouds have no overlaps.
    c.rect(x - 160 * s, y - 10 * s, 340 * s, 60 * s); c.fill();
  };

  const art = {
    dusk() {
      sky("#27346b", "#6f4a92", "#c9628f", "#f99a72", "#ffd08c", "#ffd08c");
      stars(170, H * 0.38);
      glow(1560, 800, 760, "255,214,150", 0.75); disc(1560, 800, 118, "#fff0c9");
      land(peaks(800, 230, 0.5), "#c06a93"); land(peaks(850, 150, 0.5), "#8d4f8c"); land(peaks(890, 80, 0.5), "#5b3a75");
      c.fillStyle = fade(["#e78a80", "#a45588", "#45346f", "#262450"], 905, H); c.fillRect(0, 905, W, H);
      for (let i = 0; i < 210; i++) { const y = 912 + rnd() ** 1.4 * 420, w = between(20, 130); c.fillStyle = `rgba(255,226,170,${between(0.15, 0.7)})`; c.fillRect(1560 + between(-1, 1) * (70 + (y - 905) * 0.7) - w / 2, y, w, 3.5); }
      const bank = (x) => 1400 - 130 * Math.exp(-(((x - 2400) / 420) ** 2)) - 150 * Math.exp(-(((x - 60) / 380) ** 2));
      land(bank, "#191a3d");
      for (const [a, b, n] of [[-20, 560, 17], [1980, 2590, 19]]) for (let i = 0; i < n; i++) { const x = between(a, b); pine(x, bank(x) + 20, between(170, 400), "#191a3d"); }
    },
    whale() {
      sky("#7fe3e0", "#2fb0c8", "#16789f", "#0d4a7c", "#0b2f5d");
      for (let i = 0; i < 9; i++) { const x = between(0, W), w = between(60, 220); c.fillStyle = "rgba(255,255,255,.075)"; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + w, 0); c.lineTo(x + w - 500, H); c.lineTo(x - w - 700, H); c.fill(); }
      c.save(); c.translate(1220, 690); c.scale(1.45, 1.45);
      c.fillStyle = "#123f74"; c.beginPath(); c.moveTo(-430, 40); c.bezierCurveTo(-420, -110, -200, -175, 20, -140); c.bezierCurveTo(200, -112, 300, -60, 405, -88); c.bezierCurveTo(395, -150, 420, -190, 470, -205); c.bezierCurveTo(480, -165, 500, -145, 575, -140); c.bezierCurveTo(540, -85, 480, -65, 440, -55); c.bezierCurveTo(320, 60, 130, 130, -90, 135); c.bezierCurveTo(-290, 138, -420, 110, -430, 40); c.fill();
      c.fillStyle = "#b9e4ea"; c.beginPath(); c.moveTo(-430, 44); c.bezierCurveTo(-300, 78, -120, 70, 40, 62); c.bezierCurveTo(30, 105, -40, 132, -110, 134); c.bezierCurveTo(-290, 138, -418, 108, -430, 44); c.fill();
      c.strokeStyle = "#7fb9cd"; c.lineWidth = 4; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(-400 + i * 18, 72 + i * 15); c.quadraticCurveTo(-220, 98 + i * 11, -20 - i * 20, 82 + i * 13); c.stroke(); }
      c.fillStyle = "#0c2f5b"; c.beginPath(); c.moveTo(-90, 80); c.bezierCurveTo(-20, 70, 40, 90, 60, 80); c.bezierCurveTo(70, 160, 90, 210, 130, 260); c.bezierCurveTo(30, 230, -60, 170, -90, 80); c.fill();
      disc(-315, 8, 10, "#081f3f"); disc(-318, 4, 3, "#fff"); c.restore();
      for (let i = 0; i < 70; i++) { c.strokeStyle = `rgba(255,255,255,${between(0.2, 0.65)})`; c.lineWidth = 2.5; c.beginPath(); c.arc(rnd() * W, rnd() * H * 0.95, between(4, 15), 0, 7); c.stroke(); }
      const bed = line(1360, 22, 330); 
      for (let i = 0; i < 95; i++) { const x = rnd() * W, h = between(80, 290), s = between(-50, 50); c.strokeStyle = ["#ff9a5c", "#f0607c", "#12578c", "#12578c", "#0f4a7b"][Math.floor(rnd() * 5)]; c.lineWidth = between(12, 30); c.lineCap = "round"; c.beginPath(); c.moveTo(x, bed(x) + 30); c.bezierCurveTo(x + s, bed(x) - h * 0.35, x - s, bed(x) - h * 0.6, x + s * 0.7, bed(x) - h); c.stroke(); }
      land(bed, "#0a2850");
    },
    pines() {
      sky("#cfe5e0", "#dbe9dc", "#efeedd", "#efeedd"); disc(1830, 400, 130, "#fffae6"); glow(1830, 400, 620, "255,250,228", 0.6);
      [["#b4d2c8", 720, 34, 70, 130], ["#8ab7ab", 850, 40, 100, 200], ["#558f86", 990, 52, 150, 290], ["#2a625d", 1150, 74, 220, 400], ["#12302f", 1370, 105, 330, 580]].forEach(([fill, y, gap, lo, hi]) => { forest(line(y, 46, 520), fill, gap, lo, hi); });
    },
    desert() {
      sky("#f6b184", "#fbcf9c", "#fde5bd", "#fde5bd"); disc(760, 600, 230, "#f4673c");
      const dune = (y, a, b, tall, s, light, dark) => { const f = (x) => y - Math.sin(x / s + a) * tall - Math.sin(x / (s * 0.45) + b) * tall * 0.25; land(f, fade([light, dark], y - tall, y + 520)); return f; };
      dune(840, 1, 2, 70, 420, "#f3a463", "#e07a45"); const f = dune(960, 3.4, 1, 95, 520, "#e8814b", "#c9532f");
      for (let i = 0; i < 5; i++) { const x = 1660 + i * 92, y = f(x) - 26; c.fillStyle = "#5c1f22"; c.save(); c.translate(x, y); c.scale(1.15, 1.15); c.beginPath(); c.ellipse(0, -8, 24, 10, 0, 0, 7); c.ellipse(-3, -18, 11, 11, 0, 0, 7); c.fill(); for (const lx of [-18, -11, 11, 18]) c.fillRect(lx, -6, 4, 36); c.lineWidth = 6; c.strokeStyle = "#5c1f22"; c.beginPath(); c.moveTo(20, -8); c.quadraticCurveTo(36, -4, 37, -28); c.stroke(); c.fillRect(33, -34, 15, 8); c.restore(); }
      dune(1130, 0.4, 2.4, 120, 610, "#cf5a34", "#9c3028"); dune(1330, 2.2, 0.3, 110, 700, "#9d3129", "#5f1b25");
    },
    planet() {
      sky("#150d33", "#2c1452", "#55206b", "#7b2c70"); stars(420, H); glow(1500, 620, 1100, "240,90,140", 0.28);
      const ring = (front) => { c.save(); c.translate(1480, 640); c.rotate(-0.3); c.beginPath(); c.rect(-1200, front ? 0 : -600, 2400, 600); c.clip(); [[760, 34, "#ffd9a8"], [690, 16, "#f0a58f"], [840, 12, "#d886a4"]].forEach(([r, w, col]) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.ellipse(0, 0, r, r * 0.2, 0, 0, 7); c.stroke(); }); c.restore(); };
      ring(false); c.save(); c.beginPath(); c.arc(1480, 640, 430, 0, 7); c.clip(); c.translate(1480, 640); c.rotate(-0.3);
      ["#ffb27a", "#ff8f78", "#f86f7c", "#e85684", "#cf4a88", "#a93d86", "#7d3180"].forEach((col, i) => { c.fillStyle = col; c.fillRect(-600, -440 + i * 128, 1200, 140); });
      c.fillStyle = "rgba(255,255,255,.1)"; for (let i = 0; i < 9; i++) c.fillRect(between(-500, 100), between(-400, 400), between(200, 700), between(8, 22));
      c.rotate(0.3); disc(330, 260, 560, "rgba(0,0,0,0)"); const g = c.createRadialGradient(-170, -190, 200, -60, -60, 620); g.addColorStop(0, "rgba(20,8,45,0)"); g.addColorStop(1, "rgba(20,8,45,.85)"); c.fillStyle = g; c.fillRect(-600, -600, 1200, 1200); c.restore(); ring(true);
      disc(520, 420, 56, "#d9a3c6"); disc(540, 410, 56, "#2a1450");
      land(peaks(1240, 130, 0.55), "#2b1149"); land(peaks(1350, 90, 0.55), "#170a2e");
    },
    rain() {
      sky("#0b2136", "#10395a", "#1b6478", "#2b8a8c"); glow(1300, 1150, 1200, "90,210,200", 0.25);
      [["#1a5a70", 640, 120, 0.06], ["#12405a", 800, 150, 0.2], ["#0a2239", 990, 190, 0.42]].forEach(([fill, top, w, lit]) => { for (let x = -20; x < W;) { const bw = between(w * 0.7, w * 1.5), y = top + between(-190, 150); c.fillStyle = fill; c.fillRect(x, y, bw, H); if (rnd() < 0.35) c.fillRect(x + bw / 2 - 3, y - between(40, 110), 6, 120); for (let wy = y + 26; wy < H; wy += 38) for (let wx = x + 16; wx < x + bw - 24; wx += 30) if (rnd() < lit) { c.fillStyle = ["#ffd27a", "#ffb45e", "#ff8d6b", "#fff0c4"][Math.floor(rnd() * 4)]; c.fillRect(wx, wy, 13, 19); } x += bw + between(2, 14); } });
      c.lineWidth = 2; for (let i = 0; i < 620; i++) { const x = rnd() * W * 1.1, y = rnd() * H, l = between(24, 74); c.strokeStyle = `rgba(200,240,250,${between(0.08, 0.34)})`; c.beginPath(); c.moveTo(x, y); c.lineTo(x - l * 0.22, y + l); c.stroke(); }
    },
    aurora() {
      sky("#07142e", "#0c2a4a", "#14506a", "#2b7f86"); stars(420, H * 0.7); c.globalCompositeOperation = "screen";
      [["70,255,190", 520, 380], ["60,200,255", 640, 330], ["170,110,255", 380, 300]].forEach(([rgb, y, tall]) => { const f = line(y, 130, 430, 3), g = line(0, 60, 60, 3); for (let x = 0; x < W; x += 3) { const top = f(x) - tall + g(x), end = f(x) + 60, k = c.createLinearGradient(0, top, 0, end); k.addColorStop(0, `rgba(${rgb},0)`); k.addColorStop(0.8, `rgba(${rgb},.5)`); k.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = k; c.fillRect(x, top, 3, end - top); } });
      c.globalCompositeOperation = "source-over";
      land(peaks(1010, 260, 0.55), "#123a55"); land(peaks(1140, 170, 0.55), "#0b2640"); forest(line(1340, 26, 400), "#061426", 58, 120, 270);
    },
    fuji() {
      sky("#2f6f9f", "#7fb8cf", "#f2dcc4", "#f7c9ae"); disc(1960, 420, 120, "#f2553d");
      const f = (x) => 390 + Math.max(0, Math.abs(x - 1180) - 95) ** 0.86 * 2.05; 
      land(f, fade(["#3d5b86", "#5a7ba0", "#8fa9bd"], 390, 1150));
      c.save(); c.beginPath(); c.moveTo(1180 - 340, f(840)); for (let x = 840; x <= 1520; x += 4) c.lineTo(x, f(x)); for (let i = 0; i <= 12; i++) c.lineTo(1520 - i * 56.6, i % 2 ? 800 - Math.abs(i - 6) * 10 : 640 + Math.abs(i - 6) * 12); c.fillStyle = "#fbf6ee"; c.fill(); c.restore();
      for (const [x, y, s, a] of [[420, 900, 1.8, 0.9], [2080, 860, 2, 0.9], [1330, 990, 1.6, 0.85], [820, 1010, 1.3, 0.85]]) cloud(x, y, s, `rgba(255,246,236,${a})`);
      c.fillStyle = "#fff6ec"; c.fillRect(0, 1020, W, 80);
      forest(line(1180, 24, 500), "#3a6b6a", 46, 70, 140); land(line(1300, 20, 420), "#1f4a50");
      for (let i = 0; i < 70; i++) { const x = rnd() * 760 - 60, y = 60 + rnd() * 250 - x * 0.12; disc(x, y, between(16, 40), ["#f7b8c4", "#f39cb0", "#fbd2d8"][i % 3]); }
    },
    waves() {
      sky("#fbe9cf", "#f9d8b4", "#f4c39c", "#f4c39c"); disc(1880, 430, 170, "#ee6f4f");
      ["#8fc6bf", "#5da9ad", "#388a99", "#226a83", "#174d6b", "#0f3450"].forEach((fill, i) => { const y = 680 + i * 140, p = 560 - i * 20, s = rnd() * p; c.fillStyle = fill; c.beginPath(); c.moveTo(-50, H); c.lineTo(-50, y); for (let x = -p + s - 50; x < W + p; x += p) c.bezierCurveTo(x + p * 0.35, y + 110, x + p * 0.62, y - 190, x + p, y); c.lineTo(W + p, H); c.fill(); c.strokeStyle = "rgba(255,248,235,.75)"; c.lineWidth = 9; c.beginPath(); for (let x = -p + s - 50, first = true; x < W + p; x += p, first = false) { if (first) c.moveTo(x, y); c.bezierCurveTo(x + p * 0.35, y + 110, x + p * 0.62, y - 190, x + p, y); } c.stroke(); });
    },
    lighthouse() {
      sky("#131b3f", "#263a6d", "#5a6ca0", "#e09a86"); stars(260, H * 0.5);
      const beam = (a, b) => { const g = c.createLinearGradient(1800, 0, a > 1800 ? W : 0, 0); g.addColorStop(0, "rgba(255,236,170,.75)"); g.addColorStop(1, "rgba(255,236,170,0)"); c.fillStyle = g; c.beginPath(); c.moveTo(1800, 460); c.lineTo(a, b); c.lineTo(a, b + 330); c.fill(); }; beam(0, 180); beam(W, 340);
      c.fillStyle = fade(["#2d4478", "#16224a"], 1010, H); c.fillRect(0, 1010, W, H); for (let i = 0; i < 160; i++) { c.fillStyle = `rgba(255,205,170,${between(0.06, 0.3)})`; c.fillRect(rnd() * W, 1016 + rnd() * 420, between(30, 160), 3); }
      const rock = (x) => 1090 + ((x - 1880) / 520) ** 2 * 330 + Math.sin(x / 37) * 12 + Math.sin(x / 13) * 5; land(rock, "#0d1430");
      c.save(); c.beginPath(); c.moveTo(1712, 1130); c.lineTo(1745, 510); c.lineTo(1855, 510); c.lineTo(1888, 1130); c.clip(); for (let i = 0; i < 7; i++) { c.fillStyle = i % 2 ? "#d8483f" : "#f6ede2"; c.fillRect(1690, 500 + i * 94, 220, 95); } c.fillStyle = "rgba(15,18,50,.33)"; c.fillRect(1815, 500, 90, 700); c.restore();
      c.fillStyle = "#0d1430"; c.fillRect(1728, 496, 144, 18); c.fillRect(1752, 412, 96, 10); c.fillStyle = "#ffe9a6"; c.fillRect(1760, 420, 80, 78); c.fillStyle = "#c23c38"; c.beginPath(); c.moveTo(1744, 414); c.lineTo(1800, 350); c.lineTo(1856, 414); c.fill(); glow(1800, 460, 260, "255,236,170", 0.6);
    },
    koi() {
      sky("#1d5a5c", "#154a50", "#0f3a42"); 
      for (let i = 0; i < 26; i++) { c.strokeStyle = `rgba(190,240,225,${between(0.05, 0.16)})`; c.lineWidth = 4; const x = rnd() * W, y = rnd() * H, r = between(60, 330); for (let k = 1; k < 4; k++) { c.beginPath(); c.arc(x, y, (r * k) / 3, 0, 7); c.stroke(); } }
      const fish = (x, y, a, s, body, spots) => { c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s); c.fillStyle = "rgba(0,20,25,.28)"; c.beginPath(); c.ellipse(24, 46, 190, 52, 0, 0, 7); c.fill(); const fin = "rgba(255,240,228,.75)"; c.fillStyle = fin; for (const m of [1, -1]) { c.beginPath(); c.moveTo(70, m * 40); c.quadraticCurveTo(50, m * 130, -20, m * 120); c.quadraticCurveTo(0, m * 70, 20, m * 40); c.fill(); } c.beginPath(); c.moveTo(-160, 0); c.bezierCurveTo(-230, -30, -270, -90, -340, -80); c.quadraticCurveTo(-290, -10, -335, 62); c.bezierCurveTo(-270, 70, -220, 30, -160, 0); c.fill(); c.beginPath(); c.moveTo(210, 0); c.bezierCurveTo(190, -70, 40, -78, -190, -8); c.lineTo(-190, 8); c.bezierCurveTo(40, 78, 190, 70, 210, 0); c.fillStyle = body; c.fill(); c.clip(); spots.forEach(([sx, sy, r, col]) => { c.fillStyle = col; c.beginPath(); c.ellipse(sx, sy, r * 1.3, r, 0.3, 0, 7); c.fill(); }); c.restore(); for (const m of [1, -1]) { const ex = x + (Math.cos(a) * 172 - Math.sin(a) * 27 * m) * s, ey = y + (Math.sin(a) * 172 + Math.cos(a) * 27 * m) * s; disc(ex, ey, 6 * s, "#1b1b22"); } };
      fish(1000, 640, -0.5, 1.5, "#fff3e6", [[110, -20, 50, "#f0532d"], [-30, 25, 48, "#f0532d"], [-120, 0, 22, "#f0532d"]]); fish(1660, 900, 2.5, 1.35, "#f47b34", [[60, 20, 36, "#ffb25e"], [-60, -10, 30, "#ffb25e"]]); fish(600, 1130, 0.3, 1.05, "#fdf3ea", [[120, 0, 36, "#22252e"], [-20, -20, 34, "#f0532d"]]);
      const pad = (x, y, r, col, a) => { disc(x + 14, y + 20, r, "rgba(0,20,25,.25)"); c.fillStyle = col; c.beginPath(); c.moveTo(x, y); c.arc(x, y, r, a, a + 5.8); c.fill(); c.strokeStyle = "rgba(255,255,255,.14)"; c.lineWidth = 4; for (let k = 0; k < 9; k++) { const t = a + 0.3 + k * 0.65; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(t) * r * 0.85, y + Math.sin(t) * r * 0.85); c.stroke(); } };
      [[2230, 300, 210, "#5fa46a", 1], [2430, 620, 150, "#7dbb74", 4], [1950, 170, 120, "#478d61", 2], [200, 300, 170, "#5fa46a", 5], [90, 560, 110, "#7dbb74", 0], [2300, 1240, 190, "#478d61", 3], [1240, 1360, 130, "#5fa46a", 1.6]].forEach((p) => pad(...p));
      for (const [x, y, s] of [[2200, 290, 1], [190, 300, 0.75]]) for (let k = 0; k < 14; k++) { c.save(); c.translate(x, y); c.rotate(k * 0.9); c.scale(s, s); c.fillStyle = k < 8 ? "#f6b3c4" : "#fde3e7"; c.beginPath(); c.ellipse(k < 8 ? 56 : 30, 0, k < 8 ? 50 : 32, 20, 0, 0, 7); c.fill(); c.restore(); if (k === 13) disc(x, y, 16 * s, "#ffd166"); }
    },
    paper() {
      sky("#f3c9d3", "#f3c9d3"); const tones = ["#efaebf", "#e58aa6", "#c9688f", "#9c4a80", "#6b356d", "#402455"];
      disc(1330, 520, 210, "#fff2d8");
      tones.forEach((fill, i) => { const f = line(640 + i * 150, 70, 330 + i * 40, 3); c.save(); c.shadowColor = "rgba(50,15,60,.45)"; c.shadowBlur = 46; c.shadowOffsetY = -12; land(f, fill, H + 80); c.restore(); });
    },
    autumn() {
      sky("#f7dfb0", "#f3c083", "#e99b63", "#e99b63"); glow(1280, 520, 1100, "255,246,214", 0.8);
      [["#eab98a", 40, 22], ["#cf8a5d", 26, 40], ["#8c4a3a", 15, 66], ["#3f2029", 8, 118]].forEach(([fill, n, w], layer) => { for (let i = 0; i < n; i++) { const x = ((i + between(0.1, 0.9)) / n) * W; if (layer === 3 && Math.abs(x - 1280) < 430) continue; c.fillStyle = fill; c.beginPath(); c.moveTo(x - w * 0.35, 0); c.lineTo(x + w * 0.35, 0); c.lineTo(x + w * 0.62, H); c.lineTo(x - w * 0.62, H); c.fill(); }
        const cols = [["#f6cf8d", "#f2b774"], ["#ef9f4d", "#e98438"], ["#d9622b", "#c94b28"], ["#8f2a26", "#a8362a"]][layer]; for (let i = 0; i < 420; i++) { const x = rnd() * W, edge = Math.abs(x - 1280) / 1280, y = rnd() * (120 + layer * 40 + edge * 430); c.globalAlpha = 0.85; disc(x, y, between(14, 46), cols[i % 2]); } c.globalAlpha = 1; });
      land((x) => 1290 + Math.abs(x - 1280) * -0.05 + Math.sin(x / 90) * 8, "#5a2a2a"); for (let i = 0; i < 520; i++) { c.save(); c.translate(rnd() * W, 1270 + rnd() * 170); c.rotate(rnd() * 6); c.fillStyle = ["#e98438", "#c94b28", "#f2b774", "#8f2a26"][i % 4]; c.beginPath(); c.ellipse(0, 0, 17, 8, 0, 0, 7); c.fill(); c.restore(); }
    },
    balloons() {
      sky("#5aa7d6", "#9dd0e6", "#fbe6cd", "#fbd1a6"); for (const [x, y, s] of [[500, 420, 1.5], [2050, 300, 1.8], [1350, 820, 1.4], [200, 900, 1.2]]) cloud(x, y, s, "rgba(255,255,255,.75)");
      land(peaks(1080, 200, 0.5), "#c99a9c"); land(peaks(1190, 130, 0.52), "#a06a78"); land(line(1330, 34, 330), "#5e3d58");
      const balloon = (x, y, r, cols) => { const n = 7; for (let i = 0; i < n; i++) { const a = -1 + (2 * i) / n, b = -1 + (2 * (i + 1)) / n; c.fillStyle = cols[i % cols.length]; c.beginPath(); c.moveTo(x, y - r); c.bezierCurveTo(x + a * r * 1.4, y - r, x + a * r * 1.3, y + r * 0.45, x + a * r * 0.24, y + r * 1.3); c.lineTo(x + b * r * 0.24, y + r * 1.3); c.bezierCurveTo(x + b * r * 1.3, y + r * 0.45, x + b * r * 1.4, y - r, x, y - r); c.fill(); } c.strokeStyle = "#4a2f3b"; c.lineWidth = Math.max(2, r * 0.02); c.beginPath(); c.moveTo(x - r * 0.22, y + r * 1.3); c.lineTo(x - r * 0.15, y + r * 1.62); c.moveTo(x + r * 0.22, y + r * 1.3); c.lineTo(x + r * 0.15, y + r * 1.62); c.stroke(); c.fillStyle = "#6b4030"; c.fillRect(x - r * 0.17, y + r * 1.6, r * 0.34, r * 0.24); };
      balloon(1240, 470, 215, ["#e8503f", "#fbe9d0", "#f29b38"]); balloon(1830, 690, 125, ["#2f6f9f", "#fbe9d0"]); balloon(760, 700, 100, ["#f2b63c", "#e8503f"]); balloon(2240, 610, 62, ["#7a4a8c", "#f6b3c4"]); balloon(420, 640, 50, ["#3c8d7c", "#fbe9d0"]);
    },
  };
  art[name]();
  return canvas.toDataURL("image/jpeg", 0.93);
}

const names = ["dusk", "whale", "pines", "desert", "planet", "rain", "aurora", "fuji", "waves", "lighthouse", "koi", "paper", "autumn", "balloons"];
const browser = await launch();
const page = await browser.newPage();
for (const name of names) {
  const url = await page.evaluate(`(${draw})(${JSON.stringify(name)})`);
  writeFileSync(new URL(`${name}.jpg`, out), Buffer.from(url.split(",")[1], "base64"));
}
await page.setViewport({ width: 1600, height: 1130 });
await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(4,1fr);gap:6px">${names.map((n) => `<img style="width:100%">`).join("")}`);
if (process.argv[2]) {
  // A sheet with all of them, to check how they look.
  const { readFileSync } = await import("node:fs");
  for (const [i, n] of names.entries()) await page.evaluate((i, d) => { document.images[i].src = d; return document.images[i].decode(); }, i, "data:image/jpeg;base64," + readFileSync(new URL(`${n}.jpg`, out)).toString("base64"));
  await page.screenshot({ path: process.argv[2] });
}
await browser.close();
