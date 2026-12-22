// Made-up pictures, art and letters for the picture reader's tests: nothing of the game's or of a player's.
import { crc32, deflateSync } from "node:zlib";

// an RGBA picture, and its PNG
export const blank = (w, h, colour) => { const data = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i += 1) data.set(colour, i * 4); return { w, h, data }; };
export function png({ w, h, data }) {
  const part = (type, body) => {
    const out = Buffer.alloc(12 + body.length);
    out.writeUInt32BE(body.length, 0); out.write(type, 4, "latin1"); body.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  const rows = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y += 1) rows.set(data.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(rows, { level: 1 })), part("IEND", Buffer.alloc(0))]));
}
// a made-up portrait: big patches of its own colours, see-through at its edges
export function portrait(seed, size = 96) {
  const out = blank(size, size, [0, 0, 0, 0]);
  const wave = (x, y, k) => Math.round(127 + 60 * Math.sin((x * (seed + k + 2)) / 23 + seed) + 60 * Math.cos((y * (seed * 2 + k + 1)) / 29 + k * seed));
  for (let y = 4; y < size; y += 1) for (let x = 5; x < size - 5; x += 1) out.data.set([wave(x, y, 0), wave(x, y, 1), wave(x, y, 2), 255], (y * size + x) * 4);
  return out;
}
// a made-up font: every letter a block pattern of its own, in a 16-wide grid
export function madeUpFont(text) {
  const letters = [...new Set([...text])].filter((c) => c !== " ");
  const atlas = blank(512, 512, [0, 0, 0, 255]);
  const lines = ["26 26 -10 2 512"];
  letters.forEach((c, i) => {
    const [x, top] = [8 + (i % 16) * 30, 8 + Math.floor(i / 16) * 34];
    const code = c.codePointAt(0) * 2654435761;
    for (let gy = 0; gy < 5; gy += 1) for (let gx = 0; gx < 3; gx += 1) {
      if (!(gx === 0 || ((code >>> (gy * 3 + gx)) & 1))) continue;
      for (let py = 0; py < 4; py += 1) for (let px = 0; px < 5; px += 1) atlas.data.set([255, 255, 255], ((top + gy * 4 + py) * 512 + x + gx * 5 + px) * 4);
    }
    lines.push([c.codePointAt(0), x, 512 - top - 20, 15, 20, 1, 20, 18].join(" "));
  });
  lines.push("32 0 0 0 0 0 0 10");
  // a line of text at a size, as the reader draws it
  const write = (onto, line, left, top, size, ink = [250, 250, 250]) => {
    const s = size / 26;
    let pen = left;
    for (const c of line) {
      const i = letters.indexOf(c);
      if (i < 0) { pen += 10 * s; continue; }
      const [x, y] = [8 + (i % 16) * 30, 8 + Math.floor(i / 16) * 34];
      for (let py = 0; py < 20 * s; py += 1) for (let px = 0; px < 15 * s; px += 1) {
        if (atlas.data[((y + Math.floor(py / s)) * 512 + x + Math.floor(px / s)) * 4]) onto.data.set(ink, ((top + py) * onto.w + Math.round(pen + s) + px) * 4);
      }
      pen += 18 * s;
    }
  };
  // a picture of play with this UID where the game writes it
  const play = (uid, w = 1920, h = 1080, ground = [70, 90, 60, 255]) => {
    const screen = blank(w, h, ground);
    if (!uid) return screen;
    const size = (34.4 * h) / 2700;
    const line = `UID: ${uid}`;
    const s = size / 26;
    const wide = [...line].reduce((sum, letter) => sum + (letter === " " ? 10 : 18), 0) * s;
    // drawn big and made smaller, so its edges are soft as the game's
    const big = blank(Math.ceil(wide + 4) * 8, Math.ceil(20 * s + 4) * 8, ground);
    const left = w - (114 * h) / 2700 - wide;
    const top = h - (20 * h) / 2700 - 10 * s;
    write(big, line, (left % 1) * 8, Math.round((top % 1) * 8), size * 8);
    for (let y = 0; y < big.h / 8; y += 1) for (let x = 0; x < big.w / 8; x += 1) for (let k = 0; k < 3; k += 1) {
      let sum = 0;
      for (let j = 0; j < 64; j += 1) sum += big.data[((y * 8 + (j >> 3)) * big.w + x * 8 + (j & 7)) * 4 + k];
      const [px, py] = [Math.floor(left) + x, Math.floor(top) + y];
      if (px < w && py < h) screen.data[(py * w + px) * 4 + k] = sum / 64;
    }
    return screen;
  };
  return { play, png: png(atlas), metrics: new TextEncoder().encode(lines.join("\n")), write };
}
