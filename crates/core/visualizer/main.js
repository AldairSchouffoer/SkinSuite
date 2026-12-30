// The settings, the song that plays, the colors, and when to draw.
const scene = document.body.dataset.scene;
/** Where the words hang, from the top of the screen down: where a scene is quiet. */
const WORDS_AT = { silk: 46, liquid: 10, waves: 12.5, stardust: 46 };
/** Seconds it takes to go dark, and to light up. */
const DARKEN = 0.35, LIGHT_UP = 1.1;
/** Going on without end loses the fine steps, so a scene starts over at the first song after this. */
const FAR = 1500;
/** Seconds without music before the scene comes to a stop, and how long that takes. */
const RESTS_AFTER = 12, STOPS_IN = 5;
const SILVER = [[180, 192, 210], [116, 128, 156], [230, 223, 214]];

const settings = {
  movement: 100, speed: 100, colors: "cover", color1: SILVER[0], color2: SILVER[1], color3: SILVER[2],
  lyrics: true, lyricsize: 100, lyricplace: WORDS_AT[scene], lyriclight: 59, lyricshift: 0,
  songname: false, idle: false, detail: 100,
};
const song = { title: "", artist: "", album: "", state: 0, duration: 0, at: 0, asOf: 0, cover: [], lines: [] };
const canvas = document.querySelector("canvas");
const sound = new Sound();
let stage = null, stageFailed = false;
let shown = 0, startOver = false, colors = null;
let fps = 60, detail = 1;
let heardAt = -1e9, listenedAt = 0, quietSince = 0;
let drawnAt = 0, slow = 0, going = 0, lyricsOf = "";

const seconds = () => performance.now() / 1000;
const smooth = (v) => v * v * (3 - 2 * v);

// ---- colors

const linear = ([r, g, b]) => [r, g, b].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
function toHsv([r, g, b]) {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, max ? d / max : 0, max / 255];
}
const toRgb = ([h, s, v]) => [5, 3, 1].map((n) => {
  const k = (n + h * 6) % 6;
  return 255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)));
});
/** Three colors from those of the cover, bright enough for the dark. One color gets its neighbours, none gives silver. */
function sceneColors(cover) {
  const hues = cover
    .filter((c) => Math.max(...c) >= 48 && (Math.max(...c) - Math.min(...c)) / Math.max(...c) >= 0.2)
    .map(toHsv)
    .map(([h, s, v]) => [h, clamp(s, 0.5, 0.9), Math.max(v, 0.9)]);
  if (!hues.length) return SILVER;
  const [h, s, v] = hues[0];
  for (const turned of [0.085, -0.075]) if (hues.length < 3) hues.push([(h + turned + 1) % 1, s, v * 0.92]);
  return hues.slice(0, 3).map(toRgb);
}
const wanted = () =>
  (settings.colors === "own" ? [settings.color1, settings.color2, settings.color3] : sceneColors(song.cover)).map(linear);

// ---- words

const [first, second] = document.querySelectorAll(".line");
/** The line being sung, and the one before it on its way out. */
const words = { index: -1, now: { el: first, there: 0 }, before: { el: second, there: 0 } };
function stepWords(dt) {
  const at = song.at + (song.state === 1 ? seconds() - song.asOf : 0) + settings.lyricshift;
  const index = settings.lyrics && song.state ? sungLine(song.lines, at) : -1;
  const text = index < 0 ? "" : song.lines[index][2];
  if (index !== words.index || text !== (words.now.text ?? "")) {
    [words.now, words.before] = [words.before, words.now];
    Object.assign(words.now, { text, there: 0 });
    words.now.el.textContent = text;
    words.index = index;
  }
  words.before.there = Math.max(0, words.before.there - dt / 0.45);
  // The next line waits until the last one is nearly gone.
  if (words.now.text && words.before.there < 0.35) words.now.there = Math.min(1, words.now.there + dt / 0.7);
  for (const [line, rises] of [[words.now, 1], [words.before, -1]]) {
    const there = smooth(line.there);
    const looks = `${settings.lyricplace}|${settings.lyricsize}|${settings.lyriclight}|${there}|${shown}`;
    if (line.looks === looks) continue;
    line.looks = looks;
    Object.assign(line.el.style, {
      visibility: there ? "visible" : "hidden",
      top: `${settings.lyricplace}%`,
      fontSize: `${(4.2 * settings.lyricsize) / 100}vh`,
      opacity: (settings.lyriclight / 100) * there * smooth(shown),
      transform: `translateY(calc(-50% + ${rises * (1 - there) * 0.25}em))`,
    });
  }
}

async function lookUpLyrics() {
  if (!settings.lyrics || !song.title || !song.artist) return;
  const which = `${song.title}\n${song.artist}`;
  if (lyricsOf === which) return;
  // The length and the album come in after the title, and tell versions of a song apart.
  lyricsOf = which;
  await new Promise((done) => setTimeout(done, 1200));
  if (lyricsOf !== which) return;
  try {
    const lines = await findLyrics(song);
    if (lyricsOf === which) song.lines = lines;
  } catch (error) {
    console.warn("No lyrics:", error.message);
    // Asked again in a while, for the internet may be back.
    setTimeout(() => lyricsOf === which && ((lyricsOf = ""), lookUpLyrics()), 60000);
  }
}

const nameBox = document.getElementById("song");
let nameTimer = 0;
function showName() {
  clearTimeout(nameTimer);
  nameBox.querySelector("span").textContent = song.title;
  nameBox.querySelector("small").textContent = song.artist;
  nameBox.style.opacity = settings.songname && song.title && song.state === 1 ? 0.85 : 0;
}

