import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import worker from "../src/index.js";

const ORIGIN = "https://aniilogs.github.io";
const IDS = { owner: "111111111111111111", tester: "222222222222222222", player: "333333333333333333", admin: "444444444444444444" };
const SESSIONS = { owner: "o".repeat(48), tester: "t".repeat(48), player: "p".repeat(48), admin: "a".repeat(48) };
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

async function tokenHash(token) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return Buffer.from(digest).toString("base64url");
}

// In-memory SQLite with every migration, the owner (ADMIN_DISCORD_IDS), a tester (developer role), an administrator and
// a player, each with Developer Mode on unless `devMode` leaves them out, and an aLogs app token each.
async function setup({ devMode = ["owner", "tester", "admin", "player"], keepSeed = false } = {}) {
  const sqlite = new DatabaseSync(":memory:");
  const dir = resolve(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) sqlite.exec(readFileSync(resolve(dir, file), "utf8"));
  // Most tests start from an empty list; migration 0028 seeds the first real one.
  if (!keepSeed) sqlite.exec("DELETE FROM beta_tests");
  const statement = (sql, values = []) => ({
    async first() { return sqlite.prepare(sql).get(...values) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...values) }; },
    async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }; },
  });
  const DB = {
    prepare: (sql) => ({ ...statement(sql), bind: (...values) => statement(sql, values) }),
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const row of statements) results.push(await row.run());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const now = Math.floor(Date.now() / 1000);
  for (const [key, discordId] of Object.entries(IDS)) {
    sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, NULL, ?, ?)").run(discordId, key, `${key} name`, now, now);
    sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(await tokenHash(SESSIONS[key]), discordId, now, now + 3600);
    const progress = { schemaVersion: 1, tracking: [], completed: [], preferences: { developerMode: devMode.includes(key) } };
    sqlite.prepare("INSERT INTO progress_snapshots VALUES (?, 1, ?, ?, ?)").run(discordId, JSON.stringify(progress), now, now);
  }
  sqlite.prepare("INSERT INTO developer_roles (discord_id, role, granted_by_discord_id, created_at) VALUES (?, 'developer', ?, 1)").run(IDS.tester, IDS.owner);
  sqlite.prepare("INSERT INTO developer_roles (discord_id, role, granted_by_discord_id, created_at) VALUES (?, 'administrator', ?, 1)").run(IDS.admin, IDS.owner);
  const objects = new Map();
  const EVIDENCE = {
    objects,
    async put(key, body, options) { objects.set(key, { bytes: new Uint8Array(await new Response(body).arrayBuffer()), meta: options }); },
    async get(key) { const o = objects.get(key); return o ? { body: o.bytes } : null; },
    async delete(key) { objects.delete(key); },
  };
  const env = { DB, EVIDENCE, PUBLIC_SITE_ORIGIN: ORIGIN, ADMIN_DISCORD_IDS: IDS.owner, SESSION_SECRET: "s".repeat(40), LEADERBOARD_PUBLIC: "true" };
  const site = (session, path, method = "POST") => worker.fetch(new Request(`https://api.aniilogs.example${path}`, {
    method, headers: { authorization: `Bearer ${session}`, origin: ORIGIN },
  }), env);
  const tokens = {};
  for (const key of Object.keys(IDS)) tokens[key] = (await (await site(SESSIONS[key], "/api/leaderboard/tokens")).json()).token;
  return { env, sqlite, objects, tokens };
}

// The aLogs app: its token, its own origin.
function app(env, token, path, { method = "GET", body, form } = {}) {
  const headers = { authorization: `Bearer ${token}`, origin: "http://tauri.localhost" };
  if (body) headers["content-type"] = "application/json";
  return worker.fetch(new Request(`https://api.aniilogs.example${path}`, { method, headers, body: form || (body && JSON.stringify(body)) }), env);
}

