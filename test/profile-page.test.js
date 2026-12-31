import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import vm from "node:vm";

import worker from "../src/index.js";
import { CAPTIONS_MAX, cleanLink, cleanProfilePage, keptPage, layoutOfPage, pageForVisitor, PHOTO_ORDER_MAX, SITE_BLOCKS, storedProfilePage } from "../src/profile-page.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const script = read("public/profile-page.js");
// the page as data: the first part of the page's script, which needs no document
const window = {};
vm.runInNewContext(script.slice(0, script.indexOf("// ---------------------------------------------------------------- drawing it")), { window, structuredClone, URL });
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

test("a page from before: only places a width has", () => {
  const odd = cleanProfilePage({ ...PAGE, blocks: [{ id: "sim", type: "sim", size: "half", column: 1 }, { id: "about", type: "about", size: "full", column: 0 }] });
  assert.deepEqual(odd.blocks.map((block) => block.column), [undefined, undefined]);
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
  assert.equal(bad((raw) => { raw.blocks[1].column = "4"; }), null);
  assert.equal(bad((raw) => { raw.blocks.push({ id: "about", type: "about" }); }), null);
  assert.equal(bad((raw) => { raw.blocks.push({ id: "html-1", type: "html", text: "x" }); }), null);
  assert.equal(cleanProfilePage([]), null);
});

test("links: only five sites, rebuilt from what was typed, and the page and the server agree on every one", () => {
  const good = {
    "discord.gg/abc-DEF1": "https://discord.gg/abc-DEF1",
    "https://discord.com/invite/abcdef?event=1": "https://discord.gg/abcdef",
    " HTTPS://WWW.YouTube.com/@Some.Name/ ": "https://www.youtube.com/@Some.Name",
    "https://youtube.com/@\u540d\u524d": "https://www.youtube.com/@%E5%90%8D%E5%89%8D",
    "https://youtu.be/abcdefghijk?si=x": "https://www.youtube.com/watch?v=abcdefghijk",
    "https://m.youtube.com/watch?list=1&v=abc_efg-ijk": "https://www.youtube.com/watch?v=abc_efg-ijk",
    "http://twitch.tv/some_name": "https://www.twitch.tv/some_name",
    "https://twitter.com/name#x": "https://x.com/name",
    "steamcommunity.com/id/name": "https://steamcommunity.com/id/name",
    "https://steamcommunity.com/profiles/76561190000000000/": "https://steamcommunity.com/profiles/76561190000000000",
  };
  for (const [typed, kept] of Object.entries(good)) {
    assert.equal(cleanLink(typed), kept, typed);
    assert.equal(pages.linkOf(typed)?.url, kept, typed);
    assert.equal(cleanLink(kept), kept, "a kept address stays as it is");
  }
  const bad = ["", "hello", "javascript:alert(1)", "https://example.com/", "https://discord.gg.example.com/abc", "https://example.com/discord.gg/abc", "https://name@x.com/name", "https://x.com:8443/name",
    "https://x.com/name/status/1", "https://www.youtube.com/redirect?q=https://example.com", "https://www.youtube.com/watch?v=../../x", "https://steamcommunity.com/linkfilter/?u=x", "https://twitch.tv/%2e%2e%2fx", "data:text/html,x", "https://discord.gg/%", "x".repeat(301)];
  for (const typed of bad) {
    assert.equal(cleanLink(typed), null, typed);
    assert.equal(pages.linkOf(typed), null, typed);
  }
  const page = cleanProfilePage({ ...PAGE, status: " Up\nlate ", links: ["x.com/name", "https://twitter.com/name"] });
  assert.deepEqual([page.status, page.links], ["Up late", ["https://x.com/name"]]);
  assert.deepEqual([cleanProfilePage(PAGE).status, cleanProfilePage(PAGE).links], ["", []], "a page from before has neither");
  assert.equal(cleanProfilePage({ ...PAGE, links: ["https://example.com/"] }), null);
  assert.equal(cleanProfilePage({ ...PAGE, links: "x.com/name" }), null);
  assert.equal(cleanProfilePage({ ...PAGE, links: Array(6).fill("x.com/name") }), null);
  assert.equal(cleanProfilePage({ ...PAGE, status: "x".repeat(81) }), null);
  const seen = (about) => { const { status, links } = pageForVisitor(page, { about, photos: true }); return [status, links]; };
  assert.deepEqual(seen(true), ["Up late", ["https://x.com/name"]]);
  assert.deepEqual(seen(false), ["", []]);
});

