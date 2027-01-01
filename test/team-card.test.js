import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

// The team card: its themes (card-themes.js) have to be readable whatever colours they start from, and the picture stays on the device.
const read = (name) => readFile(new URL(`../public/${name}`, import.meta.url), "utf8");
const context = vm.createContext({ window: {} });
vm.runInContext(await read("explorer/card-themes.js"), context);
const Themes = context.window.AniilogsCardThemes;
const parts = await read("explorer/aniilog-parts.js");
const COLORS = [...parts.slice(parts.indexOf("const ICONS"), parts.indexOf("const SAME")).matchAll(/"(#[0-9a-f]{6})"/gu)].map((match) => match[1]);
const shell = await read("theme-shell.js");
const PRESETS = [...shell.slice(shell.indexOf("const PRESETS"), shell.indexOf("const COLOR_KEYS")).matchAll(/colors: Object\.freeze\(\{([\s\S]*?)\}\)/gu)]
  .map(([, lines]) => Object.fromEntries([...lines.matchAll(/(\w+): "(#[0-9a-f]{6})"/gu)].map(([, key, value]) => [key, value])));

// every text colour on every ground it can stand on
function check(t, name) {
  for (const key of ["text", "soft", "accent", "plus"]) for (const ground of t.grounds) assert.ok(Themes.contrast(t[key], ground) >= 4.5, `${name}: ${key} ${t[key]} on ${ground}`);
  for (const key of ["onSurface", "softSurface"]) assert.ok(Themes.contrast(t[key], t.surface) >= 4.5, `${name}: ${key} ${t[key]} on ${t.surface}`);
  for (const color of ["ground", "ground2", "deep", "disc", "surface", "groove", "base", "add", "room", "more"]) assert.match(t[color], /^#[0-9a-f]{6}$/u, `${name}: ${color}`);
}

test("every theme is readable for every two elements, and with an Aniimo's own colours", () => {
  assert.ok(COLORS.length >= 9);
  for (const look of Themes.LOOKS) {
    for (const one of COLORS) {
      for (const two of COLORS) {
        check(Themes.tokens(look.of({ elements: [{ color: one }, { color: two }] })), `${look.id} ${one} ${two}`);
        if (look.id === "own") for (const light of [0.3, 0.8]) check(Themes.tokens(look.of({ elements: [], colours: { one, two, light } })), `own ${one} ${two} ${light}`);
      }
    }
    check(Themes.tokens(look.of({ elements: [] })), `${look.id} without an element`);
  }
});

test("every theme of the site, and one a player made badly", () => {
  assert.equal(PRESETS.length, 4);
  const bad = { background: "#808080", backgroundAlt: "#7a8a7a", surface: "#888888", text: "#858585", muted: "#808890", primary: "#7f8f80" };
  [...PRESETS, bad].forEach((colors, index) => check(Themes.tokens(Themes.siteLook("x", colors).of()), `site ${index}`));
});

test("the picture is made on the device: pictures are read, nothing is sent", async () => {
  const draw = await read("explorer/card-draw.js");
  assert.match(draw, /fetch\(url, \{ mode: "cors" \}\)/u);
  assert.equal([...draw.matchAll(/fetch\(/gu)].length, 1);
  assert.doesNotMatch(`${draw}${await read("explorer/team-card.js")}`, /method:|XMLHttpRequest|sendBeacon|apiUrl/u);
  const noColor = draw.split("\n").filter((line) => /#[0-9a-f]{6}/iu.test(line));
  assert.ok(noColor.length < 16, "the drawing takes its colours from the theme; only the game's own signs have fixed ones");
});
