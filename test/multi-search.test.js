import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { SEARCH_PARTS_MAX, searchParts } from "../src/multi-search.js";

const read = async (path) => (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replaceAll("\r\n", "\n");
const explorer = await read("public/explorer/checklist.js") + await read("public/explorer/app.js");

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

test("a name is found as people type it: straight or curly apostrophe, without the marks inside Thai names, with an ordinary space", async () => {
  const { parts, any, plain } = await browser();
  assert.equal(plain("Vanguard’s\u00a0Whistle"), "Vanguard's Whistle");
  assert.equal(plain("เขา\u200bยักษ์"), "เขายักษ์");
  assert.equal(plain(null), "");
  // "water" and "cave" as a keyboard types them and as the game has them
  for (const [typed, game] of [["น้\u0e33", "น\u0e4d้\u0e32"], ["ถ้\u0e33หมี", "ถ\u0e4d้\u0e32\u200bหมี"], ["จ\u0e33", "จ\u0e4d\u0e32"]]) {
    assert.equal(plain(typed), plain(game));
    assert.equal(plain(typed.normalize("NFKC")), plain(game));
    // half typed, sign by sign, it is found all the same
    for (let end = 1; end <= typed.length; end += 1) assert.ok(plain(game).startsWith(plain(typed.slice(0, end))), typed.slice(0, end));
  }
  assert.equal(plain("độc がく 3"), "độc がく 3");          // nothing else changes
  const names = ["Vanguard’s Whistle", "Ocean's Call", "เขา\u200bยักษ์", "Pierre\u00a0Tonnerre"];
  // the map's and the checklist's search
  const map = { AniilogsSearch: { parts, any, plain }, window: { AniipediaI18n: { searchAlias: (value) => value } } };
  vm.runInNewContext(["normalizedSearch", "searchHits", "searchText"].map(functionOf).join("\n"), map);
  const onMap = (typed) => names.map((name, index) => (map.searchHits(map.searchText([name]), map.normalizedSearch(typed)) ? index : "")).join("");
  // the lists' search (Item Log, AniiLogs)
  const list = { AniilogsSearch: { parts, plain }, allCatalogEntriesForView: () => names, catalogEntrySearchText: (name) => map.searchText([name]) };
  vm.runInNewContext(["catalogSearchTest", "withoutAccents"].map(functionOf).join("\n"), list);
  const inList = (typed) => { const hit = list.catalogSearchTest("itemlog", typed); return names.map((name, index) => (hit(name) ? index : "")).join(""); };
  for (const [typed, expected] of [["vanguard's whistle", "0"], ["Vanguard’s", "0"], ["ocean's", "1"], ["ocean’s call", "1"], ["เขายักษ์", "2"], ["เขา\u200bยักษ์", "2"], ["pierre tonnerre", "3"],
    ["ocean's; เขายักษ์", "12"], ["ocean call's", ""]]) {
    assert.equal(onMap(typed), expected, `map: ${typed}`);
    if (typed !== "ocean call's") assert.equal(inList(typed), expected, `list: ${typed}`);
  }
});

test("a picker marks the Thai name it found, however its vowel is spelled", async () => {
  const picker = await read("public/explorer/aniimo-picker.js");
  const source = [picker.match(/^  const fold = .*$/mu)[0], picker.match(/^  function highlighted\([^]*?^  \}/mu)[0]].join("\n");
  const context = { window: { AniilogsSearch: await browser() }, document: { createTextNode: (text) => text, createElement: () => ({}) } };
  vm.runInNewContext(source + "\nthis.show = (text, typed) => highlighted(text, [fold(typed)]).map((node) => (typeof node === \"string\" ? node : \"[\" + node.textContent + \"]\")).join(\"\");", context);
  const keyboard = "น\u0e49\u0e33", game = "น\u0e4d\u0e49\u0e32";
  for (const name of [keyboard, game]) for (const typed of [keyboard, game]) assert.equal(context.show("a " + name + " b", typed), "a [" + name + "] b");
  assert.equal(context.show("Dragon’s Élite", "elite"), "Dragon’s [Élite]");
  assert.equal(context.show("", "a"), "");
});

test("the AniiLogs list what matches any search, once each; one search works as it always did", async () => {
  const { parts, plain } = await browser();
  const entry = (name, element, text) => ({ name, elements: [{ name: element }], text });
  const entries = [entry("A", "Wind", "a wind breeze"), entry("B", "Fire", "b fire, strong against wind"), entry("C", "Ice", "c ice breeze cold"), entry("D", "Ice", "d ice")];
  const context = {
    AniilogsSearch: { parts, plain }, allCatalogEntriesForView: () => entries,
    catalogElementMeta: (element) => ({ slug: element.name.toLowerCase() }), catalogEntrySearchText: (one) => one.text,
    aniilogElementSearch: (query) => (["wind", "fire", "ice"].includes(query) ? query : ""),
  };
  vm.runInNewContext(["catalogSearchTest", "aniilogSearchWord", "withoutAccents", "aniilogLevelSearch"].map(functionOf).join("\n"), context);
  const find = (text) => entries.filter(context.catalogSearchTest("aniilog", text)).map((one) => one.name).join("");
  assert.equal(find(""), "ABCD");
  assert.equal(find("wind"), "A");                     // an element's name alone: that element, not texts naming it
  assert.equal(find("Wind; FIRE"), "AB");
  assert.equal(find("wind;"), "A");
  assert.equal(find("ice cold"), "C");                 // every word of one search
  assert.equal(find("ice cold; breeze; wind"), "AC");
  assert.equal(find("nothing; here"), "");
  assert.equal(find(";"), "ABCD");
});

test("a name is found without its accents, and with them", () => {
  const entry = (name, text, element) => ({ name, text, elements: [{ name: element }] });
  const entries = [entry("A", "ignítis über straße", "Água"), entry("B", "độc mạnh", "Độc"), entry("C", "がく", "が"), entry("D", "かく 해", "か")];
  const context = {
    AniilogsSearch: { parts: (text) => text.split(";").map((part) => part.trim()).filter(Boolean), plain: String }, state: { aniilogData: { entries } },
    catalogElementMeta: (element) => ({ slug: element.name }), catalogEntrySearchText: (one) => one.text, allCatalogEntriesForView: () => entries,
    aniilogSearchNames: (element) => [context.aniilogSearchWord(element.name)], aniilogLevelSearch: () => null,
  };
  vm.runInNewContext(["catalogSearchTest", "aniilogSearchWord", "withoutAccents", "aniilogElementSearch"].map(functionOf).join("\n"), context);
  const find = (text) => entries.filter(context.catalogSearchTest("aniilog", text)).map((one) => one.name).join("");
  for (const word of ["agua", "Água", "AGUA", "ignitis", "Ignítis", "uber", "strasse", "straße"]) assert.equal(find(word), "A", word);
  for (const word of ["doc", "Độc", "manh"]) assert.equal(find(word), "B", word);
  assert.equal(find("がく"), "C");   // another letter, not an accent
  assert.equal(find("かく"), "D");
  assert.equal(find("해"), "D");
});

test("a word that is a name only without its accents finds that name and the texts with the word", () => {
  const entry = (id, element, level, text) => ({ id, text, elements: [{ name: element, level }], homeland: [] });
  const entries = [
    entry("A", "Hỏa", 3, "đuốc"), entry("B", "Hỏa", 1, "lửa"), entry("C", "Cỏ", 3, "bão hoa cấp 3"), entry("D", "Phong", 2, "gió"), entry("E", "Cỏ", 1, "căn phòng"),
    entry("F", "Ám", 1, "đêm"), entry("G", "Cỏ", 1, "âm nhạc"), entry("H", "Glace", 1, "neige"), entry("I", "Cỏ", 1, "sol glacé"), entry("J", "Água", 3, "onda"), entry("K", "Cỏ", 1, "bebe agua"), entry("L", "Cỏ", 1, "văn hóa électrique"),
  ];
  const context = {
    AniilogsSearch: { parts: (text) => text.split(";").map((part) => part.trim()).filter(Boolean), plain: String }, state: { aniilogData: { entries } },
    catalogElementMeta: (element) => ({ slug: element.name }), catalogEntrySearchText: (one) => one.text, allCatalogEntriesForView: () => entries,
    aniilogSearchNames: (one) => [context.aniilogSearchWord(one.name)],
  };
  vm.runInNewContext(["catalogSearchTest", "aniilogSearchWord", "withoutAccents", "aniilogElementSearch", "aniilogLevelSearch"].map(functionOf).join("\n"), context);
  const find = (text) => entries.filter(context.catalogSearchTest("aniilog", text)).map(({ id }) => id).join("");
  for (const [typed, expected] of [
    ["hỏa", "AB"], ["Hỏa".normalize("NFD"), "AB"], ["hoa", "ABC"], ["hỏa 3", "A"], ["hoa 3", "AC"], ["hoa3", "A"],
    ["phong", "D"], ["phóng", "D"], ["phòng", "DE"], ["bão hoa", "C"], ["bao hoa", "C"], ["văn hoa", "L"], ["electrique", "L"], ["électrique", "L"], ["ám", "F"], ["âm", "FG"],
    ["glace", "H"], ["glacé", "HI"], ["água", "J"], ["agua", "JK"], ["agua 3", "J"],
    ["hoa; âm", "ABCFG"], ["hỏa; glacé", "ABHI"], ["hoa 3; água", "ACJ"],
  ]) assert.equal(find(typed), expected, typed);
});

test("an element's name alone, as the game or the site writes it, is that element's search", async () => {
  const meta = explorer.match(/^const CATALOG_ELEMENT_META = [^]*?^\}\);/mu)[0];
  // the game's names for its nine elements, with what the site shows for each
  const labels = { Fire: "Fire", Grass: "Grass", Water: "Water", Rock: "Earth", Electric: "Lightning", Ice: "Ice", Wind: "Wind", Dark: "Dark", Holy: "Light" };
  const context = { AniilogsSearch: await browser(), window: {}, state: { aniilogData: { element_labels: labels, entries: [] } } };
  const functions = ["catalogElementMeta", "catalogElementLabel", "aniilogSearchNames", "aniilogNameByTextId", "aniilogSearchWord", "withoutAccents", "aniilogElementSearch"].map(functionOf).join("\n");
  vm.runInNewContext(`${meta}\n${functions}\nthis.known = Object.entries(CATALOG_ELEMENT_META);`, context);
  // and every other name in the site's own table
  const names = [...Object.keys(labels).map((name) => [name, name.toLowerCase()]), ...[...context.known].map(([name, { slug }]) => [name, slug])];
  context.state.aniilogData.entries = names.map(([name]) => ({ elements: [{ name }] }));
  for (const [name, slug] of names) assert.equal(context.aniilogElementSearch(name.toLowerCase()), slug, name);
  for (const [name, label] of Object.entries(labels)) assert.equal(context.aniilogElementSearch(label.toLowerCase()), name.toLowerCase(), label);
  assert.equal(context.aniilogElementSearch("gras"), "");
  // Thai "water": one sign on a keyboard, two in the game
  context.state.aniilogData.entries = [{ elements: [{ name: "น\u0e4d้\u0e32" }] }];
  context.catalogElementMeta = () => ({ slug: "water" });
  assert.equal(context.aniilogElementSearch("น้\u0e33"), "water");
});

