// Aniimo Outings (src/outings.js, migration 0044): the aLogs plug-in's Trip Rewards screens. The reference, items and
// Aniimo here are made up: random fingerprints, no game data.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import worker from "../src/index.js";
import { checkRecord, checkWord, contentHash, FEED_CSV_COLUMNS, identify, maskedNcc, PICTURE_KEEP_SECONDS, prepareReference, REFERENCE_KEY, SAME_TRIP_SECONDS, savedCheck, shapeOf } from "../src/outings.js";

const API = "https://api.aniilogs.example";
const N = 16 * 16;

// a made-up picture: RGBA with a solid middle (the "icon") and a see-through edge
function seeded(seed) {
  let s = seed;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}
function iconRgba(seed) {
  const r = seeded(seed);
  const out = new Uint8Array(N * 4);
  for (let i = 0; i < N; i += 1) {
    const x = i % 16; const y = Math.floor(i / 16);
    out.set([Math.floor(r() * 256), Math.floor(r() * 256), Math.floor(r() * 256), x > 2 && x < 13 && y > 2 && y < 13 ? 255 : 0], i * 4);
  }
  return out;
}
const b64 = (bytes) => Buffer.from(bytes).toString("base64");
const hex = (bytes) => Buffer.from(bytes).toString("hex");
// what the plug-in reads of a card showing this icon: the icon's colours over a card colour, a little noise
function seen(icon, under = [180, 100, 225], noise = 6, seed = 7) {
  const r = seeded(seed);
  const out = new Uint8Array(N * 3);
  for (let i = 0; i < N; i += 1) {
    const solid = icon[i * 4 + 3] >= 200;
    for (let k = 0; k < 3; k += 1) out[i * 3 + k] = Math.max(0, Math.min(255, (solid ? icon[i * 4 + k] : under[k]) + Math.round((r() - 0.5) * noise)));
  }
  return out;
}

const HERB = iconRgba(1); const SHELL = iconRgba(2); const BLOOM = iconRgba(3); const HEAD = iconRgba(4); const OTHER_HEAD = iconRgba(5);
const RAW = {
  version: 1, build: "1234567", size: 16,
  items: [
    { id: 9001, name: "Test Herb", quality: 3, type: 5, icon: "herb", fp: b64(HERB) },
    { id: 9101, name: "Test Shell", quality: 3, type: 7, icon: "shell", fp: b64(SHELL) },
    { id: 9201, name: "Test Shell", quality: 4, type: 7, icon: "shell", fp: b64(SHELL) },
    { id: 9002, name: "Test Bloom", quality: 4, type: 5, icon: "bloom", fp: b64(BLOOM) },
  ],
  heads: [{ key: "777", ids: ["777"], name: "Testimo", fp: b64(HEAD) }, { key: "888", ids: ["888"], name: "Otherimo", fp: b64(OTHER_HEAD) }],
  places: [{ id: 11, name: "RV Park: Test Meadow" }, { id: 12, name: "RV Park: Other Shore" }],
  trips: [{ id: 1, name: "Hiking", seconds: 21600 }, { id: 3, name: "Camping", seconds: 72000 }],
};
const RECORD = {
  v: 1, plugin: "0.1.0", screen: [3840, 2160], ocr: "en-US", title: "Trip Rewards", place: "RV Park: Test Meadow", trip: "Camping: 20h 0m", size: 16,
  rows: [{
    portrait: hex(seen(HEAD, [130, 130, 130])), badges: 3, counts_text: "5+1+3",
    cards: [
      { count: 5, colour: "blue", rgb: [64, 131, 211], art: hex(seen(HERB, [64, 131, 211])) },
      { count: 1, colour: "purple", rgb: [181, 102, 225], art: hex(seen(SHELL)) },
      { count: 3, colour: "purple", rgb: [181, 102, 225], art: hex(seen(BLOOM)) },
    ],
  }],
};

