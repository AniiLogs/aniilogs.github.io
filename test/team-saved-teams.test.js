// Saved teams exist only in the player's browser: nothing can bring them back. These tests open the Team Builder's own
// code with made-up old stores and hold what it has in memory and what it writes back, value by value. Only the two
// drawing functions are left out, so another view on the same store can keep these tests as they are.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../public/explorer/${file}`, import.meta.url), "utf8");
const TEAMS = "aniilogs:team-builder:v1";
const VIEW = "aniilogs:team-builder:view:v1";
const BONUSES = "aniilogs:team-bonuses:v1";
const LEGENDARY = "aniilogs:held-items:legendary-only";
const OLD = "2026-10-01T08:00:00.000Z";
const NOW = "2026-12-30T10:00:00.000Z";
const LATER = "2026-12-31T11:00:00.000Z";

// The page's inner functions and values, handed out just before its last line; the view is not drawn.
const EXPORTS = "  window.AniilogsTeamBuilder = Object.freeze(";
const source = read("team-builder.js");
assert.equal(source.split(EXPORTS).length, 2, "the line that hands out AniilogsTeamBuilder is there once");
const pageCode = source.replace(EXPORTS, `
  renderSidebar = () => {};
  renderPanel = () => {};
  window.inside = { memory: () => ({ store, model, viewState, status }), createLoadout, switchLoadout, renameLoadout, deleteLoadout,
    selectMode, goToPage, openTypes, swapWithReserve, removeFromTeam, addToTeam, renderDuelPage, dropLookedAt };
${EXPORTS}`);

// Two made-up Aniimo with the same shape of skills: two or three to pick, a Core skill, an Ultimate.
const skills = (id, count) => [...Array.from({ length: count }, (_, index) => ({ id: id * 10 + index + 1, type: "skill", name: `Skill ${index + 1}` })),
  { id: id * 10 + 8, type: "skill", name: "Core", core: true, upgrade: { id: id * 10 + 88, name: "Core" } },
  { id: id * 10 + 9, type: "ultimate", name: "Ultimate" }];
const tiers = [{ item_id: 7001, quality: 3 }, { item_id: 7002, quality: 4 }, { item_id: 7003, quality: 5 }];
const teamData = () => ({
  buffs: {},
  forms: {
    11: { name: "Testling", skills: skills(11, 3), traits: [], recommended: { held_items: [{ name: "Test Feather", tiers }] } },
    22: { name: "Mockling", skills: skills(22, 2), traits: [] },
  },
  held_item_catalog: Object.fromEntries([[7001, 3], [7002, 4], [7003, 5]].map(([id, quality]) => [id, { name: "Test Feather", quality, stats: [] }])),
  held_item_levels: Object.fromEntries(Array.from({ length: 16 }, (_, level) => [level, { qualities: [3, 4, 5].filter((quality) => level <= (quality - 2) * 5) }])),
  bonuses: { groups: [{ id: "atk", kind: "talent", name: { text: "Test talent" }, choices: [{ id: "atk-1", effects: [{ key: "atk_p", value: 0.1 }] }] }] },
});
const aniilog = { entries: [{ form_id: 11, name: "Testling" }, { form_id: 22, name: "Mockling" }] };

// The page as a browser with this storage opens it. Each call is a new visit. columns: in the layout of team-columns.js,
// which is left out here like all drawing, else in the one from before (layout=old); `parts` is what that view calls. `hear` passes on an event of the window.
function open(storage, { now = NOW, search = "?view=team", columns = false, css } = {}) {
  const node = () => ({ append() {}, addEventListener() {}, setAttribute() {} });
  const location = new URL(`https://site.test/explorer/${search}`);
  const heard = {};
  const go = (state, title, url) => { location.href = String(url); };
  let ids = 0;
  const window = {
    location,
    history: { state: null, replaceState: go, pushState: go },
    localStorage: {
      getItem: (key) => storage[key] ?? null,
      setItem: (key, value) => { storage[key] = String(value); },
    },
    sessionStorage: { getItem: () => (columns ? null : "old"), setItem() {} },
    crypto: { randomUUID: () => `new-${now.slice(8, 10)}-${ids += 1}` },
    addEventListener: (type, listener) => { (heard[type] ||= []).push(listener); },
    confirm: () => true,
    ...(columns && { AniilogsTeamColumns: { isWhole: () => true, render() {}, leave() {}, closeSheet() {}, at: () => null } }),
    AniilogsDuel: { render: (options) => options },
    ...(css && { CSS: css }),
  };
  const Clock = class extends Date { constructor(...values) { super(...(values.length ? values : [now])); } };
  const run = (code) => new Function("window", "document", "fetch", "Date", code)(window, { createElement: node, getElementById: () => ({ content: { children: [] } }) }, async () => ({ ok: true, json: async () => teamData() }), Clock);
  [read("held-item-picker.js"), read("holo-sim.js"), read("bonuses.js"), pageCode].forEach(run);
  const show = () => window.AniilogsTeamBuilder.show({ sidebar: node(), panel: node(), dataUrl: "", contentUrl: String, loadAniilog: async () => aniilog });
  const hear = (type, event) => heard[type]?.forEach((listener) => listener(event));
  return { ...window.inside, parts: window.AniilogsTeamParts, hear, window, show, written: () => JSON.parse(storage[TEAMS]) };
}

