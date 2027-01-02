import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { ALOGS_TICKS } from "../src/alogs-ticks.js";
import worker from "../src/index.js";

await import("../public/explorer/progress-storage.js");

// What the desktop app marks while you play and what the website shows are one list: the character's. These run the
// explorer's own lines against the API's own code and a real database.

const ORIGIN = "https://aniilogs.github.io";
const [MAIN, ALT, OTHERS] = ["302000000011", "303000000022", "302000000099"];
const page = readFileSync(new URL("../public/explorer/app.js", import.meta.url), "utf8");

function between(from, to) {
  const start = page.indexOf(from);
  const end = page.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return page.slice(start, end);
}
const part = (name) => between(`\n${name}(`, "\n}\n") + "\n}\n";

async function site(accounts = { player: "222222222222222222" }) {
  const sqlite = new DatabaseSync(":memory:");
  const dir = resolve(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) sqlite.exec(readFileSync(resolve(dir, file), "utf8"));
  const statement = (sql, values = []) => ({
    first: async () => sqlite.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }),
  });
  const DB = {
    prepare: (sql) => ({ ...statement(sql), bind: (...values) => statement(sql, values) }),
    batch: async (statements) => Promise.all(statements.map((item) => item.run())),
  };
  const env = { DB, PUBLIC_SITE_ORIGIN: ORIGIN, LEADERBOARD_PUBLIC: "true", DEVELOPER_DISCORD_IDS: "111111111111111111" };
  const now = Math.floor(Date.now() / 1000);
  const people = {};
  for (const [name, discordId] of Object.entries(accounts)) {
    const session = name.padEnd(48, "x");
    const hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session))).toString("base64url");
    sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, NULL, ?, ?)").run(discordId, name, name, now, now);
    sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(hash, discordId, now, now + 3600);
    const call = async (path, { method = "GET", body, token } = {}) => {
      const headers = new Headers({ authorization: `Bearer ${token || session}`, ...(token ? {} : { origin: ORIGIN }) });
      if (body !== undefined) headers.set("content-type", "application/json");
      return worker.fetch(new Request(`https://api.aniilogs.example/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    };
    const { token } = await (await call("/leaderboard/tokens", { method: "POST", body: { label: "PC" } })).json();
    people[name] = {
      call, session, everyone: people,
      link: async (gameUid, character) => assert.ok((await call("/leaderboard/characters", { token, method: "POST", body: { gameUid, name: character } })).ok),
      // the desktop app, which always says whose ticks they are
      app: {
        marks: async (uid, set, clear = []) => assert.equal((await call(`/progress/completed?uid=${uid}`, { token, method: "PATCH", body: { set, clear } })).status, 200),
        reads: async (uid) => (await (await call(`/progress/completed?uid=${uid}`, { token })).json()).completed.sort(),
      },
      get: async (query = "") => (await call(`/progress${query}`)).json(),
      put: async (progress, query = "") => assert.equal((await call(`/progress${query}`, { method: "PUT", body: { progress } })).status, 200),
    };
  }
  return { sqlite, ...people };
}

const ticks = (...ids) => ({ tracking: [], completed: ids, preferences: {} });
const listed = (answer) => [...answer.progress.completed].sort();

test("a page that follows the main character gets its list and is told whose it is", async () => {
  const { player } = await site();
  assert.deepEqual(await player.get("?character=main"), { revision: 0, progress: null, updatedAt: null, character: null });
  await player.put(ticks("pin:before"));
  const own = await player.get("?character=main");
  assert.deepEqual([own.character, listed(own)], [null, ["pin:before"]], "no character linked: the account's own list");
  assert.deepEqual(await player.get(`?character=main&since=${own.revision}`), { revision: own.revision, unchanged: true, character: null });

  await player.link(MAIN, "MainNA");
  await player.app.marks(MAIN, ["pin:game"]);
  const main = await player.get("?character=main");
  assert.deepEqual([main.character, listed(main)], [{ gameUid: MAIN, name: "MainNA" }, ["pin:before", "pin:game"]]);

  // nothing new since: said without the list, but only about the same character's
  const same = `?character=main&uid=${MAIN}&since=${main.revision}`;
  assert.deepEqual(await player.get(same), { revision: main.revision, unchanged: true, character: main.character, gender: null });
  assert.deepEqual(await player.get(`?uid=${MAIN}&since=${main.revision}`), { revision: main.revision, unchanged: true, gender: null });
  assert.deepEqual(listed(await player.get(`?character=main&uid=${ALT}&since=${main.revision}`)), ["pin:before", "pin:game"]);
  assert.deepEqual(listed(await player.get(`?character=main&since=${main.revision}`)), ["pin:before", "pin:game"]);
  await player.app.marks(MAIN, ["pin:game:2"]);
  assert.deepEqual(listed(await player.get(same)), ["pin:before", "pin:game", "pin:game:2"]);
  // and someone else's character stays theirs
  assert.equal((await player.call(`/progress?uid=${OTHERS}&since=1`)).status, 404);
});

test("ticks a browser kept in the account's own list go into the main character's, once and nowhere else", async () => {
  const { player, sqlite } = await site();
  await player.link(MAIN, "MainNA");
  await player.link(ALT, "AltEU");
  assert.ok((await player.call("/profile/main", { method: "PUT", body: { gameUid: MAIN } })).ok);
  await player.app.marks(MAIN, ["pin:game", "pin:wrong"]);
  await player.app.marks(ALT, ["pin:alt"]);
  // the website as it was: it named the main character and wrote into the account's own list
  const later = Date.now() + 5000;
  await player.put({ tracking: [{ id: "timer" }], completed: ["pin:web"], completedChanges: { "pin:web": [1, later], "pin:wrong": [0, later] }, preferences: { theme: "meadow" } });

  assert.deepEqual((await player.get(`?uid=${ALT}`)).progress.completed, ["pin:alt"], "not into a character that isn't the main one");
  const main = await player.get("?character=main");
  assert.deepEqual(listed(main), ["pin:game", "pin:web"], "the newest change of each tick wins, an untick too");
  assert.deepEqual([main.progress.tracking, main.progress.preferences.theme], [[{ id: "timer" }], "meadow"]);
  assert.deepEqual(await player.app.reads(MAIN), ["pin:game", "pin:web"], "the desktop app reads them as well");
  // the account's own copy is as it was, and says nothing to the page of whose list it went into
  const own = await player.get();
  assert.deepEqual([listed(own), own.progress.joined, main.progress.joined], [["pin:web"], undefined, undefined]);
  const joined = () => JSON.parse(sqlite.prepare("SELECT data_json AS data FROM progress_snapshots").get().data).joined;
  assert.deepEqual(joined(), { uid: MAIN, revision: own.revision });

  // what a page open since before still ticks there comes along at the next visit; a timer that is gone doesn't
  await player.put({ ...main.progress, tracking: [] }, `?uid=${MAIN}`);
  await player.put({ ...ticks("pin:old-tab"), tracking: [{ id: "timer" }] });
  assert.deepEqual([(await player.get("?character=main")).progress.tracking, await player.app.reads(MAIN)], [[], ["pin:game", "pin:old-tab", "pin:web"]]);
  const settled = (await player.get("?character=main")).revision;
  assert.equal((await player.get("?character=main")).revision, settled, "nothing new: nothing written");
  // another main character later gets none of it, nor of what still comes
  assert.ok((await player.call("/profile/main", { method: "PUT", body: { gameUid: ALT } })).ok);
  await player.put(ticks("pin:old-tab:2"));
  const alt = await player.get(`?character=main&uid=${MAIN}&since=1`);
  assert.deepEqual([alt.character.gameUid, listed(alt)], [ALT, ["pin:alt"]]);
  assert.ok((await player.app.reads(MAIN)).includes("pin:old-tab:2"));
  // and a page can't say whose it is
  await player.put({ ...ticks("pin:x"), joined: { uid: OTHERS, revision: 1 } }, `?uid=${ALT}`);
  await player.put({ ...ticks("pin:x"), joined: { uid: OTHERS, revision: 1 } });
  assert.equal(JSON.parse(sqlite.prepare("SELECT data_json AS data FROM character_progress WHERE game_uid = ?").get(ALT).data).joined, undefined);
  assert.equal(joined().uid, MAIN);
});

test("the first character's list starts as the account's own, the next one's with its settings only", async () => {
  const { player } = await site();
  await player.put({ ...ticks("pin:web"), preferences: { theme: "meadow" } });
  await player.link(MAIN, "MainNA");
  assert.deepEqual(await player.app.reads(MAIN), ["pin:web"]);
  await player.link(ALT, "AltEU");
  await player.app.marks(ALT, ["pin:eu"]);
  const alt = await player.get(`?uid=${ALT}`);
  assert.deepEqual([listed(alt), alt.progress.preferences], [["pin:eu"], { theme: "meadow" }]);
});

test("the account's own ticks go to one character only, also when aLogs fills two before the website is opened", async () => {
  const { player, sqlite } = await site();
  await player.put({ ...ticks("pin:web"), tracking: [{ id: "timer" }] });
  await player.link(MAIN, "MainNA");
  await player.app.marks(MAIN, ["pin:na"]);
  await player.link(ALT, "AltEU");
  await player.app.marks(ALT, ["pin:eu"]);
  sqlite.prepare("UPDATE game_characters SET last_seen_at = last_seen_at + 60 WHERE game_uid = ?").run(ALT);
  const map = await browser().open(player);
  assert.deepEqual([map.shows(), map.ticked()], [ALT, ["pin:eu"]]);
  assert.deepEqual([await player.app.reads(MAIN), await player.app.reads(ALT)], [["pin:na", "pin:web"], ["pin:eu"]]);
  assert.deepEqual((await player.get(`?uid=${MAIN}`)).progress.tracking, [{ id: "timer" }]);
});

test("a character that went to another account: its list goes along, and the page that had it is told", async () => {
  const { player, guest, sqlite } = await site({ player: "222222222222222222", guest: "333333333333333333" });
  await player.link(MAIN, "MainNA");
  await player.app.marks(MAIN, ["pin:game"]);
  const { revision } = await player.get(`?uid=${MAIN}`);
  sqlite.prepare("UPDATE game_characters SET discord_id = '333333333333333333' WHERE game_uid = ?").run(MAIN);
  assert.equal((await player.call(`/progress?uid=${MAIN}&since=${revision}`)).status, 404);
  assert.deepEqual(await guest.get(`?uid=${MAIN}&since=${revision}`), { revision, unchanged: true, gender: null });
  assert.deepEqual(listed(await guest.get("?character=main")), ["pin:game"]);
});

test("there is room for everything that can be collected, and aLogs keeps what has none", async () => {
  const { player, sqlite } = await site();
  await player.link(MAIN, "MainNA");
  const now = Date.now(), id = (n) => `pin:country-of-time:journal_writings:CURRENT_${String(n).padStart(6, "0")}_067_854_006:collected`;
  const many = (from, count) => {
    const completed = Array.from({ length: count }, (_, n) => id(from + n));
    return { tracking: [], completed, completedChanges: Object.fromEntries(completed.map((one) => [one, [1, now]])), preferences: {} };
  };
  await player.put(many(0, 4000));                                    // the account's own list …
  await player.put(many(3000, 4000), `?uid=${MAIN}`);                 // … and the character's
  assert.equal((await player.get("?character=main")).progress.completed.length, 7000);
  assert.equal((await player.app.reads(MAIN)).length, 7000);
  // over a million and a half bytes: the page is told so, and the app (which gives up what gets a 413) to try later
  sqlite.prepare("UPDATE character_progress SET data_json = json_set(data_json, '$.preferences.filler', ?)").run("x".repeat(1572864 - 7000 * 165));
  assert.equal((await player.call(`/progress?join=1&uid=${MAIN}`, { method: "PUT", body: { progress: many(9000, 3000) } })).status, 413);
  const { token } = await (await player.call("/leaderboard/tokens", { method: "POST", body: { label: "PC 2" } })).json();
  const sent = await player.call(`/progress/completed?uid=${MAIN}`, { token, method: "PATCH", body: { set: many(9000, 3000).completed } });
  assert.deepEqual([sent.status, (await player.app.reads(MAIN)).length], [503, 7000]);
});

test("the tables with more room keep every row, their index, and that an account takes its lists along", () => {
  const sqlite = new DatabaseSync(":memory:"), dir = resolve(import.meta.dirname, "..", "migrations");
  const files = readdirSync(dir).filter((name) => name.endsWith(".sql")).sort(), run = (name) => sqlite.exec(readFileSync(resolve(dir, name), "utf8"));
  const room = files.findIndex((name) => name.startsWith("0056_"));
  files.slice(0, room).forEach(run);
  for (const who of ["a", "b"]) {
    sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, NULL, 1, 1)").run(who, who, who);
    sqlite.prepare("INSERT INTO progress_snapshots VALUES (?, 3, ?, 5, 6)").run(who, `{"of":"${who}"}`);
    sqlite.prepare("INSERT INTO character_progress VALUES (?, ?, 7, ?, 8, 9)").run(who === "a" ? MAIN : ALT, who, `{"list":"${who}"}`);
  }
  const all = () => ["progress_snapshots", "character_progress"].map((table) => sqlite.prepare(`SELECT * FROM ${table} ORDER BY 1`).all().map((row) => ({ ...row })));
  const before = all();
  assert.throws(() => sqlite.prepare("UPDATE character_progress SET data_json = ?").run("x".repeat(600000)));
  run(files[room]);
  assert.deepEqual(all(), before);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'character_progress_owner_idx' AND tbl_name = 'character_progress'").get().n, 1);
  sqlite.prepare("UPDATE character_progress SET data_json = ? WHERE discord_id = 'a'").run("x".repeat(1900000));
  assert.throws(() => sqlite.prepare("UPDATE character_progress SET data_json = ? WHERE discord_id = 'a'").run("x".repeat(1900001)));
  sqlite.prepare("DELETE FROM users WHERE discord_id = 'a'").run();
  assert.deepEqual(all().map((rows) => rows.map((row) => row.discord_id)), [["b"], ["b"]]);
});

test("a character's list says whether Developer Mode is on for the account, not what it was when the list began", async () => {
  const { dev, sqlite } = await site({ dev: "111111111111111111" });
  await dev.put(ticks("pin:web"));
  await dev.link(MAIN, "DevOne");
  await dev.app.marks(MAIN, ["pin:game"]);
  assert.equal("developerMode" in (await dev.get(`?uid=${MAIN}`)).progress.preferences, false);
  for (const enabled of [true, false]) {
    assert.equal((await dev.call("/dev-preview/source-model-uid/mode", { method: "POST", body: { enabled } })).status, 200);
    assert.equal((await dev.get(`?uid=${MAIN}`)).progress.preferences.developerMode, enabled);
    // (the switch writes the account's own copy, which still knows whose its ticks are)
    assert.equal(JSON.parse(sqlite.prepare("SELECT data_json AS data FROM progress_snapshots").get().data).joined.uid, MAIN);
  }
});

// One browser: what it keeps stays from visit to visit. `open` loads the explorer in it, signed in as someone.
function browser() {
  const store = () => {
    const values = new Map();
    return { values, getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, String(value)), removeItem: (key) => void values.delete(key) };
  };
  const [localStorage, tab] = [store(), store()];
  const signedIn = (person) => Object.values(person.everyone).find((one) => one.session === localStorage.getItem("aniilogs:auth:session:v1"));
  const open = async (person, { search = "", api = (...asked) => signedIn(person).call(...asked), app = false } = {}) => {
    localStorage.setItem("aniilogs:auth:session:v1", person.session);
    const asked = [], redraws = [], genders = [];
    let reloaded = 0;
    const window = {
      location: { search, reload: () => { reloaded += 1; } }, localStorage, sessionStorage: app ? tab : store(),
      AniiLogsProgressStorage: globalThis.AniiLogsProgressStorage, clearTimeout: () => {}, setTimeout: () => 1,
    };
    const same = (value) => value, nothing = () => {};
    const names = ["showCollectedPreference", "normalizeThemeId", "normalizedSelectionPlacementPreference", "normalizeSelectionDefaultState",
      "normalizeSelectionFloatingPosition", "normalizeThemeColors", "normalizeTrackingEntry"];
    const quiet = ["applyDeveloperVisibility", "applyBetaItemsVisibility", "configureTopbarAccount", "configureCloudSyncLink", "refreshAccountMenuCharacter",
      "forgetChecklistTicks", "noteCloudSyncTooBig", "renderTracking", "refreshAccountViews", "refreshVisibility", "clearAuthSession", "consumeAuthHandoff"];
    const explorer = new Function("window", "document", "apiFetch", "redraw", "rememberCharacterGender", ...names, ...quiet, `
      const CLOUD_SYNC_ENABLED = true, els = {}, mainViewerResumeRequestV73604 = { hadRequest: false };
      const defaultPreferences = () => ({ language: "" }), savedLanguage = () => "", pickedLanguage = () => "", progressLanguage = () => "";
      const AUTH_SESSION_STORAGE_KEY = "aniilogs:auth:session:v1", updateRespawnBell = () => {}, refreshLuminCompletionViews = redraw, updateLocalStorageError = (error) => { throw error; };
      const state = { preferences: {}, tracking: new Map(), completed: new Set(), completedChanges: {}, data: {}, cloudRefreshedAt: 0, cloudNewsAt: 0, cloudRevision: 0,
        cloudSession: "", trackingRemoved: new Map(), pendingTrackingIds: new Set() };
      ${between("const PICKED_CHARACTER_KEY", "const MIN_SCALE")}
      ${part("function createDeveloperModeAccountWrites")}
      ${between("const developerAccountWrites = ", "\n});\n")}
      });
      ${between("const OLD_COMPLETION_IDS", "\n")}
      ${["loadLocalTracking", "persistLocalTracking", "followOtherTabs", "carryOldCompletionTicks", "cloudProgressPayload", "setCompletion", "pickCharacter",
      "clearLocalTracking", "authSessionToken", "timestampFor"].map((name) => part(`function ${name}`)).join("")}
      ${["saveTrackingEntry", "removeTracking"].map((name) => part(`async function ${name}`)).join("")}
      ${between("async function uploadCloudProgress()", "\nfunction clearLocalTracking()")}
      return {
        state, hydrateCloudProgress, refreshCloudProgress, askForProgressNews, uploadCloudProgress, loadLocalTracking, pickCharacter, PROGRESS_NEWS_MS, PROGRESS_QUIET_MS,
        shows: () => ACTIVE_CHARACTER, followOtherTabs, saveTrackingEntry, removeTracking,
        // (a tick just before the tab is closed: kept in the browser, not sent any more)
        tickAndClose(id) { setCompletion(id, true); persistLocalTracking(); },
        // (what Reset in the settings does)
        reset() { state.tracking = new Map(); state.completed = new Set(); state.completedChanges = {}; clearLocalTracking(); return uploadCloudProgress(); },
        tick(id, done = true) { setCompletion(id, done); persistLocalTracking(); return uploadCloudProgress(); },
      };`)(window, { hidden: false }, async (path, init = {}) => {
      asked.push(`${init.method || "GET"} ${path}`);
      return api(path, { method: init.method, body: init.body === undefined ? undefined : JSON.parse(init.body) });
    }, (...args) => redraws.push(args), (...args) => genders.push(args), ...names.map(() => same), ...quiet.map(() => nothing));
    explorer.loadLocalTracking();
    await explorer.hydrateCloudProgress();
    await explorer.uploadCloudProgress();                             // (what the page does a moment after it opened)
    const look = async () => { explorer.state.cloudRefreshedAt = 0; await explorer.refreshCloudProgress(); };
    return Object.assign(explorer, { asked, redraws, genders, look, ticked: () => [...explorer.state.completed].sort(), reloads: () => reloaded });
  };
  return { open, localStorage };
}

test("picked up in the game, shown on the website, and the other way round", async () => {
  const { player } = await site();
  const pc = browser();
  // before aLogs: ticks on the website, in the account's own list
  let map = await pc.open(player);
  assert.equal(map.shows(), "");
  await map.tick("pin:chest:1");
  // aLogs links the character and marks what is picked up; the browser, as it was, goes on in the account's own list
  await player.link(MAIN, "MainNA");
  await player.app.marks(MAIN, ["pin:chest:2"]);
  await map.tick("pin:chest:3");
  assert.deepEqual(await player.app.reads(MAIN), ["pin:chest:1", "pin:chest:2"], "(what was wrong: the website's tick never got there)");

  // the next visit shows the character's list, with everything of both
  map = await pc.open(player);
  assert.equal(map.shows(), MAIN);
  assert.deepEqual(map.ticked(), ["pin:chest:1", "pin:chest:2", "pin:chest:3"]);
  assert.deepEqual(await player.app.reads(MAIN), ["pin:chest:1", "pin:chest:2", "pin:chest:3"]);

  // a chest opened in the game while the page is open: it shows it by itself, and asks for nothing twice
  await player.app.marks(MAIN, ["pin:chest:4"]);
  const drawn = map.redraws.length;
  await map.look();
  assert.deepEqual([map.ticked().includes("pin:chest:4"), map.redraws.slice(drawn)], [true, [[{ settings: false }]]]);
  await map.look();
  assert.equal(map.redraws.length, drawn + 1);
  // a tick on the page: the app has it, and the page knows its list is still the newest
  await map.tick("pin:chest:5");
  assert.ok((await player.app.reads(MAIN)).includes("pin:chest:5"));
  assert.equal(map.state.cloudRevision, (await player.get(`?uid=${MAIN}`)).revision);
  // unless the app marked something in between: then it reads the list anew
  await player.app.marks(MAIN, ["pin:chest:6"]);
  await map.tick("pin:chest:7");
  assert.notEqual(map.state.cloudRevision, (await player.get(`?uid=${MAIN}`)).revision);
  await map.look();
  assert.ok(map.ticked().includes("pin:chest:6"));
  // unticked on the page: gone for the app too
  await map.tick("pin:chest:1", false);
  assert.equal((await player.app.reads(MAIN)).includes("pin:chest:1"), false);

  // the visit after that starts with the character's list, and what was unticked stays so
  map = await pc.open(player, { api: async () => { throw Error("offline"); } });
  assert.deepEqual([map.shows(), map.ticked().includes("pin:chest:6"), map.ticked().includes("pin:chest:1")], [MAIN, true, false]);
  map = await pc.open(player);
  assert.equal(map.ticked().includes("pin:chest:1"), false);
});

test("an open page asks again every half minute, and every two when nothing came for ten", async () => {
  const { player } = await site();
  await player.link(MAIN, "MainNA");
  const map = await browser().open(player);
  const reads = () => map.asked.filter((line) => line.startsWith("GET /progress")).length;
  const at = async (sinceNews, sinceAsked) => {
    const before = reads();
    map.state.cloudNewsAt = Date.now() - sinceNews;
    map.state.cloudRefreshedAt = Date.now() - sinceAsked;
    map.askForProgressNews();
    await new Promise((done) => setTimeout(done, 20));
    return reads() - before;
  };
  assert.deepEqual([map.PROGRESS_NEWS_MS, map.PROGRESS_QUIET_MS], [30000, 120000]);
  assert.deepEqual([await at(0, 20000), await at(0, 31000), await at(700000, 31000), await at(700000, 121000)], [0, 1, 0, 1]);
  assert.match(map.asked.at(-1), new RegExp(`^GET /progress\\?character=main&uid=${MAIN}&since=\\d+$`, "u"));
  // an account without a character: now and then only, which finds the one linked just now
  const { player: visitor } = await site();
  const plain = await browser().open(visitor);
  const asks = async (sinceAsked) => {
    const before = plain.asked.length;
    plain.state.cloudNewsAt = Date.now();
    plain.state.cloudRefreshedAt = Date.now() - sinceAsked;
    plain.askForProgressNews();
    await new Promise((done) => setTimeout(done, 20));
    return plain.asked.length - before;
  };
  assert.deepEqual([await asks(31000), await asks(121000), plain.shows()], [0, 1, ""]);
  await visitor.link(MAIN, "NewNA");
  await visitor.app.marks(MAIN, ["pin:first"]);
  await asks(121000);
  assert.deepEqual([plain.shows(), plain.ticked()], [MAIN, ["pin:first"]]);
});

test("two characters never mix: the page goes over to the new main one, and each keeps its own", async () => {
  const { player } = await site();
  await player.link(MAIN, "MainNA");
  await player.link(ALT, "AltEU");
  await player.call("/profile/main", { method: "PUT", body: { gameUid: MAIN } });
  await player.app.marks(MAIN, ["pin:na"]);
  await player.app.marks(ALT, ["pin:eu"]);
  const pc = browser();
  const map = await pc.open(player);
  await map.tick("pin:na:web");
  // a tick not sent yet when the main character changes: it still goes to the one it was made for
  map.state.completed.add("pin:na:late");
  map.state.completedChanges["pin:na:late"] = [1, Date.now()];
  await player.call("/profile/main", { method: "PUT", body: { gameUid: ALT } });
  await map.look();
  assert.deepEqual([map.shows(), map.ticked()], [ALT, ["pin:eu"]]);
  await map.tick("pin:eu:web");
  assert.deepEqual(await player.app.reads(MAIN), ["pin:na", "pin:na:late", "pin:na:web"]);
  assert.deepEqual(await player.app.reads(ALT), ["pin:eu", "pin:eu:web"]);

  // one picked in this browser stays, whoever is the main one; picking the main one follows it again
  map.pickCharacter({ gameUid: MAIN, main: false });
  let next = await pc.open(player);
  assert.deepEqual([map.reloads(), next.shows(), next.ticked()], [1, MAIN, ["pin:na", "pin:na:late", "pin:na:web"]]);
  assert.ok(next.asked.includes(`GET /progress?uid=${MAIN}`));
  next.pickCharacter({ gameUid: ALT, main: true });
  assert.equal((await pc.open(player)).shows(), ALT);
  // a picked one that isn't linked any more: the main one's list, not an error for ever
  next.pickCharacter({ gameUid: OTHERS, main: false });
  next = await pc.open(player);
  assert.deepEqual([next.shows(), next.ticked()], [ALT, ["pin:eu", "pin:eu:web"]]);
});

test("two browsers with the same old list, and another character is the main one by the time the second is back", async () => {
  const { player, sqlite } = await site();
  const [phone, pc] = [browser(), browser()];
  await (await phone.open(player)).tick("pin:web:1");
  await (await pc.open(player)).tick("pin:web:2");
  await phone.open(player);                                           // (both have both now)
  await player.link(MAIN, "MainNA");
  await player.app.marks(MAIN, ["pin:na"]);
  assert.equal((await phone.open(player)).shows(), MAIN);
  // another character is played: with none picked, the one seen last is the main one
  await player.link(ALT, "AltEU");
  await player.app.marks(ALT, ["pin:eu"]);
  sqlite.prepare("UPDATE game_characters SET last_seen_at = last_seen_at + 60 WHERE game_uid = ?").run(ALT);
  const map = await pc.open(player);
  assert.deepEqual([map.shows(), map.ticked()], [ALT, ["pin:eu"]]);
  assert.deepEqual([await player.app.reads(ALT), await player.app.reads(MAIN)], [["pin:eu"], ["pin:na", "pin:web:1", "pin:web:2"]]);
  assert.equal([...pc.localStorage.values.keys()].some((key) => /(tracking|completed|completed-changes):v1$/u.test(key)), false, "moved, not kept");
});

test("a second browser's timers come along with its ticks, and one that can't be read stops nothing", async () => {
  const { player } = await site();
  await player.link(MAIN, "MainNA");
  await player.put(ticks("pin:web"));
  await browser().open(player);                                       // (the account's own list went to the character)
  const pc = browser();
  pc.localStorage.setItem("aniilogs:explorer:tracking:v1", JSON.stringify([{ id: "timer", started_at: new Date().toISOString() }]));
  pc.localStorage.setItem("aniilogs:explorer:completed:v1", JSON.stringify(["pin:pc"]));
  let map = await pc.open(player);
  assert.deepEqual([map.ticked(), [...map.state.tracking.keys()], await player.app.reads(MAIN)], [["pin:pc", "pin:web"], ["timer"], ["pin:pc", "pin:web"]]);
  assert.equal(pc.localStorage.getItem("aniilogs:explorer:tracking:v1"), null);
  pc.localStorage.setItem("aniilogs:explorer:completed:v1", "{broken");
  map = await pc.open(player);
  assert.deepEqual(map.ticked(), ["pin:pc", "pin:web"]);
});

test("ticks made in the account's own list later aren't lost: no character for a while, or a page open since before", async () => {
  const { player } = await site();
  await player.link(MAIN, "MainNA");
  await player.app.marks(MAIN, ["pin:game"]);
  const pc = browser();
  await pc.open(player);
  assert.ok((await player.call(`/leaderboard/characters/${MAIN}`, { method: "DELETE" })).ok);
  let map = await pc.open(player);
  assert.equal(map.shows(), "");
  await map.tick("pin:while");
  await player.link(MAIN, "MainNA");
  map = await pc.open(player);
  assert.deepEqual([map.shows(), map.ticked()], [MAIN, ["pin:game", "pin:while"]]);
  // the page as it was before, still open in another tab: it writes there and into the browser's list without a character
  pc.localStorage.setItem("aniilogs:explorer:completed:v1", JSON.stringify(["pin:old-tab"]));
  await player.put(ticks("pin:old-tab", "pin:old-tab:2"));
  map = await pc.open(player);
  assert.deepEqual(map.ticked(), ["pin:game", "pin:old-tab", "pin:old-tab:2", "pin:while"]);
  assert.ok((await player.app.reads(MAIN)).includes("pin:old-tab"));
});

test("a tick made just before the tab was closed goes to its own character, also when another is the main one by then", async () => {
  const { player } = await site();
  await player.link(MAIN, "MainNA");
  await player.link(ALT, "AltEU");
  await player.call("/profile/main", { method: "PUT", body: { gameUid: MAIN } });
  const pc = browser();
  (await pc.open(player)).tickAndClose("pin:na:late");
  await player.call("/profile/main", { method: "PUT", body: { gameUid: ALT } });
  const map = await pc.open(player);
  await new Promise((done) => setTimeout(done, 20));
  assert.deepEqual([map.shows(), map.ticked(), await player.app.reads(MAIN), await player.app.reads(ALT)], [ALT, [], ["pin:na:late"], []]);
});

test("a timer taken off while news is on its way stays off, and one started again counts", async () => {
  const { player } = await site();
  await player.link(MAIN, "MainNA");
  let hold = null;
  const slow = async (path, init) => {
    const answer = await player.call(path, init);
    if (hold && !init.method) await hold;
    return answer;
  };
  const map = await browser().open(player, { api: slow });
  const timers = () => [...map.state.tracking.keys()], started = (ago) => new Date(Date.now() - ago).toISOString();
  await map.saveTrackingEntry({ id: "pot", started_at: started(5000) });
  await map.saveTrackingEntry({ id: "plant", started_at: null });
  await map.uploadCloudProgress();
  await player.app.marks(MAIN, ["pin:game"]);
  let release;
  hold = new Promise((done) => { release = done; });
  const look = map.look();
  await map.removeTracking("pot");
  await map.removeTracking("plant");
  release();
  await look;
  hold = null;
  assert.deepEqual([timers(), map.ticked()], [[], ["pin:game"]]);
  await map.uploadCloudProgress();
  assert.deepEqual((await player.get(`?uid=${MAIN}`)).progress.tracking, []);
  // started again on another device after that
  const { progress } = await player.get(`?uid=${MAIN}`);
  await player.put({ ...progress, tracking: [{ id: "pot", started_at: started(-1000) }] }, `?uid=${MAIN}`);
  await map.look();
  assert.deepEqual(timers(), ["pot"]);
});

test("after a reset the account's list comes back, in every open tab", async () => {
  const { player } = await site();
  await player.link(MAIN, "MainNA");
  await player.app.marks(MAIN, ["pin:chest:1"]);
  const pc = browser();
  const [map, other] = [await pc.open(player), await pc.open(player)];
  await map.reset();
  other.followOtherTabs({ key: `aniilogs:explorer:completed:v1:uid:${MAIN}`, newValue: null });
  assert.deepEqual([map.ticked(), other.ticked()], [[], []]);
  await map.look();
  await other.look();
  assert.deepEqual([map.ticked(), other.ticked()], [["pin:chest:1"], ["pin:chest:1"]]);
});

test("a browser's oldest ticks go into the main character's list, not into every character's", async () => {
  const { player } = await site();
  await player.link(MAIN, "MainNA");
  await player.link(ALT, "AltEU");
  await player.call("/profile/main", { method: "PUT", body: { gameUid: MAIN } });
  await player.get(`?uid=${ALT}`);
  const pc = browser();
  pc.localStorage.setItem("minmax-map:completed:v1", JSON.stringify(["pin:october"]));
  let map = await pc.open(player);
  assert.deepEqual([map.shows(), map.ticked()], [MAIN, ["pin:october"]]);
  map.pickCharacter({ gameUid: ALT, main: false });
  map = await pc.open(player);
  assert.deepEqual([map.shows(), map.ticked()], [ALT, []]);
});

test("someone else signing in to the same browser gets their own list only", async () => {
  const { player, guest } = await site({ player: "222222222222222222", guest: "333333333333333333" });
  const pc = browser();
  await (await pc.open(player)).tick("pin:mine:before");
  await player.link(MAIN, "MainNA");
  await (await pc.open(player)).tick("pin:mine");
  let map = await pc.open(guest);                                     // no character linked
  assert.deepEqual([map.shows(), map.ticked()], ["", []]);
  await map.tick("pin:theirs");
  map = await pc.open(player);
  assert.deepEqual([map.shows(), map.ticked()], [MAIN, ["pin:mine", "pin:mine:before"]]);
  await guest.link(ALT, "GuestEU");
  map = await pc.open(guest);
  assert.deepEqual([map.shows(), map.ticked()], [ALT, ["pin:theirs"]]);
});

test("two people without a character in one browser each have their own list; what was ticked signed out goes to the first", async () => {
  const { player, guest } = await site({ player: "222222222222222222", guest: "333333333333333333" });
  const pc = browser();
  pc.localStorage.setItem("aniilogs:explorer:completed:v1", JSON.stringify(["pin:signed-out"]));
  await (await pc.open(player)).tick("pin:mine");
  let map = await pc.open(guest);
  assert.deepEqual(map.ticked(), []);
  await map.tick("pin:theirs");
  map = await pc.open(player);
  assert.deepEqual(map.ticked(), ["pin:mine", "pin:signed-out"]);
  assert.deepEqual([listed(await player.get()), listed(await guest.get())], [["pin:mine", "pin:signed-out"], ["pin:theirs"]]);
  // ticked after signing out, and someone else signs in before that one is back: it waits
  map.tickAndClose("pin:mine:late");
  assert.deepEqual((await pc.open(guest)).ticked(), ["pin:theirs"]);
  assert.deepEqual((await pc.open(player)).ticked(), ["pin:mine", "pin:mine:late", "pin:signed-out"]);
});

test("someone signs out, or in as someone else, in another tab: this one starts anew instead of mixing them", async () => {
  const { player, guest } = await site({ player: "222222222222222222", guest: "333333333333333333" });
  await guest.link(ALT, "GuestEU");
  const pc = browser(), mine = await pc.open(player);
  await mine.tick("pin:mine");
  pc.localStorage.setItem("aniilogs:auth:session:v1", guest.session);
  await mine.tick("pin:mine:late");                                   // (a save that was already waiting)
  assert.equal((await guest.get()).progress, null);
  await mine.look();
  assert.deepEqual([mine.reloads(), mine.shows(), await guest.app.reads(ALT)], [1, "", []]);
  pc.localStorage.removeItem("aniilogs:auth:session:v1");
  await mine.look();
  assert.equal(mine.reloads(), 2);
});

test("inside aLogs the page shows the character being played, and an API from before still answers it", async () => {
  const { player } = await site();
  await player.link(MAIN, "MainNA");
  await player.link(ALT, "AltEU");
  await player.call("/profile/main", { method: "PUT", body: { gameUid: MAIN } });
  await player.app.marks(ALT, ["pin:eu"]);
  const app = browser();
  let map = await app.open(player, { search: `?embed=app&uid=${ALT}`, app: true });
  assert.deepEqual([map.shows(), map.ticked(), map.asked.some((line) => line.includes("character=main"))], [ALT, ["pin:eu"], false]);
  map = await app.open(player, { app: true });                        // another page of the same visit
  assert.equal(map.shows(), ALT);
  // the page is out a moment before the API: the account's own list as before, and nothing is lost
  const before = (path, init) => player.call(path.replace(/[?&](character=main|since=\d+)/gu, "").replace("/progress&", "/progress?"), init).then(async (response) => {
    const body = await response.json();
    delete body.character;
    return new Response(JSON.stringify(body), { status: response.status });
  });
  const pc = browser();
  map = await pc.open(player, { api: before });
  assert.equal(map.shows(), "");
  await map.tick("pin:web");
  map = await pc.open(player);
  assert.deepEqual([map.shows(), map.ticked()], [MAIN, ["pin:web"]]);
});

test("the page is told whether the shown character is female or male, with each answer", async () => {
  const { player, sqlite } = await site();
  const gender = (uid, value) => sqlite.prepare("UPDATE game_characters SET stats_json = ? WHERE game_uid = ?").run(JSON.stringify({ gender: value }), uid);
  const pc = browser();
  assert.equal("gender" in await player.get(), false);              // no character: nobody's
  await player.link(MAIN, "MainNA");
  let map = await pc.open(player);
  assert.deepEqual(map.genders.at(-1), [MAIN, null]);               // not read in the game yet
  gender(MAIN, "male");
  await map.look();                                                 // (no new tick: still told)
  assert.deepEqual(map.genders.at(-1), [MAIN, "male"]);
  assert.deepEqual([(await player.get(`?uid=${MAIN}`)).gender, (await player.get("?character=main")).gender], ["male", "male"]);
  gender(MAIN, "something else");
  assert.equal((await player.get(`?uid=${MAIN}`)).gender, null);
  await player.link(ALT, "AltEU");
  gender(ALT, "female");
  map = await pc.open(player, { search: `?uid=${ALT}`, app: true });
  assert.deepEqual(map.genders.at(-1), [ALT, "female"]);
});

test("ticks only aLogs makes: a browser can't set or clear them, by any way; aLogs can, and the map stays the player's", async (t) => {
  const { player } = await site();
  await player.link(MAIN, "MainNA");
  const own = `?uid=${MAIN}`;
  const has = () => player.app.reads(MAIN);
  // as it is today, with the switch off: an old hand tick
  await player.put(ticks("badge:1", "pin:a"), own);
  ALOGS_TICKS.on = true;
  t.after(() => { ALOGS_TICKS.on = false; });
  const later = Date.now() + 1000;
  const sent = (completed, completedChanges) => ({ schemaVersion: 1, tracking: [], completed, completedChanges, preferences: {} });
  // a page's save, and one that adds what a browser kept: the map's tick is taken, the badge's isn't, and the old one stays
  await player.put(sent(["badge:2", "pin:b"], { "badge:1": [0, later], "badge:2": [1, later], "pin:b": [1, later] }), own);
  await player.put(sent(["home:5", "wear:831006"], { "home:5": [1, later] }), `${own}&join=1`);
  await player.put(ticks("egg:7", "pin:c"), "?join=1");                                       // (the account's own list, that goes into the character's)
  await player.get("?character=main");
  assert.deepEqual(await has(), ["badge:1", "pin:a", "pin:b", "pin:c", "wear:831006"]);
  // one by one, with the website's session: refused, and nothing of it is done
  const refused = await player.call(`/progress/completed${own}`, { method: "PATCH", body: { set: ["pin:d", "badge:2"], clear: [] } });
  assert.deepEqual([refused.status, (await refused.json()).code], [403, "alogs_ticks_this_by_itself"]);
  assert.equal((await player.call(`/progress/completed${own}`, { method: "PATCH", body: { set: [], clear: ["badge:1"] } })).status, 403);
  assert.equal((await player.call(`/progress/completed${own}`, { method: "PATCH", body: { set: ["pin:d"], clear: [] } })).status, 200);
  // aLogs: what a list has, and what it hasn't
  await player.app.marks(MAIN, ["badge:2"], ["badge:1"]);
  assert.deepEqual(await has(), ["badge:2", "pin:a", "pin:b", "pin:c", "pin:d", "wear:831006"]);
});
