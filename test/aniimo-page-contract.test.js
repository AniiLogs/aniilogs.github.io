import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const explorer = await readFile(new URL("../public/explorer/app.js", import.meta.url), "utf8");
const styles = await readFile(new URL("../public/explorer/styles.css", import.meta.url), "utf8");
const themeShell = await readFile(new URL("../public/theme-shell.js", import.meta.url), "utf8");

const page = await readFile(new URL("../public/explorer/aniilog-entry.js", import.meta.url), "utf8");
const entryStyles = await readFile(new URL("../public/explorer/aniilog-entry.css", import.meta.url), "utf8");
const list = await readFile(new URL("../public/explorer/aniilog-list.js", import.meta.url), "utf8");
const filters = await readFile(new URL("../public/explorer/aniilog-filters.js", import.meta.url), "utf8");
const html = await readFile(new URL("../public/explorer/index.html", import.meta.url), "utf8");
const pageCode = explorer.slice(explorer.indexOf("// ---- The Aniimo form page"), explorer.indexOf("function renderCatalogPreview("));
const api = explorer.slice(explorer.indexOf("const aniilogPageApi = "), explorer.indexOf("\n});", explorer.indexOf("const aniilogPageApi = ")));

test("an Aniimo's page has the same tabs for every form, and every card stands on one of them, on a phone too", () => {
  const tabs = [...page.matchAll(/\{ id: "(\w+)", name: "([^"]+)", left: (\[.*?\]), right: (\[.*?\]), phone: (\[.*?\])/gu)].map(([, id, name, left, right, phone]) => ({ id, name, wide: [...JSON.parse(left), ...JSON.parse(right)], phone: JSON.parse(phone) }));
  assert.deepEqual(tabs.map((tab) => tab.name), ["Overview", "Skills", "Build", "Habitat & research", "Developer"]);
  const cards = page.match(/const CARDS = Object\.freeze\(\{ ([^}]+) \}\)/u)[1].split(", ");
  assert.deepEqual([...new Set(tabs.flatMap((tab) => tab.phone))].sort(), [...cards].sort());
  for (const tab of tabs) assert.deepEqual([...tab.wide].filter((card) => !tab.phone.includes(card)), [], tab.name);
  // the page's scripts stand before the one that calls them
  const at = ["aniilog-parts.js", "aniilog-entry.js", "aniilog-filters.js", "aniilog-list.js", "./app.js"].map((name) => html.indexOf(name));
  assert.ok(at.every((place, index) => place > 0 && (!index || place > at[index - 1])), at.join());
});

test("every feature of the old page is still reachable from the new one", () => {
  for (const [part, feature] of [
    [page, "api.orderedSkills("], [page, "api.skillDetail("],       // badges, Lv 1 <-> 2, scaling, how it works, unlock forms
    [page, "card(\"ultimate\""], [page, "api.abilities(\"Traits\", entry.traits)"], [page, "api.exploration("],
    [page, "api.profile("], [page, "api.odds("], [page, "api.evolution("], [page, "api.growth("], [page, "api.heldItems("],
    [page, "api.progression("], [page, "api.locations("], [page, "api.spawnRequirements("], [page, "api.research("],
    [page, "api.bossVariants("], [page, "api.developer(entry)"], [page, "api.locate(entry)"], [page, "api.statExplanation("],
    [api, "spawnRequirements: afpSpawnRequirements"], [api, "locations: renderCatalogLocations"],
    [api, "renderAniilogBossVariants(state.aniilogData?.boss_variants?.[entry.base_id])"], [api, "renderAniimoProgression(entry, "],
    [pageCode, "afpExploreAbilities(entry"], [api, "evolution: afpEvolution"], [pageCode, "renderAniimoResearch("],
    [pageCode, "renderItemlogReference("],
  ]) assert.ok(part.includes(feature), `missing: ${feature}`);
});

