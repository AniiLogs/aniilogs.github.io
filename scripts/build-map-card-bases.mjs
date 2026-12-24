// game-audit: n/a build script; shrinks the content release's own map pictures for the map link cards, no game data in it
// Builds the map pictures the map pin link cards are drawn on (src/placement-card.js drawMapCard, src/map-links.js):
// each map's full picture from the content release, shrunk to half the card's map room (MAP_CARD_BOX; the card draws
// it doubled, MAP_BASE_SCALE), laid on the card's panel colour and cut to 160 colours, saved as a palette PNG. The
// API copies those pixels as they are, so a card costs it a few milliseconds, not the seconds a full map would take.
// A map whose drawing and pins fill only a small part of it (a cave) gets a close-up: a square around them, and the
// picture says which part of the map it is (decodePng's part), so the card puts the pins in the right places.
//   node scripts/build-map-card-bases.mjs <out folder> [--only map-id,map-id] [--api https://aniilogs-api.pages.dev]
// The pictures are game art: keep the folder outside the repository. tools/upload-map-card-bases.mjs sends them to R2.
// Reads the release read-only, from the public content route.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { deflateSync, inflateSync } from "node:zlib";
import { decodePng, MAP_BASE_SCALE, MAP_CARD_BOX, MAP_PART_KEY, medianCut } from "../src/placement-card.js";

const root = resolve(import.meta.dirname, "..");
const release = /const CONTENT_RELEASE = "(\d+)"/u.exec(readFileSync(resolve(root, "src", "index.js"), "utf8"))?.[1];
const [folder, ...rest] = process.argv.slice(2);
const option = (name) => { const at = rest.indexOf(name); return at >= 0 ? String(rest[at + 1] || "") : ""; };
const api = (option("--api") || "https://aniilogs-api.pages.dev").replace(/\/+$/u, "");
const only = option("--only") ? new Set(option("--only").split(",")) : null;
if (!folder || !release) {
  console.error("usage: node scripts/build-map-card-bases.mjs <out folder> [--only map-id,map-id] [--api <origin>]");
  process.exit(1);
}
const base = `${api}/api/content/releases/${release}`;
const PANEL = [18, 29, 33];                            // the card's panel colour (src/placement-card.js COLORS.panel)
const COLOURS = 160;
const SMALL = 0.6;                                     // a close-up when the drawing and pins are under this share of the map's sides
const MARGIN = 0.12;                                   // free room around them on each side
const MOST = 2;                                        // a pixel of the map is at most this many of the picture's

// what is drawn of the picture: [left, top, right, bottom] in its pixels, or null when nothing is
function drawnArea({ width, height, rgba }) {
  let left = width; let top = height; let right = 0; let bottom = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (rgba[(y * width + x) * 4 + 3] <= 24) continue;
      if (x < left) left = x;
      if (x >= right) right = x + 1;
      if (y < top) top = y;
      if (y >= bottom) bottom = y + 1;
    }
  }
  return right > left ? [left, top, right, bottom] : null;
}
// the square around a small map's drawing and pins, in the picture's pixels, or null: the whole map is shown then
function closeUp(picture, pins, side) {
  const { width, height } = picture;
  const area = drawnArea(picture);
  if (!area) return null;
  for (const [x, y] of pins) {
    area[0] = Math.min(area[0], x * width); area[1] = Math.min(area[1], y * height);
    area[2] = Math.max(area[2], x * width); area[3] = Math.max(area[3], y * height);
  }
  const [w, h] = [area[2] - area[0], area[3] - area[1]];
  if (w >= width * SMALL || h >= height * SMALL) return null;
  const size = Math.min(width, height, Math.round(Math.max(Math.max(w, h) * (1 + MARGIN * 2), side / MOST)));
  const from = (low, high, whole) => Math.max(0, Math.min(whole - size, Math.round((low + high - size) / 2)));
  return { x: from(area[0], area[2], width), y: from(area[1], area[3], height), size };
}
// the square enlarged or shrunk to side x side, laid on the panel colour (enlarged smoothly, each pixel from its four
// nearest)
function square(picture, { x: left, y: top, size }, side) {
  if (size >= side) {
    const rgba = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) rgba.set(picture.rgba.subarray(((top + y) * picture.width + left) * 4, ((top + y) * picture.width + left + size) * 4), y * size * 4);
    return shrink({ width: size, height: size, rgba }, side, side);
  }
  const out = new Float32Array(side * side * 3);
  const at = (x, y, c) => {
    const i = ((top + Math.max(0, Math.min(size - 1, y))) * picture.width + left + Math.max(0, Math.min(size - 1, x))) * 4;
    const a = picture.rgba[i + 3] / 255;
    return picture.rgba[i + c] * a + PANEL[c] * (1 - a);
  };
  for (let y = 0; y < side; y += 1) {
    const v = ((y + 0.5) * size) / side - 0.5; const y0 = Math.floor(v); const fy = v - y0;
    for (let x = 0; x < side; x += 1) {
      const u = ((x + 0.5) * size) / side - 0.5; const x0 = Math.floor(u); const fx = u - x0;
      for (let c = 0; c < 3; c += 1) {
        out[(y * side + x) * 3 + c] = (at(x0, y0, c) * (1 - fx) + at(x0 + 1, y0, c) * fx) * (1 - fy)
          + (at(x0, y0 + 1, c) * (1 - fx) + at(x0 + 1, y0 + 1, c) * fx) * fy;
      }
    }
  }
  return out;
}

