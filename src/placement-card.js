// game-audit: n/a draws a placement's share card from board figures; no game data
// A placement's share card: a 1200x630 PNG drawn without a canvas library, so it fits the API's small CPU budget.
// Flat rectangles and pre-rasterised letters (src/card-glyphs.js) on an indexed-colour image (one byte a pixel, at
// most 256 colours), deflated by its own small encoder (zlibRuns). Names in other scripts take their letters from packs
// kept in R2 (src/placement-links.js).
// The letters (src/card-glyphs.js) come in with each call, from src/index.js: the API build inlines modules that import
// nothing themselves.
let CARD_FONTS = null;

// the accents the card draws over its own letters
const MARKS = Object.freeze({ "́": "acute", "̀": "grave", "̂": "circumflex", "̈": "diaeresis", "̃": "tilde", "̊": "ring" });
function ownGlyph(font, char) {
  return font.glyphs[char] || (font.glyphs[char.toUpperCase()] && !font.glyphs[char.toLowerCase()] ? font.glyphs[char.toUpperCase()] : null);
}
// On a card in another language the labels' capitals (digits, A-Z, "-" and "·" only) borrow the rest of ASCII
// ("." in "DURCHSCHN. DPS", "(" ...) from the small size
const BORROWS = Object.freeze({ label: "small" });
const borrowed = (fonts, fontName, char) => (BORROWS[fontName] && char.codePointAt(0) < 0x7f ? ownGlyph(fonts[BORROWS[fontName]], char) : null);
// zero-width spaces and joiners (the game's Thai names hold U+200B where a line may break): nothing to draw
const INVISIBLE = /^[​-‍⁠﻿]$/u;
// The letters of some texts a letter set (fonts[fontName]; default the names' size) can't draw itself, letter or
// letter-and-accents: their code points
export function lettersOutside(texts, fonts, fontName = "body") {
  const font = fonts[fontName];
  const outside = new Set();
  for (const text of texts) {
    for (const whole of String(text ?? "").normalize("NFC")) {
      if (ownGlyph(font, whole)) continue;
      const [base, ...marks] = [...whole.normalize("NFD")];
      const upper = /[A-Z]/u.test(base) ? "u" : "l";
      if (marks.length && ownGlyph(font, base) && marks.every((mark) => MARKS[mark] && font.glyphs[`${MARKS[mark]}.${upper}`])) continue;
      // (a card in another language draws any space as a space, and borrows the labels' missing ASCII; the names'
      // size keeps its rule: a no-break space comes from the Latin pack, as before languages)
      if (fontName !== "body" && (/^\s$/u.test(whole) || INVISIBLE.test(whole) || borrowed(fonts, fontName, whole))) continue;
      outside.add(whole.codePointAt(0));
    }
  }
  return outside;
}
// The script packs those letters are in: the block (first code point, 4 hex digits) of each
export function packBlocksFor(texts, fonts, fontName = "body") {
  const blocks = new Set();
  for (const cp of lettersOutside(texts, fonts, fontName)) {
    if (cp > 0x7e && cp <= 0xffff) blocks.add((cp & 0xff00).toString(16).padStart(4, "0"));
  }
  return [...blocks].sort();
}
// A pack's letter (drawn for the names' size) at another size: each pixel the mean of 3x3 points read between the
// pack's pixels. Kept per isolate.
const scaledLetters = new Map();
function scaledGlyph(cp, glyph, scale) {
  const key = `${cp}@${scale}`;
  const kept = scaledLetters.get(key);
  if (kept && kept.source === glyph) return kept.glyph;
  const [advance, left, top, width, height, offset, bits] = glyph;
  const w = width ? Math.max(1, Math.round(width * scale)) : 0; const h = height ? Math.max(1, Math.round(height * scale)) : 0;
  const level = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return 0;
    const i = y * width + x; const byte = bits[offset + (i >> 1)];
    return i & 1 ? byte & 15 : byte >> 4;
  };
  const sample = (u, v) => {
    const x0 = Math.floor(u); const y0 = Math.floor(v); const fx = u - x0; const fy = v - y0;
    return (level(x0, y0) * (1 - fx) + level(x0 + 1, y0) * fx) * (1 - fy) + (level(x0, y0 + 1) * (1 - fx) + level(x0 + 1, y0 + 1) * fx) * fy;
  };
  const out = new Uint8Array(Math.ceil((w * h) / 2));
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let sum = 0;
      for (let j = 0; j < 3; j += 1) for (let k = 0; k < 3; k += 1) sum += sample((x + (k + 0.5) / 3) / scale - 0.5, (y + (j + 0.5) / 3) / scale - 0.5);
      const value = Math.min(15, Math.round(sum / 9));
      const i = y * w + x;
      out[i >> 1] |= i & 1 ? value : value << 4;
    }
  }
  const made = [Math.round(advance * scale), Math.round(left * scale), Math.round(top * scale), w, h, 0, out];
  if (scaledLetters.size > 4000) scaledLetters.clear();
  scaledLetters.set(key, { source: glyph, glyph: made });
  return made;
}
// Where a mark from a pack with placing rules goes (its origin; x, and y from the baseline): on the mark before it in
// its cluster when the font has a mark-on-mark anchor for both (a tone over an upper vowel), else on its letter by the
// letter's anchor (further left on a tall letter), else after the letter, as the font draws it alone.
function anchorOffset(mark, target, type, scale) {
  for (const [kind, cls, mx, my] of mark.place.mark) {
    if (mark.place.kinds[kind] !== type) continue;
    const anchors = target.place?.base.find(([k]) => k === kind)?.[1];
    const at = anchors?.[cls];
    if (at) return [((at[0] - mx) / 16) * scale, ((at[1] - my) / 16) * scale];
  }
  return null;
}
function placeMark(item, cluster, pen) {
  if (!cluster) return [pen, 0];
  for (let k = cluster.marks.length - 1; k >= 0; k -= 1) {
    const before = cluster.marks[k];
    const off = anchorOffset(item, before.item, "m", item.scale);
    if (off) return [before.ox + Math.round(off[0]), before.oy + Math.round(off[1])];
  }
  const off = anchorOffset(item, cluster.item, "b", item.scale);
  if (off) return [cluster.ox + Math.round(off[0]), cluster.oy + Math.round(off[1])];
  return [cluster.ox + Math.round(cluster.advance), 0];
}
export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

// the site's Night theme (public/styles.css)
const COLORS = Object.freeze({
  paper: [11, 18, 21], panel: [18, 29, 33], ink: [244, 244, 233], soft: [155, 181, 178], mint: [98, 217, 179],
  teal: [121, 229, 194], gold: [244, 189, 79], coral: [244, 137, 114], line: [40, 62, 64], silver: [201, 214, 212], bronze: [224, 160, 116],
});

let atlasPromise = null;
async function atlas({ atlas: CARD_ATLAS, atlasBytes: CARD_ATLAS_BYTES, fonts }) {
  CARD_FONTS = fonts;
  if (!atlasPromise) {
    atlasPromise = (async () => {
      const text = atob(CARD_ATLAS);
      const packed = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i += 1) packed[i] = text.charCodeAt(i);
      const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      if (bytes.length !== CARD_ATLAS_BYTES) throw new Error("Card letters are damaged.");
      return bytes;
    })().catch((error) => { atlasPromise = null; throw error; });
  }
  return atlasPromise;
}

