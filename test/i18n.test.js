import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { areas, catalogue, LANGUAGES, pluralProblems, problems, shape } from "../scripts/i18n.mjs";
import { MESSAGES, messageCode, withMessageCode } from "../src/messages.js";
import { UPDATE_PAGES } from "./update-page-list.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the site's catalogues: every English id in all 13 languages, with the same placeholders and tags", () => {
  assert.deepEqual(problems(), []);
});

test("the AniiPoints guide's support skills: the page cuts the paragraph at Nimbi's link, and both pieces say what the whole says", () => {
  for (const language of LANGUAGES) {
    const texts = catalogue(language, "guides");
    const plain = (text) => text.toLowerCase().replace(/\s/gu, "");
    assert.equal(plain(texts["guides.most_boosts_only_help_your_own_2"] + texts["guides.burst_pudding_storm_self_destruction_water"]),
      plain(texts["guides.most_boosts_only_help_your_own"]), language);
  }
  const english = catalogue("en", "guides");
  assert.ok(english["guides.most_boosts_only_help_your_own"].endsWith(`Nimbi ${english["guides.burst_pudding_storm_self_destruction_water"]}`));
  assert.ok(read("public/guides/rating-guide.js").includes(JSON.stringify(english["guides.most_boosts_only_help_your_own"])));
});

test("the AniiPoints guide's Aniimo for runs without skill uses: the pieces between the links join to the whole", () => {
  const pieces = ["this_needs_the_companion_app_to_2", "turbo", "eklue", "glameep", "rookey", "conchkid", "or_sparkelf", "can_score_on_the_whole_team"];
  const plain = (text) => text.replace(/\s/gu, "");
  for (const language of LANGUAGES) {
    const texts = catalogue(language, "guides");
    assert.equal(plain(pieces.map((piece) => texts[`guides.${piece}`]).join("")), plain(texts["guides.this_needs_the_companion_app_to"]), language);
  }
  assert.ok(read("public/guides/rating-guide.js").includes(JSON.stringify(catalogue("en", "guides")["guides.this_needs_the_companion_app_to"])));
});

test("every Egg Heist rank has its name in every language", () => {
  const ranks = { rookie_egg_hunter: 3, rising_egg_scout: 3, pro_egg_snatcher: 4, elite_egg_seeker: 4, expert_egg_raider: 5, egg_heist_master: 5 };
  const english = catalogue("en", "names");
  for (const language of LANGUAGES.filter((one) => one !== "en")) {
    const names = catalogue(language, "names");
    for (const [rank, steps] of Object.entries(ranks)) {
      for (const step of ["i", "ii", "iii", "iv", "v"].slice(0, steps)) {
        const id = `names.${rank}_${step}`;
        assert.ok(english[id] && names[id] && names[id] !== english[id], `${language} ${id}`);
      }
    }
  }
});

