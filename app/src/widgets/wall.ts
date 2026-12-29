// What widgets need to know about the wallpaper behind them, read from its preview picture.
import { convertFileSrc } from "@tauri-apps/api/core";

export type Wall = {
  /** A deep colour from the picture, dark enough for white text. */
  tint: string;
  /** A light, strong colour from the picture, for accents. */
  bright: string;
  /** Whether the picture is light at a place, both as fractions of the screen. */
  isLight: (x: number, y: number) => boolean;
};

const W = 32;
const H = 18;
const known = new Map<string, Promise<Wall | null>>();

/** Null when there is no picture or it can't be read. */
export function readWall(preview: string | null | undefined): Promise<Wall | null> {
  if (!preview) return Promise.resolve(null);
  let wall = known.get(preview);
  if (!wall) known.set(preview, (wall = readColors(convertFileSrc(preview)).catch(() => null)));
  return wall;
}

export async function readColors(src: string): Promise<Wall> {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = src;
  await image.decode();

  // Cut to fill the screen, like the preview in the app.
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const paint = canvas.getContext("2d", { willReadFrequently: true })!;
  const zoom = Math.max(W / image.naturalWidth, H / image.naturalHeight);
  const [w, h] = [image.naturalWidth * zoom, image.naturalHeight * zoom];
  paint.drawImage(image, (W - w) / 2, (H - h) / 2, w, h);
  const { data } = paint.getImageData(0, 0, W, H);

  const light: number[] = [];
  const sum = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    const rgb = [data[i], data[i + 1], data[i + 2]];
    light.push((rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114) / 255);
    // Strong colours count for more than greys.
    const weight = Math.max(...rgb) - Math.min(...rgb) + 1;
    rgb.forEach((c, n) => (sum[n] += c * weight));
  }
  const top = Math.max(...sum) || 1;
  const tint = `rgb(${sum.map((c) => Math.round((c / top) * 78)).join(" ")})`;

  // Pull the colour away from grey, then lift it until dark backgrounds show it well.
  const low = Math.min(...sum);
  const strong = sum.map((c) => (top - low > top * 0.04 ? ((c - low) / (top - low)) * 0.65 + 0.35 : 0.9));
  const bright = `#${strong.map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("")}`;

  const isLight = (x: number, y: number) => {
    const at = (part: number, size: number) => Math.min(size - 1, Math.max(0, Math.floor(part * size)));
    const [col, row] = [at(x, W), at(y, H)];
    let total = 0;
    let count = 0;
    for (let r = Math.max(0, row - 1); r <= Math.min(H - 1, row + 1); r++)
      for (let c = Math.max(0, col - 2); c <= Math.min(W - 1, col + 2); c++) {
        total += light[r * W + c];
        count++;
      }
    return total / count > 0.62;
  };
  return { tint, bright, isLight };
}