// A flat colour gets its own palette entry; the in-between colours of a letter's edge share one when they are within 8
// levels a channel (the eye can't tell them apart at a letter's edge), so the 256 entries last.
const rgbKey = ([r, g, b]) => 0x1000000 | (r << 16) | (g << 8) | b;
const edgeKey = ([r, g, b]) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

// An indexed image: pixels are palette indices, stored as PNG's raw scanlines (a filter byte, then the row) so the
// encoder needs no copy.
class Picture {
  constructor(width, height, letters) {
    this.width = width; this.height = height; this.stride = width + 1; this.letters = letters;
    this.raw = new Uint8Array(this.stride * height);
    this.palette = []; this.index = new Map(); this.blends = new Map();
  }
  color(rgb, edge = false) {
    const key = edge ? edgeKey(rgb) : rgbKey(rgb);
    let at = this.index.get(key);
    if (at !== undefined) return at;
    if (this.palette.length < 256) {
      at = this.palette.length; this.palette.push(rgb);
    } else {                                   // full: the nearest colour already in the image
      let best = Infinity;
      for (let i = 0; i < this.palette.length; i += 1) {
        const c = this.palette[i];
        const d = (c[0] - rgb[0]) ** 2 + (c[1] - rgb[1]) ** 2 + (c[2] - rgb[2]) ** 2;
        if (d < best) { best = d; at = i; }
      }
    }
    this.index.set(key, at);
    return at;
  }
  // colour `fg` at coverage level/15 over whatever the pixel shows
  blend(fg, bgIndex, level) {
    const step = (level + 1) >> 1;                       // 8 steps of coverage are enough at a letter's edge
    const key = fg * 4096 + bgIndex * 16 + step;
    let at = this.blends.get(key);
    if (at === undefined) {
      const a = step / 8; const f = this.palette[fg]; const b = this.palette[bgIndex];
      at = this.color([0, 1, 2].map((i) => Math.round(f[i] * a + b[i] * (1 - a))), true);
      this.blends.set(key, at);
    }
    return at;
  }
  fill(x, y, w, h, rgb) {                              // rgb: [r, g, b], or a palette index
    const c = typeof rgb === "number" ? rgb : this.color(rgb);
    const x0 = Math.max(0, Math.round(x)); const x1 = Math.min(this.width, Math.round(x + w));
    const y0 = Math.max(0, Math.round(y)); const y1 = Math.min(this.height, Math.round(y + h));
    if (x1 <= x0) return;
    for (let row = y0; row < y1; row += 1) this.raw.fill(c, row * this.stride + 1 + x0, row * this.stride + 1 + x1);
  }
  // a rectangle with round corners; a corner pixel is blended by how far its centre is from the curve
  round(x, y, w, h, r, rgb) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    const c = this.color(rgb);
    this.fill(x + r, y, w - 2 * r, h, rgb);
    this.fill(x, y + r, r, h - 2 * r, rgb);
    this.fill(x + w - r, y + r, r, h - 2 * r, rgb);
    const corner = (cx, cy, px0, py0) => {
      for (let py = py0; py < py0 + r; py += 1) {
        const dy = py + 0.5 - cy;
        for (let px = px0; px < px0 + r; px += 1) {
          const dx = px + 0.5 - cx;
          const level = Math.round(Math.max(0, Math.min(1, r + 0.5 - Math.sqrt(dx * dx + dy * dy))) * 15);
          if (level) this.put(px, py, c, level);
        }
      }
    };
    corner(x + r, y + r, x, y); corner(x + w - r, y + r, x + w - r, y);
    corner(x + r, y + h - r, x, y + h - r); corner(x + w - r, y + h - r, x + w - r, y + h - r);
  }
  // an outlined pill: the outline colour, then the inside
  pill(x, y, w, h, line, inside, thickness = 2) {
    this.round(x, y, w, h, Math.floor(h / 2), line);
    this.round(x + thickness, y + thickness, w - 2 * thickness, h - 2 * thickness, Math.floor(h / 2) - thickness, inside);
  }
  put(x, y, c, level) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height || level <= 0) return;
    const at = y * this.stride + 1 + x;
    this.raw[at] = level >= 15 ? c : this.blend(c, this.raw[at], level);
  }
  // letters: the card's own drawing of a letter; else that letter with its accents drawn over it (NFD); else, on the
  // names' size, a letter from the script packs (this.extra, src/placement-links.js); else the letter without accents
  // it has no drawing of; else an empty box. A card in another language (this.allFonts) takes the packs' letters on
  // every size, scaled from the names'.
  // A pack's letters with placing rules (Thai, src/placement-links.js readGlyphPack): a mark has no width and sits
  // where the font's anchors put it (placeMark, in text()); a letter with a tail takes its tail-less shape over a below
  // mark; SARA AM is NIKHAHIT, moved before the tone marks, and SARA AA.
  glyphs(text, fontName) {
    const font = CARD_FONTS[fontName];
    const extra = fontName === "body" || this.allFonts ? this.extra : null;
    const scale = fontName === "body" ? 1 : font.size / CARD_FONTS.body.size;
    const out = [];
    let chars = [...String(text).normalize("NFC")];
    if (extra && chars.some((ch) => extra.get(ch.codePointAt(0))?.[7]?.split)) {
      const split = [];
      for (const ch of chars) {
        const rule = extra.get(ch.codePointAt(0))?.[7]?.split;
        if (!rule) { split.push(ch); continue; }
        let at = split.length;
        while (at > 0 && rule.before.has(split[at - 1].codePointAt(0))) at -= 1;
        split.splice(at, 0, String.fromCodePoint(rule.to[0]));
        for (const cp of rule.to.slice(1)) split.push(String.fromCodePoint(cp));
      }
      chars = split;
    }
    for (const whole of chars) {
      const own = ownGlyph(font, whole) || (this.allFonts ? borrowed(CARD_FONTS, fontName, whole) : null);
      if (own) { out.push({ char: whole, glyph: own }); continue; }
      if (this.allFonts && /^\s$/u.test(whole) && font.glyphs[" "]) { out.push({ char: " ", glyph: font.glyphs[" "] }); continue; }
      if (this.allFonts && fontName !== "body" && INVISIBLE.test(whole)) continue;
      const [base, ...marks] = [...whole.normalize("NFD")];
      const accents = (all) => {
        const item = { char: base, glyph: ownGlyph(font, base) };
        out.push(item);
        for (const mark of marks) {
          const key = `${MARKS[mark]}.${/[A-Z]/u.test(base) ? "u" : "l"}`;
          if (MARKS[mark] && font.glyphs[key]) out.push({ char: mark, glyph: font.glyphs[key], over: item });
          else if (all) return;
        }
      };
      const upper = /[A-Z]/u.test(base) ? "u" : "l";
      if (marks.length && ownGlyph(font, base) && marks.every((mark) => MARKS[mark] && font.glyphs[`${MARKS[mark]}.${upper}`])) {
        accents(true); continue;
      }
      const packed = extra?.get(whole.codePointAt(0));
      if (packed) {
        const place = packed[7];
        out.push({ char: whole, glyph: Math.abs(scale - 1) < 0.01 ? packed : scaledGlyph(whole.codePointAt(0), packed, scale), packed: true,
          ...(place ? { place, scale, attached: place.mark.length > 0 && packed[0] === 0 } : {}) });
        continue;
      }
      if (marks.length && ownGlyph(font, base)) { accents(false); continue; }   // the accents it has, the letter
      if (/^\p{M}+$/u.test(whole)) continue;             // a lone accent: left out
      out.push({ char: whole, glyph: null, missing: true });
    }
    // a letter with a tail, then a below mark in its cluster: its tail-less shape
    for (let i = 0; i < out.length; i += 1) {
      const short = out[i].place?.short;
      if (!short || out[i].attached) continue;
      let k = i + 1; let below = false;
      while (k < out.length && out[k].attached) { if (out[k].place.below) below = true; k += 1; }
      const shape = below ? extra?.get(short) : null;
      // (its own anchors: the below mark no longer goes under a tail)
      if (shape) out[i] = { ...out[i], glyph: Math.abs(scale - 1) < 0.01 ? shape : scaledGlyph(short, shape, scale), place: shape[7] || out[i].place };
    }
    return out;
  }
  measure(text, fontName, spacing = 0) {
    const font = CARD_FONTS[fontName];
    let width = 0;
    for (const item of this.glyphs(text, fontName)) {
      if (item.over || item.attached) continue;
      width += (item.glyph ? item.glyph[0] / 16 : font.size * 0.62) + spacing;
    }
    return Math.max(0, width - spacing);
  }
  // text with its baseline at y; align left (x is where it starts), right or center
  text(text, x, y, fontName, rgb, { align = "left", spacing = 0, max = Infinity } = {}) {
    const font = CARD_FONTS[fontName];
    let shown = String(text);
    if (this.measure(shown, fontName, spacing) > max) {   // too long: cut with an ellipsis-like "..."
      while (shown.length > 1 && this.measure(`${shown}...`, fontName, spacing) > max) shown = [...shown].slice(0, -1).join("");
      shown = `${shown.trimEnd()}...`;
    }
    const width = this.measure(shown, fontName, spacing);
    let pen = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
    const c = this.color(rgb);
    const letters = this.letters;
    let cluster = null;                                  // the letter marks sit on and the marks on it so far
    for (const item of this.glyphs(shown, fontName)) {
      if (item.missing) {                              // a letter the card has no drawing of: an empty box
        const w = font.size * 0.5; const h = font.capHeight; const t = Math.max(1, Math.round(font.size / 18));
        const bx = Math.round(pen + font.size * 0.06); const by = Math.round(y - h);
        this.fill(bx, by, w, t, rgb); this.fill(bx, by + h - t, w, t, rgb);
        this.fill(bx, by, t, h, rgb); this.fill(bx + w - t, by, t, h, rgb);
        pen += font.size * 0.62 + spacing;
        continue;
      }
      const [advance, left, top, width, height, offset, bits] = item.glyph;
      if (item.packed) {                                 // a script pack's letter: 4-bit coverage, two pixels a byte
        let ox = Math.round(pen); let oy = 0;
        if (item.attached) {
          [ox, oy] = placeMark(item, cluster, ox);
          cluster?.marks.push({ item, ox, oy });
        } else {
          cluster = { item, ox, oy: 0, advance: advance / 16, marks: [] };
        }
        this.trace?.push({ char: item.char, x: ox - x, y: oy, advance: item.attached ? 0 : advance / 16 });
        for (let row = 0; row < height; row += 1) {
          for (let col = 0; col < width; col += 1) {
            const i = row * width + col; const byte = bits[offset + (i >> 1)];
            const level = i & 1 ? byte & 15 : byte >> 4;
            if (level) this.put(ox + left + col, y + oy + top + row, c, level);
          }
        }
        if (!item.attached) pen += advance / 16 + spacing;
        continue;
      }
      cluster = null;
      // an accent sits over the middle of the letter before it
      const ox = item.over ? Math.round(item.over.x + item.over.advance / 2) : Math.round(pen);
      // each row's spans: a solid one is one fill, an edge's pixels are blended one by one
      let at = offset;
      for (let row = 0; row < height; row += 1) {
        const py = y + top + row;
        const spans = letters[at++];
        for (let s = 0; s < spans; s += 1) {
          const sx = ox + left + letters[at]; const len = letters[at + 1]; const level = letters[at + 2];
          at += 3;
          if (py < 0 || py >= this.height) continue;
          if (level === 15) {
            const x0 = Math.max(0, sx); const x1 = Math.min(this.width, sx + len);
            if (x1 > x0) this.raw.fill(c, py * this.stride + 1 + x0, py * this.stride + 1 + x1);
          } else {
            for (let k = 0; k < len; k += 1) this.put(sx + k, py, c, level);
          }
        }
      }
      if (!item.over) {
        item.x = Math.round(pen); item.advance = advance / 16;
        pen += advance / 16 + spacing;
      }
    }
    return width;
  }
  async png() {
    const crcTable = Picture.crcTable || (Picture.crcTable = Array.from({ length: 256 }, (_, n) => {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      return c >>> 0;
    }));
    const chunk = (type, data) => {
      const out = new Uint8Array(12 + data.length);
      const view = new DataView(out.buffer);
      view.setUint32(0, data.length);
      for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
      out.set(data, 8);
      let crc = 0xffffffff;
      for (let i = 4; i < 8 + data.length; i += 1) crc = crcTable[(crc ^ out[i]) & 0xff] ^ (crc >>> 8);
      view.setUint32(8 + data.length, (crc ^ 0xffffffff) >>> 0);
      return out;
    };
    const header = new Uint8Array(13);
    const hv = new DataView(header.buffer);
    hv.setUint32(0, this.width); hv.setUint32(4, this.height);
    header.set([8, 3, 0, 0, 0], 8);                    // 8-bit, indexed colour
    const plte = new Uint8Array(this.palette.length * 3);
    this.palette.forEach((rgb, i) => plte.set(rgb, i * 3));
    const idat = zlibRuns(this.raw, this.stride);
    const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("PLTE", plte), chunk("IDAT", idat), chunk("IEND", new Uint8Array(0))];
    const png = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) { png.set(part, at); at += part.length; }
    return png;
  }
}