test("photos: a cover, the placed ones, then the rest as they come", () => {
  const ids = ["p6", "p5", "p4", "p3", "p2", "p1"];                    // newest first
  const shown = (choice) => { const { cover, list } = pages.photoOrder(ids, choice); return [cover, ...list].filter(Boolean).join(" "); };
  const move = (choice, id, where) => pages.movePhoto(ids, choice, id, where);
  assert.equal(shown({}), "p6 p5 p4 p3 p2 p1");
  assert.equal(shown({ cover: "p1", order: ["p3", "gone", "p1"] }), "p1 p3 p6 p5 p4 p2");
  // one step from anywhere, to the front, in front of another, last: exactly what was asked is what shows
  for (const choice of [{}, { order: ["p3", "p2"] }, { cover: "p4", order: ["p1"] }]) {
    const { list } = pages.photoOrder(ids, choice);
    for (const id of list) for (const where of [{ step: -1 }, { step: 1 }, ...list.filter((other) => other !== id).map((before) => ({ before })), { before: "" }]) {
      const rest = list.filter((other) => other !== id);
      const at = where.step ? list.indexOf(id) + where.step : where.before ? rest.indexOf(where.before) : rest.length;
      const order = move(choice, id, where);
      if (at < 0 || at > rest.length || at === list.indexOf(id)) { assert.equal(order, null); continue; }
      const want = [...rest.slice(0, at), id, ...rest.slice(at)];
      assert.deepEqual(pages.photoOrder(ids, { ...choice, order }).list, want, JSON.stringify([choice, id, where]));
    }
  }
  assert.deepEqual(move({}, "p4", { before: "p6" }), ["p4"], "only what was placed is kept: new photos come right after it");
  assert.equal(move({ cover: "p6" }, "p6", { step: 1 }), null);
  const many = Array.from({ length: 90 }, (_, index) => `m${index}`);
  assert.equal(pages.movePhoto(many, {}, "m80", { step: 1 }), null);
  assert.equal(pages.movePhoto(many, { order: many.slice(0, 60) }, "m80", { before: "m0" }).length, 60);
  assert.deepEqual(pages.coverPhoto(ids, { cover: "p1", order: ["p3", "p2"] }, "p3"), { cover: "p3", order: ["p1", "p2"] });
  assert.deepEqual(pages.coverPhoto(ids, { cover: "p1", order: ["p3"] }, "p1"), { cover: "", order: ["p1", "p3"] });

  const photos = (values) => cleanProfilePage({ ...PAGE, blocks: [{ id: "photos", type: "photos", ...values }] });
  const page = photos({ cover: "p1", order: ["p2", "p1", "p2", "p3"], captions: { p1: " Hello\nthere ", p2: "", p3: "Gone soon" } });
  assert.deepEqual(page.blocks[0], { id: "photos", type: "photos", size: "full", cover: "p1", order: ["p2", "p3"], captions: { p1: "Hello there", p3: "Gone soon" } });
  for (const bad of [{ cover: "../x" }, { order: "p1" }, { order: [1] }, { order: Array(61).fill("p1") }, { captions: [] }, { captions: { p1: 1 } }, { captions: { "a b": "x" } }, { captions: { p1: "x".repeat(121) } }]) assert.equal(photos(bad), null, JSON.stringify(bad));
  assert.equal(photos({ captions: Object.fromEntries(Array.from({ length: 201 }, (_, index) => [`c${index}`, "x"])) }), null);
  // visitors: nothing of a photo that is gone, no caption while About me is private
  const [seen] = pageForVisitor(page, { about: true, photos: true, photoIds: ["p1", "p2"] }).blocks;
  assert.deepEqual([seen.cover, seen.order, seen.captions], ["p1", ["p2"], { p1: "Hello there" }]);
  const [less] = pageForVisitor(page, { about: false, photos: true, photoIds: ["p2"] }).blocks;
  assert.deepEqual([less.cover, less.order, less.captions], [undefined, ["p2"], undefined]);
  // the page's limits are the server's
  assert.deepEqual([pages.PHOTO_ORDER_MAX, pages.CAPTIONS_MAX], [PHOTO_ORDER_MAX, CAPTIONS_MAX]);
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

test("Preview shows the page a visitor gets, whatever the player keeps to themselves", () => {
  const code = /function pageSeen\(page\) \{[^]*?\n\}\n/u.exec(read("public/profile-tabs.js"))[0];
  const seen = (page, kept, edit = { peeking: true }) => plain(new Function("ownPage", "keptPrivate", "AniiProfileBlocks", "page", `${code}; return pageSeen(page);`)(
    { edit }, () => kept, { isOwn: (block) => ["text", "aniimo", "photo", "line"].includes(block.type) }, page));
  const at = (page) => ({ ...page, v: 3, blocks: page.blocks.map(({ size, column, height, stand, ...block }, index) => ({ ...block, on: "all", at: [0, index * 100, 1180, 80] })) });
  const page = cleanProfilePage(at({ ...PAGE, status: "Hello there", links: ["x.com/someone"], look: { ...PAGE.look, background: "photo:abcdefgh" } }));
  page.blocks = page.blocks.map((block) => (block.id === "photos" ? { ...block, captions: { abcdefgh: "A day out" } } : block));
  for (const about of [true, false]) for (const photos of [true, false]) {
    const visitor = plain(pageForVisitor(page, { about, photos, photoIds: ["abcdefgh"] }));
    const preview = seen(page, { about: !about, photos: !photos });
    // of what the player keeps to themselves both have only the place
    const bare = ({ gone, type, id, on, at: place, ...rest }) => (gone || type === "gone" || (!about && type === "about") ? { on, at: place } : { id, type, on, at: place, ...rest });
    for (const one of [preview, visitor]) one.blocks = one.blocks.filter((block) => !block.hidden).map(bare).sort((a, b) => a.at[1] - b.at[1]);
    assert.deepEqual(preview, visitor, `about ${about}, photos ${photos}`);
  }
  assert.deepEqual(seen(page, { about: true, photos: true }, { peeking: false }), plain(page));
});

test("Edit profile: what the last save said goes with the next change, and a missing name opens its tab", () => {
  const code = (name) => new RegExp(`function ${name}\\([^]*?\\n\\}\\n`, "u").exec(script)[0];
  assert.match(code("noteStep"), /pagePart\("status"\)\.textContent = "";/u);
  assert.match(code("startEditing"), /"\[data-overview-status\]"\)\.textContent = "";/u);
  assert.match(script, /if \(!profileDisplayName\.value\.trim\(\)\) \{ failed = "Enter a display name\."; openEditTab\("who"\); profileDisplayName\.focus\(\); \}/u);
  // Undo and Redo change the page as well
  assert.match(/\[\["undo", "undo", "redo"\][^]*?\n\}\);\n/u.exec(script)[0], /if \(!step\) return;\n  pagePart\("status"\)\.textContent = "";/u);
});

