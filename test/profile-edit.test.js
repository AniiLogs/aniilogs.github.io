import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const context = { window: {}, structuredClone };
vm.runInNewContext(read("public/profile-edit.js").split("window.AniiProfileEdit = AniiProfileEdit;")[0] + "\nwindow.AniiProfileEdit = AniiProfileEdit;", context);
const { AniiProfileEdit: edit } = context.window;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("a text goes by its first words in the list of blocks", () => {
  const code = read("public/profile-edit.js");
  const firstWords = vm.runInNewContext(`(${code.slice(code.indexOf("function firstWords"), code.indexOf("function drawPartTab"))})`);
  assert.equal(firstWords("  Looking for\n a fourth "), "Looking for a fourth");
  assert.equal([...firstWords("一".repeat(60))].length, 25);
  assert.equal(firstWords(""), "");
});

test("a dragged block: in a column, beside a row, between two rows, and nowhere when it is there already", () => {
  const block = (id, top, bottom) => ({ id, top, bottom });
  const rows = [
    { row: 0, left: 0, right: 1000, top: 0, bottom: 200, cols: [{ left: 0, right: 490, blocks: [block("a", 0, 90), block("b", 110, 200)] }, { left: 510, right: 1000, blocks: [block("c", 0, 200)] }] },
    { row: 2, left: 0, right: 1000, top: 220, bottom: 400, cols: [{ left: 0, right: 1000, blocks: [block("d", 220, 400)] }] },
  ];
  const at = (x, y, id, most) => plain(edit.placeAt({ x, y }, rows, id, most)?.to ?? null);
  assert.deepEqual(at(700, 40, "d"), { row: 0, col: 1, before: "c" });
  assert.deepEqual(at(250, 180, "d"), { row: 0, col: 0, before: "" });
  assert.deepEqual(at(250, 100, "c"), { row: 0, col: 0, before: "b" });
  assert.deepEqual(at(5, 100, "d"), { row: 0, column: 0 });
  assert.deepEqual(at(500, 100, "d"), { row: 0, column: 1 });
  assert.deepEqual(at(995, 100, "d"), { row: 0, column: 2 });
  assert.deepEqual(at(995, 60, "d", 0), { row: 0, col: 1, before: "c" });      // on a phone there are no sides
  assert.deepEqual(at(500, 210, "a"), { between: [0, 2] });
  assert.deepEqual(at(500, 420, "a"), { between: [2, -1] });
  assert.equal(at(500, 210, "d"), null);
  assert.equal(at(250, 100, "a"), null);
  assert.equal(at(995, 100, "c"), null);
});

test("a part comes to the middle of what is still seen, a tall one or one to write in to its top", () => {
  const strip = { top: 500, bottom: 900 };
  assert.equal(edit.scrollFor({ top: 100, height: 200 }, strip), -500);     // to 600-800
  assert.equal(edit.scrollFor({ top: 100, height: 900 }, strip), -400);
  assert.equal(edit.scrollFor({ top: 600, height: 200 }, strip), 0);         // all of it is seen: the page stays
});

test("the editor's files load in order, and its tabs have a box each", () => {
  const home = read("public/index.html");
  assert.match(home, /src="\/profile-blocks\.js\?v=[^"]+" defer><\/script>\s*<script src="\/profile-page\.js\?v=[^"]+" defer><\/script>\s*<script src="\/profile-tabs\.js\?v=[^"]+" defer><\/script>\s*<script src="\/profile-runs\.js\?v=[^"]+" defer><\/script>\s*<script src="\/profile-edit\.js\?v=[^"]+" defer>/u);
  const tabs = [.../const EDIT_TABS = (.+);/u.exec(read("public/profile-edit.js"))[1].matchAll(/\["(\w+)", "[^"]+"\]/gu)].map(([, id]) => id);
  assert.deepEqual([...tabs, "part"].sort(), [...home.matchAll(/data-tab-box="(\w+)"/gu)].map(([, id]) => id).sort());
});

test("a dropped block stands left, middle or right, and higher or lower where its space is taller than it", () => {
  const rows = [{ row: 0, left: 0, right: 900, top: 0, bottom: 300, pad: 0, cols: [{ left: 0, right: 600, blocks: [{ id: "name", top: 0, bottom: 300 }] }, { left: 600, right: 900, blocks: [{ id: "quote", top: 200, bottom: 300 }] }] }];
  const at = (x, y, id, place = null, more = {}) => { const spot = edit.spotAt({ x, y }, rows, id, place, { bare: true, height: 100, ...more }); return spot && plain({ align: spot.align, stand: spot.stand }); };
  assert.deepEqual(at(880, 10, "quote"), { align: "right", stand: "top" });
  assert.deepEqual(at(750, 150, "quote"), { align: "center", stand: "middle" });
  assert.deepEqual(at(610, 290, "quote"), { align: "left", stand: "bottom" });
  assert.equal(at(750, 900, "quote"), null);                                              // far from its row: nothing
  assert.deepEqual(at(300, 10, "quote", { to: { row: 0, col: 0, before: "name" }, line: { top: 0 } }), { align: "center" });
  assert.deepEqual(at(750, 10, "quote", null, { stands: false }), { align: "center" });     // on a phone the columns are as tall as what is in them
  assert.deepEqual(at(750, 10, "quote", null, { bare: false }), { stand: "top" });
  assert.deepEqual(at(850, 310, "quote", { to: { between: [0, -1] }, line: { left: 0, top: 308, width: 900 } }), { align: "right" });
});

test("the mouse takes a block along by its words too, until they are being written in", () => {
  const code = read("public/profile-edit.js");
  assert.match(code, /const field = event\.target\.closest\("\.pp-write"\);/u);
  assert.match(code, /if \(!field && event\.target\.closest\(FIELDS\)\)/u);
});
