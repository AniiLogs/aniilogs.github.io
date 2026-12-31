import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const context = { window: {}, structuredClone };
vm.runInNewContext(readFileSync(new URL("../public/profile-blocks.js", import.meta.url), "utf8"), context);
const blocks = context.window.AniiProfileBlocks;
const plain = (value) => JSON.parse(JSON.stringify(value));
// "tab widths: a b | c" per row
const map = (page) => plain(page.rows.map((row, index) => `${row.tab} ${row.widths.join("-")}: ${row.widths.map((_, col) => page.blocks.filter((block) => !block.hidden && block.row === index && block.col === col).map((block) => block.id).join(" ")).join(" | ")}`));
const hidden = (page) => plain(page.blocks.filter((block) => block.hidden).map((block) => block.id).sort());
// every block once, every place real, every row twelve wide
function sound(page) {
  assert.equal(new Set(page.blocks.map((block) => block.id)).size, page.blocks.length);
  for (const block of page.blocks) if (!block.hidden) assert.ok(page.rows[block.row]?.widths[block.col], block.id);
  for (const row of page.rows) {
    assert.equal(row.widths.reduce((a, b) => a + b, 0), 12, String(row.widths));
    assert.ok(row.widths.length <= 3 && row.widths.every((width) => width >= 2));
  }
  return page;
}

test("a new page has every block, on its tab", () => {
  const page = sound(blocks.start());
  assert.deepEqual(map(page), ["all 2-6-4: picture | name social | quote", "all 12: numbers", "all 12: tabs", "overview 8-4: about history | facts badges",
    "season 8-4: trophies | places", "season 6-6: interlink | sim eggheist", "collection 12: stats collection", "photos 12: photos"]);
  assert.deepEqual(hidden(page), ["share"]);
});

test("a page from before keeps its order, its neighbours, its texts and what was hidden", () => {
  const old = { look: { background: "photo:p1", color: "gold", font: "bold", picture: "1021204" }, status: "Hi", links: ["https://x.com/a"], headline: "Mine", line: "", tabbed: true, blocks: [
    { id: "text-2", type: "text", size: "half", column: 3, text: "right" }, { id: "text-1", type: "text", size: "half", column: 0, text: "left" },
    { id: "history", type: "history", size: "full" }, { id: "about", type: "about", size: "third", title: "Me", height: "short" }, { id: "sim", type: "sim", size: "wide", hidden: true },
    { id: "trophies", type: "trophies", size: "full" }, { id: "photos", type: "photos", size: "full", cover: "p2", captions: { p2: "Us" } }] };
  const page = sound(blocks.pageOf(old));
  assert.deepEqual(map(page).filter((row) => !row.startsWith("all")), ["overview 6-6: text-1 | text-2", "overview 8-4: history about | facts badges",
    "season 8-4: trophies interlink eggheist | places", "collection 12: stats collection", "photos 12: photos"]);
  assert.deepEqual(hidden(page), ["share", "sim"]);
  const of = (id) => plain(blocks.find(page, id));
  assert.deepEqual([of("about").title, of("about").height, of("text-1").text, of("photos").captions], ["Me", "short", "left", { p2: "Us" }]);
  assert.deepEqual([page.headline, page.status, page.look.background, page.look.picture, page.look.cover], ["Mine", "Hi", "photo:p1", "1021204", "photo:p2"]);
  assert.ok(!("tabbed" in page) && page.blocks.every((block) => !("size" in block || "column" in block)));
});

test("a block goes into a column, beside a row as a new column, or into a row of its own", () => {
  const page = blocks.start();
  // the quote, onto the page and back onto the cover
  let next = sound(blocks.put(page, "quote", { row: 3, col: 0, before: "about" }));
  assert.equal(map(next)[3], "overview 8-4: quote about history | facts badges");
  assert.equal(map(next)[0], "all 2-6-4: picture | name social | ");
  next = sound(blocks.put(next, "quote", { row: 0, col: 1, before: "" }));
  assert.equal(map(next)[0], "all 2-6-4: picture | name social quote | ");
  // a new column; a fourth isn't possible
  next = sound(blocks.put(page, "facts", { row: 3, column: 0 }));
  assert.equal(map(next)[3], "overview 4-4-4: facts | about history | badges");
  assert.equal(blocks.put(next, "trophies", { row: 3, column: 1 }), next);
  // a column alone in its place moved within its full row
  next = sound(blocks.put(next, "facts", { row: 3, column: 3 }));
  assert.equal(map(next)[3], "overview 4-4-4: about history | badges | facts");
  next = sound(blocks.put(next, "badges", { row: 3, column: 0 }));
  assert.equal(map(next)[3], "overview 4-4-4: badges | about history | facts");
  // a row of its own; the column it leaves empty closes
  next = sound(blocks.put(page, "places", { at: 3, tab: "overview" }));
  assert.deepEqual(map(next).slice(3, 6), ["overview 12: places", "overview 8-4: about history | facts badges", "season 12: trophies"]);
  assert.deepEqual(map(page), map(blocks.start()));                 // the page before is as it was
  assert.equal(blocks.put(page, "about", { row: 3, col: 0, before: "about" }), page);
});

