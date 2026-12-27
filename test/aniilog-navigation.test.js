// The AniiLogs' ways between the list, an Aniimo, View Model and the map: app.js's and aniilog-list.js's own functions,
// run with a made-up page around them.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const read = async (name) => (await readFile(new URL(`../public/${name}`, import.meta.url), "utf8")).replaceAll("\r\n", "\n");
const app = await read("explorer/app.js");
const list = await read("explorer/aniilog-list.js");
const entry = await read("explorer/aniilog-entry.js");
const themeShell = await read("theme-shell.js");

const take = (source, name, indent = "") => {
  const from = source.search(new RegExp(`^${indent}(?:async )?function ${name}\\(`, "mu"));
  assert.ok(from >= 0, `${name} is gone`);
  return source.slice(from, source.indexOf(`\n${indent}}\n`, from) + indent.length + 3);
};
const plain = (value) => JSON.parse(JSON.stringify(value));

// Stands for every element nobody asks about: whatever is read from it or called on it is there and does nothing.
const anything = new Proxy(() => anything, { get: (target, key) => (key === Symbol.toPrimitive ? () => "" : key === Symbol.iterator ? undefined : anything), set: () => true });

function classes(...names) {
  const has = new Set(names);
  return {
    add: (...more) => more.forEach((name) => has.add(name)),
    remove: (...less) => less.forEach((name) => has.delete(name)),
    toggle: (name, on) => (on ? has.add(name) : has.delete(name)),
    all: () => [...has].sort(),
  };
}

function page(names, given = {}) {
  const calls = [];
  const note = (name) => (...args) => { calls.push([name, ...args]); };
  const body = classes("catalog-view-active", "aniilog-page-open");
  const viewer = { start: note("start"), stop: note("stop") };
  const record = { classList: classes(), querySelector: () => viewer, removeAttribute() {}, setAttribute() {} };
  const context = vm.createContext({
    calls, URL, URLSearchParams, Number, console,
    state: { sidebarView: "aniilog", catalogSelection: { aniilog: "aniimo:1" }, aniilogTab: "skills", aniilogModelMode: false, aniilogShowcaseMode: false, pendingAniimoName: "" },
    els: new Proxy({
      catalogPanel: { scrollTop: 0, classList: classes(), querySelector: (query) => ({ ".catalog-model-viewer": viewer, ".catalog-aniilog-record": record })[query] || null },
    }, { get: (target, key) => target[key] || anything }),
    document: { body: { classList: body } },
    ENABLED_WORKSPACE_VIEWS: new Set(["map", "aniilog", "itemlog", "team"]),
    MOBILE_LAYOUT_QUERY: { matches: false }, VIEW_MODEL_LINK: null,
    isCatalogView: () => ["aniilog", "itemlog"].includes(context.state.sidebarView), isFullPanelView: () => context.state.sidebarView !== "map",
    setAniilogShowcaseMode: note("showcase"), watchViewModelPlace: note("place"),
    renderCatalogPreview: note("render"), renderTeamBuilder() {}, removeMobileCatalogStickyIdentity() {}, syncBottomTabs() {},
    selectAniimoFromAddress: note("select"), aniimoFormIdFromKey: (key) => String(key || "").replace("aniimo:", ""),
    aniilogTabFromAddress: (params) => params.get("tab") || "overview",
    setSidebarView(view) { context.state.sidebarView = view; calls.push(["view", view]); }, restoreScrollPosition: note("scroll"),
    ...given,
  });
  context.window = context;
  context.AniilogsList = { leave() {}, goTo: note("list"), number: () => 4 };
  context.AniilogsEntry = { leave() {} };
  vm.runInContext(names.map((name) => take(app, name)).join("\n"), context);
  return { context, state: context.state, body, calls };
}

test("Back from View Model, to the list or to the map: the model stops and the site's top bar is back", () => {
  const names = ["setAniilogModelMode", "syncViewModelAddress", "closeAniimoPage", "updateWorkspaceTabs", "applyAddressFromHistory"];
  for (const [address, view] of [["?view=aniilog", "aniilog"], ["?map=somewhere", "map"]]) {
    const { context, state, body, calls } = page(names);
    context.setAniilogModelMode(true);
    assert.deepEqual(body.all(), ["aniilog-artwork-mode", "aniilog-model-mode", "aniilog-page-open", "catalog-view-active"]);
    context.location = { search: address };
    context.applyAddressFromHistory({ state: null });
    context.updateWorkspaceTabs();
    assert.equal(state.aniilogModelMode, false, address);
    assert.equal(state.sidebarView, view);
    assert.ok(calls.some(([name]) => name === "stop"), `${address}: the viewer still draws`);
    assert.deepEqual(body.all(), view === "aniilog" ? ["aniilog-page-open", "catalog-view-active"] : [], address);
  }
});

