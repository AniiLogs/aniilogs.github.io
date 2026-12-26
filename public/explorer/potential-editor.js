// game-audit: 1.2.4238634 2026-12-25 Star-Up stats and CP (pet_resonance_property_data, pet_resonance_data), potential limits 20 + 10 (pet_prop_level_max, pet_config_data), held-item levels; "Perfect" quality stays inferred
// Potential, Star-Up and held item for one Aniimo, shared by the Team Builder Build tab and the 1v1 sides.
// A "build" is { level, potential: { HP, ATK, "P.DEF", REGEN, "M.DEF", BREAK } (or one number for all),
// starUp: { stage, level } | null, heldItem: { itemId, level } | null, personality: [letters],
// formResearch: [researched form ids], coreUpgraded, formsCaught, prismanaCaught } (the last three only feed CP).
// Each stat's potential is your own (rolled + Capability Awakening, 0-20) plus extra from Star-Up and the
// held item's tiers, which go past 20; stats use the total (damage-model.js statTotals).
(() => {
  const STATS = ["HP", "ATK", "P.DEF", "REGEN", "M.DEF", "BREAK"];

  function el(tag, className = "", text = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== "") node.textContent = text;
    return node;
  }

  const clampInt = (value, min, max, fallback) => {
    const number = Math.round(Number(value));
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
  };

  // One number (older saves and the 1v1's old field) becomes the same own potential on every stat.
  function ownPotential(value, max = 20) {
    if (value && typeof value === "object") {
      return Object.fromEntries(STATS.map((stat) => [stat, clampInt(value[stat] ?? 0, 0, max, 0)]));
    }
    const all = clampInt(value ?? 0, 0, max, 0);
    return Object.fromEntries(STATS.map((stat) => [stat, all]));
  }

  // statTotals options for a build. With `data`, the held item counts only as the shared picker shows it
  // (held-item-picker.js: at its rarity's top item level).
  function totalsOptions(build, cap = 70, data = null) {
    const held = data && window.AniilogsHeldItems ? window.AniilogsHeldItems.normalize(data, build?.heldItem) : build?.heldItem;
    return {
      level: clampInt(build?.level ?? cap, 1, cap, cap),
      potential: ownPotential(build?.potential),
      personality: build?.personality || [],
      starUp: build?.starUp?.stage ? { stage: Number(build.starUp.stage), level: Number(build.starUp.level) || 0 } : null,
      heldItems: held?.itemId ? [{ itemId: String(held.itemId), level: Number(held.level) || 0, timed: held.timed === true }] : [],
      // "Perfect" quality: species points with the property template's bonus (e.g. +15 HP / P.DEF / M.DEF).
      // Inferred: it reproduced a real Lv 65 Perfect Fulmintis card exactly; not shown in the game's code.
      useTemplate: Boolean(build?.perfect),
      formResearch: Array.isArray(build?.formResearch) ? build.formResearch.map(String) : [],
      // CP only (Utils.getCpValue): an upgraded Core skill, and the handbook's caught forms and Prismana forms.
      coreUpgraded: Boolean(build?.coreUpgraded),
      formsCollected: clampInt(build?.formsCaught ?? 1, 1, 99, 1),
      rainbowForms: clampInt(build?.prismanaCaught ?? 0, 0, 99, 0),
    };
  }

  function field(labelText, control) {
    const label = el("label", "potential-field");
    label.append(el("span", "potential-field-label", labelText), control);
    return label;
  }

  function numberInput(value, min, max, onChange, ariaLabel) {
    const input = el("input", "potential-number");
    input.type = "number";
    input.inputMode = "numeric";
    input.min = String(min);
    input.max = String(max);
    input.value = String(value);
    if (ariaLabel) input.setAttribute("aria-label", ariaLabel);
    input.addEventListener("change", () => onChange(clampInt(input.value, min, max, value)));
    return input;
  }

  function selectInput(options, value, onChange, ariaLabel) {
    const select = el("select", "potential-select");
    if (ariaLabel) select.setAttribute("aria-label", ariaLabel);
    for (const option of options) {
      if (option.group) {
        const group = el("optgroup");
        group.label = option.group;
        option.items.forEach((item) => group.append(optionNode(item, value)));
        select.append(group);
      } else {
        select.append(optionNode(option, value));
      }
    }
    select.addEventListener("change", () => onChange(select.value));
    return window.AniilogsPicker?.enhance(select, { placeholder: "Type to filter", emptyText: "No matches" })?.wrap || select;
  }

  function optionNode(item, value) {
    const node = el("option", "", item.label);
    node.value = String(item.value);
    node.selected = String(item.value) === String(value ?? "");
    if (item.search) node.dataset.search = item.search;
    return node;
  }

  // render({ data, aniilog, formId, build, onChange(nextBuild), totals }) -> element. `totals` is the
  // statTotals result for this build, so the breakdown shows where each stat's potential comes from.
  // coreToggle: false when the page shows the Core skill's enhanced toggle itself (Team Builder, next to the skill).
  function render({ data, aniilog, formId, build, onChange, totals, coreToggle = true }) {
    const growth = aniilog?.stat_growth;
    const maxOwn = Number(growth?.attribute_points_max) || 20;
    const own = ownPotential(build?.potential, maxOwn);
    const update = (patch) => onChange({ ...build, ...patch });
    const box = el("div", "potential-editor");

    // Star-Up stage and level (pet_resonance_property_data), and the held item with its level.
    const stages = Object.keys(data?.star_up || {}).map(Number).sort((a, b) => a - b);
    const stage = Number(build?.starUp?.stage) || 0;
    const stageLevels = stage ? Object.keys(data?.star_up?.[stage] || {}).map(Number).sort((a, b) => a - b) : [];
    const sources = el("div", "potential-sources");
    sources.append(field("Star-Up", selectInput([{ value: 0, label: "None" }, ...stages.map((value) => ({ value, label: `Stage ${value}` }))],
      stage, (value) => update({ starUp: Number(value) ? { stage: Number(value), level: 0 } : null }), "Star-Up stage")));
    if (stageLevels.length > 1) {
      sources.append(field("Star-Up level", selectInput(stageLevels.map((value) => ({ value, label: `Level ${value}` })),
        Number(build.starUp.level) || 0, (value) => update({ starUp: { stage, level: Number(value) } }), "Star-Up level")));
    }
    // Held item: the shared picker (every item, its level up to its rarity's top level, optional "Legendary only").
    if (window.AniilogsHeldItems) {
      sources.append(window.AniilogsHeldItems.render({ data, formId, itemId: build?.heldItem?.itemId || "", level: build?.heldItem?.level,
        timed: build?.heldItem?.timed, triggers: true,
        onChange: (heldItem) => update({ heldItem }) }));
    }
    const perfect = el("input");
    perfect.type = "checkbox";
    perfect.checked = Boolean(build?.perfect);
    perfect.addEventListener("change", () => update({ perfect: perfect.checked }));
    const perfectLabel = el("label", "potential-check");
    perfectLabel.title = "Adds the species bonus the game keeps for this Aniimo's quality. It matched a real Perfect Fulmintis card; not confirmed in the game's code.";
    perfectLabel.append(perfect, el("span", "", "Perfect quality"));
    sources.append(perfectLabel);
    // Form Research bonuses: each researched form of this species gives every one of its forms a stat bonus.
    const researched = new Set((build?.formResearch || []).map(String));
    for (const row of data?.forms?.[formId]?.form_research || []) {
      const check = el("input");
      check.type = "checkbox";
      check.checked = researched.has(String(row.form_id));
      check.addEventListener("change", () => {
        const next = new Set(researched);
        if (check.checked) next.add(String(row.form_id)); else next.delete(String(row.form_id));
        update({ formResearch: [...next] });
      });
      const label = el("label", "potential-check");
      label.title = "Form Research Bonus: once this form is researched, every form of this Aniimo gets the bonus.";
      const percent = Math.abs(row.value) < 1 ? `${Math.round(row.value * 1000) / 10}%` : String(row.value);
      const i18n = window.AniipediaI18n;
      const word = (text) => i18n?.translate?.(text) ?? text;
      label.append(check, el("span", "", i18n?.format
        ? i18n.format("{value} researched ({label} +{percent})", { value: word(row.form_label || "Form"), label: word(row.label), percent })
        : `${row.form_label || "Form"} researched (${row.label} +${percent})`));
      sources.append(label);
    }
    // CP inputs (Utils.getCpValue): an upgraded Core skill adds 5% to the level part and 20 more; each form
    // of the species caught after the first and each Prismana form caught add 5.
    if (coreToggle && (data?.forms?.[formId]?.skills || []).some((skill) => skill.core && skill.upgrade)) {
      const upgraded = el("input");
      upgraded.type = "checkbox";
      upgraded.checked = Boolean(build?.coreUpgraded);
      upgraded.addEventListener("change", () => update({ coreUpgraded: upgraded.checked }));
      const upgradedLabel = el("label", "potential-check");
      upgradedLabel.title = "Enhanced with a Prismatic Stone. CP: +5% on the level part of CP and +20.";
      upgradedLabel.append(upgraded, el("span", "", "Core skill enhanced"));
      sources.append(upgradedLabel);
    }
    const baseId = aniilog?.entries?.find((row) => String(row.form_id) === String(formId))?.base_id;
    const forms = Math.max(1, (aniilog?.entries || []).filter((row) => baseId && row.base_id === baseId).length);
    const caught = field("Forms caught", numberInput(clampInt(build?.formsCaught ?? 1, 1, forms, 1), 1, forms,
      (value) => update({ formsCaught: value }), "Forms of this Aniimo caught"));
    caught.title = "Forms of this Aniimo in your Aniilog as caught. CP only: +5 for each after the first.";
    const prismana = field("Prismana caught", numberInput(clampInt(build?.prismanaCaught ?? 0, 0, forms, 0), 0, forms,
      (value) => update({ prismanaCaught: value }), "Prismana forms of this Aniimo caught"));
    prismana.title = "Prismana forms of this Aniimo in your Aniilog as caught. CP only: +5 each.";
    sources.append(caught, prismana);
    box.append(sources);

    // Per stat: your own potential (0-20) and what Star-Up and the held item add on top.
    const table = el("table", "potential-table");
    const head = el("tr");
    ["Stat", `Own (0–${maxOwn})`, "Star-Up", "Item", "Total"].forEach((text) => head.append(el("th", "", text)));
    table.append(el("thead"), el("tbody"));
    table.tHead.append(head);
    for (const stat of STATS) {
      const parts = totals?.potential?.[stat] || { own: own[stat], star_up: 0, held_items: 0, other: 0, total: own[stat] };
      const row = el("tr");
      const ownCell = el("td");
      ownCell.append(numberInput(own[stat], 0, maxOwn, (value) => update({ potential: { ...own, [stat]: value } }), `${stat} potential`));
      const extra = (value) => el("td", value ? "potential-extra" : "potential-none", value ? `+${value}` : "–");
      row.append(el("th", "", stat), ownCell, extra(parts.star_up), extra(parts.held_items + (parts.other || 0)), el("td", "potential-total", String(parts.total)));
      table.tBodies[0].append(row);
    }
    box.append(table, el("p", "potential-note",
      "Own = rolled at capture plus Capability Awakening, up to 20 per stat. Star-Up and held items add extra potential on top of that cap. Stats use the total."));
    return box;
  }

  window.AniilogsPotentialEditor = Object.freeze({ STATS, ownPotential, totalsOptions, render });
})();
