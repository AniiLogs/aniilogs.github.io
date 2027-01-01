// game-audit: 1.2.4238634 2026-12-26 skill tags of all 330 forms (ability_param_data tags, skill_tag_data); who a support skill reaches (support-skills.json) by the skills' code
(() => {
  "use strict";

  // Skill tags: the game's own labels on a combat skill or Ultimate (Control, Pound, Abnormal Status, REGEN...),
  // which the release data carries as `combat.types`. A tag exists only if some skill in the data has it. Two tags are
  // the site's own (the owner, 4 Dec): who a skill's support reaches (SUPPORT_REACH), added to the data as it loads. The Aniilog filter uses this to list every Aniimo with a skill that has the chosen tags.

  const key = (value) => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

  // Who a skill's heal, shield, boost or cleanse reaches, and what its description gets wrong: support-skills.json, the one
  // file to edit when a skill changes. Skills that only help the one using them, or that couldn't be told apart, aren't in it.
  const REACH = Object.freeze({
    team: { label: "Full Team Support", note: "Helps your teammates' Aniimo too (some only nearby)." },
    party: { label: "Own Party Support", note: "Helps only your own Aniimo, not your teammates'." },
  });
  const support = new Map();
  function setSupport(file) {
    support.clear();
    for (const skill of file?.skills || []) if (REACH[skill?.reach]) support.set(String(skill.id), skill);
  }
  // Loaded once; without it the skills just have no such tags.
  const ready = typeof fetch === "function"
    ? fetch("/explorer/support-skills.json").then((response) => (response.ok ? response.json() : null)).then(setSupport).catch(() => {})
    : Promise.resolve();

  // Adds those tags to skills as either data file lists them: the Aniilog's (combat.types) or the Team Builder's (tags).
  function addSupportTags(skills) {
    for (const skill of skills || []) {
      const label = REACH[support.get(String(skill?.skill_id ?? skill?.ultimate_id ?? skill?.id ?? ""))?.reach]?.label;
      if (!label) continue;
      for (const tags of [skill.combat?.types, skill.upgrade?.combat?.types, skill.tags, skill.upgrade?.tags]) {
        if (Array.isArray(tags) && !tags.includes(label)) tags.push(label);
      }
    }
  }

  // What one of those two tags means, or "" for the game's own.
  function note(label) {
    return Object.values(REACH).find((item) => item.label === label)?.note || "";
  }

  // What a skill's description gets wrong, or "".
  function misleading(id) {
    return support.get(String(id))?.misleading || "";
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

  window.AniilogsSkillTags = Object.freeze({ key, abilities, tagsOf, options, matchingSkills, matches, ready, setSupport, addSupportTags, note, misleading });
})();
