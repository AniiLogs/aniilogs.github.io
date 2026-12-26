import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const explorer = await readFile(new URL("../public/explorer/app.js", import.meta.url), "utf8");
const styles = await readFile(new URL("../public/explorer/styles.css", import.meta.url), "utf8");
const themeShell = await readFile(new URL("../public/theme-shell.js", import.meta.url), "utf8");

const pageCode = explorer.slice(explorer.indexOf("// ---- The Aniimo form page"), explorer.indexOf("function renderAniilogCatalogRecord(entry) {"));

test("the Aniimo form page is one fixed grid with the same panels for every form", () => {
  assert.match(explorer, /record\.append\(renderAniilogFormGrid\(entry\)\);/u);
  assert.match(pageCode, /renderAfpJumpBar\(\), renderAfpStats\(entry\), renderAfpSkills\(entry\), renderAfpKit\(entry\), renderAfpProfile\(entry\), renderAfpTabs\(entry\)/u);
  assert.match(pageCode, /const AFP_SKILL_SLOTS = 7;/u);
  assert.match(pageCode, /"Evolution", "Research", "Habitat", "Resonance", "Build", "Matchups", "Rewards"/u);
  assert.match(styles, /grid-template-areas: "stats skills kit" "profile skills tabs";/u);
});

test("every feature of the old page is still reachable from the new one", () => {
  for (const feature of [
    "renderCatalogAbilitySection(\"Combat skills\"", // skill cards: badges, Lv 1 <-> 2, scaling, how it works, unlock forms
    "renderCatalogAbilitySection(\"Ultimate\"",
    "renderCatalogAbilitySection(\"Traits\"",
    "afpExploreAbilities(entry)",
    "renderCatalogAbilitySection(\"Aniilog Research\"", // research guides with Locate on Map
    "renderCatalogLevels(\"Exploration\"",
    "renderCatalogHomelandLevels(entry.homeland)",
    "renderCatalogLocations(entry)",
    "renderAniilogBossVariants(state.aniilogData?.boss_variants?.[entry.base_id])",
    "renderCatalogEvolution(evolution)",
    "renderAniimoResearch(entry",
    "renderAniimoProgression(value",
    "renderAniilogStatComparison(entry)",
    "locateAniilogEntry(entry)",
    "renderItemlogReference(",
    "openAniilogRecord(partner.id)",
  ]) assert.ok(pageCode.includes(feature), `missing: ${feature}`);
  // View Model and Show Artwork move into the form header; the mobile sticky header's copies press the real ones.
  assert.match(explorer, /identityActions\.prepend\(\.\.\.headingActions\.childNodes\)/u);
  assert.match(explorer, /"\.catalog-model-button, \.catalog-hide-artwork-button"\)\.forEach/u);
});

test("growth uses the game's formulas: +0.8% per potential level and +4% every 4 levels", () => {
  assert.match(pageCode, /\(1 \+ growth\.attribute_point_bonus \* points\) \/ formula\.divisor \* value \* formula\.scale/u);
  assert.match(pageCode, /Math\.floor\(points \/ step\.every\) \* step\.percent/u);
  assert.match(pageCode, /steps \* \(20 \+ 3 \* steps\) \/ 50/u);
});

test("developer-only details show only in Developer Mode, with Unverified badges", () => {
  assert.match(pageCode, /const details = developerModeEnabled\(\) \? afpDeveloperDetails\(entry\) : null;/u);
  assert.match(pageCode, /\.\.\.\(developerModeEnabled\(\) \? \["Developer"\] : \[\]\)/u);
  assert.match(pageCode, /developerAvailabilityBadge\("unverified"/u);
});

test("in the aLogs app the site hides its theme picker and sign-in, and offers Open in browser", () => {
  assert.match(styles, /html\[data-embed="app"\] \.theme-picker-label,\s*html\[data-embed="app"\] #topbarSignInLink,\s*html\[data-embed="app"\] #topbarLogoutButton/u);
  assert.match(themeShell, /\["embed", "uid", "theme", "v"\]\.forEach\(\(name\) => url\.searchParams\.delete\(name\)\)/u);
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

test("View Model: a hidden form header makes no pinned phone copy, and leaving View Model re-checks it", () => {
  const start = explorer.indexOf("function syncMobileCatalogStickyIdentity() {");
  const body = explorer.slice(start, explorer.indexOf("function scheduleMobileCatalogStickyIdentity() {", start));
  const run = (rect) => {
    const calls = [];
    const box = (r) => ({ getBoundingClientRect: () => r });
    const identity = { ...box(rect), closest: () => box({ top: 0, bottom: 800, width: 375, height: 800 }), dataset: {} };
    const fake = {
      state: { sidebarView: "aniilog" },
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
  // View Model hides the header (a 0x0 box at the top): no copy
  assert.equal(run({ top: 0, left: 0, width: 0, height: 0, bottom: 0 }), "removed");
  // a header really scrolled past the top still gets one
  assert.equal(run({ top: -40, left: 0, width: 375, height: 120, bottom: 80 }), "pinned");
  const exit = explorer.slice(explorer.indexOf("function setAniilogModelMode(enabled) {"), explorer.indexOf("function removeMobileCatalogStickyIdentity() {"));
  assert.match(exit, /scheduleMobileCatalogStickyIdentity\(\);\s*\}\s*$/u);
});
