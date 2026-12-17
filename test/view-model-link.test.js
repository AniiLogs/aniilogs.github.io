import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFile(new URL(`../public/explorer/${path}`, import.meta.url), "utf8");
const context = { window: {}, URL, URLSearchParams };
vm.runInNewContext(await read("view-model-link.js"), context);
const L = context.window.AniilogsViewModelLink;
const plain = (value) => JSON.parse(JSON.stringify(value));
const ORIGIN = "https://aniilogs.app";

test("a plain Aniimo address asks nothing of View Model", () => {
  assert.deepEqual(plain(L.parse("?aniimo=1064400")), { open: false, look: "", gender: "", motion: "" });
  assert.deepEqual(plain(L.parse("")), { open: false, look: "", gender: "", motion: "" });
});

test("model=1 and the viewer's settings are read from separate parameters", () => {
  assert.deepEqual(
    plain(L.parse("?aniimo=1064400&model=1&look=style-03&gender=female&motion=Skill_01")),
    { open: true, look: "style-03", gender: "female", motion: "Skill_01" },
  );
  assert.deepEqual(plain(L.parse(new URLSearchParams("aniimo=1064400&model=1"))), { open: true, look: "", gender: "", motion: "" });
  assert.equal(L.parse("?model=true").open, false);
});

test("values of the wrong shape and unknown parameters are dropped", () => {
  const request = plain(L.parse("?aniimo=1064400&model=1&look=../x&gender=<b>&motion=a%20b&camera=1,2,3"));
  assert.deepEqual(request, { open: true, look: "", gender: "", motion: "" });
  assert.equal(L.parse(`?model=1&motion=${"a".repeat(65)}`).motion, "");
});

test("outfit looks split into their slots; other looks are not outfits", () => {
  assert.deepEqual(plain(L.outfit("o3-1-2-4-f")), { colour: 3, wings: 1, headwear: 2, body: 4, sparkling: true });
  assert.deepEqual(plain(L.outfit("o3-1-2-4")), { colour: 3, wings: 1, headwear: 2, body: 4, sparkling: false });
  assert.equal(L.outfit("style-03"), null);
  assert.equal(L.outfit("o3-1-2"), null);
  assert.ok(L.isUmbral("common-umbral") && L.isUmbral("style-02-umbral"));
  assert.ok(!L.isUmbral("style-02") && !L.isUmbral(""));
});

test("the copied link is the Aniimo's page with model=1 and what's known, & between parameters", () => {
  assert.equal(
    L.build(ORIGIN, "1064400", { look: "style-03", gender: "female", motion: "Skill_01" }),
    "https://aniilogs.app/explorer/?aniimo=1064400&model=1&look=style-03&gender=female&motion=Skill_01",
  );
  assert.equal(L.build(ORIGIN, 1064400, { look: "common", gender: "", motion: "" }), "https://aniilogs.app/explorer/?aniimo=1064400&model=1&look=common");
  assert.equal(L.build("http://localhost:8787", "1064400"), "http://localhost:8787/explorer/?aniimo=1064400&model=1");
  assert.equal(L.build(ORIGIN, "Emberpup"), "");
  assert.equal(L.build(ORIGIN, "1064400", { look: "x/y", motion: "a b" }), "https://aniilogs.app/explorer/?aniimo=1064400&model=1");
});

test("a built link reads back as the same settings", () => {
  const settings = { look: "o3-1-2-4-f", gender: "male", motion: "Idle_02" };
  const link = new URL(L.build(ORIGIN, "1012300", settings));
  assert.equal(link.searchParams.get("aniimo"), "1012300");
  assert.deepEqual(plain(L.parse(link.search)), { open: true, ...settings });
});

test("the address follows View Model: open writes its settings, closed drops them and keeps the rest", () => {
  const url = new URL("https://aniilogs.app/explorer/?aniimo=1064400&rarity=sparkling-01&embed=app");
  L.apply(url, { open: true, look: "style-01", gender: "female", motion: "" });
  assert.equal(url.search, "?aniimo=1064400&rarity=sparkling-01&embed=app&model=1&look=style-01&gender=female");
  L.apply(url, { open: true, look: "style-02", gender: "", motion: "Skill_01" });
  assert.equal(url.search, "?aniimo=1064400&rarity=sparkling-01&embed=app&model=1&look=style-02&motion=Skill_01");
  L.apply(url, { open: false });
  assert.equal(url.search, "?aniimo=1064400&rarity=sparkling-01&embed=app");
});

test("closing keeps a gender the address had for the artwork (no model=1), drops the model's", () => {
  const artwork = L.apply(new URL("https://aniilogs.app/explorer/?aniimo=1064400&gender=female"), { open: false });
  assert.equal(artwork.search, "?aniimo=1064400&gender=female");
  const model = L.apply(new URL("https://aniilogs.app/explorer/?aniimo=1064400&model=1&gender=female"), { open: false });
  assert.equal(model.search, "?aniimo=1064400");
});

test("the explorer loads the link helper before app.js and wires it in", async () => {
  const page = await read("index.html");
  const helper = page.indexOf('src="./view-model-link.js?v=');
  assert.ok(helper > 0 && helper < page.indexOf('src="./app.js?v='));
  const app = await read("app.js");
  assert.match(app, /VIEW_MODEL_LINK\.parse\(INITIAL_URL_PARAMS\)/u);
  assert.match(app, /aniilogModelMode: Boolean\(REQUESTED_VIEW_MODEL\?\.open\)/u);
  assert.match(app, /function syncViewModelAddress\(\)/u);
  assert.match(app, /catalog-model-copy-link-button/u);
  // The viewer still gets only what it already understood: choice=<form>:<look>, embed=1, and control messages.
  assert.doesNotMatch(app, /searchParams\.set\("(?:camera|zoom|look|motion|gender)"/u);
});