test("everything the old list could filter, sort and show is in the new one", () => {
  for (const kind of ["element", "home", "role", "stage", "form", "tag", "stats", "mobility", "exploration", "core"]) assert.match(filters, new RegExp(`\\b${kind}\\b`, "u"), kind);
  assert.match(list, /areaPickers\(entries, again\)/u);
  assert.match(explorer, /aniilogListStats\(\)\.map\(\(stat\) => \(\{ id: stat\.id, label: `\$\{stat\.label\} \(high to low\)`/u);
  assert.match(explorer, /ANIILOG_UID_SORT_OPTION,\s/u);
  // a card and each of its forms are real links, the browser's Back finds the list as it was left
  assert.match(list, /open\.href = api\.href\(form\.form_id\)/u);
  assert.match(list, /mark\.href = api\.href\(form\.form_id\)/u);
  assert.match(list, /"back_forward"/u);
});

test("growth uses the game's formulas: +0.8% per potential level and +4% every 4 levels", () => {
  assert.match(pageCode, /\(1 \+ growth\.attribute_point_bonus \* points\) \/ formula\.divisor \* value \* formula\.scale/u);
  assert.match(pageCode, /Math\.floor\(points \/ step\.every\) \* step\.percent/u);
  assert.match(pageCode, /steps \* \(20 \+ 3 \* steps\) \/ 50/u);
});

test("developer-only details show only in Developer Mode, with Unverified badges, and unreleased entries are never counted", () => {
  assert.match(pageCode, /const details = developerModeEnabled\(\) \? afpDeveloperDetails\(entry\) : null;/u);
  assert.match(page, /id: "developer", [^\n]*gated: true/u);
  assert.match(page, /tab\.gated/u);
  assert.match(pageCode, /developerAvailabilityBadge\("unverified"/u);
  assert.match(list, /counted: !api\.isGated\(entry\)/u);
  assert.match(list, /if \(api\.isGated\(entry\)\) continue;/u);                 // the areas' numbers
  assert.match(list, /entries\.filter\(\(entry\) => !api\.isGated\(entry\)\)/u);   // the skill tags' numbers
  assert.match(list, /plain: api\.isGated\(form\)/u);                            // no picture of it is asked for
});

test("in the aLogs app the site hides its theme picker and sign-in, and offers Open in browser", () => {
  assert.match(styles, /html\[data-embed="app"\] \.theme-picker-label,\s*html\[data-embed="app"\] #topbarSignInLink,\s*html\[data-embed="app"\] #topbarLogoutButton/u);
  assert.match(themeShell, /\["embed", "bar", "uid", "theme", "lang", "alogs_account", "alogs_shared", "v"\]\.forEach\(\(name\) => url\.searchParams\.delete\(name\)\)/u);
  assert.match(themeShell, /link\.target = "_blank";/u);
});

test("View Model outfits: Irisalis and Tempestra pick their look per slot; Tempestra's slots carry the game's names", async () => {
  const source = await readFile(new URL("../public/explorer/view-model-outfits.js", import.meta.url), "utf8");
  const window = {};
  new Function("window", source)(window);
  const forms = window.ANIILOGS_VIEW_MODEL_OUTFITS.forms;
  assert.deepEqual(Object.keys(forms).sort(), ["1021300", "1064400"]);
  const tempestra = forms["1064400"];
  assert.deepEqual(["colour", "wings", "headwear", "body"].map((slot) => tempestra[slot].length), [17, 6, 6, 6]);
  assert.deepEqual(["colour", "wings", "headwear", "body"].map((slot) => tempestra[slot][0][0]), [1101, 1201, 1301, 1401]);
  assert.deepEqual(tempestra.labels, { colour: "Colour", wings: "Shell", headwear: "Headwear", body: "Body" });
  // The names are the game's own (its text at 1.2.4192295): a preset read off the game's Transmog screen can be picked here.
  for (const slot of ["wings", "headwear", "body"]) {
    assert.deepEqual(tempestra[slot].map(([, name]) => name), ["Default", "Ocean Resonance", "Tidal Cadence", "Rippling Reverie", "Ebbing Ballad", "Seawave Harmonies"]);
  }
  assert.equal(new Map(tempestra.colour).get(1114), "Golden Amber");
  assert.deepEqual(tempestra.sets, [["Tidal Cadence", [1107, 1203, 1303, 1403]], ["Rippling Reverie", [1108, 1204, 1304, 1404]],
    ["Ebbing Ballad", [1113, 1205, 1305, 1405]], ["Seawave Harmonies", [1112, 1206, 1306, 1406]]]);
  // A set's colour is named after its set.
  for (const [name, [colour]] of tempestra.sets) assert(new Map(tempestra.colour).get(colour).startsWith(`${name}: `));
  assert.equal(tempestra.sparkling, "Tidal Melody");
  assert.match(explorer, /const labelText = modelOutfits\.labels\?\.\[slot\] \|\| fallback;/u);
});

test("View Model: every released form has its Sparkling looks; Umbral is its own form; the top bar leads back", async () => {
  const source = await readFile(new URL("../public/explorer/view-model-catalog.js", import.meta.url), "utf8");
  const window = {};
  new Function("window", source)(window);
  const forms = window.ANIILOGS_VIEW_MODEL_CATALOG.forms;
  const sizes = Object.values(forms).map((list) => list.length);
  assert.equal(sizes.reduce((a, b) => a + b, 0), 8570);
  assert.deepEqual(forms["1021300"], [["common", "Default"]]);
  assert.deepEqual(forms["1064400"], [["common", "Default"]]);
  assert.equal(forms["6999301"].length, 14);
  assert.equal(sizes.filter((n) => n === 28).length, 284);
  // game 1.2's new forms (2026-12-13): Wavwal has its Umbral looks, a Prismana form has none
  assert.equal(forms["1046300"].length, 28);
  assert.equal(forms["1068303"].length, 14);
  const umbral = forms["1001100"];
  assert.deepEqual(umbral.slice(13, 16), [["style-12", "Shadow Sparkling"], ["common-umbral", "Umbral"], ["style-00-umbral", "Umbral · Sparkling Prototype"]]);
  // the form's own menu holds the looks without -umbral, the Umbral form only those, opening on common-umbral
  assert.match(explorer, /return appearances\.filter\(\(\[value\]\) => isUmbralLook\(value\) === umbral\);/u);
  assert.match(explorer, /if \(umbral\) state\.aniilogModelAppearance\[formKey\] = "common-umbral";/u);
  assert.match(explorer, /disabled: viewModelFormLooks\(selected, modelAppearances\)\.length < 2,/u);
  // the way back sits first in the top bar while the model is shown
  assert.match(explorer, /heading\?\.prepend\(modelExit, modelTitle\);/u);
  assert.match(styles, /body\.aniilog-model-mode \.catalog-heading > \.catalog-model-exit-button \{\s+display: inline-flex;/u);
});

test("the Item-log pins its header once it is scrolled past, and only the Item-log", () => {
  const start = explorer.indexOf("function syncMobileCatalogStickyIdentity() {");
  const body = explorer.slice(start, explorer.indexOf("function scheduleMobileCatalogStickyIdentity() {", start));
  const run = (rect, view = "itemlog", above = 0) => {
    const calls = [];
    const box = (r) => ({ getBoundingClientRect: () => r });
    const identity = { ...box(rect), closest: () => box({ top: 0, bottom: 800, width: 375, height: 800 }), dataset: {} };
    const fake = {
      state: { sidebarView: view },
      window: { AniilogsParts: { barAbove: () => above } }, MOBILE_LAYOUT_QUERY: { matches: true },
      els: { catalogPanel: { hidden: false, querySelector: () => identity } },
      removeMobileCatalogStickyIdentity: () => calls.push("removed"),
      // reaching for the pinned copy means one would be made: stop there
      document: { querySelector: () => { calls.push("pinned"); throw new Error("stop"); } },
    };
    try {
      new Function(...Object.keys(fake), `${body}; return syncMobileCatalogStickyIdentity;`)(...Object.values(fake))();
    } catch (error) { if (error.message !== "stop") throw error; }
    return calls[0];
  };
  assert.equal(run({ top: 40, left: 0, width: 375, height: 120, bottom: 160 }), "removed");
  assert.equal(run({ top: -40, left: 0, width: 375, height: 120, bottom: 80 }, "aniilog"), "removed");   // that page has its own line
  assert.equal(run({ top: -40, left: 0, width: 375, height: 120, bottom: 80 }), "pinned");
  assert.equal(run({ top: 40, left: 0, width: 375, height: 120, bottom: 160 }, "itemlog", 78), "pinned");   // under the bar inside aLogs
});

test("the search beside the line puts the name that is typed first, then names that begin with it", async () => {
  const window = {};
  new Function("window", "document", await readFile(new URL("../public/multi-search.js", import.meta.url), "utf8"))(window, { addEventListener() {} });
  const code = page.slice(page.indexOf("const rank = (card, word) =>"), page.indexOf("let all = null;"));
  const rank = new Function("window", "api", `${code} return rank;`)(window, { translate: (name) => name, withoutAccents: (text) => text.replaceAll("é", "e") });
  const found = ["Puffby", "Irisalis", "Great Iris", "Iris", "Miris"].map((name) => [rank({ face: { name } }, "iris"), name]);
  assert.deepEqual(found.sort((a, b) => a[0] - b[0]).map((pair) => pair[1]), ["Iris", "Irisalis", "Great Iris", "Miris", "Puffby"]);
  assert.equal(rank({ face: { name: "Géli" } }, "geli"), 0);   // typed without its accent
  assert.equal(rank({ face: { name: "น\u0e4d\u0e49\u0e32\u200bใส" } }, window.AniilogsSearch.plain("น\u0e49\u0e33")), 1);   // Thai, the game's spelling and a keyboard's
});

test("by keyboard: the line of all Aniimo is one Tab stop, the search a combobox, and the focus goes on after choosing", () => {
  assert.match(page, /one\.tabIndex = one === link \? 0 : -1/u);
  assert.match(page, /\["role", "combobox"\]/u);
  assert.match(page, /setAttribute\("aria-activedescendant", chosen\.id\)/u);
  assert.match(page, /open\.tabIndex = -1;/u);
  assert.match(page, /restoreFocus\(record\);/u);
  assert.match(entryStyles, /:focus-visible:not\(\.al-open\) \{ outline: 2px solid var\(--text\)/u);
});

test("every form shows how it is reached, also when only the form before it knows the way", () => {
  assert.match(pageCode, /target\.requirements/u);
});