const none = () => ({ formId: "", activeSkills: ["", ""] });
const five = (...members) => [...members, ...Array.from({ length: 5 - members.length }, none)];
// A team as the page has written it since December 2026, with nothing but these members.
const model = (mode, members = [], more = {}) => ({ mode, mainFirst: true, activeSlot: 0, members: five(...members), scenario: {}, sim: null, ...more });
// One that was never changed: "sim" is only there from the next save on. Both mean the same.
const untouched = () => { const { sim, ...rest } = model("standard"); return rest; };
const team = (id, value, more = {}) => ({ id, name: `Team ${id}`, createdAt: OLD, updatedAt: OLD, model: value, ...more });
const saved = (loadouts, activeId = loadouts[0].id) => ({ version: 1, activeId, loadouts });

// Opens a store, compares memory and storage with what is expected, and opens it a second time a day later.
// Opening alone gives the active team a new updatedAt: that is today's behaviour, the date means "last opened".
async function opens(stored, expected) {
  const storage = stored === undefined ? {} : { [TEAMS]: typeof stored === "string" ? stored : JSON.stringify(stored) };
  const before = storage[TEAMS];
  const dated = (now) => ({ ...expected, loadouts: expected.loadouts.map((entry) => (entry.id === expected.activeId ? { ...entry, updatedAt: now } : entry)) });
  const page = open(storage);
  assert.equal(storage[TEAMS], before, "nothing is written before the page is shown");
  await page.show();
  assert.deepEqual(page.written(), dated(NOW));
  assert.deepEqual(page.memory().store, dated(NOW));
  assert.equal(page.memory().model, page.memory().store.loadouts.find((entry) => entry.id === expected.activeId).model);
  const again = open(storage, { now: LATER });
  await again.show();
  assert.deepEqual(again.written(), dated(LATER), "the second visit changes nothing");
  assert.deepEqual(Object.keys(storage), [TEAMS], "no other key is written");
  return again;
}

test("a team of every mode, the three PvP ones too, stays in its mode with its Aniimo", async () => {
  const members = [{ formId: "11", activeSkills: ["111", "112"] }, { formId: "22", activeSkills: ["221", ""] }];
  const modes = ["standard", "interlink", "holosim", "eggheist", "pvpfair", "pvpunfair", "eggheistpvp"];
  const store = saved(modes.map((mode) => team(mode, model(mode, members))));
  await opens(store, store);
  for (const mode of modes) await opens({ ...store, activeId: mode }, { ...store, activeId: mode });
});

test("older saves: \"coop\" is Interlink, an unknown mode Standard, and Egg Heist's main moves from slot 2 to slot 1", async () => {
  const a = { formId: "11", activeSkills: ["111", ""], level: 50 };
  const b = { formId: "22", activeSkills: ["221", "222"], level: 60 };
  const before = (mode) => ({ mode, activeSlot: 1, members: [a, b], scenario: {} });
  await opens(saved([team("coop", before("coop")), team("odd", before("raid")), team("egg", before("eggheist")), team("eggpvp", before("eggheistpvp"))]), saved([
    team("coop", model("interlink", [a, b], { activeSlot: 1 })), team("odd", model("standard", [a, b], { activeSlot: 1 })),
    team("egg", model("eggheist", [b, a])), team("eggpvp", model("eggheistpvp", [b, a]))]));
});

test("an Aniimo with every field set keeps every value", async () => {
  const member = {
    formId: "11", activeSkills: ["113", "111"], level: 64,
    potential: { HP: 0, ATK: 20, "P.DEF": 7, REGEN: 12, "M.DEF": 1, BREAK: 19 },
    starUp: { stage: 4, level: 3 }, heldItem: { itemId: "7003", level: 11, timed: true }, personality: ["E", "S", "T", "J"],
    perfect: true, formResearch: ["11", "22"], coreUpgraded: true, formsCaught: 5, prismanaCaught: 2,
  };
  const sim = { gizmos: { 301: 2 }, talents: { 401: 3 }, timed: true };
  const store = saved([team("full", model("holosim", [member, none(), none(), none(), { ...member, level: 1 }],
    { activeSlot: 4, scenario: { "11:buff:5": true, "22:buff:6": false }, sim }))]);
  const page = await opens(store, store);
  // The 1v1 gets the same build.
  const duel = page.renderDuelPage();
  const { formId, activeSkills, ...build } = member;
  assert.deepEqual(duel.members, ["11", "11"]);
  // One build per form: with the same Aniimo twice the later slot's counts there.
  assert.deepEqual(duel.memberStats, { 11: { ...build, level: 1 } });
});

