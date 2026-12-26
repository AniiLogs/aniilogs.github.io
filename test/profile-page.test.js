import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import vm from "node:vm";

import worker from "../src/index.js";
import { cleanProfilePage, layoutOfPage, pageForVisitor, SITE_BLOCKS, storedProfilePage } from "../src/profile-page.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const script = read("public/profile-page.js");
// the page as data: the first part of the page's script, which needs no document
const window = {};
vm.runInNewContext(script.slice(0, script.indexOf("// ---------------------------------------------------------------- drawing it")), { window, structuredClone });
// its arrays and objects come from another realm: compared as plain data
const plain = (value) => JSON.parse(JSON.stringify(value));
const pages = Object.fromEntries(Object.entries(window.AniiProfilePage).map(([name, value]) => [name, typeof value === "function" ? (...args) => plain(value(...args) ?? null) : plain(value)]));
const ids = (page) => page.blocks.map((block) => `${block.id}${block.hidden ? " (hidden)" : ""}`);

const PAGE = {
  look: { background: "coral", color: "gold", font: "bold", picture: "1021204" },
  headline: " Hello  ",
  line: "One line",
  blocks: [
    { id: "aniimo-1", type: "aniimo", size: "wide", title: "Mine", form: "1021204", text: "Two\r\nlines" },
    { id: "about", type: "about", size: "third" },
    { id: "photos", type: "photos", size: "full", height: "medium", title: "Seen on the way" },
    { id: "sim", type: "sim", size: "half", hidden: true },
    { id: "text-1", type: "text", size: "half", text: "<b>plain</b>" },
  ],
};

test("the site's own page, and a page from before with its cards arranged", () => {
  const first = pages.pageOf(null, { order: [], hidden: [] });
  assert.deepEqual(ids(first), SITE_BLOCKS.slice());
  assert.deepEqual(first.look, { background: "plains", color: "mint", font: "classic" });
  const kept = pages.pageOf(null, { order: ["photos", "sim", "gone-card"], hidden: ["interlink"], widths: { sim: 2 }, heights: { photos: "tall" } });
  assert.deepEqual(ids(kept).slice(0, 3), ["about", "photos", "sim"]);
  assert.deepEqual(kept.blocks[1], { id: "photos", type: "photos", size: "full", height: "tall" });
  assert.equal(kept.blocks[2].size, "full");
  assert.ok(ids(kept).includes("interlink (hidden)"));
  // a card the site adds later goes last and shows; the saved page isn't touched
  const saved = cleanProfilePage(PAGE);
  const drawn = pages.pageOf(saved, null);
  assert.deepEqual(ids(drawn).slice(0, 5), ["aniimo-1", "about", "photos", "sim (hidden)", "text-1"]);
  assert.deepEqual(new Set(ids(drawn).slice(5)), new Set(["trophies", "interlink", "eggheist", "collection", "history"]));
  assert.equal(saved.blocks.length, 5);
});

test("moving, adding, sizing: hidden and empty cards are stepped over, the page before stays as it was", () => {
  const page = cleanProfilePage(PAGE);
  assert.deepEqual(ids(pages.moveBlock(page, "photos", { step: 1 })), ["aniimo-1", "about", "sim (hidden)", "text-1", "photos"]);
  assert.deepEqual(ids(pages.moveBlock(page, "photos", { step: -1, skip: ["about"] })), ["photos", "aniimo-1", "about", "sim (hidden)", "text-1"]);
  assert.deepEqual(ids(pages.moveBlock(page, "text-1", { step: 1 })), ids(page));
  assert.deepEqual(ids(pages.moveBlock(page, "text-1", { before: "about" })), ["aniimo-1", "text-1", "about", "photos", "sim (hidden)"]);
  assert.equal(ids(pages.moveBlock(page, "aniimo-1", { before: "" })).at(-1), "aniimo-1");
  assert.equal(page.blocks[0].id, "aniimo-1");
  let more = page;
  for (let count = 0; count < 10; count += 1) more = pages.addBlock(more, "text").page;
  assert.equal(more.blocks[0].id, "text-11");
  assert.equal(pages.addBlock(more, "aniimo"), null);
  assert.ok(cleanProfilePage(more), "the server takes as many as the page offers");
  assert.deepEqual([0.1, 0.45, 0.6, 0.95].map((share) => window.AniiProfilePage.sizeAt(share)), ["third", "half", "wide", "full"]);
});