test("a card's art is named by the icon it shows, its colour picks the item among those sharing the icon", () => {
  const ref = prepareReference(RAW);
  const named = identify(RECORD, ref);
  assert.deepEqual(named.place, { id: 11, name: "RV Park: Test Meadow" });
  assert.deepEqual(named.trip, { id: 3, name: "Camping", seconds: 72000 });
  assert.equal(named.rows[0].aniimo.name, "Testimo");
  assert.equal(named.rows[0].badges, 3);
  assert.deepEqual(named.rows[0].cards.map((card) => [card.item?.id, card.count, card.quality]), [[9001, 5, 3], [9201, 1, 4], [9002, 3, 4]]);
  assert.ok(named.rows[0].cards.every((card) => card.score > 0.95));
  // the card colour around the art doesn't count, only the icon's own pixels
  assert.ok(maskedNcc(seen(HERB, [221, 153, 73]), HERB) > 0.95);
  // without a reference: kept, unnamed
  const bare = identify(RECORD, null);
  assert.equal(bare.place, null);
  assert.deepEqual(bare.rows[0].cards.map((card) => card.item), [null, null, null]);
});

test("art that is none of the reference's is left unnamed; an OCR slip in the place still finds it", () => {
  const ref = prepareReference(RAW);
  const odd = structuredClone(RECORD);
  odd.rows[0].cards[0].art = hex(seen(iconRgba(99), [64, 131, 211]));
  odd.place = "RV Park Test Meadow";
  const named = identify(odd, ref);
  assert.equal(named.rows[0].cards[0].item, null);
  assert.equal(named.place?.id, 11);
});

test("records are checked for shape and size", () => {
  assert.equal(checkRecord(RECORD), null);
  assert.match(checkRecord({ ...RECORD, v: 2 }), /Not an outing/u);
  assert.match(checkRecord({ ...RECORD, rows: [] }), /1 to 8 rows/u);
  const badArt = structuredClone(RECORD); badArt.rows[0].cards[0].art = "zz";
  assert.match(checkRecord(badArt), /card fingerprint/u);
  const badCount = structuredClone(RECORD); badCount.rows[0].cards[0].count = -1;
  assert.match(checkRecord(badCount), /count/u);
  const longPlace = structuredClone(RECORD); longPlace.place = "x".repeat(300);
  assert.match(checkRecord(longPlace), /short text/u);
});

function setup() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = resolve(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) sqlite.exec(readFileSync(resolve(dir, file), "utf8"));
  const statement = (sql, values = []) => ({
    async first() { return sqlite.prepare(sql).get(...values) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...values) }; },
    async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }; },
  });
  const DB = { prepare: (sql) => ({ ...statement(sql), bind: (...values) => statement(sql, values) }), async batch(list) { return Promise.all(list.map((item) => item.run())); } };
  const objects = new Map();
  const EVIDENCE = {
    objects,
    async put(key, body) { objects.set(key, new Uint8Array(await new Response(body).arrayBuffer())); },
    async get(key) {
      if (!objects.has(key)) return null;
      const bytes = objects.get(key);
      return { body: bytes, etag: String(bytes.length), async json() { return JSON.parse(Buffer.from(bytes).toString("utf8")); } };
    },
    async head(key) { return objects.has(key) ? {} : null; },
    async delete(key) { objects.delete(key); },
  };
  const env = { DB, EVIDENCE, SESSION_SECRET: "a-test-secret-that-is-long-enough-123", ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } };
  return { env, sqlite, objects };
}

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9]);
function send(env, record = RECORD, { picture = JPEG, ip = "203.0.113.9" } = {}) {
  const form = new FormData();
  form.set("record", typeof record === "string" ? record : JSON.stringify(record));
  if (picture) form.set("picture", new Blob([picture], { type: "image/jpeg" }), "outing.jpg");
  return worker.fetch(new Request(`${API}/api/outings`, { method: "POST", headers: { "cf-connecting-ip": ip }, body: form }), env);
}

test("POST /api/outings keeps the record, its picture and one row per card; the same screen again is kept once", async () => {
  const { env, sqlite, objects } = setup();
  objects.set(REFERENCE_KEY, new TextEncoder().encode(JSON.stringify(RAW)));
  const first = await send(env);
  assert.equal(first.status, 200);
  const body = await first.json();
  assert.equal(body.ok, true);
  assert.equal(body.place, "RV Park: Test Meadow");
  assert.equal(body.trip, "Camping");
  assert.deepEqual([body.named, body.cards], [3, 3]);
  assert.ok(objects.has(`outings/${body.id}.jpg`));
  const row = sqlite.prepare("SELECT * FROM outing_records WHERE id = ?").get(body.id);
  assert.equal(row.place_id, 11);
  assert.equal(row.trip_id, 3);
  assert.equal(row.reference_build, "1234567");
  assert.doesNotMatch(JSON.stringify(row), /203\.0\.113\.9/u, "the address is only kept hashed");
  const drops = sqlite.prepare("SELECT item_id, count, colour FROM outing_drops WHERE record_id = ? ORDER BY card_index").all(body.id);
  assert.deepEqual(drops.map((d) => [d.item_id, d.count, d.colour]), [[9001, 5, "blue"], [9201, 1, "purple"], [9002, 3, "purple"]]);

  const again = await (await send(env)).json();
  assert.deepEqual([again.duplicate, again.id], [true, body.id]);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM outing_records").get().n, 1);
});