test("hidden with one press and back with one, with all that belongs to it", () => {
  const page = blocks.change(blocks.start(), "facts", { back: "none", title: "Who" });
  const without = sound(blocks.hide(page, "facts"));
  assert.deepEqual(hidden(without), ["facts", "share"]);
  const back = sound(blocks.show(without, "facts", { after: "about" }));
  assert.equal(map(back)[3], "overview 8-4: about facts history | badges");
  assert.deepEqual([blocks.find(back, "facts").back, blocks.find(back, "facts").title, "hidden" in blocks.find(back, "facts")], ["none", "Who", false]);
  assert.equal(map(sound(blocks.show(blocks.hide(page, "photos"), "photos"))).at(-1), "photos 12: photos");
  // every block can go, the cover's row stays to put something on
  let none = page;
  for (const { id } of page.blocks) none = sound(blocks.hide(none, id));
  assert.deepEqual(map(none), ["all 2-6-4:  |  | "]);
  assert.equal(map(sound(blocks.show(none, "tabs"))).at(-1), "all 12: tabs");
  // an empty text leaves nothing behind
  const { page: more, id } = blocks.add(page, "text", {}, { after: "about" });
  assert.equal(map(more)[3], "overview 8-4: about text-1 history | facts badges");
  assert.equal(blocks.find(blocks.hide(more, id), id), undefined);
});

test("columns: fewer put the last ones together, more are empty, the line between two keeps both seen", () => {
  const page = blocks.start();
  assert.equal(map(sound(blocks.setColumns(page, 3, 1)))[3], "overview 12: about history facts badges");
  assert.equal(map(sound(blocks.setColumns(page, 3, 3)))[3], "overview 4-4-4: about history | facts badges | ");
  assert.deepEqual(plain(blocks.split([8, 4], 0, 5.4)), [5, 7]);
  assert.deepEqual(plain(blocks.split([8, 4], 0, 30)), [10, 2]);
  assert.deepEqual(plain(blocks.split([4, 4, 4], 1, 0)), [4, 2, 6]);
});

test("one step up or down always moves the block, until the end", () => {
  let page = blocks.start();
  page = sound(blocks.step(page, "history", -1, "overview"));
  assert.equal(map(page)[3], "overview 8-4: history about | facts badges");
  let last = null;
  for (let i = 0; i < 12 && last !== page; i += 1) { last = page; page = sound(blocks.step(page, "history", -1, "overview")); }
  assert.equal(map(page)[0], "all 2-6-4: history picture | name social | quote");
  for (let i = 0, was = null; i < 30 && was !== page; i += 1) { was = page; page = sound(blocks.step(page, "history", 1, "overview")); }
  assert.equal(map(page)[3], "overview 8-4: about history | facts badges");
  // whole rows change places, past what is on other tabs
  assert.deepEqual(map(sound(blocks.step(blocks.start(), "tabs", -1, "overview"))).slice(1, 3), ["all 12: tabs", "all 12: numbers"]);
});

test("another arrangement keeps every block, what is hidden and what was written; without tabs all rows show", () => {
  let mine = blocks.add(blocks.hide(blocks.start(), "sim"), "text", { text: "Hello" }).page;
  mine = { ...mine, headline: "Hi" };
  for (const key of Object.keys(blocks.ARRANGEMENTS)) {
    const next = sound(blocks.arrange(mine, key));
    assert.deepEqual(plain(next.blocks.map((block) => block.id).sort()), plain(mine.blocks.map((block) => block.id).sort()), key);
    assert.deepEqual(hidden(next), ["share", "sim", ...(blocks.ARRANGEMENTS[key].tabs ? [] : ["tabs"])].sort(), key);
    assert.equal(blocks.find(next, "text-1").text, "Hello");
    assert.equal(next.headline, "Hi");
    assert.equal(blocks.rowsOn(next, "season").length, blocks.ARRANGEMENTS[key].tabs ? 5 : next.rows.length);
  }
});

