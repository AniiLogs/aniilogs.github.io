// The mock-ups of planned features (public/preview/): their comments are the runs' threads, limits and staff tools
// (src/comments.js), and the mock-ups are shown in a frame that can't reach the site. Every account and name is made up.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import vm from "node:vm";

import worker from "../src/index.js";
import { cleanCommentText, MOCKUPS, mockupOf } from "../src/comments.js";

const ORIGIN = "https://aniilogs.app";
const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8").replace(/\r\n/gu, "\n");
const IDS = { ada: "100000000000000001", ben: "100000000000000002", admin: "100000000000000005", owner: "100000000000000006", dev: "100000000000000007" };
const SESSIONS = Object.fromEntries(Object.keys(IDS).map((key, index) => [key, String.fromCharCode(97 + index).repeat(48)]));
const DESIGN = "mockup-profile-B";       // (the profile's suggestions are open)
const WHOLE = "mockup-profile";

const realNow = Date.now;
let clock = realNow();
test.before(() => { Date.now = () => clock; });
test.after(() => { Date.now = realNow; });

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = resolve(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) sqlite.exec(readFileSync(resolve(dir, file), "utf8"));
  const statement = (sql, values = []) => ({
    async first() { return sqlite.prepare(sql).get(...values) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...values) }; },
    async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }; },
  });
  const DB = {
    prepare: (sql) => ({ ...statement(sql), bind: (...values) => statement(sql, values) }),
    async batch(list) { const out = []; for (const item of list) out.push(await item.run()); return out; },
  };
  const t = Math.floor(realNow() / 1000);
  for (const [key, id] of Object.entries(IDS)) {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SESSIONS[key])));
    sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, NULL, ?, ?)").run(id, key, null, t, t);
    sqlite.prepare("INSERT INTO profiles (discord_id, display_name, bio, is_public, created_at, updated_at) VALUES (?, ?, NULL, 0, ?, ?)").run(id, key, t, t);
    sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(Buffer.from(digest).toString("base64url"), id, t, t + 86400 * 30);
    sqlite.prepare("INSERT INTO game_characters (game_uid, discord_id, character_name, source, linked_at, last_seen_at, verified_at) VALUES (?, ?, ?, 'meter', ?, ?, ?)")
      .run(`9000000${id.at(-1)}`, id, `${key} character`, t, t, t);
  }
  for (const role of [["admin", "administrator"], ["dev", "developer"]]) {
    sqlite.prepare("INSERT INTO developer_roles (discord_id, role, granted_by_discord_id, created_at) VALUES (?, ?, ?, ?)").run(IDS[role[0]], role[1], IDS.owner, t);
  }
  return { sqlite, env: { DB, PUBLIC_SITE_ORIGIN: ORIGIN, ADMIN_DISCORD_IDS: IDS.owner } };
}
function call(env, path, { as, method = "GET", body, origin = ORIGIN } = {}) {
  const headers = new Headers();
  if (as) headers.set("authorization", `Bearer ${SESSIONS[as]}`);
  if (origin && method !== "GET") headers.set("origin", origin);
  if (body !== undefined) headers.set("content-type", "application/json");
  return worker.fetch(new Request(`https://api.aniilogs.example${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
}
async function post(env, thread, as, text, wait = 11_000) {
  clock += wait;
  return call(env, `/api/runs/${thread}/comments`, { as, method: "POST", body: { text } });
}
const json = async (response) => (await response).json();

test("only the known mock-ups and their designs have a thread", async () => {
  assert.deepEqual(mockupOf(DESIGN), { feature: "profile", design: "B", name: "Profile" });
  assert.deepEqual(mockupOf(WHOLE), { feature: "profile", design: "", name: "Profile" });
  assert.deepEqual(mockupOf("mockup-run-history-D"), { feature: "run-history", design: "D", name: "Run History in aLogs", closed: true });
  const { env, sqlite } = await setup();
  for (const id of ["mockup-run-history-Z", "mockup-run-history-b", "mockup-run-history-BB", "mockup-nothing", "mockup-constructor", "mockup-__proto__", "mockup-run-history-", "mockup-site-run-history-A"]) {
    assert.equal(mockupOf(id), null, id);
    assert.equal((await call(env, `/api/runs/${id}/comments`)).status, 404, id);
    assert.equal((await post(env, id, "ada", "hello")).status, 404, id);
  }
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM run_comments").get().n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM run_thread_members").get().n, 0);
});

test("anyone reads; writing needs a sign-in, the site's address, and keeps the runs' limits across all threads", async () => {
  const { env } = await setup();
  assert.equal((await post(env, DESIGN, null, "hello")).status, 401);
  clock += 11_000;
  assert.equal((await call(env, `/api/runs/${DESIGN}/comments`, { as: "ada", method: "POST", body: { text: "hello" }, origin: "https://evil.example" })).status, 403);
  assert.equal((await call(env, `/api/runs/${DESIGN}/comments`, { as: "ada", method: "POST", body: { text: "hello" }, origin: "null" })).status, 403, "the frame's own origin");
  assert.equal((await post(env, DESIGN, "ada", "x".repeat(1001))).status, 400);
  assert.equal((await post(env, DESIGN, "ada", "<img src=x onerror=alert(1)>")).status, 201);
  assert.equal((await post(env, WHOLE, "ada", "too soon", 500)).status, 429);
  assert.equal((await post(env, DESIGN, "ada", "<img src=x onerror=alert(1)>")).status, 409);
  assert.equal((await post(env, WHOLE, "ada", "the whole thing")).status, 201);
  const design = await json(call(env, `/api/runs/${DESIGN}/comments`));
  assert.equal(design.count, 1);
  assert.equal(design.comments[0].text, "<img src=x onerror=alert(1)>");
  assert.deepEqual(design.viewer, { signedIn: false, staff: false, banned: false, following: false, notifications: false });
  assert.doesNotMatch(JSON.stringify(design), new RegExp(IDS.ada, "u"), "no Discord id");
  assert.equal((await json(call(env, `/api/runs/${WHOLE}/comments`))).comments[0].text, "the whole thing");
  assert.equal((await json(call(env, "/api/runs/mockup-profile-A/comments"))).count, 0);
});

test("who commented hears about the next comment, with a way to the design; turning it off works", async () => {
  const { env } = await setup();
  await post(env, DESIGN, "ada", "first");
  assert.equal((await json(call(env, "/api/notifications/count", { as: "ada" }))).count, 0);
  await post(env, DESIGN, "ben", "second");
  const { count, entries } = await json(call(env, "/api/notifications", { as: "ada" }));
  assert.equal(count, 1);
  assert.equal(entries[0].title, "Profile · Design B");
  assert.deepEqual(entries[0].mockup, { feature: "profile", design: "B" });
  assert.equal(entries[0].runId, DESIGN);
  assert.equal(entries[0].relation, "commenter");
  assert.equal((await call(env, `/api/runs/${DESIGN}/thread/notifications`, { as: "ada", method: "PUT", body: { on: false } })).status, 200);
  assert.equal((await json(call(env, "/api/notifications", { as: "ada" }))).entries.length, 0);
  assert.equal((await call(env, `/api/runs/${DESIGN}/thread/notifications`, { as: "dev", method: "PUT", body: { on: true } })).status, 409, "nobody follows without a comment");
});

test("a mock-up whose suggestions are closed takes nothing new; what is there stays readable and its author's own", async () => {
  const { env, sqlite } = await setup();
  const closed = Object.keys(MOCKUPS).filter((feature) => MOCKUPS[feature].closed);
  assert.deepEqual(closed.sort(), ["leaderboards", "run-history", "site-run-history", "team-builder"]);
  for (const feature of closed) {
    const thread = `mockup-${feature}`;
    const page = readFileSync(resolve(import.meta.dirname, "..", "public", "preview", feature, "index.html"), "utf8");
    assert.match(page, /<p class="pv-until">Suggestions are closed\. Thank you for every idea!<\/p>/u, feature);
    for (const as of ["ada", "owner"]) {
      const answer = await post(env, thread, as, "one more idea");
      assert.deepEqual([answer.status, (await answer.json()).error], [403, "Suggestions are closed. Thank you for every idea!"], `${feature}, ${as}`);
    }
    // one written before
    await post(env, WHOLE, "ada", `about ${feature}`);
    sqlite.prepare("UPDATE run_comments SET thread_key = ? WHERE thread_key = ?").run(thread, WHOLE);
    const shown = await json(call(env, `/api/runs/${thread}/comments`, { as: "ada" }));
    assert.deepEqual([shown.closed, shown.comments.map((comment) => comment.text)], [true, [`about ${feature}`]]);
    assert.equal((await call(env, `/api/comments/${shown.comments[0].id}`, { as: "ada", method: "DELETE" })).status, 200);
  }
  assert.equal((await json(call(env, `/api/runs/${WHOLE}/comments`))).closed, undefined, "the open one says nothing");
});

test("staff hide a comment in its thread, others can't; nobody gets a list of all mock-ups' comments", async () => {
  const { env } = await setup();
  await post(env, DESIGN, "ada", "about B");
  const [{ id }] = (await json(call(env, `/api/runs/${DESIGN}/comments`))).comments;
  assert.equal((await call(env, `/api/comments/${id}/report`, { as: "ben", method: "POST", body: { reason: "rude" } })).status, 200);
  for (const as of ["ben", "dev"]) assert.equal((await call(env, `/api/comments/${id}`, { as, method: "PATCH", body: { hidden: true } })).status, 403, as);
  assert.equal((await call(env, `/api/comments/${id}`, { as: "ben", method: "DELETE" })).status, 403);
  assert.equal((await call(env, `/api/comments/${id}`, { as: "admin", method: "PATCH", body: { hidden: true } })).status, 200);
  assert.equal((await json(call(env, `/api/runs/${DESIGN}/comments`))).count, 0);
  assert.equal((await call(env, "/api/admin/comments/mockups", { as: "owner" })).status, 404);
});

test("up to 1000 characters on a mock-up, whole in the thread, the reports and the repeat check, and gone when deleted; 500 on a run", async () => {
  const { env, sqlite } = await setup();
  const long = `${"🐾".repeat(499)}ab${"é".repeat(499)}`;
  assert.equal([...long].length, 1000);
  assert.equal((await post(env, DESIGN, "ada", `${long}x`)).status, 400);
  const made = await json(post(env, DESIGN, "ada", long));
  assert.equal(made.comment.text, long);
  const stored = sqlite.prepare("SELECT length(body) AS a, length(body_more) AS b FROM run_comments").get();
  assert.deepEqual([stored.a, stored.b], [500, 500]);
  assert.equal((await json(call(env, `/api/runs/${DESIGN}/comments`))).comments[0].text, long);
  assert.equal((await post(env, DESIGN, "ada", long)).status, 409);
  await call(env, `/api/comments/${made.comment.id}/report`, { as: "ben", method: "POST", body: {} });
  assert.equal((await json(call(env, "/api/admin/comments/reports", { as: "admin" }))).comments[0].text, long);
  assert.equal((await call(env, `/api/comments/${made.comment.id}`, { as: "ada", method: "DELETE" })).status, 200);
  assert.deepEqual({ ...sqlite.prepare("SELECT body, body_more FROM run_comments").get() }, { body: "", body_more: null });
  assert.equal((await post(env, WHOLE, "ada", "short")).status, 201);
  assert.equal(sqlite.prepare("SELECT body_more FROM run_comments WHERE thread_key = ?").get(WHOLE).body_more, null);
  assert.deepEqual(cleanCommentText("x".repeat(501)), { error: "A comment can be at most 500 characters." });
});

test("the page, the API and the files name the same mock-ups; each has its page and its card", () => {
  const source = read("preview/preview.js");
  const list = vm.runInNewContext(`(${/const MOCKUPS = (\{[\s\S]*?\n {2}\});/u.exec(source)[1]})`);
  assert.deepEqual(Object.fromEntries(Object.entries(list).map(([key, { designs }]) => [key, designs])),
    Object.fromEntries(Object.entries(MOCKUPS).map(([key, { designs }]) => [key, designs])));
  const folders = (path) => readdirSync(new URL(`../public/${path}`, import.meta.url), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  assert.deepEqual(folders("preview/mock/").sort(), [...new Set(Object.entries(list).map(([key, { frame }]) => frame || key))].sort());
  assert.deepEqual(folders("preview/").filter((name) => name !== "mock").sort(), Object.keys(MOCKUPS).sort());
  for (const [feature, { start, designs }] of Object.entries(list)) {
    assert.ok(designs.includes(start) && Boolean(designs) === Boolean(start), feature);
    const live = /data-preview-live>([\s\S]*?)<\/script>/u.exec(read(`preview/${feature}/index.html`))?.[1];
    if (designs && live) assert.equal(start, JSON.parse(live).design, `${feature}: opens on the live design`);
    assert.ok(`mockup-${feature}-A`.length <= 40, "fits a thread id");
    assert.ok(read("preview/index.html").includes(`href="/preview/${feature}/"`), feature);
    assert.ok(read(`preview/${feature}/index.html`).includes(`data-mockup="${feature}"`), feature);
    // its own link picture, for the link on Discord
    assert.ok(read(`preview/${feature}/index.html`).includes(`<meta property="og:image" content="https://aniilogs.app/preview/${feature}/card.png">`), feature);
    const card = readFileSync(new URL(`../public/preview/${feature}/card.png`, import.meta.url));
    assert.deepEqual([card.readUInt32BE(16), card.readUInt32BE(20)], [1200, 630], feature);
    assert.ok(card.length < 600_000, feature);
  }
});

test("the frame: scripts only, no site origin, and the headers say the same when a mock-up is opened by itself", () => {
  for (const feature of Object.keys(MOCKUPS)) {
    const html = read(`preview/${feature}/index.html`);
    assert.deepEqual([...html.matchAll(/sandbox="([^"]*)"/gu)].map((match) => match[1]), ["allow-scripts"], feature);
    assert.equal(html.match(/<iframe/gu).length, 1);
  }
  const block = read("_headers").split(/\n(?=\S)/u).find((part) => part.startsWith("/preview/mock/*\n"));
  assert.match(block, /^ {2}! Content-Security-Policy\n {2}! X-Frame-Options$/mu);
  const policy = /^ {2}Content-Security-Policy: (.+)$/mu.exec(block)[1].split("; ");
  for (const part of ["sandbox allow-scripts", "default-src 'none'", "connect-src 'none'", "form-action 'none'", "frame-ancestors 'self'", "script-src 'self'"]) assert.ok(policy.includes(part), part);
  // the one exception: the Team Builder's mock-up reads the live content files, by the same policy otherwise
  const own = read("_headers").split(/\n(?=\S)/u).find((part) => part.startsWith("/preview/mock/team-builder/*\n"));
  assert.match(own, /^ {2}! Content-Security-Policy$/mu);
  assert.equal(/^ {2}Content-Security-Policy: (.+)$/mu.exec(own)[1], policy.join("; ").replace("connect-src 'none'", "connect-src https://aniilogs-api.pages.dev/api/content/"));
  assert.equal(read("_headers").match(/^\/preview\/mock\//gmu).length, 2);
  assert.match(read("preview/preview.js"), /event\.source !== frame\.contentWindow \|\| event\.data\?\.mockup !== folder\) return;\s+views\.mock\?\.drawn\(\);\s+if \(known\(event\.data\.design\) && !root\.classList\.contains\("is-live"\)\) setDesign\(event\.data\.design\);/u);
  // the loader goes at the first message, and after ten seconds in any case
  assert.match(read("preview/preview.js"), /const drawn = \(\) => loader\.remove\(\);\s+window\.setTimeout\(drawn, LOADER_MS\);/u);
  assert.match(read("preview/preview.js"), /const LOADER_MS = 10_000;/u);
});

// The policy of a rule in public/_headers, and what it takes away first.
const headerRule = (path) => read("_headers").split(/\n(?=\S)/u).find((part) => part.startsWith(`${path}\n`));
const policyOf = (path) => /^ {2}Content-Security-Policy: (.+)$/mu.exec(headerRule(path))[1];

test("a design that is live is the site's own page, in a frame that reaches nothing of the visitor's", () => {
  const lives = Object.keys(MOCKUPS).filter((feature) => read(`preview/${feature}/index.html`).includes("data-preview-live"));
  assert.deepEqual(lives.sort(), ["leaderboards", "profile", "site-run-history", "team-builder"]);
  // the leaderboards: the real page and its real boards, nothing kept
  const boards = JSON.parse(/<script type="application\/json" data-preview-live>([\s\S]*?)<\/script>/u.exec(read("preview/leaderboards/index.html"))[1]);
  assert.deepEqual(boards, { design: "A", page: "/leaderboard/?embed=app", storage: {} });
  assert.match(read("preview/leaderboards/index.html"), /<span class="pv-badge pv-badge-live">/u);
  const scripts = [...read("leaderboard/index.html").matchAll(/<script src="([^"?]+)[^"]*"[^>]* defer><\/script>/gu)].map((found) => found[1]);
  assert.equal(scripts[0], "/explorer/in-frame.js", "before every script that could ask for the storage");
  const html = read("preview/team-builder/index.html");
  const live = JSON.parse(/<script type="application\/json" data-preview-live>([\s\S]*?)<\/script>/u.exec(html)[1]);
  assert.deepEqual([live.design, live.page], ["B", "/explorer/?view=team&embed=app"]);
  assert.ok(MOCKUPS["team-builder"].designs.includes(live.design), "its thread stays");
  // sample teams, one for each mode of the game that is not against players
  assert.deepEqual(Object.keys(live.storage), ["aniilogs:team-builder:v1"]);
  const { activeId, loadouts } = live.storage["aniilogs:team-builder:v1"];
  assert.deepEqual(loadouts.map(({ model }) => [model.mode, model.members.length]), [["standard", 4], ["interlink", 4], ["holosim", 5], ["eggheist", 4]]);
  assert.equal(activeId, loadouts[0].id);
  assert.ok(loadouts[3].model.talents && loadouts[3].model.gear, "Egg Heist with talents and gear");
  // the frame: no way to the site's storage, sign-in or address bar
  const source = read("preview/preview.js");
  const sandbox = /sandbox: "([^"]+)", src: live\.page/u.exec(source)[1].split(" ");
  assert.ok(sandbox.includes("allow-scripts"));
  for (const no of ["allow-same-origin", "allow-top-navigation", "allow-top-navigation-by-user-activation"]) assert.ok(!sandbox.includes(no), no);
  assert.doesNotMatch(source, /allow-same-origin/u);
  // what it gets to know of the visitor: language and theme
  assert.match(source, /\[settings\]: \{ language: mine\.language, theme: mine\.theme, customTheme: mine\.customTheme \}/u);
  // it says so in the place of "Mock-up, not the real thing yet"
  const texts = JSON.parse(read("i18n/en/preview.json"));
  assert.ok(html.includes(`<span class="pv-badge">Mock-up, not the real thing yet</span>\n        <span class="pv-badge pv-badge-live"><span>${texts["preview.live_page"]}</span> <span>${texts["preview.live_not_saved"]}</span></span>`));
  assert.match(read("preview/preview.css"), /\.pv-stage:not\(\.is-live\) \.pv-badge-live, \.pv-stage\.is-live \.pv-badge:not\(\.pv-badge-live\) \{ display: none; \}/u);
});

// the live profile and Run History: the start page's file with a made-up player, whom answers.js answers for
test("the live profile on its mock-up pages shows a made-up player: nothing is asked of the API", async () => {
  const texts = JSON.parse(read("i18n/en/preview.json"));
  for (const [feature, design, page] of [["profile", "B", "/?profile=sampleplayer1&embed=app"], ["site-run-history", "", "/?profile=sampleplayer1&history=1&embed=app"]]) {
    const html = read(`preview/${feature}/index.html`);
    const live = JSON.parse(/<script type="application\/json" data-preview-live>([\s\S]*?)<\/script>/u.exec(html)[1]);
    assert.deepEqual([live.design, live.page, live.storage], [design, page, {}], feature);
    assert.match(live.answers, /^\/preview\/mock\/profile\/answers\.js\?v=[\w.-]+$/u);
    assert.ok(html.includes(`pv-badge-live"><span>${texts["preview.live_page"]}</span> <span>${texts["preview.live_made_up"]}</span></span>`), feature);
  }
  assert.match(read("preview/preview.js"), /answers: live\.answers \}\)/u);
  const asked = [], scripts = [];
  const window = { origin: "null", name: JSON.stringify({ answers: "/preview/mock/profile/answers.js?v=1" }), parent: {}, location: { href: "https://aniilogs.app/?profile=sampleplayer1", pathname: "/", search: "?profile=sampleplayer1" },
    fetch: async (url) => { asked.push(url); return "real"; } };
  let click;
  const document = { createElement: () => ({}), head: { append: (node) => { if (node.src) scripts.push(node); } }, addEventListener: (type, run) => { click = run; } };
  vm.runInNewContext(read("explorer/in-frame.js"), { window, document, URL, URLSearchParams, Response });
  assert.deepEqual(scripts.map((script) => script.src), ["/preview/mock/profile/answers.js?v=1"]);
  vm.runInNewContext(read("preview/mock/profile/answers.js"), { window, Date, Math, URLSearchParams });
  scripts[0].onload();
  const get = async (path, options) => { const response = await window.fetch(`https://aniilogs-api.pages.dev/api${path}`, options); return [response.status, await response.json()]; };
  const [status, player] = await get("/profiles/sampleplayer1");
  assert.deepEqual([status, player.profile.displayName, player.leaderboards.interlinkParts.current.stars], [200, "Sample Player", 223]);
  const list = async (query) => (await get(`/profiles/sampleplayer1/history?${query}`))[1];
  const all = await list("page=1&limit=20&sort=played&order=desc");
  assert.deepEqual([all.runs.length, all.total, all.pages, all.totals.runs], [20, 64, 4, 64]);
  assert.equal(Object.values(all.days).reduce((sum, day) => sum + day.runs, 0), 64);
  const best = await list("page=1&limit=50&best=1&sort=result&order=desc");
  assert.ok(best.runs.every((run) => run.best) && best.runs[0].score === 36940);
  assert.equal(new Set(best.runs.map((run) => `${run.cycle} ${run.boss.id}`)).size, best.total, "one best a week and boss");
  assert.equal((await list(`page=1&limit=20&run=${(await list("page=3&limit=20")).runs[0].submissionId}`)).page, 3);
  assert.equal((await list("page=1&limit=20&mode=sim&q=nobody")).total, 0);
  // no such player, nothing can be sent, and the site's content files are the real ones
  assert.equal((await get("/profiles/someoneelse"))[0], 404);
  assert.equal((await get("/profiles/sampleplayer1", { method: "POST" }))[0], 404);
  assert.deepEqual(asked, []);
  assert.equal(await window.fetch("https://aniilogs-api.pages.dev/api/content/x.json"), "real");
  // Run History and back stay in the frame, another player's page opens a tab
  const follow = (href) => { const link = { target: "", href: `https://aniilogs.app${href}`, getAttribute: () => href }; click({ target: { closest: () => link } }); return link.target; };
  assert.deepEqual([follow("/?profile=sampleplayer1&history=1"), follow("/?profile=someoneelse"), follow("/guides/")], ["", "_blank", "_blank"]);
  // a frame's name can't bring a script from elsewhere
  for (const answers of ["https://example.com/a.js?v=1", "//example.com/preview/mock/a.js?v=1", "/preview/mock/../../x.js?v=1"]) {
    const none = [];
    vm.runInNewContext(read("explorer/in-frame.js"), { window: { origin: "null", name: JSON.stringify({ answers }), parent: {} }, document: { createElement: () => ({}), head: { append: (node) => none.push(node.src) }, addEventListener() {} } });
    assert.deepEqual(none, [undefined], answers);
  }
});

