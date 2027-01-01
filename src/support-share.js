// game-audit: 1.2.4238634 2026-12-25 team damage boosts (value, seconds, element, who they reach) from the skills' data and code
// The supports' share of damage caused (the owner, 5 Dec): a support whose skill raises teammates' damage is credited
// with the damage that boost added, and the boosted teammates give it up, so the team's total stays the same (as BREAK's
// share does, interlink-rating.js). From the skill uses aLogs reads off the HUD (skillUses, aLogs B3+), each skill's
// boost and length from the game's data, and each teammate's DPS. An element boost only counts on teammates whose lead
// Aniimo has that element (the owner: "that team mates element is based on the aniimo they used").
//   per use: the teammate's DPS x boost / (1 + boost), for as long as it lasts. A recast refreshes, so all of one
//   skill's uses together cover at most the whole fight.
// Only skills whose code reaches teammates (support-skills.json "team"); boosts on the player's own Aniimo are already
// in their own damage. The value is the most it gives (a range grows with the caster's ATK, full at 800 ATK).
export const TEAM_DAMAGE_BOOSTS = Object.freeze({
  11200330: { name: "Nebula Burst", boost: 0.36, seconds: 20, element: "Dark" },      // with Shrouded in Mist
  10301300: { name: "Pudding Storm", boost: 0.56, seconds: 30, element: "Ice" },
  10400150: { name: "Self-Destruction", boost: 0.35, seconds: 30, element: "Lightning" },
  10900260: { name: "Nimbi Burst", boost: 0.30, seconds: 20, element: null },         // with Shrouded in Mist
  10300011: { name: "Water Orb", boost: 0.15, seconds: 20, element: null },
  10900200: { name: "Wind Tackle", boost: 0.15, seconds: 20, element: null },
  // +14% more for a boosted Aniimo while it has a shield: left out, as nothing says when it had one
  10200410: { name: "Winter's Howl", boost: 0.28, seconds: 30, element: "Ice" },
  10500720: { name: "Keep the Fire Bolt Going!", boost: 0.30, seconds: 30, element: "Fire" },
});

// One fight's transfers. seats: [{ key, avgDps, elements: [label] }] (every seat, bots too: a boosted bot's damage was
// still added by the boost); uses: Map key -> [{ id, uses }] (the seats whose skill uses are known); timeS: the fight's
// length. Gives Map key -> DPS to add (the support) or take away (a boosted teammate); empty without uses.
export function supportShares(seats, uses, timeS) {
  const delta = new Map();
  const time = Number(timeS);
  if (!(time > 0)) return delta;
  const add = (key, value) => delta.set(key, (delta.get(key) || 0) + value);
  for (const [giver, skills] of uses) {
    for (const used of skills || []) {
      const skill = TEAM_DAMAGE_BOOSTS[String(used?.id)];
      const count = Number(used?.uses);
      if (!skill || !(count > 0)) continue;
      const covered = Math.min(count * skill.seconds, time) / time;
      for (const seat of seats) {
        if (seat.key === giver || !(Number(seat.avgDps) > 0)) continue;
        if (skill.element && !(seat.elements || []).includes(skill.element)) continue;
        const gain = Number(seat.avgDps) * (skill.boost / (1 + skill.boost)) * covered;
        add(giver, gain);
        add(seat.key, -gain);
      }
    }
  }
  for (const [key, value] of delta) delta.set(key, Math.round(value));
  return delta;
}
