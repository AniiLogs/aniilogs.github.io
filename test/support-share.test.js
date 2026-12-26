import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { supportShares, TEAM_DAMAGE_BOOSTS } from "../src/support-share.js";

const seats = [
  { key: 1, avgDps: 10000, elements: ["Wind", "Dark"] },     // the support
  { key: 2, avgDps: 30000, elements: ["Dark"] },
  { key: 3, avgDps: 20000, elements: ["Fire"] },
];

test("a team boost moves the damage it added from the boosted teammates to the support; the total stays", () => {
  // Wind Tackle: +15% for 20 s, any element; 3 uses cover 60 of 120 s
  const delta = supportShares(seats, new Map([[1, [{ id: "10900200", uses: 3 }]]]), 120);
  const part = (dps) => Math.round(dps * (0.15 / 1.15) * 0.5);
  assert.equal(delta.get(2), -part(30000));
  assert.equal(delta.get(3), -part(20000));
  assert.equal(delta.get(1), part(30000) + part(20000));
});

test("an element boost only counts on teammates whose Aniimo has that element", () => {
  const delta = supportShares(seats, new Map([[1, [{ id: 11200330, uses: 2 }]]]), 200);   // Nebula Burst, Dark
  assert.ok(delta.get(2) < 0);
  assert.equal(delta.has(3), false);
});

test("Winter's Howl boosts Ice teammates by 28%, Keep the Fire Bolt Going! Fire ones by 30%, for 30 s", () => {
  const team = [...seats, { key: 4, avgDps: 40000, elements: ["Ice"] }];
  const howl = supportShares(team, new Map([[1, [{ id: "10200410", uses: 1 }]]]), 60);
  const ice = Math.round(40000 * (0.28 / 1.28) * 0.5);
  assert.deepEqual([...howl].sort(), [[1, ice], [4, -ice]]);
  const bolt = supportShares(team, new Map([[1, [{ id: "10500720", uses: 1 }]]]), 60);
  const fire = Math.round(20000 * (0.30 / 1.30) * 0.5);
  assert.deepEqual([...bolt].sort(), [[1, fire], [3, -fire]]);
});

test("uses cover at most the whole fight; unknown skills, no uses or no time give nothing", () => {
  const many = supportShares(seats, new Map([[1, [{ id: "10900200", uses: 50 }]]]), 60);
  assert.equal(many.get(2), -Math.round(30000 * (0.15 / 1.15)));
  assert.equal(supportShares(seats, new Map([[1, [{ id: "1", uses: 9 }, { id: "10900200", uses: 0 }]]]), 60).size, 0);
  assert.equal(supportShares(seats, new Map([[1, [{ id: "10900200", uses: 3 }]]]), 0).size, 0);
});

test("every boost in the table is a real share of damage", () => {
  for (const skill of Object.values(TEAM_DAMAGE_BOOSTS)) {
    assert.ok(skill.boost > 0 && skill.boost < 1 && skill.seconds > 0, skill.name);
  }
});

test("runs without skill uses: the Aniimo whose boosts reach the others are the ones the guide names, by their real names", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const list = JSON.parse(read("src/index.js").match(/const REACHING_BOOSTS = new Set\((\[[^\]]*\])\);/u)[1]);
  assert.deepEqual(list, ["leafy", "turbo", "eklue", "glameep", "rookey", "conchkid", "sparkelf"]);
  const names = JSON.parse(read("public/i18n/en/names.json"));
  const guide = JSON.parse(read("public/i18n/en/guides.json"))["guides.this_needs_the_companion_app_to"];
  for (const name of list) {
    const real = names[`names.${name}`];
    assert.equal(real.toLowerCase(), name);
    assert.ok(guide.includes(real), real);
  }
});
