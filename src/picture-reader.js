// game-audit: n/a the game's art, font and gizmo names are read from storage (made from build 4192295's files); the α and Final rules of a
// Core's name are rogue_buff_level_info's levels 2 and 3
// The site's picture reader (docs/picture-reader.md): what a run's own pictures show, read on the server with the game's
// art, whatever the app that sent them made of them. The matching is reader/ (Rust, as src/picture-reader.wasm).

// What reads with which version of the reader: a run read by an older one is read again. Raise it when the matching, or
// what is read, changes.
export const PICTURE_READER_VERSION = 3;
// The same for the mains on an Interlink run's Battle Data picture.
export const MAINS_READER_VERSION = 4;
// The same for how a Holo-Battle Sim run ended, off its end screen.
export const ENDING_READER_VERSION = 1;

// One reader: the WebAssembly module with the game's art in it. arts: [{ kind: "head" | "alpha", name, bytes }]; names
// repeat (an Aniimo has a head for each form). With the gizmos' file (gizmoArts) among them, kind "gizmos": its names are
// drawn when the first list is read, not before.
export async function pictureReader(module, arts) {
  const instance = await WebAssembly.instantiate(module, {});
  const wasm = (instance.instance || instance).exports;
  // the room first: making it can move the memory, and the old buffer is gone then
  const give = (bytes) => { const at = wasm.input_room(bytes.length); new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes); };
  const names = [];
  const numbers = new Map();
  const counts = { head: 0, alpha: 0 };
  let gizmos = null;
  for (const art of arts) {
    if (art.kind === "gizmos") { gizmos = art.bytes; continue; }
    if (!numbers.has(art.name)) { numbers.set(art.name, names.length); names.push(art.name); }
    give(art.bytes);
    if (wasm.add_art(art.kind === "head" ? 0 : 1, numbers.get(art.name))) counts[art.kind] += 1;
  }
  const answers = (count) => {
    const out = new Float64Array(wasm.memory.buffer, wasm.output(), 15);
    return Array.from({ length: count }, (_, i) => ({ name: out[i * 3] >= 0 ? names[out[i * 3]] : null,
      score: Math.round(out[i * 3 + 1] * 1000) / 1000, margin: Math.round(out[i * 3 + 2] * 1000) / 1000 }));
  };
  let gizmoNames = null;
  const gizmosReady = () => {
    if (gizmoNames || !gizmos) return gizmoNames;
    const file = unpackArts(gizmos);
    const text = (kind) => file.find((art) => art.kind === kind)?.bytes;
    const list = JSON.parse(new TextDecoder().decode(text("names")));
    give(text("letters"));
    if (!wasm.add_art(2, 0)) throw new Error("The gizmos' font has no letters.");
    give(text("metrics"));
    if (!wasm.set_font()) throw new Error("The gizmos' font can't be read.");
    file.filter((art) => art.kind === "style").forEach((art) => { give(art.bytes); wasm.add_art(3, list.styles.indexOf(art.name)); });
    for (const [what, languages, shown] of list.shown) { give(new TextEncoder().encode(shown)); wasm.add_gizmo(what, languages); }
    gizmoNames = list;
    return gizmoNames;
  };
  const read = (bytes, run) => { give(bytes); const count = run(); return count < 0 ? null : answers(count); };
  return {
    counts,
    // the main on each Battle Data card, left to right; null when the bytes are no picture. name null: not sure
    mains: (bytes, cards) => read(bytes, () => wasm.read_mains(cards)),
    // the Alpha Transformation on a Holo-Battle Sim Victory screen; name null: none, or not sure
    alpha: (bytes) => read(bytes, () => wasm.read_alpha())?.[0] ?? null,
    // how a Holo-Battle Sim run ended, off its end screen: { result: "won" | "lost" | null (not sure, or another screen), stripe,
    // gold } (reader/src/ending.rs); null when the bytes are no picture. Needs no art: pictureReader(module, []) reads it
    ending(bytes) {
      give(bytes);
      const read = wasm.read_ending();
      if (read < 0) return null;
      const [stripe, gold] = new Float64Array(wasm.memory.buffer, wasm.output(), 2);
      return { result: read === 1 ? "won" : read === 2 ? "lost" : null, stripe: Math.round(stripe * 1000) / 1000, gold: Math.round(gold * 10) / 10 };
    },
    // the UID a picture of play shows at the bottom right, its 12 digits; null when it shows none or any digit isn't sure
    canReadUid: () => Boolean(gizmosReady()),
    uid(bytes) {
      if (!gizmosReady()) return null;
      give(bytes);
      if (wasm.read_uid() !== 1) return null;
      return String(new Float64Array(wasm.memory.buffer, wasm.output(), 1)[0]).padStart(12, "0");
    },
    // the row of gizmo styles on a Victory screen: [{ series, count }], count null where not sure; null when it isn't read
    row(bytes) {
      const known = gizmosReady();
      if (!known) return null;
      give(bytes);
      const count = wasm.read_row();
      if (count <= 0) return null;
      const out = new Float64Array(wasm.memory.buffer, wasm.output(), count * 2);
      return Array.from({ length: count }, (_, i) => ({ series: known.styles[out[i * 2]], count: out[i * 2 + 1] >= 0 ? out[i * 2 + 1] : null }));
    },
    // a run's Gizmo list off its pictures, in order (gizmoList); null without the gizmos' file, or when none is a picture.
    // pictures: an async iterable, so only one is in memory at a time
    async gizmos(pictures) {
      const known = gizmosReady();
      if (!known) return null;
      const views = [];
      let counts = null;
      for await (const bytes of pictures) {
        give(bytes);
        const lines = wasm.read_gizmos(views.length ? 0 : 1, counts ? 0 : 1);
        if (lines < 0) continue;
        const out = new Float64Array(wasm.memory.buffer, wasm.output(), 64);
        views.push(Array.from(out.slice(0, lines)));
        const seen = Array.from(out.slice(40, 40 + known.styles.length));
        if (!counts && seen.filter((n) => n >= 0).length >= 7) counts = seen;        // Season 1 had seven styles
      }
      return views.length ? gizmoList(known, views, counts) : null;
    },
  };
}