// the box average of the picture over each output pixel, laid on the panel colour
function shrink(picture, width, height) {
  const { width: sw, height: sh, rgba } = picture;
  const out = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.floor((y * sh) / height); const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * sh) / height));
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.floor((x * sw) / width); const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * sw) / width));
      let r = 0; let g = 0; let b = 0; let n = 0;
      for (let sy = y0; sy < y1; sy += 1) {
        for (let sx = x0; sx < x1; sx += 1) {
          const i = (sy * sw + sx) * 4; const a = rgba[i + 3] / 255;
          r += rgba[i] * a + PANEL[0] * (1 - a); g += rgba[i + 1] * a + PANEL[1] * (1 - a); b += rgba[i + 2] * a + PANEL[2] * (1 - a); n += 1;
        }
      }
      const o = (y * width + x) * 3;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n;
    }
  }
  return out;
}

// cut to the palette, each pixel its nearest colour (no dithering: the card draws the picture doubled, where dither
// grain shows and packs worse)
function toPalette(rgb, width, height) {
  const colours = new Uint32Array(32768);
  for (let i = 0; i < rgb.length; i += 3) colours[((rgb[i] >> 3) << 10) | ((rgb[i + 1] >> 3) << 5) | (rgb[i + 2] >> 3)] += 1;
  const palette = medianCut(colours, COLOURS);
  const indices = new Uint8Array(width * height);
  for (let i = 0; i < indices.length; i += 1) {
    const r = rgb[i * 3]; const g = rgb[i * 3 + 1]; const b = rgb[i * 3 + 2];
    let best = Infinity;
    palette.forEach(([pr, pg, pb], k) => { const d = (pr - r) ** 2 + (pg - g) ** 2 + (pb - b) ** 2; if (d < best) { best = d; indices[i] = k; } });
  }
  return { palette, indices };
}

function pngOf(width, height, palette, indices, part = null) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (bytes) => { let c = 0xffffffff; for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), Buffer.from(data)]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header.set([8, 3, 0, 0, 0], 8);
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y += 1) raw.set(indices.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  const note = part ? [chunk("tEXt", Buffer.from(`${MAP_PART_KEY}\0${part.map((value) => value.toFixed(6)).join(" ")}`, "latin1"))] : [];
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), ...note, chunk("PLTE", Buffer.from(palette.flat())),
    chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// where the map's pins are, each as shares of its width and height
async function pinsOf(map) {
  const response = await fetch(`${base}/data/maps/${map.id}.json`);
  if (!response.ok) throw new Error(`${map.id}: its pins could not be read (${response.status})`);
  return ((await response.json()).spawns || []).map((pin) => [pin.normalized?.x, pin.normalized?.y]).filter(([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1);
}

const out = resolve(folder, release);
if (!existsSync(out)) mkdirSync(out, { recursive: true });
const site = await (await fetch(`${base}/data/map_site_data.json`)).json();
let made = 0;
for (const map of site.maps || []) {
  if (only && !only.has(map.id)) continue;
  if (!/^[a-z0-9-]{1,80}$/u.test(String(map.id)) || !map.fallback_image) { console.log(`${map.id}: no full picture, skipped`); continue; }
  const response = await fetch(`${base}/${String(map.fallback_image).replace(/^\.\//u, "")}`);
  if (!response.ok) { console.log(`${map.id}: ${response.status}, skipped`); continue; }
  const picture = await decodePng(new Uint8Array(await response.arrayBuffer()), { inflate: (bytes) => inflateSync(bytes), maxPixels: 16384 * 16384 });
  const side = Math.floor(Math.min(MAP_CARD_BOX.width, MAP_CARD_BOX.height) / MAP_BASE_SCALE);
  const near = picture.rgba ? closeUp(picture, await pinsOf(map), side) : null;
  const scale = Math.min(Math.floor(MAP_CARD_BOX.width / MAP_BASE_SCALE) / picture.width, Math.floor(MAP_CARD_BOX.height / MAP_BASE_SCALE) / picture.height);
  const width = near ? side : Math.max(1, Math.round(picture.width * scale)); const height = near ? side : Math.max(1, Math.round(picture.height * scale));
  const { palette, indices } = toPalette(near ? square(picture, near, side) : shrink(picture, width, height), width, height);
  const part = near && [near.x / picture.width, near.y / picture.height, (near.x + near.size) / picture.width, (near.y + near.size) / picture.height];
  const png = pngOf(width, height, palette, indices, part);
  writeFileSync(join(out, `${map.id}.png`), png);
  made += 1;
  console.log(`${map.id}: ${picture.width}x${picture.height}${near ? `, close-up of ${near.size}x${near.size} at ${near.x},${near.y}` : ""} -> ${width}x${height}, ${palette.length} colours, ${(png.length / 1024).toFixed(0)} KB`);
}
console.log(`made ${made} map pictures in ${out}`);
