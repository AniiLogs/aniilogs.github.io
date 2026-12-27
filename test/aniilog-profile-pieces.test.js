// The Aniilog's Profile panel writes each text as a piece of its own: the translator matches whole pieces, so a nature
// glued to its percentage, or a line glued to its quote marks, stayed English in every language.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const app = read("explorer/app.js");

function functionSource(name) {
  const start = app.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} is in app.js`);
  return app.slice(start, app.indexOf("\n}\n", start) + 3);
}

const fragment = () => ({ nodes: [], append(...pieces) { this.nodes.push(...pieces); } });
const context = { document: { createDocumentFragment: fragment } };
vm.runInNewContext(`${functionSource("afpQuoted")}\n${functionSource("afpPieces")}\nthis.quoted = afpQuoted; this.pieces = afpPieces;`, context);

test("quotes, natures and cries are separate pieces", () => {
  assert.deepEqual(Array.from(context.quoted("A line.").nodes), ["“", "A line.", "”"]);
  assert.deepEqual(Array.from(context.pieces([["One", " 50%"], ["Two", " 30%"]]).nodes), ["One", " 50%", " · ", "Two", " 30%"]);
  const profile = functionSource("afpProfile");
  assert.match(profile, /afpPieces\(profile\.natures\.map/u);
  assert.match(profile, /afpPieces\(cries\.map/u);
  assert.doesNotMatch(app, /`“\$\{/u);
});

test("the skill numbers' labels have texts of their own, not rows with fixed numbers", () => {
  for (const language of readdirSync(new URL("../public/i18n/", import.meta.url))) {
    const texts = JSON.parse(read(`i18n/${language}/explorer.json`));
    for (const id of ["ep", "cd", "profile", "happy"]) assert.ok(texts[`explorer.${id}`], `${language}: ${id}`);
    assert.ok(!Object.values(texts).some((text) => /<b>\d+<\/b><small>/u.test(text)), language);
  }
});

test("the server hands out the list of the films' bounds, and the page does without it", async () => {
  const server = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  const from = server.indexOf("const PUBLIC_RELEASE_DATA");
  assert.ok(server.slice(from, server.indexOf("]);", from)).includes('"aniimo_art.json"'));
  const parts = read("explorer/aniilog-parts.js");
  const start = parts.indexOf("  let boundsLoading = null;");
  const code = parts.slice(start, parts.indexOf("\n  }\n", start) + 5);
  const load = async (fetch) => {
    const place = { fetch, api: { contentUrl: (path) => path } };
    vm.runInNewContext(`${code}\nthis.bounds = filmBounds;`, place);
    return JSON.stringify(await place.bounds());
  };
  const forms = { 1: { size: 600, box: [1, 2, 3, 4], seconds: 2.5 } };
  assert.equal(await load(async (path) => { assert.equal(path, "./data/aniimo_art.json"); return { ok: true, json: async () => ({ forms }) }; }), JSON.stringify(forms));
  assert.equal(await load(async () => ({ ok: false })), "{}");
  assert.equal(await load(async () => { throw new Error("offline"); }), "{}");
});

test("a form without a cut-out picture shows its portrait, and without that nothing broken", () => {
  const parts = read("explorer/aniilog-parts.js");
  const start = parts.indexOf("  function artImage(");
  const code = parts.slice(start, parts.indexOf("\n  }\n", start) + 5);
  class Image {
    constructor() { this.classes = new Set(); this.failed = []; this.classList = { add: (name) => this.classes.add(name) }; }
    addEventListener(type, run) { if (type === "error") this.failed.push(run); }
    fail() { const run = this.failed; this.failed = []; run.forEach((one) => one()); }
  }
  const place = { Image, api: { contentUrl: (path) => path }, art: (id, size) => `${size}/${id}` };
  vm.runInNewContext(`${code}\nthis.make = artImage;`, place);
  const image = place.make("1", "portrait.webp");
  assert.equal(image.src, "large/1");
  image.fail();
  assert.deepEqual([image.src, image.classes.has("is-portrait"), image.classes.has("is-missing")], ["portrait.webp", true, false]);
  image.fail();
  assert.ok(image.classes.has("is-missing"));
  assert.equal(place.make("2", "own.webp", { plain: true }).src, "own.webp");   // an unreleased form asks for no cut-out
});

test("a stat's icon is the game's own, by the stat's id", () => {
  const parts = read("explorer/aniilog-parts.js");
  assert.match(parts, /assets\/game-icons\/stat-\$\{id\}\.png/u);
  const ids = Array.from(app.slice(app.indexOf("function aniilogGameStats")).matchAll(/id: "([a-z-]+)"/gu), ([, id]) => id);
  for (const id of ["hp", "attack", "defense", "regen", "magic-defense", "break"]) assert.ok(ids.includes(id) || app.includes(`id: "${id}"`), id);
});
