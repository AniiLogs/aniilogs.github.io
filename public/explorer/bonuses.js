// game-audit: 1.2.4263658 2026-12-31 Talents (player_skill_data, attribute_entry_data), food and drinks, RV Park ornaments (home_addon_data), gestures, Interlink season buffs, Egg Heist gear (robegg_equip_data, robegg_chip_data)
// Bonuses from outside an Aniimo's build, for the Team Builder's Build tab and the 1v1: your own Talents, food, the RV
// Park, gestures, and what Interlink and Egg Heist add. What each one gives is in team_builder_data.json `bonuses`;
// without it nothing shows. The picks are kept in this browser, apart from saved teams and share links.
(() => {
  "use strict";
  const STORAGE_KEY = "aniilogs:team-bonuses:v1";
  // kind -> [catalogue id, English], in the order shown
  const KINDS = Object.freeze({
    talent: ["team.bonus_talents", "Talents"],
    food: ["team.bonus_food", "Food and drinks"],
    park: ["team.bonus_park", "RV Park"],
    gesture: ["team.bonus_gestures", "Gestures"],
    interlink: ["team.bonus_interlink", "Interlink"],
    eggheist: ["team.bonus_egg_heist", "Egg Heist"],
  });
  // Where each kind counts. Everywhere else only what you carry into any fight does.
  const EVERYWHERE = Object.freeze(["talent", "food", "park", "gesture"]);
  const kindsFor = (mode) => (mode === "interlink" ? [...EVERYWHERE, "interlink"]
    : mode === "eggheist" || mode === "eggheistpvp" ? [...EVERYWHERE, "eggheist"]
      : mode === "pvpfair" ? [] : EVERYWHERE);

  // Where several count at the same time. An RV Park gives every essence placed in it at once, all 18 at most, and the
  // 2% and the 5% of one element add up to 7% (HomeLandUtils.getCampAddOnIds, HomeCarBuffUIUtils.getMergedBuffList).
  // These picks are kept as "id,id"; a single one from before still reads right.
  const SEVERAL = Object.freeze(["park"]);

  // How each attribute is shown: a catalogue id, the game's text id, or the English the catalogue knows.
  const LABELS = Object.freeze({
    taken_dmg_inc_rate_v: { text: "Damage Amp" },
    taken_dmg_dec_rate_v: { text: "Damage Reduction" },
    final_taken_dmg_inc_rate_v: { uid: "1718901435", text: "Final Damage Increase" },
    final_taken_dmg_dec_rate_v: { uid: "1985608788", text: "Final Damage Reduction" },
    bp_add_ratio: { id: "team.held_break", text: "BREAK damage" },
    element_restraint_add_ratio: { uid: "1103044961", text: "Counter Boost" },
    element_resist_add_ratio: { id: "team.bonus_resist", text: "Resistance Boost" },
    dmg_elite_add_ratio: { id: "team.bonus_elite", text: "Damage to Alpha and Omega" },
    dmg_break_add_ratio: { id: "team.bonus_in_break", text: "Damage to targets in BREAK" },
    sp_regen_p: { id: "team.bonus_ultimate_charge", text: "Ultimate charging speed" },
    combat_ep_regen_p: { id: "team.bonus_energy", text: "Energy recovery in combat" },
    hp_max_p: { text: "HP" },
    def_p: { text: "P.DEF" },
    def_mag_p: { text: "M.DEF" },
    taken_phy_dmg_inc_rate_v: { uid: "1078679623", text: "Physical Damage Increase" },
    taken_mag_dmg_inc_rate_v: { uid: "1214320589", text: "Magical Damage Increase" },
    taken_phy_dmg_dec_rate_v: { id: "team.held_less_physical", text: "Physical Damage Reduction" },
    taken_mag_dmg_dec_rate_v: { id: "team.held_less_magic", text: "Magic Damage Reduction" },
    pvp_taken_dmg_inc_rate_v: { id: "team.bonus_pvp_damage", text: "Damage to players’ Aniimo" },
    pvp_taken_dmg_dec_rate_v: { id: "team.bonus_pvp_less", text: "Less damage from players’ Aniimo" },
    ...Object.fromEntries([["fire", "Fire", "1438079774", "1114196246"], ["grass", "Grass", "1992338440", "1378687911"],
      ["water", "Water", "1758757094", "1658549279"], ["rock", "Earth", "1871421073", "1795270588"],
      ["electric", "Lightning", "1850801946", "1639679599"], ["ice", "Ice", "1851145087", "1815753514"],
      ["wind", "Wind", "1460016997", "1276039264"], ["dark", "Dark", "1258800621", "1508195082"], ["holy", "Light", "1983192475", "1426571529"]]
      .flatMap(([key, name, boost, resist]) => [[`dmg_${key}_add_ratio`, { uid: boost, text: `${name}-type Boost` }],
        [`dmg_${key}_dec_ratio`, { uid: resist, text: `${name}-type Resistance` }]])),
  });

  const text = (id, english, values = {}) => {
    const found = window.AniipediaI18n?.t?.(id, values);
    return found && found !== id ? found : english.replace(/\{(\w+)\}/gu, (_, key) => String(values[key] ?? ""));
  };
  const named = (name) => (name?.uid ? window.AniipediaI18n?.translateUid?.(name.uid, name.text) ?? name.text
    : window.AniipediaI18n?.translate?.(name?.text ?? "") ?? name?.text ?? "").trim();

  function el(tag, className = "", content = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== "") node.textContent = content;
    return node;
  }

  let picks = load();
  function load() {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null");
      return Object.fromEntries(Object.entries(saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {})
        .filter(([, id]) => typeof id === "string").slice(0, 60));
    } catch {
      return {};
    }
  }
  function save() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(picks));
    } catch {
      // Not saved; it still counts for this visit.
    }
  }

  const groupsFor = (data, mode) => (data?.bonuses?.groups || []).filter((group) => kindsFor(mode).includes(group.kind));

  // What is picked in a group: one choice, or every one of them where several count.
  function chosenOf(group, chosen = picks) {
    const ids = String(chosen[group.id] ?? "").split(",");
    const found = group.choices.filter((choice) => ids.includes(choice.id));
    return SEVERAL.includes(group.kind) ? found : found.slice(0, 1);
  }

  // What the picks add in this mode: rows for damage-model.js statTotals (`extra`), stats and damage bonuses alike.
  function extra(data, mode, chosen = picks) {
    return groupsFor(data, mode).flatMap((group) => chosenOf(group, chosen).flatMap((choice) => choice.effects || [])
      .map(({ key, value }) => ({ key, value, source: named(group.name) })));
  }

  const labelOf = (key) => (LABELS[key]?.id ? text(LABELS[key].id, LABELS[key].text) : LABELS[key] ? named(LABELS[key]) : key);

  const percent = (value) => `${(Math.round(value * 10000) / 100).toLocaleString(window.AniipediaI18n?.intlLocale)}%`;
  const effectText = (effect) => `${labelOf(effect.key)} +${percent(effect.value)}`;

  function field(group, onChange) {
    const label = el("label", "team-field");
    const select = el("select", "team-select");
    const option = (value, words) => {
      const item = el("option", "", words);
      item.value = value;
      item.selected = (picks[group.id] || "") === value;
      select.append(item);
    };
    option("", text("team.bonus_none", "None"));
    const levels = group.choices.every((choice) => !choice.name) && group.kind !== "gesture";
    group.choices.forEach((choice, index) => {
      const effects = choice.effects.map((effect) => effectText(effect)).join(", ");
      const name = choice.name ? named(choice.name) : levels && group.choices.length > 1 ? text("team.bonus_level", "Level {level}", { level: index + 1 }) : "";
      option(choice.id, name ? `${name} · ${effects}` : effects);
    });
    select.setAttribute("aria-label", named(group.name));
    select.addEventListener("change", () => {
      if (select.value) picks[group.id] = select.value;
      else delete picks[group.id];
      save();
      onChange();
    });
    // This section's text isn't translated again by the page, so the picker's own words are given translated.
    const words = (english) => named({ text: english });
    const picker = window.AniilogsPicker?.enhance(select, { placeholder: words("Type to filter"), emptyText: words("No matches") })?.wrap;
    picker?.querySelector("button")?.setAttribute("aria-label", words("Clear the search"));
    label.append(el("span", "team-field-label", named(group.name)), picker || select);
    return label;
  }

  // Several of a group at once: a button per element with the game's sign for it, and one for all of them.
  function several(data, group, onChange) {
    const on = chosenOf(group).map((choice) => choice.id);
    const all = on.length === group.choices.length;
    const pick = (words, pressed, ids) => {
      const node = el("button", "team-bonus-pick", words);
      node.type = "button";
      node.setAttribute("aria-pressed", String(pressed));
      node.addEventListener("click", () => {
        if (ids.length) picks[group.id] = ids.join(",");
        else delete picks[group.id];
        save();
        onChange();
      });
      return node;
    };
    const box = el("div", "team-bonus-several");
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", named(group.name));
    const head = el("div", "team-bonus-several-head");
    const every = pick(named({ text: "All" }), all, all ? [] : group.choices.map((choice) => choice.id));
    every.dataset.key = `${group.id}-all`;
    head.append(el("span", "team-field-label", `${named(group.name)} +${percent(group.choices[0]?.effects[0]?.value)}`), every);
    const row = el("div", "team-bonus-elements");
    group.choices.forEach((choice) => {
      const pressed = on.includes(choice.id);
      const element = Object.values(data.elements || {}).find(({ key }) => choice.effects[0]?.key === `dmg_${String(key).toLowerCase()}_add_ratio`);
      const sign = element ? window.AniilogsParts?.icon?.(element.name) : null;
      const node = pick(sign ? "" : named(choice.name), pressed, pressed ? on.filter((id) => id !== choice.id) : [...on, choice.id]);
      node.dataset.key = `${group.id}-${choice.id}`;
      node.title = `${named(choice.name)} · ${choice.effects.map((effect) => effectText(effect)).join(", ")}`;
      node.setAttribute("aria-label", node.title);
      if (sign) node.append(sign);
      row.append(node);
    });
    box.append(head, row);
    return box;
  }

  // options: { data, mode, onChange, rows: [{ name, stats, withBonuses }], statNames, stat(name), isOpen, onToggle(open) }
  function render(options) {
    const { data, mode } = options;
    const groups = groupsFor(data, mode);
    if (!groups.length) return null;
    const section = el("section", "team-config-section team-holo team-bonuses");
    section.setAttribute("data-i18n-skip", "");
    const on = groups.filter((group) => chosenOf(group).length);
    const details = el("details", "team-holo-group");
    details.open = Boolean(options.isOpen);
    details.addEventListener("toggle", () => options.onToggle?.(details.open));
    const summary = el("summary");
    summary.append(el("span", "", text("team.bonus_title", "Bonuses from outside the build")),
      el("small", "", text("team.holo_count", "{count} of {total} on", { count: on.length, total: groups.length })));
    details.append(summary, el("p", "team-section-copy", text("team.bonus_copy", "Pick what you have. It counts in the 1v1, stays in this browser, and isn’t part of saved teams or share links.")));
    Object.entries(KINDS).forEach(([kind, [id, english]]) => {
      const rows = groups.filter((group) => group.kind === kind);
      if (!rows.length) return;
      const together = SEVERAL.includes(kind);
      const grid = el("div", together ? "team-bonus-grid" : "team-field-grid");
      rows.forEach((group) => grid.append(together ? several(data, group, options.onChange) : field(group, options.onChange)));
      details.append(el("h3", "team-build-subheading", text(id, english)), grid);
      if (kind === "talent") details.append(el("p", "team-data-note", text("team.bonus_talent_note", "Twine Sync, BREAK Techniques and Enhanced Twining only count for the Aniimo you twine with. Damage to Alpha and Omega and the Ultimate’s charging speed aren’t part of the 1v1.")));
      if (kind === "interlink") details.append(el("p", "team-data-note", text("team.bonus_interlink_note", "Coordinated Offensive gives the same bonus once more against elements your Aniimo counters. That second part isn’t counted here.")));
      if (kind === "eggheist") details.append(el("p", "team-data-note", text("team.bonus_egg_heist_note", "The gear’s damage bonus only counts against other players.")));
    });
    const table = statRows(options);
    if (table) details.append(table);
    section.append(details);
    return section;
  }

  // The stats that change, with and without the bonuses; null when none does.
  function statRows({ rows = [], statNames = [], stat = String }) {
    const changed = rows.filter((row) => row.stats && row.withBonuses && statNames.some((name) => row.stats[name] !== row.withBonuses[name]));
    if (!changed.length) return null;
    const scroll = el("div", "team-holo-scroll");
    const table = el("table", "team-stats-table");
    const head = el("tr");
    head.append(el("th", "", window.AniipediaI18n?.translate?.("Aniimo") ?? "Aniimo"), ...statNames.map((name) => el("th", "", stat(name))));
    const number = (value) => (Number.isFinite(value) ? value.toLocaleString(window.AniipediaI18n?.intlLocale) : "–");
    table.append(el("thead"), el("tbody"));
    table.tHead.append(head);
    changed.forEach((row) => {
      const line = el("tr");
      line.append(el("th", "", row.name));
      statNames.forEach((name) => {
        const cell = el("td", "", number(row.withBonuses[name]));
        const gained = row.withBonuses[name] - row.stats[name];
        if (gained) cell.append(el("small", "", ` ${gained > 0 ? "+" : "−"}${number(Math.abs(gained))}`));
        line.append(cell);
      });
      table.tBodies[0].append(line);
    });
    scroll.append(table);
    return scroll;
  }

  window.AniilogsBonuses = Object.freeze({ extra, groupsFor, render });
})();
