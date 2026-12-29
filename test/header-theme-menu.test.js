import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { UPDATE_PAGES } from "./update-page-list.js";

// The Theme picker moved out of the header bar (it crowded the bar on phones) into the header's menus.
const read = async (path) => (await readFile(new URL(`../public/${path}`, import.meta.url), "utf8")).replaceAll("\r\n", "\n");
const STATIC = ["index.html", "companion/index.html", "guides/index.html", "leaderboard/index.html",
  "preview/index.html", "preview/run-history/index.html", "preview/site-run-history/index.html", "preview/profile/index.html", "preview/leaderboards/index.html", "preview/team-builder/index.html", ...UPDATE_PAGES];
const between = (html, start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)));

test("the bar holds no Theme picker; the account menu has it first", async () => {
  for (const page of [...STATIC, "explorer/index.html"]) {
    const html = await read(page);
    assert.doesNotMatch(html, /theme-picker-label|theme-picker-copy/u, page);
    const account = between(html, '<div class="account-menu-popover">\n', "</details>");
    assert.ok(html.includes("data-account-menu"), page);
    const popovers = [...html.matchAll(/<div class="account-menu-popover">\n\s*<label class="menu-theme-picker">\n\s*<span>Theme<\/span>\n\s*<select class="theme-picker" data-site-theme-select aria-label="Website theme">/gu)];
    assert.ok(popovers.length >= 1, `${page}: Theme first in a menu`);
    assert.ok(account.length > 0, page);
  }
});

test("signed out, the gear opens a menu with Theme and All settings (it hides once signed in, like the old link)", async () => {
  for (const page of STATIC) {
    const html = await read(page);
    const menu = between(html, '<details class="account-menu site-menu" data-site-menu data-settings-shortcut>', "</details>");
    assert.ok(menu, `${page}: the gear's menu`);
    assert.match(menu, /<summary class="settings-gear-button" aria-label="Settings and theme" title="Settings">/u, page);
    assert.match(menu, /data-site-theme-select/u, page);
    assert.match(menu, /<a href="\/explorer\/\?settings=1">All settings<\/a>/u, page);
    assert.equal((html.match(/data-settings-shortcut/gu) || []).length, 1, `${page}: one settings shortcut`);
    assert.equal((html.match(/data-site-theme-select/gu) || []).length, 2, `${page}: the gear's menu and the account menu`);
  }
  const themeShell = await read("theme-shell.js");
  assert.match(themeShell, /querySelectorAll\("\[data-account-menu\], \[data-site-menu\]"\)/u, "hover, Escape and focus as the account menu");
  assert.match(themeShell, /document\.querySelectorAll\("\[data-site-theme-select\]"\)\.forEach\(\(select\) => \{\n\s*select\.addEventListener\("change"/u);
  const chrome = await read("site-chrome.js");
  assert.match(chrome, /settings\.hidden = signedIn;/u);
  const css = await read("site-chrome.css");
  assert.match(css, /html\[data-embed="app"\] \.menu-theme-picker \{ display: none !important; \}/u);
  assert.match(css, /html\[data-embed="app"\] \.app-topbar \.account-menu\.site-menu:not\(\[hidden\]\) \{ display: block !important; \}/u);
});

test("the bar grows by the same steps on big screens in the explorer and on every other page", async () => {
  const steps = (css) => [...css.replace(/\r\n/gu, "\n").matchAll(/@media ([^{]+) \{\n\s+:root \{ --ui-scale: ([\d.]+); \}/gu)].map((step) => step.slice(1));
  const chrome = steps(await read("site-chrome.css"));
  assert.equal(chrome.length, 2);
  assert.deepEqual(chrome, steps(await read("explorer/styles.css")));
});

// CSS zoom enlarges viewport units too, and scripts measure the screen, not the page: both have to reckon with it
test("on big screens the page under the bar grows with it, and stays inside the window", async () => {
  const chrome = await read("site-chrome.css");
  const big = chrome.replace(/\r\n/gu, "\n").match(/@media \(min-width: 2200px\) and \(min-height: 1200px\) \{\n\s+:root \{[^}]+\}\s+\.app-topbar,\n([^{]+)\{\s*zoom: var\(--ui-scale\);/u);
  assert.ok(big, "the bar and the page share one zoom rule");
  for (const part of ["main", "footer", "dialog", "[popover]", ".site-sidebar", ".buff-tip", ".aniimo-picker-list"]) assert.ok(big[1].includes(part), part);
  const rule = async (file, start) => (await read(file)).split("\n").find((line) => line.includes(start));
  for (const [file, start] of [["leaderboard/leaderboard.css", "--lb-page-start: calc("], ["site-sidebar.css", "--site-margin: calc("],
    ["site-sidebar.css", "max-height: calc(100vh"], ["proof-viewer.css", ".lb-proof-dialog { width: min(1280px, 96vw"], ["proof-viewer.css", ".lb-gizmo-scroll { max-height"],
    ["profile-page.css", ".pp-dialog { width"]]) {
    assert.match(await rule(file, start), /\d+(?:vw|vh) \/ var\(--ui-scale, 1\)/u, `${file}: ${start}`);
  }
  for (const [file, node] of [["buff-info.js", "box"], ["explorer/aniimo-picker.js", "list"], ["profile-fit.js", "pageGrid"]]) {
    assert.ok((await read(file)).includes(`${node}.currentCSSZoom || 1`), file);
  }
});
