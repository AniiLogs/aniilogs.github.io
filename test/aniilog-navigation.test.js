// The AniiLogs' ways between the list, an Aniimo, View Model and the map: app.js's and aniilog-list.js's own functions,
// run with a made-up page around them.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const read = async (name) => (await readFile(new URL(`../public/${name}`, import.meta.url), "utf8")).replaceAll("\r\n", "\n");
const app = await read("explorer/app.js");
const list = await read("explorer/aniilog-list.js");
const entry = await read("explorer/aniilog-entry.js");
const filtersCode = await read("explorer/aniilog-filters.js");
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
    state: { sidebarView: "aniilog", catalogSelection: { aniilog: "aniimo:1" }, aniilogTab: "skills", aniilogModelMode: false, aniilogShowcaseMode: false, pendingAniimoName: "", aniilogListPlaces: {} },
    aniilogPageApi: {},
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
  context.AniilogsList = { leave() {}, goTo: (to) => { calls.push(["list", to]); }, number: () => 4 };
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
  // its list is told there too: "All Aniimo" leads to that one
  assert.deepEqual(plain(calls), [["list", 2], ["select", "7"], ["view", "aniilog"], ["scroll", { catalog: 40 }]]);
  calls.length = 0;
  context.applyAddressFromHistory({ state: { list: 2 } });   // Forward to one that was never left: at its top
  assert.deepEqual(plain(calls.at(-1)), ["scroll", { catalog: 0, page: 0 }]);
});

test("Back to the map shows the map its address names, and a shared link's pins stay in the address", () => {
  const switched = [];
  const { context, state } = page(["closeAniimoPage", "applyAddressFromHistory"], { switchMap: (...args) => { switched.push(args); context.state.activeMapId = args[0]; } });
  Object.assign(state, { activeMapId: "two", data: { maps: [{ id: "one" }, { id: "two" }] } });
  for (const [address, wanted] of [["", [["one", true]]], ["", []], ["?map=two", [["two", true]]], ["?map=two&pins=x", []], ["?view=itemlog", []]]) {
    switched.length = 0;
    context.location = { search: address };
    context.applyAddressFromHistory({ state: null });
    assert.deepEqual(switched, wanted, address);
  }
});

test("the map's address names the open map, also after an Aniimo's address that had none; the entry keeps what it carries", () => {
  const { context, state } = page(["showWorkspaceView", "setMapParameter", "closeAniimoPage"], {
    location: { href: "https://site.test/explorer/?aniimo=7&tab=build" }, pushAddress: (url, kept) => { context.pushed = [url.search, plain(kept)]; },
  });
  Object.assign(state, { activeMapId: "two", data: { maps: [{ id: "one" }, { id: "two" }] } });
  context.showWorkspaceView("map");
  assert.deepEqual(context.pushed, ["?map=two", { workspaceView: "map" }]);
  state.activeMapId = "one";
  context.showWorkspaceView("map");
  assert.deepEqual(context.pushed, ["", { workspaceView: "map" }]);
  assert.match(take(app, "switchMap"), /history\.replaceState\(window\.history\.state, /u);
  assert.match(take(app, "showWorkspaceView"), /replaceState\(\{ workspaceView: view, list: window\.AniilogsList\.number\(\) \}/u);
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
  context.AniilogsList.number = () => 5;   // another list has a place of its own, or none yet
  context.openAniilogList();
  assert.equal(calls.length, 1);
});

test("the list's place is a card once the window has another width: a turned tablet has other rows", () => {
  const names = ["rememberScrollPosition", "restoreScrollPosition"];
  for (const [width, found, shown, scrolled] of [[1100, true, [], 2500], [800, true, ["61"], 0], [800, false, ["61"], 2500]]) {
    const cards = [];
    const panel = () => ({ scrollTop: 0, querySelector: () => null });
    const kept = {
      els: { catalogSidebarContent: panel(), catalogPanel: { ...panel(), scrollTop: 2500 }, teamPanel: panel(), sidebar: panel() }, MOBILE_LAYOUT_QUERY: { matches: false }, scrollLater: 0,
      window: { innerWidth: 1100, scrollY: 0, location: { href: "x" }, history: { state: null, replaceState(state) { this.state = state; } },
        AniilogsList: { cardToKeep: () => "61", showCard: (id) => { cards.push(id); return found; } }, requestAnimationFrame: (run) => run(), clearTimeout() {}, setTimeout() {} },
    };
    vm.runInNewContext(names.map((name) => take(app, name)).join("\n"), kept);
    kept.rememberScrollPosition();
    kept.els.catalogPanel.scrollTop = 0;
    kept.window.innerWidth = width;
    kept.restoreScrollPosition(kept.window.history.state.scroll);
    assert.deepEqual([cards, kept.els.catalogPanel.scrollTop], [shown, scrolled]);
  }
});

test("Back finds the card a form was opened from, also when the form has another card of its own", () => {
  assert.equal(list.match(/stand\.open\((?:shown|form), card\)/gu).length, 2);
  assert.match(list, /open\(form, card\) \{[^}]*?\}?[^}]*?pressed = card\.face\.id;/u);
});