// ---- frames

function fit() {
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(innerWidth * scale));
  canvas.height = Math.max(1, Math.round(innerHeight * scale));
  wake();
}

/** Whether anything is left to see moving. */
const resting = (now) => !settings.idle && now - quietSince > RESTS_AFTER + STOPS_IN && shown === 1 && !startOver;

function frame() {
  going = 0;
  const now = seconds();
  const real = now - drawnAt;
  // The screen may be faster than Wallpaper Engine's own limit.
  if (real < 1 / fps - 0.004) return wake();
  drawnAt = now;
  const dt = Math.min(real, 0.1);

  const source = now - heardAt < 0.6 ? "sound" : song.state === 1 ? "swell" : "rest";
  if (source !== "rest") quietSince = now;
  const stopping = settings.idle ? 1 : 1 - clamp((now - quietSince - RESTS_AFTER) / STOPS_IN, 0, 1);
  sound.step(source, settings.movement / 100, (settings.speed / 100) * smooth(stopping), dt);

  const target = wanted();
  const step = 1 - Math.exp(-dt / 0.9);
  colors = colors ? colors.map((c, i) => c.map((v, n) => v + (target[i][n] - v) * step)) : target;

  if (startOver) {
    shown = Math.max(0, shown - dt / DARKEN);
    if (!shown) {
      sound.travel = sound.roll = sound.time = 0;
      startOver = false;
    }
  } else shown = Math.min(1, shown + dt / LIGHT_UP);

  // A graphics card that can't keep up gets fewer pixels.
  slow = real > 1.4 / fps && real < 0.5 ? slow + real : Math.max(0, slow - real);
  if (slow > 1.5 && detail > 0.35) {
    detail = Math.max(0.35, detail * 0.85);
    slow = 0;
  }
  stage?.draw({ sound, colors, shown: smooth(shown), detail: detail * (settings.detail / 100) });
  stepWords(dt);
  if (!resting(now)) wake();
}
function wake() {
  going ||= requestAnimationFrame(frame);
}

function makeStage() {
  if (stageFailed) return;
  try {
    stage = new Stage(canvas, scene);
  } catch (error) {
    // The words still show, on the dark.
    stageFailed = true;
    console.error("The scene can't be drawn:", error.message);
  }
}
canvas.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  stage = null;
});
canvas.addEventListener("webglcontextrestored", () => {
  makeStage();
  wake();
});

// ---- what Wallpaper Engine tells

window.wallpaperPropertyListener = {
  applyUserProperties(properties) {
    for (const [name, { value }] of Object.entries(properties)) {
      if (!(name in settings) || value === undefined) continue;
      settings[name] = name.startsWith("color") && name !== "colors" ? String(value).split(" ").map((v) => Number(v) * 255) : typeof settings[name] === "number" ? Number(value) : typeof settings[name] === "boolean" ? value === true || value === "true" : value;
    }
    // Long enough in motion to see what changed.
    quietSince = Math.max(quietSince, seconds() - RESTS_AFTER + 3);
    lookUpLyrics();
    showName();
    wake();
  },
  applyGeneralProperties({ fps: limit }) {
    if (limit) fps = clamp(Number(limit.value ?? limit) || 60, 5, 60);
  },
};
window.wallpaperRegisterAudioListener?.((both) => {
  const now = seconds();
  const bands = Array.from({ length: BANDS }, (_, i) => Math.max(both[i], both[i + BANDS]) || 0);
  if (Math.max(...bands) > 0.0008) heardAt = now;
  if (now - heardAt < 0.6) {
    sound.listen(bands, clamp(now - listenedAt, 0.005, 0.1));
    wake();
  }
  listenedAt = now;
});
window.wallpaperRegisterMediaPropertiesListener?.(({ title, artist, albumTitle, albumArtist }) => {
  const by = artist || albumArtist || "";
  song.album = albumTitle || "";
  if (title === song.title && by === song.artist) return;
  Object.assign(song, { title, artist: by, lines: [], duration: 0, at: 0, asOf: seconds() });
  lyricsOf = "";
  sound.newSong();
  if (sound.travel > FAR) startOver = true;
  lookUpLyrics();
  showName();
  wake();
});
window.wallpaperRegisterMediaPlaybackListener?.(({ state }) => {
  const now = seconds();
  if (song.state === 1) song.at += now - song.asOf;
  Object.assign(song, { state, asOf: now });
  showName();
  wake();
});
window.wallpaperRegisterMediaTimelineListener?.(({ position, duration }) => {
  const now = seconds();
  if (duration) song.duration = duration;
  const at = song.at + (song.state === 1 ? now - song.asOf : 0);
  // Only whole seconds come in, so a clock that agrees with them is more exact.
  if (at < position - 0.2 || at > position + 1.2) Object.assign(song, { at: position ? position + 0.4 : 0, asOf: now });
  wake();
});
window.wallpaperRegisterMediaThumbnailListener?.(({ thumbnail, primaryColor, secondaryColor, tertiaryColor }) => {
  // Until the next cover is there, the last colors stay.
  if (!thumbnail || thumbnail.endsWith(",")) return;
  song.cover = [primaryColor, secondaryColor, tertiaryColor].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  quietSince = Math.max(quietSince, seconds() - RESTS_AFTER + 3);
  wake();
});

makeStage();
addEventListener("resize", fit);
quietSince = seconds();
fit();
