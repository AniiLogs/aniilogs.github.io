// game-audit: 1.2.4238634 2026-12-25 the 88 Gizmos (random_buff_data, rogue_buff_extend) and 48 Sim talents (rogue_talent_data) with the attributes their buffs set
// Holo-Battle Sim extras for the Team Builder: the Gizmos held in a run and the Sim's talents, what each adds to the
// whole team, and the team's stats with them. Numbers and texts: team_builder_data.json `holo_sim`; without it nothing shows.
(() => {
  const MAX_PICKS = 200;

  // The attributes counted here, in the order shown. Stats (HP, ATK ...) go through damage-model.js statTotals instead.
  const MODIFIERS = Object.freeze({
    taken_dmg_inc_rate_v: ["", "Damage Amp"],
    taken_dmg_dec_rate_v: ["", "Damage Reduction"],
    crit_rate_v: ["", "Crit Rate"],
    crit_dmg_v: ["", "Crit Damage"],
    taken_normal_attack_dmg_inc_rate_v: ["team.holo_basic_damage", "Basic Attack damage"],
    normal_attack_crit_inc_rate_v: ["team.holo_basic_crit_rate", "Basic Attack Crit Rate"],
    normal_attack_crit_dmg_inc_rate_v: ["team.holo_basic_crit_damage", "Basic Attack Crit Damage"],
    normal_attack_bp_add_ratio: ["team.holo_basic_break", "Basic Attack BREAK damage"],
    taken_skill_dmg_inc_rate_v: ["team.holo_skill_damage", "Skill damage"],
    skill_crit_inc_rate_v: ["team.holo_skill_crit_rate", "Skill Crit Rate"],
    skill_crit_dmg_v: ["team.holo_skill_crit_damage", "Skill Crit Damage"],
    skill_bp_add_ratio: ["team.holo_skill_break", "Skill BREAK damage"],
    taken_ultimate_dmg_inc_rate_v: ["team.holo_ultimate_damage", "Ultimate damage"],
    ultimate_crit_inc_rate_v: ["team.holo_ultimate_crit_rate", "Ultimate Crit Rate"],
    ultimate_crit_dmg_v: ["team.holo_ultimate_crit_damage", "Ultimate Crit Damage"],
    ultimate_bp_add_ratio: ["team.holo_ultimate_break", "Ultimate BREAK damage"],
    instant_crit_rate_v: ["team.holo_core_crit_rate", "Core Gizmo Crit Rate"],
    instant_crit_dmg_v: ["team.holo_core_crit_damage", "Core Gizmo Crit Damage"],
    // Beyond the Sim: what a build itself carries (held item, Star-Up, personality).
    final_taken_dmg_inc_rate_v: ["", "Final Damage Increase", "1718901435"],
    bp_add_ratio: ["team.held_break", "BREAK damage"],
    element_restraint_add_ratio: ["", "Counter Boost", "1103044961"],
    taken_phy_dmg_dec_rate_v: ["team.held_less_physical", "Physical Damage Reduction"],
    taken_mag_dmg_dec_rate_v: ["team.held_less_magic", "Magic Damage Reduction"],
    dmg_all_add_ratio: ["team.held_all_elements", "All-Round Elemental Boost"],
    dmg_fire_add_ratio: ["", "Fire Elemental Boost", "1863498614"],
    dmg_water_add_ratio: ["", "Water Elemental Boost", "1200951927"],
    dmg_grass_add_ratio: ["", "Grass Elemental Boost", "1848554357"],
    dmg_electric_add_ratio: ["", "Electric Elemental Boost", "1215524605"],
    dmg_ice_add_ratio: ["", "Ice Elemental Boost", "1737866067"],
    dmg_wind_add_ratio: ["", "Wind Elemental Boost", "1693012802"],
    dmg_rock_add_ratio: ["", "Earth Elemental Boost", "2071942177"],
    dmg_holy_add_ratio: ["", "Light Elemental Boost", "1406556689"],
    dmg_dark_add_ratio: ["", "Dark Elemental Boost", "1717110575"],
  });
  // What a held item changes on the enemy it hits.
  const ON_TARGET = Object.freeze({
    final_taken_dmg_dec_rate_v: ["team.held_target_final", "Final Damage the target takes", -1],
    dmg_water_dec_ratio: ["team.held_target_water", "Water Resistance of the target", 1],
  });
  const ELEMENT_BOOST = /^dmg_(?:fire|water|grass|electric|ice|wind|rock|holy|dark)_add_ratio$/u;
  const STAT_KEY = /^(?:hp_max|atk|def|def_mag|bp_atk|ep_regen_force)_(?:v|p|fix)$/u;

  const text = (id, english, values = {}) => {
    const found = window.AniipediaI18n?.t?.(id, values);
    return found && found !== id ? found : english.replace(/\{(\w+)\}/gu, (_, key) => String(values[key] ?? ""));
  };
  const word = (english) => window.AniipediaI18n?.translate?.(english) ?? english;

  // { gizmos: { id: level }, talents: { id: level }, timed }, with only whole levels from 1 up; null when nothing is on.
  function normalize(value) {
    const picks = (rows) => Object.fromEntries(Object.entries(rows && typeof rows === "object" && !Array.isArray(rows) ? rows : {})
      .slice(0, MAX_PICKS)
      .map(([id, level]) => [id, Math.round(Number(level))])
      .filter(([id, level]) => /^\d{1,9}$/u.test(id) && level >= 1 && level <= 99));
    const sim = { gizmos: picks(value?.gizmos), talents: picks(value?.talents), timed: value?.timed === true };
    return Object.keys(sim.gizmos).length || Object.keys(sim.talents).length || sim.timed ? sim : null;
  }

  const levelOf = (row, level) => row.levels[Math.min(row.levels.length, level) - 1];

  // What the picks add together: `extra` for statTotals (stats) and `modifiers` { attribute: sum } (the rest).
  function totals(holo, value) {
    const sim = normalize(value) || { gizmos: {}, talents: {}, timed: false };
    // "For each Energy Gizmo": every Gizmo of the style held, itself too; a Core Gizmo counts its level.
    const held = {};
    (holo?.gizmos || []).forEach((gizmo) => {
      const level = Math.min(gizmo.levels.length, sim.gizmos[gizmo.id] || 0);
      held[gizmo.style] = (held[gizmo.style] || 0) + level;
    });
    const extra = [];
    const modifiers = {};
    const add = (row, level, style) => levelOf(row, level).effects.forEach((effect) => {
      if (effect.timed && !sim.timed) return;
      const amount = effect.value * (effect.per_style ? held[style] : 1) * (effect.stacks || 1);
      if (STAT_KEY.test(effect.key)) extra.push({ key: effect.key, value: amount, source: levelOf(row, level).name.text });
      else modifiers[effect.key] = (modifiers[effect.key] || 0) + amount;
    });
    (holo?.gizmos || []).forEach((gizmo) => { if (sim.gizmos[gizmo.id]) add(gizmo, sim.gizmos[gizmo.id], gizmo.style); });
    (holo?.talents || []).forEach((talent) => { if (sim.talents[talent.id]) add(talent, sim.talents[talent.id]); });
    return { extra, modifiers, held };
  }

  // The game's text in the page's language, its numbers filled in and its colour and link tags taken out.
  function gameText(holo, entry) {
    const raw = window.AniipediaI18n?.translateUid?.(entry.uid, entry.text) ?? entry.text;
    return String(raw)
      .replace(/<eval[^>]*>(.*?)<\/eval>/gu, (_, sum) => holo.text_values?.[sum.replace(/\s/gu, "")] ?? "?")
      .replace(/<customRichText\((.*?)\)>/gu, (_, tag) => holo.text_values?.[tag.replace(/\s/gu, "")] ?? "?")
      .replace(/<\/?[a-z][^>]*>/giu, "").trim();
  }

  function percent(value) {
    return `${(Math.round(value * 10000) / 100).toLocaleString(window.AniipediaI18n?.intlLocale)}%`;
  }
  const amountText = (effect) => (/_fix$/u.test(effect.key) || effect.key === "bp_atk_v"
    ? effect.value.toLocaleString(window.AniipediaI18n?.intlLocale) : percent(effect.value));

  // --- The page's part ------------------------------------------------------------------------

  // Every text here is already in the page's language.
  function el(tag, className = "", content = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== "") node.textContent = content;
    return node;
  }

  function button(label, pressed, onClick) {
    const node = el("button", "team-holo-button", label);
    node.type = "button";
    if (pressed !== null) node.setAttribute("aria-pressed", String(pressed));
    node.addEventListener("click", onClick);
    return node;
  }

  // A list of damage bonuses: { attribute: sum }, and the same for what the enemy hit gets. null when there is none.
  function bonusList(modifiers, target = {}) {
    const own = { ...modifiers };
    // The same boost on all nine elements is one line.
    const boosts = Object.keys(MODIFIERS).filter((key) => ELEMENT_BOOST.test(key));
    const shared = Math.min(...boosts.map((key) => own[key] || 0));
    if (shared > 0) {
      own.dmg_all_add_ratio = shared;
      boosts.forEach((key) => { own[key] -= shared; });
    }
    const signed = (value) => `${value < 0 ? "−" : "+"}${percent(Math.abs(value))}`;
    const facts = el("dl", "team-skill-coefficients");
    const line = (label, value) => facts.append(el("dt", "", label), el("dd", "", signed(value)));
    Object.entries(MODIFIERS).filter(([key]) => Math.abs(own[key] || 0) > 1e-9).forEach(([key, [id, english, uid]]) => {
      line(id ? text(id, english) : uid ? window.AniipediaI18n?.translateUid?.(uid, english) ?? english : word(english), own[key]);
    });
    Object.entries(ON_TARGET).filter(([key]) => target[key]).forEach(([key, [id, english, sign]]) => line(text(id, english), target[key] * sign));
    return facts.childElementCount ? facts : null;
  }

  // The damage bonuses a build carries (damage-model.js statTotals), for the Build tab; null when there are none.
  function buildBonuses(totals) {
    const list = bonusList(totals.modifiers, totals.target);
    if (!list) return null;
    const box = el("div", "team-build-bonuses");
    box.setAttribute("data-i18n-skip", "");
    box.append(el("h3", "team-build-subheading", text("team.held_bonuses", "Damage bonuses of this build")), list,
      el("p", "team-data-note", text("team.held_note", "Not counted: extra hits, random damage, guaranteed crits, shields, healing, EP and Ultimate Points.")));
    return box;
  }

  // --- A held item's effects that need a trigger ------------------------------------------------

  // The rows of the item that are reached at its level and add something once triggered.
  function heldTriggers(data, held) {
    const item = held && data?.held_item_catalog?.[held.itemId];
    if (!item) return [];
    return [...(item.core_buffs || []), ...(item.tiers || [])
      .filter((tier) => (Number(held.level) || 0) >= tier.level && !tier.need_energy).flatMap((tier) => tier.buffs)]
      .filter((row) => row.triggered?.length);
  }

  // The switch under the held item, with the game's text of each effect it counts; null for an item without any.
  function heldTriggerField(data, held, onChange) {
    const rows = heldTriggers(data, held);
    if (!rows.length) return null;
    const box = el("div", "held-item-triggers");
    box.setAttribute("data-i18n-skip", "");
    const label = el("label", "team-holo-timed");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = held.timed === true;
    input.addEventListener("change", () => onChange({ itemId: held.itemId, level: held.level, ...(input.checked ? { timed: true } : {}) }));
    label.append(input, el("span", "", text("team.holo_timed", "Count effects that need a trigger too, at full stacks")));
    const list = el("ul", "held-item-effects");
    rows.forEach((row) => {
      const line = el("li", "", gameText(data.held_item_texts || {}, row));
      const differs = row.triggered.find((effect) => effect.text_differs);
      if (differs) line.append(el("small", "team-condition", text("team.holo_counted_as", "Counted as {value}: that is what the game's data adds, not what its text says.", { value: percent(differs.value) })));
      list.append(line);
    });
    box.append(label, list);
    // the game means the slot (an Aniimo that jumps in for its core skill), never the role of the same name
    if (rows.some((row) => row.support_slot)) {
      box.append(el("small", "team-condition", text("team.held_support_slot", "“Support Aniimo” here means one in a support slot, which only comes in for its core skill. Aniimo with the Support role do get this effect.")));
    }
    return box;
  }

  function card(holo, row, level, icon, set) {
    const single = row.levels.length === 1;
    const shown = levelOf(row, level || 1);
    const box = el(single ? "label" : "div", `team-synergy-card team-holo-card${level ? " is-enabled" : ""}`);
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = Boolean(level);
    input.setAttribute("aria-label", gameText(holo, shown.name));
    input.addEventListener("change", () => set(input.checked ? 1 : 0));
    const copy = el("span", "team-synergy-copy");
    const title = el("span", "team-holo-name");
    if (icon) {
      const image = document.createElement("img");
      image.src = icon;
      image.alt = "";
      image.loading = "lazy";
      title.append(image);
    }
    title.append(el("strong", "", gameText(holo, shown.name)));
    copy.append(title);
    if (!single) {
      const steps = el("span", "team-holo-levels");
      // a Core Gizmo has three levels, a talent up to ten
      row.levels.forEach((entry, index) => {
        const step = button(String(index + 1), level === index + 1, () => set(index + 1));
        step.setAttribute("aria-label", text("team.holo_level", "{name}, level {level}", { name: gameText(holo, entry.name), level: index + 1 }));
        steps.append(step);
      });
      copy.append(steps);
    }
    copy.append(el("span", "team-synergy-description", gameText(holo, shown.text)));
    const differs = shown.effects.find((effect) => effect.text_differs);
    if (differs) copy.append(el("span", "team-condition", text("team.holo_counted_as", "Counted as {value}: that is what the game's data adds, not what its text says.", { value: amountText(differs) })));
    box.append(input, copy);
    return box;
  }

  // options: { holo, sim, onChange(sim), assetUrl(path), rows: [{ name, stats, withSim }], statNames, stat(name), isOpen(id), onToggle(id, open) }
  function render(options) {
    const { holo } = options;
    if (!holo?.gizmos?.length) return null;
    const sim = normalize(options.sim) || { gizmos: {}, talents: {}, timed: false };
    const change = (next) => options.onChange(normalize({ ...sim, ...next }));
    const setPick = (kind, id) => (level) => {
      const picks = { ...sim[kind] };
      if (level) picks[id] = level;
      else delete picks[id];
      change({ [kind]: picks });
    };
    const section = el("section", "team-config-section team-holo");
    section.setAttribute("data-i18n-skip", "");
    const heading = el("div", "team-section-heading");
    const on = Object.keys(sim.gizmos).length + Object.keys(sim.talents).length;
    heading.append(el("div", "", text("team.holo_title", "Gizmos and Sim talents")));
    if (on) heading.append(button(text("team.holo_clear", "Switch all off"), null, () => change({ gizmos: {}, talents: {}, timed: sim.timed })));
    section.append(heading, el("p", "team-section-copy", text("team.holo_copy", "Switch on what you hold in a Holo-Battle Sim run. It reaches your whole team, and only in the Sim.")));

    const group = (id, title, picked, total, open = false) => {
      const details = document.createElement("details");
      details.className = "team-holo-group";
      details.open = options.isOpen?.(id) ?? open;
      details.addEventListener("toggle", () => options.onToggle?.(id, details.open));
      const summary = document.createElement("summary");
      summary.append(el("span", "", title), el("small", "", text("team.holo_count", "{count} of {total} on", { count: picked, total })));
      details.append(summary);
      section.append(details);
      return details;
    };
    holo.styles.forEach((style) => {
      const gizmos = holo.gizmos.filter((gizmo) => gizmo.style === style.id).sort((a, b) => b.rarity - a.rarity || a.id - b.id);
      const details = group(`style-${style.id}`, gameText(holo, style.name), gizmos.filter((gizmo) => sim.gizmos[gizmo.id]).length, gizmos.length);
      const list = el("div", "team-holo-list");
      gizmos.forEach((gizmo) => list.append(card(holo, gizmo, sim.gizmos[gizmo.id] || 0, gizmo.icon && options.assetUrl(gizmo.icon), setPick("gizmos", gizmo.id))));
      details.append(list);
    });
    const talents = group("talents", text("team.holo_talents", "Sim talents"), Object.keys(sim.talents).length, holo.talents.length);
    const all = holo.talents.every((talent) => sim.talents[talent.id]);
    const list = el("div", "team-holo-list");
    holo.talents.forEach((talent) => list.append(card(holo, talent, sim.talents[talent.id] || 0, "", setPick("talents", talent.id))));
    talents.append(button(all ? text("team.holo_none", "All off") : text("team.holo_all", "All on, at their top level"), null, () => change({
      talents: all ? {} : Object.fromEntries(holo.talents.map((talent) => [talent.id, talent.levels.length])),
    })), list);

    const timed = el("label", "team-holo-timed");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = sim.timed;
    box.addEventListener("change", () => change({ timed: box.checked }));
    timed.append(box, el("span", "", text("team.holo_timed", "Count effects that need a trigger too, at full stacks")));
    section.append(timed);

    const sums = totals(holo, sim);
    const bonuses = bonusList(sums.modifiers);
    if (bonuses || (sums.extra.length && options.rows.length)) {
      section.append(el("h3", "team-build-subheading", text("team.holo_result", "Your team in the Sim")));
    }
    if (sums.extra.length && options.rows.length) {
      const scroll = el("div", "team-holo-scroll");
      const table = el("table", "team-stats-table");
      table.append(el("thead"), el("tbody"));
      const head = el("tr");
      head.append(el("th", "", word("Aniimo")), ...options.statNames.map((name) => el("th", "", options.stat(name))));
      table.tHead.append(head);
      options.rows.forEach((row) => {
        const line = el("tr");
        line.append(el("th", "", row.name));
        options.statNames.forEach((name) => {
          const cell = el("td", "", Number.isFinite(row.withSim[name]) ? row.withSim[name].toLocaleString(window.AniipediaI18n?.intlLocale) : "–");
          const gained = row.withSim[name] - row.stats[name];
          if (gained) cell.append(el("small", "", ` +${gained.toLocaleString(window.AniipediaI18n?.intlLocale)}`));
          line.append(cell);
        });
        table.tBodies[0].append(line);
      });
      scroll.append(table);
      section.append(scroll);
    }
    if (bonuses) section.append(bonuses);
    section.append(el("p", "team-data-note", text("team.holo_note", "Not in these totals: the damage Core Gizmos deal themselves, shields, healing, EP, Ultimate Points, cooldowns and Training Coins. The cards say what each one does.")));
    return section;
  }

  window.AniilogsHoloSim = Object.freeze({ normalize, totals, gameText, render, bonusList, buildBonuses, heldTriggers, heldTriggerField });
})();