function betaForm({ kind = "beta-tests", tests, bugs, zip = ZIP, shots = {} } = {}) {
  const form = new FormData();
  form.set("kind", kind);
  form.set("uid", "302000105986");
  form.set("app_version", "0.1.28+rc.43");
  form.set("build", "RC43");
  if (tests) form.set("tests", JSON.stringify(tests));
  if (bugs) form.set("bugs", JSON.stringify(bugs));
  if (zip) form.set("logs", new Blob([zip], { type: "application/zip" }), "logs.zip");
  for (const [name, bytes] of Object.entries(shots)) form.append(name, new Blob([bytes]), `${name}.png`);
  return form;
}

const SEED = {
  build: "RC43",
  items: [
    { id: "meter-hp", title: "HP bar follows the game", how: "Fight any Alpha and watch the HP bar." },
    { id: "send-logs", title: "Send logs works", how: "Settings → Send logs.", details: "Attach one screenshot." },
  ],
};

test("the app account says who is a beta tester and what they may manage", async () => {
  const { env, tokens } = await setup({ devMode: ["owner", "tester"] });
  const account = async (who) => (await (await app(env, tokens[who], "/api/auth/app/account")).json());
  const owner = await account("owner");
  assert.equal(owner.beta, true);
  assert.ok(owner.permissions.includes("beta.manage"));
  const tester = await account("tester");
  assert.equal(tester.beta, true);
  assert.deepEqual(tester.permissions, []);
  // the administrator has the role, so Developer Mode being off doesn't matter; the player has no role
  assert.equal((await account("admin")).beta, true);
  assert.equal((await account("player")).beta, false);
  // the same two inside account, where installed aLogs (RC43/RC44) reads them
  assert.equal(owner.account.beta, true);
  assert.equal(owner.account.avatarUrl, null);                 // no Discord avatar on file: null (the app shows the logo)
  assert.deepEqual(owner.account.permissions, owner.permissions);
  assert.equal(tester.account.beta, true);
  assert.deepEqual(tester.account.permissions, []);
  assert.equal((await account("player")).account.beta, false);
});

test("the owner seeds and rewords the shared list; testers read it without retired tests or results", async () => {
  const { env, tokens } = await setup();
  assert.equal((await app(env, tokens.tester, "/api/beta/tests", { method: "POST", body: SEED })).status, 403);
  assert.equal((await app(env, tokens.admin, "/api/beta/tests", { method: "POST", body: SEED })).status, 403);
  assert.deepEqual(await (await app(env, tokens.owner, "/api/beta/tests", { method: "POST", body: SEED })).json(), { added: 2, updated: 0 });
  const reworded = { build: "RC44", items: [{ ...SEED.items[0], title: "HP bar matches the game" }, { id: "photos", title: "Photos upload", how: "Profile → add photo." }] };
  assert.deepEqual(await (await app(env, tokens.owner, "/api/beta/tests", { method: "POST", body: reworded })).json(), { added: 1, updated: 1 });
  assert.equal((await app(env, tokens.owner, "/api/beta/tests/send-logs/retire", { method: "POST", body: { retired: true } })).status, 200);
  assert.equal((await app(env, tokens.tester, "/api/beta/tests/photos/retire", { method: "POST", body: { retired: true } })).status, 403);
  // rewording a retired test leaves it retired
  await app(env, tokens.owner, "/api/beta/tests", { method: "POST", body: SEED });

  const tester = await (await app(env, tokens.tester, "/api/beta/tests")).json();
  assert.deepEqual(tester.items.map((item) => item.id).sort(), ["meter-hp", "photos"]);
  assert.ok(tester.items.every((item) => !("retired" in item) && !("results" in item)));
  const owner = await (await app(env, tokens.owner, "/api/beta/tests")).json();
  assert.deepEqual(Object.fromEntries(owner.items.map((item) => [item.id, item.retired])), { "meter-hp": false, "send-logs": true, photos: false });
  assert.deepEqual(owner.items.find((item) => item.id === "meter-hp").results, { working: 0, broken: 0 });
  assert.deepEqual(owner.items.find((item) => item.id === "send-logs").details, ["Attach one screenshot."]);
  assert.equal((await app(env, tokens.player, "/api/beta/tests")).status, 403);
});