test("what levelling costs: the EXP up to the level, and the Aniimo's stone past level 60; nothing without the numbers", () => {
  const context = { formatNumber: String, aniilogPageApi: { gameName: (one) => one.name, format: (text, values) => text.replace(/\{(\w+)\}/gu, (_, name) => values[name]) } };
  vm.runInNewContext(take(app, "afpLevelCost"), context);
  const one = { progression_materials: { stage: { name: "Stone" } } };
  const growth = { level_exp: Array.from({ length: 70 }, (_, index) => (index ? 10 : 0)), breakthroughs: [{ level: 61, stones: 5 }] };
  assert.equal(context.afpLevelCost(one, growth, 1), "");
  assert.equal(context.afpLevelCost(one, growth, 2), "10 EXP from level 1 to 2.");
  assert.equal(context.afpLevelCost(one, growth, 60), "590 EXP from level 1 to 60.");
  assert.equal(context.afpLevelCost(one, growth, 61), "600 EXP from level 1 to 61, and Stone ×5 to go past level 60.");
  assert.equal(context.afpLevelCost(one, {}, 70), "");
});

test("a filter's icon and colour go by its key: its name is in the page's language", () => {
  const pick = take(filtersCode, "pick", "    ");
  assert.doesNotMatch(pick, /icon\(name\)|, name\);\n/u);
  assert.equal(pick.match(/icon\(key\)/gu).length, 2);
});

test("from an address with an Aniimo that does not exist, the next one starts on the Overview", () => {
  for (const [selected, tab] of [[null, "overview"], [{ id: "aniimo:1" }, "skills"]]) {
    const { context, state } = page(["openAniimoPage"], {
      location: { href: "https://site.test/explorer/?aniimo=999", search: "?aniimo=999" }, aniilogSelectedEntry: () => selected,
      setAniilogTabParameter() {}, pushAddress() {}, requestAnimationFrame() {},
    });
    context.openAniimoPage("7");
    assert.equal(state.aniilogTab, tab);
  }
});