test("what may be saved: plain text within its lengths, known looks and blocks, each once", () => {
  const page = cleanProfilePage(PAGE);
  assert.equal(page.headline, "Hello");
  assert.equal(page.blocks[0].text, "Two\nlines");
  assert.equal(page.blocks[4].text, "<b>plain</b>");
  assert.deepEqual(storedProfilePage(JSON.stringify({ profilePage: page })), page);
  assert.equal(storedProfilePage("not json"), null);
  const bad = (change) => { const raw = structuredClone(PAGE); change(raw); return cleanProfilePage(raw); };
  assert.equal(bad((raw) => { raw.headline = "x".repeat(81); }), null);
  assert.equal(bad((raw) => { raw.look.background = "url(https://example.com/a.png)"; }), null);
  assert.equal(bad((raw) => { raw.look.color = "#ff0000"; }), null);
  assert.equal(bad((raw) => { raw.blocks[4].text = "x".repeat(1001); }), null);
  assert.equal(bad((raw) => { raw.blocks[0].form = "../1"; }), null);
  assert.equal(bad((raw) => { raw.blocks[1].size = "huge"; }), null);
  assert.equal(bad((raw) => { raw.blocks.push({ id: "about", type: "about" }); }), null);
  assert.equal(bad((raw) => { raw.blocks.push({ id: "html-1", type: "html", text: "x" }); }), null);
  assert.equal(cleanProfilePage([]), null);
});

test("a visitor gets no hidden block, no words while About me is private, no photo while the photos are", () => {
  const page = cleanProfilePage({ ...PAGE, look: { ...PAGE.look, background: "photo:abc_1" } });
  const all = pageForVisitor(page, { about: true, photos: true });
  assert.deepEqual(ids(all), ["aniimo-1", "about", "photos", "text-1"]);
  assert.equal(all.look.background, "photo:abc_1");
  const less = pageForVisitor(page, { about: false, photos: false, hidden: ["photos"] });
  assert.deepEqual([less.headline, less.line, less.look.background, less.blocks], ["", "", "plain", []]);
  assert.equal(pageForVisitor(page, { about: false, photos: true }).blocks[0].title, undefined);
  assert.deepEqual(layoutOfPage(page), { order: ["about", "photos", "sim"], hidden: ["sim"], widths: { photos: 3 }, heights: { photos: "medium" } });
  assert.equal(pageForVisitor(null, {}), null);
});

