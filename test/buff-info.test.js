import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { INTERLINK_BUFF_NAMES } from "../src/interlink-buff-text.js";
import { INTERLINK_WEEK_BUFFS } from "../src/interlink-week-buffs.js";

const read = (path) => readFileSync(resolve(import.meta.dirname, "..", path), "utf8").replaceAll("\r\n", "\n");
const script = read("public/buff-info.js");

test("buff icons and pop-ups: both pages with the run viewer load buff-info before the viewer and the page's script", () => {
  for (const [page, own] of [["public/index.html", "/app.js"], ["public/leaderboard/index.html", "/leaderboard/leaderboard.js"]]) {
    const html = read(page);
    const at = html.indexOf('<script src="/buff-info.js?v=');
    assert.ok(at > 0 && at < html.indexOf('<script src="/proof-viewer.js') && at < html.indexOf(`<script src="${own}`), page);
    assert.match(html, /<link rel="stylesheet" href="\/buff-info\.css\?v=/u, page);
  }
});

test("buff icons: every Interlink buff the site names has the game's icon, from the content store, never this repository", () => {
  const names = new Set(Object.values(INTERLINK_BUFF_NAMES));
  for (const week of Object.values(INTERLINK_WEEK_BUFFS)) {
    for (const boss of week) for (const buff of Object.values(boss)) if (buff?.name) names.add(buff.name);
  }
  for (const name of names) assert.ok(script.includes(`${JSON.stringify(name)}: ["ui_`), name);
  assert.match(script, /contentUrl\(`assets\/ui\/bossrush\/\$\{found\[0\]\}\.webp`\)/u);
});

test("buff pop-ups: text only, open on hover, focus and a tap (a phone has no hover), never as HTML", () => {
  assert.doesNotMatch(script, /innerHTML/u);
  assert.match(script, /document\.addEventListener\("pointerover"/u);
  assert.match(script, /event\.pointerType === "touch"/u);
  assert.match(script, /document\.addEventListener\("click", \(event\) => \{/u);
  assert.match(script, /document\.addEventListener\("focusin"/u);
  // inside the run viewer the pop-up goes in the open dialog (a box on the page would sit under the modal)
  assert.match(script, /node\.closest\("dialog\[open\]"\) \|\| document\.body/u);
});

test("the run viewer keeps one size on every tab", () => {
  const css = read("public/proof-viewer.css");
  assert.match(css, /\.lb-proof-dialog \{ width: min\(1280px, 96vw\); max-width: none; height: min\(960px, 92vh\); height: min\(960px, 92dvh\);/u);
  assert.match(css, /\.lb-proof-dialog > \.lb-proof-body \{[^}]*flex: 1 1 0;[^}]*overflow: auto;/u);
  // the Comments tab no longer narrows the window
  assert.doesNotMatch(read("public/comments.css"), /\.lb-proof-dialog\.is-comments \{[^}]*width/u);
});