test("'Locate on Map' gives the map an entry of its own in the history, so Back returns to the Aniimo", () => {
  assert.match(entry, /if \(entry\.map_ids\?\.length\) \{\s*const locate/u);   // offered only with a place to show
  const pushed = [];
  const { context, calls } = page(["setMapParameter", "openMapToLocate", "locateAniilogEntry", "locateMapPoint", "locateBossVariant", "itemlogTargetForMap", "locateItemlogEntry", "locateItemPlaces", "locateRespawn"], {
    location: { href: "https://site.test/explorer/?aniimo=7&tab=build&theme=meadow" }, pushAddress: (url, kept) => pushed.push([url.search, plain(kept)]),
    switchMap() {}, datasetForMap: () => null, closeRespawnPanel() {}, setTimeout() {},
  });
  Object.assign(context.state, { activeMapId: "one", data: { maps: [{ id: "one" }, { id: "two" }], mapsById: new Map([["one", {}], ["two", {}]]) } });
  context.locateAniilogEntry({ map_ids: ["two"] });
  assert.deepEqual(pushed, [["?theme=meadow&map=two", { workspaceView: "map" }]]);
  assert.deepEqual(plain(calls), [["view", "map"]]);
  context.locateAniilogEntry({ map_ids: [] });
  assert.equal(pushed.length, 1);
  // so do an item, a place, a boss and a tracked respawn, from any section; on the map itself nothing is added
  const spot = { x: 0.5, y: 0.5 };
  const ways = {
    item: () => context.locateItemlogEntry({ map_targets: [{ map_id: "two" }] }), places: () => context.locateItemPlaces({ mapId: "two", pins: ["a"] }),
    point: () => context.locateMapPoint({ map_id: "two", normalized: spot }), boss: () => context.locateBossVariant({ map_id: "two", item_id: "b" }),
    respawn: () => context.locateRespawn({ map_id: "two", id: "c" }),
  };
  for (const [name, locate] of Object.entries(ways)) {
    pushed.length = 0;
    context.state.sidebarView = "itemlog";
    locate();
    assert.deepEqual(pushed, [["?theme=meadow&map=two", { workspaceView: "map" }]], name);
    locate();
    assert.equal(pushed.length, 1, name);
  }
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
  run("goTo(0, helpers)");
  assert.deepEqual(now(), [0, "fire", "breezy-plains"]);
  run("goTo(1, helpers)");
  assert.deepEqual(now(), [1, "tag melee", "all"]);
  run("goTo(undefined, helpers)");   // an entry from before there were numbers is the first list
  assert.deepEqual(now(), [0, "fire", "breezy-plains"]);
  run('showTag("shield", helpers)');   // without a wall: opened from an Aniimo's own address
  assert.deepEqual([run("number"), run("kept.filters"), choices.area], [2, '{"tag":["shield"]}', "all"]);
});

test("the lists outlive a full page load: the page made anew finds each by the number its entry carries", () => {
  const code = list.slice(list.indexOf('  const CHOICES = ["search"'), list.indexOf("  // Another language, other entries: the wall is made anew"));
  const back = list.slice(list.indexOf("  let asked = false;"), list.indexOf("  // The window crosses the phone's line"));
  let stored = null;
  const visit = (state, type = "navigate") => {
    const choices = { search: "", area: "all", season: "all", sort: "aniilog-number" };
    const heard = {};
    const context = vm.createContext({
      window: {
        history: { state }, sessionStorage: { getItem: () => stored, setItem: (key, value) => { stored = value; } },
        performance: { getEntriesByType: () => [{ type }] }, addEventListener: (name, run) => { heard[name] = run; },
      },
      helpers: { listChoice: (name) => choices[name], setListChoice: (name, value) => { choices[name] = value; } },
    });
    const run = (line) => vm.runInContext(line, context);
    run(`const KEPT = "kept"; let api = null, kept = null, stand = null;\n${code}\n${take(list, "drop", "  ")}\n${take(list, "showTag", "  ")}\n${back}`);
    return { run, choices, leave: () => heard.pagehide() };
  };
  let one = visit(null);
  one.run('api = helpers; kept = { filters: "fire" }; api.setListChoice("area", "breezy-plains"); showTag("melee", helpers);');
  one.leave();
  one = visit({ list: 1 }, "back_forward");   // back from another page of the site, on the tag's list
  one.run("api = helpers; comeBack();");
  assert.deepEqual([one.run("number"), one.run("kept.filters"), one.choices.area], [1, '{"tag":["melee"]}', "all"]);
  one.run("goTo(0, helpers)");
  assert.deepEqual([one.run("kept.filters"), one.choices.area], ["fire", "breezy-plains"]);
  one.leave();
  one = visit({ list: 1 }, "back_forward");   // on an Aniimo's page: no list was shown, and still none is lost
  one.run('showTag("shield", helpers)');
  assert.equal(one.run("number"), 2);
  one.run("goTo(1, helpers)");
  assert.equal(one.run("kept.filters"), '{"tag":["melee"]}');
  one = visit(null);
  one.run("api = helpers; comeBack();");   // a new visit starts with nothing picked
  assert.equal(one.run("kept"), null);
  one = visit({ list: 7 }, "back_forward");
  one.run("api = helpers; comeBack();");   // nothing known of that list
  assert.equal(one.run("kept"), null);
});

test("leaving the list shuts its open boxes and forgets the card that was in sight", () => {
  const did = [];
  const context = vm.createContext({ did, clearTimeout() {}, document: { querySelector: () => null }, Parts: { closeTips() {} } });
  const run = (line) => vm.runInContext(line, context);
  run(`let stand = { controls: { leave: () => did.push("controls") } }, pin = { remove: () => did.push("pin") }, unwatch = () => did.push("watch"), noting = 0, cardInSight = "aniimo:1";\n${take(list, "leave", "  ")}\nleave();`);
  assert.deepEqual([did, run("cardInSight"), run("pin")], [["controls", "watch", "pin"], "", null]);
  assert.match(filtersCode, /controlsApi\.leave = \(\) => \{ show\(false\); shown\?\.shut\(\); eaten = 0; \};/u);
});

test("an element is not said again among the Homeland abilities, also one the site has no id for; a card names its skill and mark", () => {
  const context = vm.createContext({ Parts: { iconKey: (name) => String(name || "").toLowerCase() }, api: { isElementalHomeland: (one) => one.name === "Fire" } });
  vm.runInContext(take(list, "homesOf", "  "), context);
  const homes = context.homesOf({ elements: [{ name: "Fire" }, { name: "Sample" }], homeland: [{ name: "Fire" }, { name: "Sample" }, { name: "Hauling" }, null] });
  assert.deepEqual(plain(homes), [{ name: "Hauling" }]);
  assert.equal(list.match(/homesOf\(entry\)/gu).length, 3);   // the function, the filters' facts and the card
  const node = { classList: classes() };
  const card = vm.createContext({ node, shown: {}, skill: {}, value: { textContent: "" }, stand: { taggedNames: () => ["Tail Slam", "Dash"], statOf: () => "" } });
  vm.runInContext(list.slice(list.indexOf("    node.tell = () => {"), list.indexOf("    let marks = null;")), card);
  node.tell();
  assert.deepEqual([card.skill.textContent, card.skill.title, node.classList.all()], ["Tail Slam +1", "Tail Slam, Dash", ["has-skill"]]);
  assert.match(list, /badge\.replaceChildren\(\.\.\.\[api\.badge\(form\.availability, form\.availability_note\)\]/u);
});

test("phones: the slim line stays while someone types in its search, whatever comes into sight", () => {
  const code = take(list, "pinLine", "  ");
  const touch = {};
  const document = { activeElement: null, body: { append() {} }, addEventListener: (name, run) => { touch[name] = run; }, removeEventListener: (name, run) => { if (touch[name] === run) delete touch[name]; } };
  const node = (tag) => {
    const on = {};
    return {
      tag, classList: classes(), dataset: {}, value: "", setAttribute() {}, append() {}, querySelector: () => null,
      addEventListener: (name, run) => { (on[name] ||= []).push(run); }, fire: (name, event = {}) => on[name]?.forEach((run) => run(event)),
      blur() { if (document.activeElement !== this) return; document.activeElement = null; this.fire("blur"); },
    };
  };
  const made = [];
  const opened = [];
  let look = null;
  const context = vm.createContext({
    document, window: { scrollY: 900, scrollTo() {} }, PHONE_LINE: 62, Parts: { barAbove: () => 0 }, Event, requestAnimationFrame: (run) => run(), own: (it) => it,
    el: (tag, name) => { const it = node(tag); it.className = name; made.push(it); return it; }, button: () => { const it = node("button"); made.push(it); return it; },
    IntersectionObserver: class { constructor(run) { look = run; } observe() {} disconnect() {} }, opened,
  });
  vm.runInContext(`let pin = null, unwatch = null; const stand = { field: { value: "", dispatchEvent() {} }, filters: { active: () => 0 }, controls: { tell() {}, open() { opened.push(1); } }, wall: { getBoundingClientRect: () => ({ top: 0 }) }, label: {} };\n${code}\npinLine();`, context);
  const line = made.find((it) => it.className?.startsWith("ap-pin"));
  const twin = made.find((it) => it.tag === "input");
  const seen = (isIntersecting) => look([{ isIntersecting, boundingClientRect: { bottom: isIntersecting ? 300 : -400 } }]);
  const shown = () => [line.classList.all().includes("is-on"), line.inert];
  seen(false);
  assert.deepEqual(shown(), [true, false]);
  document.activeElement = twin;
  seen(true);   // fewer hits: the page is short, its own search is in sight again
  assert.deepEqual(shown(), [true, false]);
  twin.blur();
  assert.deepEqual(shown(), [false, true]);
  // a finger that pulls the page back to its own search ends the typing: the site's top bar stands there
  const type = () => { document.activeElement = twin; twin.fire("focus"); twin.fire("input"); };
  seen(false);
  type();
  touch.touchmove();
  assert.deepEqual([shown(), document.activeElement], [[true, false], twin]);
  seen(true);   // the page rolled on to its start
  assert.deepEqual([shown(), document.activeElement], [[false, true], null]);
  seen(false);
  touch.touchmove();
  type();
  seen(true);   // typed since: few hits again
  assert.deepEqual(shown(), [true, false]);
  touch.touchmove();
  assert.deepEqual(shown(), [false, true]);
  // the press on Filters, which would end the typing before it is a click
  type();
  let held = false;
  const sheet = made.find((it) => it.tag === "button");
  sheet.fire("mousedown", { preventDefault() { held = true; } });
  sheet.fire("click");
  assert.deepEqual([held, document.activeElement, opened.length], [true, null, 1]);
  vm.runInContext("unwatch()", context);
  assert.deepEqual(touch, {});
});

test("chart or table: the account wins over the browser, except over what was picked here and never reached one", async () => {
  const code = app.slice(app.indexOf('const ANIILOG_CHOICES_KEY = '), app.indexOf("// What the data has to say about itself, over the list"));
  const CHOICES = "aniilogs:aniilog:choices:v1";
  const UNSENT = "aniilogs:aniilog:unsent:v1";
  const later = () => new Promise((done) => { setTimeout(done); });
  const open = (stored, { signedIn = true, unsent = [], ok = true } = {}) => {
    const sent = [];
    const heard = {};
    const kept = new Map([[CHOICES, JSON.stringify(stored)], [UNSENT, JSON.stringify(unsent)]]);
    const window = {
      localStorage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value); }, removeItem: (key) => { kept.delete(key); } },
      addEventListener: (name, run) => { heard[name] = run; }, AniilogsEntry: { redraw() { drawn += 1; } },
    };
    let drawn = 0;
    const context = vm.createContext({
      window, state: { sidebarView: "map", catalogSelection: {} }, authSessionToken: () => (signedIn ? "made-up" : ""),
      apiFetch: (path, { body }) => { sent.push(JSON.parse(body)); return ok === null ? Promise.reject(new Error("offline")) : Promise.resolve({ ok }); },
    });
    vm.runInContext(code, context);
    return { press: context.setAniilogChoice, answer: (aniilog) => heard["aniilogs:accountpreferences"]({ detail: { aniilog } }), sent, stored: () => JSON.parse(kept.get(CHOICES)), unsent: () => JSON.parse(kept.get(UNSENT) || "[]"), drawn: () => drawn };
  };
  assert.match(themeShell, /window\.dispatchEvent\(new CustomEvent\("aniilogs:accountpreferences", \{ detail: preferences \}\)\);/u);
  let one = open({ statView: "bars" });
  one.answer({ statView: "chart" });
  assert.deepEqual([one.stored(), one.sent, one.drawn()], [{ statView: "chart" }, [], 1]);
  one = open({});
  one.press("matchupView", "table");
  assert.deepEqual(one.sent, [{ aniilog: { matchupView: "table" } }]);
  one.answer({ matchupView: "chart", matchupMode: "pvp" });   // was on its way when "Table" was pressed
  assert.deepEqual([one.stored(), one.sent.length], [{ matchupView: "table", matchupMode: "pvp" }, 1]);
  await later();
  assert.deepEqual(one.unsent(), []);
  // someone else's from the same computer: nothing of it goes to this account
  one = open({ matchupView: "table", statView: "bars" });
  one.answer({});
  assert.deepEqual(one.sent, []);
  // offline, or refused: it is sent with the next visit, and the account's older answer doesn't undo it
  for (const ok of [null, false]) {
    one = open({}, { ok });
    one.press("matchupView", "table");
    await later();
    assert.deepEqual(one.unsent(), ["matchupView"]);
    one = open(one.stored(), { unsent: one.unsent() });
    one.answer({ matchupView: "chart", statView: "bars" });
    assert.deepEqual([one.stored(), one.sent], [{ matchupView: "table", statView: "bars" }, [{ aniilog: { matchupView: "table" } }]]);
    await later();
    assert.deepEqual(one.unsent(), []);
  }
  one = open({}, { signedIn: false });
  one.press("statView", "bars");
  assert.deepEqual([one.stored(), one.sent, one.unsent()], [{ statView: "bars" }, [], ["statView"]]);
  // Sign out, on every page that has it, forgets the list (an expired session doesn't)
  for (const name of ["logoutCloudAccount", "deleteCloudAccount"]) assert.match(take(app, name), /keepUnsentAniilogChoices\(\[\]\);\s*clearAuthSession\(\);/u);
  assert.doesNotMatch(take(app, "clearAuthSession"), /Unsent/u);
  for (const [file, times] of [["site-chrome.js", 1], ["app.js", 1]]) assert.equal((await read(file)).split(`removeItem("${UNSENT}")`).length - 1, times, file);
  assert.equal((await read("app.js")).split("    signedOutByHand();").length - 1, 2);
});