test("only the explorer, the leaderboards and the start page may stand in a frame, on the site's own pages, by the site's policy otherwise", () => {
  for (const path of ["/explorer/*", "/leaderboard/*", "/"]) {
    assert.equal(policyOf(path), policyOf("/*").replace("frame-ancestors 'none'", "frame-ancestors 'self'"));
    assert.match(headerRule(path), /^ {2}! Content-Security-Policy\n {2}! X-Frame-Options$/mu);
    assert.match(headerRule(path), /^ {2}X-Frame-Options: SAMEORIGIN$/mu);
  }
  assert.equal(read("_headers").match(/frame-ancestors 'self'/gu).length, 5, "these three and the mock-ups");
  assert.match(headerRule("/*"), /^ {2}X-Frame-Options: DENY$/mu);
  assert.match(policyOf("/*"), /frame-ancestors 'none'/u);
});

// explorer/in-frame.js, on a page of `origin`, in a frame or not, with what the frame's name says
function inFrame({ origin, framed = true, name = "" }) {
  const heard = [], styles = [], themes = [], real = { getItem: () => "the visitor's own" };
  const window = { origin, name, localStorage: real, sessionStorage: real, location: { href: "https://aniilogs.app/explorer/", pathname: "/explorer/", search: "" },
    AniiLogsTheme: { readPreferences: () => JSON.parse(window.localStorage.getItem("aniilogs:explorer:preferences:v1") || "{}"), apply: (...theme) => themes.push(theme) } };
  window.parent = framed ? {} : window;
  const document = { createElement: () => ({}), head: { append: (node) => styles.push(node.textContent) }, addEventListener: (type, run) => heard.push([type, run]) };
  vm.runInNewContext(read("explorer/in-frame.js"), { window, document, URL, URLSearchParams });
  return { window, real, heard, styles, themes };
}

