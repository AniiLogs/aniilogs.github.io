import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

import { cleanWorn, statsWithoutWorn, wornForProfile } from "../src/profile-worn.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const context = { module: { exports: {} } };
vm.runInNewContext(read("public/profile-worn.js"), context);
const { TIERS, MOVING, title, frame, frames, badges, looks } = context.module.exports;

const WORN = { titles: [1001, 1002], headFrame: 38, shownBadges: [101004, 0, 101021, 0] };

test("the server takes up to two titles, a frame and four badge places", () => {
  assert.deepEqual(cleanWorn(WORN), WORN);
  assert.deepEqual(cleanWorn({ titles: [] }), { titles: [] });                        // no title worn: that is news too
  assert.deepEqual(cleanWorn({ shownBadges: [0, 0, 0, 0] }), { shownBadges: [0, 0, 0, 0] });
  assert.deepEqual(cleanWorn({ headFrame: 0 }), { headFrame: 1 });                    // the game's own "none"
  assert.deepEqual(cleanWorn({ titles: [999999999] }), { titles: [999999999] });      // unknown to the site: kept
  for (const nothing of [null, undefined, {}, { level: 5 }]) assert.deepEqual(cleanWorn(nothing), {});
});

test("a bad value leaves out its own field alone", () => {
  for (const titles of [null, "1001", 1001, [1, 2, 3], ["1001"], [1.5], [-1], [0], [1001, 1001], [3e9], {}]) {
    assert.deepEqual(cleanWorn({ ...WORN, titles }), { headFrame: 38, shownBadges: WORN.shownBadges }, JSON.stringify(titles));
  }
  for (const headFrame of [null, "38", -1, 1.5, [38], 3e9, true]) assert.deepEqual(cleanWorn({ ...WORN, headFrame }), { titles: WORN.titles, shownBadges: WORN.shownBadges });
  for (const shownBadges of [null, [], [1, 2, 3], [1, 2, 3, 4, 5], [1, 2, 3, "4"], [1, 2, 3, -4], "1234"]) assert.deepEqual(cleanWorn({ ...WORN, shownBadges }), { titles: WORN.titles, headFrame: 38 });
});

test("a profile gets what there is to show, and nothing when nothing is worn", () => {
  assert.deepEqual(wornForProfile({ ...WORN, gender: "female", level: 60 }), { titles: [1001, 1002], gender: "female", headFrame: 38, shownBadges: [101004, 101021] });
  assert.deepEqual(wornForProfile({ headFrame: 38, gender: "female" }), { headFrame: 38 });
  assert.equal(wornForProfile({ titles: [], headFrame: 1, shownBadges: [0, 0, 0, 0], level: 60 }), null);
  assert.equal(wornForProfile({ level: 60 }), null);
  assert.deepEqual(statsWithoutWorn({ ...WORN, stylePoints: 5 }), { stylePoints: 5 });
});

const LIST = {
  languages: ["en", "de-DE", "fr-FR", "ja", "th-TH"],
  titles: {
    1: [1, ["Kind", ["Netter", "Nette"], "gentil", "優しい", "ใจดี"]],
    2: [2, [["King", "Queen"], ["König", "Königin"], ["Roi", "Reine"], "王", "ราชา"]],
    3: [3, ["Moon Farmer", "Mondbauer", "Fermier lunaire", "月の農家", "ชาวไร่"]],
  },
  badges: { 7: [3, ["Windchaser", "Windjäger", "Chassevent", "風追い", "ลม"]], 8: [4, ["Storm", "Sturm", "Tempête", "嵐", "พายุ"]] },
  frames: { 38: ["Boughs", "Zweige", "Rameaux", "枝", "กิ่ง"] },
};

test("a title reads the way the game joins it: some languages put the second half first", () => {
  assert.equal(title(LIST, { titles: [1, 2] }, "en"), "Kind King");
  assert.equal(title(LIST, { titles: [2, 1] }, "en"), "Kind King");                   // the table says which half is which
  assert.equal(title(LIST, { titles: [1, 2], gender: "female" }, "de-DE"), "Nette Königin");
  assert.equal(title(LIST, { titles: [1, 2], gender: "female" }, "fr-FR"), "Reine gentil");
  assert.equal(title(LIST, { titles: [1, 2] }, "ja"), "優しい王");
  assert.equal(title(LIST, { titles: [1, 2] }, "th-TH"), "ราชา\u200bใจดี");
  assert.equal(title(LIST, { titles: [3] }, "fr-FR"), "Fermier lunaire");
  assert.equal(title(LIST, { titles: [2] }, "xx"), "King");                           // a language the list doesn't have
});

