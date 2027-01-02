import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const context = { window: {}, structuredClone };
vm.runInNewContext(readFileSync(new URL("../public/profile-blocks.js", import.meta.url), "utf8"), context);
const blocks = context.window.AniiProfileBlocks;
const plain = (value) => JSON.parse(JSON.stringify(value));
// a part from top to bottom: "id x width", blocks beside each other joined by " | "
const map = (page, part = "all", device = "at") => {
  const lines = [];
  for (const item of plain(blocks.itemsOf(page, device)).filter((one) => one.on === part && !one.cover).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const last = lines.at(-1);
    if (last && item.y < last.end) { last.text += ` | ${item.id} ${item.x} ${item.w}`; last.end = Math.max(last.end, item.y + item.h); } else lines.push({ text: `${item.id} ${item.x} ${item.w}`, end: item.y + item.h });
  }
  return lines.map((line) => line.text);
};
const hidden = (page) => plain(page.blocks.filter((block) => block.hidden).map((block) => block.id).sort());
const place = (items, id) => { const { x, y, w, h } = items.find((item) => item.id === id); return [x, y, w, h]; };
const box = (id, x, y, w, h, more = {}) => ({ id, on: "all", x, y, w, h, ...more });
const { gap } = blocks.CANVAS.at;
const clear = (items) => {
  const solid = items.filter((item) => !item.cover && item.h > 0);
  for (const a of solid) for (const b of solid) if (a.id < b.id) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} over ${b.id}`);
};
// every block once, every place on its canvas, nothing over another
function sound(page) {
  assert.equal(new Set(page.blocks.map((block) => block.id)).size, page.blocks.length);
  for (const block of page.blocks) if (!block.hidden) assert.ok(block.on && block.at, block.id);
  for (const device of ["at", "phone"]) {
    const items = plain(blocks.itemsOf(page, device));
    for (const { id, x, y, w, h } of items) assert.ok(x >= 0 && y >= 0 && h >= 0 && w > 0 && x + w <= blocks.CANVAS[device].width, `${device} ${id} ${[x, y, w, h]}`);
    for (const part of ["all", ...blocks.TABS]) clear(items.filter((item) => item.on === part));
  }
  return page;
}

test("a new page has every block, on its tab", () => {
  const page = sound(blocks.start());
  const on = (part) => plain(page.blocks.filter((block) => !block.hidden && block.on === part).map((block) => block.id).sort());
  assert.deepEqual(on("all"), ["name", "numbers", "picture", "quote", "social", "tabs"]);
  assert.deepEqual(on("overview"), ["about", "badges", "facts", "history"]);
  assert.deepEqual(on("season"), ["eggheist", "interlink", "places", "sim", "trophies"]);
  assert.deepEqual(on("collection"), ["collection", "stats"]);
  assert.deepEqual(on("photos"), ["photos"]);
  assert.deepEqual(hidden(page), ["cover", "share"]);
});

test("a page from before keeps its order, its neighbours, its texts and what was hidden", () => {
  const old = { look: { background: "photo:p1", color: "gold", font: "bold", picture: "1021204" }, status: "Hi", links: ["https://x.com/a"], headline: "Mine", line: "", tabbed: true, blocks: [
    { id: "text-2", type: "text", size: "half", column: 3, text: "right" }, { id: "text-1", type: "text", size: "half", column: 0, text: "left" },
    { id: "history", type: "history", size: "full" }, { id: "about", type: "about", size: "third", title: "Me" }, { id: "sim", type: "sim", size: "wide", hidden: true },
    { id: "trophies", type: "trophies", size: "full" }, { id: "photos", type: "photos", size: "full", cover: "p2", captions: { p2: "Us" } }] };
  const page = sound(blocks.pageOf(old));
  assert.deepEqual(map(page, "overview").slice(0, 1), ["text-1 0 581 | text-2 599 581"]);
  const items = blocks.itemsOf(page, "at");
  const top = (id) => items.find((item) => item.id === id).y;
  assert.ok(top("text-1") < top("history") && top("history") < top("about"));
  assert.deepEqual(hidden(page), ["share", "sim"]);
  const of = (id) => plain(blocks.find(page, id));
  assert.deepEqual([of("about").title, of("text-1").text, of("photos").captions], ["Me", "left", { p2: "Us" }]);
  assert.deepEqual([page.headline, page.status, page.look.background, page.look.picture, page.look.cover], ["Mine", "Hi", "photo:p1", "1021204", "photo:p2"]);
  assert.ok(!("tabbed" in page) && page.blocks.every((block) => !("size" in block || "column" in block)));
});

test("a page of rows stands on the canvas as it stood", () => {
  const rows = { v: 2, look: { color: "gold" }, status: "", links: [], headline: "Hi", line: "",
    rows: [{ tab: "all", widths: [4, 8] }, { tab: "all", widths: [12] }, { tab: "season", widths: [6, 6] }],
    blocks: [{ id: "picture", type: "picture", row: 0, col: 0 }, { id: "name", type: "name", row: 0, col: 1, align: "right" }, { id: "tabs", type: "tabs", row: 1, col: 0 },
      { id: "sim", type: "sim", row: 2, col: 1 }, { id: "text-1", type: "text", text: "Mine", row: 2, col: 0 }, { id: "about", type: "about", hidden: true, title: "Me" }] };
  const page = sound(blocks.pageOf(rows));
  assert.deepEqual([page.v, page.headline, page.look.color, "rows" in page], [3, "Hi", "gold", false]);
  assert.match(map(page)[0], /^picture 0 .* \| name 399 /u);
  assert.deepEqual(map(page, "season"), ["text-1 0 581 | sim 599 581"]);
  assert.deepEqual([blocks.find(page, "name").align, blocks.find(page, "about").title, blocks.find(page, "about").hidden], ["right", "Me", true]);
  assert.deepEqual(plain(blocks.pageOf(plain(page))), plain(page));
});

test("places follow the heights: what grows pushes only what is under it, what shows nothing gives its place", () => {
  const items = [box("a", 0, 0, 500, 100), box("b", 518, 0, 500, 100), box("c", 0, 118, 500, 100), box("d", 518, 158, 500, 100)];
  const now = (heights) => (item) => heights[item.id] ?? item.h;
  let next = blocks.settle(items, now({ a: 160 }), gap);
  assert.deepEqual([place(next, "c"), place(next, "d")], [[0, 178, 500, 100], [518, 158, 500, 100]]);
  next = blocks.settle(items, now({ b: 60 }), gap);                                // the space the player left stays
  assert.deepEqual(place(next, "d"), [518, 118, 500, 100]);
  next = blocks.settle(items, now({ a: 0 }), gap);
  assert.deepEqual(place(next, "c"), [0, 0, 500, 100]);
  assert.deepEqual(plain(blocks.settle(items, now({}), gap)), plain(items));
  // the cover ends as far under what stands on it as it did, and pushes nothing
  const covered = [box("cover", 0, 0, 1180, 200, { cover: true }), box("a", 0, 80, 500, 100), box("c", 0, 218, 500, 100)];
  next = blocks.settle(covered, now({ a: 150 }), gap);
  assert.deepEqual([place(next, "cover"), place(next, "a"), place(next, "c")[1]], [[0, 0, 1180, 250], [0, 80, 500, 150], 268]);
});

test("a block goes where it is let go; what is there makes room, the rest stays", () => {
  const items = [box("a", 0, 0, 500, 100), box("b", 0, 118, 500, 100), box("c", 600, 0, 500, 300)];
  // on free canvas: exactly there, with nothing else moved
  let next = blocks.drop(items, { ...items[1], x: 20, y: 400 }, gap);
  assert.deepEqual([place(next, "b"), place(next, "a"), place(next, "c")], [[20, 400, 500, 100], [0, 0, 500, 100], [600, 0, 500, 300]]);
  // on the upper half of another: that one goes under it
  next = blocks.drop(items, { ...items[1], y: 10 }, gap);
  assert.deepEqual([place(next, "b"), place(next, "a"), place(next, "c")], [[0, 0, 500, 100], [0, 118, 500, 100], [600, 0, 500, 300]]);
  // on the lower half: it goes under that one
  next = blocks.drop(items, { ...items[0], y: 175 }, gap);
  assert.ok(place(next, "a")[1] > place(next, "b")[1]);
  clear(next);
  // over two at once, everywhere on the canvas
  for (let x = 0; x <= 680; x += 40) for (let y = 0; y <= 420; y += 20) clear(blocks.drop(items, { ...items[1], x, y }, gap));
  // beside the few words of a wide block that shows nothing else there: that one ends before it
  const name = [box("name", 0, 0, 800, 100), box("quote", 0, 200, 300, 60)];
  next = blocks.drop(name, { ...name[1], x: 500, y: 20 }, gap, new Map([["name", [0, 200]]]));
  assert.deepEqual([place(next, "quote"), place(next, "name")], [[500, 20, 300, 60], [0, 0, 482, 100]]);
});

test("a wider block takes the room of the one beside it, until that is at its least", () => {
  const items = [box("a", 0, 0, 581, 100), box("b", 599, 0, 581, 100), box("under", 0, 118, 1180, 100)];
  let next = blocks.stretch(items, { ...items[0], w: 781 }, blocks.CANVAS.at);
  assert.deepEqual([place(next, "a"), place(next, "b"), place(next, "under")], [[0, 0, 781, 100], [799, 0, 381, 100], [0, 118, 1180, 100]]);
  next = blocks.stretch(items, { ...items[1], x: 199, w: 981 }, blocks.CANVAS.at);
  assert.deepEqual([place(next, "a"), place(next, "b")], [[0, 0, 181, 100], [199, 0, 981, 100]]);
  next = blocks.stretch(items, { ...items[0], w: 1180 }, blocks.CANVAS.at);
  assert.equal(place(next, "b")[2], blocks.CANVAS.at.least);
  clear(next);
  // narrower leaves the other as it is
  assert.deepEqual(place(blocks.stretch(items, { ...items[0], w: 300 }, blocks.CANVAS.at), "b"), [599, 0, 581, 100]);
});

test("a dragged block stops in line with the others, the columns and the middle, only when it is close", () => {
  const items = [box("a", 103, 40, 300, 100), box("b", 0, 300, 200, 50)];
  const at = (x, y) => plain(blocks.snap({ ...items[1], x, y }, items, blocks.CANVAS.at, 6));
  assert.deepEqual([at(107, 43).x, at(107, 43).y, at(107, 43).lines], [-4, -3, { x: 103, y: 40 }]);
  assert.equal(at(492, 300).x, -2);                                                  // 490: its middle on the page's
  assert.equal(at(520, 300).y, 0);
  assert.equal(plain(blocks.snap({ ...items[1], w: 200, x: 206 }, items, blocks.CANVAS.at, 6, "e")).x, -3);     // its right edge to 403
});

test("the phone follows the computer by itself, until something is changed there", () => {
  const page = blocks.start();
  assert.deepEqual(map(page, "all", "phone").slice(0, 1), ["name 118 227 | picture 0 104"]);
  assert.ok(map(page, "overview", "phone").every((line) => line.endsWith(" 0 345")));
  // whatever the layout, the picture with the name beside it comes first there
  for (const key of Object.keys(blocks.ARRANGEMENTS)) {
    const next = blocks.arrange(page, key);
    const first = blocks.itemsOf(next, "phone").filter((item) => !item.cover && (!blocks.hasTabs(next) || item.on === "all")).sort((a, b) => a.y - b.y).slice(0, 3).map((item) => item.id).sort();
    assert.deepEqual(plain(first), ["name", "picture", "social"], key);
  }
  // moved on the computer: the phone goes along
  const top = (from, id) => blocks.itemsOf(from, "phone").find((item) => item.id === id).y;
  const wide = (from) => blocks.itemsOf(from, "at").filter((item) => item.on === "overview");
  const lift = (from) => blocks.keep(from, "at", blocks.drop(wide(from), { ...wide(from).find((item) => item.id === "history"), y: 0 }, gap));
  assert.ok(top(page, "history") > top(page, "about"));
  const moved = sound(lift(page));
  assert.ok(top(moved, "history") < top(moved, "about"));
  // changed on the phone: the computer stays, and doesn't move the phone any more
  const small = blocks.itemsOf(page, "phone").map((item) => (item.id === "quote" ? { ...item, w: 200 } : item));
  const own = sound(blocks.keep(page, "phone", small));
  assert.equal(own.phoneOwn, true);
  assert.deepEqual(map(own), map(page));
  assert.deepEqual(map(lift(own), "overview", "phone"), map(own, "overview", "phone"));
  // a new block comes to both
  const more = sound(blocks.add(own, "text", { text: "New" }, { on: "overview", y: 0 }).page);
  assert.ok(map(more, "overview", "phone").includes("text-1 0 345"));
  // and back to following
  assert.deepEqual(plain(blocks.likeWide(own)), plain(page));
});

test("hidden with one press and back with one, with all that belongs to it", () => {
  const page = blocks.change(blocks.start(), "facts", { back: "none", title: "Who" });
  const without = sound(blocks.hide(page, "facts"));
  assert.deepEqual(hidden(without), ["cover", "facts", "share"]);
  const back = sound(blocks.show(without, "facts"));
  assert.deepEqual([blocks.find(back, "facts").back, blocks.find(back, "facts").title, "hidden" in blocks.find(back, "facts")], ["none", "Who", false]);
  assert.deepEqual(plain(blocks.find(back, "facts").at.slice(0, 1)), plain(blocks.find(page, "facts").at.slice(0, 1)));
  // every block can go and come back
  let none = page;
  for (const { id } of page.blocks) none = sound(blocks.hide(none, id));
  assert.deepEqual(blocks.itemsOf(none, "at").length, 0);
  let all = none;
  for (const { id } of page.blocks) all = sound(blocks.show(all, id));
  assert.deepEqual(hidden(all), []);
  // one of the player's own can go for good
  const { page: more, id } = blocks.add(page, "text", {}, { on: "overview" });
  assert.equal(blocks.find(sound(more), id).on, "overview");
  assert.equal(blocks.find(blocks.remove(more, id), id), undefined);
});

test("without the tabs everything is on one page; with them again each block is on its tab", () => {
  const page = blocks.start();
  const one = sound(blocks.hide(page, "tabs"));
  const items = blocks.itemsOf(one, "at");
  clear(items);
  assert.equal(items.length, page.blocks.filter((block) => !block.hidden).length - 1);
  const back = sound(blocks.show(one, "tabs"));
  for (const part of blocks.TABS) assert.deepEqual(map(back, part).join().match(/[a-z]+/gu).sort(), map(page, part).join().match(/[a-z]+/gu).sort(), part);
});

test("one step up or down always moves the block, until the end", () => {
  let items = blocks.itemsOf(blocks.start(), "at").filter((item) => item.on === "overview");
  const y = () => items.find((item) => item.id === "history").y;
  for (const by of [-1, 1]) {
    for (let i = 0, last = null; i < 12 && last !== items; i += 1) {
      last = items;
      const was = y();
      items = blocks.step(items, "history", by, gap);
      clear(items);
      if (items !== last) assert.ok(by < 0 ? y() < was : y() > was);
    }
    if (by < 0) assert.equal(y(), 0);
  }
});

test("another arrangement keeps every block, what is hidden and what was written; without tabs all of it shows", () => {
  let mine = blocks.add(blocks.hide(blocks.start(), "sim"), "text", { text: "Hello" }).page;
  mine = { ...mine, headline: "Hi" };
  for (const key of Object.keys(blocks.ARRANGEMENTS)) {
    const next = sound(blocks.arrange(mine, key));
    assert.deepEqual(plain(next.blocks.map((block) => block.id).sort()), plain(mine.blocks.map((block) => block.id).sort()), key);
    assert.deepEqual(hidden(next), ["cover", "share", "sim", ...(blocks.ARRANGEMENTS[key].tabs ? [] : ["tabs"])].sort(), key);
    assert.equal(blocks.find(next, "text-1").text, "Hello");
    assert.equal(next.headline, "Hi");
  }
});

test("a look changes colours and letters, keeps the player's photo and texts; starting over keeps what they wrote", () => {
  let mine = blocks.change(blocks.start(), "about", { color: "pink", back: "none", align: "right", title: "Me" });
  mine = { ...mine, look: { ...mine.look, background: "photo:p1", picture: "1021204" } };
  for (const key of Object.keys(blocks.LOOKS)) {
    const next = sound(blocks.dress(mine, key));
    assert.deepEqual([next.look.background, next.look.picture, next.look.color], ["photo:p1", "1021204", blocks.LOOKS[key].look.color]);
    const { on, at, ...about } = plain(blocks.find(next, "about"));
    assert.deepEqual([on, at, about], ["overview", plain(blocks.find(mine, "about").at), { id: "about", type: "about", align: "right", title: "Me" }]);
    assert.equal(Boolean(next.look.cover), !blocks.find(next, "cover").hidden, key);
  }
  const over = sound(blocks.startOver(blocks.arrange(mine, "side")));
  for (const part of ["all", ...blocks.TABS]) assert.deepEqual(map(over, part), map(blocks.start(), part));
  assert.deepEqual([over.look.background, over.look.picture, blocks.find(over, "about").title], ["plains", "1021204", "Me"]);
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
  // one of the game's avatars as the picture and of its cards as the cover; the older form of a page knows neither
  const game = server.cleanProfilePage({ ...plain(blocks.start()), look: { picture: "avatar:4", cover: "card:31" } });
  assert.deepEqual([game.look.picture, game.look.cover], ["avatar:4", "card:31"]);
  assert.equal("picture" in server.olderPage(game).look, false);
  assert.equal(blocks.dress(plain(blocks.setCover(blocks.start(), "card:31")), Object.keys(blocks.LOOKS || { space: 1 })[0]).look.cover, "card:31", "another look keeps the card they picked");
});
test("the server refuses what no editor makes", () => {
  const page = () => plain(blocks.start());
  const wrong = [
    (p) => { p.blocks[0].at = [1100, 0, 200, 50]; }, (p) => { p.blocks[0].at = [-1, 0, 200, 50]; }, (p) => { p.blocks[0].at = [0, 0, 0, 50]; }, (p) => { p.blocks[0].at = [0, 1e9, 200, 50]; },
    (p) => { p.blocks[0].at = [0, 0, 200, 1e6]; }, (p) => { p.blocks[0].at = [0, 0.5, 200, 50]; }, (p) => { p.blocks[0].at = ["0", 0, 200, 50]; }, (p) => { p.blocks[0].at = [0, 0, 200]; },
    (p) => { p.blocks[1].phone = [0, 0, 400, 50]; }, (p) => { p.blocks[1].on = "secret"; }, (p) => { delete p.blocks[1].at; }, (p) => { delete p.blocks[1].on; },
    (p) => { p.blocks[0].id = "other"; }, (p) => { p.blocks.push(p.blocks[0]); }, (p) => { p.blocks[0].back = "url(x)"; }, (p) => { p.blocks[0].type = "gone"; }, (p) => { p.v = 4; p.look = 0; },
    (p) => { p.blocks[0].font = "Comic"; }, (p) => { p.look.cover = "https://example.com/x.png"; }, (p) => { p.look.background = "photo:../x"; }, (p) => { p.look.frame = "38x"; }, (p) => { p.look.picture = "avatar:0"; }, (p) => { p.look.picture = "card:31"; }, (p) => { p.look.picture = "avatar:4/../x"; }, (p) => { p.look.cover = "avatar:4"; }, (p) => { p.look.cover = "card:"; }, (p) => { p.look.background = "card:31"; },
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
  page = blocks.setCover(page, "photo:abc123def456");
  const kept = server.cleanProfilePage(plain(page));
  assert.deepEqual(server.placedPhotos(kept), ["abc123def456"]);
  const all = server.pageForVisitor(kept, { about: true, photos: true, photoIds: ["abc123def456"] });
  assert.ok(!all.blocks.some((block) => block.hidden));
  assert.equal(all.blocks.find((block) => block.type === "photo").photo, "abc123def456");
  assert.ok(all.blocks.every((block) => block.at[2] > 0));
  const none = server.pageForVisitor(kept, { about: false, photos: false });
  assert.ok(!JSON.stringify(none).includes("abc123def456") && !/Hello|Here|Words/u.test(JSON.stringify(none)));
  // what they don't get leaves its place, so the page looks to them as it does to the player; nothing says what it was
  const places = none.blocks.filter((block) => block.type === "gone");
  assert.deepEqual(places.map((block) => Object.keys(block).sort().join()), Array(3).fill("at,id,on,type"));
  assert.deepEqual(places.map((block) => block.at).sort().join(), kept.blocks.filter((block) => ["about", "photo-1", "text-1"].includes(block.id)).map((block) => block.at).sort().join());
  // the page takes them as they come: everything else stands where the player has it
  const stands = (one, device) => plain(blocks.itemsOf(one, device)).filter((item) => !/^(gone|about|photo-1|text-1)/u.test(item.id)).map((item) => [item.id, item.x, item.y, item.w]).sort();
  for (const device of ["at", "phone"]) assert.deepEqual(stands(blocks.pageOf(plain(none)), device).filter(([id]) => id !== "cover"), stands(page, device).filter(([id]) => id !== "cover"), device);
  assert.equal(server.pageForVisitor(server.cleanProfilePage(plain(blocks.hide(blocks.setCover(page, "photo:abc123def456"), "cover"))), { about: true, photos: true, photoIds: ["abc123def456"] }).look.cover, "");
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
