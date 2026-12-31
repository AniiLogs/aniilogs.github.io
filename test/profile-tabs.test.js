import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const context = { window: {}, URLSearchParams, structuredClone };
vm.runInNewContext(read("public/profile-blocks.js").replace("const AniiProfileBlocks", "var AniiProfileBlocks"), context);
vm.runInNewContext(read("public/profile-tabs.js").split("// the profile as whoever looks at it gets it")[0], context);
const tabs = context.window.AniiProfileTabs;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("?tab opens a tab, Overview has none, and the rest of the address stays", () => {
  assert.equal(tabs.fromAddress("?profile=abc&tab=season"), "season");
  assert.equal(tabs.fromAddress("?profile=abc&tab=__proto__"), "overview");
  assert.equal(tabs.fromAddress("?profile=abc"), "overview");
  assert.equal(tabs.address("?profile=abc", "photos"), "?profile=abc&tab=photos");
  assert.equal(tabs.address("?profile=abc&tab=photos", "overview"), "?profile=abc");
});

test("the numbers at the top are the ones this profile has, never a made-up 0", () => {
  assert.deepEqual(plain(tabs.keyNumbers({})), []);
  assert.deepEqual(plain(tabs.keyNumbers({ characters: [{ name: "A", level: 3 }, { name: "B", level: 61 }], main: { name: "B" }, collection: { aniilog: { sparkling: 0 }, lists: [{ id: "badges", done: 12 }] } })),
    [["level", "Level", 61], ["badges", "Badges", 12]]);
  assert.deepEqual(plain(tabs.keyNumbers({ leaderboards: { interlinkParts: { current: { stars: 96 } } }, gameStats: { sparklingAniimo: 41 } })), [["stars", "Interlink stars", 96], ["sparkling", "Sparkling", 41]]);
});

test("a player picks which numbers show; without a choice it is the first four", () => {
  const overview = { characters: [{ name: "A", level: 60 }], gameStats: { sparklingAniimo: 41, aniimoPoint: 206, stylePoints: 6115, prismanaAniimo: 27 } };
  assert.deepEqual(plain(tabs.keyNumbers(overview)).map(([key]) => key), ["level", "sparkling", "aniimo", "style"]);
  assert.deepEqual(plain(tabs.keyNumbers(overview, ["prismana", "level", "badges"])).map(([key]) => key), ["level", "prismana"]);
  assert.deepEqual(plain(tabs.keyNumbers(overview, [])), []);
});

test("a visitor gets the tabs that show something, the owner also those that will, and all four while editing", () => {
  assert.deepEqual(plain(tabs.shown({ filled: ["overview", "photos"] })), ["overview", "photos"]);
  assert.deepEqual(plain(tabs.shown({ filled: ["photos"], placed: ["season", "photos"] })), ["season", "photos"]);
  assert.deepEqual(plain(tabs.shown({ filled: [], editing: true })), ["overview", "season", "collection", "photos"]);
  assert.deepEqual(plain(tabs.shown({ filled: [] })), ["overview"]);
});