test("missing, null and unknown values: what is unset stays unset, nothing is filled in", async () => {
  const members = [
    { formId: 11 },
    { formId: "22", activeSkills: null, level: null, potential: null, starUp: null, personality: null, perfect: null, formResearch: null,
      coreUpgraded: null, formsCaught: null, prismanaCaught: null, talentPlan: "unknown field" },
    { formId: "11", activeSkills: ["111"], level: "", potential: "", starUp: { stage: 0, level: 2 }, personality: "ESTJ", perfect: 1, coreUpgraded: "yes" },
    { formId: "22", level: "64.6", potential: "12", starUp: { stage: "2" }, personality: ["E", "X", "s", "S", "T", "J", "P"], formResearch: [11, "x", "22"] },
  ];
  await opens(saved([team("gaps", { mode: "standard", mainFirst: true, members, scenario: null, note: "unknown field" }, { colour: "unknown field" })]),
    // Fields the page doesn't know are gone after one visit: a new one needs its own key, or this page has to learn it first.
    saved([team("gaps", model("standard", [
      { formId: "11", activeSkills: ["", ""] },
      { formId: "22", activeSkills: ["", ""] },
      { formId: "11", activeSkills: ["111", ""] },
      { formId: "22", activeSkills: ["", ""], level: 65, potential: 12, starUp: { stage: 2, level: 0 }, personality: ["E", "S", "T", "J"], formResearch: ["11", "22"] },
    ]))]));
});

test("values out of range: potential and catches per stat are cut, level, Star-Up and one number for all stats are not", async () => {
  await opens(saved([team("odd", model("standard", [
    { formId: "11", level: 999, potential: { HP: 45, ATK: -3, "P.DEF": "8", LUCK: 5, BREAK: "x" }, starUp: { stage: 9, level: 40 }, formsCaught: 500, prismanaCaught: -1 },
    // An empty count is not "unset": it becomes 1 form and 0 Prismana forms.
    { formId: "22", level: -4, potential: 45, starUp: { stage: 1, level: -2 }, formsCaught: "", prismanaCaught: "" },
  ]))]), saved([team("odd", model("standard", [
    { formId: "11", activeSkills: ["", ""], level: 999, potential: { HP: 20, ATK: 0, "P.DEF": 8 }, starUp: { stage: 9, level: 40 }, formsCaught: 99, prismanaCaught: 0 },
    { formId: "22", activeSkills: ["", ""], level: -4, potential: 45, starUp: { stage: 1, level: 0 }, formsCaught: 1, prismanaCaught: 0 },
  ]))]));
});

test("held items: none picked on purpose, not picked yet, Rare and Epic, levels an item can't have", async () => {
  const cases = [
    // [saved, saved again, what the build uses]
    [undefined, undefined, { itemId: "7003", level: 15 }],               // not picked: the default, never written
    [null, null, null],                                                 // "No held item"
    [{ itemId: "7001", level: 3 }, { itemId: "7001", level: 3 }, { itemId: "7001", level: 3 }],
    [{ itemId: "7001", level: 9 }, { itemId: "7001", level: 9 }, { itemId: "7001", level: 5 }],  // Rare ends at 5: the store keeps the 9
    [{ itemId: "7002", level: 7.4 }, { itemId: "7002", level: 7 }, { itemId: "7002", level: 7 }],
    [{ itemId: "7002", level: -2 }, { itemId: "7002", level: 0 }, { itemId: "7002", level: 0 }],
    [{ itemId: 7002 }, { itemId: "7002" }, { itemId: "7002", level: 10 }],                       // no level: the top one
    [{ itemId: "7003", level: "", timed: 1 }, { itemId: "7003" }, { itemId: "7003", level: 15 }],
    [{ itemId: "9999", level: 4 }, { itemId: "9999", level: 4 }, null],                          // unknown item: kept, counts as none
    [{}, undefined, { itemId: "7003", level: 15 }],
    [{ itemId: null }, undefined, { itemId: "7003", level: 15 }],
  ];
  for (const [before, after, used] of cases) {
    const member = (heldItem) => ({ formId: "11", activeSkills: ["", ""], ...(heldItem === undefined ? {} : { heldItem }) });
    const page = await opens(saved([team("items", model("standard", [member(before)]))]), saved([team("items", model("standard", [member(after)]))]));
    assert.deepEqual(page.renderDuelPage().memberStats[11].heldItem, used, JSON.stringify(before));
  }
});

test("Star-Up: each stage with a level inside it is kept", async () => {
  for (let stage = 1; stage <= 6; stage += 1) {
    const store = saved([team("star", model("standard", Array.from({ length: 4 }, (_, level) => ({ formId: "11", activeSkills: ["", ""], starUp: { stage, level: Math.min(level * 2, stage) } }))))]);
    await opens(store, store);
  }
});

test("a fifth Aniimo in a four-place mode stays in the store; the open slot moves to the fourth; more than five are cut", async () => {
  const member = (level) => ({ formId: level % 2 ? "11" : "22", activeSkills: ["", ""], level });
  const members = [1, 2, 3, 4, 5].map(member);
  await opens(saved([team("five", model("interlink", members, { activeSlot: 4 })), team("sim", model("holosim", members, { activeSlot: 4 }))]),
    saved([team("five", model("interlink", members, { activeSlot: 3 })), team("sim", model("holosim", members, { activeSlot: 4 }))]));
  await opens(saved([team("six", { ...model("holosim"), members: [...members, member(6)] })]), saved([team("six", model("holosim", members))]));
});

