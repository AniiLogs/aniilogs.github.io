import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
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
      call,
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
  assert.deepEqual(await player.get(same), { revision: main.revision, unchanged: true, character: main.character });
  assert.deepEqual(await player.get(`?uid=${MAIN}&since=${main.revision}`), { revision: main.revision, unchanged: true });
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
  // the account's own copy is as it was, and says nothing to the page of what it was joined with
  const own = await player.get();
  assert.deepEqual([listed(own), own.progress.joinedCharacter, main.progress.joinedCharacter], [["pin:web"], undefined, undefined]);

  // once: a timer that is gone doesn't come back, whatever writes to the account's own copy after that
  await player.put({ ...main.progress, tracking: [] }, `?uid=${MAIN}`);
  await player.put(ticks("pin:old-tab"));
  assert.equal(JSON.parse(sqlite.prepare("SELECT data_json AS data FROM progress_snapshots").get().data).joinedCharacter, MAIN);
  assert.deepEqual([(await player.get("?character=main")).progress.tracking, await player.app.reads(MAIN)], [[], ["pin:game", "pin:web"]]);
  // another main character later gets none of it
  assert.ok((await player.call("/profile/main", { method: "PUT", body: { gameUid: ALT } })).ok);
  const alt = await player.get(`?character=main&uid=${MAIN}&since=1`);
  assert.deepEqual([alt.character.gameUid, listed(alt)], [ALT, ["pin:alt"]]);
  // and a page can't say it was joined
  await player.put({ ...ticks("pin:x"), joinedCharacter: OTHERS }, `?uid=${ALT}`);
  assert.equal(JSON.parse(sqlite.prepare("SELECT data_json AS data FROM character_progress WHERE game_uid = ?").get(ALT).data).joinedCharacter, undefined);
});

test("a character's list says whether Developer Mode is on for the account, not what it was when the list began", async () => {
  const { dev } = await site({ dev: "111111111111111111" });
  await dev.link(MAIN, "DevOne");
  await dev.app.marks(MAIN, ["pin:game"]);
  assert.equal("developerMode" in (await dev.get(`?uid=${MAIN}`)).progress.preferences, false);
  for (const enabled of [true, false]) {
    assert.equal((await dev.call("/dev-preview/source-model-uid/mode", { method: "POST", body: { enabled } })).status, 200);
    assert.equal((await dev.get(`?uid=${MAIN}`)).progress.preferences.developerMode, enabled);
  }
});

// One browser: what it keeps stays from visit to visit. `open` loads the explorer in it, signed in as someone.
function browser() {
  const store = () => {
    const values = new Map();
    return { values, getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, String(value)), removeItem: (key) => void values.delete(key) };
  };
  const [localStorage, tab] = [store(), store()];
  const open = async (person, { search = "", api = person.call, app = false } = {}) => {
    const asked = [], redraws = [];
    let reloaded = 0;
    const window = {
      location: { search, reload: () => { reloaded += 1; } }, localStorage, sessionStorage: app ? tab : store(),
      AniiLogsProgressStorage: globalThis.AniiLogsProgressStorage, clearTimeout: () => {}, setTimeout: () => 1,
    };
    const same = (value) => value, nothing = () => {};
    const names = ["showCollectedPreference", "normalizeThemeId", "normalizedSelectionPlacementPreference", "normalizeSelectionDefaultState",
      "normalizeSelectionFloatingPosition", "normalizeThemeColors", "normalizeTrackingEntry"];
    const quiet = ["applyDeveloperVisibility", "applyBetaItemsVisibility", "configureTopbarAccount", "configureCloudSyncLink", "refreshAccountMenuCharacter",
      "forgetChecklistTicks", "noteCloudSyncTooBig", "renderTracking", "refreshVisibility", "clearAuthSession", "consumeAuthHandoff"];
    const explorer = new Function("window", "document", "apiFetch", "redraw", ...names, ...quiet, `
      const CLOUD_SYNC_ENABLED = true, els = {}, mainViewerResumeRequestV73604 = { hadRequest: false };
      const defaultPreferences = () => ({ language: "" }), savedLanguage = () => "", pickedLanguage = () => "", progressLanguage = () => "";
      const authSessionToken = () => "signed-in", updateRespawnBell = () => {}, refreshLuminCompletionViews = redraw, updateLocalStorageError = (error) => { throw error; };
      const state = { preferences: {}, tracking: new Map(), completed: new Set(), completedChanges: {}, data: {}, cloudRefreshedAt: 0, cloudNewsAt: 0, cloudRevision: 0 };
      ${between("const PICKED_CHARACTER_KEY", "const MIN_SCALE")}
      ${part("function createDeveloperModeAccountWrites")}
      ${between("const developerAccountWrites = ", "\n});\n")}
      });
      ${between("const OLD_COMPLETION_IDS", "\n")}
      ${["loadLocalTracking", "persistLocalTracking", "followOtherTabs", "carryOldCompletionTicks", "cloudProgressPayload", "setCompletion", "pickCharacter",
      "clearLocalTracking"].map((name) => part(`function ${name}`)).join("")}
      ${between("async function uploadCloudProgress()", "\nfunction clearLocalTracking()")}
      return {
        state, hydrateCloudProgress, refreshCloudProgress, askForProgressNews, uploadCloudProgress, loadLocalTracking, pickCharacter, PROGRESS_NEWS_MS, PROGRESS_QUIET_MS,
        shows: () => ACTIVE_CHARACTER, followOtherTabs,
        // (what Reset in the settings does)
        reset() { state.tracking = new Map(); state.completed = new Set(); state.completedChanges = {}; clearLocalTracking(); return uploadCloudProgress(); },
        tick(id, done = true) { setCompletion(id, done); persistLocalTracking(); return uploadCloudProgress(); },
      };`)(window, { hidden: false }, async (path, init = {}) => {
      asked.push(`${init.method || "GET"} ${path}`);
      return api(path, { method: init.method, body: init.body === undefined ? undefined : JSON.parse(init.body) });
    }, (...args) => redraws.push(args), ...names.map(() => same), ...quiet.map(() => nothing));
    explorer.loadLocalTracking();
    await explorer.hydrateCloudProgress();
    await explorer.uploadCloudProgress();                             // (what the page does a moment after it opened)
    const look = async () => { explorer.state.cloudRefreshedAt = 0; await explorer.refreshCloudProgress(); };
    return Object.assign(explorer, { asked, redraws, look, ticked: () => [...explorer.state.completed].sort(), reloads: () => reloaded });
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
  // an account without a character has nobody who sends ticks while it plays
  const { player: visitor } = await site();
  const plain = await browser().open(visitor);
  plain.state.cloudRefreshedAt = 0;
  const before = plain.asked.length;
  plain.askForProgressNews();
  assert.equal(plain.asked.length, before);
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
