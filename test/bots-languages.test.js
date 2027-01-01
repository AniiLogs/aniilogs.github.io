// The Interlink bots in every language of the game, and the ways aLogs up to 0.1.52 read their Japanese names: the one bot
// rule (src/bots.js) in JavaScript and in SQL. The players here are made up.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { botName, botSql, botsOf, realPlayersOf, slotIsBot } from "../src/bots.js";

const CALLED = {
  en: ["Mario", "Flora", "Leonard", "Tammy"], ja: ["マリオ", "フルーラ", "レナード", "タイミ"], ko: ["마리오", "플로라", "레너드", "태미"], ru: ["Марио", "Флора", "Леонард", "Тэмми"],
  th: ["มาริโอ", "ฟลอร่า", "เลนเนิร์ด", "แทมมี่"], "zh-CN": ["马里奥", "芙洛拉", "伦纳德", "苔米"], "zh-TW": ["馬里奧", "芙洛拉", "倫納德", "苔米"],
};
const me = { name: "Aster", self: true, cp: 4100 };
const run = (...names) => [me, ...names.map((name, index) => ({ slot: index + 1, ...(typeof name === "string" ? { name, cp: null } : name) }))];
const real = (...names) => realPlayersOf(run(...names), run(...names));

test("a player alone with the game's bots is a Solo in every language; a person with such a name stays a person", () => {
  for (const [language, names] of Object.entries(CALLED)) {
    assert.equal(real(names[0], names[1], names[2]), 1, language);
    assert.equal(real(names[3], "Briar", names[1]), 2, language);
    for (const name of names) {
      assert.ok(slotIsBot({ name }), name);
      for (const sign of [{ cp: 3000 }, { uid: "303000000001" }, { self: true }, { confirmed: true }]) assert.ok(!slotIsBot({ name, ...sign }), name);
      assert.ok(!slotIsBot({ name }, [{ name, cp: 3000 }]), "its Party card has a CP");
    }
  }
  for (const name of ["Marion", "Mario21", "Floral", "マリオネット", "マリオさん", "フルーラ姫様", "レナ", "ミオ", "플로라진", "타미", "Flora 2", "", null, 7]) assert.ok(!slotIsBot({ name }), String(name));
  assert.equal(real("Briar", "Cobalt", "Dorian"), null);
});

test("the headset sign read as a letter, and ミ read as 三: the bots they are, shown as the game calls them", () => {
  const read = ["フルーラ闪", "レナード闪", "タイ三闪", "タイ三", "タイ三日", "マリオ闷", "♡レナード日", "♡タイ三汉", "レナードタ", "マリオー", "マリオ 日"];
  for (const name of read) assert.ok(slotIsBot({ name }), name);
  assert.deepEqual(read.map(botName), ["フルーラ", "レナード", "タイミ", "タイミ", "タイミ", "マリオ", "レナード", "タイミ", "レナード", "マリオ", "マリオ"]);
  const solo = run("夕自", "マリオ", "フルーラ闪");
  assert.deepEqual(botsOf(solo, solo).map((bot) => bot.name), ["タイミ", "マリオ", "フルーラ"]);
  assert.equal(botName("Briar"), "Briar");
});

test("a scrap of a name is a bot only beside two that are for sure", () => {
  for (const name of ["タイ", "タ", "夕", "夕自", "夕往", "タE", "夛 孑 ミ", "自", "+ㅡㅏ"]) {
    assert.equal(real(name, "マリオ", "レナード"), 1, name);
    assert.equal(real(name, "マリオ", "Briar"), 3, name);
    assert.equal(real(name, "Briar", "Cobalt"), null, name);
    assert.equal(real({ name, cp: 2500 }, "マリオ", "レナード"), 2, `${name} with a CP`);
    assert.ok(!slotIsBot({ name }), "nothing says who else was there");
  }
});

test("the boards' SQL says the same", () => {
  const db = new DatabaseSync(":memory:");
  const names = [...Object.values(CALLED).flat(), "ФЛОРА", "марио", "MARIO", "フルーラ闪", "♡タイ三汉", "マリオ 日", "タイ", "夕自", "タE", "+ㅡㅏ", "Briar", "Mario21", "マリオネット", "タイタン"];
  const signs = [{}, { cp: 3000 }, { uid: "303000000001" }, { self: true }, { confirmed: true }];
  const others = [["マリオ", "レナード"], ["Флора", "Mario"], ["マリオ", "Briar"], ["Briar", "Cobalt"], [{ name: "マリオ", cp: 9 }, "レナード"]];
  const query = db.prepare(`SELECT ${botSql("pl", "c")} AS bot FROM (SELECT ? AS players_json, ? AS extra_json) c, json_each(c.players_json) pl WHERE pl.key = 1`);
  let bots = 0;
  for (const name of names) for (const sign of signs) for (const [one, two] of others) for (const inParty of [true, false]) {
    if (one.cp && botName(one.name) === botName(name)) continue;   // (no run has one name on two cards, once with a CP)
    const slot = { name, ...sign };
    const party = run(inParty ? { name, ...(sign.cp ? { cp: sign.cp } : {}) } : "Dorian", one, two);
    const says = Boolean(query.get(JSON.stringify([me, slot]), JSON.stringify({ lineup: party })).bot);
    assert.equal(says, slotIsBot(slot, party), JSON.stringify([slot, party]));
    bots += says;
  }
  assert.ok(bots > 200, `${bots}`);
});
