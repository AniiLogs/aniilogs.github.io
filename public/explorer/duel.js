// game-audit: 1.2.4238634 2026-12-25 RULES (crit, crit cap 4, same-element, 10% floor, PvP 0.15, BREAK time 6 s; PvP matchup values from duel buff 11158: expected, not seen in play), fallback 3001/3023, role ATK via damage-model.js
(() => {
  "use strict";

  // 1v1: what one Aniimo's attacks do to another, with the game's own damage formulas decoded from its scripts
  // (Data/formula_data.lua 3001 HP damage with the role's ATK from 3512 / 3513, 3023 BREAK damage;
  // CombatActionTool's crit, element and same-element rules). Stats come from the Aniilog's stat_growth, so they
  // match the Aniimo page. Every number assumes the attack lands: dodges, misses, positioning and buffs are not
  // simulated.
  // The page is drawn by team-duel.js (Team Builder as columns), which gets its numbers from calculate(); render() is the
  // layout from before (&layout=old).
  // Team Builder mounts it with render({ aniilog, data, members, memberStats, formLabel, contentUrl, developerMode, rerender }).
  const STORAGE_KEY = "aniilogs:duel:v1";
  const RULES = Object.freeze({
    critRate: 0.1, // property_data[pet_data.propId].crit_rate_v: 10% for every current form (PetAttributeCalcUtils)
    critDamage: 0.5, // crit_dmg_v: a crit deals 1 + 0.5 = 1.5x, capped at 4x (3x before build 4157649)
    critCap: 4, // formulas 3001, 3023 and 3067: math.min(4, criticalDamageRatio) since build 4157649 (math.min(3, ...) before)
    sameElement: 0.1, // ability_setting_global_const_data.sameElementDamageAddRatio
    minimumShare: 0.1, // damage is at least 10% of ATK before skill power, however high DEF is
    pvpFactor: 0.15, // formula 3001 pvpFactor when isPvp
    pvpMatchup: 0.9, // duel buff 11158: -0.1 on Counter Boost and Resistance Boost (expected)
    breakTime: 6, // property_data 1001 break_time (seconds)
    maxSeconds: 300,
  });
  // Attack and defence stat per skill category. The game no longer has a Magic Attack stat, so magic skills use ATK;
  // they are taken to hit M.DEF (the game splits P.DEF and M.DEF, but which one a hit uses is chosen in native code).
  const STAT_KEYS = Object.freeze({
    Physical: ["Attack", "Defense"],
    Magic: ["Attack", "Magic Defense"],
  });
  // The game’s six stats in its stat-card order, with its labels.
  const SHOWN_STATS = Object.freeze([
    ["HP", "HP"], ["Attack", "ATK"], ["Defense", "P.DEF"], ["EP Regen", "REGEN"], ["Magic Defense", "M.DEF"], ["Break", "BREAK"],
  ]);

  // Modes where the game puts its own build on every Aniimo (damage-model.js fixedBuild): [name, the Bonuses that count].
  const FIXED_RULES = Object.freeze({ fair: ["Fair Match", "pvpfair"], eggheist: ["Egg Heist PvP", "eggheistpvp"] });
  // The picker shows an empty value as "nothing chosen", so "Your own builds" has a value there. Saved as "".
  const OWN_BUILDS = "own";
  const rulePicks = () => [[OWN_BUILDS, "Your own builds"], ...Object.entries(FIXED_RULES).map(([id, [name]]) => [id, name])];
  const rulesPick = (saved) => (FIXED_RULES[saved] ? saved : OWN_BUILDS);
  const rulesOf = (picked) => (FIXED_RULES[picked] ? picked : "");

  let settings = loadSettings();

  function loadSettings() {
    const defaults = {
      you: { formId: "", level: 70, potential: 0, starUp: null, heldItem: null, personality: [] },
      foe: { formId: "", level: 70, potential: 0, starUp: null, heldItem: null, personality: [] },
      startHp: 100,
      broken: false,
      brokenBonus: 0,
      pvp: false,
      rules: "",
      actionSeconds: 1,
      rates: {},
      off: {},
      buffs: {},
      steps: {},
      equipped: false, // columns view: only the skills equipped on each side count
    };
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null");
      if (saved && typeof saved === "object") {
        return {
          ...defaults,
          ...saved,
          you: { ...defaults.you, ...saved.you },
          foe: { ...defaults.foe, ...saved.foe },
          rules: rulesOf(saved.rules),
          rates: { ...saved.rates },
          off: { ...saved.off },
          buffs: { ...saved.buffs },
          steps: { ...saved.steps },
        };
      }
    } catch {
      // Storage can be unavailable; the calculator still works for this visit.
    }
    return defaults;
  }

  function saveSettings() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Not saved; nothing else depends on it.
    }
  }

  function clamp(value, min, max, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(Math.max(number, min), max) : fallback;
  }

  // --- Formatting ---------------------------------------------------------------------------------

  // Lines put together from several texts are translated piece by piece here: the page's own translator only knows
  // whole texts. word: one name, label or text; say: a text with {values}.
  const word = (text) => window.AniipediaI18n?.translate?.(String(text ?? "")) ?? String(text ?? "");
  const say = (text, values = {}) => window.AniipediaI18n?.format?.(text, values) ?? text.replace(/\{(\w+)\}/gu, (_, key) => String(values[key] ?? ""));

  function el(tag, className = "", text = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== "") node.textContent = text;
    return node;
  }

  function percent(value, digits = 1) {
    if (!Number.isFinite(value)) return "–";
    return `${value >= 100 ? Math.round(value) : value.toFixed(digits)}%`;
  }

  function seconds(value) {
    return Number.isFinite(value) ? `${value.toFixed(value >= 10 ? 0 : 1)} s` : "–";
  }

  function whole(value) {
    return Number.isFinite(value) ? Math.round(value).toLocaleString(window.AniipediaI18n?.intlLocale) : "–";
  }

  // --- Stats ----------------------------------------------------------------------------------------

  function levelValue(growth, level, withExtra) {
    const lv = growth.level_value;
    const steps = Math.min(Math.max(level - lv.extra_from_level, 0), lv.extra_levels);
    const extra = withExtra ? lv.extra_weight * (steps * (20 + 3 * steps) / 50) : 0;
    return lv.per_level * level + lv.base + extra;
  }

  // Same as the Aniimo page's Growth view: the formula's +0.8% per potential level, then +4% every 4 levels.
  function grownStat(growth, label, base, level, points) {
    const formula = growth?.stats?.[label];
    if (!formula || !Number.isFinite(base)) return null;
    const total = Math.floor((base + formula.offset) * (1 + growth.attribute_point_bonus * points) / formula.divisor
      * levelValue(growth, level, formula.extra) * formula.scale);
    const step = growth.potentials?.percent_steps?.[label];
    const bonus = step ? Math.floor(points / step.every) * step.percent : 0;
    return Math.floor(total * (1 + bonus));
  }

  // The game's stat calculator (damage-model.js statTotals: base x (1 + potential %) and so on) when it is loaded;
  // otherwise the Aniimo page's growth formula.
  function sideStats(aniilog, data, entry, side, totals = sideTotals(aniilog, data, entry, side)) {
    if (totals) {
      return {
        HP: totals.total.HP, Attack: totals.total.ATK, Defense: totals.total["P.DEF"], "EP Regen": totals.total.REGEN,
        "Magic Defense": totals.total["M.DEF"], Break: totals.total.BREAK, cp: totals.cp,
      };
    }
    const stats = {};
    const potential = typeof side.potential === "object" ? 0 : side.potential;
    for (const row of entry?.stats || []) {
      stats[row.label] = grownStat(aniilog.stat_growth, row.label, Number(row.value), side.level, potential);
    }
    return stats;
  }

  // A side's build (level, per-stat potential, Star-Up, held item, personality) through statTotals. fight: { rules,
  // extra }: a mode's fixed build instead of its own, and bonuses from outside the build (bonuses.js).
  function buildOptions(aniilog, data, entry, side, fight = {}) {
    const cap = aniilog.stat_growth?.level_cap || 70;
    const own = window.AniilogsPotentialEditor?.totalsOptions(side, cap, data) || { level: side.level ?? cap, potential: side.potential ?? 0 };
    const build = fight.rules ? window.AniilogsDamage?.fixedBuild?.(data, fight.rules, entry.form_id, entry.role, own) || own : own;
    return { ...build, extra: [...(build.extra || []), ...(fight.extra || [])] };
  }

  function sideTotals(aniilog, data, entry, side, fight = {}) {
    const model = window.AniilogsDamage;
    if (!model?.statTotals || !data?.forms?.[String(entry?.form_id)]) return null;
    return model.statTotals(data, aniilog, String(entry.form_id), buildOptions(aniilog, data, entry, side, fight));
  }

  // A team member's Stats-tab build, copied onto a 1v1 side.
  function copyBuild(side, member, cap) {
    side.level = Math.round(clamp(member?.level ?? cap, 1, cap, cap));
    side.potential = member?.potential ?? 0;
    side.starUp = member?.starUp || null;
    side.heldItem = member?.heldItem || null;
    side.personality = member?.personality || [];
    side.perfect = Boolean(member?.perfect);
    side.formResearch = member?.formResearch || [];
    side.coreUpgraded = Boolean(member?.coreUpgraded);
    side.formsCaught = member?.formsCaught ?? null;
    side.prismanaCaught = member?.prismanaCaught ?? null;
  }

  // --- Elements -------------------------------------------------------------------------------------

  function elementId(data, name) {
    const wanted = String(name || "").toLowerCase();
    return Object.entries(data?.elements || {}).find(([, element]) =>
      String(element.name).toLowerCase() === wanted || String(element.key).toLowerCase() === wanted)?.[0] || null;
  }

  function entryElementIds(data, entry) {
    const form = data?.forms?.[String(entry?.form_id)];
    if (form?.elements?.length) return form.elements.map(String);
    return (entry?.elements || []).map((element) => elementId(data, element.name)).filter(Boolean);
  }

  // CombatActionTool: the attack's multiplier against each defending element, multiplied together.
  // In PvP the duel buff (11158) softens the result once: a net advantage x0.9, a net disadvantage / 0.9,
  // mixed stays 1 (expected: no scene turns the buff on yet; same values as type-matchups.js).
  function elementFactor(data, attackElement, defenderIds, pvp = false) {
    const against = data?.elements?.[attackElement]?.against || {};
    let side = 1;
    const factor = defenderIds.reduce((product, id) => {
      const value = Number(against[id]) || 1;
      side *= value > 1 ? 2 : value < 1 ? 0.5 : 1;
      return product * value;
    }, 1);
    if (!pvp || Math.abs(side - 1) < 1e-9) return factor;
    return side > 1 ? factor * RULES.pvpMatchup : factor / RULES.pvpMatchup;
  }

  // --- Skills -------------------------------------------------------------------------------------

  function hitRates(data, entry, skillId) {
    const skill = (data?.forms?.[String(entry?.form_id)]?.skills || []).find((row) => String(row.id) === String(skillId));
    const operation = (skill?.mechanics?.operations || []).find((row) => row.key === "instant_dmg_rate_v");
    const values = (operation?.values || []).map(Number).filter((value) => value > 0);
    return values.length ? [...new Set(values)].sort((left, right) => left - right) : [1];
  }

  function attacks(data, entry) {
    const rows = [];
    for (const [group, list] of [["", entry?.skills], ["Ultimate", entry?.ultimates]]) {
      for (const skill of Array.isArray(list) ? list : []) {
        const combat = skill.combat;
        const id = String(skill.skill_id || skill.ultimate_id || "");
        if (!combat || !id || !(Number(combat.might) > 0) || !STAT_KEYS[combat.category]) continue;
        const rates = hitRates(data, entry, id);
        // BREAK power is the skill's own tpPower (ability_param_data), from the Team Builder data when it has it.
        const teamSkill = (data?.forms?.[String(entry?.form_id)]?.skills || []).find((row) => String(row.id) === id);
        const tpPower = Number(teamSkill?.tp_power ?? teamSkill?.break_power);
        rows.push({
          id,
          name: skill.name,
          group: group || skill.group || "Skill",
          icon: skill.icon,
          category: combat.category,
          element: elementId(data, combat.element),
          elementName: combat.element,
          elementColor: combat.element_color,
          might: Number(combat.might),
          breakRate: Number.isFinite(Number(teamSkill?.bp_rate)) ? Number(teamSkill.bp_rate)
            : Number.isFinite(Number(combat.break_power)) ? Number(combat.break_power) : 1,
          breakPower: Number.isFinite(tpPower) ? tpPower : null,
          cooldown: Math.max(Number(combat.cooldown) || 0, 0),
          epCost: Number(combat.ep_cost) || 0,
          sureCrit: Boolean(teamSkill?.sure_crit),
          rates,
        });
      }
    }
    return rows;
  }

  function chosenRate(attack) {
    const saved = Number(settings.rates[attack.id]);
    if (attack.rates.includes(saved)) return saved;
    return attack.rates.includes(1) ? 1 : attack.rates[0];
  }

  // --- Damage ---------------------------------------------------------------------------------------

  // The ATK formula 3001 gets for this attacker: its role's ATK (damage-model.js roleAttack, formula_data 3512 for
  // BREAK and 3513 for Support / REGEN / Heal, game 1.1), from the Aniilog entry's `role` (= pet_data.functionId).
  // Without the damage model loaded, ATK as is.
  function roleAttack(attacker) {
    const stats = attacker.stats || {};
    const model = window.AniilogsDamage;
    if (model?.roleAttack) return model.roleAttack(attacker.entry?.role, stats.Attack, stats.Break, attacker.level ?? attacker.side?.level);
    const atk = Math.max(stats.Attack || 0, 0);
    return { atk, base: atk, role: null, formula: null, basis: "exact", slope: 1, note: "" };
  }

  // Formula 3001 for one hit, with every modifier the scenario doesn't set left neutral (1x).
  function hpDamage(attacker, defender, attack, scenario, crit) {
    const [, defKey] = STAT_KEYS[attack.category];
    const atk = roleAttack(attacker).atk;
    const def = defender.stats[defKey] || 0;
    let damage = Math.max(atk - def, RULES.minimumShare * atk) * (chosenRate(attack) * attack.might / 10);
    damage *= elementFactor(scenario.data, attack.element, defender.elements, scenario.pvp);
    if (attacker.elements.includes(attack.element)) damage *= 1 + RULES.sameElement;
    if (crit) damage *= Math.min(RULES.critCap, 1 + RULES.critDamage);
    if (scenario.broken) damage *= 1 + scenario.brokenBonus;
    damage = Math.max(damage, 0);
    return scenario.pvp ? damage * RULES.pvpFactor : damage;
  }

  // Formula 3023 for one hit. Aniimo have no BREAK defense of their own (property_data gives pets none).
  function breakDamage(attacker, defender, attack, scenario, crit) {
    const bpAtk = attacker.stats.Break || 0;
    let damage = bpAtk * (chosenRate(attack) * attack.might / 10) * attack.breakRate;
    damage *= Math.max(1, elementFactor(scenario.data, attack.element, defender.elements, scenario.pvp));
    if (crit) damage *= Math.min(RULES.critCap, 1 + RULES.critDamage);
    return Math.max(damage, 0);
  }

  function averaged(normal, crit) {
    return normal * (1 - RULES.critRate) + crit * RULES.critRate;
  }

  // Uses the strongest attack that is off cooldown, one attack every `actionSeconds`, until the HP is gone (or the
  // time runs out). `pick` is "normal", "average" or "crit" for which damage each hit deals.
  function rotation(rows, hp, actionSeconds, pick, limit = RULES.maxSeconds) {
    const ready = new Map(rows.map((row) => [row.attack.id, 0]));
    const used = new Map();
    let time = 0;
    let left = hp;
    let dealt = 0;
    let hits = 0;
    let ep = 0;
    const order = [...rows].sort((left, right) => right[pick] - left[pick]);
    while (hits < 2000) {
      const choice = order.find((row) => ready.get(row.attack.id) <= time + 1e-9);
      if (!choice) {
        time = Math.min(...ready.values());
        continue;
      }
      if (time > limit) break;
      hits += 1;
      dealt += choice[pick];
      ep += choice.attack.epCost;
      left -= choice[pick];
      used.set(choice.attack.name, (used.get(choice.attack.name) || 0) + 1);
      ready.set(choice.attack.id, time + Math.max(choice.attack.cooldown, 0));
      if (left <= 0) return { time, hits, used, dealt, ep, ko: true };
      time += actionSeconds;
    }
    return { time: limit, hits, used, dealt, ep, ko: false };
  }


  function addModifiers(own, picked) {
    const sum = { ...(own || {}) };
    for (const [key, value] of Object.entries(picked || {})) sum[key] = (sum[key] || 0) + value;
    return sum;
  }

  // One attack through damage-model.js (Team Builder's port of formulas 3001/3023 with every bracket), with the
  // picked buffs and debuffs; falls back to the simple formula above when the model isn't loaded.
  function modelHit(attacker, defender, attack, scenario) {
    const model = window.AniilogsDamage;
    if (!model?.hit) return null;
    // Picked flat BREAK (Guardbreak Resonance) is part of the attacker's BREAK stat, which its ATK may use too.
    const stats = { ...attacker.stats, Break: (attacker.stats.Break || 0) + (Number(scenario.attackerMods?.bp_atk_fix) || 0) };
    const used = roleAttack({ ...attacker, stats });
    const side = (model, picked) => ({
      atk: model === attacker ? used.atk : model.stats.Attack || 0,
      pdef: model.stats.Defense || 0,
      mdef: model.stats["Magic Defense"] || 0,
      breakAtk: (model === attacker ? stats : model.stats).Break || 0,
      breakDef: 0,
      elements: model.elements,
      modifiers: addModifiers(model.modifiers, picked),
    });
    const attackerMods = { ...(scenario.attackerMods || {}) };
    if (scenario.broken && scenario.brokenBonus) attackerMods.dmg_break_add_ratio = (attackerMods.dmg_break_add_ratio || 0) + scenario.brokenBonus;
    const type = attack.group === "Normal" ? "basic" : attack.group === "Ultimate" ? "ultimate" : "skill";
    const result = model.hit(side(attacker, attackerMods), side(defender, addModifiers(attacker.onTarget, scenario.defenderMods)), {
      might: attack.might,
      // BREAK (formula 3023): the skill's Might times its bpRate; tpPower only drains toughness.
      breakRate: attack.breakRate,
      element: attack.element,
      category: attack.category === "Magic" ? "Magical" : "Physical",
      type,
      hitShare: chosenRate(attack),
      sureCrit: attack.sureCrit,
    }, {
      elements: scenario.data?.elements,
      sameElementBonus: scenario.data?.combat?.same_element_bonus,
      elementKeys: scenario.data?.combat?.element_damage_keys,
      broken: scenario.broken,
      pvp: scenario.pvp,
    });
    // The working starts with the ATK that went in, when the role changes it or says how it's used.
    if (result && used.note) result.steps = [{ label: `ATK used: ${used.note}`, value: used.atk, basis: used.basis, whole: true }, ...(result.steps || [])];
    return result;
  }

  // The two skills a side has equipped (columns view): the Core skill stands at corePlace, the picks at the other places.
  function equippedIds(data, side) {
    const core = (data?.forms?.[String(side.formId)]?.skills || []).find((skill) => skill.type === "skill" && skill.core);
    return new Set([0, 1].map((place) => String((core && side.corePlace === place ? core.id : side.activeSkills?.[place]) || "")).filter(Boolean));
  }

  const hitsFor = (bar, breakPerHit) => (bar && breakPerHit > 0 ? Math.ceil(bar / breakPerHit) : null);

  function matchup(aniilog, data, attackerSide, defenderSide, scenario) {
    const attacker = sideModel(aniilog, data, attackerSide, { rules: scenario.rules, extra: scenario.attackerExtra });
    const defender = sideModel(aniilog, data, defenderSide, { rules: scenario.rules, extra: scenario.defenderExtra });
    if (!attacker.entry || !defender.entry) return null;
    const maxHp = defender.stats.HP || 0;
    const equipped = scenario.equipped ? equippedIds(data, attackerSide) : null;
    const isUsed = (attack) => !settings.off[attack.id] && (!equipped || attack.group === "Normal" || attack.group === "Ultimate" || equipped.has(attack.id));
    const breakBar = defender.breakBar ?? window.AniilogsDamage?.breakBar?.(data, defender.level) ?? null;
    const rows = attacks(data, attacker.entry).map((attack) => {
      const result = modelHit(attacker, defender, attack, scenario);
      if (result) {
        // A hit that always crits has no lower "no crit" value.
        const sure = result.critChance >= 1;
        return {
          attack,
          normal: sure ? result.crit : result.hit,
          crit: result.crit,
          average: result.average,
          // Toughness: how much of the target's toughness (stagger) gauge one hit drains, before the level gap.
          toughness: attack.breakPower === null || !window.AniilogsDamage?.toughnessDrain
            ? NaN : window.AniilogsDamage.toughnessDrain(attack.breakPower, { hitShare: chosenRate(attack) }),
          breakNormal: sure ? result.breakCrit ?? result.break : result.break,
          breakAverage: result.break + (result.critChance || 0) * ((result.breakCrit ?? result.break) - result.break),
          hitsToBreak: hitsFor(breakBar, result.break + (result.critChance || 0) * ((result.breakCrit ?? result.break) - result.break)),
          critChance: result.critChance,
          critMultiplier: result.critMultiplier,
          steps: result.steps || [],
          ignored: result.ignored || "",
          enabled: isUsed(attack),
        };
      }
      const normal = hpDamage(attacker, defender, attack, scenario, false);
      const crit = hpDamage(attacker, defender, attack, scenario, true);
      const breakNormal = breakDamage(attacker, defender, attack, scenario, false);
      const breakCrit = breakDamage(attacker, defender, attack, scenario, true);
      return {
        attack,
        normal,
        crit,
        average: averaged(normal, crit),
        breakNormal,
        breakAverage: averaged(breakNormal, breakCrit),
        steps: [],
        enabled: isUsed(attack),
      };
    });
    const startHp = maxHp * (scenario.startHp / 100);
    const enabled = rows.filter((row) => row.enabled);
    const plan = (pick, limit) => enabled.length ? rotation(enabled, startHp, scenario.actionSeconds, pick, limit) : null;
    return {
      attacker,
      defender,
      maxHp,
      startHp,
      breakBar,
      rows,
      average: plan("average"),
      normal: plan("normal"),
      crit: plan("crit"),
      breakWindow: scenario.broken && enabled.length
        ? rotation(enabled, Infinity, scenario.actionSeconds, "average", RULES.breakTime - 1e-6)
        : null,
    };
  }

  function sideModel(aniilog, data, side, fight = {}) {
    const entry = (aniilog?.entries || []).find((row) => String(row.form_id) === String(side.formId)) || null;
    const totals = entry ? sideTotals(aniilog, data, entry, side, fight) : null;
    const fixed = entry && fight.rules ? window.AniilogsDamage?.fixedBuild?.(data, fight.rules, entry.form_id, entry.role) : null;
    return {
      entry,
      side,
      fixed,
      level: totals?.level ?? side.level,
      breakBar: fixed?.breakBar ?? null,
      stats: entry ? sideStats(aniilog, data, entry, side, totals) : {},
      elements: entry ? entryElementIds(data, entry) : [],
      // Damage bonuses the build itself carries (held item, Star-Up, personality), beside the picked buffs.
      modifiers: totals?.modifiers || {},
      // What its held item does to the enemy it hits.
      onTarget: totals?.target || {},
    };
  }

  // --- Rendering ------------------------------------------------------------------------------------

  function change(rerender, update) {
    return (event) => {
      update(event.target);
      saveSettings();
      rerender();
    };
  }

  function numberField(label, value, { min, max, step = 1, suffix = "" }, onChange) {
    const wrap = el("label", "duel-field");
    wrap.append(el("span", "", label));
    const input = el("input");
    input.type = "number";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.inputMode = "decimal";
    input.addEventListener("change", onChange);
    wrap.append(input);
    if (suffix) wrap.append(el("small", "", suffix));
    return wrap;
  }

  function aniimoSelect(options, side, rerender, label = "Aniimo") {
    const select = el("select", "duel-aniimo-select");
    select.setAttribute("aria-label", label);
    const blank = el("option", "", "Pick an Aniimo");
    blank.value = "";
    select.append(blank);
    const team = options.members.filter((formId, index, list) => formId && list.indexOf(formId) === index);
    const groups = [];
    if (team.length) groups.push(["Your team", team]);
    groups.push(["All Aniimo", (options.aniilog.entries || []).map((entry) => String(entry.form_id))]);
    for (const [label, ids] of groups) {
      const group = el("optgroup");
      group.label = label;
      for (const formId of ids) {
        const entry = options.aniilog.entries.find((row) => String(row.form_id) === formId);
        if (!entry) continue;
        const option = el("option", "", options.formLabel(entry, options.data.forms?.[formId]));
        option.value = formId;
        option.dataset.aniimoLink = formId;
        // Extra words the picker's filter matches: elements and the Aniilog number.
        option.dataset.search = [...(entry.elements || []).map((item) => item.name), entry.aniilog_number].filter(Boolean).join(" ");
        option.selected = formId === String(side.formId) && (label === "Your team" || !team.includes(formId));
        group.append(option);
      }
      select.append(group);
    }
    select.addEventListener("change", change(rerender, (target) => {
      side.formId = target.value;
      // A team member brings the level and potential from its Build tab.
      const member = options.memberStats?.[target.value];
      if (member) copyBuild(side, member, options.aniilog.stat_growth?.level_cap || 70);
    }));
    // Type-to-filter on top of the select (aniimo-picker.js); the select still drives the change.
    return window.AniilogsPicker?.enhance(select, { placeholder: "Type a name, form or element", emptyText: "No Aniimo match" })?.wrap || select;
  }

  // What counts for one side of this fight: the mode's fixed builds, and your own Bonuses on your side.
  function fightOf(options, key) {
    const mode = FIXED_RULES[settings.rules]?.[1] || "duel";
    return { rules: settings.rules, extra: key === "you" ? window.AniilogsBonuses?.extra?.(options.data, mode) || [] : [] };
  }

  // "Lv 60 · Star-Up 5-2 · Potential: HP 8, ATK 16, ..." of a fixed build, in the page's language.
  function renderFixedBuild(data, fixed) {
    const line = el("p", "duel-note duel-fixed-build");
    line.dataset.i18nSkip = "";
    line.textContent = [say("Fixed build: Lv {level}", { level: fixed.level }),
      fixed.starUp ? `${word("Star-Up")} ${fixed.starUp.stage}-${fixed.starUp.level}` : say("no Star-Up"),
      `${word("Potential")}: ${Object.entries(fixed.potential).map(([stat, points]) => `${word(stat)} ${points}`).join(", ")}`].join(" · ");
    return line;
  }

  function renderSide(options, key, title, rerender) {
    const side = settings[key];
    const fight = fightOf(options, key);
    const model = sideModel(options.aniilog, options.data, side, fight);
    const card = el("section", `duel-side is-${key}`);
    const head = el("header", "duel-side-head");
    head.append(el("h3", "", title));
    // The picked Aniimo's own page ("take me there", /aniimo-link.js).
    const link = model.entry && window.AniilogsAniimoLink?.create(String(model.entry.form_id), options.formLabel(model.entry, options.data.forms?.[String(model.entry.form_id)]));
    if (link) head.append(link);
    if (model.entry?.icon) {
      const icon = el("img", "duel-side-icon");
      icon.src = options.contentUrl ? options.contentUrl(model.entry.icon) : model.entry.icon;
      icon.alt = "";
      icon.loading = "lazy";
      head.prepend(icon);
    }
    card.append(head, aniimoSelect(options, side, rerender, title));
    if (model.fixed) card.append(renderFixedBuild(options.data, model.fixed));
    else if (fight.rules && model.entry) card.append(el("p", "duel-note", say("The game has no fixed build for {name}, so its own build counts.", { name: word(model.entry.name) })));
    // A fixed build leaves only the held item and the personality to you: your own build folds away.
    const own = model.fixed ? el("details", "duel-own-build") : card;
    if (model.fixed) own.append(el("summary", "", "Your own build: only the held item’s effects and the personality count"));
    const fields = el("div", "duel-side-fields");
    fields.append(
      numberField("Level", side.level, { min: 1, max: options.aniilog.stat_growth?.level_cap || 70 }, change(rerender, (target) => {
        side.level = Math.round(clamp(target.value, 1, options.aniilog.stat_growth?.level_cap || 70, 70));
      })),
    );
    own.append(fields);
    // Per-stat potential, Star-Up and held item (potential-editor.js).
    const editor = window.AniilogsPotentialEditor;
    if (editor && model.entry) {
      own.append(editor.render({
        data: options.data, aniilog: options.aniilog, formId: String(side.formId), build: side,
        totals: sideTotals(options.aniilog, options.data, model.entry, side),
        onChange: (next) => {
          Object.assign(side, { potential: next.potential, starUp: next.starUp ?? null, heldItem: next.heldItem ?? null, perfect: Boolean(next.perfect), formResearch: next.formResearch || [],
            coreUpgraded: Boolean(next.coreUpgraded), formsCaught: next.formsCaught ?? null, prismanaCaught: next.prismanaCaught ?? null });
          saveSettings();
          rerender();
        },
      }));
    }
    if (own !== card) card.append(own);
    if (model.entry) {
      const chips = el("div", "duel-elements");
      for (const id of model.elements) {
        const element = options.data.elements?.[id];
        const chip = el("span", "duel-element-chip", element?.name || id);
        if (element?.color) chip.style.setProperty("--chip", element.color);
        chips.append(chip);
      }
      card.append(chips);
      const stats = el("dl", "duel-stats");
      for (const [label, display] of SHOWN_STATS) {
        if (!(label in model.stats)) continue;
        const pair = el("div");
        pair.append(el("dt", "", display), el("dd", "", whole(model.stats[label])));
        stats.append(pair);
      }
      card.append(stats);
      // Role and the ATK its hits use (roleAttack), when the role changes it.
      const used = roleAttack(model);
      if (used.role) {
        const roleLine = el("p", "duel-note", say("Role: {label}.", { label: word(used.role.label) }));
        if (Math.round(used.atk) !== Math.round(used.base)) roleLine.textContent += ` ${say("Its hits use ATK {atk} (formula {formula}{value}).", { atk: whole(used.atk), formula: used.role.formula, value: used.basis === "inferred" ? word(", not verified: inferred") : "" })}`;
        card.append(roleLine);
      }
    }
    return card;
  }

  function renderScenario(options, rerender) {
    const box = el("section", "duel-scenario");
    box.append(el("h3", "", "Scenario"));
    const fields = el("div", "duel-scenario-fields");
    if (options.data.pvp?.rules) {
      const rules = el("label", "duel-field duel-rules");
      const pick = el("select", "team-select");
      rulePicks().forEach(([id, name]) => {
        const option = el("option", "", name);
        option.value = id;
        option.selected = rulesPick(settings.rules) === id;
        pick.append(option);
      });
      pick.setAttribute("aria-label", "Builds");
      pick.addEventListener("change", change(rerender, (target) => { settings.rules = rulesOf(target.value); }));
      rules.append(el("span", "", "Builds"), window.AniilogsPicker?.enhance(pick, { placeholder: "Type to filter", emptyText: "No matches" })?.wrap || pick);
      fields.append(rules);
    }
    fields.append(numberField("Opponent starts at", settings.startHp, { min: 1, max: 100, suffix: "% HP" }, change(rerender, (target) => {
      settings.startHp = clamp(target.value, 1, 100, 100);
    })));
    const broken = el("label", "duel-check");
    const brokenInput = el("input");
    brokenInput.type = "checkbox";
    brokenInput.checked = settings.broken;
    brokenInput.addEventListener("change", change(rerender, (target) => {
      settings.broken = target.checked;
    }));
    broken.append(brokenInput, el("span", "", `Opponent is broken (lasts ${RULES.breakTime} s)`));
    fields.append(broken);
    if (settings.broken) {
      fields.append(numberField("Extra damage while broken", Math.round(settings.brokenBonus * 100), { min: 0, max: 500, suffix: "%" }, change(rerender, (target) => {
        settings.brokenBonus = clamp(target.value, 0, 500, 0) / 100;
      })));
    }
    const pvp = el("label", "duel-check");
    const pvpInput = el("input");
    pvpInput.type = "checkbox";
    pvpInput.checked = settings.pvp || Boolean(settings.rules);
    pvpInput.disabled = Boolean(settings.rules);
    pvpInput.addEventListener("change", change(rerender, (target) => {
      settings.pvp = target.checked;
    }));
    pvp.append(pvpInput, el("span", "", `PvP (the game scales PvP damage to ${Math.round(RULES.pvpFactor * 100)}%; matchups use the expected PvP values)`));
    fields.append(pvp, numberField("Time per attack", settings.actionSeconds, { min: 0.3, max: 5, step: 0.1, suffix: "s" }, change(rerender, (target) => {
      settings.actionSeconds = clamp(target.value, 0.3, 5, 1);
    })));
    box.append(fields);
    const notes = el("p", "duel-note");
    notes.textContent = settings.broken
      ? "Each enemy sets its own bonus for being broken (bosses show it on their BREAK bar), so enter it if you know it. 0% means no bonus."
      : "Time per attack is how long one attack takes before the next. Animation times aren't in the game data, so 1 s is a stand-in.";
    box.append(notes);
    if (settings.rules) {
      box.append(el("p", "duel-note", settings.rules === "fair"
        ? "In a Fair Match every Aniimo gets the game’s fixed build, plus extra ATK, Crit Rate and Final Damage, and more by role. Your held item’s stats, Form Research and upgraded skills don’t count."
        : "In Egg Heist against players every Aniimo gets the game’s fixed build, plus extra HP, ATK and Crit Rate, and more by role. Your held item’s stats, Form Research and upgraded skills don’t count."),
      el("p", "duel-note", "These values are from the game’s own tables. They haven’t been compared with a real match."));
    }
    return box;
  }

  function verdictText(you, foe) {
    const mine = you?.average;
    const theirs = foe?.average;
    if (!mine || !theirs) return "";
    if (mine.ko && (!theirs.ko || mine.time < theirs.time)) return `You win the race: KO in ${seconds(mine.time)} vs ${seconds(theirs.time)}.`;
    if (theirs.ko && (!mine.ko || theirs.time < mine.time)) return `The opponent wins the race: KO in ${seconds(theirs.time)} vs ${seconds(mine.time)}.`;
    if (mine.ko && theirs.ko) return `Dead even: both KO in ${seconds(mine.time)}.`;
    return `Neither side KOs within ${RULES.maxSeconds} s.`;
  }

  function planSummary(result, label) {
    const box = el("div", "duel-plan");
    if (!result?.average) {
      box.append(el("p", "duel-note", "Turn on at least one attack."));
      return box;
    }
    const { average, normal, crit } = result;
    const head = el("p", "duel-plan-head");
    const strong = el("strong", "", average.ko ? `KO in ${average.hits} hit${average.hits === 1 ? "" : "s"} · ${seconds(average.time)}` : `No KO in ${RULES.maxSeconds} s`);
    head.append(strong, ` ${label}`);
    const range = el("p", "duel-plan-range");
    range.textContent = `No crits: ${normal.ko ? `${normal.hits} hits, ${seconds(normal.time)}` : "no KO"} · Every hit crits: ${crit.ko ? `${crit.hits} hits, ${seconds(crit.time)}` : "no KO"}`;
    const used = el("p", "duel-plan-used");
    used.textContent = say("Uses {value}{value2}", {
      value: [...average.used].map(([name, count]) => `${word(name)} ×${count}`).join(", "),
      value2: average.ep ? ` ${say("· spends {ep} EP (EP isn’t limited here)", { ep: whole(average.ep) })}` : "",
    });
    box.append(head, range, used);
    if (result.breakWindow) {
      const window = el("p", "duel-plan-break");
      window.textContent = `During the ${RULES.breakTime} s break: ${result.breakWindow.hits} hits for ${percent(result.breakWindow.dealt / result.maxHp * 100)} of max HP.`;
      box.append(window);
    }
    return box;
  }

  // The attack tables sort by a column header (both directions' tables by the same one); until one is clicked the
  // attacks stay in the game's order. Not saved.
  let attackSort = { key: "", order: "asc" };
  function renderAttackTable(options, result, rerender) {
    const table = el("div", "duel-table");
    table.setAttribute("role", "table");
    const head = el("div", "duel-row is-head");
    head.setAttribute("role", "row");
    const hpShare = (value) => result.maxHp ? value / result.maxHp * 100 : NaN;
    const toKo = (value) => value > 0 ? Math.ceil(result.startHp / value) : Infinity;
    const finite = (value) => (Number.isFinite(value) ? value : null);
    // each column's sort value and the order it starts in (names A–Z, damage highest first, hits and cooldowns fewest first)
    const columns = [
      { label: "" },
      { label: "Attack", natural: "asc", value: (row) => row.attack.name },
      { label: "Hit", natural: "desc", value: (row) => chosenRate(row.attack) },
      { label: "Cooldown", natural: "asc", value: (row) => row.attack.cooldown || null },
      { label: "Damage", natural: "desc", value: (row) => finite(row.normal) },
      { label: "With crit", natural: "desc", value: (row) => finite(row.crit) },
      { label: "Average", natural: "desc", value: (row) => finite(row.average) },
      { label: "Hits to KO", natural: "asc", value: (row) => finite(toKo(row.average)) },
      { label: "BREAK dmg", natural: "desc", value: (row) => finite(row.breakAverage) },
      { label: "Hits to BREAK*", natural: "asc", value: (row) => finite(row.hitsToBreak) },
    ];
    const sorter = window.AniilogsTableSort;
    columns.forEach((column) => {
      const cell = el("span", "", column.value && sorter ? "" : column.label);
      cell.setAttribute("role", "columnheader");
      if (column.value && sorter) {
        sorter.fillHeader(cell, column.label, {
          active: attackSort.key === column.label, order: attackSort.order, className: "duel-sort",
          onSort: () => { attackSort = sorter.nextSort(attackSort, column.label, column.natural); rerender(); },
        });
      }
      head.append(cell);
    });
    table.append(head);
    const sortedBy = columns.find((column) => column.value && column.label === attackSort.key);
    const rows = sortedBy && sorter ? sorter.sortRows(result.rows, sortedBy.value, attackSort.order) : result.rows;
    for (const row of rows) {
      // Which direction this table is, so opening an attack's working opens it on this side only.
      const stepKey = `${result.attacker.side === settings.you ? "you" : "foe"}:${row.attack.id}`;
      const line = el("div", `duel-row${row.enabled ? "" : " is-off"}`);
      line.setAttribute("role", "row");
      const toggle = el("input");
      toggle.type = "checkbox";
      toggle.checked = row.enabled;
      toggle.title = "Use this attack in the KO plan";
      toggle.setAttribute("aria-label", `Use ${row.attack.name}`);
      toggle.addEventListener("change", change(rerender, (target) => {
        if (target.checked) delete settings.off[row.attack.id];
        else settings.off[row.attack.id] = true;
      }));
      const name = el("button", "duel-attack");
      name.type = "button";
      name.setAttribute("aria-expanded", String(Boolean(settings.steps[stepKey])));
      name.title = "Show how this was worked out";
      name.addEventListener("click", change(rerender, () => {
        if (settings.steps[stepKey]) delete settings.steps[stepKey];
        else settings.steps[stepKey] = true;
      }));
      const title = el("strong", "", row.attack.name);
      const meta = el("small", "", [row.attack.group, row.attack.category, row.attack.elementName].filter(Boolean).join(" · "));
      if (row.attack.elementColor) name.style.setProperty("--chip", row.attack.elementColor);
      name.append(title, meta);
      let rate;
      if (row.attack.rates.length > 1) {
        rate = el("select", "duel-rate");
        rate.setAttribute("aria-label", `${row.attack.name} hit strength`);
        for (const value of row.attack.rates) {
          const option = el("option", "", `${Math.round(value * 100)}%`);
          option.value = String(value);
          option.selected = value === chosenRate(row.attack);
          rate.append(option);
        }
        rate.title = "This attack's hits use these shares of its Might in the game data (for example a stronger follow-up or a dodge bonus).";
        rate.addEventListener("change", change(rerender, (target) => {
          settings.rates[row.attack.id] = Number(target.value);
        }));
        rate = window.AniilogsPicker?.enhance(rate, { placeholder: "%", emptyText: "No matches" })?.wrap || rate;
      } else {
        rate = el("span", "", `${Math.round(row.attack.rates[0] * 100)}%`);
      }
      rate.classList.add("duel-cell-rate");
      const cells = [
        toggle,
        name,
        rate,
        el("span", "", row.attack.cooldown ? `${row.attack.cooldown} s` : "–"),
        el("span", "duel-num", percent(hpShare(row.normal))),
        el("span", "duel-num", percent(hpShare(row.crit))),
        el("span", "duel-num is-key", percent(hpShare(row.average))),
        el("span", "duel-num", Number.isFinite(toKo(row.average)) ? String(toKo(row.average)) : "–"),
        el("span", "duel-num", whole(row.breakAverage)),
        el("span", "duel-num duel-unverified", Number.isFinite(row.hitsToBreak) ? String(row.hitsToBreak) : "–"),
      ];
      cells.forEach((cell, index) => {
        cell.setAttribute("role", "cell");
        if (index > 1) cell.dataset.label = ["", "", "Hit", "Cooldown", "Damage", "With crit", "Average", "Hits to KO", "BREAK dmg", "Hits to BREAK*"][index];
      });
      line.append(...cells);
      table.append(line);
      if (settings.steps[stepKey] && row.steps?.length) table.append(renderSteps(row, result));
    }
    return table;
  }

  function renderDirection(options, result, title, rerender) {
    const section = el("section", "duel-direction");
    section.append(el("h3", "", title));
    if (!result) {
      section.append(el("p", "duel-note", "Pick both Aniimo to see the numbers."));
      return section;
    }
    const target = settings.startHp < 100 ? ` ${say("from {value} HP", { value: percent(settings.startHp, 0) })}` : "";
    section.append(planSummary(result, say("({startHp} HP{target}, average with crits)", { startHp: whole(result.startHp), target })));
    section.append(renderAttackTable(options, result, rerender));
    const bar = result.breakBar;
    if (Number.isFinite(bar)) {
      const line = el("p", "duel-dev");
      line.append(el("span", "duel-dev-badge", "Not verified"), ` * ${say("The opponent's BREAK bar at Lv {level} is {bar} (formula 3110). Hits to BREAK counts one attack over and over (average BREAK with crits). Not yet checked in the game: use one attack on a same-level Aniimo until it’s BREAKed, then compare the count with this column.", { level: result.defender.level, bar: whole(bar) })}`);
      section.append(line);
    }
    return section;
  }

  // With nothing picked yet, your side starts as the first Aniimo on your team (at its Stats-tab level).
  function defaultYourAniimo(options) {
    const formId = options.members?.[0];
    if (settings.you.formId || !formId) return;
    settings.you.formId = formId;
    copyBuild(settings.you, options.memberStats?.[formId], options.aniilog.stat_growth?.level_cap || 70);
  }

  // --- Buffs and debuffs from your team ------------------------------------------------------------

  const PERCENT_KEY = /(_rate|_ratio|_p)(_v)?$/u;

  // What can apply in this 1v1: everything your Aniimo brings itself, and from teammates only what reaches your
  // Aniimo (team and active-Aniimo buffs) or the opponent (debuffs). A teammate's own self buffs don't count.
  // Held items aren't listed: the one picked on each side already counts through its build (sideModel).
  const TEAM_WIDE = new Set(["ally", "player", "active Aniimo", "enemy"]);

  function teamEffects(options) {
    const model = window.AniilogsDamage;
    if (!model?.options) return [];
    const you = String(settings.you.formId || "");
    const formIds = [...new Set([...(options.members || []), you].filter(Boolean).map(String))];
    const effects = [];
    // Effects whose amount scales with the caster's stat (e.g. "+28–49% depending on ATK") get it from that
    // caster's card stats: your Aniimo at its 1v1 level and potential, a teammate at its Stats-tab settings.
    const casterStats = new Map();
    const fight = { rules: options.data.pvp?.rules ? settings.rules : "" };
    const statsFor = (formId) => {
      const key = String(formId);
      if (!casterStats.has(key)) {
        const source = key === you ? settings.you : options.memberStats?.[key] || {};
        const entry = (options.aniilog.entries || []).find((row) => String(row.form_id) === key);
        const totals = entry ? sideTotals(options.aniilog, options.data, entry, source, key === you ? fightOf(options, "you") : fight) : null;
        casterStats.set(key, totals?.total || null);
      }
      return casterStats.get(key);
    };
    for (const raw of model.options(options.data, formIds)) {
      if (raw.source?.kind === "held item") continue;
      if (fight.rules && raw.source?.kind === "upgrade") continue;
      if (String(raw.form_id) !== you && !TEAM_WIDE.has(raw.who)) continue;
      let effect = raw;
      if (raw.scaling && !(raw.values || []).length && model.scaledValue) {
        const value = model.scaledValue(raw.scaling, statsFor(raw.form_id), raw.scaling.bases?.length || 1);
        const range = model.scaledRange?.(raw.scaling);
        effect = {
          ...raw,
          values: Number.isFinite(value) ? [value] : [],
          scaledNote: range ? say("scales with {stat}", { stat: word(raw.scaling.stat) }) : "",
        };
      }
      effects.push(effect);
    }
    return mergedEffects(effects);
  }

  // The attribute a picked effect adds to, with the element it is limited to ("crit_dmg_v@6", damage-model.js).
  const pickedKey = (effect) => (effect.element ? `${effect.key}@${effect.element}` : effect.key);
  const sideOf = (effect) => (effect.who === "enemy" ? "foe" : "you");

  // A buff is on an Aniimo once, however many skills give it: one row per buff, amount and side, with the strongest
  // amount. `ids`: every id it had as a row of its own (a saved tick can name any of them); `from`: what gives it.
  function mergedEffects(effects) {
    const rows = new Map();
    const strength = (effect) => Math.abs(Number(effect.values?.[effect.values.length - 1]) || 0);
    for (const effect of effects) {
      const swap = `${sideOf(effect)}|${effect.buff_id}|${effect.key}`;
      const key = `${swap}|${effect.nth || 1}`;
      const row = rows.get(key);
      const best = !row || strength(effect) > strength(row) ? effect : row;
      rows.set(key, { ...best, swap, id: row?.id || effect.id, ids: [...new Set([...(row?.ids || []), effect.id])],
        stacks: Math.max(row?.stacks || 1, effect.stacks || 1), from: [...(row?.from || []), effect] });
    }
    return [...rows.values()];
  }

  // The stacks picked of an effect, 0 when it is off.
  function pickedStacks(effect, picks = settings.buffs) {
    return (effect.ids || [effect.id]).map((id) => Number(picks[id]) || 0).find(Boolean) || 0;
  }

  // Off for this effect and, when it is one of two amounts that replace each other, for the other one.
  function unpick(effect, effects, picks = settings.buffs) {
    for (const row of effects) {
      if (row === effect || (row.swap === effect.swap && (row.instead || effect.instead))) row.ids.forEach((id) => delete picks[id]);
    }
  }

  // Every id a buff has in the data, on any Aniimo: a saved tick that isn't among them is from before the buff moved.
  let dataIds = { data: null, ids: null };
  function carryPicks(options, effects, picks = settings.buffs) {
    const model = window.AniilogsDamage;
    if (!model?.carryTicks || !Object.keys(picks).length) return false;
    if (dataIds.data !== options.data) {
      dataIds = { data: options.data, ids: new Set(model.options(options.data, Object.keys(options.data?.forms || {})).map((row) => row.id)) };
    }
    const moved = model.carryTicks(picks, effects.flatMap((effect) => effect.ids), (key) => dataIds.ids.has(key));
    // Of two amounts that replace each other only one stays picked.
    if (moved) {
      for (const effect of effects) {
        const stacks = effect.instead ? pickedStacks(effect, picks) : 0;
        if (!stacks) continue;
        unpick(effect, effects, picks);
        picks[effect.id] = stacks;
      }
    }
    return moved;
  }

  // The strongest listed level of an effect, times the stacks picked.
  function effectValue(effect, picks = settings.buffs) {
    const values = (effect.values || []).map(Number).filter(Number.isFinite);
    if (!values.length) return null;
    const value = values[values.length - 1];
    const stacks = Math.min(Math.max(pickedStacks(effect, picks), 1), effect.stacks || 1);
    return value * stacks;
  }

  // Picked effects summed per holder: your side (self, ally, player, active Aniimo) and the opponent (enemy).
  function pickedModifiers(effects, picks = settings.buffs) {
    const mods = { you: {}, foe: {} };
    for (const effect of effects) {
      if (!pickedStacks(effect, picks)) continue;
      const value = effectValue(effect, picks);
      if (value === null) continue;
      const side = mods[sideOf(effect)];
      const key = pickedKey(effect);
      side[key] = (side[key] || 0) + value;
    }
    return mods;
  }

  function formatEffect(effect, value) {
    if (value === null) return "(amount not in the data)";
    const percent = PERCENT_KEY.test(effect.key) || Math.abs(value) < 1;
    const amount = percent ? `${Math.round(value * 1000) / 10}%` : `${Math.round(value * 10) / 10}`;
    return `${value >= 0 && effect.key !== "crit_rate_v_force_set" ? "+" : ""}${amount}`;
  }

  const WHO_LABELS = Object.freeze({ self: "Self", ally: "Allies", player: "Allies", "active Aniimo": "Active Aniimo", enemy: "Enemies", target: "Affected targets" });

  function renderBuffs(options, effects, rerender) {
    const section = el("section", "duel-buffs");
    const head = el("header", "duel-buffs-head");
    head.append(el("h3", "", "Buffs and debuffs"), el("p", "duel-note", "From the Aniimo on your team: their skills, Ultimates and traits. Buffs go on your Aniimo; debuffs go on the opponent, where they also weaken its hits on you. Each uses its strongest listed level. The held item picked on each side already counts."));
    section.append(head);
    if (!effects.length) {
      section.append(el("p", "duel-note", options.members?.length ? "Your team’s Aniimo don’t list any damage effects." : "Add Aniimo to your team on the Team page to pick their buffs and debuffs here."));
      return section;
    }
    const groups = [["On your Aniimo", effects.filter((effect) => effect.who !== "enemy")], ["On the opponent", effects.filter((effect) => effect.who === "enemy")]];
    const lists = el("div", "duel-buff-groups");
    for (const [title, rows] of groups) {
      if (!rows.length) continue;
      const group = el("div", "duel-buff-group");
      group.append(el("h4", "", title));
      for (const effect of rows) {
        const value = effectValue(effect);
        const item = el("div", `duel-buff${value === null ? " is-unknown" : ""}`);
        const label = el("label", "duel-buff-label");
        const check = el("input");
        check.type = "checkbox";
        check.checked = pickedStacks(effect) > 0;
        check.disabled = value === null;
        check.addEventListener("change", change(rerender, (target) => {
          unpick(effect, effects);
          if (target.checked) settings.buffs[effect.id] = 1;
        }));
        const copy = el("span", "duel-buff-copy");
        const entries = [...new Set(effect.from.map((row) => String(row.form_id)))]
          .map((id) => (options.aniilog.entries || []).find((row) => String(row.form_id) === id)).filter(Boolean);
        const list = (names) => [...new Set(names)].join(", ");
        copy.append(
          el("strong", "", `${word(effect.label)} ${word(formatEffect(effect, value))}`),
          el("small", "", [list(effect.from.map((row) => `${word(row.source?.name || row.name)}${row.source?.kind === "upgrade" ? ` ${word("(upgraded)")}` : ""}`)), list(entries.map((entry) => word(entry.name))), list(effect.from.map((row) => word(WHO_LABELS[row.who] || row.who))), effect.condition && word(effect.condition), effect.scaledNote, effect.basis === "inferred" ? word("not verified: inferred") : effect.basis === "by-name" ? word("not verified: matched by name") : effect.basis !== "exact" ? effect.basis : ""].filter(Boolean).join(" · ")),
        );
        label.append(check, copy);
        item.append(label);
        // Outside the label, so opening the Aniimo's page doesn't tick the buff.
        for (const entry of entries) {
          const source = window.AniilogsAniimoLink?.create(String(entry.form_id), entry.name);
          if (source) item.append(source);
        }
        if ((effect.stacks || 1) > 1 && pickedStacks(effect)) {
          const stacks = el("label", "duel-buff-stacks");
          const input = el("input");
          input.type = "number";
          input.min = "1";
          input.max = String(effect.stacks);
          input.value = String(pickedStacks(effect));
          input.setAttribute("aria-label", `${effect.label} stacks`);
          input.addEventListener("change", change(rerender, (target) => {
            unpick(effect, effects);
            settings.buffs[effect.id] = Math.round(clamp(target.value, 1, effect.stacks, 1));
          }));
          stacks.append(input, el("small", "", `of ${effect.stacks} stacks`));
          item.append(stacks);
        }
        group.append(item);
      }
      lists.append(group);
    }
    section.append(lists);
    return section;
  }

  // "How this was worked out": each multiplier the damage model applied, and how sure it is.
  function renderSteps(row, result) {
    const box = el("div", "duel-steps");
    const list = el("ol");
    for (const step of row.steps) {
      const item = el("li");
      const value = Number(step.value);
      const shown = step.whole || step.label.startsWith("Base") ? whole(value) : `×${Math.round(value * 1000) / 1000}`;
      item.append(el("span", "", step.label), el("b", "", shown));
      if (step.basis && step.basis !== "exact") item.append(el("small", "duel-step-basis", step.basis === "inferred" ? "not verified: inferred" : step.basis === "by-name" ? "not verified: matched by name" : step.basis));
      list.append(item);
    }
    const crit = Number.isFinite(row.critChance)
      ? `Crit: ${Math.round(row.critChance * 100)}% chance for ×${Math.round(row.critMultiplier * 100) / 100}.`
      : "";
    const toughness = Number.isFinite(row.toughness) ? ` Toughness drained: ${Math.round(row.toughness * 10) / 10} (not verified: a separate stagger gauge).` : "";
    box.append(list, el("p", "duel-note", `One hit: ${whole(row.normal)} damage (${percent(result.maxHp ? row.normal / result.maxHp * 100 : NaN)} of max HP), ${whole(row.breakAverage)} BREAK. ${crit}${toughness}`.trim()));
    return box;
  }

  // Both directions with everything that is set. options as for render(); equipped: only the equipped skills may count.
  function calculate(options) {
    const effects = teamEffects(options);
    if (carryPicks(options, effects)) saveSettings();
    const mods = pickedModifiers(effects);
    const scenario = {
      data: options.data,
      startHp: settings.startHp,
      broken: settings.broken,
      brokenBonus: settings.broken ? settings.brokenBonus : 0,
      pvp: settings.pvp || Boolean(settings.rules),
      rules: settings.rules,
      actionSeconds: settings.actionSeconds,
      equipped: Boolean(options.columns && settings.equipped),
    };
    const yours = fightOf(options, "you").extra;
    const youHit = matchup(options.aniilog, options.data, settings.you, settings.foe, { ...scenario, attackerExtra: yours, attackerMods: mods.you, defenderMods: mods.foe });
    // The opponent's attack back on you always starts from your full HP and isn't broken.
    const foeHit = matchup(options.aniilog, options.data, settings.foe, settings.you, { ...scenario, startHp: 100, broken: false, brokenBonus: 0, defenderExtra: yours, attackerMods: mods.foe, defenderMods: mods.you });
    return { effects, youHit, foeHit };
  }

  // Your side starts as the first Aniimo on your team; modes the data has no builds for fall away.
  function prepare(options) {
    if (!options.data.pvp?.rules) settings.rules = "";
    defaultYourAniimo(options);
    team.members = [settings.you, settings.foe];
  }

  // The two sides as a team of two places, for the columns view; saveTeam keeps what was changed there.
  const team = { mode: "duel", activeSlot: 0, scenario: {}, members: [settings.you, settings.foe] };
  function saveTeam() {
    [settings.you, settings.foe] = team.members;
    saveSettings();
  }

  let bonusesOpen = false;

  function render(options) {
    prepare(options);
    const root = el("div", "duel");
    const rerender = options.rerender;
    const banner = el("p", "duel-banner");
    const strong = el("strong", "", "Assumes every attack lands.");
    banner.append(strong, ` No dodges, misses or blocks, and only the buffs and debuffs you tick below. Crits use the game's base ${Math.round(RULES.critRate * 100)}% chance for ${1 + RULES.critDamage}× damage; "Average" mixes them in, and the KO plan shows the no-crit and all-crit range too.`);
    root.append(banner);
    const setup = el("div", "duel-setup");
    setup.append(renderSide(options, "you", "Your Aniimo", rerender), renderScenario(options, rerender), renderSide(options, "foe", "Opponent", rerender));
    root.append(setup);
    const bonuses = window.AniilogsBonuses?.render?.({ data: options.data, mode: FIXED_RULES[settings.rules]?.[1] || "duel", onChange: rerender,
      isOpen: bonusesOpen, onToggle: (open) => { bonusesOpen = open; } });
    if (bonuses) root.append(bonuses);
    const { effects, youHit, foeHit } = calculate(options);
    root.append(renderBuffs(options, effects, rerender));
    const verdict = verdictText(youHit, foeHit);
    if (verdict) root.append(el("p", "duel-verdict", verdict));
    const results = el("div", "duel-results");
    results.append(
      renderDirection(options, youHit, "You → Opponent", rerender),
      renderDirection(options, foeHit, "Opponent → You", rerender),
    );
    root.append(results);
    const sources = el("p", "duel-sources");
    sources.textContent = "From the game's own scripts: HP damage formula 3001 (ATK − DEF, at least 10% of ATK, × Might ÷ 10), BREAK damage formula 3023, crits and elements from the combat code. The ATK that goes in depends on the attacker's role, as the game's role-trait tooltips say: DPS uses ATK; BREAK uses formula 3512, ATK + 0.42 × (BREAK − half of ATK), with BREAK counted up to 2.2× ATK; Support, REGEN and Heal use formula 3513, 7 × level (up to Lv 60) + 0.3 × ATK, when that is more than ATK (the “when more” part is inferred from the tooltip, not read from the game). Two elements multiply (1.6 × 1.6 = 2.56×). With PvP ticked, matchups use the expected PvP values (×1.44 and ×0.69; ×2.3 and ×0.43 with two elements) and 50 points of Counter Boost and Resistance Boost from gear are left out: the game files hold a duel-only effect that does this, but no mode uses it yet, so it isn't confirmed in play. Same-element attacks get +10%. BREAK dmg is formula 3023: BREAK stat × Might ÷ 10 × the skill’s BREAK rate, and it can crit. Hits to BREAK divides the opponent’s BREAK bar by it and isn’t checked in the game yet. Toughness (a separate stagger gauge) is in each attack’s working. Physical skills hit P.DEF and magic skills M.DEF, both with the role's ATK. Stats and damage bonuses include each side’s level, potential, Star-Up, personality and held item. EP isn't limited. Of buffs, debuffs and traits, only what you tick counts; other skill effects beyond damage aren't included.";
    root.append(sources);
    return root;
  }

  window.AniilogsDuel = Object.freeze({
    // for the columns view
    team, saveTeam, prepare, calculate, copyBuild, saveSettings, fightOf, effectValue, formatEffect, pickedStacks, clamp, percent, seconds, whole, chosenRate,
    get settings() { return settings; },
    modeOf: () => FIXED_RULES[settings.rules] || ["", "duel"],
    render, rules: RULES, hpDamage, breakDamage, roleAttack, rotation, grownStat, matchup, mergedEffects, unpick, pickedModifiers, carryPicks, rulePicks, rulesPick, rulesOf,
  });
})();