test("the same form in several slots: both stay, each with its own build", async () => {
  const store = saved([team("twins", model("standard", [{ formId: "11", activeSkills: ["111", "112"], level: 70 }, { formId: "11", activeSkills: ["113", ""], level: 40 }]))]);
  await opens(store, store);
});

test("skills and forms the data doesn't have: only the open team is cleaned, the others keep them until they are opened", async () => {
  const members = [
    { formId: "11", activeSkills: ["118", "111"] },                     // the Core skill has its own place
    { formId: "11", activeSkills: ["112", "112"] },                     // the same skill twice
    { formId: "22", activeSkills: ["111", "221"], coreUpgraded: true },  // another Aniimo's skill
    { formId: "99", activeSkills: ["991", "992"], level: 55 },          // no such form
  ];
  // Looks like a fault: a form that is missing from the data once (an old copy of the file) is gone for good as soon as
  // its team is open, while its level stays behind on the empty slot.
  const cleaned = [{ formId: "11", activeSkills: ["", "111"], corePlace: 0 },   // the Core skill's place is kept
    { formId: "11", activeSkills: ["112", ""] },
    { formId: "22", activeSkills: ["", "221"], coreUpgraded: true }, { formId: "", activeSkills: ["", ""], level: 55 }];
  const page = await opens(saved([team("open", model("standard", members)), team("shut", model("standard", members))]),
    saved([team("open", model("standard", cleaned)), team("shut", model("standard", members))]));
  page.switchLoadout("shut");
  assert.deepEqual(page.memory().model.members.slice(0, 4), cleaned);
  page.selectMode("standard");   // the next change writes it
  assert.deepEqual(page.written().loadouts[1].model.members.slice(0, 4), cleaned);
});

test("50 teams all stay and no 51st can be made; a store with more is cut to its first 50", async () => {
  const teams = Array.from({ length: 53 }, (_, index) => team(`t${index}`, model("standard", [{ formId: "11", activeSkills: ["", ""], level: index + 1 }])));
  const fifty = saved(teams.slice(0, 50), "t49");
  const page = await opens(fifty, fifty);
  assert.throws(() => page.createLoadout("One more"), /You can save up to 50 teams in this browser\./u);
  assert.equal(page.written().loadouts.length, 50);
  await opens(saved(teams, "t52"), saved(teams.slice(0, 50)));
});

test("no store, an empty one and a damaged one open with one empty team", async () => {
  // Looks like a fault: a damaged store is written over at once, no copy of it is kept.
  for (const stored of [undefined, "", "null", "{}", "[]", "7", "{\"version\":1,\"loadouts\":[", JSON.stringify({ version: 1, activeId: "x", loadouts: [] }), JSON.stringify({ loadouts: "x" })]) {
    const storage = stored === undefined ? {} : { [TEAMS]: stored };
    await open(storage).show();
    const id = JSON.parse(storage[TEAMS]).activeId;
    assert.match(id, /^new-30-\d+$/u, String(stored));
    const expected = saved([team(id, model("standard"), { name: "Team 1", createdAt: NOW })]);
    await opens(storage[TEAMS], expected);
  }
});

test("damaged teams in a good store: each still opens, with a name, an id and dates; the good one is untouched", async () => {
  const good = team("good", model("interlink", [{ formId: "22", activeSkills: ["222", ""] }]));
  const storage = { [TEAMS]: JSON.stringify({ activeId: "gone", loadouts: [good, null, { id: 7, name: "  Two \n words  ", model: [] }, { name: "x".repeat(90), model: { members: "x" }, createdAt: OLD }] }) };
  await open(storage).show();
  const written = JSON.parse(storage[TEAMS]);
  const [first, empty, number, long] = written.loadouts;
  assert.equal(written.activeId, "good", "an active id that doesn't exist: the first team is open");
  assert.deepEqual(first, { ...good, updatedAt: NOW });
  assert.deepEqual(empty, team(empty.id, untouched(), { name: "Team 2", createdAt: NOW, updatedAt: NOW }));
  assert.match(empty.id, /^new-/u);
  assert.deepEqual(number, team("7", untouched(), { name: "Two words", createdAt: NOW, updatedAt: NOW }));
  assert.deepEqual(long, team(long.id, model("standard"), { name: "x".repeat(80), createdAt: OLD, updatedAt: OLD }));
  written.loadouts.forEach((entry) => { entry.model.sim = null; });
  await opens(storage[TEAMS], written);
});

