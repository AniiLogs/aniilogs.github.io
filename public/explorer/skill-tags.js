// game-audit: unaudited skill tag labels (combat.types) read from the game-derived release data
(() => {
  "use strict";

  // Skill tags: the game's own labels on a combat skill or Ultimate (Control, Pound, Abnormal Status, REGEN...),
  // which the release data carries as `combat.types`. A tag exists only if some skill in the data has it. Two tags are
  // the site's own (the owner, 4 Dec): who a skill's support reaches (SUPPORT_REACH), added to the data as it loads. The Aniilog filter uses this to list every Aniimo with a skill that has the chosen tags.

  const key = (value) => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

  // Who a skill's heal, shield, boost or cleanse reaches, by skill id, as the skill files of game build 4057889 run it: the
  // game text says "team" for both. Skills that only help the one using them, or that couldn't be told apart, have neither.
  const SUPPORT_REACH = Object.freeze([
    { label: "Full Team Support", note: "Helps your teammates' Aniimo too (some only nearby).", ids: new Set([
      "10301260", // Baa-bble Wave
      "10600880", // Blooming Drift
      "10301270", // Cream Heal
      "10600480", // Ethereal Light Wave
      "10600500", // Healing Dance
      "11300120", // Healing Impact
      "10600580", // Healing Rose
      "10900430", // Help! Gracewing!
      "10301050", // Here Comes the Bubble
      "10301051", // Here Comes the Bubble
      "10500720", // Keep the Fire Bolt Going!
      "10600890", // Leafwave Bubble
      "10400110", // Lightning Discharge
      "10600420", // Lotus Bloom
      "10900650", // Mesmerwave Recharge
      "11200330", // Nebula Burst
      "11200340", // Nightmare Devourer
      "10900260", // Nimbi Burst
      "11200270", // Phantom Dance
      "10600251", // Phantomfly
      "10301300", // Pudding Storm
      "10600110", // Purifying Dance
      "10600590", // Rose Garden
      "10400150", // Self-Destruction
      "11300180", // Sparkling Rose
      "10600760", // Spring Renewal
      "10300050", // Spring of Life
      "10900170", // Truce
      "10600301", // Vitality Blooms
      "10900670", // Wind Bomb Therapy
      "10800450", // Wind of Regeneration
      "10900221", // Wind of Rejuvenation
    ]) },
    { label: "Own Party Support", note: "Helps only your own Aniimo, not your teammates'.", ids: new Set([
      "10600900", // Baa-Baa Leaf Shot
      "10900760", // Baa-Baa Wind Bomb
      "10301070", // Crazy Bubbles
      "10600860", // Deepwater Croc King
      "11200370", // Dream Blast
      "11200240", // Fragrance Bomb
      "11300160", // Glimmer Shot
      "10300040", // Healing Water
      "10500580", // Inspiration
      "10400140", // Lightning Surge
      "10300201", // Surge
      "10600560", // Thorny Blessing
      "10400380", // Thunder Sweep
      "10301410", // Tide Resonance
      "10500590", // Treat Feed
      "11201180", // Withering Bloom
      "11201210", // Withering Bloom
      "10300190", // Wrath of the Sea
      "10900290", // Zephyr’s Breath
    ]) },
  ]);

  // Adds those tags to skills as either data file lists them: the Aniilog's (combat.types) or the Team Builder's (tags).
  function addSupportTags(skills) {
    for (const skill of skills || []) {
      const reach = SUPPORT_REACH.find((item) => item.ids.has(String(skill?.skill_id ?? skill?.ultimate_id ?? skill?.id ?? "")));
      if (!reach) continue;
      for (const tags of [skill.combat?.types, skill.upgrade?.combat?.types, skill.tags, skill.upgrade?.tags]) {
        if (Array.isArray(tags) && !tags.includes(reach.label)) tags.push(reach.label);
      }
    }
  }

  // What one of those two tags means, or "" for the game's own.
  function note(label) {
    return SUPPORT_REACH.find((item) => item.label === label)?.note || "";
  }

  // An Aniimo's tagged abilities: combat skills, then Ultimates.
  function abilities(entry) {
    return [...(Array.isArray(entry?.skills) ? entry.skills : []), ...(Array.isArray(entry?.ultimates) ? entry.ultimates : [])];
  }

  function tagsOf(ability) {
    const types = ability?.combat?.types;
    return Array.isArray(types) ? types.map((type) => String(type || "").trim()).filter(Boolean) : [];
  }

  // Every tag in the data, A to Z: {id, label, count}, where count is how many Aniimo have a skill with it.
  function options(entries) {
    const found = new Map();
    (Array.isArray(entries) ? entries : []).forEach((entry) => {
      const seen = new Set();
      abilities(entry).forEach((ability) => tagsOf(ability).forEach((label) => {
        const id = key(label);
        if (!id || seen.has(id)) return;
        seen.add(id);
        const option = found.get(id) || { id, label, count: 0 };
        option.count += 1;
        found.set(id, option);
      }));
    });
    return [...found.values()].sort((left, right) => left.label.localeCompare(right.label, "en", { sensitivity: "base" }));
  }

  // The skills that make an Aniimo match the chosen tags.
  //   "same" (default): one skill has every chosen tag, e.g. a single skill that is both Control and Pound.
  //   "any": the chosen tags are all there, but may sit on different skills; every skill with one of them is listed.
  function matchingSkills(entry, tagIds, mode = "same") {
    const wanted = [...(tagIds || [])].map(key).filter(Boolean);
    if (!wanted.length) return [];
    const tagged = abilities(entry).map((ability) => ({ ability, ids: new Set(tagsOf(ability).map(key)) }));
    if (mode === "any") {
      if (!wanted.every((id) => tagged.some((item) => item.ids.has(id)))) return [];
      return tagged.filter((item) => wanted.some((id) => item.ids.has(id))).map((item) => item.ability);
    }
    return tagged.filter((item) => wanted.every((id) => item.ids.has(id))).map((item) => item.ability);
  }

  function matches(entry, tagIds, mode = "same") {
    return ![...(tagIds || [])].length || matchingSkills(entry, tagIds, mode).length > 0;
  }

  window.AniilogsSkillTags = Object.freeze({ key, abilities, tagsOf, options, matchingSkills, matches, addSupportTags, note });
})();