// The art as one file, so a worker starting up fetches it in one read: a JSON line of [{ kind, name, size }], then the
// pictures one after the other.
export function packArts(arts) {
  const head = new TextEncoder().encode(`${JSON.stringify(arts.map(({ kind, name, bytes }) => ({ kind, name, size: bytes.length })))}\n`);
  const out = new Uint8Array(head.length + arts.reduce((sum, art) => sum + art.bytes.length, 0));
  out.set(head);
  let at = head.length;
  for (const art of arts) { out.set(art.bytes, at); at += art.bytes.length; }
  return out;
}
export function unpackArts(file) {
  const end = file.indexOf(10);
  if (end < 0) return [];
  let at = end + 1;
  return JSON.parse(new TextDecoder().decode(file.subarray(0, end))).map(({ kind, name, size }) => {
    const bytes = file.subarray(at, at + size);
    at += size;
    return { kind, name, bytes };
  });
}
// The Aniimo a head picture's key is of: its first five digits are the Aniimo, two more a form (10644, 1064401).
// forms: the Aniimo index's ({ id, name }).
export function headNames(forms) {
  const names = new Map();
  for (const form of forms || []) if (/^\d{5,}$/u.test(String(form?.id)) && form.name) names.set(String(form.id).slice(0, 5), form.name);
  return (key) => names.get(String(key).slice(0, 5)) || null;
}