test("POST /api/outings refuses what isn't an outing: no picture, not a JPEG, a bad record", async () => {
  const { env } = setup();
  assert.equal((await send(env, RECORD, { picture: null })).status, 400);
  assert.equal((await send(env, RECORD, { picture: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) })).status, 400);
  assert.equal((await send(env, "{not json")).status, 400);
  assert.equal((await send(env, { ...RECORD, rows: [] })).status, 400);
});

test("without a reference the outing is kept unnamed; only staff may list, see pictures or name again", async () => {
  const { env, sqlite } = setup();
  const body = await (await send(env)).json();
  assert.equal(body.named, 0);
  assert.equal(sqlite.prepare("SELECT item_id FROM outing_drops WHERE record_id = ? AND card_index = 0").get(body.id).item_id, null);
  // only staff may list, see pictures or name again
  assert.equal((await worker.fetch(new Request(`${API}/api/admin/outings`), env)).status, 403);
  assert.equal((await worker.fetch(new Request(`${API}/api/admin/outings/identify`, { method: "POST" }), env)).status, 403);
  assert.equal((await worker.fetch(new Request(`${API}/api/admin/outings/${body.id}/picture`), env)).status, 403);
});

test("the same screen hashes the same whatever the text's spacing", async () => {
  const spaced = { ...RECORD, place: "RV Park:  Test Meadow" };
  assert.equal(await contentHash(spaced), await contentHash(RECORD));
});