test("the page in the frame keeps everything in memory; on the site itself nothing changes", () => {
  for (const page of [{ origin: "https://aniilogs.app", framed: false }, { origin: "https://aniilogs.app", framed: true }, { origin: "null", framed: false }]) {
    const { window, real, heard, styles, themes } = inFrame({ ...page, name: '{"localStorage":{"a":"1"}}' });
    assert.ok(window.localStorage === real && window.sessionStorage === real, JSON.stringify(page));
    assert.deepEqual([heard.length, styles.length, themes.length, window.name], [0, 0, 0, '{"localStorage":{"a":"1"}}']);
  }
  const settings = "aniilogs:explorer:preferences:v1";
  const start = { localStorage: { [settings]: '{"language":"de-DE","theme":"meadow"}', teams: "[1]" } };
  const { window, styles, themes, heard } = inFrame({ origin: "null", name: JSON.stringify(start) });
  const { localStorage: kept, sessionStorage: visit } = window;
  assert.deepEqual([kept.getItem("teams"), kept.getItem("other"), kept.length, kept.key(1), visit.length], ["[1]", null, 2, "teams", 0]);
  assert.deepEqual(themes, [["meadow", undefined]]);
  assert.match(styles[0], /--app-bar: 0px !important/u);
  kept.setItem("teams", 2);
  visit.setItem("once", "yes");
  // loaded again, the frame still has it: a "reload once" (theme-shell.js) can't turn into a loop
  const again = inFrame({ origin: "null", name: window.name }).window;
  assert.deepEqual([again.localStorage.getItem("teams"), again.sessionStorage.getItem("once")], ["2", "yes"]);
  again.localStorage.removeItem("teams");
  again.sessionStorage.clear();
  assert.deepEqual([again.localStorage.getItem("teams"), again.sessionStorage.length, JSON.parse(again.name)], [null, 0, { localStorage: { [settings]: start.localStorage[settings] }, sessionStorage: {} }]);
  // no name, or one that isn't from the mock-up page: an empty storage
  for (const name of ["", "x", "null"]) assert.equal(inFrame({ origin: "null", name }).window.localStorage.length, 0, name);
  // a link to another page opens a tab of its own, one within the page doesn't
  const [[type, click]] = heard;
  assert.equal(type, "click");
  const follow = (href, target = "") => { const link = { target, getAttribute: () => href }; click({ target: { closest: () => link } }); return link.target; };
  assert.deepEqual([follow("/guides/"), follow("#top"), follow("/a", "_self")], ["_blank", "", "_self"]);
  click({ target: { closest: () => null } });
});

