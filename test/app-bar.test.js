import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { UPDATE_PAGES } from "./update-page-list.js";

// aLogs shows the site beside its own menu (?embed=app). From 0.1.49 it asks for the site's tabs too (&bar=site); the
// earlier ones draw a row of tabs themselves, and the site's bar gives them its icons only.
const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8").replace(/\r\n/gu, "\n");
const shell = read("theme-shell.js");
const bar = read("app-bar.css");
const PAGES = ["index.html", "leaderboard/index.html", "guides/index.html", "companion/index.html", "explorer/index.html", "preview/index.html", "preview/run-history/index.html", "preview/site-run-history/index.html", "preview/profile/index.html", "preview/leaderboards/index.html", "preview/team-builder/index.html", ...UPDATE_PAGES];

// theme-shell.js on a page whose bar is there already: what it says on <html>, the tabs and the icons it adds
function opened(search, visit = new Map(), saved = new Map()) {
  const node = (tag) => ({ tag, dataset: {}, attributes: {}, listeners: {}, setAttribute(name, value) { this.attributes[name] = value; }, addEventListener(name, run) { this.listeners[name] = run; } });
  const made = { ".app-topbar": [], ".app-topbar nav": [], ".app-topbar-actions": [] };
  const parts = Object.fromEntries(Object.entries(made).map(([name, list]) => [name, { prepend: (it) => list.unshift(it), getBoundingClientRect: () => ({ height: 44 }) }]));
  const heard = { window: {}, document: {} };
  const listen = (where) => ({ addEventListener: (name, run) => { (heard[where][name] ||= []).push(run); } });
  const store = (values) => ({ getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, String(value)); }, removeItem: (key) => { values.delete(key); } });
  const style = new Map();
  const went = [];
  const document = {
    readyState: "loading", head: { append() {} }, ...listen("document"),
    documentElement: { dataset: {}, style: { setProperty: (name, value) => { style.set(name, value); }, removeProperty: (name) => { style.delete(name); } } },
    createElement: node, getElementById: () => null, querySelectorAll: () => [], querySelector: (selector) => parts[selector] ?? null,
  };
  const window = {
    location: { search, href: `https://aniilogs.app/explorer/${search}`, protocol: "https:", assign: (to) => went.push(to) }, navigator: { language: "en" },
    localStorage: store(saved), sessionStorage: store(visit), ...listen("window"), dispatchEvent() {}, setTimeout() {},
    getComputedStyle: () => ({ getPropertyValue: () => "" }), ResizeObserver: class { constructor(run) { this.run = run; } observe() { this.run(); } },
  };
  vm.runInNewContext(shell, { window, document, URL, URLSearchParams, CustomEvent: class {}, Option: class {} });
  return { root: document.documentElement.dataset, tabs: made[".app-topbar nav"], icons: made[".app-topbar-actions"], style, visit, went, window, heard };
}

test("aLogs that asks for the site's bar gets Home as its first tab, and so do the pages opened from there", () => {
  const first = opened("?embed=app&bar=site&theme=pawney&uid=123456789");
  assert.deepEqual([first.root.embed, first.root.embedBar, first.root.theme], ["app", "site", "pawney"]);
  assert.deepEqual(first.tabs.map((tab) => [tab.textContent, tab.href, tab.dataset.chromeLink]), [["Home", "/", "home"]]);
  assert.equal(first.style.get("--app-bar"), "44px");
  assert.equal(first.window.AniiLogsTheme.appTheme, "pawney");
  const next = opened("?view=checklist", first.visit);
  assert.deepEqual([next.root.embed, next.root.embedBar, next.root.theme, next.tabs.length], ["app", "site", "pawney", 1]);
  assert.equal(next.visit.get("aniilogs:embed-uid"), "123456789", "a page without the map has kept whose checklists the next one shows");
  // "Home" alone is the Homeland's word in the game's languages: the tab's is asked for by its id
  next.window.AniipediaI18n = { locale: "de-DE", t: (id) => (id === "common.home_page" ? "Start" : "?") };
  next.heard.window["aniilogs:i18nready"].forEach((run) => run());
  assert.equal(next.tabs[0].textContent, "Start");
  assert.equal(next.tabs[0].dataset.i18nSkip, "");
});

