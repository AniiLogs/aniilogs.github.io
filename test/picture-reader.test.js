// The picture reader (src/picture-reader.js, reader/): made-up art and screens, read by the same WebAssembly the site runs.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { crc32, deflateSync } from "node:zlib";

import worker, { lineupWithMains } from "../src/index.js";
import { headNames, packArts, pictureReader, PICTURE_READER_VERSION, unpackArts } from "../src/picture-reader.js";

const MODULE = new WebAssembly.Module(readFileSync(resolve(import.meta.dirname, "..", "src", "picture-reader.wasm")));

// an RGBA picture, and its PNG
const blank = (w, h, colour) => { const data = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i += 1) data.set(colour, i * 4); return { w, h, data }; };
function png({ w, h, data }) {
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
function portrait(seed, size = 96) {
  const out = blank(size, size, [0, 0, 0, 0]);
  const wave = (x, y, k) => Math.round(127 + 60 * Math.sin((x * (seed + k + 2)) / 23 + seed) + 60 * Math.cos((y * (seed * 2 + k + 1)) / 29 + k * seed));
  for (let y = 4; y < size; y += 1) for (let x = 5; x < size - 5; x += 1) out.data.set([wave(x, y, 0), wave(x, y, 1), wave(x, y, 2), 255], (y * size + x) * 4);
  return out;
}
// a picture drawn over another at a size, only inside where(x, y)
function draw(onto, art, left, top, side, where = () => true) {
  for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) {
    const [px, py] = [left + x, top + y];
    if (px < 0 || py < 0 || px >= onto.w || py >= onto.h || !where(px, py)) continue;
    const from = (Math.floor((y * art.h) / side) * art.w + Math.floor((x * art.w) / side)) * 4;
    if (art.data[from + 3] > 127) onto.data.set(art.data.subarray(from, from + 3), (py * onto.w + px) * 4);
  }
}
const ANIIMO = ["Alder", "Birch", "Cedar", "Dogwood", "Elm"];
const ALPHA_SEEDS = [2, 5, 9];
const ALPHAS = ["Irisal", "Scorchhowl", "Jeburst"];
function battleData(mains, low = 0) {
  const screen = blank(1920, 1080, [60, 62, 90, 255]);
  mains.forEach((seed, i) => {
    const cx = 960 + 372.8 * (i - (mains.length - 1) / 2);
    const cy = 497 - low;
    draw(screen, portrait(seed), Math.round(cx - 98), cy - 98, 196, (x, y) => Math.abs(x - cx) < 63 && y > cy - 73 && y < cy + 49);
  });
  return png(screen);
}
function victory(seed) {
  const screen = blank(1920, 1080, [200, 190, 140, 255]);
  const [cx, cy] = [905, 488];
  if (seed != null) draw(screen, portrait(seed), cx - 80, cy - 88, 160, (x, y) => Math.hypot(x - cx, y - cy) < 59);
  return png(screen);
}
const ARTS = [...ANIIMO.map((name, i) => ({ kind: "head", name, bytes: png(portrait(i + 1)) })), { kind: "head", name: "Alder", bytes: png(portrait(9)) },
  ...ALPHAS.map((name, i) => ({ kind: "alpha", name, bytes: png(portrait(ALPHA_SEEDS[i])) }))];

test("mains off a Battle Data screen: every card, both layouts, a form's own art, 1 to 4 cards", async () => {
  const reader = await pictureReader(MODULE, unpackArts(packArts(ARTS)));
  assert.deepEqual(reader.counts, { head: 6, alpha: 3 });
  assert.deepEqual(reader.mains(battleData([2, 1, 5, 3]), 4).map((read) => read.name), ["Birch", "Alder", "Elm", "Cedar"]);
  assert.deepEqual(reader.mains(battleData([4, 9], 20), 2).map((read) => read.name), ["Dogwood", "Alder"]);
  assert.deepEqual(reader.mains(battleData([]), 3).map((read) => read.name), [null, null, null]);      // nothing there
  assert.equal(reader.mains(new Uint8Array([1, 2, 3]), 4), null);                                      // no picture
});

test("the alpha off a Victory screen, and none when the frame is empty", async () => {
  const reader = await pictureReader(MODULE, ARTS);
  for (const [i, name] of ALPHAS.entries()) assert.equal(reader.alpha(victory(ALPHA_SEEDS[i])).name, name);
  assert.equal(reader.alpha(victory(null)).name, null);
});