test("an Aniimo without a portrait shows the picture of its own page, and its head only when that is missing too", () => {
  const code = /      const left = \[contentFile[^]*?\n      \}\);\n/u.exec(script)[0];
  const run = (icon, fails) => {
    const classes = new Set(), kept = { look: "" }, picture = { src: "portrait", removed: false, remove() { this.removed = true; }, addEventListener(_, act) { this.fail = act; }, parentElement: { classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) } } };
    new Function("contentFile", "known", "picture", "kept", code)((path) => path, { id: "1068300", icon }, picture, kept);
    for (let i = 0; i < fails; i += 1) picture.fail();
    return [picture.src, [...classes].join(" "), Boolean(kept.gone), picture.removed];
  };
  assert.deepEqual(run("head.webp", 0), ["portrait", "", false, false]);
  assert.deepEqual(run("head.webp", 1), ["assets/aniimo-art/large/1068300.webp", "is-whole", false, false]);
  assert.deepEqual(run("head.webp", 2), ["head.webp", "is-head", false, false]);
  assert.deepEqual(run("head.webp", 3).slice(2), [true, true]);
  assert.deepEqual(run("", 2).slice(2), [true, true]);
  assert.match(read("public/profile-faces.js"), /assets\/profile\/aniimo\/\$\{form\}\.webp`\), faceFile\(`assets\/aniimo-art\/large\/\$\{form\}\.webp`\), faceFile\(icons/u);
});

test("Edit profile: after Preview the player is back on their own tab, with Cancel as well", () => {
  const code = (name) => new RegExp(`function ${name}\\([^]*?\\n\\}\\n`, "u").exec(script)[0];
  const own = { tab: "season" };
  new Function("ownPage", "PROFILE_VIEW", "AniiProfileTabs", "window", `${/function backToOwnTab\(\) \{.*\}\n/u.exec(script)[0]}; backToOwnTab();`)(
    own, true, { fromAddress: (search) => (search === "?view=profile" ? "overview" : "wrong") }, { location: { search: "?view=profile" } });
  assert.equal(own.tab, "overview");
  assert.match(code("peekAsVisitor"), /if \(!on\) backToOwnTab\(\);\n  drawFixed\(\);/u);
  assert.match(code("stopEditing"), /if \(edit\.peeking\) \{ backToOwnTab\(\); drawFixed\(\); \}\n  drawPage\(\);/u);
});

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

test("reports: once per account, for staff only, who take the words off or close them", async () => {
  const { sqlite, call } = await setup();
  await call("/api/profile/page", { as: OWNER, method: "PUT", body: { ...PAGE, status: "Up late", links: ["x.com/name"], bio: "New text" } });
  const report = (as, id = "pubpubpub1", body = { reason: "  Rude\n words " }) => call(`/api/profiles/${id}/report`, { as, method: "POST", body });
  assert.deepEqual([(await report("")).status, (await report("")).body.code], [401, "sign_in_to_report_a_page"]);
  assert.deepEqual([(await report(OWNER)).status, (await report(OTHER, "pubpubpub9")).status], [400, 404]);
  // by the profile's id or by its character's UID: the same page
  sqlite.prepare("INSERT INTO game_characters (game_uid, discord_id, character_name, source, linked_at, last_seen_at) VALUES ('1000001', ?, 'Sample', 'meter', 1, 1)").run(OWNER);
  assert.equal((await report(OTHER, "1000001")).status, 200);
  const again = await report(OTHER);
  assert.deepEqual([again.status, again.body.code], [409, "you_already_reported_this_page"]);
  const list = (as) => call("/api/admin/profile-reports", { as });
  const settle = (as, remove) => call("/api/admin/profile-reports/pubpubpub1", { as, method: "POST", body: { remove } });
  assert.deepEqual([(await list("")).status, (await list(OTHER)).status, (await settle(OTHER, true)).status], [403, 403, 403]);
  sqlite.prepare("INSERT INTO developer_roles (discord_id, role, granted_by_discord_id, created_at) VALUES (?, 'administrator', ?, 1)").run(OTHER, OTHER);
  const [page] = (await list(OTHER)).body.pages;
  assert.deepEqual([page.id, page.name, page.reports, page.reasons], ["pubpubpub1", "Sample", 1, ["Rude words"]]);
  for (const words of ["Hello", "Up late", "https://x.com/name", "Mine", "Two\nlines", "New text"]) assert.ok(page.words.includes(words), words);
  assert.ok(!JSON.stringify(page).includes(OTHER) && !JSON.stringify(page).includes(OWNER));
  // nothing wrong: the page stays, the report is gone
  assert.equal((await settle(OTHER, false)).status, 200);
  assert.deepEqual((await list(OTHER)).body.pages, []);
  assert.equal((await call("/api/profile/overview", { as: OWNER })).body.page.status, "Up late");
  // removed: no word of the player's is left, their look and blocks are
  await report(OTHER);
  assert.equal((await settle(OTHER, true)).status, 200);
  const after = (await call("/api/profile/overview", { as: OWNER })).body;
  assert.deepEqual([after.page.status, after.page.links, after.page.headline, after.profile.bio || ""], ["", [], "", ""]);
  assert.deepEqual([after.page.look, after.page.blocks.length], [PAGE.look, PAGE.blocks.length]);
  assert.ok(!/Two|Mine|plain</u.test(JSON.stringify(after.page.blocks)));
  // a deleted account takes its reports along
  await report(OTHER);
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.prepare("DELETE FROM users WHERE discord_id = ?").run(OTHER);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM profile_reports").get().n, 0);
});

test("the photos on the page itself show to visitors without the Photos block; the others, and a hidden block's, don't", async () => {
  const { sqlite, call } = await setup();
  for (const id of ["cover-0001", "inblock-01", "hidden-001", "others-001"]) {
    sqlite.prepare("INSERT INTO profile_photos (photo_id, discord_id, game_photo_id, size_bytes, photo_key, created_at) VALUES (?, ?, ?, 1, ?, 1)").run(id, OWNER, `game-${id}`, `photos/${id}`);
  }
  const page = (gallery) => ({
    v: 2, look: { background: "night", cover: "photo:cover-0001" }, headline: "Said", rows: [{ tab: "all", widths: [12], cover: true }, { tab: "photos", widths: [12] }],
    blocks: [{ id: "name", type: "name", row: 0, col: 0 }, { id: "quote", type: "quote", hidden: true }, { id: "photo-1", type: "photo", row: 1, col: 0, photo: "inblock-01" },
      { id: "photo-2", type: "photo", hidden: true, photo: "hidden-001" }, { id: "photos", type: "photos", ...(gallery ? { row: 1, col: 0 } : { hidden: true }) }],
  });
  const seen = async () => (await call("/api/profiles/pubpubpub1", { as: OTHER })).body;
  const file = async (id) => {
    const response = await worker.fetch(new Request(`https://aniilogs-api.pages.dev/api/photos/${id}`), {
      DB: { prepare: (sql) => ({ bind: (...values) => ({ async first() { return sqlite.prepare(sql).get(...values) ?? null; }, async all() { return { results: sqlite.prepare(sql).all(...values) }; } }) }) },
      EVIDENCE: { async get() { return { body: "x" }; } }, PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io", LEADERBOARD_PUBLIC: "true",
    }, { waitUntil() {}, passThroughOnException() {} });
    return response.status;
  };
  assert.equal((await call("/api/profile/page", { as: OWNER, method: "PUT", body: page(false) })).status, 200);
  const less = await seen();
  assert.deepEqual(less.photos.map((photo) => photo.id).sort(), ["cover-0001", "inblock-01"]);
  assert.deepEqual([less.page.look.cover, less.page.blocks.find((block) => block.id === "photo-1").photo, less.page.headline], ["photo:cover-0001", "inblock-01", ""]);
  assert.ok(!/hidden-001|others-001|Said/u.test(JSON.stringify(less)));
  assert.deepEqual([await file("cover-0001"), await file("inblock-01"), await file("hidden-001"), await file("others-001")], [200, 200, 404, 404]);
  // with the block all of them
  await call("/api/profile/page", { as: OWNER, method: "PUT", body: page(true) });
  assert.equal((await seen()).photos.length, 4);
  // photos kept private: none, wherever they stand
  sqlite.prepare("UPDATE profiles SET preferences_json = json_set(preferences_json, '$.visibility', json(?)) WHERE discord_id = ?").run(JSON.stringify({ mode: "custom", parts: ["about"] }), OWNER);
  const none = await seen();
  assert.deepEqual([none.photos, none.page.look.cover, /cover-0001|inblock-01/u.test(JSON.stringify(none))], [[], "", false]);
  assert.deepEqual([await file("cover-0001"), await file("inblock-01")], [404, 404]);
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
  // every training's name too: "Training of Fire" without its own entry is read as "{value} of {value2}"
  for (const text of Object.values(JSON.parse(read("public/i18n/en/names.json")))) texts.add(text);
  const names = [...read("src/index.js").matchAll(/name: "([^"]*\{element\}[^"]*)"/gu)].map((match) => match[1]);
  assert.ok(names.length >= 3);
  for (const name of new Set(names)) for (const element of ["Fire", "Water", "Grass"]) assert.ok(texts.has(name.replace("{element}", element)), `${name}, ${element}`);
  // two values side by side can't be told apart: "Week of 12월 16일" came out as "1 주2월 16일"
  assert.ok(!texts.has("Week of {start}{value}") && texts.has("Week of {start} – {end}"));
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
  assert.match(script, /field\.placeholder = tall \? pageText\(placeholder\)/u, "a textarea's hint is translated here: the site's translator skips it");
  const home = read("public/index.html");
  assert.match(home, /<script src="\/profile\.js\?v=[^"]+" defer><\/script>\s*<script src="\/profile-faces\.js\?v=[^"]+" defer><\/script>\s*<script src="\/profile-blocks\.js\?v=[^"]+" defer><\/script>\s*<script src="\/profile-page\.js\?v=[^"]+" defer><\/script>/u);
  // the page offers exactly what the server takes
  const names = (source, name) => [...new RegExp(`const ${name} = [^;]*;`, "u").exec(source)[0].matchAll(/\["([a-z]+)",/gu)].map((match) => match[1]);
  for (const color of names(script, "PAGE_COLORS")) assert.ok(cleanProfilePage({ ...PAGE, look: { ...PAGE.look, color } }), color);
  const rows = { v: 2, rows: [], blocks: [] };
  for (const font of names(script, "PAGE_FONTS")) assert.ok(cleanProfilePage({ ...rows, look: { font } }), font);
  for (const background of [...names(script, "PAGE_BACKGROUNDS"), "plain"]) assert.ok(cleanProfilePage({ ...PAGE, look: { ...PAGE.look, background } }), background);
});

