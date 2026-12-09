// game-audit: n/a build script; reads a font's tables for the card letter packs, no game data
// What scripts/build-card-script-packs.mjs needs from a TrueType font to draw Thai itself: the letters' outlines (glyf),
// their advances (hmtx), which glyph each code point is (cmap), where marks sit on letters and on other marks (GPOS
// mark-to-base and mark-to-mark anchors, the font's own) and the letters' other shapes (GSUB single substitutions,
// e.g. ญ without its tail over a below vowel). Read as data only; the font is never run or kept.

export function readFont(buf) {
  const u16 = (o) => buf.readUInt16BE(o); const i16 = (o) => buf.readInt16BE(o); const u32 = (o) => buf.readUInt32BE(o);
  const tables = new Map();
  for (let i = 0; i < u16(4); i += 1) { const at = 12 + i * 16; tables.set(buf.toString("latin1", at, at + 4), u32(at + 8)); }
  const need = (tag) => { if (!tables.has(tag)) throw new Error(`the font has no ${tag} table`); return tables.get(tag); };
  const head = need("head"); const unitsPerEm = u16(head + 18); const longLoca = i16(head + 50) === 1;
  const glyphCount = u16(need("maxp") + 4);
  const hhea = need("hhea"); const longMetrics = u16(hhea + 34); const hmtx = need("hmtx");
  const advance = (gid) => u16(hmtx + Math.min(gid, longMetrics - 1) * 4);
  const loca = need("loca"); const glyf = need("glyf");
  const glyphAt = (gid) => (longLoca ? [u32(loca + gid * 4), u32(loca + gid * 4 + 4)] : [u16(loca + gid * 2) * 2, u16(loca + gid * 2 + 2) * 2]);

  // cmap: code point -> glyph (formats 4 and 12, Windows Unicode)
  const cmap = new Map();
  const cm = need("cmap");
  for (let i = 0; i < u16(cm + 2); i += 1) {
    const platform = u16(cm + 4 + i * 8); const encoding = u16(cm + 6 + i * 8);
    if (platform !== 3 || (encoding !== 1 && encoding !== 10)) continue;
    const at = cm + u32(cm + 8 + i * 8);
    if (u16(at) === 4) {
      const segs = u16(at + 6) / 2;
      for (let s = 0; s < segs; s += 1) {
        const end = u16(at + 14 + s * 2); const start = u16(at + 16 + segs * 2 + s * 2);
        const delta = i16(at + 16 + segs * 4 + s * 2); const rangeAt = at + 16 + segs * 6 + s * 2; const range = u16(rangeAt);
        for (let c = start; c <= end && c !== 0xffff; c += 1) {
          let g = range ? u16(rangeAt + range + (c - start) * 2) : (c + delta) & 0xffff;
          if (range && g) g = (g + delta) & 0xffff;
          if (g) cmap.set(c, g);
        }
      }
    } else if (u16(at) === 12) {
      for (let g = 0; g < u32(at + 12); g += 1) {
        const start = u32(at + 16 + g * 12); const end = u32(at + 20 + g * 12); const first = u32(at + 24 + g * 12);
        for (let c = start; c <= end; c += 1) if (first + c - start) cmap.set(c, first + c - start);
      }
    }
  }

  // a glyph's contours in font units: [[{ x, y, on }]]; composites are put together
  function contours(gid, depth = 0) {
    const [from, to] = glyphAt(gid);
    if (to <= from || depth > 8) return [];
    const at = glyf + from; const count = i16(at);
    if (count >= 0) {
      const ends = []; for (let i = 0; i < count; i += 1) ends.push(u16(at + 10 + i * 2));
      const points = count ? ends[count - 1] + 1 : 0;
      let p = at + 10 + count * 2; p += 2 + u16(p);
      const flags = [];
      while (flags.length < points) { const f = buf[p++]; flags.push(f); if (f & 8) { let r = buf[p++]; while (r--) flags.push(f); } }
      const xs = []; let x = 0;
      for (const f of flags) { if (f & 2) { const d = buf[p++]; x += f & 16 ? d : -d; } else if (!(f & 16)) { x += i16(p); p += 2; } xs.push(x); }
      const ys = []; let y = 0;
      for (const f of flags) { if (f & 4) { const d = buf[p++]; y += f & 32 ? d : -d; } else if (!(f & 32)) { y += i16(p); p += 2; } ys.push(y); }
      const out = []; let start = 0;
      for (const end of ends) { out.push(xs.slice(start, end + 1).map((px, k) => ({ x: px, y: ys[start + k], on: Boolean(flags[start + k] & 1) }))); start = end + 1; }
      return out;
    }
    const out = []; let p = at + 10; let more = true;
    while (more) {
      const flags = u16(p); const part = u16(p + 2); p += 4;
      let dx; let dy;
      if (flags & 1) { dx = i16(p); dy = i16(p + 2); p += 4; } else { dx = buf.readInt8(p); dy = buf.readInt8(p + 1); p += 2; }
      let [a, b, c, d] = [1, 0, 0, 1];
      const f2 = (o) => i16(o) / 16384;
      if (flags & 8) { a = d = f2(p); p += 2; } else if (flags & 0x40) { a = f2(p); d = f2(p + 2); p += 4; } else if (flags & 0x80) { a = f2(p); b = f2(p + 2); c = f2(p + 4); d = f2(p + 6); p += 8; }
      if (!(flags & 2)) throw new Error("composite glyphs placed by points aren't read");
      for (const contour of contours(part, depth + 1)) out.push(contour.map((q) => ({ x: a * q.x + c * q.y + dx, y: b * q.x + d * q.y + dy, on: q.on })));
      more = Boolean(flags & 0x20);
    }
    return out;
  }

  // GSUB/GPOS: the lookups the script's features use (default language), extensions opened
  function lookupsFor(tag, script, features) {
    if (!tables.has(tag)) return [];
    const base = tables.get(tag);
    const sl = base + u16(base + 4); const fl = base + u16(base + 6); const ll = base + u16(base + 8);
    let sys = null;
    for (let i = 0; i < u16(sl); i += 1) {
      if (buf.toString("latin1", sl + 2 + i * 6, sl + 6 + i * 6) !== script) continue;
      const s = sl + u16(sl + 6 + i * 6); if (u16(s)) sys = s + u16(s);
    }
    if (!sys) return [];
    const wanted = new Set();
    for (let k = 0; k < u16(sys + 4); k += 1) {
      const fi = u16(sys + 6 + k * 2); const r = fl + 2 + fi * 6;
      if (!features.includes(buf.toString("latin1", r, r + 4))) continue;
      const f = fl + u16(r + 4); for (let j = 0; j < u16(f + 2); j += 1) wanted.add(u16(f + 4 + j * 2));
    }
    return [...wanted].sort((a, b) => a - b).map((index) => {
      const L = ll + u16(ll + 2 + index * 2); const type = u16(L);
      const subs = [];
      for (let k = 0; k < u16(L + 4); k += 1) {
        let s = L + u16(L + 6 + k * 2); let t = type;
        if ((tag === "GPOS" && type === 9) || (tag === "GSUB" && type === 7)) { t = u16(s + 2); s += u32(s + 4); }
        subs.push({ type: t, at: s });
      }
      return { index, type, flag: u16(L + 2), subs };
    });
  }
  function coverage(at) {
    const list = [];
    if (u16(at) === 1) for (let i = 0; i < u16(at + 2); i += 1) list.push(u16(at + 4 + i * 2));
    else for (let r = 0; r < u16(at + 2); r += 1) { const s = u16(at + 4 + r * 6); const e = u16(at + 6 + r * 6); for (let g = s; g <= e; g += 1) list.push(g); }
    return list;
  }
  const anchor = (at) => [i16(at + 2), i16(at + 4)];

  // where marks sit: per lookup ("kind"), each mark's anchor and class, each base's and each mark's (for marks on
  // marks) anchor per class. { kinds: [{ type: "base" | "mark", marks: Map gid -> [class, x, y], bases: Map gid -> [[x, y] | null] }] }
  function markAnchors(script, features = ["mark", "mkmk", "abvm", "blwm"]) {
    const kinds = [];
    for (const lookup of lookupsFor("GPOS", script, features)) {
      for (const sub of lookup.subs) {
        if (sub.type !== 4 && sub.type !== 6) continue;
        const s = sub.at; const classes = u16(s + 6);
        const markCov = coverage(s + u16(s + 2)); const baseCov = coverage(s + u16(s + 4));
        const ma = s + u16(s + 8); const ba = s + u16(s + 10);
        const marks = new Map();
        markCov.forEach((gid, i) => { const rec = ma + 2 + i * 4; marks.set(gid, [u16(rec), ...anchor(ma + u16(rec + 2))]); });
        const bases = new Map();
        baseCov.forEach((gid, i) => {
          const row = ba + 2 + i * classes * 2;
          bases.set(gid, Array.from({ length: classes }, (_, c) => (u16(row + c * 2) ? anchor(ba + u16(row + c * 2)) : null)));
        });
        kinds.push({ type: sub.type === 4 ? "base" : "mark", lookup: lookup.index, marks, bases });
      }
    }
    return kinds;
  }
  // a glyph's other shapes by single substitution (GSUB type 1, also inside contextual lookups): gid -> Set of gids
  function singleSubstitutions(script, features = ["ccmp", "locl", "blwf", "blws", "abvs", "psts", "pres", "rlig", "clig", "calt", "liga"]) {
    const out = new Map();
    const add = (from, to) => { if (from === to) return; if (!out.has(from)) out.set(from, new Set()); out.get(from).add(to); };
    const ll = tables.get("GSUB") && tables.get("GSUB") + u16(tables.get("GSUB") + 8);
    const read = (lookup) => {
      for (const sub of lookup.subs) {
        if (sub.type !== 1) continue;
        const s = sub.at; const cov = coverage(s + u16(s + 2));
        if (u16(s) === 1) { const d = i16(s + 4); for (const g of cov) add(g, (g + d) & 0xffff); }
        else cov.forEach((g, i) => add(g, u16(s + 6 + i * 2)));
      }
    };
    const used = lookupsFor("GSUB", script, features);
    for (const lookup of used) read(lookup);
    // the single substitutions contextual lookups call (chained context, format 3)
    for (const lookup of used) {
      for (const sub of lookup.subs) {
        if (sub.type !== 6 || u16(sub.at) !== 3) continue;
        const s = sub.at; let p = s + 2;
        const back = u16(p); p += 2 + back * 2; const input = u16(p); p += 2 + input * 2; const ahead = u16(p); p += 2 + ahead * 2;
        for (let k = 0; k < u16(p); k += 1) {
          const index = u16(p + 4 + k * 4); const L = ll + u16(ll + 2 + index * 2);
          const subs = []; for (let j = 0; j < u16(L + 4); j += 1) { let at = L + u16(L + 6 + j * 2); let t = u16(L); if (t === 7) { t = u16(at + 2); at += u32(at + 4); } subs.push({ type: t, at }); }
          read({ subs });
        }
      }
    }
    return out;
  }
  // a glyph's lowest point (font units), for telling a letter's tail-less shape
  function yMin(gid) { const [from, to] = glyphAt(gid); return to > from ? i16(glyf + from + 4) : 0; }
  return { unitsPerEm, glyphCount, cmap, advance, contours, markAnchors, singleSubstitutions, yMin };
}

