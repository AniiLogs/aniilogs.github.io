import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFile(new URL(`../public/explorer/${path}`, import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(await read("skill-tags.js"), context);
const T = context.window.AniilogsSkillTags;
const explorer = await read("app.js");
const list = await read("aniilog-list.js");
const page = await read("index.html");

const skill = (name, types, id = name) => ({ skill_id: id, name, combat: { category: "Physical", types } });
const hammer = { id: "a", skills: [skill("Jab", ["Melee"]), skill("Hammer", ["Control", "Pound"])], ultimates: [{ ultimate_id: "u", name: "Shatter", combat: { types: ["BREAK", "Buffs"] } }] };
const blade = { id: "b", skills: [skill("Blade", ["Abnormal Status", "Damage"]), skill("Bind", ["Control"])] };
const plain = { id: "c", skills: [{ skill_id: "x", name: "No combat data" }], traits: [{ name: "Trait", combat: { types: ["Control"] } }] };
const names = (list) => Array.from(list, (ability) => ability.name);

test("tags are the game's labels on skills and Ultimates, counted per Aniimo and listed A to Z", () => {
  const options = Array.from(T.options([hammer, blade, plain]), (option) => `${option.label}:${option.count}:${option.id}`);
  assert.deepEqual(options, [
    "Abnormal Status:1:abnormal-status", "BREAK:1:break", "Buffs:1:buffs", "Control:2:control", "Damage:1:damage",
    "Melee:1:melee", "Pound:1:pound",
  ]);
  assert.deepEqual(Array.from(T.options(null)), []);
});

test("no chosen tag matches every Aniimo; one tag matches those with a skill that has it", () => {
  assert.ok([hammer, blade, plain].every((entry) => T.matches(entry, new Set())));
  assert.deepEqual([hammer, blade, plain].map((entry) => T.matches(entry, new Set(["control"]))), [true, true, false]);
  assert.equal(T.matches(hammer, ["break"]), true, "an Ultimate's tags count");
  assert.equal(T.matches(plain, ["control"]), false, "traits are not skills");
});

test("several tags: on one skill by default, or across the Aniimo's skills", () => {
  assert.deepEqual(names(T.matchingSkills(hammer, ["control", "pound"])), ["Hammer"]);
  assert.equal(T.matches(blade, ["control", "abnormal-status"]), false);
  assert.equal(T.matches(blade, ["control", "abnormal-status"], "any"), true);
  assert.deepEqual(names(T.matchingSkills(blade, ["control", "abnormal-status"], "any")), ["Blade", "Bind"]);
  assert.equal(T.matches(blade, ["control", "pound"], "any"), false, "every chosen tag must be there");
  assert.deepEqual(names(T.matchingSkills(hammer, ["Abnormal Status"])), [], "labels and ids both work");
  assert.deepEqual(names(T.matchingSkills(blade, ["Abnormal Status"])), ["Blade"]);
});

test("the AniiLogs filter uses it: its own chips, cleared with the other filters, and a skill's tag filters by it", () => {
  assert.ok(page.indexOf("skill-tags.js") > 0 && page.indexOf("skill-tags.js") < page.indexOf("./app.js"));
  assert.match(list, /tags: window\.AniilogsSkillTags\.options\(/u);
  assert.match(list, /AniilogsSkillTags\.matchingSkills\(form, filters\.picked\.tag, filters\.picked\.across \? "any" : "same"\)/u);
  assert.match(explorer, /badge\.addEventListener\("click", \(\) => showAniimoWithSkillTag\(label\)\)/u);
  assert.match(explorer, /window\.AniilogsList\.showTag\(id, aniilogPageApi\);/u);
});

test("support skills are tagged by who they reach, in the Aniilog's data and the Team Builder's, once", async () => {
  const file = JSON.parse(await read("support-skills.json"));
  T.setSupport(file);
  const drift = { skill_id: "10600880", name: "Blooming Drift", combat: { types: ["Heal"] }, upgrade: { combat: { types: ["Heal"] } } };
  const breath = { ultimate_id: "11200370", combat: { types: ["Enhance"] } };
  const team = { id: 11200370, tags: ["Enhance"] };
  const other = { skill_id: "1", combat: { types: ["Melee"] } };
  T.addSupportTags([drift, breath, team, other]);
  T.addSupportTags([drift]);
  assert.deepEqual(Array.from(drift.combat.types), ["Heal", "Full Team Support"]);
  assert.deepEqual(Array.from(drift.upgrade.combat.types), ["Heal", "Full Team Support"]);
  assert.deepEqual([breath.combat.types, team.tags].map((tags) => tags[1]), ["Own Party Support", "Own Party Support"]);
  assert.deepEqual(other.combat.types, ["Melee"]);
  assert.match(T.note("Own Party Support"), /only your own Aniimo/u);
  assert.equal(T.note("Heal"), "");
  // Sugartini's Cream Heal reads as a heal for the party; it doesn't heal teammates
  assert.match(T.misleading(10301270), /Only heals your own Aniimo/u);
  assert.equal(T.misleading(10600880), "");
});

test("support-skills.json: each skill once, a known reach, and a note only where the description misleads", async () => {
  const { skills } = JSON.parse(await read("support-skills.json"));
  assert.equal(new Set(skills.map((skill) => skill.id)).size, skills.length);
  for (const skill of skills) {
    assert.ok(["team", "party"].includes(skill.reach), skill.name);
    assert.ok(["game", "files", "other list"].includes(skill.checked), skill.name);
    assert.ok(skill.misleading === undefined || skill.misleading.length > 10, skill.name);
  }
});
