import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (file) => readFileSync(new URL(`../public/explorer/${file}`, import.meta.url), "utf8");
const page = read("app.js");
const i18n = read("localization.js");

// the page's own lines, run with a browser's language and what that browser has saved
function between(text, from, to) {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return text.slice(start, end);
}

function explorer({ browser, saved = {} }) {
  const values = new Map([["aniilogs:explorer:preferences:v1", JSON.stringify(saved)]]);
  const context = vm.createContext({
    navigator: { language: browser },
    localStorage: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) },
    window: {},
  });
  vm.runInContext(`${between(i18n, "const SUPPORTED_LANGUAGES", "  function normalizeLocale")}
    ${between(i18n, "  function normalizeLocale", "  // <html lang> at once")}
    window.AniipediaI18n = { normalizeLocale, readPreferredLocale };
    const state = { preferences: { language: "" } };
    ${between(page, "function pickedLanguage", "function defaultPreferences")}
    globalThis.explorer = {
      open(preferences) { state.preferences = { language: pickedLanguage(preferences) }; return state.preferences.language; },
      shown: () => shownLanguage(),
    };`, context);
  return context.explorer;
}

test("nobody picked a language: the explorer shows the browser's and saves none", () => {
  for (const [browser, shown] of [["de", "de-DE"], ["ja-JP", "ja"], ["zh-HK", "zh-TW"], ["pt-BR", "pt-PT"], ["en-GB", "en"], ["pl-PL", "en"]]) {
    const map = explorer({ browser });
    assert.equal(map.open({}), "", browser);
    assert.equal(map.open(undefined), "", browser);
    assert.equal(map.shown(), shown, browser);
  }
});

test("a picked language stays, whatever the browser's is", () => {
  const map = explorer({ browser: "de-DE", saved: { language: "en" } });
  assert.equal(map.open({ language: "en" }), "en");
  assert.equal(map.shown(), "en");
  assert.equal(map.open({ language: "ko-KR" }), "ko");
});

test("the explorer never writes a language of its own into the saved settings", () => {
  assert.match(between(page, "const DEFAULT_PREFERENCES", "});"), /language: "",/u);
  assert.doesNotMatch(page, /state\.preferences\.language = "en"/u);
  // a signed-in player: the account's pick, else this browser's
  assert.match(between(page, "function applyCloudProgress", "async function hydrateCloudProgress"),
    /language: pickedLanguage\(preferredPreferences\) \|\| pickedLanguage\(progress\?\.preferences\) \|\| state\.preferences\.language,/u);
});
