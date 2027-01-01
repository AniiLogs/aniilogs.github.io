import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { INTERLINK_BUFF_NAMES, INTERLINK_BUFF_TEXT, INTERLINK_BUFF_TEXT_BY_ID } from "../src/interlink-buff-text.js";
import { INTERLINK_WEEK_ADVICE } from "../src/interlink-week-advice.js";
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

test("Interlink weeks: Season 2's weeks have every boss's effect and mechanic, and each has its text and every language's name", () => {
  const pairs = (id) => INTERLINK_WEEK_BUFFS[id].map((boss) => [boss.effect.name, boss.mechanic.name]);
  assert.deepEqual(pairs("5000"), [["Magical Missile", "Trick Bomb"], ["Water Reservoir", "Bubble"], ["Hydraulic Imbalance", "Chain Snare"]]);
  assert.deepEqual(pairs("5001"), [["BREAK Crit", "Trick Bomb"], ["Charge Crit", "Bubble"], ["Berserker", "Giltressix"]]);
  assert.deepEqual(pairs("5002"), [["Charge Crit", "Chain Snare"], ["Multi-Cast", "Giltressix"], ["Medley", "Trick Bomb"]]);
  assert.deepEqual(pairs("5003"), [["Charge Crit", "Bubble"], ["Water Reservoir", "One-after-one"], ["BREAK Crit", "Giltressix"]]);
  assert.deepEqual(pairs("5004"), [["Berserker", "Giltressix"], ["Medley", "One-after-one"], ["Anomaly Spark", "Giltressix"]]);
  assert.deepEqual(pairs("5005"), [["Water Reservoir", "Bubble"], ["Charge Crit", "One-after-one"], ["Medley", "Chain Snare"]]);
  const translated = new Set(["names", "common", "runs"].flatMap((area) => Object.values(JSON.parse(read(`public/i18n/en/${area}.json`)))));
  for (const week of Object.values(INTERLINK_WEEK_BUFFS)) {
    for (const boss of week) for (const buff of Object.values(boss)) {
      if (!buff) continue;
      assert.ok(INTERLINK_BUFF_TEXT[buff.name], buff.name);
      assert.ok(translated.has(buff.name), buff.name);
    }
  }
  // no placeholder of the game's left unfilled
  assert.doesNotMatch(JSON.stringify([INTERLINK_WEEK_BUFFS, INTERLINK_BUFF_TEXT]), /customRichText/u);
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
  assert.match(css, /\.lb-proof-dialog \{ width: min\(1280px, 96vw \/ var\(--ui-scale, 1\)\); max-width: none; height: min\(960px, 92vh \/ var\(--ui-scale, 1\)\); height: min\(960px, 92dvh \/ var\(--ui-scale, 1\)\);/u);
  assert.match(css, /\.lb-proof-dialog > \.lb-proof-body \{[^}]*flex: 1 1 0;[^}]*overflow: auto;/u);
  // the Comments tab no longer narrows the window
  assert.doesNotMatch(read("public/comments.css"), /\.lb-proof-dialog\.is-comments \{[^}]*width/u);
});

test("buff pop-ups: every full text has its translation file entry, looked up as the page does", () => {
  const flat = (text) => text.replace(/\s+/gu, " ").trim();
  const known = new Set(Object.values(JSON.parse(read("public/i18n/en/buffs.json"))));
  for (const [name, text] of [...Object.entries(INTERLINK_BUFF_TEXT), ...Object.entries(INTERLINK_BUFF_TEXT_BY_ID)]) {
    for (const one of typeof text === "string" ? [text] : Object.values(text)) assert.ok(known.has(flat(one)), name);
  }
  // loaded when a pop-up opens, not with the page
  assert.match(script, /useAreas\("buffs"\)/u);
  for (const page of ["public/index.html", "public/leaderboard/index.html"]) assert.doesNotMatch(read(page), /data-i18n-areas="[^"]*buffs/u);
  // "A or B": a part for each, both halves in the language; a text's own lines stay with it
  const source = script.match(/^  function inLanguage\([^]*?^  \}/mu)[0];
  const german = { Bubble: "Blase", Medley: "Lagen", "one\ntwo": "eins\nzwei", three: "drei" };
  const inLanguage = new Function("window", "ICONS", `${source}; return inLanguage;`)(
    { AniipediaI18n: { translate: (text) => german[text] || text } }, { Bubble: [], Medley: [] });
  assert.equal(inLanguage("Bubble: one\ntwo\nMedley: three"), "Blase: eins\nzwei\nLagen: drei");
  assert.equal(inLanguage("one\ntwo"), "eins\nzwei");
  assert.equal(inLanguage("Effect: three"), "Effect: three");
});

test("buff names: a buff that shares its English name with something else shows its own word", () => {
  const names = (language) => JSON.parse(read(`public/i18n/${language}/names.json`));
  const own = [...script.matchAll(/"(names\.buff_\w+)"/gu)].map((match) => match[1]);
  assert.deepEqual(own.sort(), ["names.buff_bubble", "names.buff_resurgence_109", "names.buff_turf"]);
  for (const language of ["de-DE", "ja", "zh-CN"]) for (const key of own) assert.ok(names(language)[key], `${language} ${key}`);
  assert.notEqual(names("de-DE")["names.buff_resurgence_109"], names("de-DE")["names.resurgence"]);
  assert.notEqual(INTERLINK_BUFF_TEXT_BY_ID["109"], INTERLINK_BUFF_TEXT.Resurgence);
});