// ---- the API, on an in-memory database with every migration
const OWNER = "111111111111111111";
const OTHER = "222222222222222222";
const session = (id) => id[0].repeat(48);
async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = resolve(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) sqlite.exec(readFileSync(resolve(dir, file), "utf8"));
  const statement = (sql, values = []) => ({
    async first() { return sqlite.prepare(sql).get(...values) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...values) }; },
    async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }; },
  });
  const DB = { prepare: (sql) => ({ ...statement(sql), bind: (...values) => statement(sql, values) }), async batch(list) { return Promise.all(list.map((item) => item.run())); } };
  const now = Math.floor(Date.now() / 1000);
  for (const id of [OWNER, OTHER]) {
    sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, NULL, ?, ?)").run(id, `u${id[0]}`, `Name ${id[0]}`, now, now);
    sqlite.prepare("INSERT INTO profiles (discord_id, display_name, bio, is_public, public_id, created_at, updated_at) VALUES (?, ?, 'Old text', 1, ?, ?, ?)").run(id, `Name ${id[0]}`, `pubpubpub${id[0]}`, now, now);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session(id))));
    sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(Buffer.from(digest).toString("base64url"), id, now, now + 3600);
  }
  const call = async (path, { as = "", method = "GET", body } = {}) => {
    const response = await worker.fetch(new Request(`https://aniilogs-api.pages.dev${path}`, {
      method,
      headers: { origin: "https://aniilogs.github.io", ...(as ? { authorization: `Bearer ${session(as)}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }), { DB, PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io", LEADERBOARD_PUBLIC: "true" }, { waitUntil() {}, passThroughOnException() {} });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  return { sqlite, call };
}

test("saving the page: signed in only, checked, with the About me text; visitors get what's public", async () => {
  const { sqlite, call } = await setup();
  const put = (body, as = OWNER) => call("/api/profile/page", { as, method: "PUT", body });
  assert.equal((await put(PAGE, "")).status, 401);
  assert.equal((await call("/api/profile/overview", { as: OWNER })).body.page, null);
  const saved = await put({ ...PAGE, bio: "New text" });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.page.headline, "Hello");
  const own = (await call("/api/profile/overview", { as: OWNER })).body;
  assert.deepEqual(own.page, saved.body.page);
  assert.equal(own.profile.bio, "New text");
  assert.deepEqual(own.layout.hidden, ["sim"]);
  const seen = (await call("/api/profiles/pubpubpub1", { as: OTHER })).body;
  assert.deepEqual(ids(seen.page), ["aniimo-1", "about", "photos", "text-1"]);
  // without a bio the text stays; an empty one clears it
  await put(PAGE);
  assert.equal((await call("/api/profile/overview", { as: OWNER })).body.profile.bio, "New text");
  await put({ ...PAGE, bio: "" });
  assert.ok(!(await call("/api/profile/overview", { as: OWNER })).body.profile.bio);
  // refused: nothing changes, and the answer has its code for the 13 languages
  const refused = await put({ ...PAGE, headline: "x".repeat(200) });
  assert.deepEqual([refused.status, refused.body.code], [400, "profile_page_part_invalid"]);
  const gone = await put({ ...PAGE, look: { ...PAGE.look, background: "photo:someone-elses" } });
  assert.deepEqual([gone.status, gone.body.code], [400, "profile_page_photo_gone"]);
  assert.deepEqual((await call("/api/profile/overview", { as: OWNER })).body.page, saved.body.page);
  // a private About me: none of the player's own words
  sqlite.prepare("UPDATE profiles SET preferences_json = json_set(preferences_json, '$.visibility', json(?)) WHERE discord_id = ?")
    .run(JSON.stringify({ mode: "custom", parts: ["photos"] }), OWNER);
  const less = (await call("/api/profiles/pubpubpub1", { as: OTHER })).body;
  assert.equal(less.page.headline, "");
  assert.ok(!JSON.stringify(less).includes("Two\\nlines") && !JSON.stringify(less).includes("Seen on the way"));
});

test("a hidden Battle History sends no runs to visitors, though My runs is public", async () => {
  const { sqlite, call } = await setup();
  sqlite.prepare("UPDATE profiles SET preferences_json = '{\"runsPublic\":true}' WHERE discord_id = ?").run(OWNER);
  const seen = async () => [(await call("/api/profiles/pubpubpub1/history")).status, (await call("/api/profiles/pubpubpub1")).body.parts.includes("history")];
  assert.deepEqual(await seen(), [200, true]);
  const history = (hidden) => ({ ...PAGE, blocks: [...PAGE.blocks, { id: "history", type: "history", ...(hidden ? { hidden } : {}) }] });
  assert.equal((await call("/api/profile/page", { as: OWNER, method: "PUT", body: history(true) })).status, 200);
  assert.deepEqual(await seen(), [404, false]);
  assert.equal((await call("/api/profile/history", { as: OWNER })).status, 200);
  await call("/api/profile/page", { as: OWNER, method: "PUT", body: history(false) });
  assert.deepEqual(await seen(), [200, true]);
});

test("every trophy's title is in the catalogue the profile page loads", () => {
  const texts = new Set(Object.values(JSON.parse(read("public/i18n/en/home.json"))));
  const labels = [...read("src/index.js").matchAll(/label: "((?:Best|Fastest) [^"]+)"/gu)].map((match) => match[1]);
  assert.ok(labels.length >= 7);
  for (const label of [...labels, "Fastest {trial}"]) assert.ok(texts.has(label), label);
});

test("the name form saves without touching the About me text", async () => {
  const { call } = await setup();
  const saved = await call("/api/profile", { as: OWNER, method: "PATCH", body: { displayName: "Name 1" } });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.profile.bio, "Old text");
});

test("the page's script: the player's words are drawn as text and never translated", () => {
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML/u);
  assert.match(script, /const playerText = \(tag, className, text\) => \{\n\s+const node = element\(tag, className, text\);\n\s+node\.dataset\.i18nSkip = "";/u);
  const home = read("public/index.html");
  assert.match(home, /<script src="\/profile\.js\?v=[^"]+" defer><\/script>\s*<script src="\/profile-page\.js\?v=[^"]+" defer><\/script>/u);
  // the page offers exactly what the server takes
  const names = (source, name) => [...new RegExp(`const ${name} = [^;]*;`, "u").exec(source)[0].matchAll(/\["([a-z]+)",/gu)].map((match) => match[1]);
  for (const color of names(script, "PAGE_COLORS")) assert.ok(cleanProfilePage({ ...PAGE, look: { ...PAGE.look, color } }), color);
  for (const font of names(script, "PAGE_FONTS")) assert.ok(cleanProfilePage({ ...PAGE, look: { ...PAGE.look, font } }), font);
  for (const background of [...names(script, "PAGE_BACKGROUNDS"), "plain"]) assert.ok(cleanProfilePage({ ...PAGE, look: { ...PAGE.look, background } }), background);
});