test("the same trip read a little differently (a count, a fingerprint, the trip's time) is kept once within minutes", async () => {
  const { env, sqlite } = setup();
  const first = await (await send(env)).json();
  const misread = structuredClone(RECORD);
  misread.rows[0].cards[0].count = null;
  misread.rows[0].cards[0].art = misread.rows[0].cards[0].art.replace(/^../u, "00");
  misread.trip = `${String(RECORD.trip).split(":")[0]}: 2Oh Om`;
  assert.equal(shapeOf(misread), shapeOf(RECORD));
  assert.notEqual(await contentHash(misread), await contentHash(RECORD));
  const again = await (await send(env, misread)).json();
  assert.deepEqual([again.duplicate, again.id], [true, first.id]);
  // from another network it is someone else's trip
  assert.notEqual((await (await send(env, misread, { ip: "198.51.100.4" })).json()).duplicate, true);
  // another card colour is another trip
  const other = structuredClone(RECORD);
  other.rows[0].cards[0].colour = "orange";
  assert.notEqual((await (await send(env, other)).json()).duplicate, true);
  // later than SAME_TRIP_SECONDS, the same shape (but not the same screen) counts again
  sqlite.prepare("UPDATE outing_records SET created_at = created_at - ?").run(SAME_TRIP_SECONDS + 1);
  assert.notEqual((await (await send(env, misread)).json()).duplicate, true);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM outing_records").get().n, 4);
});
test("the game's own numbers check each named item's total; a changed item the screen didn't name is listed", () => {
  const rows = [
    { cards: [{ item: { id: 9001 }, count: 5 }, { item: { id: 9002 }, count: 3 }] },
    { cards: [{ item: { id: 9001 }, count: 4 }, { item: null, count: 2 }, { item: { id: 9003 }, count: null }] },
  ];
  const check = savedCheck({ items: { 9001: 9, 9002: 2, 9003: 1, 9004: 6 }, changed: [9001, 9004], before: true }, rows);
  assert.deepEqual(check.items, [
    { id: 9001, read: 9, game: 9, agree: true },
    { id: 9002, read: 3, game: 2, agree: false },
    { id: 9003, read: null, game: 1, agree: false },
  ]);
  // 9002 differs but didn't change with this trip: its number may not have come yet, so it proves nothing
  assert.deepEqual([check.agree, check.differ, check.late, check.unread, check.watched], [1, 0, 1, [9004], true]);
  // it does when it changed
  const came = savedCheck({ items: { 9001: 9, 9002: 2 }, changed: [9001, 9002], before: true }, rows);
  assert.deepEqual([came.differ, came.late, checkWord(came)], [1, 0, "mismatch"]);
  assert.equal(savedCheck(undefined, rows), null);

});
test("the game's saved totals an older plug-in still sends are thrown away, whatever is in them", async () => {
  const { env, sqlite, objects } = setup();
  objects.set(REFERENCE_KEY, new TextEncoder().encode(JSON.stringify(RAW)));
  const totals = { items: { 9001: 5, 9201: 1, 9002: 4 }, changed: [9001], before: true };
  for (const [ip, game_saved] of [["203.0.113.1", totals], ["203.0.113.2", { items: { abc: 1.5 } }], ["203.0.113.3", "x"]]) {
    const answer = await send(env, { ...RECORD, game_saved }, { ip });
    assert.equal(answer.status, 200);
    const row = sqlite.prepare("SELECT record_json, named_json FROM outing_records WHERE id = ?").get((await answer.json()).id);
    assert.deepEqual(JSON.parse(row.record_json), RECORD, "the trip itself is kept as sent");
    assert.equal(JSON.parse(row.named_json).saved, null);
  }
  assert.equal((await send(env, null)).status, 400);
});
test("a picture is deleted after 90 days, a few at a time and the oldest first; the outing itself stays", async () => {
  assert.equal(PICTURE_KEEP_SECONDS, 90 * 86400);
  const { env, sqlite, objects } = setup();
  const sent = [];
  for (let i = 0; i < 7; i += 1) sent.push((await (await send(env, RECORD, { ip: `203.0.113.${i + 1}` })).json()).id);
  // six past 90 days (the first is the oldest), the seventh a minute short of it
  const age = sqlite.prepare("UPDATE outing_records SET created_at = created_at - ? WHERE id = ?");
  sent.forEach((id, i) => age.run(i < 6 ? PICTURE_KEEP_SECONDS + 600 - i * 60 : PICTURE_KEEP_SECONDS - 60, id));
  const kept = () => sent.filter((id) => objects.has(`outings/${id}.jpg`));
  const before = sqlite.prepare("SELECT id, record_json, named_json FROM outing_records ORDER BY id").all();

  await send(env, RECORD, { ip: "198.51.100.1" });
  assert.deepEqual(kept(), sent.slice(4));
  // one that can't be deleted keeps its key, so the next send tries it again
  const remove = env.EVIDENCE.delete;
  env.EVIDENCE.delete = async () => { throw new Error("R2 is away"); };
  assert.equal((await send(env, RECORD, { ip: "198.51.100.2" })).status, 200);
  assert.deepEqual(kept(), sent.slice(4));
  env.EVIDENCE.delete = remove;
  await send(env, RECORD, { ip: "198.51.100.3" });
  assert.deepEqual(kept(), [sent[6]]);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM outing_records WHERE picture_key IS NULL").get().n, 6);
  const ids = new Set(sent);
  assert.deepEqual(sqlite.prepare("SELECT id, record_json, named_json FROM outing_records ORDER BY id").all().filter((row) => ids.has(row.id)), before);
});
test("the public feed: no sign-in, oldest first, pages by n, no pictures, ids or network, open to any site", async () => {
  const { env, objects, sqlite } = setup();
  objects.set(REFERENCE_KEY, new TextEncoder().encode(JSON.stringify(RAW)));
  const sent = [];
  for (const [i, ip] of ["203.0.113.1", "203.0.113.2", "203.0.113.3"].entries()) {
    const record = structuredClone(RECORD);
    record.rows[0].cards[0].count = 5 + i; // three different screens
    sent.push(await (await send(env, record, { ip })).json());
    if (i === 2) { // as stored while the game's totals were still kept
      record.game_saved = { items: { 9001: 7, 9201: 1, 9002: 3 }, changed: [9001], before: true };
      sqlite.prepare("UPDATE outing_records SET record_json = ?, named_json = ? WHERE id = ?")
        .run(JSON.stringify(record), JSON.stringify(identify(record, prepareReference(RAW))), sent[2].id);
    }
  }
  const get = (path) => worker.fetch(new Request(`${API}${path}`), env);

  const first = await get("/api/outings.json?limit=2");
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("access-control-allow-origin"), "*");
  assert.match(first.headers.get("cache-control"), /s-maxage=300/u);
  const page = await first.json();
  assert.equal(page.outings.length, 2);
  assert.deepEqual(page.outings.map((o) => o.n), [1, 2]);
  assert.equal(page.next, 2);
  const text = JSON.stringify(page);
  for (const hidden of [sent[0].id, sent[1].id, "picture", "ip_hash", "203.0.113", "portrait", "art"]) {
    assert.ok(!text.includes(hidden), `the feed leaves out ${hidden}`);
  }
  assert.equal(page.outings[0].place.name, "RV Park: Test Meadow");
  assert.equal(page.outings[0].rows[0].cards[0].item.id, 9001);
  assert.equal(page.outings[0].check, "unchecked");

  const rest = await (await get(`/api/outings.json?after=${page.next}&limit=2`)).json();
  assert.deepEqual([rest.outings.map((o) => o.n), rest.next], [[3], null]);
  assert.equal(rest.outings[0].check, "agree");
  assert.equal((await (await get("/api/outings.json?since=99999999999")).json()).outings.length, 0);

  const csv = await get("/api/outings.csv");
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get("content-type"), /text\/csv/u);
  assert.equal(csv.headers.get("access-control-allow-origin"), "*");
  const lines = (await csv.text()).trim().split("\n");
  assert.equal(lines[0], FEED_CSV_COLUMNS.join(","));
  assert.equal(lines.length, 1 + 3 * 3, "one line per reward card");
  assert.ok(!lines.join("\n").includes(sent[0].id));
});