test("ids the list doesn't have yet are not shown, nor half a title", () => {
  assert.equal(title(LIST, { titles: [1, 99] }, "en"), "");
  assert.equal(title(LIST, { titles: [99] }, "en"), "");
  assert.equal(frame(LIST, { headFrame: 99 }, "en"), null);
  assert.deepEqual([...badges(LIST, { shownBadges: [99, 8, 7] }, "de-DE")].map((badge) => ({ ...badge })), [{ id: 8, tier: 4, name: "Sturm" }, { id: 7, tier: 3, name: "Windjäger" }]);
  assert.deepEqual({ ...frame(LIST, { headFrame: 38 }, "ja") }, { id: 38, name: "枝" });
  assert.equal(JSON.stringify(frames({ ...LIST, frames: { 3: ["Star"], 38: ["Boughs"] } }, "en")), '[{"id":38,"name":"Boughs"},{"id":3,"name":"Star"}]', "to pick from, newest first");
  assert.equal(frames(null, "en").length, 0);
  // no list at all (not there, or no answer), or nothing worn
  for (const [list, worn] of [[null, WORN], [LIST, null], [LIST, {}]]) {
    assert.equal(title(list, worn, "en"), "");
    assert.equal(frame(list, worn, "en"), null);
    assert.equal(badges(list, worn, "en").length, 0);
  }
});

test("each tier has its word in the site's catalogue", () => {
  const texts = new Set(Object.values(JSON.parse(read("public/i18n/en/home.json"))));
  assert.deepEqual(Object.keys(TIERS), ["1", "2", "3", "4"]);
  for (const word of [...Object.values(TIERS), "Badges", "About me, characters and badges"]) assert.ok(texts.has(word), word);
});

test("frames no player was seen with aren't there to pick, and the avatars and cards keep the game's order", () => {
  const all = { ...LIST, frames: Object.fromEntries([18, 19, 27, 38, 39, 44, 45, 46, 49].map((id) => [id, [`Frame ${id}`]])) };
  assert.equal(frames(all, "en").map(({ id }) => id).join(), "49,38,27,19,18");
  assert.equal(frame(all, { headFrame: 45 }, "en").name, "Frame 45", "worn in the game, it still shows");
  assert.equal(MOVING.join(), "18,19,27,49");
  const list = { languages: LIST.languages, avatars: { 4: ["Helion", "Helion (de)"], 102: ["Star", "Stern"] }, cards: { 31: [["Emperor", "Empress"]] } };
  assert.equal(JSON.stringify(looks(list, "avatars", LIST.languages[1])), '[{"id":4,"name":"Helion (de)"},{"id":102,"name":"Stern"}]');
  assert.equal(looks(list, "cards", "en")[0].name, "Emperor");
  assert.equal(looks(null, "cards", "en").length, 0);
});

test("a frame that moves shows its still picture first, then its loop; not for who asked for less motion, and the old picture while there is none", async () => {
  const shown = async ({ less = false, there = () => true } = {}) => {
    const drawn = [];
    const holder = { style: { setProperty: (_, value) => drawn.push(/frame-[^.]+/u.exec(value)[0]) }, classList: { add() {}, remove() {} }, removeAttribute() {} };
    class Image { addEventListener(event, act) { this[event] = act; } set src(value) { this.source = value; queueMicrotask(() => (there(value) ? this.load() : this.error())); } }
    const page = { module: { exports: {} }, Image, queueMicrotask, contentFile: (path) => path, overviewSeen: () => ({ worn: null }), pagePart: () => holder,
      loadContentData: async () => ({ languages: ["en"], frames: { 18: ["Plant"], 38: ["Boughs"] } }), window: { matchMedia: () => ({ matches: less }) } };
    vm.createContext(page);
    vm.runInContext(read("public/profile-worn.js"), page);
    return { draw: async (id) => { await vm.runInContext(`drawFrame(${JSON.stringify(id)})`, page); return drawn.join(); } };
  };
  assert.equal(await (await shown()).draw("18"), "frame-18-still,frame-18-moving");
  assert.equal(await (await shown({ less: true })).draw("18"), "frame-18-still");
  assert.equal(await (await shown({ there: (path) => !/still|moving/u.test(path) })).draw("18"), "frame-18");
  assert.equal(await (await shown()).draw("38"), "frame-38");
});