// A zlib stream (what PNG's IDAT holds) of the picture's scanlines, made for flat pictures: one fixed-Huffman deflate
// block whose only matches repeat the pixel to the left (distance 1) or the one above (distance = a row). The runtime's
// own deflate (CompressionStream, level 6) searches far more and took about 8 ms of CPU for one card; this about 2.
const FIXED = (() => {
  const reverse = (code, bits) => { let out = 0; for (let i = 0; i < bits; i += 1) { out = (out << 1) | (code & 1); code >>= 1; } return out; };
  // literal/length symbol -> [bits reversed for LSB-first writing, bit count]
  const lit = new Uint32Array(288); const litBits = new Uint8Array(288);
  for (let s = 0; s < 288; s += 1) {
    const [base, bits, first] = s < 144 ? [0x30, 8, 0] : s < 256 ? [0x190, 9, 144] : s < 280 ? [0, 7, 256] : [0xc0, 8, 280];
    lit[s] = reverse(base + s - first, bits); litBits[s] = bits;
  }
  // match length 3..258 -> symbol, extra bits, extra value
  const lengthBase = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const lengthExtra = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const lenSym = new Uint16Array(259); const lenExtraBits = new Uint8Array(259); const lenExtraVal = new Uint16Array(259);
  for (let len = 3; len <= 258; len += 1) {
    let k = lengthBase.length - 1;
    while (lengthBase[k] > len) k -= 1;
    lenSym[len] = 257 + k; lenExtraBits[len] = lengthExtra[k]; lenExtraVal[len] = len - lengthBase[k];
  }
  const distBase = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const distExtra = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  const distance = (d) => {
    let k = distBase.length - 1;
    while (distBase[k] > d) k -= 1;
    return [reverse(k, 5), distExtra[k], d - distBase[k]];
  };
  return { lit, litBits, lenSym, lenExtraBits, lenExtraVal, distance };
})();
export function zlibRuns(data, stride) {
  const { lit, litBits, lenSym, lenExtraBits, lenExtraVal, distance } = FIXED;
  const out = new Uint8Array(data.length + (data.length >> 3) + 64);
  let at = 2;
  out[0] = 0x78; out[1] = 0x01;                          // zlib header: deflate, 32K window, no dictionary
  let bitbuf = 3; let bitcnt = 3;                        // the last block, fixed Huffman codes
  const [rowCode, rowExtraBits, rowExtra] = distance(stride);
  // each step writes one code: a literal, or a length and its distance (the buffer is emptied to under 8 bits between)
  const n = data.length;
  let i = 0;
  while (i < n) {
    const max = n - i < 258 ? n - i : 258;
    let left = 0; let up = 0;
    if (i > 0) { const c = data[i - 1]; while (left < max && data[i + left] === c) left += 1; }
    // a long run to the left is good enough: the row above isn't compared then
    if (left < 32 && left < max && i >= stride) { const from = i - stride; while (up < max && data[i + up] === data[from + up]) up += 1; }
    let len = 0;
    if (left >= 3 && left >= up) len = left;
    else if (up >= 3) len = up;
    if (len) {
      const sym = lenSym[len];
      bitbuf |= lit[sym] << bitcnt; bitcnt += litBits[sym];
      if (lenExtraBits[len]) { bitbuf |= lenExtraVal[len] << bitcnt; bitcnt += lenExtraBits[len]; }
      while (bitcnt >= 8) { out[at++] = bitbuf & 255; bitbuf >>>= 8; bitcnt -= 8; }
      if (len === left) { bitcnt += 5; }                 // distance 1: code 0, no extra bits
      else {
        bitbuf |= rowCode << bitcnt; bitcnt += 5;
        if (rowExtraBits) { bitbuf |= rowExtra << bitcnt; bitcnt += rowExtraBits; }
      }
      i += len;
    } else {
      const v = data[i];
      bitbuf |= lit[v] << bitcnt; bitcnt += litBits[v];
      i += 1;
    }
    while (bitcnt >= 8) { out[at++] = bitbuf & 255; bitbuf >>>= 8; bitcnt -= 8; }
  }
  bitbuf |= lit[256] << bitcnt; bitcnt += litBits[256];  // end of block
  while (bitcnt > 0) { out[at++] = bitbuf & 255; bitbuf >>>= 8; bitcnt -= 8; }
  let a = 1; let b = 0;                                  // Adler-32 of the data
  for (let start = 0; start < n; start += 5552) {
    const end = Math.min(n, start + 5552);
    for (let k = start; k < end; k += 1) { a += data[k]; b += a; }
    a %= 65521; b %= 65521;
  }
  out[at++] = (b >>> 8) & 255; out[at++] = b & 255; out[at++] = (a >>> 8) & 255; out[at++] = a & 255;
  return out.subarray(0, at);
}
// The card, as mockup 5: the brand and mode over the place, the boss and week; the players with their Avg DPS on the
// left, the ladder's figure, stars and how the run ended on the right. model: {
//   place, ladder ("Score"), figure ("96,200"), boss, slot ("Center"), week ("Week of Nov 18 – Nov 25"), stars,
//   result ("Boss Killed: 1:58"), extra ("Team DPS 140,578"), tag ("Duo" | null), players: [{ name, dps, mark }] }
let backdrop = null;                                     // the background, drawn once per isolate and copied
function background(letters) {
  if (backdrop) {
    const p = new Picture(CARD_WIDTH, CARD_HEIGHT, letters);
    p.raw.set(backdrop.raw); p.palette = backdrop.palette.slice(); p.index = new Map(backdrop.index);
    return p;
  }
  const p = new Picture(CARD_WIDTH, CARD_HEIGHT, letters);
  const W = CARD_WIDTH; const H = CARD_HEIGHT;
  p.fill(0, 0, W, H, COLORS.paper);
  // a soft teal light from the top left and a warm one from the bottom right, in a few flat steps
  const glow = (cx, cy, rgb, outer, inner, steps) => {
    for (let s = 0; s < steps; s += 1) {
      const r = Math.round(outer - ((outer - inner) * s) / (steps - 1));
      const mix = (s + 1) / steps;
      const c = p.color(COLORS.paper.map((v, i) => Math.round(v + (rgb[i] - v) * mix)));
      for (let y = Math.max(0, cy - r); y < Math.min(H, cy + r); y += 2) {
        const dy = Math.min(Math.abs(y - cy), Math.abs(y + 2 - cy));
        const half = Math.sqrt(Math.max(0, r * r - dy * dy));
        p.fill(cx - half, y, half * 2, 2, c);
      }
    }
  };
  glow(0, 0, [22, 62, 54], 760, 220, 12);
  glow(W, H, [48, 41, 23], 560, 200, 9);
  backdrop = { raw: p.raw.slice(), palette: p.palette.slice(), index: new Map(p.index) };
  return p;
}