test("the compiled reader carries no folder of the PC that built it", () => {
  assert.doesNotMatch(readFileSync(resolve(import.meta.dirname, "..", "src", "picture-reader.wasm"), "latin1"), /[A-Z]:\\\\|\/home\/|\/Users\//u);
});

test("a head's key names its Aniimo by its first five digits", () => {
  const nameOf = headNames([{ id: "1064400", name: "Alder" }, { id: "1001201", name: "Birch" }]);
  assert.deepEqual(["10644", "1064401", "10012", "10999"].map(nameOf), ["Alder", "Alder", "Birch", null]);
});

test("a lineup's mains follow the cards: a seat paired with another's main takes that Aniimo's own party", () => {
  const players = [{ avgDps: 10 }, { avgDps: 20 }, { avgDps: 30 }];
  const lineup = [{ name: "A", avgDps: 10, aniimo: "Birch", cp: 1, team: [1] }, { name: "B", avgDps: 20, aniimo: "Alder", cp: 2, team: [2] }, { name: "C", avgDps: 30, aniimo: "Elm", cp: 3, team: [3] }];
  const mains = { cards: [{ card: 0, name: "Alder" }, { card: 1, name: "Birch" }] };
  assert.deepEqual(lineupWithMains(lineup, players, mains), [{ name: "A", avgDps: 10, aniimo: "Alder", cp: 2, team: [2] },
    { name: "B", avgDps: 20, aniimo: "Birch", cp: 1, team: [1] }, lineup[2]]);
  assert.equal(lineupWithMains(lineup, players, null), lineup);
});

test("stored runs are read by the site: mains and a Sim run's style, once a version, whatever the app sent", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const dir = resolve(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) sqlite.exec(readFileSync(resolve(dir, file), "utf8"));
  const statement = (sql, values = []) => ({
    async first() { return sqlite.prepare(sql).get(...values) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...values) }; },
    async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }; },
  });
  const files = new Map();
  const put = (key, bytes) => files.set(key, bytes);
  const object = (bytes) => ({ body: bytes, async arrayBuffer() { return bytes.slice().buffer; }, async json() { return JSON.parse(new TextDecoder().decode(bytes)); } });
  const EVIDENCE = {
    async get(key) {
      if (key.startsWith("link-index/aniimo")) return object(new TextEncoder().encode(JSON.stringify({ forms: ANIIMO.map((name, i) => ({ id: `1000${i + 1}00`, name })) })));
      return files.has(key) ? object(files.get(key)) : null;
    },
    async put(key, bytes) { put(key, bytes); },
    async list({ prefix }) { return { objects: [...files.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key, etag: "e" })), truncated: false }; },
  };
  ANIIMO.forEach((_, i) => put(`sim-art/3535596/head/1000${i + 1}.webp`, png(portrait(i + 1))));
  put("sim-art/3535596/head/10999.webp", png(portrait(7)));                                      // no Aniimo the site knows
  put("sim-art/3535596/index/cards.json", new TextEncoder().encode(JSON.stringify(Object.fromEntries(ALPHAS.map((name, i) => [name, `9${i}`])))));
  ALPHAS.forEach((_, i) => put(`sim-art/3535596/card/9${i}.webp`, png(portrait(ALPHA_SEEDS[i]))));
  const env = { DB: { prepare: (sql) => ({ ...statement(sql), bind: (...values) => statement(sql, values) }), batch: (list) => Promise.all(list.map((item) => item.run())) },
    ASSETS: { fetch: async () => new Response("", { status: 404 }) }, CONTENT: {}, EVIDENCE, PICTURE_READER: MODULE, PUBLIC_SITE_ORIGIN: "https://aniilogs.app", LEADERBOARD_PUBLIC: "true", ADMIN_DISCORD_IDS: "500000000000000001" };
  sqlite.prepare("INSERT INTO users VALUES ('500000000000000001', 'own', 'Own', NULL, 1, 1)").run();
  const session = "s".repeat(48);
  const hash = Buffer.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session)))).toString("base64url");
  sqlite.prepare("INSERT INTO sessions VALUES (?, '500000000000000001', 1, 9999999999)").run(hash);
  const add = (id, kind, players, extra) => sqlite.prepare(`INSERT INTO leaderboard_submissions (submission_id, discord_id, mode, kind, client_run_id, players_json, extra_json, created_at, updated_at)
    VALUES (?, '500000000000000001', ?, ?, ?, ?, ?, 1, 1)`).run(id, kind === "sim_run" ? "sim" : "interlink", kind, id, players ? JSON.stringify(players) : null, JSON.stringify(extra));
  const extraOf = (id) => JSON.parse(sqlite.prepare("SELECT extra_json AS x FROM leaderboard_submissions WHERE submission_id = ?").get(id).x);
  put("battle", battleData([3, 2]));
  put("won", victory(ALPHA_SEEDS[1]));
  put("bare", victory(null));
  add("inter", "interlink_run", [{ name: "A", avgDps: 1 }, { name: "B", avgDps: 2 }], { proofFull: { battle: "battle" } });
  add("gone", "interlink_run", [{ name: "A", avgDps: 1 }], { proofFull: { battle: "missing" }, mains: { v: 0, cards: [{ card: 0, name: "Elm" }] } });
  add("sim", "sim_run", null, { proofFull: { evidence: "won" }, setup: { style: "Energy", core: "Energizing Bracer" } });
  add("none", "sim_run", null, { proofFull: { evidence: "bare" }, setup: { style: "Energy", transform: "Irisal" } });
  const readNow = async () => (await (await worker.fetch(new Request("https://api.example/api/admin/pictures/read", { method: "POST", body: "{}",
    headers: { authorization: `Bearer ${session}`, origin: "https://aniilogs.app", "content-type": "application/json" } }), env)).json()).read;
  assert.equal(await readNow(), 4);
  assert.deepEqual([extraOf("inter").mains.v, extraOf("inter").mains.cards], [PICTURE_READER_VERSION, [{ card: 0, name: "Cedar" }, { card: 1, name: "Birch" }]]);
  assert.deepEqual(extraOf("gone").mains.cards, [{ card: 0, name: "Elm" }]);                     // its picture is gone: kept
  assert.deepEqual(extraOf("sim").setup, { style: "Valor", core: "Energizing Bracer", transform: "Scorchhowl" });
  assert.deepEqual(extraOf("none").setup, {});                                                  // no alpha: no style
  assert.equal(await readNow(), 0);
  assert.equal([...files.keys()].filter((key) => key.startsWith("picture-reader/")).length, 1);   // the art in one file
});