test("changing the mode, swapping the reserve, removing and adding: only what was asked changes", async () => {
  const member = (formId, level) => ({ formId, activeSkills: [`${formId}1`, ""], level });
  const members = [member("11", 1), member("22", 2), member("11", 3), member("22", 4), member("11", 5)];
  const other = team("other", model("pvpfair", members));
  const storage = { [TEAMS]: JSON.stringify(saved([team("mine", model("holosim", members, { activeSlot: 4, sim: { gizmos: { 301: 1 }, talents: {}, timed: false } })), other])) };
  const page = open(storage);
  await page.show();
  const mine = () => page.written().loadouts[0].model;
  for (const mode of ["eggheist", "pvpfair", "eggheistpvp", "interlink", "pvpunfair", "standard", "holosim"]) {
    page.selectMode(mode);
    assert.deepEqual(mine(), model(mode, members, { activeSlot: 3, sim: { gizmos: { 301: 1 }, talents: {}, timed: false } }), "the fifth Aniimo and the Gizmos wait in the store");
  }
  page.swapWithReserve(1);
  assert.deepEqual(mine().members, [members[0], members[4], members[2], members[3], members[1]]);
  page.removeFromTeam(0);
  assert.deepEqual(mine().members[0], none());
  page.addToTeam("22");
  assert.deepEqual(mine().members, [{ formId: "22", activeSkills: ["", ""] }, members[4], members[2], members[3], members[1]]);
  assert.deepEqual(page.written().loadouts[1], other);
});

test("new, renamed, switched and deleted teams", async () => {
  const storage = { [TEAMS]: JSON.stringify(saved([team("a", model("standard"), { name: "Alpha" }), team("b", model("interlink"), { name: "Beta" })])) };
  const page = open(storage);
  await page.show();
  assert.equal(page.createLoadout("alpha").name, "alpha 2", "a name is there once, whatever its capitals");
  assert.equal(page.written().activeId, "new-30-1");
  page.renameLoadout("b", "ALPHA");
  assert.equal(page.memory().status, "A team named ALPHA already exists.");
  page.renameLoadout("b", " Gamma  team ");
  page.renameLoadout("a", "");
  assert.deepEqual(page.written().loadouts.map((entry) => entry.name), ["Alpha", "Gamma team", "alpha 2"]);
  page.deleteLoadout();
  assert.deepEqual(page.written().loadouts.map((entry) => entry.id), ["a", "b"]);
  assert.equal(page.written().activeId, "a");
  page.window.confirm = () => false;
  page.deleteLoadout();
  assert.equal(page.written().loadouts.length, 2, "\"Cancel\" keeps the team");
  page.window.confirm = () => true;
  page.deleteLoadout();
  page.deleteLoadout();
  const [last] = page.written().loadouts;
  assert.deepEqual([page.written().loadouts.length, last.name, last.model], [1, "Team 1", untouched()], "the last one leaves an empty team");
});

test("two tabs in the old layout: the one that writes last wins", async () => {
  // A known fault: the store is read once when the page loads, so a team made in another tab is lost.
  const storage = {};
  const [one, two] = [open(storage), open(storage)];
  await one.show();
  await two.show();
  two.createLoadout("Made in the second tab");
  assert.equal(two.written().loadouts.length, 2);
  one.selectMode("interlink");
  assert.equal(one.written().loadouts.length, 1);
});

test("two tabs in the columns view: each goes on from what the other saved", async () => {
  const storage = {};
  const [one, two] = [open(storage, { columns: true }), open(storage, { columns: true })];
  await one.show();
  await two.show();
  two.parts.newTeam("Made in the second tab", { mode: "holosim" });
  one.hear("storage", { key: "something else", newValue: "{}" });
  assert.equal(one.memory().store.loadouts.length, 1);
  one.hear("storage", { key: TEAMS, newValue: storage[TEAMS] });
  assert.equal(one.memory().store.loadouts.length, 2);
  assert.equal(one.memory().model.mode, "standard", "the own team stays open");
  one.parts.changeTeam((team) => { team.members[0] = { formId: "11", activeSkills: ["111", ""] }; });
  assert.deepEqual(one.written().loadouts.map((entry) => entry.name), [one.memory().store.loadouts[0].name, "Made in the second tab"]);
  two.hear("storage", { key: TEAMS, newValue: storage[TEAMS] });
  assert.equal(two.memory().model.mode, "holosim");
  // the team that is open here was deleted there
  two.parts.takeOutTeam(one.memory().store.activeId);
  one.hear("storage", { key: TEAMS, newValue: storage[TEAMS] });
  assert.equal(one.memory().model.mode, "holosim");
  assert.equal(one.memory().model, one.memory().store.loadouts[0].model);
});

test("a browser that refuses to save: the page still works for this visit", async () => {
  const page = open({});
  await page.show();
  assert.equal(page.parts.isSaved, true);
  const { setItem } = page.window.localStorage;
  page.window.localStorage.setItem = () => { throw new Error("full"); };
  page.addToTeam("11");
  assert.equal(page.memory().model.members[0].formId, "11");
  assert.equal(page.parts.isSaved, false);
  page.window.localStorage.setItem = setItem;
  page.addToTeam("22");
  assert.equal(page.parts.isSaved, true);
});

// ---- The columns view: a mode opens its own teams, and what is taken out comes back

const people = (...ids) => ids.map((formId) => ({ formId, activeSkills: [`${formId}1`, ""] }));
const names = (page) => page.memory().store.loadouts.map((entry) => entry.id);
const openIn = async (loadouts, activeId) => {
  const page = open({ [TEAMS]: JSON.stringify(saved(loadouts, activeId)) }, { columns: true });
  await page.show();
  return page;
};