test("testers send results with their logs: stored as a log report, with marks, summary and counts for the owner", async () => {
  const { env, sqlite, objects, tokens } = await setup();
  await app(env, tokens.owner, "/api/beta/tests", { method: "POST", body: SEED });
  const tests = [
    { id: "meter-hp", title: "HP bar follows the game", tested: true, working: false, note: "Stuck at 37%" },
    { id: "send-logs", title: "Send logs works", tested: true, working: true },
    { id: "photos", title: "Photos upload", tested: false, working: null },
  ];
  assert.equal((await app(env, tokens.tester, "/api/logs/beta", { method: "POST", form: betaForm({ tests, zip: null }) })).status, 400);
  assert.equal((await app(env, tokens.player, "/api/logs/beta", { method: "POST", form: betaForm({ tests }) })).status, 403);
  const sent = await app(env, tokens.tester, "/api/logs/beta", { method: "POST", form: betaForm({ tests }) });
  assert.equal(sent.status, 201);
  assert.equal(sent.headers.get("access-control-allow-origin"), "*");
  const { reportId } = await sent.json();
  const row = sqlite.prepare("SELECT kind, summary, discord_id AS discordId, body_json AS body FROM log_reports WHERE report_id = ?").get(reportId);
  assert.equal(row.kind, "beta-tests");
  assert.equal(row.summary, "RC43: 2 tested, 1 not working");
  assert.equal(row.discordId, IDS.tester);
  assert.equal(JSON.parse(row.body).tests[0].note, "Stuck at 37%");
  assert.ok(objects.has(`logs/${reportId}.zip`));

  const mine = (await (await app(env, tokens.tester, "/api/beta/tests")).json()).mine;
  assert.deepEqual(Object.keys(mine).sort(), ["meter-hp", "send-logs"]);
  assert.equal(mine["meter-hp"].working, false);
  assert.equal(mine["send-logs"].working, true);
  const owner = await (await app(env, tokens.owner, "/api/beta/tests")).json();
  assert.deepEqual(owner.items.find((item) => item.id === "meter-hp").results, { working: 0, broken: 1 });

  // the tester can't read the reports; an administrator and the owner can
  assert.equal((await app(env, tokens.tester, "/api/admin/log-reports")).status, 403);
  assert.equal((await app(env, tokens.admin, "/api/admin/log-reports")).status, 200);
  assert.equal((await app(env, tokens.owner, "/api/admin/log-reports")).status, 200);
});

test("bug reports carry up to 3 screenshots per bug, named bug-<bug>-<n>", async () => {
  const { env, sqlite, objects, tokens } = await setup();
  const bugs = [{ title: "Overlay flickers", area: "Overlay", severity: "minor", text: "On alt-tab", screenshots: 2 }];
  const bad = await app(env, tokens.tester, "/api/logs/beta", { method: "POST", form: betaForm({ kind: "beta-bugs", bugs, shots: { "bug-2-1": PNG } }) });
  assert.equal(bad.status, 400);
  assert.equal((await app(env, tokens.tester, "/api/logs/beta", { method: "POST", form: betaForm({ kind: "beta-bugs", bugs, shots: { "bug-1-4": PNG } }) })).status, 400);
  const sent = await app(env, tokens.tester, "/api/logs/beta", { method: "POST", form: betaForm({ kind: "beta-bugs", bugs, shots: { "bug-1-1": PNG, "bug-1-2": PNG } }) });
  assert.equal(sent.status, 201);
  const { reportId } = await sent.json();
  assert.equal(sqlite.prepare("SELECT summary FROM log_reports WHERE report_id = ?").get(reportId).summary, "RC43: 1 bug");
  assert.ok(objects.has(`logs/${reportId}-bug-1-2.png`));
  // a website session can't send beta reports: the app's own sign-in only
  const viaSite = await worker.fetch(new Request("https://api.aniilogs.example/api/logs/beta", {
    method: "POST", headers: { authorization: `Bearer ${SESSIONS.tester}`, origin: ORIGIN }, body: betaForm({ kind: "beta-bugs", bugs }),
  }), env);
  assert.equal(viaSite.status, 401);
});