test("a look changes colours and letters, keeps the player's photo and texts; starting over keeps what they wrote", () => {
  let mine = blocks.change(blocks.start(), "about", { color: "pink", back: "none", align: "right", title: "Me" });
  mine = { ...mine, look: { ...mine.look, background: "photo:p1", picture: "1021204" } };
  for (const key of Object.keys(blocks.LOOKS)) {
    const next = blocks.dress(mine, key);
    assert.deepEqual([next.look.background, next.look.picture, next.look.color], ["photo:p1", "1021204", blocks.LOOKS[key].look.color]);
    assert.deepEqual(plain(blocks.find(next, "about")), { id: "about", type: "about", align: "right", title: "Me", row: 3, col: 0 });
  }
  const over = sound(blocks.startOver(blocks.arrange(mine, "side")));
  assert.deepEqual(map(over), map(blocks.start()));
  assert.deepEqual([over.look.background, over.look.picture, blocks.find(over, "about").title], ["plains", "1021204", "Me"]);
});

test("on a phone the widest column comes first, on the cover all as they stand; columns with nothing give their room", () => {
  assert.deepEqual(plain(blocks.phoneOrder({ widths: [4, 8] })), [1, 0]);
  assert.deepEqual(plain(blocks.phoneOrder({ widths: [6, 6] })), [0, 1]);
  assert.deepEqual(plain(blocks.phoneOrder({ widths: [2, 6, 4], cover: true })), [0, 1, 2]);
  assert.deepEqual(plain(blocks.widthsLeft([2, 6, 4], new Set([2]))), [3, 9]);
});

test("a hidden block goes back to where it stood", () => {
  for (const key of Object.keys(blocks.ARRANGEMENTS)) {
    const page = blocks.arrange(blocks.start(), key);
    for (const { id } of page.blocks.filter((block) => !block.hidden && block.id !== "tabs")) {
      const back = blocks.back(blocks.hide(page, id), id, blocks.placeOf(page, id));
      assert.deepEqual(map(back), map(page), `${key}: ${id}`);
    }
  }
});

// ---- the server takes what the editor makes (src/profile-page.js)
const server = await import("../src/profile-page.js");
const words = { background: ["plains", "coral", "night", "emblem", "plain", "color"], font: ["classic", "bold", "calm", "type", "hand", "wide"] };
test("the server keeps every look and arrangement as the editor made it", () => {
  assert.deepEqual([...server.PAGE_BLOCKS].sort(), plain(blocks.SITE_IDS).sort());
  assert.deepEqual(Object.keys(server.PAGE_OWN).sort(), plain(blocks.OWN).sort());
  for (const look of Object.keys(blocks.LOOKS)) for (const way of Object.keys(blocks.ARRANGEMENTS)) {
    const made = blocks.add(blocks.arrange(blocks.dress(blocks.start(), look), way), "text", { text: "Hi", back: "none", font: "hand", scale: "xl", align: "center" }).page;
    const kept = server.cleanProfilePage(plain(made));
    assert.ok(kept, `${look} ${way}`);
    assert.deepEqual(plain(blocks.pageOf(kept)), plain(made), `${look} ${way}`);
  }
  for (const [name, list] of Object.entries(words)) for (const value of list) assert.ok(server.cleanProfilePage({ ...plain(blocks.start()), look: { [name]: value } }), value);
});
test("the server refuses what no editor makes", () => {
  const page = () => plain(blocks.start());
  const wrong = [
    (p) => { p.rows[1].widths = [6, 5]; }, (p) => { p.rows[1].widths = [1, 11]; }, (p) => { p.rows[1].widths = [3, 3, 3, 3]; }, (p) => { p.rows[1].tab = "secret"; }, (p) => { p.rows[1].cover = true; },
    (p) => { p.blocks[0].row = 99; }, (p) => { p.blocks[0].col = 5; }, (p) => { p.blocks[0].id = "other"; }, (p) => { p.blocks.push(p.blocks[0]); }, (p) => { p.blocks[0].back = "url(x)"; },
    (p) => { p.blocks[0].font = "Comic"; }, (p) => { p.look.cover = "https://example.com/x.png"; }, (p) => { p.look.background = "photo:../x"; }, (p) => { p.look.frame = "38"; }, (p) => { p.rows.length = 1; },
    (p) => { p.blocks.push({ id: "photo-1", type: "photo", photo: "https://example.com/x.png", hidden: true }); }, (p) => { p.blocks.find((b) => b.id === "numbers").pick = ["cash"]; },
  ];
  for (const [at, spoil] of wrong.entries()) { const p = page(); spoil(p); assert.equal(server.cleanProfilePage(p), null, `wrong ${at}`); }
});
test("a visitor gets no hidden block, no photo that is private or gone, and no words of a private About", () => {
  let page = blocks.start();
  page = { ...page, headline: "Hello", status: "Here" };
  page = blocks.add(page, "photo", { photo: "abc123def456", text: "Me" }).page;
  page = blocks.add(page, "text", { text: "Words" }).page;
  page = blocks.hide(page, "badges");
  page.look = { ...page.look, cover: "photo:abc123def456" };
  const kept = server.cleanProfilePage(plain(page));
  assert.deepEqual(server.placedPhotos(kept), ["abc123def456"]);
  const all = server.pageForVisitor(kept, { about: true, photos: true, photoIds: ["abc123def456"] });
  assert.ok(!all.blocks.some((block) => block.hidden));
  assert.equal(all.blocks.find((block) => block.type === "photo").photo, "abc123def456");
  assert.ok(all.blocks.every((block) => all.rows[block.row].widths[block.col] > 0));
  const none = server.pageForVisitor(kept, { about: false, photos: false });
  assert.ok(!JSON.stringify(none).includes("abc123def456") && !/Hello|Here|Words/u.test(JSON.stringify(none)));
  assert.match(JSON.stringify(server.wordsOfPage(kept)), /Hello.*Words|Words.*Hello/u);
});

