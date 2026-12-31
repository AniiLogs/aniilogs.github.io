import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { catalogue, earlyMeta, LANGUAGES, version, withEarlyMeta } from "../scripts/i18n.mjs";
import { UPDATE_PAGES } from "./update-page-list.js";

// A page is served in English. theme-shell.js, the first script of every page, asks for the reader's language files, so
// that localization.js (after the styles and scripts) finds them on their way or here.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const shell = read("public/theme-shell.js");
const engine = read("public/explorer/localization.js");
const PAGES = ["index.html", "privacy.html", "404.html", "leaderboard/index.html", "guides/index.html", "companion/index.html",
  "explorer/index.html", "preview/index.html", "preview/run-history/index.html", "preview/site-run-history/index.html", "preview/profile/index.html", "preview/leaderboards/index.html", "preview/team-builder/index.html", ...UPDATE_PAGES];
const KEY = "aniilogs:explorer:preferences:v1";

// the links theme-shell.js puts into <head>: `content` is the page's line, `browser` the browser's language, `saved` the picked one
function asked({ content, browser = "en-US", saved = null, search = "", broken = false }) {
  const links = [];
  const storage = (values) => ({
    getItem(key) { if (broken) throw new Error("blocked"); return values.get(key) ?? null; },
    setItem(key, value) { if (broken) throw new Error("blocked"); values.set(key, String(value)); },
    removeItem: (key) => values.delete(key),
  });
  const document = {
    readyState: "loading",
    documentElement: { dataset: {}, style: { setProperty() {} } },
    head: { append: (link) => links.push(link) },
    createElement: (tag) => ({ tag }),
    getElementById: () => null,
    querySelector: (selector) => (selector === 'meta[name="aniilogs-i18n"]' && content ? { content } : null),
    querySelectorAll: () => [],
    addEventListener() {},
  };
  const window = {
    location: { search, href: `https://aniilogs.app/${search}`, protocol: "https:" },
    navigator: { language: browser },
    localStorage: storage(new Map(saved ? [[KEY, JSON.stringify({ language: saved })]] : [])),
    sessionStorage: storage(new Map()),
    addEventListener() {}, dispatchEvent() {},
  };
  vm.runInNewContext(shell, { window, document, URLSearchParams, CustomEvent: class {}, Option: class {} });
  return links;
}

// localization.js's own choice of the language
const normalize = (() => {
  const from = engine.indexOf("const SUPPORTED_LANGUAGES");
  const to = engine.indexOf("  function readPreferredLocale");
  assert.ok(from > 0 && to > from);
  const languages = engine.slice(from, engine.indexOf("});", from) + 3);
  const choose = engine.slice(engine.indexOf("  function normalizeLocale"), to);
  return vm.runInNewContext(`${languages}\n${choose}\nnormalizeLocale;`, {});
})();

test("every page says at its start which language files it needs, before theme-shell.js asks for them", () => {
  for (const page of PAGES) {
    const html = read(`public/${page}`);
    const line = earlyMeta(html);
    const areas = html.match(/data-i18n-areas="([^"]*)"/u)?.[1] || "";
    assert.equal(line, `<meta name="aniilogs-i18n" content="${[version(), "common", "api", ...areas.split(" ").filter(Boolean)].join(" ")}">`, page);
    assert.equal(html.split('name="aniilogs-i18n"').length, 2, `${page}: once`);
    assert.ok(html.indexOf(line) > 0 && html.indexOf(line) < html.indexOf('src="/carry-in.js'), `${page}: before the first script`);
    for (const area of areas.split(" ").filter(Boolean)) assert.ok(catalogue("en", area), `${page}: ${area}`);
  }
});