test("the Beta Menu is for the tester role and above, with or without Developer Mode", async () => {
  const { env, tokens } = await setup({ devMode: [] });
  for (const who of ["owner", "tester", "admin"]) {
    assert.equal((await app(env, tokens[who], "/api/beta/tests")).status, 200, who);
    assert.equal((await app(env, tokens[who], "/api/logs/beta", { method: "POST", form: betaForm({ tests: [{ id: "x", tested: true, working: true }] }) })).status, 201, who);
  }
  assert.equal((await app(env, tokens.player, "/api/beta/tests")).status, 403);
  assert.equal((await app(env, tokens.player, "/api/logs/beta", { method: "POST", form: betaForm({ tests: [{ id: "x", tested: true, working: true }] }) })).status, 403);
});

test("the tester role: granted by the owner or an administrator, the Beta Menu only", async () => {
  const { env, tokens } = await setup();
  const site = (session, path, { method = "GET", body } = {}) => worker.fetch(new Request(`https://api.aniilogs.example${path}`, {
    method, headers: { authorization: `Bearer ${session}`, origin: ORIGIN, "content-type": "application/json" }, body: body && JSON.stringify(body),
  }), env);
  const grant = (by, role) => site(SESSIONS[by], `/api/admin/developers/${IDS.player}`, role ? { method: "PUT", body: { role } } : { method: "DELETE" });
  assert.equal((await grant("tester", "tester")).status, 403);                  // a developer can't grant roles
  assert.equal((await grant("admin", "tester")).status, 200);
  const me = (await (await site(SESSIONS.player, "/api/auth/me")).json()).account;
  assert.equal(me.role, "tester");
  assert.equal(me.developerModeAvailable, false);                                // no Developer Mode ...
  assert.deepEqual(me.permissions, []);
  const account = await (await app(env, tokens.player, "/api/auth/app/account")).json();
  assert.equal(account.account.beta, true);                                      // ... but the Beta Menu
  assert.equal((await app(env, tokens.player, "/api/beta/tests")).status, 200);
  assert.equal((await site(SESSIONS.player, "/api/admin/log-reports")).status, 403);  // and no log reports
  assert.equal((await site(SESSIONS.player, "/api/leaderboard/status")).status, 200);
  const listed = (await (await site(SESSIONS.owner, "/api/admin/developers")).json()).accounts.find((row) => row.discordId === IDS.player);
  assert.deepEqual([listed.role, listed.developerModeAvailable], ["tester", false]);
  assert.equal((await grant("owner", "developer")).status, 200);                 // promoted
  assert.equal((await (await site(SESSIONS.player, "/api/auth/me")).json()).account.developerModeAvailable, true);
  assert.equal((await grant("admin", "tester")).status, 200);                    // and back
  assert.equal((await grant("admin", null)).status, 200);                        // removed
  assert.equal((await app(env, tokens.player, "/api/beta/tests")).status, 403);
  assert.equal((await grant("admin", "owner")).status, 400);
});