test("the explorer gets its storage in the frame before any script of its own reads one", () => {
  const html = read("explorer/index.html");
  const deferred = [...html.replace(/<template[\s\S]*?<\/template>/gu, "").matchAll(/<script defer src="([^"?]+)/gu)].map((match) => match[1]);
  assert.equal(deferred[0], "./in-frame.js");
  assert.equal(/<script src="([^"?]+)[^>]* defer><\/script>/u.exec(read("index.html").slice(read("index.html").indexOf("app-config.js") + 1))[1], "/explorer/in-frame.js", "the start page: before the first script that reads one");
});

test("all designs stand in one row under the title, by letter and name, and the mock-ups hide their own switch there", () => {
  const source = read("preview/preview.js");
  const list = vm.runInNewContext(`(${/const MOCKUPS = (\{[\s\S]*?\n {2}\});/u.exec(source)[1]})`);
  for (const [feature, { designs, names = [], pick = "" }] of Object.entries(list)) {
    assert.equal(names.length, designs.length, `${feature}: a name for each design`);
    assert.equal(new Set(names).size, names.length, feature);
    assert.ok(designs.includes(pick), feature);
  }
  assert.match(source, /class: "pv-designs", role: "group", "aria-label": "Designs", "data-i18n-skip": ""/u, "the names are the same in every language");
  assert.match(source, /if \(designs\) root\.querySelector\("\.pv-bar"\)\.after\(row\);/u);
  assert.match(source, /button\.setAttribute\("aria-pressed", String\(button\.dataset\.letter === design\)\)/u);
  assert.match(read("preview/mock/team-builder/app.js"), /const dsw=\(\)=>IN\?'':/u);
  assert.match(read("preview/mock/team-builder/app.js"), /if\(IN\)S\.mode\|\|='normal'/u, "opens in a design, not on the page all five share");
  assert.match(read("preview/mock/leaderboards/app.js"), /const sw = \(\) => parent !== window \? "" :/u);
  assert.match(read("preview/mock/run-history/mock.js"), /\$\('designs'\)\.innerHTML = parent !== window \? '' :/u);
  assert.match(read("preview/mock/profile/mock.js"), /box\.hidden = PUBLIC && id === "v" && parent !== window;/u);
  assert.match(read("preview/mock/profile/mock.css"), /\.seg\[hidden\] \{ display: none; \}/u);
  // browsers keep these files for hours: a change needs a new address
  for (const mock of readdirSync(new URL("../public/preview/mock/", import.meta.url))) {
    for (const [, file] of read(`preview/mock/${mock}/index.html`).matchAll(/(?:src|href)="([^"]+\.(?:js|css)[^"]*)"/gu)) assert.match(file, /\?v=[\w.-]+$/u, `${mock}: ${file}`);
  }
});