test("an icon of thin lines is still found, by what it changes on the card's colour", () => {
  // three solid pixels, the rest of its lines half see-through (as Flufftail Grass is at this size)
  const r = seeded(21);
  const thin = new Uint8Array(N * 4);
  for (let i = 0; i < N; i += 1) if ((i % 16 + Math.floor(i / 16)) % 5 === 0) thin.set([200, 190, Math.floor(r() * 120), i < 48 && i % 16 < 1 ? 255 : 40 + Math.floor(r() * 120)], i * 4);
  const under = [64, 131, 211];
  const onCard = (icon) => {
    const noise = seeded(5);
    const out = new Uint8Array(N * 3);
    for (let i = 0; i < N; i += 1) for (let k = 0; k < 3; k += 1) {
      const a = icon[i * 4 + 3] / 255;
      out[i * 3 + k] = Math.max(0, Math.min(255, Math.round(icon[i * 4 + k] * a + under[k] * (1 - a) + (noise() - 0.5) * 6)));
    }
    return out;
  };
  assert.equal(maskedNcc(onCard(thin), thin), -1, "too few solid pixels to compare without the card's colour");
  const raw = structuredClone(RAW);
  raw.items.push({ id: 9005, name: "Test Grass", quality: 3, type: 5, icon: "grass", fp: b64(thin) });
  const record = structuredClone(RECORD);
  record.rows[0].cards[0] = { count: 7, colour: "blue", rgb: under, art: hex(onCard(thin)) };
  const named = identify(record, prepareReference(raw));
  assert.equal(named.rows[0].cards[0].item?.id, 9005);
  assert.ok(named.rows[0].cards[0].score > 0.8);
  assert.equal(identify(RECORD, prepareReference(raw)).rows[0].cards[0].item?.id, 9001, "it doesn't take another item's card");
});

test("the check word: agree, mismatch, partial, unchecked", () => {
  assert.equal(checkWord(null), "unchecked");
  assert.equal(checkWord({ items: [{}, {}], agree: 2, differ: 0, unread: [] }), "agree");
  // as stored before `late` was: worked out again from the items and what changed
  const differs = { id: 1, read: 3, game: 2, agree: false };
  assert.equal(checkWord({ items: [{}, differs], agree: 1, differ: 1, changed: [1], unread: [] }), "mismatch");
  assert.equal(checkWord({ items: [{}, differs], agree: 1, differ: 1, changed: [], unread: [] }), "partial");
  assert.equal(checkWord({ items: [{ id: 1, read: 1, game: 1, agree: true }], agree: 1, differ: 0, unread: [9004] }), "mismatch");
  assert.equal(checkWord({ items: [{ id: 1, read: 1, game: 1, agree: true }, { id: 2, read: null, game: 1, agree: false }], agree: 1, differ: 0, unread: [] }), "partial");
});