// The boss's name in full: the title's size (54) when it fits its room, else the next smaller (48, 42, 36) that does; a
// name too long even at 36 is cut there. A two-boss fight ("Alpha Glameep + Alpha Jabster") needs the smaller sizes.
export const CARD_TITLE_FONTS = Object.freeze(["title", "title48", "title42", "title36"]);
// measure(fontName): the name's width in that size (Picture.measure)
export function cardTitleFont(measure, room) {
  return CARD_TITLE_FONTS.find((name) => measure(name) <= room) || CARD_TITLE_FONTS.at(-1);
}

// Where a text's pack letters go on a card (for the tests): [{ char, x (from the text's start), y (from the baseline), advance }]
export async function cardTextLayout(text, fontName, letters) {
  const p = new Picture(CARD_WIDTH, 200, await atlas(letters));
  p.extra = letters.extra || null; p.allFonts = Boolean(letters.allFonts); p.trace = [];
  p.text(text, 0, 100, fontName, COLORS.ink);
  return p.trace;
}

export async function drawPlacementCard(model, letters) {
  const p = background(await atlas(letters));
  p.extra = letters.extra || null;                       // letters from the script packs: code point -> glyph
  p.allFonts = Boolean(letters.allFonts);
  const W = CARD_WIDTH;
  const PAD = 64;
  // top: brand and mode
  const brandWidth = p.text("Anii", PAD, 104, "title", COLORS.ink);
  p.text("Logs", PAD + brandWidth + 2, 104, "title", COLORS.mint);
  const badges = [[model.mode || "HOLO-BATTLE INTERLINK", COLORS.soft]];
  if (model.tag) badges.unshift([String(model.tag).toUpperCase(), COLORS.gold]);
  let right = W - PAD;
  for (const [label, rgb] of badges) {
    const w = p.measure(label, "label", 2) + 44;
    p.pill(right - w, 62, w, 50, rgb, COLORS.paper, 3);
    p.text(label, right - w / 2, 95, "label", rgb === COLORS.soft ? COLORS.ink : rgb, { align: "center", spacing: 2 });
    right -= w + 14;
  }
  // the place, the boss, and which board
  const placeColor = model.place === 1 ? COLORS.gold : model.place === 2 ? COLORS.silver : model.place === 3 ? COLORS.bronze : COLORS.soft;
  const placeWidth = p.text(`#${model.place}`, PAD - 6, 278, "place", placeColor);
  const textLeft = PAD + placeWidth + 34;
  const title = model.boss || "Interlink boss";
  const titleFont = cardTitleFont((name) => p.measure(title, name), W - PAD - textLeft);
  p.text(title, textLeft, 214, titleFont, COLORS.ink, { max: W - PAD - textLeft });
  p.text([model.slot, model.week].filter(Boolean).join(" · "), textLeft, 260, "small", COLORS.soft, { max: W - PAD - textLeft });
  p.text(model.ranked || `ranked by ${model.ladder}`, textLeft, 296, "small", COLORS.soft, { max: W - PAD - textLeft });
  // the players and their Avg DPS
  const players = (model.players || []).slice(0, 4);
  const listTop = 372;
  p.fill(PAD, listTop - 22, 520, 2, COLORS.line);
  p.text(model.listLabel || "AVG DPS", PAD, listTop + 12, "label", COLORS.soft, { spacing: 2 });
  players.forEach((player, i) => {
    const y = listTop + 64 + i * 50;
    const top = i === 0 && player.dps;
    if (player.mark) p.round(PAD - 18, y - 30, 6, 34, 3, COLORS.mint);
    // a bot: a small "AI" pill after its name (the name gives way to it when long)
    const ai = model.aiLabel || "AI";
    const pill = player.ai ? p.measure(ai, "label", 2) + 22 : 0;
    const nameWidth = p.text(player.name, PAD, y, "body", player.ai ? COLORS.soft : COLORS.ink, { max: 360 - (pill ? pill + 12 : 0) });
    if (pill) {
      const x = PAD + Math.min(nameWidth, 360 - pill - 12) + 12;
      p.pill(x, y - 29, pill, 32, COLORS.soft, COLORS.paper, 2);
      p.text(ai, x + pill / 2, y - 6, "label", COLORS.soft, { align: "center", spacing: 2 });
    }
    p.text(player.dps || "–", PAD + 520, y, "body", top ? COLORS.gold : player.dps ? COLORS.ink : COLORS.soft, { align: "right" });
  });
  // the ladder's figure, the stars and how it ended
  p.text(model.figure, W - PAD, 468, "figure", COLORS.mint, { align: "right" });
  // "★ 40 · Boss Killed: 1:58", the star in gold
  const starLine = [model.stars != null ? String(model.stars) : null, model.result].filter(Boolean).join(" · ");
  if (starLine) {
    const lineWidth = p.text(starLine, W - PAD, 524, "body", COLORS.ink, { align: "right", max: 520 });
    if (model.stars != null) p.text("★", W - PAD - Math.min(lineWidth, 520) - 10, 524, "body", COLORS.gold, { align: "right" });
  }
  if (model.extra) p.text(model.extra, W - PAD, 566, "small", COLORS.soft, { align: "right", max: 560 });
  return p.png();
}

