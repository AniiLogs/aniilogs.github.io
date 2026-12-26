// A translation can have its numbers in another order than the English: "25% for 30s" is "für 30 Sek. um 25 %" in German.
// The language file says which number goes where (template_orders); the sentences here are made up, the orders are ones the
// game's own translations have. The page and the language files are never replaced in the same second, so each of the two
// also has to work with the other's older version.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../public/explorer/localization.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");

function functionSource(name) {
  const start = source.indexOf(`  function ${name}(`);
  assert.ok(start >= 0, `${name} is in localization.js`);
  return source.slice(start, source.indexOf("\n  }\n", start) + 5);
}

const context = {};
vm.runInNewContext(`let gameTemplateMatchers = [];\n${["escapePattern", "gameTemplateOrder", "compileGameTemplates", "translateGameTemplate"].map(functionSource).join("\n")}
this.use = (templates, orders) => { gameTemplateMatchers = compileGameTemplates(templates, orders); return translateGameTemplate; };`, context);

const BOOST = "Increases damage by {value}% for {value}s.";
const HEAL = "Restores {value} EP every {value}s, up to {value} times.";

const CASES = [
  ["de-DE", BOOST, "Erhöht den Schaden für {value} Sek. um {value} %.", [2, 1], "Erhöht den Schaden für 30 Sek. um 25 %."],
  ["ja", BOOST, "{value}秒間、与えるダメージ+{value}%。", [2, 1], "30秒間、与えるダメージ+25%。"],
  ["ko", BOOST, "{value}초 동안 피해가 {value}% 증가합니다.", [2, 1], "30초 동안 피해가 25% 증가합니다."],
  ["ru-RU", BOOST, "На {value} сек. увеличивает урон на {value}%.", [2, 1], "На 30 сек. увеличивает урон на 25%."],
  ["zh-CN", BOOST, "在{value}秒内，造成的伤害提高{value}%。", [2, 1], "在30秒内，造成的伤害提高25%。"],
  ["zh-TW", BOOST, "在{value}秒內，造成的傷害提高{value}%。", [2, 1], "在30秒內，造成的傷害提高25%。"],
  ["vi-VN", BOOST, "Trong {value} giây, tăng {value}% sát thương.", [2, 1], "Trong 30 giây, tăng 25% sát thương."],
  ["th-TH", BOOST, "เป็นเวลา {value} วินาที เพิ่มความเสียหาย {value}%", [2, 1], "เป็นเวลา 30 วินาที เพิ่มความเสียหาย 25%"],
  ["id-ID", BOOST, "Selama {value} dtk, meningkatkan damage sebesar {value}%.", [2, 1], "Selama 30 dtk, meningkatkan damage sebesar 25%."],
  ["pt-PT", BOOST, "Por {value} s, aumenta o dano em {value}%.", [2, 1], "Por 30 s, aumenta o dano em 25%."],
  ["es-ES", BOOST, "Durante {value} s, aumenta el daño un {value} %.", [2, 1], "Durante 30 s, aumenta el daño un 25 %."],
];

test("each number goes to its own place in every language with another order", () => {
  for (const [language, english, target, order, expected] of CASES) {
    const translate = context.use({ [english]: target }, { [english]: order });
    assert.equal(translate("Increases damage by 25% for 30s."), expected, language);
  }
  const three = context.use({ [HEAL]: "Stellt bis zu {value}-mal alle {value} Sek. {value} EP wieder her." }, { [HEAL]: [3, 2, 1] });
  assert.equal(three("Restores 0.8 EP every 4s, up to 10 times."), "Stellt bis zu 10-mal alle 4 Sek. 0.8 EP wieder her.");
});

test("a text without an order, and a language file from before, behave as they did", () => {
  const target = "Augmente les dégâts de {value}% pendant {value} s.";
  const expected = "Augmente les dégâts de 25% pendant 30 s.";
  for (const orders of [undefined, null, {}, { "Another text {value} {value}": [2, 1] }]) {
    assert.equal(context.use({ [BOOST]: target }, orders)("Increases damage by 25% for 30s."), expected);
  }
  assert.equal(context.use({ [BOOST]: target }, undefined)("Something else."), "");
  assert.deepEqual(Array.from(context.use(undefined, undefined)("Increases damage by 25% for 30s.")), []);
});