test("publishing is upsert-only: the RC43 bundle's first 12 tests leave the other 14 seeded ones as they are", async () => {
  const { env, tokens } = await setup();
  const seed = JSON.parse(readFileSync(resolve(import.meta.dirname, "..", "scripts", "beta-seed-0.1.28-RC43.json"), "utf8"));
  assert.equal(seed.items.length, 26);
  assert.deepEqual(await (await app(env, tokens.owner, "/api/beta/tests", { method: "POST", body: seed })).json(), { added: 26, updated: 0 });
  const bundle = { build: "0.1.28-RC43", items: seed.items.slice(0, 12) };
  assert.deepEqual(await (await app(env, tokens.owner, "/api/beta/tests", { method: "POST", body: bundle })).json(), { added: 0, updated: 12 });
  const owner = await (await app(env, tokens.owner, "/api/beta/tests")).json();
  assert.equal(owner.build, "0.1.28-RC43");
  assert.equal(owner.items.length, 26);
  assert.ok(owner.items.every((item) => item.retired === false));
  const tester = await (await app(env, tokens.tester, "/api/beta/tests")).json();
  assert.deepEqual(tester.items.map((item) => item.id).sort(), seed.items.map((item) => item.id).sort());
  const attacked = tester.items.find((item) => item.id === "under-attack-hp-number");
  assert.deepEqual(attacked.details, seed.items[0].details);
  assert.equal(tester.items.find((item) => item.id === "alpha-56-60").details, undefined);
  // details over 4000 characters in all, or not a list of text, are refused
  const long = { build: "x", items: [{ id: "long", title: "t", how: "h", details: ["a".repeat(2500), "b".repeat(2500)] }] };
  assert.equal((await app(env, tokens.owner, "/api/beta/tests", { method: "POST", body: long })).status, 400);
  const odd = { build: "x", items: [{ id: "odd", title: "t", how: "h", details: [{ text: "no" }] }] };
  assert.equal((await app(env, tokens.owner, "/api/beta/tests", { method: "POST", body: odd })).status, 400);
});

test("migrations 0028 and 0029 seed the 0.1.28-RC43 tests and then the Try-Hard Guide checks, as in the seed files", async () => {
  const { env, tokens } = await setup({ keepSeed: true });
  const seed = JSON.parse(readFileSync(resolve(import.meta.dirname, "..", "scripts", "beta-seed-0.1.28-RC43.json"), "utf8"));
  const guide = JSON.parse(readFileSync(resolve(import.meta.dirname, "..", "scripts", "beta-seed-try-hard-guide.json"), "utf8"));
  const list = await (await app(env, tokens.tester, "/api/beta/tests")).json();
  assert.equal(list.build, "0.1.28-RC43");
  assert.deepEqual(list.items, [...seed.items, ...guide.items]);
});

const DAY = 86400;
const nowS = () => Math.floor(Date.now() / 1000);
const publish = async (env, tokens, body) => (await app(env, tokens.owner, "/api/beta/tests", { method: "POST", body })).json();
const ownerList = async (env, tokens) => (await app(env, tokens.owner, "/api/beta/tests")).json();
const retire = (env, tokens, id, retired = true) => app(env, tokens.owner, `/api/beta/tests/${id}/retire`, { method: "POST", body: { retired } });
const backdate = (sqlite, id, days, edited = days) => sqlite.prepare("UPDATE beta_tests SET retired_at = ?, updated_at = ? WHERE test_id = ?")
  .run(nowS() - days * DAY, nowS() - edited * DAY, id);
const mark = (sqlite, who, id) => sqlite.prepare("INSERT INTO beta_test_marks (discord_id, test_id, working, marked_at) VALUES (?, ?, 1, 1)").run(who, id);
const marksOf = (sqlite, id) => sqlite.prepare("SELECT COUNT(*) AS n FROM beta_test_marks WHERE test_id = ?").get(id).n;

test("a retired test is deleted with its marks 30 days on, when the owner reads the list; others are left alone", async () => {
  const { env, sqlite, tokens } = await setup();
  await publish(env, tokens, SEED);
  await retire(env, tokens, "send-logs");
  mark(sqlite, IDS.tester, "send-logs");
  mark(sqlite, IDS.tester, "meter-hp");
  // at 29 days it's still listed, and says when it goes
  backdate(sqlite, "send-logs", 29);
  const before = await ownerList(env, tokens);
  const retired = before.items.find((item) => item.id === "send-logs");
  assert.equal(retired.deletesAt, retired.retiredAt + 30 * DAY);
  assert.equal("deletesAt" in before.items.find((item) => item.id === "meter-hp"), false);
  assert.deepEqual(before.deleted, []);
  // a tester's read doesn't delete anything and shows none of this
  backdate(sqlite, "send-logs", 30);
  const tester = await (await app(env, tokens.tester, "/api/beta/tests")).json();
  assert.deepEqual(tester.items.map((item) => item.id), ["meter-hp"]);
  assert.equal("deleted" in tester, false);
  assert.equal(marksOf(sqlite, "send-logs"), 1);
  // the owner's does
  const after = await ownerList(env, tokens);
  assert.deepEqual(after.items.map((item) => item.id), ["meter-hp"]);
  assert.deepEqual(after.deleted, ["send-logs"]);
  assert.equal(marksOf(sqlite, "send-logs"), 0);
  assert.equal(marksOf(sqlite, "meter-hp"), 1);
});