test("what came of people's ideas stands above the comments, in every language, folded on a phone", () => {
  const texts = JSON.parse(read("i18n/en/preview.json"));
  const languages = readdirSync(new URL("../public/i18n/", import.meta.url), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  let notes = 0;
  for (const feature of Object.keys(MOCKUPS)) {
    const html = read(`preview/${feature}/index.html`), note = /<details class="pv-news" data-preview-news open>([\s\S]*?)<\/details>\s*<div class="pv-thread"/u.exec(html)?.[1];
    if (!note) { assert.ok(!html.includes("pv-news"), feature); continue; }
    notes += 1;
    const lines = [/<summary>([^<]+)<\/summary>/u.exec(note)[1], ...[...note.matchAll(/<li>([^<]+)<\/li>/gu)].map((match) => match[1])];
    assert.ok(lines.length > 1, feature);
    for (const line of lines) {
      const key = Object.keys(texts).find((id) => id.startsWith("preview.new_") && texts[id] === line);
      assert.ok(key, `${feature}: ${line}`);
      for (const language of languages) assert.ok(JSON.parse(read(`i18n/${language}/preview.json`))[key], `${language} ${key}`);
      // no promise, and nothing about when: only what is in the mock-up now
      assert.doesNotMatch(line, /\b(?:soon|will|coming|later)\b|[\u2013\u2014]/iu, line);
    }
  }
  assert.ok(notes > 0);
  assert.match(read("preview/preview.js"), /const news = find\("news"\);\s+if \(news && phone\.matches\) news\.open = false;/u);
});

test("a mock-up with one layout says so where the others have their designs, and links the one with four", () => {
  const texts = JSON.parse(read("i18n/en/preview.json"));
  for (const [feature, { designs }] of Object.entries(MOCKUPS)) {
    const row = /<\/div>\s*<p class="pv-one"><span>([^<]+)<\/span> <a href="([^"]+)">([^<]+)<\/a><\/p>\s*<div class="pv-body">/u.exec(read(`preview/${feature}/index.html`));
    if (designs) { assert.equal(row, null, feature); continue; }
    assert.deepEqual([row[1], row[3]], [texts["preview.one_layout"], texts["preview.four_layouts_in_alogs"]], feature);
    assert.equal(row[2], "/preview/run-history/");
    assert.equal(MOCKUPS["run-history"].designs.length, 4, "what the link says");
  }
});

