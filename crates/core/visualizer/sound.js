// What a scene hears: how loud each note is, the beats, and how fast the song goes.
const BANDS = 64, ROWS = 128;
/** How many moments a song of common speed adds in a second, and what a faster one nears. */
const ROWS_A_SECOND = 22, MOST_ROWS = 30;
/** The most swells that come in in a second. */
const SWELLS = 0.8;
/** How often a second the beats are noted for the song's speed, and how many are kept. */
const NOTED = 50, NOTES = 400;
/** A song of this speed moves a scene at its own pace. */
const COMMON_BPM = 110;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** `value` on its way to `target`, most of the way in `up` or `down` seconds. */
const ease = (value, target, up, down, dt) => value + (target - value) * (1 - Math.exp(-dt / (target > value ? up : down)));
const rowsASecond = (fast) => {
  const rows = ROWS_A_SECOND * fast, bends = MOST_ROWS - 10;
  return rows <= bends ? rows : MOST_ROWS - 10 * Math.exp(-(rows - bends) / 10);
};

/** The speed at which `rises` repeats itself best, in beats a minute. */
function findTempo(rises) {
  const mean = rises.reduce((a, b) => a + b, 0) / rises.length;
  const matchAt = (lag) => {
    let sum = 0;
    for (let i = lag; i < rises.length; i++) sum += (rises[i - lag] - mean) * (rises[i] - mean);
    return sum / (rises.length - lag);
  };
  const whole = matchAt(0);
  if (whole <= 1e-6) return null;
  let best = 0, at = 0;
  // From 180 down to 60 a minute, the common ones first.
  for (let lag = 17; lag <= 50; lag++) {
    const off = Math.log2((60 * NOTED) / lag / COMMON_BPM);
    const found = matchAt(lag) * Math.exp(-0.5 * (off / 0.6) ** 2);
    if (found > best) [best, at] = [found, lag];
  }
  return best > whole * 0.12 ? (60 * NOTED) / at : null;
}

class Sound {
  levels = new Float32Array(BANDS);
  heard = new Float32Array(BANDS);
  raw = new Float32Array(BANDS);
  rows = new Float32Array(BANDS * ROWS);
  peak = 0; highPeaks = [0, 0];
  bass = 0; middle = 0; treble = 0; hit = 0; pulse = 0;
  sinceBeat = 1; usualRise = 0; rises = []; note = [0, 0]; sinceTempo = 0; bpm = null;
  pace = 0.5; time = 0; travel = 0; slip = 0; roll = 0;

  newSong() {
    this.rises = [];
    this.bpm = null;
    this.sinceTempo = 0;
  }

  /** The loudness of 64 bands as it came in, `dt` seconds after the one before. */
  listen(bands, dt) {
    const last = BANDS - 1;
    // High notes carry less sound for the same loudness.
    const leveled = bands.map((v, i) => v * (0.55 + 3.4 * (i / BANDS) ** 2));
    this.peak = ease(this.peak, Math.max(...leveled), 0.15, 9, dt);
    const scale = 1 / Math.max(this.peak, 0.004);
    let rise = 0;
    const own = leveled.map((v, i) => {
      const level = Math.min(v * scale, 1.3) ** 0.75;
      // Drums are in the bass first of all.
      rise += Math.max(level - this.raw[i], 0) * (i < 16 ? 1 : 0.25);
      this.raw[i] = level;
      return Math.max(level - 0.06, 0) / 0.94;
    });
    this.beat(rise, dt);
    // Evened out a little with the neighbours.
    for (let i = 0; i < BANDS; i++) {
      const near = own.slice(Math.max(i - 1, 0), Math.min(i + 1, last) + 1);
      this.heard[i] = Math.min(near.reduce((a, b) => a + b, 0) / near.length, 1);
    }
  }

