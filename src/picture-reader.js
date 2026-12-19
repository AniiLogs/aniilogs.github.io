// The site's picture reader (docs/picture-reader.md): what a run's own pictures show, read on the server with the game's
// art, whatever the app that sent them made of them. The matching is reader/ (Rust, as src/picture-reader.wasm).

// What reads with which version of the reader: a run read by an older one is read again. Raise it when the matching, or
// what is read, changes.
export const PICTURE_READER_VERSION = 1;

// One reader: the WebAssembly module with the game's art in it. arts: [{ kind: "head" | "alpha", name, bytes }]; names
// repeat (an Aniimo has a head for each form).
export async function pictureReader(module, arts) {
  const instance = await WebAssembly.instantiate(module, {});
  const wasm = (instance.instance || instance).exports;
  // the room first: making it can move the memory, and the old buffer is gone then
  const give = (bytes) => { const at = wasm.input_room(bytes.length); new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes); };
  const names = [];
  const numbers = new Map();
  const counts = { head: 0, alpha: 0 };
  for (const art of arts) {
    if (!numbers.has(art.name)) { numbers.set(art.name, names.length); names.push(art.name); }
    give(art.bytes);
    if (wasm.add_art(art.kind === "head" ? 0 : 1, numbers.get(art.name))) counts[art.kind] += 1;
  }
  const answers = (count) => {
    const out = new Float64Array(wasm.memory.buffer, wasm.output(), 15);
    return Array.from({ length: count }, (_, i) => ({ name: out[i * 3] >= 0 ? names[out[i * 3]] : null,
      score: Math.round(out[i * 3 + 1] * 1000) / 1000, margin: Math.round(out[i * 3 + 2] * 1000) / 1000 }));
  };
  const read = (bytes, run) => { give(bytes); const count = run(); return count < 0 ? null : answers(count); };
  return {
    counts,
    // the main on each Battle Data card, left to right; null when the bytes are no picture. name null: not sure
    mains: (bytes, cards) => read(bytes, () => wasm.read_mains(cards)),
    // the Alpha Transformation on a Holo-Battle Sim Victory screen; name null: none, or not sure
    alpha: (bytes) => read(bytes, () => wasm.read_alpha())?.[0] ?? null,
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