// ---------------------------------------------------------------- pictures on the cards (Aniimo art, map art)
// A PNG read back into pixels: 8-bit greyscale, RGB, palette, grey+alpha or RGBA, not interlaced (what the content
// release's icons and the map bases of scripts/build-map-card-bases.mjs are). Returns { width, height, rgba }; a
// palette picture gives { width, height, palette: [[r, g, b]...], indices } instead (one byte a pixel), so a picture
// already cut to a few colours keeps them (and costs no more than its bytes). Throws on anything else. options: inflate (bytes -> bytes; default the runtime's
// DecompressionStream) and maxPixels (default 4096 x 4096).
const PNG_CHANNELS = Object.freeze({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 });
// A map card's picture that shows only a part of its map says which in a text chunk (scripts/build-map-card-bases.mjs):
// "map-part\0x0 y0 x1 y1", as shares of the map's width and height. Null for anything else.
export const MAP_PART_KEY = "map-part";
function mapPart(text) {
  const [key, value] = text.split("\0");
  if (key !== MAP_PART_KEY || !/^\d\.\d+( \d\.\d+){3}$/u.test(value || "")) return null;
  const [x0, y0, x1, y1] = value.split(" ").map(Number);
  return x0 < x1 && y0 < y1 && x1 <= 1 && y1 <= 1 ? [x0, y0, x1, y1] : null;
}
export async function decodePng(bytes, { inflate = null, maxPixels = 4096 * 4096 } = {}) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (data.length < 33 || signature.some((byte, i) => data[i] !== byte)) throw new Error("Not a PNG picture.");
  let at = 8; let header = null; let palette = null; let alpha = null; let part = null; const parts = [];
  while (at + 8 <= data.length) {
    const length = view.getUint32(at); const type = String.fromCharCode(...data.subarray(at + 4, at + 8));
    const body = data.subarray(at + 8, at + 8 + length);
    if (body.length !== length) throw new Error("A PNG chunk is cut short.");
    if (type === "IHDR") header = { width: view.getUint32(at + 8), height: view.getUint32(at + 12), depth: body[8], type: body[9], interlace: body[12] };
    else if (type === "PLTE") palette = body;
    else if (type === "tRNS") alpha = body;
    else if (type === "tEXt") part = mapPart(String.fromCharCode(...body.subarray(0, 100))) || part;
    else if (type === "IDAT") parts.push(body);
    else if (type === "IEND") break;
    at += 12 + length;
  }
  const channels = header ? PNG_CHANNELS[header.type] : undefined;
  if (!header || header.depth !== 8 || !channels || header.interlace) throw new Error("Only 8-bit, not interlaced PNG pictures are read.");
  const { width, height } = header;
  if (!width || !height || width * height > maxPixels) throw new Error("The PNG picture is too large.");
  const packed = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { packed.set(part, offset); offset += part.length; }
  const raw = inflate ? await inflate(packed)
    : new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
  const stride = width * channels;
  if (raw.length < (stride + 1) * height) throw new Error("The PNG picture's data is cut short.");
  const pixels = new Uint8Array(stride * height);
  const zero = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {                 // undo each row's filter
    const filter = raw[y * (stride + 1)]; const from = y * (stride + 1) + 1; const to = y * stride;
    const line = raw.subarray(from, from + stride); const out = pixels.subarray(to, to + stride);
    const above = y ? pixels.subarray(to - stride, to) : zero;
    const c = channels;
    if (filter === 0) out.set(line);
    else if (filter === 1) {
      for (let x = 0; x < c; x += 1) out[x] = line[x];
      for (let x = c; x < stride; x += 1) out[x] = line[x] + out[x - c];
    } else if (filter === 2) {
      for (let x = 0; x < stride; x += 1) out[x] = line[x] + above[x];
    } else if (filter === 3) {
      for (let x = 0; x < c; x += 1) out[x] = line[x] + (above[x] >> 1);
      for (let x = c; x < stride; x += 1) out[x] = line[x] + ((out[x - c] + above[x]) >> 1);
    } else if (filter === 4) {
      for (let x = 0; x < c; x += 1) out[x] = line[x] + above[x];
      for (let x = c; x < stride; x += 1) {
        const left = out[x - c]; const up = above[x]; const corner = above[x - c];
        const pa = Math.abs(up - corner); const pb = Math.abs(left - corner); const pc = Math.abs(left + up - 2 * corner);
        out[x] = line[x] + (pa <= pb && pa <= pc ? left : pb <= pc ? up : corner);
      }
    } else throw new Error("The PNG picture has an unknown row filter.");
  }
  if (header.type === 3 && palette) {                  // a palette picture: its colours and indices (no rgba)
    const colours = Array.from({ length: palette.length / 3 }, (_, i) => [palette[i * 3], palette[i * 3 + 1], palette[i * 3 + 2]]);
    return { width, height, palette: colours, indices: pixels, alpha, part };
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, o = 0; i < pixels.length; i += channels, o += 4) {
    if (header.type === 3) {
      const c = pixels[i];
      rgba[o] = palette?.[c * 3] ?? 0; rgba[o + 1] = palette?.[c * 3 + 1] ?? 0; rgba[o + 2] = palette?.[c * 3 + 2] ?? 0;
      rgba[o + 3] = alpha && c < alpha.length ? alpha[c] : 255;
    } else if (channels <= 2) {
      rgba[o] = rgba[o + 1] = rgba[o + 2] = pixels[i]; rgba[o + 3] = channels === 2 ? pixels[i + 1] : 255;
    } else {
      rgba[o] = pixels[i]; rgba[o + 1] = pixels[i + 1]; rgba[o + 2] = pixels[i + 2]; rgba[o + 3] = channels === 4 ? pixels[i + 3] : 255;
    }
  }
  return { width, height, rgba };
}