  beat(rise, dt) {
    this.sinceBeat += dt;
    if (rise > this.usualRise * 2 + 0.9 && this.sinceBeat > 0.24) {
      this.hit = 1;
      this.sinceBeat = 0;
    }
    this.usualRise = ease(this.usualRise, rise, 0.8, 0.8, dt);
    // The sound comes in less often than it is noted, so a rise is spread over its time.
    let left = dt;
    while (left > 1e-6) {
      const part = Math.min(left, 1 / NOTED - this.note[0]);
      this.note[0] += part;
      this.note[1] += (rise * part) / dt;
      left -= part;
      if (this.note[0] >= 1 / NOTED - 1e-6) {
        this.rises.push(this.note[1]);
        if (this.rises.length > NOTES) this.rises.shift();
        this.note = [0, 0];
      }
    }
    this.sinceTempo += dt;
    if (this.sinceTempo > 1 && this.rises.length >= NOTES / 2) {
      this.sinceTempo = 0;
      const found = findTempo(this.rises);
      if (found) this.bpm = this.bpm === null ? found : this.bpm + (found - this.bpm) * 0.35;
    }
  }

  /** Moves on by `dt` seconds. `source` is "sound", "swell" (it plays, but can't be heard) or "rest". */
  step(source, movement, speed, dt) {
    dt = clamp(dt, 0, 0.1);
    const playing = source !== "rest", hears = source === "sound", t = this.travel;
    const target = (band) =>
      hears ? this.heard[band]
        : playing ? (0.34 + 0.2 * Math.sin(band * 0.13 - t * 0.9) + 0.1 * Math.sin(band * 0.37 + t * 0.7)) * (1 - (band / BANDS) * 0.55)
          : 0;
    const targets = Array.from({ length: BANDS }, (_, i) => target(i));
    const [up, down] = hears ? [0.035, 0.26] : [0.6, 0.9];
    for (let i = 0; i < BANDS; i++) this.levels[i] = ease(this.levels[i], targets[i], up, down, dt);
    const mean = (from, to) => targets.slice(from, to).reduce((a, b) => a + b, 0) / (to - from);
    // Quiet beside the bass, so each is measured by its own loudest.
    const own = (n, from, to, least) => {
      const level = mean(from, to);
      this.highPeaks[n] = ease(this.highPeaks[n], level, 0.4, 9, dt);
      return (level / Math.max(this.highPeaks[n], least)) * 0.75;
    };
    const bass = mean(0, 14) * movement, middle = own(0, 18, 42, 0.12) * movement, treble = own(1, 48, BANDS, 0.04) * movement;
    this.bass = ease(this.bass, Math.min(bass, 1.2), Math.max(up, 0.05), down, dt);
    this.middle = ease(this.middle, Math.min(middle, 1.2), Math.max(up, 0.08), down, dt);
    this.treble = ease(this.treble, Math.min(treble, 1.2), Math.max(up, 0.04), down * 0.7, dt);
    // A beat lights up at once but not harshly, and dies out.
    this.hit *= Math.exp(-dt / 0.28);
    this.pulse = ease(this.pulse, this.hit * Math.min(movement, 1.5), 0.045, 0.12, dt);

    const tempo = this.bpm === null ? 1 : clamp(this.bpm / COMMON_BPM, 0.6, 1.5);
    const loud = (this.bass + this.middle) * 0.5;
    this.pace = ease(this.pace, playing ? tempo * (0.62 + 0.75 * loud) * (0.55 + 0.45 * movement) : 0.14, 0.7, 1.1, dt);
    const gone = dt * speed;
    this.time += gone;
    this.travel += gone * (this.pace + 0.55 * this.pulse);
    // Big water is never in a hurry, however fast the song goes.
    const swells = SWELLS * (1 - Math.exp((-speed * this.pace * 0.45) / SWELLS));
    this.roll += dt * swells * Math.PI * 2;
    this.slip += dt * rowsASecond(speed * (playing ? tempo : 0.35));
    while (this.slip >= 1) {
      this.slip -= 1;
      this.rows.copyWithin(BANDS, 0, BANDS * (ROWS - 1));
      // Rounder than the bands themselves: they become hills.
      const near = (i) => this.levels[clamp(i, 0, BANDS - 1)];
      for (let i = 0; i < BANDS; i++)
        this.rows[i] = ((near(i) * 6 + (near(i - 1) + near(i + 1)) * 4 + near(i - 2) + near(i + 2)) / 16) * movement;
    }
  }
}