test("bringing a test back keeps it; an edit restarts its 30 days; publishing the same wording doesn't", async () => {
  const { env, sqlite, tokens } = await setup();
  await publish(env, tokens, SEED);
  // brought back: retired_at cleared
  await retire(env, tokens, "meter-hp");
  backdate(sqlite, "meter-hp", 40);
  assert.equal((await retire(env, tokens, "meter-hp", false)).status, 200);
  // edited 10 days ago, retired 40 days ago: 20 days left
  await retire(env, tokens, "send-logs");
  backdate(sqlite, "send-logs", 40, 10);
  const list = await ownerList(env, tokens);
  assert.deepEqual(list.items.map((item) => item.id), ["meter-hp", "send-logs"]);
  const edited = list.items.find((item) => item.id === "send-logs");
  assert.equal(edited.deletesAt, nowS() - 10 * DAY + 30 * DAY);
  // the same list published again doesn't count as an edit of the retired test...
  const updatedAt = () => sqlite.prepare("SELECT updated_at AS at FROM beta_tests WHERE test_id = 'send-logs'").get().at;
  const stamp = updatedAt();
  assert.deepEqual(await publish(env, tokens, SEED), { added: 0, updated: 2 });
  assert.equal(updatedAt(), stamp);
  // ...a new wording does, and it stays retired
  await publish(env, tokens, { build: "RC44", items: [{ ...SEED.items[1], how: "Settings → Send logs, twice." }] });
  assert.ok(updatedAt() > stamp);
  const reworded = (await ownerList(env, tokens)).items.find((item) => item.id === "send-logs");
  assert.equal(reworded.retired, true);
  assert.ok(reworded.deletesAt > nowS() + 29 * DAY);
});

test("publishing a deleted test's wording doesn't bring it back; a new wording is a new test", async () => {
  const { env, sqlite, tokens } = await setup();
  await publish(env, tokens, SEED);
  await retire(env, tokens, "send-logs");
  backdate(sqlite, "send-logs", 31);
  await ownerList(env, tokens);
  assert.deepEqual(await publish(env, tokens, SEED), { added: 0, updated: 1, skipped: ["send-logs"] });
  assert.deepEqual((await ownerList(env, tokens)).items.map((item) => item.id), ["meter-hp"]);
  const fresh = { build: "RC50", items: [{ id: "send-logs", title: "Send logs, new flow", how: "Settings → Report." }] };
  assert.deepEqual(await publish(env, tokens, fresh), { added: 1, updated: 0 });
  const list = await ownerList(env, tokens);
  assert.deepEqual(list.deleted, []);
  assert.equal(list.items.find((item) => item.id === "send-logs").retired, false);
});

test("a tester's results from an old list don't leave marks for a deleted test", async () => {
  const { env, sqlite, tokens } = await setup();
  await publish(env, tokens, SEED);
  await retire(env, tokens, "send-logs");
  backdate(sqlite, "send-logs", 31);
  await ownerList(env, tokens);
  const form = betaForm({ tests: [
    { id: "send-logs", title: "Send logs works", tested: true, working: true },
    { id: "meter-hp", title: "HP bar follows the game", tested: true, working: true },
  ] });
  assert.equal((await app(env, tokens.tester, "/api/logs/beta", { method: "POST", form })).status, 201);
  assert.equal(marksOf(sqlite, "send-logs"), 0);
  assert.equal(marksOf(sqlite, "meter-hp"), 1);
});