test("Back brings the list as that entry of the history had it, or the Aniimo with its tab, each at its place", () => {
  const { context, state, calls } = page(["closeAniimoPage", "applyAddressFromHistory"]);
  context.location = { search: "?view=aniilog" };
  context.applyAddressFromHistory({ state: { list: 2, scroll: { catalog: 900 } } });
  assert.deepEqual([state.catalogSelection.aniilog, state.aniilogTab], ["", "overview"]);
  assert.deepEqual(plain(calls), [["list", 2], ["view", "aniilog"], ["scroll", { catalog: 900 }]]);
  calls.length = 0;
  context.location = { search: "?aniimo=7&tab=build" };
  context.applyAddressFromHistory({ state: { list: 2, scroll: { catalog: 40 } } });
  assert.equal(state.aniilogTab, "build");
  assert.deepEqual(plain(calls), [["select", "7"], ["view", "aniilog"], ["scroll", { catalog: 40 }]]);
});

test("'All Aniimo' goes back to the list's place, also when the address before named an Aniimo that does not exist", () => {
  const pushed = [];
  const { context, state, calls } = page(["pushAddress", "openAniilogList"], {
    location: { href: "https://site.test/explorer/?aniimo=999" }, scrollLater: 0, clearTimeout() {}, rememberScrollPosition() {},
    history: { state: { scroll: { catalog: 1500 } }, pushState: (kept, title, url) => pushed.push([plain(kept), url.search]) },
    aniilogSelectedEntry: () => null, showWorkspaceView() {},
  });
  assert.equal(state.catalogSelection.aniilog, "aniimo:1");   // the key stands, but there is no such entry: this is the list
  context.pushAddress("?aniimo=1", { workspaceView: "aniilog" });
  assert.deepEqual(pushed, [[{ workspaceView: "aniilog", list: 4 }, "?aniimo=1"]]);
  context.openAniilogList();
  assert.deepEqual(plain(calls), [["scroll", { catalog: 1500 }]]);
});

