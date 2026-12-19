// The picture reader (src/picture-reader.js, reader/): made-up art and screens, read by the same WebAssembly the site runs.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { crc32, deflateSync } from "node:zlib";

import worker, { settleStoredRuns, lineupWithMains } from "../src/index.js";
import { gizmoArts, gizmoList, gizmosWithRow, headNames, mergedGizmos, packArts, pictureReader, MAINS_READER_VERSION, PICTURE_READER_VERSION, unpackArts } from "../src/picture-reader.js";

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

// a made-up font: every letter a block pattern of its own, in a 16-wide grid
function madeUpFont(text) {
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
  return { png: png(atlas), metrics: new TextEncoder().encode(lines.join("\n")), write };
}
const STYLE_NAMES = ["Energy", "Surge", "Defense", "Vitality", "Ironclad", "Valor", "Wealth", "Assault"];
const GIZMOS = [["Quick Spark", 0, "Normal", 1], ["Fervor Mask", 5, "Core", 1], ["Fervor Mask α", 5, "Core", 2], ["Fervor Mask: Final", 5, "Core", 3], ["Long Haul Plan", 6, "Uncommon", 1], ["Dull Field", 2, "Normal", 1]]
  .map(([name, style, rarity, counts]) => ({ name, style, rarity, counts }));
const KNOWN = { styles: STYLE_NAMES, gizmos: GIZMOS };

test("a run's Gizmo list: its lines by name, a Core's level from its name, the counts beside the styles, either layout", async () => {
  const shown = [[0, 1, "Quick Spark"], [0, 2, "Schneller Funke"], [1, 1, "Fervor Mask"], [2, 1, "Fervor Mask a"], [3, 1, "Fervor Mask - Final"], [4, 1, "Long Haul Plan"], [5, 1, "Dull Field"]];
  const font = madeUpFont(shown.map((item) => item[2]).join("") + "0123456789");
  const file = gizmoArts(font.png, font.metrics, new TextEncoder().encode(JSON.stringify({ ...KNOWN, shown })), []);
  const reader = await pictureReader(MODULE, [{ kind: "gizmos", name: "", bytes: file }]);
  const page = (names, counts, up = 0) => {
    const screen = blank(1920, 1080, [70, 72, 110, 255]);
    names.forEach((name, i) => font.write(screen, name, 594, 150 + i * 160, 31.4));
    counts.forEach((count, i) => font.write(screen, String(count), 240, 273 - up + i * 84, 19));
    return png(screen);
  };
  async function* pictures(...list) { yield* list; }
  const counts = [1, 0, 1, 0, 0, 2, 1, 0];
  const list = await reader.gizmos(pictures(page(["Fervor Mask a", "Long Haul Plan", "Quick Spark"], counts), page(["Long Haul Plan", "Quick Spark", "Dull Field"], counts)));
  assert.deepEqual(list.styles.map((row) => [row.series, row.count, row.picked.map((item) => item.name).join(), row.complete]),
    [["Energy", 1, "Quick Spark", true], ["Defense", 1, "Dull Field", true], ["Valor", 2, "Fervor Mask α", true], ["Wealth", 1, "Long Haul Plan", true]]);
  assert.deepEqual([list.read, list.missing], [5, 0]);
  const final = await reader.gizmos(pictures(page(["Fervor Mask - Final"], [0, 0, 0, 0, 0, 3, 0, 0], 22)));
  assert.deepEqual(final.styles, [{ series: "Valor", count: 3, picked: [{ name: "Fervor Mask: Final", rarity: "Core" }], complete: true }]);
  assert.equal(await reader.gizmos(pictures(new Uint8Array([1]))), null);
  assert.equal(await (await pictureReader(MODULE, ARTS)).gizmos(pictures(page([], counts))), null);   // no file of names: the app's stand
});

test("Cores count by their level; a Core read at two levels is the higher one", () => {
  const list = gizmoList(KNOWN, [[1, 0], [2, 0, 5]], [1, 0, 1, 0, 0, 3, 0, 0]);
  assert.deepEqual(list.styles.find((row) => row.series === "Valor"), { series: "Valor", count: 3, picked: [{ name: "Fervor Mask α", rarity: "Core" }], complete: false });
  assert.deepEqual([list.read, list.missing], [4, 1]);
  assert.equal(gizmoList(KNOWN, [[1]], null), null);
});

test("the site's gizmos and the app's: whichever adds up, else both, never over the count; a gizmo only the app knows stays", () => {
  const row = (series, count, names, complete = false) => ({ series, count, picked: names.map((name) => ({ name })), complete });
  const names = (rows) => rows.map((item) => item.picked.map((pick) => pick.name).join("+"));
  const site = { styles: [row("Energy", 3, ["A"]), row("Surge", 3, ["C"]), row("Valor", 2, ["D α"], true), row("Wealth", 1, ["E"], true), row("Assault", 4, ["F"])] };
  const app = [row("Energy", 3, ["A", "B α"]), row("Surge", 3, ["X"]), row("Valor", 2, ["D"]), row("Wealth", 1, ["Misread", "E"]), row("Assault", 4, ["F", "Brand New: Final"])];
  const merged = mergedGizmos(site, app);
  assert.deepEqual(names(merged), ["A+B α", "C+X", "D α", "E", "F+Brand New: Final"]);
  assert.deepEqual(merged.map((item) => item.complete), [true, false, true, true, true]);
  assert.deepEqual(names(mergedGizmos({ styles: [row("Energy", 1, ["A"], true), row("Surge", 1, [])] }, [row("Surge", 9, ["A", "B"])])), ["A", ""]);
  assert.deepEqual(names(mergedGizmos(site, null)), ["A", "C", "D α", "E", "F"]);
});

test("the Victory screen's row only fills what the app left out", () => {
  const row = [{ series: "Energy", count: null }, { series: "Valor", count: 4 }];
  assert.deepEqual(gizmosWithRow(row, [{ count: 10 }, { count: 4 }]), [{ series: "Energy", count: 10 }, { series: "Valor", count: 4 }]);
  assert.deepEqual(gizmosWithRow(row, [{ count: 10 }, { count: 5 }]), [{ count: 10 }, { count: 5 }]);              // another row: left alone
  assert.deepEqual(gizmosWithRow(row, [{ series: "Valor", count: null }, { series: "Assault", count: 1 }]), [{ series: "Valor", count: 4 }, { series: "Assault", count: 1 }]);
  assert.deepEqual([gizmosWithRow(row, null), gizmosWithRow(null, [{ series: "Valor", count: 1 }])], [row, [{ series: "Valor", count: 1 }]]);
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
  assert.deepEqual([extraOf("inter").mains.v, extraOf("inter").mains.cards], [MAINS_READER_VERSION, [{ card: 0, name: "Cedar" }, { card: 1, name: "Birch" }]]);
  assert.deepEqual(extraOf("gone").mains.cards, [{ card: 0, name: "Elm" }]);                     // its picture is gone: kept
  assert.deepEqual(extraOf("sim").setup, { style: "Valor", core: "Energizing Bracer", transform: "Scorchhowl" });
  assert.deepEqual(extraOf("none").setup, {});                                                  // no alpha: no style
  assert.equal(await readNow(), 0);
  // the naming rules: every stored Interlink run once, a part at a time
  assert.deepEqual([await settleStoredRuns(env, 1), await settleStoredRuns(env, 5), await settleStoredRuns(env, 5)], [1, 1, 0]);
  assert.equal([...files.keys()].filter((key) => key.startsWith("picture-reader/")).length, 1);   // the art in one file
});