test("a mode opens the team last open in it; one that was only looked at leaves nothing behind", async () => {
  const page = await openIn([team("a", model("standard", people("11"))), team("b", model("interlink", people("11"))), team("c", model("interlink", people("22")))], "c");
  assert.equal(page.parts.openMode("standard"), true);
  assert.equal(page.parts.openMode("interlink"), true);
  assert.equal(page.memory().store.activeId, "c");
  page.parts.openTeam("b");
  page.parts.openMode("standard");
  page.parts.openMode("interlink");
  assert.equal(page.memory().store.activeId, "b");
  page.parts.openMode("holosim", "Holo-Sim team");
  assert.equal(page.memory().store.loadouts.length, 4);
  assert.equal(page.parts.openMode("no such mode"), false);
  page.parts.openMode("standard");
  assert.deepEqual(names(page), ["a", "b", "c"]);
});

test("gender and Egg Heist gear are kept; what is neither goes", async () => {
  const gear = [{ id: 5030016, chips: [5030321, 0, 5030603], main: 1 }, null];
  const page = await openIn([team("a", model("eggheist", [{ ...people("11")[0], gender: "f" }, { ...people("22")[0], gender: "both" }], { gear }))]);
  assert.deepEqual(page.memory().model.members.slice(0, 2).map((member) => member.gender), ["f", undefined]);
  assert.deepEqual(page.memory().model.gear, gear);
  page.parts.swapSlots(0, 1);
  assert.deepEqual(page.memory().model.members.slice(0, 2).map((member) => member.gender), [undefined, "f"]);
  for (const [odd, kept] of [["x", undefined], [[null, null], undefined], [[{ id: "nobody" }], undefined], [[{ id: "5030101", chips: "x", main: {} }], [{ id: 5030101, chips: [], main: 0 }, null]]]) {
    assert.deepEqual((await openIn([team("a", model("eggheist", people("11"), { gear: odd }))])).memory().model.gear, kept);
  }
});

test("a team made by looking at a mode stays once something is in it: an Aniimo, Gizmos, talents, gear or a name", async () => {
  const fill = {
    aniimo: (page) => page.parts.changeTeam((team_) => { [team_.members[1]] = people("22"); }),
    gizmos: (page) => page.parts.changeTeam((team_) => { team_.sim = { gizmos: { 301: 2 }, talents: {}, timed: false }; }),
    talents: (page) => page.parts.changeTeam((team_) => { team_.talents = { 5: 1 }; }),
    gear: (page) => page.parts.changeTeam((team_) => { team_.gear = [null, { id: 5030101, chips: [], main: 0 }]; }),
    name: (page) => page.parts.renameLoadout(page.memory().store.activeId, "Mine"),
  };
  for (const [what, change] of Object.entries(fill)) {
    const page = await openIn([team("a", model("standard", people("11")))]);
    page.parts.openMode(what === "gizmos" ? "holosim" : "eggheist");
    change(page);
    page.parts.openMode("standard");
    assert.equal(page.memory().store.loadouts.length, 2, what);
  }
});

test("a team taken out comes back at its place, as it was", async () => {
  const all = [team("a", model("standard", people("11"))), team("b", model("interlink", people("11", "22"))), team("c", model("interlink", people("22")))];
  for (const [open_, out, now] of [["b", "b", "c"], ["a", "b", "a"], ["a", "c", "a"]]) {
    const page = await openIn(all, open_);
    const before = structuredClone(page.memory().store.loadouts.find((entry) => entry.id === out));
    const back = page.parts.takeOutTeam(out);
    assert.equal(names(page).includes(out), false);
    assert.equal(page.memory().store.activeId, now);
    assert.equal(back(), true);
    assert.deepEqual(names(page), ["a", "b", "c"]);
    assert.equal(page.memory().store.activeId, open_);
    assert.deepEqual(page.memory().store.loadouts.find((entry) => entry.id === out).model, before.model);
    assert.deepEqual(page.written(), page.memory().store);
  }
  assert.equal((await openIn(all)).parts.takeOutTeam("nobody"), null);
});

test("the only team of a mode is taken out: an empty one stands in, with talents and gear, and goes when it comes back", async () => {
  const gear = [{ id: 5030001, chips: [], main: 0 }, null];
  const egg = model("eggheist", people("11"), { talents: { 5: 3 }, gear });
  const page = await openIn([team("a", model("standard", people("11"))), team("egg", egg)], "egg");
  const back = page.parts.takeOutTeam("egg");
  assert.equal(page.memory().model.mode, "eggheist");
  assert.deepEqual(page.memory().model.talents, { 5: 3 });
  assert.deepEqual(page.memory().model.gear, gear);
  assert.ok(page.memory().model.members.every((member) => !member.formId));
  assert.equal(back(), true);
  assert.deepEqual(names(page), ["a", "egg"]);
  assert.equal(page.memory().model.members[0].formId, "11");
});