test("by its link only: noindex, in no menu and no sitemap", () => {
  for (const page of ["preview/index.html", ...Object.keys(MOCKUPS).map((feature) => `preview/${feature}/index.html`)]) {
    assert.match(read(page), /<meta name="robots" content="noindex">/u, page);
    // the list says on each card what is live
    if (page !== "preview/index.html") assert.match(read(page), /Mock-up, not the real thing yet/u, page);
  }
  assert.match(read("_headers"), /^\/preview\/\*\n {2}X-Robots-Tag: noindex$/mu);
  assert.doesNotMatch(read("sitemap.xml"), /preview/u);
  assert.doesNotMatch(read("robots.txt"), /preview/u);
  for (const page of ["index.html", "explorer/index.html", "leaderboard/index.html", "more-tab.js", "site-chrome.js", "site-sidebar.js"]) assert.doesNotMatch(read(page), /\/preview\//u, page);
});

test("what people write reaches the page as text only; a mock-up asks nobody for anything", () => {
  assert.doesNotMatch(read("preview/preview.js"), /innerHTML|insertAdjacentHTML|outerHTML|document\.write/u);
  for (const feature of readdirSync(new URL("../public/preview/mock/", import.meta.url))) {
    for (const file of readdirSync(new URL(`../public/preview/mock/${feature}/`, import.meta.url))) {
      if (file === "alogs-mark.png") continue;                                   // our own mark
      assert.match(file, /\.(?:html|css|js|svg)$/u, `${file}: no pictures of the game in the repository`);
      assert.doesNotMatch(read(`preview/mock/${feature}/${file}`), feature === "team-builder" ? /XMLHttpRequest|document\.cookie|type="module"|<script>/u : /\bfetch\(|XMLHttpRequest|document\.cookie|type="module"|<script>/u, file);
    }
    assert.ok(!existsSync(new URL("../public/preview/mock/team-builder/data.js", import.meta.url)), "the game's texts and numbers stay out of the repository");
    assert.ok(existsSync(new URL(`../public/preview/mock/${feature}/index.html`, import.meta.url)));
  }
});