// A glyph's picture at a pixel size: 4-bit coverage (0-15) from 4x4 samples a pixel, non-zero winding.
// Returns { left, top (from the baseline, up negative), width, height, cells: Uint8Array of 0-15 }.
export function rasterize(contours, scale) {
  const edges = [];
  for (const contour of contours) {
    if (contour.length < 2) continue;
    // the outline's points, implied on-curve points between two off-curve ones added
    const pts = [];
    for (let i = 0; i < contour.length; i += 1) {
      const a = contour[i]; const b = contour[(i + 1) % contour.length];
      pts.push(a);
      if (!a.on && !b.on) pts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true });
    }
    let start = pts.findIndex((q) => q.on);
    if (start < 0) { start = 0; }
    const ring = [...pts.slice(start), ...pts.slice(0, start)];
    const line = (a, b) => edges.push([a.x * scale, -a.y * scale, b.x * scale, -b.y * scale]);
    let prev = ring[0];
    for (let i = 1; i <= ring.length; i += 1) {
      const q = ring[i % ring.length];
      if (q.on) { line(prev, q); prev = q; continue; }
      const end = ring[(i + 1) % ring.length]; i += 1;
      const steps = 8;
      let last = prev;
      for (let k = 1; k <= steps; k += 1) {
        const t = k / steps; const m = 1 - t;
        const next = { x: m * m * prev.x + 2 * m * t * q.x + t * t * end.x, y: m * m * prev.y + 2 * m * t * q.y + t * t * end.y };
        line(last, next); last = next;
      }
      prev = end;
    }
  }
  if (!edges.length) return { left: 0, top: 0, width: 0, height: 0, cells: new Uint8Array(0) };
  const x0 = Math.floor(Math.min(...edges.flatMap((e) => [e[0], e[2]]))); const x1 = Math.ceil(Math.max(...edges.flatMap((e) => [e[0], e[2]])));
  const y0 = Math.floor(Math.min(...edges.flatMap((e) => [e[1], e[3]]))); const y1 = Math.ceil(Math.max(...edges.flatMap((e) => [e[1], e[3]])));
  const width = x1 - x0; const height = y1 - y0; const S = 4;
  const counts = new Uint8Array(width * height);
  for (let sy = 0; sy < height * S; sy += 1) {
    const y = y0 + (sy + 0.5) / S;
    const hits = [];
    for (const [ax, ay, bx, by] of edges) {
      if ((ay <= y) === (by <= y)) continue;
      hits.push([ax + ((y - ay) * (bx - ax)) / (by - ay), ay < by ? 1 : -1]);
    }
    hits.sort((a, b) => a[0] - b[0]);
    let wind = 0;
    for (let h = 0; h < hits.length - 1; h += 1) {
      wind += hits[h][1];
      if (!wind) continue;
      const from = Math.ceil((hits[h][0] - x0) * S - 0.5); const to = Math.floor((hits[h + 1][0] - x0) * S - 0.5);
      for (let sx = Math.max(0, from); sx <= Math.min(width * S - 1, to); sx += 1) counts[Math.floor(sy / S) * width + Math.floor(sx / S)] += 1;
    }
  }
  const cells = counts.map((n) => Math.min(15, Math.round((n * 15) / (S * S))));
  return { left: x0, top: y0, width, height, cells };
}