test("with 50 teams: no new one, and Undo of a deletion still works", async () => {
  const many = Array.from({ length: 49 }, (_, index) => team(`t${index}`, model("standard", people("11"))));
  const page = await openIn([...many, team("sim", model("holosim", people("22")))], "sim");
  assert.equal(page.parts.newTeam("One more", { mode: "standard" }), false);
  assert.equal(page.parts.openMode("interlink"), false);
  assert.equal(page.parts.takeStatus(), "You can save up to 50 teams in this browser.");
  const back = page.parts.takeOutTeam("sim");
  assert.equal(page.memory().store.loadouts.length, 50, "the empty one stands in");
  assert.equal(back(), true);
  assert.equal(page.memory().store.loadouts.length, 50);
  assert.equal(names(page).at(-1), "sim");
  // filled up in between: it can't come back
  const again = page.parts.takeOutTeam("t3");
  assert.equal(page.parts.newTeam("Another", { mode: "standard" }), true);
  assert.equal(again(), false);
  assert.equal(page.memory().store.loadouts.length, 50);
});

test("a new Egg Heist team goes on with the player's talents and gear", async () => {
  const gear = [{ id: 5030001, chips: [], main: 0 }, null];
  const page = await openIn([team("egg", model("eggheist", people("11"), { talents: { 5: 3 }, gear })), team("a", model("standard"))], "a");
  page.parts.newTeam("Second", { mode: "eggheist" });
  assert.deepEqual(page.memory().model.talents, { 5: 3 });
  assert.deepEqual(page.memory().model.gear, gear);
  page.parts.newTeam("Third", { mode: "standard" });
  assert.equal(page.memory().model.talents, undefined);
  assert.equal(page.memory().model.gear, undefined);
});

test("two places trade their Aniimo with their builds and the effects switched on for them", async () => {
  const [a, b] = [{ ...people("11")[0], level: 40, corePlace: 1 }, { ...people("22")[0], level: 50, corePlace: -1 }];
  const page = await openIn([team("a", model("standard", [a, b], { scenario: { "0:Active:111:5:on": true, "1:Trait:trait:6:on": false, "2:Active:1:1:on": true } }))]);
  page.parts.swapSlots(0, 1);
  const { members, scenario } = page.memory().model;
  assert.deepEqual(members.slice(0, 2).map(({ formId, level, corePlace }) => [formId, level, corePlace]), [["22", 50, -1], ["11", 40, 1]]);
  assert.deepEqual(scenario, { "1:Active:111:5:on": true, "0:Trait:trait:6:on": false, "2:Active:1:1:on": true });
});

test("Undo puts a copy of the team back", async () => {
  const page = await openIn([team("a", model("standard", people("11", "22")))]);
  const before = structuredClone(page.memory().model);
  page.parts.changeTeam((team_) => { team_.members[1] = none(); });
  page.parts.replaceTeam(before);
  assert.deepEqual(page.memory().model, before);
  assert.deepEqual(page.written().loadouts[0].model, before);
});

const viewDefaults = { page: "team", types: [], memberTab: "build", lastPve: "", lastPvp: "", matchupMode: "pve", typesTab: "matchups",
  compare: { kind: "aniimo", a: "", b: "", teamA: "", teamB: "" } };

test("the view's key: what it remembers comes back, odd values become the defaults", async () => {
  const full = { page: "types", types: ["3", "5"], memberTab: "skills", lastPve: "holosim", lastPvp: "pvpfair", matchupMode: "pvp", typesTab: "compare",
    compare: { kind: "teams", a: "11", b: "22", teamA: "a", teamB: "b" } };
  const opened = (value, search) => open(value === undefined ? {} : { [VIEW]: typeof value === "string" ? value : JSON.stringify(value) }, { search }).memory().viewState;
  assert.deepEqual(opened(full), full);
  for (const value of [undefined, "null", "{}", { page: "guide", types: "3", matchupMode: "x", typesTab: "x", compare: 4 }]) assert.deepEqual(opened(value), viewDefaults);
  assert.deepEqual(opened({ ...full, types: [3, 5, 7] }).types, ["3", "5"], "two elements at most");
  assert.equal(opened(full, "?view=team&tab=team").page, "team", "the address wins");
  assert.equal(opened(full, "?view=team&tab=duel").page, "duel");
  // Looks like a fault: with a damaged key the address doesn't count.
  assert.deepEqual(opened("{", "?view=team&tab=types"), viewDefaults);
});

test("the view's key is written by a change, not by opening; the last mode of PvE and PvP is remembered", async () => {
  const storage = {};
  const page = open(storage);
  await page.show();
  assert.equal(storage[VIEW], undefined);
  page.selectMode("holosim");
  page.selectMode("eggheistpvp");
  assert.deepEqual(JSON.parse(storage[VIEW]), { ...viewDefaults, lastPve: "holosim", lastPvp: "eggheistpvp" });
  page.openTypes([3, 5, 7]);
  assert.deepEqual(JSON.parse(storage[VIEW]), { ...viewDefaults, lastPve: "holosim", lastPvp: "eggheistpvp", page: "types", types: ["3", "5"] });
  assert.equal(page.window.location.search, "?view=team&tab=types");
  assert.equal(open(storage, { search: "?view=team" }).memory().viewState.page, "types");
});