// The colours a picture is drawn in (the card holds 256): median cut over 5-bit colour boxes, weighted by how many
// pixels have each. colours: a Uint32Array of 32768 counts, by (r >> 3) << 10 | (g >> 3) << 5 | b >> 3. Returns the
// boxes' mean colours, at most `count` of them.
export function medianCut(colours, count) {
  let boxes = [];
  const keys = [];
  for (let key = 0; key < 32768; key += 1) if (colours[key]) keys.push(key);
  if (!keys.length) return [];
  const channel = (key, c) => (c === 0 ? key >> 10 : c === 1 ? (key >> 5) & 31 : key & 31);
  const describe = (list) => {
    const lo = [31, 31, 31]; const hi = [0, 0, 0]; let weight = 0;
    for (const key of list) {
      weight += colours[key];
      for (let c = 0; c < 3; c += 1) { const v = channel(key, c); if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
    }
    const spans = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    const widest = spans.indexOf(Math.max(...spans));
    return { list, weight, widest, span: spans[widest] };
  };
  boxes.push(describe(keys));
  while (boxes.length < count) {
    // split the box with the most weight that can still be split (by its widest channel, at its weighted median)
    let pick = -1; let best = -1;
    boxes.forEach((box, i) => { const score = box.span ? box.weight * box.span : -1; if (score > best) { best = score; pick = i; } });
    if (pick < 0) break;
    const box = boxes[pick];
    const sorted = box.list.slice().sort((a, b) => channel(a, box.widest) - channel(b, box.widest));
    let half = 0; let cut = 0;
    while (cut < sorted.length - 1 && half + colours[sorted[cut]] <= box.weight / 2) { half += colours[sorted[cut]]; cut += 1; }
    cut = Math.max(1, cut);
    boxes = [...boxes.slice(0, pick), describe(sorted.slice(0, cut)), describe(sorted.slice(cut)), ...boxes.slice(pick + 1)];
  }
  return boxes.map(({ list, weight }) => {
    const sum = [0, 0, 0];
    for (const key of list) for (let c = 0; c < 3; c += 1) sum[c] += ((channel(key, c) << 3) | 4) * colours[key];
    return sum.map((value) => Math.round(value / weight));
  });
}

// Puts a picture (rgba, width x height) into the card at x, y, scaled to w x h, over the flat colour `under` (what the
// card shows there), in at most `count` colours of its own. The colours are worked out at the picture's own size and
// the result is scaled by repeating pixels: a link preview shows the card at about a third of its size, where that
// can't be told from smooth scaling, at a quarter of the work (the API has about 10 ms a request).
function placeArt(p, art, x, y, w, h, under, count) {
  const { width: sw, height: sh, rgba } = art;
  const keys = new Int32Array(sw * sh).fill(-1);        // each source pixel's 5-bit colour box over `under`
  const colours = new Uint32Array(32768);
  const [ur, ug, ub] = under;
  for (let i = 0, o = 0; o < keys.length; i += 4, o += 1) {
    const alpha = rgba[i + 3];
    if (alpha < 6) continue;
    const a = alpha / 255; const rest = 1 - a;
    const key = (((rgba[i] * a + ur * rest) >> 3) << 10) | (((rgba[i + 1] * a + ug * rest) >> 3) << 5) | ((rgba[i + 2] * a + ub * rest) >> 3);
    keys[o] = key;
    colours[key] += 1;
  }
  const palette = medianCut(colours, count).map((rgb) => p.color(rgb));
  const nearest = new Int16Array(32768).fill(-1);
  for (let key = 0; key < 32768; key += 1) {            // each box used: its nearest colour of the picture's own
    if (!colours[key]) continue;
    const r = ((key >> 10) << 3) | 4; const g = (((key >> 5) & 31) << 3) | 4; const b = ((key & 31) << 3) | 4;
    let best = Infinity; let pick = 0;
    for (const index of palette) {
      const c = p.palette[index];
      const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
      if (d < best) { best = d; pick = index; }
    }
    nearest[key] = pick;
  }
  const cols = new Int32Array(w);
  for (let tx = 0; tx < w; tx += 1) cols[tx] = Math.min(sw - 1, Math.floor(((tx + 0.5) * sw) / w));
  for (let ty = 0; ty < h; ty += 1) {
    const py = y + ty;
    if (py < 0 || py >= p.height) continue;
    const row = Math.min(sh - 1, Math.floor(((ty + 0.5) * sh) / h)) * sw;
    for (let tx = 0; tx < w; tx += 1) {
      const key = keys[row + cols[tx]]; const px = x + tx;
      if (key >= 0 && px >= 0 && px < p.width) p.raw[py * p.stride + 1 + px] = nearest[key];
    }
  }
}

// A palette picture (the map bases) copied in as it is: its colours become the card's, each pixel a scale x scale
// square, at x, y. A row is drawn once and copied for the rest of its square.
function placeIndexed(p, art, x, y, scale = 1) {
  const map = art.palette.map((rgb) => p.color(rgb));
  for (let row = 0; row < art.height; row += 1) {
    const py = y + row * scale;
    if (py < 0 || py + scale > p.height) continue;
    const start = py * p.stride + 1;
    for (let col = 0; col < art.width; col += 1) {
      const px = x + col * scale;
      if (px < 0 || px + scale > p.width) continue;
      const c = map[art.indices[row * art.width + col]] ?? 0;
      for (let k = 0; k < scale; k += 1) p.raw[start + px + k] = c;
    }
    for (let k = 1; k < scale; k += 1) p.raw.copyWithin(start + k * p.stride + x, start + x, start + x + art.width * scale);
  }
}

// The card's letters lack a few marks game text uses: long dashes, curly quotes and the ellipsis become their plain kin
export const cardText = (value) => String(value ?? "").replace(/[—―]/gu, "–").replace(/[‘’ʼ]/gu, "'").replace(/[“”]/gu, '"')
  .replace(/…/gu, "...").replace(/\s+/gu, " ").trim();
// words laid out in lines at most `width` wide; the last line ends "..." when there was more. Thai, Chinese and Japanese
// write words without spaces: theirs are found by Intl.Segmenter (a space stays with the word after it) and lines join
// them without one.
const UNSPACED = /[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/u;
function wrapLines(p, text, font, width, lines) {
  const plain = cardText(text);
  const unspaced = UNSPACED.test(plain) && typeof Intl.Segmenter === "function";
  let words;
  if (unspaced) {
    words = [];
    let space = "";
    for (const { segment } of new Intl.Segmenter(undefined, { granularity: "word" }).segment(plain)) {
      if (!segment.trim()) { space = " "; continue; }
      words.push(`${words.length ? space : ""}${segment}`); space = "";
    }
  } else {
    words = plain.split(" ").filter(Boolean);
  }
  const join = (left, right) => (unspaced ? `${left}${right}` : `${left} ${right}`);
  const out = [];
  let line = "";
  for (let i = 0; i < words.length; i += 1) {
    const next = line ? join(line, words[i]) : words[i].trimStart();
    if (p.measure(next, font) <= width || !line) { line = next; continue; }
    out.push(line); line = words[i].trimStart();
    if (out.length === lines) { line = ""; out[lines - 1] = words.slice(i).reduce(join, out[lines - 1]); break; }
  }
  if (line) out.push(line);
  return out.slice(0, lines);
}
const hexRgb = (hex) => (/^#[0-9a-f]{6}$/iu.test(String(hex || "")) ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) : null);
// a colour lifted towards white until it reads on the dark card
function readable(rgb) {
  const light = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  let c = rgb.slice();
  for (let i = 0; i < 6 && light(c) < 120; i += 1) c = c.map((v) => Math.round(v + (255 - v) * 0.22));
  return c;
}
function brand(p) {
  const width = p.text("Anii", 64, 104, "title", COLORS.ink);
  p.text("Logs", 64 + width + 2, 104, "title", COLORS.mint);
}
// a pill on the top line, right-aligned at `right`; returns its left edge
function topPill(p, label, right, rgb) {
  const w = p.measure(label, "label", 2) + 44;
  p.pill(right - w, 62, w, 50, rgb, COLORS.paper, 3);
  p.text(label, right - w / 2, 95, "label", rgb === COLORS.soft ? COLORS.ink : rgb, { align: "center", spacing: 2 });
  return right - w;
}

// An Aniimo's card: its art on the left, the name, form, elements and role, a few facts and the Aniilog's own words on
// the right. model: { name, form ("Highland Form"), number ("#001"), elements: [{ label, color: "#e03d3d" }], role,
// facts: ["0.9 m · 12 kg"], description }; art: a decoded picture ({ width, height, rgba }) or null.
export async function drawAniimoCard(model, letters, art = null) {
  const p = background(await atlas(letters));
  p.extra = letters.extra || null;
  p.allFonts = Boolean(letters.allFonts);
  const W = CARD_WIDTH; const PAD = 64;
  brand(p);
  const number = String(model.number || "").replace(/[^0-9]/gu, "");
  topPill(p, model.aniilog || (number ? `ANIILOG ${number}` : "ANIILOG"), W - PAD, COLORS.soft);
  // the art, in a panel
  const box = { x: PAD, y: 150, size: 416 };
  p.round(box.x, box.y, box.size, box.size, 32, COLORS.line);
  p.round(box.x + 2, box.y + 2, box.size - 4, box.size - 4, 30, COLORS.panel);
  const firstColor = readable(hexRgb(model.elements?.[0]?.color) || COLORS.mint);
  if (art) {
    const room = box.size - 40;
    const scale = Math.min(room / art.width, room / art.height);
    const w = Math.round(art.width * scale); const h = Math.round(art.height * scale);
    placeArt(p, art, box.x + Math.round((box.size - w) / 2), box.y + Math.round((box.size - h) / 2), w, h, COLORS.panel, 150);
  } else {                                               // no art in the release: the name's first letter
    const letter = [...cardText(model.name || "?")][0] || "?";
    p.round(box.x + 128, box.y + 128, 160, 160, 80, firstColor);
    p.round(box.x + 134, box.y + 134, 148, 148, 74, COLORS.panel);
    p.text(letter.toUpperCase(), box.x + box.size / 2, box.y + box.size / 2 + 19, "title", firstColor, { align: "center" });
  }
  // the name and form
  const left = box.x + box.size + 48; const room = W - PAD - left;
  const name = cardText(model.name || "Aniimo");
  p.text(name, left, 214, cardTitleFont((font) => p.measure(name, font), room), COLORS.ink, { max: room });
  if (model.form) p.text(cardText(model.form), left, 262, "body", COLORS.soft, { max: room });
  // elements and role as pills
  let x = left;
  const pills = [...(model.elements || []).map((element) => [cardText(element.label).toUpperCase(), readable(hexRgb(element.color) || COLORS.soft)]),
    ...(model.role ? [[cardText(model.role).toUpperCase(), COLORS.soft]] : [])];
  for (const [label, rgb] of pills) {
    const w = p.measure(label, "label", 2) + 40;
    if (x + w > W - PAD) break;
    p.pill(x, 292, w, 46, rgb, COLORS.paper, 3);
    p.text(label, x + w / 2, 323, "label", rgb === COLORS.soft ? COLORS.ink : rgb, { align: "center", spacing: 2 });
    x += w + 12;
  }
  // facts, then the Aniilog's description
  let y = 390;
  for (const fact of (model.facts || []).slice(0, 2)) {
    p.text(cardText(fact), left, y, "small", COLORS.soft, { max: room });
    y += 38;
  }
  p.fill(left, y - 14, room, 2, COLORS.line);
  y += 30;
  for (const line of wrapLines(p, model.description || "", "small", room, Math.max(1, Math.floor((582 - y) / 36) + 1))) {
    p.text(line, left, y, "small", COLORS.ink, { max: room });
    y += 36;
  }
  return p.png();
}

// The map card's picture room. The map bases (scripts/build-map-card-bases.mjs) are made at half its size and drawn
// doubled: a link preview shows the card at about a third of its size, so nothing is lost there, and a doubled picture
// costs the API a quarter of the work to draw and about half to pack (every second row repeats the one above).
export const MAP_CARD_BOX = Object.freeze({ x: 456, y: 56, width: 680, height: 518 });
export const MAP_BASE_SCALE = 2;
// A map pin link's card: how many pins and on which map on the left, the map with the pins on it on the right.
// model: { count, map ("Breezy Plains"), world ("Idyll"), kinds (how many kinds of pin), aspect (map width / height),
// points: [x0, y0, x1, y1, ...] each 0..9999 across the map }; base: the map's decoded palette picture (of the whole
// map, or of base.part of it), or null (a plain plate in the map's shape then).
export async function drawMapCard(model, letters, base = null) {
  const p = background(await atlas(letters));
  p.extra = letters.extra || null;
  p.allFonts = Boolean(letters.allFonts);
  const PAD = 64; const BOX = MAP_CARD_BOX;
  brand(p);
  // the map, or a plate in its shape
  let area; let part = [0, 0, 1, 1];
  const S = MAP_BASE_SCALE;
  if (base?.indices && base.width * S <= BOX.width && base.height * S <= BOX.height) {
    const w = base.width * S; const h = base.height * S;
    area = { x: BOX.x + Math.round((BOX.width - w) / 2), y: BOX.y + Math.round((BOX.height - h) / 2), w, h };
    p.fill(area.x - 2, area.y - 2, area.w + 4, area.h + 4, COLORS.line);
    placeIndexed(p, base, area.x, area.y, S);
    part = base.part || part;
  } else {
    const aspect = Number(model.aspect) > 0 ? Number(model.aspect) : BOX.width / BOX.height;
    const w = Math.round(Math.min(BOX.width, BOX.height * aspect)); const h = Math.round(Math.min(BOX.height, BOX.width / aspect));
    area = { x: BOX.x + Math.round((BOX.width - w) / 2), y: BOX.y + Math.round((BOX.height - h) / 2), w, h };
    p.round(area.x - 2, area.y - 2, area.w + 4, area.h + 4, 18, COLORS.line);
    p.round(area.x, area.y, area.w, area.h, 16, COLORS.panel);
    for (let gx = 1; gx < 8; gx += 1) p.fill(area.x + Math.round((area.w * gx) / 8), area.y + 12, 1, area.h - 24, COLORS.line);
    for (let gy = 1; gy < 6; gy += 1) p.fill(area.x + 12, area.y + Math.round((area.h * gy) / 6), area.w - 24, 1, COLORS.line);
  }
  // the pins: a gold dot with a dark ring, smaller when there are many
  const points = Array.isArray(model.points) ? model.points : [];
  const dots = points.length / 2;
  const r = dots > 600 ? 3 : dots > 150 ? 4 : dots > 40 ? 6 : 8;
  const ring = p.color(COLORS.paper); const dot = p.color(COLORS.gold);
  // a disc as [dx, dy, coverage 1..15] once, then stamped at every pin
  const disc = (radius) => {
    const out = [];
    for (let dy = -radius - 1; dy <= radius; dy += 1) {
      for (let dx = -radius - 1; dx <= radius; dx += 1) {
        const level = Math.round(Math.max(0, Math.min(1, radius + 0.5 - Math.hypot(dx + 0.5, dy + 0.5))) * 15);
        if (level) out.push(dx, dy, level);
      }
    }
    return out;
  };
  const centres = [];
  for (let i = 0; i + 1 < points.length; i += 2) {
    const px = Number(points[i]); const py = Number(points[i + 1]);
    if (!(px >= 0 && px <= 9999 && py >= 0 && py <= 9999)) continue;
    const across = (value, from, to) => Math.max(0, Math.min(1, (value / 9999 - from) / (to - from)));   // one outside the part: at its edge
    centres.push(area.x + Math.round(across(px, part[0], part[2]) * (area.w - 1)), area.y + Math.round(across(py, part[1], part[3]) * (area.h - 1)));
  }
  for (const [stamp, colour] of [[disc(r + 2), ring], [disc(r), dot]]) {
    for (let i = 0; i < centres.length; i += 2) {
      for (let k = 0; k < stamp.length; k += 3) p.put(centres[i] + stamp[k], centres[i + 1] + stamp[k + 1], colour, stamp[k + 2]);
    }
  }
  // the count, the map's name and where it is
  const room = BOX.x - PAD - 40;
  const max = Math.max(room, area.x - PAD - 24);           // what a line too long for the room is cut to: a narrow map leaves more
  const count = Math.max(0, Math.floor(Number(model.count) || 0));
  // words: a card in another language brings its own ({ count, pinsOn, kinds, map, interactive }); else the English
  const words = model.words || null;
  p.text(words?.count || count.toLocaleString("en-US"), PAD - 4, 292, "figure", COLORS.gold, { max: room });
  p.text(words?.pinsOn || (count === 1 ? "PIN ON" : "PINS ON"), PAD, 336, "label", COLORS.soft, { spacing: 2 });
  const mapName = cardText(model.map || words?.map || "the AniiLogs map");
  // the largest title size that shows the whole name on two lines; else three lines at the smallest, cut if need be
  const fits = (name, lines) => wrapLines(p, mapName, name, room, lines).every((line) => p.measure(line, name) <= room);
  const font = CARD_TITLE_FONTS.find((name) => fits(name, 2)) || "title36";
  let y = 396;
  const lineHeight = CARD_FONTS[font].size + 6;
  for (const line of wrapLines(p, mapName, font, room, font === "title36" ? 3 : 2)) {
    p.text(line, PAD, y, font, COLORS.ink, { max });
    y += lineHeight;
  }
  const kinds = model.kinds > 1 ? words?.kinds || `${model.kinds} kinds of pin` : null;
  const where = model.world ? cardText(model.world) : null;
  const detail = [where, kinds].filter(Boolean).join(" · ");
  const interactive = words?.interactive || "Interactive map";
  if (where && kinds && p.measure(detail, "small") > room) {
    // too long for one line ("Operation: Egg Heist · 6 kinds of pin"): a line each, so neither is cut
    const top = Math.max(y - lineHeight + 42, 506);
    [[where, COLORS.soft], [kinds, COLORS.soft], [interactive, COLORS.mint]]
      .forEach(([line, colour], i) => p.text(line, PAD, top + i * 36, "small", colour, { max }));
  } else {
    if (detail) p.text(detail, PAD, Math.max(y + 8, 520), "small", COLORS.soft, { max });
    p.text(interactive, PAD, 566, "small", COLORS.mint, { max });
  }
  return p.png();
}