test("a name with a level finds that level of an element or a Homeland ability", async () => {
  const meta = explorer.match(/^const CATALOG_ELEMENT_META = [^]*?^\}\);/mu)[0];
  const entries = [
    { id: "A", elements: [{ name: "Rock", level: 3 }], homeland: [{ name: "Hauling", level: 4 }] },
    { id: "B", elements: [{ name: "Rock", level: 1 }], homeland: [{ name: "Hauling", level: 3 }] },
  ];
  const context = { AniilogsSearch: await browser(), window: {}, state: { aniilogData: { element_labels: { Rock: "Earth" }, entries } } };
  vm.runInNewContext(`${meta}\n${["catalogElementMeta", "catalogElementLabel", "aniilogSearchNames", "aniilogNameByTextId", "aniilogSearchWord", "withoutAccents", "aniilogElementSearch", "aniilogLevelSearch"].map(functionOf).join("\n")}`, context);
  const find = (query) => { const test = context.aniilogLevelSearch(query); return test && entries.filter(test).map(({ id }) => id).join(""); };
  assert.equal(find("hauling 4"), "A");
  assert.equal(find("hauling 3"), "B");
  assert.equal(find("earth 3"), "A");
  assert.equal(find("earth 2"), "");
  assert.equal(find("form 2"), null);                  // neither: the words are looked for as they are
  assert.equal(find("hauling"), null);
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
  assert.match(explorer, /AniilogsSearch\.parts\(AniilogsSearch\.plain\(words\)\.toLowerCase\(\)\)/u);
  assert.match(explorer, /AniilogsSearch\.parts\(state\.developerAccountSearch/u);
  for (const file of ["public/profile.js", "public/profile-page.js", "public/explorer/aniimo-picker.js", "public/guides/skill-list.js"]) assert.match(await read(file), /window\.AniilogsSearch\.parts\(/u, file);
  // the Profile editor's "Find an Aniimo"
  assert.match(await read("public/profile-page.js"), /const foldName = \(text\) => window\.AniilogsSearch\.plain\(text\)/u);
  assert.match(await read("public/profile-page.js"), /window\.AniilogsSearch\.any\(asked, /u);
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

test("My runs: a boss's name in the page's language also searches its English name, the only one the server knows", async () => {
  const profile = await read("public/profile.js");
  const { parts } = await browser();
  const source = profile.match(/^function searchInEnglish\([^]*?^\}/mu)[0];
  const search = new Function("window", `${source}; return searchInEnglish;`)({ AniilogsSearch: { parts } });
  const german = { Jeburst: "Aquaflu", "Alpha Jeburst": "Alpha-Aquaflu", "Omega Jeburst": "Omega-Aquaflu", Rookey: "Kükli", "Alpha Rookey": "Alpha-Kükli" };
  const bosses = ["Alpha Luminelle + Omega Jeburst", "Alpha Jeburst", "Alpha Rookey"];
  const ask = (text) => search(text, bosses, (name) => german[name] || name);
  assert.equal(ask("aquaflu"), "aquaflu; jeburst");
  assert.equal(ask("Omega-Aquaflu"), "Omega-Aquaflu; omega jeburst");
  assert.equal(ask("Aquaflu Corwin; küK"), "Aquaflu Corwin; küK; jeburst corwin; rookey");
  // English names and teammates go as they were typed
  assert.equal(ask("Jeburst; Corwin"), "Jeburst; Corwin");
  assert.equal(ask("alpha rook"), "alpha rook");
  // what was typed always goes first, and never more than the server reads
  assert.equal(ask("a1; b2; c3; d4; e5; aquaflu"), "a1; b2; c3; d4; e5; aquaflu");
  assert.equal(parts(ask("aquaflu; b2; c3; d4; e5; f6; g7")).length, SEARCH_PARTS_MAX);
  assert.equal(SEARCH_PARTS_MAX, Number(source.match(/most = (\d+)/u)[1]));
});
