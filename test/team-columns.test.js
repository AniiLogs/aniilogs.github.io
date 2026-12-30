import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

// The Team Builder as columns (public/explorer/team-columns.js and the files beside it): its rules and its texts.
const folder = new URL("../public/explorer/", import.meta.url);
const FILES = ["team-columns", "team-picker", "team-kit", "team-teams", "team-tabs", "team-phone", "team-talents"];
const read = (name) => readFile(new URL(name, folder), "utf8");
const code = Object.fromEntries(await Promise.all(FILES.map(async (name) => [name, await read(`${name}.js`)])));
const page = await read("index.html");

test("the page loads the parts in the order they need each other", () => {
  const order = ["html", "dom-morph", "team-scale", ...FILES, "build-card", "team-builder"].map((name) => page.indexOf(`src="./${name}.js?v=`));
  assert.equal(order.every((at) => at > 0), true);
  assert.deepEqual(order, [...order].sort((left, right) => left - right));
});

test("values never become markup, and nothing is fetched or run from a text", () => {
  for (const [name, text] of Object.entries(code)) {
    for (const word of ["innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "createContextualFragment", "DOMParser", "eval(", "new Function", "XMLHttpRequest", "fetch(", "cookie"]) {
      assert.equal(text.includes(word), false, `${name}.js: ${word}`);
    }
    assert.doesNotMatch(text, /<[a-z][^>]*\son[a-z]+=/u, `${name}.js: an event in an attribute`);
  }
});

test("the parts load before the page's code and only ask for it when something is drawn", () => {
  for (const [name, text] of Object.entries(code)) {
    assert.doesNotMatch(text, /^ {2}(?:const|let) [^=\n]+ = (?:window\.AniilogsTeamParts|window\.AniilogsParts|T\(\)|Site\(\))/mu, name);
  }
});

test("the styles stay with the page: every rule is about .tc or the page's own switch", async () => {
  const names = (await readdir(folder)).filter((name) => /^team-(?:columns|picker|kit|teams|tabs|phone|talents)\.css$/u.test(name));
  assert.ok(names.length);
  for (const name of names) {
    const css = (await read(name)).replace(/\/\*[\s\S]*?\*\//gu, "");
    assert.doesNotMatch(css, /var\(--(?:accent-2|gold)\b/u, `${name}: those two are pink in some themes`);
    for (const [, selector] of css.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/gu)) {
      const plain = selector.trim();
      if (/^(?:from|to|\d+%)/u.test(plain)) continue;
      assert.match(plain, /\.tc\b|\.tc[a-z]?-|\.is-(?:phone|table|columns|low|held|fixed)|\.aa-|team-columns-open/u, `${name}: ${plain}`);
    }
  }
});

// Every text of ours is written beside its id, so that the page is readable and English needs no catalogue.
const catalogues = Object.assign({}, ...await Promise.all(["common", "api", "explorer", "team", "lumin", "guides", "runs", "columns"]
  .map(async (area) => JSON.parse(await readFile(new URL(`../public/i18n/en/${area}.json`, import.meta.url), "utf8")))));

test("the English beside an id is the English of the catalogue, and none is left over", () => {
  const used = new Set();
  for (const [name, text] of Object.entries(code)) {
    const calls = [...text.matchAll(/\btx\(\s*"([^"]+)"\s*,\s*("(?:[^"\\]|\\.)*")/gu)];
    assert.equal(calls.length, [...text.matchAll(/(?<!function )\btx\(/gu)].length, `${name}.js: a tx( without a plain id and text`);
    for (const [, id, english] of calls) {
      assert.equal(catalogues[id], JSON.parse(english), `${name}.js: ${id}`);
      used.add(id);
    }
  }
  assert.deepEqual(Object.keys(catalogues).filter((id) => id.startsWith("columns.") && !used.has(id)), []);
});

test("two skill places: what is put at one, and what happens to the other", () => {
  const body = code["team-columns"].match(/ {2}function placeSkill\([\s\S]+?\n {2}\}\n/u)[0];
  const placeSkill = new Function(`${body}; return placeSkill;`)();
  const A = "1", B = "2", D = "4", CORE = "9";
  const check = (member, place, id, core, shown, saved, corePlace) => {
    const next = placeSkill(member, place, id, core);
    assert.deepEqual([0, 1].map((index) => (core && next.corePlace === index ? core : next.activeSkills[index])), shown);
    assert.deepEqual(next.activeSkills, saved, "both picks stay for views without places");
    assert.equal(next.corePlace, corePlace);
  };
  const equipped = { activeSkills: [A, B], corePlace: 1 };
  check(equipped, 0, B, CORE, [B, CORE], [B, A], 1);
  check(equipped, 0, CORE, CORE, [CORE, A], [B, A], 0);
  check(equipped, 1, A, CORE, [CORE, A], [B, A], 0);
  check(equipped, 1, D, CORE, [A, D], [A, D], -1);
  check({ activeSkills: [A, B], corePlace: -1 }, 1, CORE, CORE, [A, CORE], [A, B], 1);
  check({ activeSkills: [A, B], corePlace: -1 }, 0, B, CORE, [B, A], [B, A], -1);
  check({ activeSkills: ["", ""], corePlace: 1 }, 0, A, CORE, [A, CORE], [A, ""], 1);
  check({ activeSkills: [A, B], corePlace: 0 }, 1, "", CORE, [CORE, ""], [A, ""], 0);
  check({ activeSkills: [A, B] }, 0, B, "", [B, A], [B, A], undefined);
});