test("an earlier aLogs draws the tabs itself and gets the icons only; the website gets nothing of this", () => {
  const early = opened("?embed=app&theme=pawney");
  assert.deepEqual([early.root.embed, early.root.embedBar, early.tabs.length, early.icons.length], ["app", undefined, 0, 1]);
  const site = opened("?view=aniilog");
  assert.deepEqual([site.root.embed, site.root.embedBar, site.tabs.length, site.icons.length, site.style.has("--app-bar")], [undefined, undefined, 0, 0, false]);
  assert.equal(site.window.AniiLogsTheme.appTheme, null);
  const rules = bar.replace(/\/\*[\s\S]*?\*\//gu, "").match(/[^{}]+(?=\{)/gu).map((rule) => rule.trim()).filter((rule) => !rule.startsWith("@media"));
  assert.ok(rules.length > 10);
  for (const rule of rules.flatMap((it) => it.split(",\n"))) assert.ok(rule.trim().startsWith('html[data-embed="app"]'), `app-bar.css is for aLogs only: ${rule}`);
});

test("a page opened in the browser from aLogs doesn't take the app's own part of the address along", () => {
  const { icons } = opened("?view=aniilog&embed=app&bar=site&lang=en&theme=pawney&alogs_account=s1&alogs_shared=0&uid=123456789");
  assert.equal(icons[0].id, "openInBrowserLink");
  assert.equal(icons[0].href, "https://aniilogs.app/explorer/?view=aniilog");
});

test("a language picked on the site inside aLogs stays until aLogs itself changes its own", () => {
  const KEY = "aniilogs:explorer:preferences:v1";
  const saved = new Map();
  const shown = (search) => { opened(search, new Map(), saved); return JSON.parse(saved.get(KEY) || "{}").language; };
  assert.equal(shown("?embed=app&bar=site&lang=en"), "en");
  saved.set(KEY, JSON.stringify({ language: "es-ES", theme: "meadow" }));   // picked in the bar; the page then loads again
  assert.equal(shown("?embed=app&bar=site&lang=en"), "es-ES");
  assert.equal(shown("?view=checklist"), "es-ES");
  assert.equal(shown("?embed=app&bar=site&lang=ko"), "ko");
  assert.equal(shown("?embed=app&bar=site&lang=en"), "en");
  assert.equal(shown("?lang=ja"), "en", "the website doesn't take a language from its address");
  assert.equal(JSON.parse(saved.get(KEY)).theme, "meadow", "the website's own theme isn't touched");
});

test("the gear outside the explorer opens Settings at once: inside aLogs its menu has nothing else to choose", () => {
  const { heard, went } = opened("?embed=app&bar=site");
  let held = false;
  const press = (closest) => heard.document.click.forEach((run) => run({ target: { closest: (selector) => (selector === closest ? {} : null) }, preventDefault() { held = true; } }));
  press("nav a");
  assert.deepEqual([held, went], [false, []]);
  press("[data-site-menu] > summary");
  assert.deepEqual([held, went], [true, ["/explorer/?settings=1"]]);
});

test("every page with the site's bar has its styles for aLogs, after the ones of the bar itself", () => {
  for (const page of PAGES) {
    const html = read(page);
    assert.match(html, /class="app-topbar/u, page);
    const own = html.indexOf('href="/app-bar.css?v=');
    assert.ok(own > 0, page);
    for (const earlier of ["./styles.css?v=", "/site-chrome.css?v=", "/more-tab.css?v="]) assert.ok(html.indexOf(earlier) < own, `${page}: ${earlier}`);
  }
});

test("Settings opens over the site's bar and the phone's tabs, so its close button is in reach in a low window", () => {
  const css = read("explorer/styles.css");
  const layer = (start) => Number(css.slice(css.indexOf(`\n${start} {`)).match(/z-index: (\d+);/u)[1]);
  const settings = layer(".settings-overlay");
  for (const under of [".app-topbar", ".respawn-panel", ".catalog-search-shortcut", ".sidebar-restore-button", ".catalog-mobile-sticky-identity"]) assert.ok(settings > layer(under), under);
  assert.ok(settings > Number(css.match(/\.bottom-tabs \{[^}]*z-index: (\d+);/u)[1]));
  assert.ok(settings > Number(bar.match(/z-index: (\d+);/u)[1]));
  assert.ok(settings < layer(".afp-info-tip"), "the info marks' texts stay over it");
});

test("inside aLogs nothing floats over the page: the bar is a row, and what stands under it starts at its height", () => {
  assert.match(bar, /\.app-topbar \{\n {2}position: fixed;\n {2}inset: 0 0 auto;/u);
  for (const file of ["explorer/styles.css", "site-chrome.css", "styles.css"]) {
    const css = read(file);
    assert.doesNotMatch(css, /html\[data-embed="app"\][^{]*\.app-topbar \{/u, `${file}: no bar of its own`);
    assert.match(css, /html\[data-embed="app"\]:not\(\[data-embed-bar\]\) \.app-topbar nav/u, file);
  }
  for (const [file, places] of [["explorer/styles.css", 4], ["site-chrome.css", 1], ["site-sidebar.css", 2], ["profile-page.css", 1]]) {
    assert.ok(read(file).split("var(--app-bar, 58px)").length > places, file);
  }
  const parts = read("explorer/aniilog-parts.js");
  const above = vm.runInNewContext(`(embed, bar) => { const document = { documentElement: { dataset: { embed } }, querySelector: () => bar }; ${parts.slice(parts.indexOf("const barAbove"), parts.indexOf(";\n", parts.indexOf("const barAbove")) + 1)} return barAbove(); }`);
  assert.deepEqual([above("app", { offsetHeight: 78 }), above("app", null), above(undefined, { offsetHeight: 58 })], [78, 0, 0]);
});