test("week days: a chosen server's own window from week 3000 on, the whole window otherwise", () => {
  const board = read("public/leaderboard/leaderboard.js");
  const source = board.match(/^  const SERVER_WEEKS_FROM[^]*?^  function weekDays/mu)[0].replace(/\s*function weekDays$/u, "");
  const serverWeek = new Function("state", `${source}; return serverWeek;`)({ server: "" });
  // week 5002, bossrush_cycle_data: Asia, Europe, Americas
  const week = { start: 1798056000, end: 1798444799 };
  assert.deepEqual(serverWeek(week), week);
  assert.deepEqual(serverWeek(week, "Aniimo-Apac"), { start: 1798056000, end: 1798401599 });
  assert.deepEqual(serverWeek(week, "Aniimo-Europe"), { start: 1798084800, end: 1798430399 });
  assert.deepEqual(serverWeek(week, "Aniimo-Americas"), { start: 1798099200, end: 1798444799 });
  const old = { start: 1784145600, end: 1785139199 };
  assert.deepEqual(serverWeek(old, "Aniimo-Europe"), old);
});

test("Resurgence: a run of weeks 1003 to 3005 gets the earlier buff's text, by its id or its week", () => {
  const index = read("src/index.js");
  const source = index.slice(index.indexOf("// A buff whose name another buff has today"), index.indexOf("// A boss's fixed buffs in an Interlink week"));
  const facts = new Function("INTERLINK_BUFF_NAMES", "INTERLINK_BUFF_TEXT", "INTERLINK_BUFF_TEXT_BY_ID", `${source}; return interlinkBuffFacts;`)(
    INTERLINK_BUFF_NAMES, INTERLINK_BUFF_TEXT, INTERLINK_BUFF_TEXT_BY_ID);
  const earlier = { id: "109", desc: INTERLINK_BUFF_TEXT_BY_ID["109"] };
  assert.deepEqual(facts({ id: 109, name: "Resurgence" }, "3003"), earlier);
  assert.deepEqual(facts({ name: "Resurgence" }, "3003"), earlier);
  assert.deepEqual(facts({ id: 113, name: "Resurgence" }, "4001"), { desc: INTERLINK_BUFF_TEXT.Resurgence });
  assert.deepEqual(facts({ name: "Resurgence" }, "4001"), { desc: INTERLINK_BUFF_TEXT.Resurgence });
  assert.deepEqual(facts({ id: 108, name: "Battlebond" }, "1003"), { desc: "Damage +15%." });
});

test("the week's boss-screen facts: three bosses a week from the game's table, every word in every language, only for this week and later", () => {
  const known = new Set(["leaderboard", "names", "common", "runs"].flatMap((area) => Object.values(JSON.parse(read(`public/i18n/en/${area}.json`)))));
  for (const [id, week] of Object.entries(INTERLINK_WEEK_ADVICE)) {
    assert.equal(week.bosses.length, 3, id);
    for (const boss of week.bosses) for (const word of [...boss.elements, ...boss.tips, boss.lucky]) assert.ok(known.has(word), word);
    for (const name of [...week.offers, ...week.assists]) assert.ok(INTERLINK_BUFF_TEXT[name] && known.has(name), name);
  }
  const index = read("src/index.js");
  const source = index.match(/^function interlinkAdvice\([^]*?^\}/mu)[0];
  const advice = new Function("INTERLINK_WEEK_ADVICE", "interlinkBuffText", `${source}; return interlinkAdvice;`)(
    INTERLINK_WEEK_ADVICE, (name) => INTERLINK_BUFF_TEXT[name]);
  const weeks = [{ id: "5001", start: 0, end: 100 }, { id: "5002", start: 200, end: 300 }, { id: "5003", start: 400, end: 500 }];
  assert.deepEqual(Object.keys(advice(weeks, weeks[1], 250).weeks), ["5002", "5003"]);
  assert.deepEqual(Object.keys(advice(weeks, weeks[2], 350).weeks), ["5003"]);
  assert.equal(advice(weeks, weeks[0], 250), null);
  assert.match(advice(weeks, weeks[1], 250).buffs.Overtime, /60s/u);
});

test("a run's Season Buffs and its picked Blessing are never one list", () => {
  const groups = new Function("kind", `${script.match(/  function groups\(buffs\) \{[^]*?\n  \}/u)[0]}\nreturn groups;`)((name) => (["Joint Defense", "Coordinated Offensive"].includes(name) ? "season" : "offering"));
  const names = (list) => groups(list.map((name) => ({ name }))).map((group) => [group.label, ...group.buffs.map((buff) => buff.name)]);
  assert.deepEqual(names(["Joint Defense", "Coordinated Offensive", "Elemental Concerto"]), [["Season Buffs", "Joint Defense", "Coordinated Offensive"], ["Blessing", "Elemental Concerto"]]);
  assert.deepEqual(names(["Joint Defense"]), [["Season Buffs", "Joint Defense"]]);
  assert.deepEqual(names(["Elemental Concerto", "Crushing Momentum"]), [["Blessings", "Elemental Concerto", "Crushing Momentum"]]);
  assert.deepEqual(names([]), []);
  for (const name of ["Joint Defense", "Coordinated Offensive"]) assert.match(script, new RegExp(`"${name}": \\["ui_[^"]+", "season"\\]`, "u"));
  const english = JSON.parse(read("public/i18n/en/runs.json"));
  for (const [id, text] of [["blessings", "Blessings"], ["season_buffs", "Season Buffs"]]) assert.equal(english[`runs.${id}`], text);
  assert.ok(script.includes(english["runs.season_buffs_tip"]));
  for (const page of ["public/proof-viewer.js", "public/profile-runs.js", "public/leaderboard/leaderboard.js"]) assert.match(read(page), /\.groups\(/u, page);
});