test("an Aniimo's page drawn anew takes the number being typed; an input method's Enter opens nothing", () => {
  const did = [];
  const focused = { closest: (query) => (query === ".ae-contents" ? {} : null), blur: () => did.push("blur") };
  const context = vm.createContext({ document: { activeElement: focused }, shown: { record: { isConnected: true }, draw: () => did.push("draw") } });
  vm.runInContext(take(entry, "redraw", "  "), context);
  context.redraw();
  assert.deepEqual(did, ["blur", "draw"]);
  context.document.activeElement = { closest: () => null, blur: () => did.push("search") };   // the search beside it keeps its words
  context.redraw();
  assert.deepEqual(did, ["blur", "draw", "draw"]);
  assert.match(entry, /input\.addEventListener\("keydown", \(event\) => \{\s*if \(event\.isComposing \|\| event\.keyCode === 229\) return;/u);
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
  for (const text of ["{parts}: {total} in all", "{fromStar} from Star-Up", "{fromItem} from the held item"]) assert.ok(texts.has(text) && app.includes(`say("${text}"`), text);
  const css = await read("explorer/aniilog-entry.css");   // on phones a gain stands under its number, or the table is wider than its card
  assert.match(css, /\.afp-growth-table td\.is-current \.afp-item-gain \{ display: block; margin: 0; \}/u);
});

test("the list's area and season, its sum of all stats, and an element's level in the reader's language", () => {
  const context = vm.createContext({
    AniilogsSearch: { plain: (text) => text.replace(/\u200b/gu, "") },   // multi-search.js
    ANIILOG_BASE_STAT_TOTAL_OPTION: { id: "total" }, aniilogBaseStatTotal: () => 382, aniilogGameStats: () => [],
    aniilogArea: (one) => one, state: { aniilogArea: "seasonal", aniilogSeason: "2", aniilogData: { entries: [] } },
    catalogElementLabel: (one) => one?.name || one, catalogElementMeta: (one) => ({ slug: one.name.toLowerCase() }),
    window: { AniipediaI18n: { translate: (word) => ({ Fire: "Feuer", Hauling: "Transportieren", Play: "Abspielen" })[word] || word, translateUid: (uid, word) => ({ 7: "Spie\u200blen" })[uid] || word } },
  });
  vm.runInContext(["aniilogAreaTest", "aniilogListStatValue", "aniilogSearchNames", "aniilogNameByTextId", "aniilogSearchWord", "withoutAccents", "aniilogElementSearch", "aniilogLevelSearch"].map((name) => take(app, name)).join("\n"), context);
  const inSeason = context.aniilogAreaTest();
  assert.deepEqual([{ id: "seasonal", season: 2 }, { id: "seasonal", season: 1 }, { id: "breezy-plains" }].map(inSeason), [true, false, false]);
  assert.equal(context.aniilogListStatValue({}, "total"), 382);
  const one = { elements: [{ name: "Fire", level: 3 }], homeland: [{ name: "Hauling", level: 4 }, { name: "Play", level: 2, localization_uids: { name: "7" } }] };
  context.state.aniilogData.entries = [one];
  for (const words of ["fire 3", "feuer 3", "hauling 4", "transportieren 4", "feuer3", "ｆｅｕｅｒ３", "play 2", "spielen 2"]) assert.equal(context.aniilogLevelSearch(words)(one), true, words);
  assert.equal(context.aniilogLevelSearch("feuer 2")(one), false);
  assert.equal(context.aniilogLevelSearch("wasser 3"), null);
  assert.equal(context.aniilogLevelSearch("abspielen 2"), null);   // the game's word for this "Play" is another
  assert.equal(context.aniilogNameByTextId(one.homeland[1]), "Spie\u200blen");
  assert.match(app, /homelandLabel: aniilogNameByTextId,/u);
  assert.match(list, /taggedNames: \(form\) => taggedSkills\(form\)\.map\(\(one\) => api\.gameName\(one, "Skill"\)\)/u);
});

test("npm run check looks at every script of the AniiLogs page", async () => {
  const names = (await readdir(new URL("../public/explorer/", import.meta.url))).filter((name) => /^aniilog-.+\.js$/u.test(name));
  const { check } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")).scripts;
  assert.ok(names.length >= 4);
  for (const name of names) assert.ok(check.includes(`node --check public/explorer/${name} `), name);
});
