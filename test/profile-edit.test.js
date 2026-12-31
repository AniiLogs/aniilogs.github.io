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
  const firstWords = vm.runInNewContext(`(${code.slice(code.indexOf("function firstWords"), code.indexOf("function panelField"))})`);
  assert.equal(firstWords("  Looking for\n a fourth "), "Looking for a fourth");
  assert.equal([...firstWords("一".repeat(60))].length, 25);
  assert.equal(firstWords(""), "");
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