test("the boards' sentences about AniiPoints are in the catalogue as the page writes them", () => {
  const page = readFileSync(new URL("../public/leaderboard/leaderboard.js", import.meta.url), "utf8");
  const plain = (text) => text.replace(/\$?\{(?:[^{}]|\{[^{}]*\})*\}/gu, "#");
  const known = new Set(Object.values(catalogue("en", "leaderboard")).map(plain));
  const sentences = [...page.matchAll(/pointsRules\(`([^`]+)`\)/gu)].map((match) => plain(match[1]));
  assert.ok(sentences.length >= 2);
  for (const sentence of sentences) assert.ok(known.has(sentence), sentence);
});

test("placeholders, plural forms and tags are compared the way the pages use them", () => {
  assert.deepEqual(shape("{n, plural, one {# run} other {# runs}} on {boss}").names, ["boss", "n"]);
  assert.deepEqual(shape("{n} 次 · {boss}").names, ["boss", "n"]);
  assert.deepEqual(shape("Text <a href=\"/x\">link</a> <strong>now</strong>").tags, ["a", "strong"]);
  assert.deepEqual(pluralProblems("{n, plural, one {# run}}"), ['plural n has no "other" form']);
  assert.deepEqual(pluralProblems("{n, plural, one {# пробег} few {# пробега} many {# пробегов} other {# пробега}}"), []);
});

test("every page loads the one translation system with its areas; English needs no download", () => {
  for (const page of ["index.html", "privacy.html", "404.html", "leaderboard/index.html", "guides/index.html", "companion/index.html",
    "preview/index.html", "preview/run-history/index.html", "preview/site-run-history/index.html", "preview/profile/index.html", "preview/leaderboards/index.html", "preview/team-builder/index.html", ...UPDATE_PAGES]) {
    assert.match(read(`public/${page}`), /<script src="\/explorer\/localization\.js\?v=[^"]+" data-auto-start="true"[^>]*defer><\/script>/u, page);
  }
  assert.match(read("public/explorer/index.html"), /localization\.js\?v=[^"]+" data-i18n-areas="[^"]*explorer[^"]*" data-game-text="true"/u);
  const engine = read("public/explorer/localization.js");
  assert.match(engine, /if \(activeLocale !== "en"\) \{\n\s+tasks\.push\(loadAreas/u);
  assert.match(engine, /\$\{CATALOGUE_BASE\}\$\{locale\}\/\$\{area\}\.json\?v=\$\{CATALOGUE_VERSION\}/u);
  assert.ok(areas().includes("common") && areas().includes("api") && areas().includes("names"));
  assert.equal(LANGUAGES.length, 13);
});

test("names, comments and what people type are never translated", () => {
  const engine = read("public/explorer/localization.js");
  assert.match(engine, /closest\("script, style, textarea, \[data-i18n-skip\], \[contenteditable=\\"true\\"\]"\)/u);
  assert.match(read("public/site-sidebar.js"), /dataset\.i18nSkip = ""/u);
  assert.match(read("public/comments.js"), /"data-i18n-skip": ""/u);
});

test("dates and numbers follow the site's language", () => {
  for (const file of ["public/leaderboard/leaderboard.js", "public/app.js", "public/profile.js", "public/profile-page.js", "public/profile-edit.js", "public/comments.js", "public/notifications.js"]) {
    const source = read(file);
    assert.doesNotMatch(source, /toLocale(?:Date|Time)?String\((?:undefined|\[\])?[,)]/u, file);
    assert.doesNotMatch(source, /toLocaleString\("en-US"/u, file);
  }
  assert.match(read("public/comments.js"), /new Intl\.RelativeTimeFormat\(window\.AniipediaI18n\?\.intlLocale/u);
});

test("a number written with a space (Russian, French) fits a number's place in a sentence", () => {
  const [, literal] = read("public/explorer/localization.js").match(/NUMERIC\.test\(slot\[1\]\) \? ("(?:[^"\\]|\\.)*")/u);
  const place = new RegExp(`^team score ${JSON.parse(literal)}$`, "u");
  for (const number of ["7", "21,647", "21 647", "21\u00a0647", "1 234 567", "88.9"]) assert.match(`team score ${number}`, place);
  for (const other of ["21 6", "21 6470", "21 dps"]) assert.doesNotMatch(`team score ${other}`, place);
});

test("a unit of one letter between numbers is translated (≈ 26 s); between other values a template needs more words", () => {
  const engine = read("public/explorer/localization.js").replace(/\r\n/gu, "\n");
  const [numeric, escape, compile] = [/const NUMERIC = .+;/u, /function escapePattern\([\s\S]*?\n {2}\}/u, /function compileTemplate\([\s\S]*?\n {2}\}/u].map((part) => part.exec(engine)[0]);
  const template = new Function(`${numeric} ${escape} ${compile} return compileTemplate;`)();
  assert.ok(read("public/proof-viewer.js").includes("`≈ ${number(b.seconds)} s`"));
  const seconds = template("runs.about_seconds", catalogue("en", "runs")["runs.about_seconds"]);
  assert.equal(seconds.regex.exec("≈ 1,026 s")[1], "1,026");
  assert.equal(seconds.regex.test("≈ 26 stars"), false);
  assert.deepEqual([template("x", "{ending}: {time}"), template("x", "{value} s"), template("x", "{n} {total}")], [null, null, null]);
});

test("API errors carry a stable code (and values) next to the English; every code a person sees is in the catalogue", () => {
  assert.deepEqual(withMessageCode({ error: "Sign in first." }), { error: "Sign in first.", code: "sign_in_first" });
  assert.deepEqual(withMessageCode({ error: "A comment can be at most 500 characters." }),
    { error: "A comment can be at most 500 characters.", code: "a_comment_can_be_at_most_max_characters", params: { max: "500" } });
  assert.deepEqual(withMessageCode({ ok: true, code: "abcde" }), { ok: true, code: "abcde" });
  assert.equal(withMessageCode({ error: "Something nobody wrote down." }).code, undefined);
  assert.equal(messageCode("Not a message"), null);
  const codes = Object.keys(MESSAGES);
  assert.equal(new Set(Object.values(MESSAGES)).size, codes.length, "one code per message");
  for (const code of codes) assert.match(code, /^[a-z0-9_]+$/u);
  const english = catalogue("en", "api");
  for (const [id, text] of Object.entries(english)) {
    const code = id.slice("api.".length);
    assert.equal(MESSAGES[code], text, `${id} is the API's own English`);
  }
  assert.match(read("src/index.js"), /JSON\.stringify\(withMessageCode\(body\)\)/u);
});