test("i18n.mjs --write keeps the pages' line: an old one is replaced, a missing one put in, anything else stays", () => {
  const html = read("public/index.html");
  const line = earlyMeta(html);
  assert.equal(withEarlyMeta(html), html);
  assert.equal(withEarlyMeta(html.replace(line, '<meta name="aniilogs-i18n" content="000000000000 common">')), html);
  assert.equal(withEarlyMeta(html.replace(`    ${line}\n`, "")), html);
  assert.equal(withEarlyMeta(html.replace(/\n/gu, "\r\n")), html.replace(/\n/gu, "\r\n"), "a copy with Windows line ends");
  assert.equal(withEarlyMeta("<html><head></head></html>"), "<html><head></head></html>", "a page without the translations");
});

test("theme-shell.js asks for the files localization.js will load, in the way it loads them", () => {
  const content = "abc123 common api home";
  const links = asked({ content, saved: "ko" });
  assert.deepEqual(links.map((link) => link.href), [
    "/i18n/en/common.json?v=abc123", "/i18n/en/api.json?v=abc123", "/i18n/en/home.json?v=abc123",
    "/i18n/ko/common.json?v=abc123", "/i18n/ko/api.json?v=abc123", "/i18n/ko/home.json?v=abc123",
  ]);
  // fetch(url) without options: the browser gives it a preload answer only with these three
  for (const link of links) assert.deepEqual([link.tag, link.rel, link.as, link.crossOrigin], ["link", "preload", "fetch", "anonymous"]);
  assert.match(engine, /await fetch\(`\$\{CATALOGUE_BASE\}\$\{locale\}\/\$\{area\}\.json\?v=\$\{CATALOGUE_VERSION\}`\);/u);
  assert.match(engine, /new URL\("\/i18n\/", SCRIPT\?\.src \|\| window\.location\.href\)/u);
});

test("English readers, and a page without the line, ask for nothing", () => {
  const content = "abc123 common api";
  assert.deepEqual(asked({ content }), []);
  assert.deepEqual(asked({ content, browser: "ko-KR", saved: "en" }), [], "English picked in a Korean browser");
  assert.deepEqual(asked({ content, browser: "sv-SE" }), [], "a language the site doesn't have");
  assert.deepEqual(asked({ saved: "ko" }), []);
  assert.equal(asked({ content, browser: "ko-KR", broken: true }).length, 4, "storage blocked: the browser's language");
  assert.equal(asked({ content, search: "?embed=app&lang=ja" })[2].href, "/i18n/ja/common.json?v=abc123", "the aLogs app's language");
});

test("theme-shell.js and localization.js choose the same language", () => {
  const codes = [...LANGUAGES, "", "en", "en-GB", "de", "de-AT", "es-419", "es_MX", "fr-CA", "id", "in", "ja-JP", "ko-KR", "pt", "pt-BR",
    "ru", "th", "vi", "zh", "zh-Hans", "zh-Hans-CN", "zh-SG", "zh-Hant", "zh-Hant-TW", "zh-Hant-HK", "zh-HK", "zh-MO", "zh_TW", "ZH-cn",
    "sv-SE", "tr", "x"];
  for (const code of codes) {
    const chosen = (links) => links.at(-1)?.href.split("/")[2] || "en";
    assert.equal(chosen(asked({ content: "1 common", browser: code })), normalize(code || "en"), `browser: ${code}`);
    if (code) assert.equal(chosen(asked({ content: "1 common", saved: code })), normalize(code), `picked: ${code}`);
  }
});

test("the browser keeps the language files for four hours; the pages are never kept, so a changed text shows on the next one", () => {
  const headers = read("public/_headers").replace(/\r\n/gu, "\n");
  assert.match(headers, /\n\/i18n\/\*\n {2}Cache-Control: public, max-age=14400\n/u);
  const rules = headers.split("\n").filter((line) => /^\S/u.test(line) && !line.startsWith("#"));
  assert.deepEqual(rules, ["/*", "/explorer/*", "/leaderboard/*", "/", "/preview/*", "/preview/mock/*", "/preview/mock/team-builder/*", "/i18n/*", "https://aniilogs-api.pages.dev/*"]);
});