test("each read of the list deletes a bounded number of old retired tests; a failure doesn't break the list", async () => {
  const { env, sqlite, tokens } = await setup();
  const items = Array.from({ length: 30 }, (_, index) => ({ id: `old-${index}`, title: `Old ${index}`, how: "Old." }));
  await publish(env, tokens, { build: "RC1", items });
  for (const { id } of items) {
    await retire(env, tokens, id);
    backdate(sqlite, id, 60);
  }
  assert.equal((await ownerList(env, tokens)).items.length, 5);
  assert.equal((await ownerList(env, tokens)).items.length, 0);
  const missing = await setup();
  await publish(missing.env, missing.tokens, SEED);
  await retire(missing.env, missing.tokens, "send-logs");
  backdate(missing.sqlite, "send-logs", 31);
  // deployed before migration 0034: nothing is deleted, the list and Publish still work
  missing.sqlite.exec("DROP TABLE beta_tests_deleted");
  const list = await ownerList(missing.env, missing.tokens);
  assert.deepEqual(list.items.map((item) => item.id), ["meter-hp", "send-logs"]);
  assert.deepEqual(await publish(missing.env, missing.tokens, SEED), { added: 0, updated: 2 });
});

test("Formulas tab: testers answer and comment per check, see each other's answers since they last looked; only the owner settles", async () => {
  const { env, tokens } = await setup();
  const list = async (who, since = 0) => (await app(env, tokens[who], `/api/beta/formula-checks?since=${since}`)).json();
  const answer = (who, id, body) => app(env, tokens[who], `/api/beta/formula-checks/${id}`, { method: "POST", body });

  assert.equal((await app(env, tokens.player, "/api/beta/formula-checks")).status, 403);
  assert.equal((await answer("player", "stack-2114307", { answer: "yes" })).status, 403);

  const first = await list("tester");
  assert.deepEqual(first.answers, []);
  assert.equal(first.manager, false);
  assert.equal((await answer("tester", "stack-2114307", { answer: "Yes!" })).status, 400);
  assert.equal((await answer("tester", "stack-2114307", { answer: "yes", note: "x".repeat(2001) })).status, 400);
  assert.equal((await answer("tester", "stack-2114307", { answer: "yes", note: "Timer went back to 20.", build: "4057889" })).status, 200);
  assert.equal((await answer("owner", "stack-2114307", { answer: "no", note: "" })).status, 200);

  const seen = await list("owner");
  assert.equal(seen.manager, true);
  assert.deepEqual(seen.answers.map((row) => [row.checkId, row.answer, row.mine]).sort(), [["stack-2114307", "no", true], ["stack-2114307", "yes", false]]);
  const tester = seen.answers.find((row) => !row.mine);
  assert.equal(tester.note, "Timer went back to 20.");
  assert.equal(tester.build, "4057889");
  assert.equal(tester.by, "tester name");
  assert.match(tester.tester, /^[A-Za-z0-9_-]{12}$/u);
  assert.notEqual(tester.tester, seen.answers.find((row) => row.mine).tester);
  assert.ok(!JSON.stringify(seen).includes(IDS.tester));

  // answering again replaces; nothing older than `since` comes back
  assert.equal((await answer("tester", "stack-2114307", { answer: "", note: "" })).status, 200);
  const later = await list("owner", seen.now);
  assert.ok(later.answers.every((row) => row.at >= seen.now));
  assert.deepEqual(later.answers.find((row) => !row.mine), { ...tester, answer: "", note: "", build: null, at: later.answers.find((row) => !row.mine).at });

  // settling: the owner only
  const settle = (who, body) => app(env, tokens[who], "/api/beta/formula-checks/stack-2114307/settle", { method: "POST", body });
  assert.equal((await settle("tester", { settled: true })).status, 403);
  assert.equal((await settle("owner", { settled: "yes" })).status, 400);
  assert.equal((await settle("owner", { settled: true, note: "A second copy restarts the timer." })).status, 200);
  const status = (await list("tester")).status;
  assert.deepEqual(status.map(({ checkId, settled, note }) => ({ checkId, settled, note })),
    [{ checkId: "stack-2114307", settled: true, note: "A second copy restarts the timer." }]);
});
