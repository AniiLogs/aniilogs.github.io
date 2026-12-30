import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const context = { window: {}, URLSearchParams };
vm.runInNewContext(read("public/profile-tabs.js").split("// the profile as whoever looks at it gets it")[0], context);
const tabs = context.window.AniiProfileTabs;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("every part of a page is on a tab, and what the player wrote is on Overview", () => {
  for (const type of ["about", "history", "trophies", "interlink", "sim", "eggheist", "collection", "photos", "text", "aniimo"]) {
    assert.ok(tabs.TABS.includes(tabs.of({ type })[0]), type);
  }
  assert.deepEqual(plain(tabs.of({ type: "text" })), ["overview"]);
  assert.deepEqual(plain(tabs.of({ type: "history" })), ["overview", "season"]);
});

test("?tab opens a tab, Overview has none, and the rest of the address stays", () => {
  assert.equal(tabs.fromAddress("?profile=abc&tab=season"), "season");
  assert.equal(tabs.fromAddress("?profile=abc&tab=__proto__"), "overview");
  assert.equal(tabs.fromAddress("?profile=abc"), "overview");
  assert.equal(tabs.address("?profile=abc", "photos"), "?profile=abc&tab=photos");
  assert.equal(tabs.address("?profile=abc&tab=photos", "overview"), "?profile=abc");
});

test("a visitor gets the tabs that hold something, the owner all four", () => {
  const blocks = [{ type: "text" }, { type: "history" }, { type: "photos" }];
  assert.deepEqual(plain(tabs.shown({ blocks, fixed: [], owner: true })), ["overview", "season", "collection", "photos"]);
  // the runs are on Overview too: alone they are no reason for a Season tab
  assert.deepEqual(plain(tabs.shown({ blocks, fixed: [], owner: false })), ["overview", "photos"]);
  assert.deepEqual(plain(tabs.shown({ blocks, fixed: ["season"], owner: false })), ["overview", "season", "photos"]);
  // nothing on Overview (a profile that shares only some parts): it isn't offered, unless nothing else is there either
  assert.deepEqual(plain(tabs.shown({ blocks: [{ type: "trophies" }, { type: "photos" }], fixed: [], owner: false })), ["season", "photos"]);
  assert.deepEqual(plain(tabs.shown({ blocks: [{ type: "photos" }], fixed: ["overview"], owner: false })), ["overview", "photos"]);
  assert.deepEqual(plain(tabs.shown({ blocks: [], fixed: [], owner: false })), ["overview"]);
});

test("parts whose neighbour is in another tab share the row it left; a row that lost nobody stays", () => {
  const out = (...ids) => (block) => ids.includes(block.id);
  const close = (blocks, isOut) => Object.fromEntries(tabs.closeUp(blocks, isOut));
  const [a, b, c] = [{ id: "a", size: "wide" }, { id: "b", size: "third" }, { id: "c", size: "half" }];
  assert.deepEqual(close([a, b], out()), {});
  assert.deepEqual(close([a, b], out("b")), { a: "full" });
  assert.deepEqual(close([a, b, c], out("c")), { a: "wide", b: "third" });
  assert.deepEqual(close([b, c, a], out("a")), { b: "third", c: "wide" });
  assert.deepEqual(close([b, { id: "d", size: "third" }, a], out("a")), { b: "half", d: "half" });
  // two groups with a whole row between them: only the one that lost a part changes
  assert.deepEqual(close([a, b, { id: "f", size: "full" }, c, { id: "g", size: "half" }], out("g")), { c: "full" });
});

test("the numbers at the top are the ones this profile has, never a made-up 0", () => {
  assert.deepEqual(plain(tabs.keyNumbers({})), []);
  assert.deepEqual(plain(tabs.keyNumbers({ characters: [{ name: "A", level: 3 }, { name: "B", level: 61 }], main: { name: "B" }, collection: { aniilog: { sparkling: 0 }, lists: [{ id: "badges", done: 12 }] } })),
    [["Level", 61], ["Badges", 12]]);
  assert.deepEqual(plain(tabs.keyNumbers({ leaderboards: { interlinkParts: { current: { stars: 96 } } }, gameStats: { sparklingAniimo: 41 } })), [["Interlink stars", 96], ["Sparkling", 41]]);
});