test("bonuses from outside the build: read from their own key, opening the page leaves it alone", async () => {
  const extra = async (stored, mode = "standard") => {
    const storage = stored === undefined ? {} : { [BONUSES]: stored };
    const page = open(storage);
    await page.show();
    assert.equal(storage[BONUSES], stored);
    return page.window.AniilogsBonuses.extra(teamData(), mode);
  };
  const on = [{ key: "atk_p", value: 0.1, source: "Test talent" }];
  assert.deepEqual(await extra(JSON.stringify({ atk: "atk-1", gone: "x" })), on);
  assert.deepEqual(await extra(JSON.stringify({ atk: "atk-1" }), "pvpfair"), [], "Fair Match counts none");
  for (const stored of [undefined, "{", "null", "[\"atk-1\"]", JSON.stringify({ atk: 1 }), JSON.stringify({ atk: "atk-9" })]) assert.deepEqual(await extra(stored), [], String(stored));
});

test("\"Legendary only\": \"1\" is on, everything else off; the item in use stays in the list", async () => {
  for (const [stored, on] of [[undefined, false], ["1", true], ["0", false], ["true", false], ["", false]]) {
    const storage = stored === undefined ? {} : { [LEGENDARY]: stored };
    const page = open(storage);
    await page.show();
    assert.equal(page.window.AniilogsHeldItems.legendaryOnly(), on, String(stored));
    assert.equal(storage[LEGENDARY], stored);
  }
  const storage = {};
  const items = open(storage).window.AniilogsHeldItems;
  items.setLegendaryOnly(true);
  assert.equal(storage[LEGENDARY], "1");
  items.setLegendaryOnly(false);
  assert.equal(storage[LEGENDARY], "0");
  assert.deepEqual(items.listItems(teamData(), "11", { legendaryOnly: true, keepId: "7001" }).map(({ id }) => id), ["7001", "7003"]);
});

test("a tab that is still loading goes on from what another tab saves meanwhile", async () => {
  const storage = {};
  const [early, two] = [open(storage, { columns: true }), open(storage, { columns: true })];
  await two.show();
  two.parts.newTeam("Made meanwhile", { mode: "holosim" });
  early.hear("storage", { key: TEAMS, newValue: storage[TEAMS] });
  await early.show();
  assert.deepEqual(early.written().loadouts.map((entry) => entry.name).at(-1), "Made meanwhile");
  assert.equal(early.written().loadouts.length, 2);
});

test("the old layout doesn't listen to other tabs", async () => {
  const storage = {};
  const [one, two] = [open(storage), open(storage)];
  await one.show();
  await two.show();
  two.createLoadout("Made in the second tab");
  one.hear("storage", { key: TEAMS, newValue: storage[TEAMS] });
  assert.equal(one.memory().store.loadouts.length, 1);
});

test("a new team is the one its mode opens next time, also when an older one was changed later", async () => {
  const page = await openIn([team("a", model("standard", people("11"))), team("old", model("interlink", people("11")), { updatedAt: LATER })], "a");
  page.createLoadout("From a file", { ...model("interlink", people("22")) });
  const made = page.memory().store.activeId;
  page.parts.openMode("standard");
  page.parts.openMode("interlink");
  assert.equal(page.memory().store.activeId, made);
});

test("an id every object has (\"constructor\") is no Aniimo: the place is empty", async () => {
  const page = await openIn([team("a", model("standard", [{ formId: "constructor", activeSkills: ["", ""] }]))]);
  assert.equal(page.memory().model.members[0].formId, "");
});

test("nothing is drawn once the page was left; files that came but don't work give the old layout", async () => {
  const page = open({}, { columns: true });
  let drawn = 0;
  let isWhole = true;
  page.window.AniilogsTeamColumns = { isWhole: () => isWhole, render() { drawn += 1; }, leave() {}, at: () => null };
  await page.show();
  assert.equal(drawn, 1);
  page.parts.host.panel.hidden = true;
  page.hear("aniilogs:i18nready", {});
  assert.equal(drawn, 1);
  isWhole = false;
  const broken = open({}, { columns: true });
  broken.window.AniilogsTeamColumns = { isWhole: () => false, render() { drawn += 1; }, leave() {}, at: () => null };
  await broken.show();
  assert.equal(drawn, 1);
});

test("a team brought back gets a name of its own when another one took it meanwhile", async () => {
  const page = await openIn([team("a", model("standard", people("11")), { name: "Fire" }), team("b", model("standard", people("22")), { name: "Second" })], "a");
  const bringBack = page.parts.takeOutTeam("b");
  page.parts.renameLoadout("a", "Second");
  assert.equal(bringBack(), true);
  assert.equal(new Set(page.memory().store.loadouts.map((entry) => entry.name)).size, 2);
});

test("the new layout is the normal one; layout=old and a browser that can't draw it get the one from before", async () => {
  const drawnBy = async (options) => {
    const page = open({}, { columns: true, ...options });
    let drawn = 0;
    page.window.AniilogsTeamColumns = { isWhole: () => true, render() { drawn += 1; }, leave() {}, at: () => null };
    await page.show();
    return drawn;
  };
  assert.equal(await drawnBy({}), 1);
  assert.equal(await drawnBy({ search: "?view=team&layout=columns" }), 1);
  assert.equal(await drawnBy({ search: "?view=team&layout=old" }), 0);
  assert.equal(await drawnBy({ css: { supports: (rule) => !rule.includes(":has") } }), 0);
});
