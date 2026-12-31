import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const context = { window: {}, structuredClone };
vm.runInNewContext(read("public/profile-page.js").split("window.AniiProfilePage = AniiProfilePage;")[0] + "\nwindow.AniiProfilePage = AniiProfilePage;", context);
vm.runInNewContext(read("public/profile-edit.js").split("window.AniiProfileEdit = AniiProfileEdit;")[0] + "\nwindow.AniiProfileEdit = AniiProfileEdit;", context);
const { AniiProfilePage: page, AniiProfileEdit: edit } = context.window;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("a ready-made page changes the look, the order and the widths, never what the player wrote, picked or hid", () => {
  let mine = page.defaultPage();
  mine = page.addBlock(mine, "text", { text: "Hello", size: "third" }).page;
  mine = page.change(page.change(mine, "sim", { hidden: true }), "photos", { cover: "p2", captions: { p1: "Us" }, height: "short" });
  mine = { ...mine, headline: "Hi", look: { ...mine.look, picture: "1021204" } };
  for (const key of Object.keys(edit.READY_PAGES)) {
    const made = plain(edit.readyPage(mine, key, page.isOwn));
    assert.deepEqual(made.blocks.map((block) => block.id).sort(), plain(mine).blocks.map((block) => block.id).sort(), key);
    const of = (id) => made.blocks.find((block) => block.id === id);
    assert.deepEqual(of("text-1"), { id: "text-1", type: "text", size: "third", text: "Hello" });
    assert.equal(of("sim").hidden, true);
    assert.deepEqual([of("photos").cover, of("photos").captions, of("photos").height], ["p2", { p1: "Us" }, "short"]);
    assert.equal(made.headline, "Hi");
    assert.equal(made.look.picture, "1021204");
    assert.ok(made.blocks.every((block) => page.SIZES.includes(block.size)));
  }
  assert.equal(edit.readyPage(mine, "records", page.isOwn).blocks[0].id, "trophies");
  assert.equal(edit.readyPage({ ...mine, look: { ...mine.look, background: "photo:p1" } }, "records", page.isOwn).look.background, "photo:p1");
  assert.equal(edit.readyPage(mine, "none", page.isOwn), mine);
});

test("every ready-made page names each of the site's cards once, and has room for the player's own", () => {
  for (const [key, { parts }] of Object.entries(edit.READY_PAGES)) {
    const ids = plain(parts).map((part) => part.split(":")[0]);
    assert.deepEqual([...ids].sort(), [...plain(page.SITE_BLOCKS), "own"].sort(), key);
  }
});

test("a new part goes right after the picked one, or first when none is picked", () => {
  const mine = page.change(page.defaultPage(), "about", { hidden: true });
  assert.equal(edit.newPlace(mine, "photos"), "interlink");
  assert.equal(edit.newPlace(mine, "history"), "");
  assert.equal(edit.newPlace(mine, ""), "trophies");
  assert.equal(edit.newPlace(mine, "trophies", "photos"), "interlink");
});

test("a text goes by its first words on the map", () => {
  assert.equal(edit.firstWords("  Looking for\n a fourth "), "Looking for a fourth");
  assert.equal(edit.firstWords("Hello there this is a long first line of words"), "Hello there this is a long…");
  assert.equal(edit.firstWords("Hello there this is one longer first line of words"), "Hello there this is one…");
  assert.equal([...edit.firstWords("一".repeat(60))].length, 27);
  assert.equal(edit.firstWords(""), "");
});

test("a part comes to the middle of what is still seen, a tall one or one to write in to its top", () => {
  const strip = { top: 500, bottom: 900 };
  assert.equal(edit.scrollFor({ top: 100, height: 200 }, strip), -500);     // to 600-800
  assert.equal(edit.scrollFor({ top: 100, height: 900 }, strip), -400);
  assert.equal(edit.scrollFor({ top: 100, height: 200 }, strip, true), -400);
});

test("the editor's files load in order, and its tabs have a box each", () => {
  const home = read("public/index.html");
  assert.match(home, /src="\/profile-page\.js\?v=[^"]+" defer><\/script>\s*<script src="\/profile-tabs\.js\?v=[^"]+" defer><\/script>\s*<script src="\/profile-runs\.js\?v=[^"]+" defer><\/script>\s*<script src="\/profile-edit\.js\?v=[^"]+" defer>/u);
  const tabs = [.../const EDIT_TABS = (.+);/u.exec(read("public/profile-edit.js"))[1].matchAll(/\["(\w+)", "[^"]+"\]/gu)].map(([, id]) => id);
  assert.deepEqual(tabs.sort(), [...home.matchAll(/data-tab-box="(\w+)"/gu)].map(([, id]) => id).sort());
});

test("Change cover: only while editing, and only while the Photos card is on the page", () => {
  assert.match(read("public/profile-page.js"), /for \(const part of \["picture-change", "art-change"\]\) pagePart\(part\)\.hidden = true;/u);
  assert.match(read("public/profile-edit.js"), /pagePart\("art-change"\)\.hidden = !editing \|\| !ownPage\.overview\.photos\?\.length \|\| Boolean\(ownPage\.edit\.page\.blocks\.find\(\(block\) => block\.id === "photos"\)\?\.hidden\);/u);
});