test("an order that doesn't fit its text is left out", () => {
  const target = "{value}% · {value}s";
  for (const order of [[1], [2, 1, 3], [0, 1], [3, 1], ["2", "1"], "21", { 0: 2, 1: 1, length: 2 }]) {
    assert.equal(context.use({ [BOOST]: target }, { [BOOST]: order })("Increases damage by 25% for 30s."), "25% · 30s", JSON.stringify(order));
  }
});

test("the page hands the orders of its language file to the templates", () => {
  assert.match(source, /compileGameTemplates\(data\.templates, data\.template_orders\)/u);
});

test("a loose text of the site doesn't take a sentence the game has itself", () => {
  const page = {};
  const names = ["escapePattern", "gameTemplateOrder", "compileGameTemplates", "translateGameTemplate", "compileTemplate", "addTemplate", "fits", "unbalanced", "matchTemplates"];
  vm.runInNewContext(`${source.match(/^  const NUMERIC = .*;$/mu)[0]}
let gameTemplateMatchers = []; const templates = { prefix: new Map(), suffix: new Map(), loose: [] }; const localized = new Map([["range", "{a} bis {b}"], ["deals", "Verursacht {effect}"], ["level", "Stufe {value}"]]);
const translate = (text) => text; const render = (message, values) => message.replace(/\\{(\\w+)\\}/gu, (whole, name) => values[name] ?? whole);
${names.map(functionSource).join("\n")}
addTemplate(compileTemplate("range", "{a} to {b}")); addTemplate(compileTemplate("deals", "Deals {effect}")); addTemplate(compileTemplate("level", "Level {value}"));
gameTemplateMatchers = compileGameTemplates({ "Gains a Shield equal to {value}% of max HP every {value}s.": "Erhält alle {value} Sek. einen Schild in Höhe von {value} % der max. LP.",
  "Deals damage {value} times over {value}s.": "Fügt in {value} Sek. {value}-mal Schaden zu.", "Level {value}": "Level der Spielfigur {value}" },
  { "Gains a Shield equal to {value}% of max HP every {value}s.": [2, 1], "Deals damage {value} times over {value}s.": [2, 1] });
this.match = matchTemplates;`, page);
  assert.equal(page.match("Gains a Shield equal to 10% of max HP every 18s.", 0), "Erhält alle 18 Sek. einen Schild in Höhe von 10 % der max. LP.");
  assert.equal(page.match("Deals damage 4 times over 9s.", 0), "Fügt in 9 Sek. 4-mal Schaden zu.");
  // the site's own texts stay the site's: no sentence of the game, or one with no more words than the site's
  assert.equal(page.match("Monday to Friday", 0), "Monday bis Friday");
  assert.equal(page.match("Deals double damage", 0), "Verursacht double damage");
  assert.equal(page.match("Level 5", 0), "Stufe 5");
});

test("format finds a text of the site that begins with a value", () => {
  const page = {};
  vm.runInNewContext(`const activeLocale = "ja"; const englishIndex = new Map([["Self", "self"]]);
const messageIds = new Map([["{count} hits", "hits"], ["Self", "self"]]);
const localized = new Map([["hits", "{count}ヒット"], ["self", "自身"]]);
const render = (message, values) => message.replace(/\\{(\\w+)\\}/gu, (whole, name) => values[name] ?? whole);
${functionSource("format")}
this.format = format;`, page);
  assert.equal(page.format("{count} hits", { count: 3 }), "3ヒット");
  assert.equal(page.format("Self"), "自身");
  assert.equal(page.format("{count} misses", { count: 2 }), "2 misses");
  assert.match(source, /messageIds\.set\(text, id\)/u);
});
