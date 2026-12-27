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

test("a stat's icon is the game's own, by the stat's id", () => {
  const parts = read("explorer/aniilog-parts.js");
  assert.match(parts, /assets\/game-icons\/stat-\$\{id\}\.png/u);
  const ids = Array.from(app.slice(app.indexOf("function aniilogGameStats")).matchAll(/id: "([a-z-]+)"/gu), ([, id]) => id);
  for (const id of ["hp", "attack", "defense", "regen", "magic-defense", "break"]) assert.ok(ids.includes(id) || app.includes(`id: "${id}"`), id);
});