test("what only a hidden block shows is not in a visitor's answer, and the page still shows the same", () => {
  const seen = { window: {}, document: undefined, AniiProfileBlocks: blocks };
  const script = readFileSync(new URL("../public/profile-tabs.js", import.meta.url), "utf8");
  vm.runInNewContext(script.slice(0, script.indexOf("// the profile as whoever looks at it gets it")), seen);
  const { keyNumbers } = seen.window.AniiProfileTabs;
  const answer = {
    profile: { displayName: "Sample", joinedAt: 5 }, main: { name: "Sample" },
    characters: [{ name: "Other", level: 9, server: "Asia" }, { name: "Sample", level: 62, exp: 1, expNeeded: 2, server: "Asia", gender: "female" }],
    gameStats: { aniimoPoint: 700, sparklingAniimo: 77, stylePoints: 123, prismanaAniimo: 4, seenAt: 8, growth: { days: 30 } },
    worn: { titles: [1, 2], gender: "female", headFrame: 38, shownBadges: [101, 102] },
    leaderboards: { interlinkParts: { current: { stars: 223 } } }, collection: { aniilog: { sparkling: 70 }, lists: [{ id: "badges", done: 44 }], lumens: { collected: 12 } },
  };
  const sent = (hide, pick) => {
    let page = { ...blocks.start(), headline: "Quoted", line: "Below it", status: "Up late", links: ["https://x.com/name"] };
    page = { ...page, look: { ...page.look, picture: "1021204" } };
    if (pick) page.blocks.find((block) => block.id === "numbers").pick = pick;
    for (const id of hide) page = blocks.hide(page, id);
    const kept = server.cleanProfilePage(plain(page));
    const facts = server.withoutHiddenFacts(answer, kept);
    if (!hide.includes("numbers")) assert.deepEqual(plain(keyNumbers(facts, kept.blocks.find((block) => block.id === "numbers").pick)), plain(keyNumbers(answer, pick)), String(hide));
    return { ...facts, page: server.pageForVisitor(kept, { about: true, photos: true }), older: server.olderPage(kept) };
  };
  assert.deepEqual(plain({ ...sent([]), page: 0, older: 0 }), plain({ ...answer, page: 0, older: 0 }));
  const { page: quiet, older } = sent(["quote", "social", "picture"]);
  // nor does the old form say it, which has no way to hide these
  assert.deepEqual([older.headline, older.line, older.status, older.links, sent([]).older.headline], ["", "", "", [], "Quoted"]);
  assert.deepEqual([quiet.headline, quiet.line, quiet.status, quiet.links, quiet.look.picture], ["", "", "", [], undefined]);
  assert.deepEqual(sent(["badges"]).worn, { titles: [1, 2], gender: "female", headFrame: 38 });
  assert.deepEqual(sent(["name", "picture"]).worn, { shownBadges: [101, 102] });
  assert.equal(sent(["name", "picture", "badges"]).worn, null);
  // the level stands in the numbers too, the rest of About doesn't
  const less = sent(["facts"]);
  assert.deepEqual([less.characters, less.profile.joinedAt, less.main.name], [[{ name: "Sample", level: 62 }], null, "Sample"]);
  assert.deepEqual(sent(["facts"], ["stars"]).characters, []);
  assert.deepEqual(sent(["facts", "numbers"]).characters, []);
  // the numbers of the game's Profile screen: only the ones at the top, or none
  assert.deepEqual(sent(["stats"]).gameStats, { sparklingAniimo: 77 });
  assert.deepEqual(sent(["stats"], ["style", "level"]).gameStats, { stylePoints: 123 });
  assert.equal(sent(["stats", "numbers"]).gameStats, null);
  // a page from before has no such blocks: nothing changes
  assert.equal(server.withoutHiddenFacts(answer, null), answer);
});
