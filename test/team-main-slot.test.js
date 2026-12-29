// Egg Heist's main Aniimo is slot 1, as in Interlink. Until December 2026 the page had it in slot 2: teams, links and
// files from then must open with the same main Aniimo, its picked skills and its build, now in slot 1.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const team = readFileSync(new URL("../public/explorer/team-builder.js", import.meta.url), "utf8").replace(/\r\n/gu, "\n");
const part = (from, to) => {
  const start = team.indexOf(from);
  const end = team.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `${from} … ${to} is in team-builder.js`);
  return team.slice(start, end);
};
// The page's own lines: constants, normalizing, share payload.
const source = [
  part("  const TEAM_SIZE = 4;", "  const MODE_GROUPS"),
  "let model = null; const window = {};",
  part("  function defaultMember()", "  function loadoutId()"),
  part("  function teamPayload()", "  function encodeBase64Url"),
  "return { normalizeModel, modelFromPayload, defaultModel, payload: (value) => { model = value; return teamPayload(); } };",
].join("\n");
const page = new Function(source)();
const ids = (model) => model.members.slice(0, 4).map((member) => member.formId);
const old = (mode, activeSlot = 1) => ({ mode, activeSlot, members: [
  { formId: "11", activeSkills: ["", ""] },
  { formId: "22", activeSkills: ["221", "222"], level: 64, heldItem: { itemId: "9", level: 3 } },
  { formId: "33", activeSkills: ["", ""] }, { formId: "44", activeSkills: ["", ""] }], scenario: { x: true } });

test("a team saved with its main in slot 2 opens with it in slot 1: skills, build and open slot go along", () => {
  for (const mode of ["eggheist", "eggheistpvp"]) {
    const model = page.normalizeModel(old(mode));
    assert.deepEqual(ids(model), ["22", "11", "33", "44"], mode);
    assert.deepEqual(model.members[0].activeSkills, ["221", "222"]);
    assert.equal(model.members[0].level, 64);
    assert.deepEqual(model.members[0].heldItem, { itemId: "9", level: 3 });
    assert.equal(model.activeSlot, 0);
    assert.equal(page.normalizeModel(old(mode, 0)).activeSlot, 1);
    assert.equal(page.normalizeModel(old(mode, 3)).activeSlot, 3);
    assert.deepEqual(model.scenario, { x: true });
  }
});

test("it happens once: saving, reloading and changing the mode leave the order alone", () => {
  let model = page.normalizeModel(old("eggheist"));
  for (let round = 0; round < 3; round += 1) model = page.normalizeModel(JSON.parse(JSON.stringify(model)));
  assert.deepEqual(ids(model), ["22", "11", "33", "44"]);
  model.mode = "standard";
  model = page.normalizeModel(JSON.parse(JSON.stringify(model)));
  model.mode = "eggheistpvp";
  assert.deepEqual(ids(page.normalizeModel(model)), ["22", "11", "33", "44"]);
});

test("other modes keep their order, also when switched to Egg Heist later; a new team starts at slot 1", () => {
  for (const mode of ["standard", "interlink", "coop", "holosim", "pvpfair", "pvpunfair"]) {
    const model = page.normalizeModel(old(mode));
    assert.deepEqual(ids(model), ["11", "22", "33", "44"], mode);
    model.mode = "eggheist";
    assert.deepEqual(ids(page.normalizeModel(model)), ["11", "22", "33", "44"], `${mode}, then Egg Heist`);
  }
  assert.equal(page.defaultModel().mainFirst, true);
});

test("links and files: old ones move the main to slot 1, new ones carry v 2 and come back as they were", () => {
  for (const share of ["e", "x"]) {
    const before = { m: share, t: [["11", "", ""], ["22", "221", "222"], ["33", "", ""], ["44", "", ""]] };
    const opened = page.modelFromPayload(before);
    assert.deepEqual(ids(opened), ["22", "11", "33", "44"]);
    assert.deepEqual(opened.members[0].activeSkills, ["221", "222"]);
    const again = page.payload(opened);
    assert.equal(again.v, 2);
    assert.deepEqual(ids(page.modelFromPayload(JSON.parse(JSON.stringify(again)))), ["22", "11", "33", "44"]);
  }
  const interlink = page.modelFromPayload({ m: "c", t: [["11", "1", "2"], ["22", "", ""]] });
  assert.deepEqual(ids(interlink), ["11", "22", "", ""]);
  assert.equal("v" in page.payload(interlink), false);
});

test("a support's trait has no \"Always active\"", () => {
  assert.match(team, /if \(!support\) heading\.append\(el\("small", "", "Always active"\)\);/u);
  assert.match(team, /renderTraits\(form, supportOnly\(index\)\)/u);
});