test("a page of the new editor is kept in the old form too, for a server from before; staff take the words off both", async () => {
  const { sqlite, call } = await setup();
  const rows = { v: 2, look: { background: "color", color: "gold", font: "hand" }, status: "Up late", links: [], headline: "Hello", line: "",
    rows: [{ tab: "all", widths: [4, 8], cover: true }, { tab: "overview", widths: [12] }],
    blocks: [{ id: "quote", type: "quote", row: 0, col: 1, align: "right", stand: "top" }, { id: "text-1", type: "text", text: "Mine", row: 0, col: 0 }, { id: "about", type: "about", row: 1, col: 0 }, { id: "sim", type: "sim", hidden: true }] };
  const saved = (await call("/api/profile/page", { as: OWNER, method: "PUT", body: rows })).body.page;
  assert.equal(saved.blocks[0].stand, "top");
  const kept = () => JSON.parse(sqlite.prepare("SELECT preferences_json AS prefs FROM profiles WHERE discord_id = ?").get(OWNER).prefs);
  assert.deepEqual((await call("/api/profile/overview", { as: OWNER })).body.page, saved);
  const { rows: marked, ...old } = kept().profilePage;
  assert.equal(marked, true);
  assert.deepEqual([old.headline, old.status, old.look.background, old.look.font], ["Hello", "Up late", "plain", "classic"]);
  assert.deepEqual(old.blocks.map((block) => [block.id, block.size, Boolean(block.hidden)]), [["text-1", "third", false], ["about", "full", false], ["sim", "full", true]]);
  assert.deepEqual(cleanProfilePage(old), old);
  // a server from before saves the old form alone: that page counts from then on, and the rows are still there
  assert.equal(storedProfilePage(JSON.stringify({ ...kept(), profilePage: { ...old, headline: "Later" } })).headline, "Later");
  assert.deepEqual(keptPage(cleanProfilePage(old))[1], "null");
  // a page on the canvas: the same, and the rows from before are gone
  const free = { ...rows, v: 3, rows: undefined, phoneOwn: true, blocks: [{ id: "quote", type: "quote", on: "all", at: [600, 20, 380, 60], phone: [0, 0, 345, 54], align: "right" },
    { id: "text-1", type: "text", text: "Mine", on: "all", at: [0, 0, 500, 200, 1] }, { id: "about", type: "about", on: "overview", at: [0, 0, 1180, 95] }, { id: "sim", type: "sim", hidden: true, on: "season", at: [0, 0, 581, 400] }] };
  const canvas = (await call("/api/profile/page", { as: OWNER, method: "PUT", body: free })).body.page;
  assert.deepEqual(canvas.blocks, free.blocks);
  assert.deepEqual([canvas.v, canvas.phoneOwn], [3, true]);
  assert.deepEqual((await call("/api/profile/overview", { as: OWNER })).body.page, canvas);
  const { free: mark, ...before } = kept().profilePage;
  assert.deepEqual([mark, kept().profilePageRows ?? null], [true, null]);
  assert.deepEqual(before.blocks.map((block) => [block.id, block.size, Boolean(block.hidden)]), [["text-1", "half", false], ["about", "full", false], ["sim", "full", true]]);
  assert.deepEqual(cleanProfilePage(before), before);
  assert.equal(storedProfilePage(JSON.stringify({ ...kept(), profilePage: { ...before, headline: "Later" } })).headline, "Later");
  sqlite.prepare("INSERT INTO developer_roles (discord_id, role, granted_by_discord_id, created_at) VALUES (?, 'administrator', ?, 1)").run(OTHER, OTHER);
  assert.equal((await call("/api/admin/profile-reports/pubpubpub1", { as: OTHER, method: "POST", body: { remove: true } })).status, 200);
  assert.ok(!/Hello|Up late|Mine/u.test(JSON.stringify(kept())));
  assert.equal((await call("/api/profile/overview", { as: OWNER })).body.page.v, 3);
});