test("'Locate on Map' gives the map an entry of its own in the history, so Back returns to the Aniimo", () => {
  assert.match(entry, /if \(entry\.map_ids\?\.length\) \{\s*const locate/u);   // offered only with a place to show
  const pushed = [];
  const { context, calls } = page(["locateAniilogEntry"], {
    location: { href: "https://site.test/explorer/?aniimo=7&tab=build&theme=meadow" }, pushAddress: (url, kept) => pushed.push([url.search, plain(kept)]),
    switchMap() {}, datasetForMap: () => null,
  });
  Object.assign(context.state, { activeMapId: "one", data: { mapsById: new Map([["one", {}], ["two", {}]]) } });
  context.locateAniilogEntry({ map_ids: ["two"] });
  assert.deepEqual(pushed, [["?theme=meadow&map=two", { workspaceView: "map" }]]);
  assert.deepEqual(plain(calls), [["view", "map"]]);
  context.locateAniilogEntry({ map_ids: [] });
  assert.equal(pushed.length, 1);
});

test("a skill's tag opens a list of its own: Back brings the filters before it, Forward the tag's", () => {
  const code = list.slice(list.indexOf('  const CHOICES = ["search"'), list.indexOf("  // Another language, other entries: the wall is made anew"));
  const choices = { search: "", area: "breezy-plains", season: "all", sort: "aniilog-number" };
  const api = { listChoice: (name) => choices[name], setListChoice: (name, value) => { choices[name] = value; } };
  const wall = (filters) => {
    const picked = { tag: { add: (key) => { filters = `tag ${key}`; } } };
    return {
      filters: { state: () => filters, picked, changed() {} }, controls: { dispose() {}, repaint() {} }, show() {},
      clearAll() { filters = ""; Object.assign(choices, { search: "", area: "all", season: "all" }); },
    };
  };
  const context = vm.createContext({ window: { history: { state: null } }, first: wall("fire"), helpers: api });
  const run = (line) => vm.runInContext(line, context);
  run(`let api = helpers, kept = null, stand = first;\n${code}\n${take(list, "drop", "  ")}\n${take(list, "showTag", "  ")}`);
  const now = () => [run("number"), run("stand ? stand.filters.state() : kept?.filters"), choices.area];
  assert.deepEqual(now(), [0, "fire", "breezy-plains"]);
  run('showTag("melee", helpers)');
  assert.deepEqual(now(), [1, "tag melee", "all"]);
  run("goTo(0)");
  assert.deepEqual(now(), [0, "fire", "breezy-plains"]);
  run("goTo(1)");
  assert.deepEqual(now(), [1, "tag melee", "all"]);
  run("goTo(undefined)");   // an entry from before there were numbers is the first list
  assert.deepEqual(now(), [0, "fire", "breezy-plains"]);
  run('showTag("shield", helpers)');   // without a wall: opened from an Aniimo's own address
  assert.deepEqual([run("number"), run("kept.filters"), choices.area], [2, '{"tag":["shield"]}', "all"]);
});

test("phones: the slim line stays while someone types in its search, whatever comes into sight", () => {
  const code = take(list, "pinLine", "  ");
  const document = { activeElement: null, body: { append() {} } };
  const node = (tag) => {
    const on = {};
    return {
      tag, classList: classes(), dataset: {}, value: "", setAttribute() {}, append() {}, querySelector: () => null,
      addEventListener: (name, run) => { on[name] = run; }, fire: (name) => on[name]?.({}),
    };
  };
  let made = [];
  let look = null;
  const context = vm.createContext({
    document, window: { scrollY: 900, scrollTo() {} }, PHONE_LINE: 62, Event, requestAnimationFrame: (run) => run(), own: (it) => it,
    el: (tag, name) => { const it = node(tag); it.className = name; made.push(it); return it; }, button: () => node("button"),
    IntersectionObserver: class { constructor(run) { look = run; } observe() {} },
  });
  vm.runInContext(`let pin = null, pinWatch = null; const stand = { field: { value: "", dispatchEvent() {} }, filters: { active: () => 0 }, controls: { tell() {} }, wall: { getBoundingClientRect: () => ({ top: 0 }) }, label: {} };\n${code}\npinLine();`, context);
  const line = made.find((it) => it.className.startsWith("ap-pin"));
  const twin = made.find((it) => it.tag === "input");
  const seen = (isIntersecting) => look([{ isIntersecting, boundingClientRect: { bottom: isIntersecting ? 300 : -400 } }]);
  const shown = () => [line.classList.all().includes("is-on"), line.inert];
  seen(false);
  assert.deepEqual(shown(), [true, false]);
  document.activeElement = twin;
  seen(true);   // fewer hits: the page is short, its own search is in sight again
  assert.deepEqual(shown(), [true, false]);
  document.activeElement = null;
  twin.fire("blur");
  assert.deepEqual(shown(), [false, true]);
});

test("chart or table: the account wins over the browser, a press here over both; what was picked before signing in is sent", () => {
  const code = app.slice(app.indexOf('const ANIILOG_CHOICES_KEY = '), app.indexOf("// What the data has to say about itself, over the list"));
  const open = (stored, { signedIn = true } = {}) => {
    const sent = [];
    const heard = {};
    const kept = { value: JSON.stringify(stored) };
    const window = { localStorage: { getItem: () => kept.value, setItem: (key, value) => { kept.value = value; } }, addEventListener: (name, run) => { heard[name] = run; } };
    const context = vm.createContext({
      window, state: { sidebarView: "map", catalogSelection: {} }, authSessionToken: () => (signedIn ? "made-up" : ""), renderCatalogPreview() {},
      apiFetch: (path, { body }) => { sent.push(JSON.parse(body)); return { catch() {} }; },
    });
    vm.runInContext(code, context);
    return { press: context.setAniilogChoice, answer: (aniilog) => heard["aniilogs:accountpreferences"]({ detail: { aniilog } }), sent, stored: () => JSON.parse(kept.value) };
  };
  assert.match(themeShell, /window\.dispatchEvent\(new CustomEvent\("aniilogs:accountpreferences", \{ detail: preferences \}\)\);/u);
  let one = open({ statView: "bars" });
  one.answer({ statView: "chart" });
  assert.deepEqual([one.stored(), one.sent], [{ statView: "chart" }, []]);
  one = open({});
  one.press("matchupView", "table");
  assert.deepEqual(one.sent, [{ aniilog: { matchupView: "table" } }]);
  one.answer({ matchupView: "chart", matchupMode: "pvp" });   // was on its way when "Table" was pressed
  assert.deepEqual([one.stored(), one.sent.length], [{ matchupView: "table", matchupMode: "pvp" }, 1]);
  one = open({ matchupView: "table", statView: "bars" });
  one.answer({ statView: "bars" });
  assert.deepEqual(one.sent, [{ aniilog: { matchupView: "table" } }]);
  one = open({}, { signedIn: false });
  one.press("statView", "bars");
  assert.deepEqual([one.stored(), one.sent], [{ statView: "bars" }, []]);
});

test("the type table: one failed download says so and is asked for again; one that came late redraws only the open tab", async () => {
  const drawn = [];
  const answers = [() => Promise.reject(new Error("offline")), () => Promise.resolve({ ok: true, json: () => ({}) }), () => Promise.resolve({ ok: true, json: () => ({ forms: {} }) })];
  let asked = 0;
  const context = vm.createContext({ state: {}, TEAM_BUILDER_DATA_URL: "", fetch: () => answers[asked++]() });
  context.window = { AniilogsEntry: { redraw() { drawn.push(Boolean(context.state.afpTeamDataFailed)); context.loadAfpTeamData(); } } };
  vm.runInContext(take(app, "loadAfpTeamData"), context);
  for (const [failed, times] of [[true, 1], [true, 2], [false, 3]]) {
    context.loadAfpTeamData();
    context.loadAfpTeamData();   // one at a time
    await context.state.afpTeamDataLoading;
    assert.deepEqual([drawn.at(-1), drawn.length, asked], [failed, times, times]);
    assert.equal(context.state.afpTeamDataFailed, false);
  }
  assert.deepEqual(context.state.afpTeamData, { forms: {} });
});

test("texts put together by the page exist in the language files, and the growth table's stats are in the reader's language", async () => {
  const known = new Set(["common", "explorer", "team"].map((area) => `i18n/en/${area}.json`));
  const texts = new Set((await Promise.all([...known].map(read))).flatMap((file) => Object.values(JSON.parse(file))));
  for (const name of ["entry", "list", "filters", "parts"]) {
    const code = await read(`explorer/aniilog-${name}.js`);
    // "{count} stages" stands in a node of its own: the page translates it there, with its plural
    for (const [, text] of code.matchAll(/\b(?:api\.format|api\.translate|say|t)\("((?:[^"\\]|\\.)+)"/gu)) assert.ok(text === "{count} stages" || texts.has(text), `aniilog-${name}.js: ${text}`);
  }
  assert.match(app, /translatedSpan\(window\.AniipediaI18n\?\.translate\(stat\.display\)/u);
});

test("the list's area and season, its sum of all stats, and an element's level in the reader's language", () => {
  const context = vm.createContext({
    ANIILOG_BASE_STAT_TOTAL_OPTION: { id: "total" }, aniilogBaseStatTotal: () => 382, aniilogGameStats: () => [],
    aniilogArea: (one) => one, state: { aniilogArea: "seasonal", aniilogSeason: "2", aniilogData: { entries: [] } },
    catalogElementLabel: (one) => one?.name || one, catalogElementMeta: (one) => ({ slug: one.name.toLowerCase() }),
    window: { AniipediaI18n: { translate: (word) => ({ Fire: "Feuer", Hauling: "Transportieren" })[word] || word } },
  });
  vm.runInContext(["aniilogAreaTest", "aniilogListStatValue", "aniilogSearchNames", "aniilogElementSearch", "aniilogLevelSearch"].map((name) => take(app, name)).join("\n"), context);
  const inSeason = context.aniilogAreaTest();
  assert.deepEqual([{ id: "seasonal", season: 2 }, { id: "seasonal", season: 1 }, { id: "breezy-plains" }].map(inSeason), [true, false, false]);
  assert.equal(context.aniilogListStatValue({}, "total"), 382);
  const one = { elements: [{ name: "Fire", level: 3 }], homeland: [{ name: "Hauling", level: 4 }] };
  context.state.aniilogData.entries = [one];
  for (const words of ["fire 3", "feuer 3", "hauling 4", "transportieren 4"]) assert.equal(context.aniilogLevelSearch(words)(one), true, words);
  assert.equal(context.aniilogLevelSearch("feuer 2")(one), false);
  assert.equal(context.aniilogLevelSearch("wasser 3"), null);
});