// A run's gizmos from the views of its list. known: { styles: [name], gizmos: [{ name, style, rarity, counts }] }, where a Core
// at level 2 or 3 is a gizmo of its own ("Fervor Mask α", "Fervor Mask: Final") that counts as that many. views: the gizmos each
// picture shows, top to bottom; counts: the panel's number for each style, -1 or null where it wasn't read.
// -> { styles: [{ series, count, picked: [{ name, rarity }], complete }], read, missing } in the app's own shape (setup.gizmos), or
// null without the counts. read: what was found adds up to; missing: how far below the counts that is.
export function gizmoList(known, views, counts) {
  if (!counts) return null;
  const order = [];
  const at = new Map();                                                // a gizmo, whatever its level -> its place in order
  const base = (what) => known.gizmos[what].name.replace(/(?: α|: Final)$/u, "");
  for (const view of views) {
    for (const what of view) {
      const key = base(what);
      if (!at.has(key)) { at.set(key, order.length); order.push(what); }
      // the same Core read at two levels: the higher one (a lower level's name is the start of the higher's)
      else if (known.gizmos[what].counts > known.gizmos[order[at.get(key)]].counts) order[at.get(key)] = what;
    }
  }
  let read = 0;
  let missing = 0;
  const styles = known.styles.flatMap((series, style) => {
    const count = counts[style];
    const picked = order.map((what) => known.gizmos[what]).filter((gizmo) => gizmo.style === style);
    const sum = picked.reduce((total, gizmo) => total + gizmo.counts, 0);
    if (!(count > 0) && !picked.length) return [];
    read += sum;
    if (count >= 0) missing += Math.max(0, count - sum);
    return [{ series, count: count >= 0 ? count : null, picked: picked.map(({ name, rarity }) => ({ name, rarity })), complete: count === sum }];
  });
  return { styles, read, missing };
}
// The site's reading and the app's, style by style: the site's counts, and for each style the list that adds up to its count,
// else the two together, else the fuller one (the pictures can end before the list does, and the app knows a new gizmo from
// the player's own game files before the site's names have it). Never a list over its count.
export function mergedGizmos(site, app) {
  const base = ({ name }) => name.replace(/(?: α|: Final)$/u, "");
  const worth = (picked) => picked.reduce((sum, { name }) => sum + (/: Final$/u.test(name) ? 3 : / α$/u.test(name) ? 2 : 1), 0);
  const theirs = new Map((Array.isArray(app) ? app : []).filter((row) => row?.series).map((row) => [row.series, Array.isArray(row.picked) ? row.picked.filter((item) => item?.name) : []]));
  return site.styles.map((row) => {
    if (row.complete) return row;
    const other = theirs.get(row.series) || [];
    const fits = (picked) => row.count == null || worth(picked) <= row.count;
    const both = [...row.picked, ...other.filter((item) => !row.picked.some((mine) => base(mine) === base(item)))];
    const picked = [other, both, row.picked].filter(fits).sort((a, b) => worth(b) - worth(a))[0] || [];
    return { ...row, picked, complete: row.count != null && worth(picked) === row.count };
  });
}
// The Victory screen's row and the app's gizmos, for a run without pictures of its list: the app's stand; the row names the
// styles the app had only counts for, and gives the counts it didn't read. A row can be cut short, so it never takes a style away.
export function gizmosWithRow(row, app) {
  const list = Array.isArray(app) ? app.filter((item) => item && typeof item === "object") : [];
  if (!row?.length) return list;
  if (!list.length) return row;
  if (list.every((item) => !item.series)) {
    const same = list.length === row.length && list.every((item, i) => item.count == null || row[i].count == null || item.count === row[i].count);
    return same ? list.map((item, i) => ({ ...item, series: row[i].series, count: item.count ?? row[i].count })) : list;
  }
  const counts = new Map(row.map((item) => [item.series, item.count]));
  return list.map((item) => (item.count == null && counts.get(item.series) != null ? { ...item, count: counts.get(item.series) } : item));
}
// The gizmos' file: the font (its letters as a PNG, its numbers) and the names ({ styles, gizmos, shown: [[gizmo, languages,
// text]] }) and the styles' icons, packed as the other arts are. Made from the game's files by the maintainer's tool after each game update.
export const gizmoArts = (letters, metrics, names, icons) => packArts([{ kind: "letters", name: "", bytes: letters }, { kind: "metrics", name: "", bytes: metrics }, { kind: "names", name: "", bytes: names },
  ...icons.map(({ name, bytes }) => ({ kind: "style", name, bytes }))]);
