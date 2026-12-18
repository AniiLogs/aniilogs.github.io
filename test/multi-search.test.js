import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { SEARCH_PARTS_MAX, searchParts } from "../src/multi-search.js";

const read = async (path) => (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replaceAll("\r\n", "\n");
const explorer = await read("public/explorer/app.js");

// the browser's helper, with a document that keeps its listeners
async function browser() {
  const listeners = {};
  const window = {};
  vm.runInNewContext(await read("public/multi-search.js"), { window, document: { addEventListener: (type, run) => { listeners[type] = run; } }, WeakMap });
  return { ...window.AniilogsSearch, listeners };
}
// a top-level function of the explorer's script, as written
const functionOf = (name) => explorer.match(new RegExp(`^function ${name}\\([^]*?^\\}`, "mu"))[0];

test("\"wind; fire\" is two searches, in the browser and the API alike; empty parts don't count", async () => {
  const { parts, any } = await browser();
  for (const [typed, expected] of [["wind; fire", ["wind", "fire"]], ["wind;", ["wind"]], [" ;; wind ; ", ["wind"]], ["風；火", ["風", "火"]],
    ["star glide", ["star glide"]], ["  Wind ", ["Wind"]], [";", []], ["", []], [null, []], [undefined, []]]) {
    assert.deepEqual([...parts(typed)], expected, String(typed));
    assert.deepEqual(searchParts(typed), expected, String(typed));
  }
  assert.equal(searchParts("a;b;c;d;e;f;g;h").length, SEARCH_PARTS_MAX);
  assert.equal(any(["wind", "fire"], (part) => "fire dog".includes(part)), true);
  assert.equal(any(["wind", "fire"], (part) => "ice cat".includes(part)), false);
  assert.equal(any([], () => false), true);            // nothing typed: everything
});

test("the Aniilog lists what matches any search, once each; one search works as it always did", async () => {
  const { parts } = await browser();
  const entry = (name, element, text) => ({ name, elements: [{ name: element }], text });
  const entries = [entry("A", "Wind", "a wind breeze"), entry("B", "Fire", "b fire, strong against wind"), entry("C", "Ice", "c ice breeze cold"), entry("D", "Ice", "d ice")];
  let typed = "";
  const context = {
    AniilogsSearch: { parts }, catalogSearchForView: () => typed, allCatalogEntriesForView: () => entries,
    aniilogEntryMatchesArea: () => true, aniilogEntryMatchesFilters: () => true, sortAniilogEntries: (list) => list,
    catalogElementMeta: (element) => ({ slug: element.name.toLowerCase() }), catalogEntrySearchText: (one) => one.text,
    aniilogElementSearch: (query) => (["wind", "fire", "ice"].includes(query) ? query : ""),
  };
  vm.runInNewContext(functionOf("catalogEntriesForView"), context);
  const find = (text) => { typed = text; return context.catalogEntriesForView("aniilog").map((one) => one.name).join(""); };
  assert.equal(find(""), "ABCD");
  assert.equal(find("wind"), "A");                     // an element's name alone: that element, not texts naming it
  assert.equal(find("Wind; FIRE"), "AB");
  assert.equal(find("wind;"), "A");
  assert.equal(find("ice cold"), "C");                 // every word of one search
  assert.equal(find("ice cold; breeze; wind"), "AC");
  assert.equal(find("nothing; here"), "");
  assert.equal(find(";"), "ABCD");
});

test("every search box of the site splits what is typed", async () => {
  // the pages load the helper before the scripts that use it
  for (const [page, user] of [["index.html", "/app.js?v="], ["leaderboard/index.html", "/leaderboard/leaderboard.js?v="], ["guides/index.html", "/guides/skill-list.js?v="], ["explorer/index.html", "./app.js?v="]]) {
    const html = await read(`public/${page}`);
    const at = html.indexOf('src="/multi-search.js?v=');
    assert.ok(at > 0 && at < html.indexOf(`src="${user}`), page);
    const picker = html.indexOf("aniimo-picker.js?v=");
    assert.ok(picker < 0 || at < picker, page);
  }
  // no search matches the typed text in one piece
  assert.doesNotMatch(explorer, /includes\(state\.(?:search|checklistSearch)\)/u);
  assert.match(explorer, /AniilogsSearch\.parts\(catalogSearchForView\(view\)\.toLowerCase\(\)\)/u);
  assert.match(explorer, /AniilogsSearch\.parts\(state\.developerAccountSearch/u);
  for (const file of ["public/app.js", "public/explorer/aniimo-picker.js", "public/guides/skill-list.js"]) assert.match(await read(file), /window\.AniilogsSearch\.parts\(/u, file);
});

test("an empty search box says how while the cursor is in it, and gets its own placeholder back", async () => {
  const { listeners } = await browser();
  const box = { title: "", placeholder: "Aniimo, element", offsetWidth: 300, closest: () => box };
  listeners.focusin({ target: box });
  const { placeholder: hint, title } = box;
  listeners.focusin({ target: box });                  // a redraw focuses it again
  listeners.focusout({ target: box });
  assert.equal(box.placeholder, "Aniimo, element");
  const narrow = { title: "", placeholder: "%", offsetWidth: 60, closest: () => narrow };
  listeners.focusin({ target: narrow });
  assert.equal(narrow.placeholder, "%");
  // both texts are in the catalogue, so every language has them
  const texts = JSON.parse(await read("public/i18n/en/common.json"));
  assert.equal(texts["common.search_several_hint"], hint);
  assert.equal(texts["common.search_several_tip"], title);
});
