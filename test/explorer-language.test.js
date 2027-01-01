import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

await import("../public/explorer/progress-storage.js");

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
  const KEY = "aniilogs:explorer:preferences:v1";
  const values = new Map([[KEY, JSON.stringify(saved)]]);
  const localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) };
  const context = vm.createContext({
    navigator: { language: browser },
    localStorage,
    window: { localStorage, AniiLogsProgressStorage: globalThis.AniiLogsProgressStorage },
  });
  vm.runInContext(`${between(i18n, "const SUPPORTED_LANGUAGES", "  function normalizeLocale")}
    ${between(i18n, "  function normalizeLocale", "  // <html lang> at once")}
    window.AniipediaI18n = { normalizeLocale, readPreferredLocale };
    ${between(page, "const LOCAL_TRACKING_STORAGE_KEY", "// each character's checklists are also kept apart")}
    ${between(page, "const progressStorageKeys", "let PROGRESS_STORAGE_KEYS")}
    const PROGRESS_STORAGE_KEYS = progressStorageKeys("");
    const state = { preferences: { language: "" }, tracking: new Map(), completed: new Set(), completedChanges: {} };
    const same = (value) => value, scheduleCloudProgressUpload = () => {}, updateLocalStorageError = (error) => { throw error; };
    const [showCollectedPreference, normalizeThemeId, normalizedSelectionPlacementPreference, normalizeSelectionDefaultState,
      normalizeSelectionFloatingPosition, normalizeThemeColors, normalizeTrackingEntry, applyDeveloperVisibility, applyBetaItemsVisibility] = Array(9).fill(same);
    const defaultPreferences = () => ({ language: "" });
    ${between(page, "function pickedLanguage", "function defaultPreferences")}
    ${between(page, "function persistLocalTracking", "// Each save writes all of this tab's progress")}
    ${between(page, "function applyCloudProgress", "async function hydrateCloudProgress")}
    globalThis.explorer = {
      open(preferences) { state.preferences = { language: pickedLanguage(preferences) }; return state.preferences.language; },
      shown: () => shownLanguage(),
      progress(progress, mergeLocal) { applyCloudProgress(progress, mergeLocal); persistLocalTracking(); },
    };`, context);
  // what theme-shell.js does with the account's language, and what is saved now
  context.explorer.account = (language) => values.set(KEY, JSON.stringify({ ...JSON.parse(values.get(KEY)), language }));
  context.explorer.saved = () => JSON.parse(values.get(KEY)).language;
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
});

test("the account's language, saved while the page is still open, isn't written over by the account's progress", () => {
  for (const mergeLocal of [true, false]) {
    for (const old of [{}, { language: "en" }, { language: "de-DE" }]) {
      const map = explorer({ browser: "de-DE" });
      map.open({});
      map.account("ja");
      map.progress({ tracking: [], completed: [], preferences: old }, mergeLocal);
      assert.equal(map.saved(), "ja", JSON.stringify([mergeLocal, old]));
      assert.equal(map.shown(), "ja");
    }
  }
});

test("a language in the account's older progress counts, except the English every first visit used to save", () => {
  for (const mergeLocal of [true, false]) {
    const korean = explorer({ browser: "de-DE" });
    korean.open({});
    korean.progress({ tracking: [], completed: [], preferences: { language: "ko" } }, mergeLocal);
    assert.equal(korean.saved(), "ko");
    const german = explorer({ browser: "de-DE" });
    german.open({});
    german.progress({ tracking: [], completed: [], preferences: { language: "en" } }, mergeLocal);
    assert.equal(german.saved(), "");
    assert.equal(german.shown(), "de-DE");
    const picked = explorer({ browser: "de-DE", saved: { language: "en" } });
    picked.open({ language: "en" });
    picked.progress({ tracking: [], completed: [], preferences: { language: "ko" } }, mergeLocal);
    assert.equal(picked.saved(), "en", "picked on this browser");
  }
});
