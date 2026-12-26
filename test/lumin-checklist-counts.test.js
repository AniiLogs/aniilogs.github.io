import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// The Lumin checklist counts each find once (game build 3857679): the Blessed Wisptis Themed Puzzle and its Amber are
// linked, 13 Themed Puzzles that give no Amber are listed as such, and checklist.js leaves both kinds out of the totals.
const window = {};
vm.runInNewContext(readFileSync(new URL("../public/explorer/lumin-routes.js", import.meta.url), "utf8"), { window });
const app = ["checklist.js", "app.js"].map((file) => readFileSync(new URL(`../public/explorer/${file}`, import.meta.url), "utf8")).join("");

test("Blessed Wisptis Themed Puzzle and its Amber are one find", () => {
  const puzzle = "amber:lumin_marking:country-of-time:3000:CURRENT_N774_11_1328_83:collected";
  const amber = "amber:overworld:country-of-time:3000:CURRENT_N771_79_1323_74:collected";
  assert.deepEqual([...window.ANIILOGS_LUMIN_LINKS[puzzle]], [amber]);
  assert.deepEqual([...window.ANIILOGS_LUMIN_LINKS[amber]], [puzzle]);
});

test("Themed Puzzles without an Amber are listed and left out of the checklist", () => {
  const noAmber = window.ANIILOGS_LUMIN_NO_AMBER;
  assert.equal(noAmber.length, 14);
  assert.ok(noAmber.includes("amber:event:whisperwake-isles:3003:CURRENT_70_63_N20_02:collected"));
  assert.ok(!noAmber.includes("amber:lumin_marking:country-of-time:3000:CURRENT_N774_11_1328_83:collected"));
  assert.match(app, /const leftOut = luminChecklistLeftOut\(state\.checklistData\.entries\);/u);
  assert.match(app, /!leftOut\.has\(entry\?\.completion_states\?\.\[0\]\?\.id\)/u);
});

test("Breezy Plains Sanctums are Lumin finds on the checklist, and the region's Lumin stop at 200", () => {
  const sanctums = window.ANIILOGS_SANCTUM_LUMIN.filter((entry) => entry.map_id === "country-of-time");
  assert.equal(sanctums.length, 17);
  for (const entry of sanctums) {
    assert.equal(entry.kind, "lumin_sanctum");
    assert.equal(entry.completion_states[0].quantity, 1);
    assert.match(entry.completion_states[0].legacy_completion_ids[0], /^pin:country-of-time:current-poi-10305:CURRENT_/u);
  }
  // Season 2 (game build 4157649): Whisperwake's one Sanctum, Memories of the Shoals, pays a Lumin Amber too.
  const whisperwake = window.ANIILOGS_SANCTUM_LUMIN.filter((entry) => entry.map_id === "whisperwake-isles");
  assert.deepEqual(Array.from(whisperwake, (entry) => entry.id), ["amber:sanctum:whisperwake-isles:3003:CURRENT_658_08_91_10"]);
  assert.match(app, /LUMIN_SANCTUM_PIN_KEYS\.has\(`\$\{spawn\?\.scene_id\}:\$\{spawn\?\.coordinate_key\}`\)/u);
  assert.match(app, /function isLuminSanctumSpawn\(spawn\)/u);
  assert.match(app, /const LUMIN_REGION_CAPS = Object\.freeze\(\{ "country-of-time": 200 \}\);/u);
  assert.match(app, /\.\.\.\(window\.ANIILOGS_SANCTUM_LUMIN \|\| \[\]\),/u);
});

test("two Sanctums that also have a pin on a cave floor keep that pin's old id, so a tick made there moves over", () => {
  const floorIds = Object.fromEntries(window.ANIILOGS_SANCTUM_LUMIN.flatMap((entry) => (
    entry.completion_states[0].legacy_completion_ids
      .filter((id) => id.startsWith("amber:sanctum:map-"))
      .map((id) => [entry.name, id])
  )));
  assert.deepEqual(floorIds, {
    "Sanctum: Shattering Stone": "amber:sanctum:map-3000-layer-2-level--1-variant-0:3000:CURRENT_560_85_1555_74:collected",
    "Sanctum: Courageous Wit": "amber:sanctum:map-3000-layer-3-level-2-variant-0:3000:CURRENT_276_36_1778_05:collected",
  });
});

test("Breezy Plains Morphling's Memory levels are Lumin finds with their own checklist tab", () => {
  const morphlings = window.ANIILOGS_MORPHLING_LUMIN;
  assert.equal(morphlings.length, 5);
  for (const entry of morphlings) {
    assert.equal(entry.kind, "lumin_morphling");
    assert.match(entry.completion_states[0].legacy_completion_ids[0], /^pin:country-of-time:current-poi-10402:CURRENT_/u);
  }
  assert.match(app, /function isLuminMorphlingSpawn\(spawn\)/u);
  assert.match(app, /\{ id: "morphlings", label: "Morphlings", kind: "lumin_morphling", sourceType: "morphling" \}/u);
});

test("Morphling's Memory sits in the Lumin section with an Amber badge, and every Lumin row can Locate its pin", () => {
  assert.match(app, /const LUMIN_SECTION_ITEM_IDS = new Set\(\["current-poi-10402"\]\);/u);
  assert.match(app, /subject\.layer_id = "ambers";/u);
  assert.match(app, /const LUMIN_BADGE_PIN_KEYS = new Set\(\["CURRENT_N774_11_1328_83"\]\);/u);
  assert.match(app, /luminCompletionIdForSpawn\(spawn\) === completionId \|\| spawnCompletionId\(spawn\) === completionId/u);
});

test("Lumin links the map data carries (map_site_data.json lumin_links) join lumin-routes.js's, both ways", () => {
  assert.match(app, /const loaded = await response\.json\(\);\s*addLuminLinks\(loaded\.lumin_links\);/u);
  const source = app.match(/function addLuminLinks\(links\) \{[\s\S]*?\n\}/u)[0];
  const context = {
    LUMIN_LINKS: { "amber:event:a:collected": ["amber:overworld:b:collected"] },
    LUMIN_LINK_PARTNERS: new Map(),
    luminLeftOutCache: null,
  };
  vm.runInNewContext(`${source}; this.addLuminLinks = addLuminLinks;`, context);
  context.addLuminLinks({
    "amber:event:c:collected": ["amber:overworld:d:collected"],
    "amber:event:a:collected": ["amber:overworld:b:collected", 7],
    bad: "not a list",
  });
  context.addLuminLinks(undefined);
  assert.deepEqual([...context.LUMIN_LINKS["amber:event:c:collected"]], ["amber:overworld:d:collected"]);
  assert.deepEqual([...context.LUMIN_LINKS["amber:overworld:d:collected"]], ["amber:event:c:collected"]);
  assert.deepEqual([...context.LUMIN_LINKS["amber:event:a:collected"]], ["amber:overworld:b:collected"]);
  assert.equal(context.LUMIN_LINKS.bad, undefined);
  assert.deepEqual([...context.LUMIN_LINK_PARTNERS.get("amber:overworld:d:collected")], ["amber:event:c:collected"]);
  assert.equal(context.luminLeftOutCache?.constructor?.name, "WeakMap");
});
