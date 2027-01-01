// game-audit: 1.2.4238634 2026-12-25 code of formula_data 3001 3003 3004 3007 3008 3018 3023 3100 3110 3512 3513 and 3025-3030/13025-13030/23025-23030, crit and element code, duel buff 11158 (PvP matchup values: expected, not seen in play), crit rate and damage of all forms, Star-Up and held-item level tables; not in the model: 3001's and 3023's factors for CP against the recommended CP, stat changes for one skill only, a forced crit rate (all new since 1.1)
// Damage and stat model from the game's own scripts (build 3846247; re-checked against builds 3857679 to 4047363 and 4238634).
// Pure functions for the 1v1 tab, the Guide and the Team Builder Build tab; no DOM. Every rule says where it
// comes from:
//   exact   - read from the game's bytecode or tables;
//   by-name - the formula input is matched to a game attribute by its name (the code that passes it
//             in runs on the server, not in the client);
//   inferred - a reasoned reading; say so wherever it is shown.
// Sources: Data/formula_data.lua formulas 3001 (HP damage), 3512 / 3513 (the ATK a role's hits use), 3023
// (BREAK), 3003-3018 (base stats); Common/Ability/CombatActionTool.lua (crit, element matchup, elemental
// damage); AttributeCalcUtils (stat = value x (1 + percent) + flat); PetAttributeCalcUtils (what a pet's stats
// add up from).
(() => {
  const STATS = Object.freeze(["HP", "ATK", "P.DEF", "REGEN", "M.DEF", "BREAK"]);
  // Older Aniilog files label the base stats differently.
  const STAT_ALIASES = Object.freeze({
    Attack: "ATK", Defense: "P.DEF", "Magic Defense": "M.DEF", "EP Regen": "REGEN", Break: "BREAK",
  });
  // Stat -> its percent and flat attribute keys (attribute_group_data 201-206 / 235 and AttributeConst).
  const STAT_KEYS = Object.freeze({
    HP: { v: "hp_max_v", p: "hp_max_p", fix: "hp_max_fix", conv: "hp_max_conv" },
    ATK: { v: "atk_v", p: "atk_p", fix: "atk_fix", conv: "atk_conv" },
    "P.DEF": { v: "def_v", p: "def_p", fix: "def_fix", conv: "def_conv" },
    REGEN: { v: "ep_regen_force_v", p: "ep_regen_force_p", fix: "ep_regen_force_fix", conv: "ep_regen_force_conv" },
    "M.DEF": { v: "def_mag_v", p: "def_mag_p", fix: "def_mag_fix", conv: "def_mag_conv" },
    BREAK: { v: "bp_atk_v", p: "bp_atk_p", fix: "bp_atk_fix", conv: "bp_atk_conv" },
  });
  // Extra potential per stat (attribute_group_data 110-116; mergeAttributeMap adds them to iLvEx).
  const POTENTIAL_KEYS = Object.freeze({
    pet_individual_point_hp: "HP", pet_individual_point_atk: "ATK", pet_individual_point_def: "P.DEF",
    pet_individual_point_ep_regen_force: "REGEN", pet_individual_point_def_mag: "M.DEF", pet_individual_point_bp_atk: "BREAK",
  });

  // Which damage term an attribute feeds, whose value counts (the attacker's or the defender's) and how
  // sure that is. Values in one bracket add together; brackets multiply.
  const BRACKETS = Object.freeze({
    taken_dmg_inc_rate_v: { bracket: "amp", side: "attacker", basis: "by-name" },
    taken_dmg_dec_rate_v: { bracket: "amp", side: "defender", basis: "by-name" },
    final_taken_dmg_inc_rate_v: { bracket: "final", side: "attacker", basis: "by-name" },
    final_taken_dmg_dec_rate_v: { bracket: "final", side: "defender", basis: "by-name" },
    element_restraint_add_ratio: { bracket: "counter", side: "attacker", basis: "exact" },
    element_resist_add_ratio: { bracket: "resist", side: "defender", basis: "exact" },
    crit_rate_v: { bracket: "crit_rate", side: "attacker", basis: "exact" },
    crit_rate_dec_v: { bracket: "crit_rate", side: "defender", basis: "exact" },
    normal_attack_crit_inc_rate_v: { bracket: "crit_rate", side: "attacker", basis: "exact", only: "basic" },
    normal_attack_crit_dec_rate_v: { bracket: "crit_rate", side: "defender", basis: "exact", only: "basic" },
    skill_crit_inc_rate_v: { bracket: "crit_rate", side: "attacker", basis: "exact", only: "skill" },
    skill_crit_dec_rate_v: { bracket: "crit_rate", side: "defender", basis: "exact", only: "skill" },
    ultimate_crit_inc_rate_v: { bracket: "crit_rate", side: "attacker", basis: "exact", only: "ultimate" },
    ultimate_crit_dec_rate_v: { bracket: "crit_rate", side: "defender", basis: "exact", only: "ultimate" },
    // getCriticalDamageRatio adds these two when its isInBreak input is set; that it means the target is by-name.
    break_crit_inc_rate_v: { bracket: "crit_rate", side: "attacker", basis: "by-name", whenBroken: true },
    // One hit's own crit rate and BREAK bonus, set by a buff while its condition holds (Biting Wind, Turbo Boost).
    instant_crit_rate_v: { bracket: "crit_rate", side: "attacker", basis: "by-name" },
    instant_bp_add_ratio: { bracket: "break", side: "attacker", basis: "by-name" },
    crit_dmg_v: { bracket: "crit_damage", side: "attacker", basis: "exact" },
    crit_dmg_rate_dec_v: { bracket: "crit_damage", side: "defender", basis: "exact" },
    normal_attack_crit_dmg_inc_rate_v: { bracket: "crit_damage", side: "attacker", basis: "exact", only: "basic" },
    normal_attack_crit_dmg_dec_rate_v: { bracket: "crit_damage", side: "defender", basis: "exact", only: "basic" },
    skill_crit_dmg_v: { bracket: "crit_damage", side: "attacker", basis: "exact", only: "skill" },
    skill_crit_dmg_dec_rate_v: { bracket: "crit_damage", side: "defender", basis: "exact", only: "skill" },
    ultimate_crit_dmg_v: { bracket: "crit_damage", side: "attacker", basis: "exact", only: "ultimate" },
    ultimate_crit_dec_dmg_v: { bracket: "crit_damage", side: "defender", basis: "exact", only: "ultimate" },
    // CombatActionTool.getCriticalDamageRatio: above 0, it IS the crit rate (Tempestra's Tidal Rhythm: 20%).
    crit_rate_v_force_set: { bracket: "crit_force", side: "attacker", basis: "exact" },
    break_crit_dmg_v: { bracket: "crit_damage", side: "attacker", basis: "by-name", whenBroken: true },
    taken_normal_attack_dmg_inc_rate_v: { bracket: "type", side: "attacker", basis: "inferred", only: "basic" },
    taken_skill_dmg_inc_rate_v: { bracket: "type", side: "attacker", basis: "inferred", only: "skill" },
    taken_ultimate_dmg_inc_rate_v: { bracket: "type", side: "attacker", basis: "inferred", only: "ultimate" },
    taken_normal_attack_dmg_dec_rate_v: { bracket: "type", side: "defender", basis: "inferred", only: "basic" },
    taken_skill_dmg_dec_rate_v: { bracket: "type", side: "defender", basis: "inferred", only: "skill" },
    taken_ultimate_dmg_dec_rate_v: { bracket: "type", side: "defender", basis: "inferred", only: "ultimate" },
    taken_phy_dmg_inc_rate_v: { bracket: "type", side: "attacker", basis: "inferred", only: "Physical" },
    taken_mag_dmg_inc_rate_v: { bracket: "type", side: "attacker", basis: "inferred", only: "Magical" },
    taken_phy_dmg_dec_rate_v: { bracket: "type", side: "defender", basis: "inferred", only: "Physical" },
    taken_mag_dmg_dec_rate_v: { bracket: "type", side: "defender", basis: "inferred", only: "Magical" },
    dmg_break_add_ratio: { bracket: "vs_break", side: "attacker", basis: "inferred" },
    dmg_break_dec_ratio: { bracket: "vs_break", side: "defender", basis: "inferred" },
    bp_add_ratio: { bracket: "break", side: "attacker", basis: "by-name" },
    skill_bp_add_ratio: { bracket: "break", side: "attacker", basis: "by-name", only: "skill" },
    ultimate_bp_add_ratio: { bracket: "break", side: "attacker", basis: "by-name", only: "ultimate" },
    bp_reduce_rate_v: { bracket: "break", side: "defender", basis: "by-name" },
    pvp_taken_dmg_inc_rate_v: { bracket: "pvp", side: "attacker", basis: "by-name" },
    pvp_taken_dmg_dec_rate_v: { bracket: "pvp", side: "defender", basis: "by-name" },
  });
  // Breathbinder Sash: crit rate past 100% becomes crit damage (exact, CombatActionTool.getCriticalDamageRatio).
  const OVER_CRIT = "instant_over_crit_rate_to_crit_dmg";
  const ELEMENT_KEY = /^dmg_([a-z]+)_(add|dec)_ratio$/u;
  const STAT_KEY_BY_ATTR = Object.freeze(Object.fromEntries(Object.entries(STAT_KEYS)
    .flatMap(([stat, keys]) => Object.entries(keys).map(([part, key]) => [key, { stat, part }]))));

  function bracketOf(key) {
    if (BRACKETS[key]) return BRACKETS[key];
    const element = ELEMENT_KEY.exec(key);
    if (element) return { bracket: "element", side: element[2] === "add" ? "attacker" : "defender", basis: "exact", element: element[1] };
    if (STAT_KEY_BY_ATTR[key]) return { bracket: "stat", side: "holder", basis: "exact", ...STAT_KEY_BY_ATTR[key] };
    return null;
  }

  // --- Stats ------------------------------------------------------------------------------------

  function statRows(entry) {
    return Object.fromEntries((entry?.stats || [])
      .map((row) => [STAT_ALIASES[row.label] || row.label, Number(row.value)])
      .filter(([label]) => STATS.includes(label)));
  }

  // Formulas 3003/3004/3007/3008/3018 through Utils.PropertyRefreshTotal (exact): the stat's base value.
  function baseValue(growth, stat, species, level, potential) {
    const formula = growth?.stats?.[stat] || growth?.stats?.[Object.keys(STAT_ALIASES).find((old) => STAT_ALIASES[old] === stat)];
    if (!formula || !Number.isFinite(species)) return null;
    const lv = growth.level_value;
    const steps = Math.min(Math.max(level - lv.extra_from_level, 0), lv.extra_levels);
    const extra = formula.extra ? lv.extra_weight * (steps * (20 + 3 * steps) / 50) : 0;
    const levelValue = lv.per_level * level + lv.base + extra;
    return Math.floor((species + formula.offset) * (1 + growth.attribute_point_bonus * potential) / formula.divisor
      * levelValue * formula.scale);
  }

  // What a held item gives the Aniimo that is out, whoever of the team wears it: its buff stays on while the wearer is
  // off the field (isUnSummonKeep). Rows { once, key, value }: one `once` counts a single time, however many wear it.
  function givenToActive(data, { itemId, level } = {}) {
    const item = data?.held_item_catalog?.[itemId];
    if (!item) return [];
    return [...(item.core_buffs || []), ...(item.tiers || []).filter((tier) => (Number(level) || 0) >= tier.level && !tier.need_energy).flatMap((tier) => tier.buffs)]
      .flatMap((buffRow) => (buffRow.conditional_attributes || []).filter((row) => row.on === "active Aniimo" && !row.condition && !row.per_stack)
        .map(({ buff, key, value }) => ({ once: `${buff || buffRow.id}:${key}`, key, value })));
  }

  // A pet's six stats the way PetAttributeCalcUtils adds them up (exact unless noted):
  //   stat = (formula value + flat base bonuses) x (1 + % bonuses) + flat bonuses + conversions
  // The formula value uses the stat's total potential: your own (rolled + awakened, up to 20,
  // BaseProperty.indLv) plus extra potential from other sources (iLvEx: Star-Up, held-item tiers), and
  // the +4% per 4 potential uses the same total. Sources: personality traits; Star-Up (resonance) stage
  // and level; held items (base stat x (1 + level's enhance ratio), per-pet-level conversions, tiers
  // switched on at item level 10 / 15); Form Research bonuses (each researched form of the species adds its
  // entry to every Aniimo of that species, form.form_research). Not modelled: held-item talents.
  // Species points: the game uses a pet's own species points when the server sends them
  // (Utils.getBasePropertySpeciesPoint); otherwise pet_data's plus the property template's bonus. The
  // site has no owned pets, so pet_data's are the default (as on the Aniimo page) and useTemplate adds
  // the template bonus.
  // options: { level, potential: number | {stat: own points}, personality: [letter], starUp: { stage, level },
  //            heldItems: [{ itemId, level, timed }], species: {stat: points}, useTemplate, extra: [{ key, value, source }],
  //            coreUpgraded, formsCollected, rainbowForms (these three only feed CP),
  //            speciesExtra: {stat: points on top}, heldStats: false (a held item's effects only: fixed PvP builds),
  //            isOut: false (as the game's Aniimo page counts: without what only the Aniimo in the field gets) }
  // Returns { level, base, total, potential: {stat: { own, star_up, held_items, other, total }}, bonus,
  //           modifiers: {combat attribute: value} from those sources, cp }.
  function statTotals(data, aniilog, formId, options = {}) {
    const entry = aniilog?.entries?.find((row) => String(row.form_id) === String(formId));
    const form = data?.forms?.[formId];
    const growth = aniilog?.stat_growth;
    if (!entry || !form || !growth) return null;
    const level = Math.min(Math.max(Math.round(Number(options.level) || growth.level_cap), 1), growth.level_cap);
    const ownPotential = (stat) => Math.min(Math.max(Math.round(Number(typeof options.potential === "object"
      ? options.potential?.[stat] : options.potential) || 0), 0), growth.attribute_points_max);
    const species = statRows(entry);
    const template = options.useTemplate ? form.stat_template?.species_bonus || {} : {};
    const bonus = Object.fromEntries(STATS.map((stat) => [stat, { v: 0, p: 0, fix: 0, conv: 0, sources: [] }]));
    const potential = Object.fromEntries(STATS.map((stat) => [stat, { own: ownPotential(stat), star_up: 0, held_items: 0, other: 0 }]));
    const conditional = [];
    const modifiers = {};
    // Held-item effects on trigger: on the enemy hit, from the finished stats, and a max HP they set.
    const target = {};
    const fromStats = [];
    let forcedHp = null;
    const wearerRole = roleOf(entry.role)?.key || null;
    const activeOnce = new Set();
    // Where an attribute lands: a stat part, a stat's extra potential, or a combat modifier.
    const add = (key, value, source, kind = "other") => {
      if (!Number.isFinite(value)) return;
      const potentialStat = POTENTIAL_KEYS[key];
      if (potentialStat) {
        potential[potentialStat][kind] += value;
        return;
      }
      const target = STAT_KEY_BY_ATTR[key];
      if (target) {
        bonus[target.stat][target.part] += value;
        bonus[target.stat].sources.push({ source, key, value });
      } else if (bracketOf(key)) {
        modifiers[key] = (modifiers[key] || 0) + value;
      }
    };
    const traits = data.personality?.traits || [];
    (options.personality || []).forEach((letter) => {
      const trait = traits.find((row) => row.letter === letter);
      trait?.stats.forEach((stat) => stat.keys.forEach((key) => add(key, stat.value, `Personality: ${trait.name}`)));
    });
    const star = data.star_up?.[options.starUp?.stage]?.[options.starUp?.level ?? 0];
    star?.stats.forEach((stat) => stat.keys.forEach((key) => add(key, stat.value, `Star-Up ${options.starUp.stage}`, "star_up")));
    (options.heldItems || []).forEach(({ itemId, level: itemLevel, timed }) => {
      const item = data.held_item_catalog?.[itemId];
      if (!item) return;
      const levelNumber = Number(itemLevel) || 0;
      const ratio = data.held_item_levels?.[levelNumber]?.enhance_ratio || 0;
      const source = `Held item: ${item.name}`;
      if (options.heldStats !== false) item.stats.forEach((stat) => stat.keys.forEach((key) => add(key, stat.value * (1 + ratio), source, "held_items")));
      // propConversions {"level", <attr>_conv, rate}: + rate per pet level (e.g. 0.7 BREAK per level).
      item.conversions.filter((row) => row.from === "level").forEach((row) => add(row.key, row.rate * level, source, "held_items"));
      // A tier buff that changes past a stat's potential (item level 15: "doubles if ATK potential exceeds 15",
      // potential_over { stat, over, value }) waits until every potential source is counted, below.
      item.tiers.filter((tier) => levelNumber >= tier.level && !tier.need_energy)
        .forEach((tier) => tier.buffs.forEach((buffRow) => buffRow.attributes.forEach((attribute) => {
          if (attribute.potential_over) conditional.push({ attribute, source });
          else add(attribute.key, attribute.value, source, "held_items");
        })));
      // conditional_attributes (build 4157649 on): standing stats the game gates by who gets them. Counted here:
      // on "self" when the wearer's role (pet_data.functionId) is listed (Ring of Tidal Surge 5000310 / 5000311:
      // Support or REGEN), and on "active Aniimo" (5000312), since this sheet is the Aniimo while it is out; that
      // one doesn't stack, so a second copy adds nothing. Rows with a trigger (a condition or per_stack) are not
      // standing stats and stay out.
      // A core effect's plain attributes always count (Capacitous Battery 5000100: Ultimate damage +30%).
      (item.core_buffs || []).forEach((buffRow) => (buffRow.attributes || [])
        .forEach((attribute) => add(attribute.key, attribute.value, source, "held_items")));
      const gated = [...(item.core_buffs || []), ...item.tiers.filter((tier) => levelNumber >= tier.level && !tier.need_energy)
        .flatMap((tier) => tier.buffs)];
      gated.forEach((buffRow) => (buffRow.conditional_attributes || []).forEach((attribute) => {
        if (attribute.condition || attribute.per_stack) return;
        if (attribute.on !== "self" || !(attribute.roles || []).includes(wearerRole)) return;
        add(attribute.key, attribute.value, source, "held_items");
      }));
      if (options.isOut !== false) givenToActive(data, { itemId, level: itemLevel }).forEach(({ once, key, value }) => {
        if (activeOnce.has(once)) return;
        activeOnce.add(once);
        add(key, value, source, "held_items");
      });
      // `triggered`: what the item adds once its trigger is met, at full stacks. Only when the player asks (timed).
      if (timed) gated.forEach((buffRow) => (buffRow.triggered || []).forEach((effect) => {
        if (effect.on === "target") target[effect.key] = (target[effect.key] || 0) + effect.value;
        else if (effect.from) fromStats.push(effect);
        else if (effect.key === "hp_force_set") forcedHp = effect.value;
        else if (effect.key === OVER_CRIT) modifiers[OVER_CRIT] = effect.value;
        else add(effect.key, effect.value, source, "held_items");
      }));
    });
    // Form Research: options.formResearch lists the researched form ids (PetAttributeCalcUtils.getFormCollectEntryAttributeMap).
    (options.formResearch || []).forEach((researched) => {
      const row = (form.form_research || []).find((entry) => String(entry.form_id) === String(researched));
      if (row) add(row.key, row.value, `Form Research: ${row.form_label || row.form_id}`);
    });
    (options.extra || []).forEach(({ key, value, source }) => add(key, value, source || "Other"));
    // (held-item buffs that change past a stat's potential, now that every potential source is in)
    for (const { attribute, source } of conditional) {
      const parts = potential[attribute.potential_over.stat];
      const total = parts ? parts.own + parts.star_up + parts.held_items + parts.other : 0;
      add(attribute.key, total > attribute.potential_over.over ? attribute.potential_over.value : attribute.value, source, "held_items");
    }
    const result = { level, base: {}, total: {}, potential: {}, bonus, modifiers, target, template_species: template };
    STATS.forEach((stat) => {
      const points = Number.isFinite(options.species?.[stat]) ? options.species[stat] : (species[stat] ?? NaN) + (template[stat] || 0) + (options.speciesExtra?.[stat] || 0);
      const parts = potential[stat];
      const totalPotential = parts.own + parts.star_up + parts.held_items + parts.other;
      result.potential[stat] = { ...parts, total: totalPotential };
      const base = baseValue(growth, stat, points, level, totalPotential);
      const step = growth.potentials?.percent_steps?.[stat] || growth.potentials?.percent_steps?.[Object.keys(STAT_ALIASES).find((old) => STAT_ALIASES[old] === stat)];
      const potentialPercent = step ? Math.floor(totalPotential / step.every) * step.percent : 0;
      const b = bonus[stat];
      result.base[stat] = base;
      // Shown rounded up (PetAttributeUIProxy: ceil with usePetManagementDisplayValue, else floor): it reproduced all five stats it could
      // check on a real Lv 65 Fulmintis card (rounding down or to nearest did not).
      result.total[stat] = base === null ? null
        : Math.ceil((base + b.v) * (1 + potentialPercent + b.p) + b.fix + b.conv - 1e-9);
    });
    // Supreme Elixir: final damage by max HP (before the item sets it to 1) and by both defences, each capped.
    fromStats.forEach((effect) => {
      const points = effect.from.reduce((sum, stat) => sum + (result.total[stat] || 0), 0);
      modifiers[effect.key] = (modifiers[effect.key] || 0) + Math.min(effect.max, points / effect.every * effect.value);
    });
    if (forcedHp !== null) result.total.HP = forcedHp;
    // CP counts only your own potential (Utils.getCpValue reads indLv) and the Star-Up step's CP.
    result.cp = combatPower(data, form, species, level, Object.fromEntries(STATS.map((stat) => [stat, potential[stat].own])),
      { ...options, resonanceCp: star?.cp ?? options.resonanceCp });
    return result;
  }

  // The build the game puts on every Aniimo in Fair Match ("fair") and Egg Heist against players ("eggheist"), as
  // statTotals options, or null where it has none (exact: pvp_template_pet_config_data, pvp_propId_ovrride_data and
  // property_data, applied by TempPetTeamUtils). Level, potential, Star-Up and species points are the build's; `own`
  // gives what stays yours: personality and the held item's effects, without its stats. Upgraded skills go back to normal.
  function fixedBuild(data, rules, formId, role, own = {}) {
    const set = data?.pvp?.rules?.[rules];
    const row = data?.pvp?.builds?.[String(formId)];
    if (!set || !row) return null;
    const [stage, step, points, species, props] = row;
    const extra = [...Object.entries(set.roles?.[roleOf(role)?.key] || {}), ...Object.entries(props || {})]
      .map(([key, value]) => ({ key, value, source: "Fixed build" }));
    return {
      level: data.pvp.level,
      potential: Object.fromEntries(STATS.map((stat, index) => [stat, points[index]])),
      starUp: stage ? { stage, level: step } : null,
      personality: own.personality || [],
      heldItems: own.heldItems || [],
      heldStats: false,
      speciesExtra: species ? data.pvp.species : {},
      extra,
      breakBar: set.break_bar,
    };
  }

  // CP (exact): Utils.getCpValue with formula 3100 (PetConfigData.cpFormulaId), rounded down.
  //   round(0.005 x (6 x min(80, level) + 35) x species x (1 + 0.05 core) x (1 + 0.00055 x potentialCp))
  //   + 20 core + held-item CP + 0.3 x potentialCp + resonance CP + 5 x (forms collected - 1 + rainbow forms)
  // species = HP + 2 x ATK + P.DEF + M.DEF + REGEN + BREAK from pet_data (the game subtracts 16 when that
  // sum is exactly 654); potentialCp = each stat's potential CP (pet_prop_level_data), x2 on the stats
  // the game recommends; held-item CP = cp + cp1 x item level (CoreCarryInfo.getCpValue).
  function combatPower(data, form, species, level, potential, options = {}) {
    if (STATS.some((stat) => !Number.isFinite(species[stat]))) return null;
    let speciesTotal = species.HP + 2 * species.ATK + species["P.DEF"] + species["M.DEF"] + species.REGEN + species.BREAK;
    if (speciesTotal === 654) speciesTotal -= 16;
    const recommended = new Set(form.stat_template?.recommended_stats || []);
    const potentialCp = STATS.reduce((sum, stat) => {
      const row = data.potential_cp?.[potential[stat] || 0];
      return sum + (row ? row.cp * (recommended.has(stat) ? row.recommended_rate : 1) : 0);
    }, 0);
    const heldItemCp = (options.heldItems || []).reduce((sum, { itemId, level: itemLevel }) => {
      const item = data.held_item_catalog?.[itemId] || Object.values(data.forms).flatMap((row) => row.recommended?.held_items || [])
        .flatMap((group) => group.tiers).find((t) => String(t.item_id) === String(itemId));
      return sum + (item ? item.cp + item.cp_per_level * (Number(itemLevel) || 0) : 0);
    }, 0);
    const core = options.coreUpgraded ? 1 : 0;
    const calcLevel = Math.min(80, Math.max(1, level));
    const base = Math.round((6 * calcLevel + 35) * speciesTotal * (1 + 0.05 * core) * (1 + 0.00055 * potentialCp) * 0.005);
    const total = base + 20 * core + heldItemCp + 0.3 * potentialCp + (Number(options.resonanceCp) || 0)
      + 5 * ((Number(options.formsCollected) || 1) - 1 + (Number(options.rainbowForms) || 0));
    return Math.floor(Math.max(total, 1));
  }

  // --- Role ATK (game 1.1) ------------------------------------------------------------------------

  // An Aniimo's role is pet_data.functionId (DPS / BREAK / SUP / ENERGY / HEAL; the Aniilog entry's `role` says
  // DPS / BREAK / SUPPORT / REGEN / HEALER). In 1.1 formula 3001 takes ATK as given (1.0 used max(ATK, 0.825 x
  // BREAK) for everyone), and the role sets the ATK that goes in. The game's role-trait tooltips
  // (gamestring_config_data CAREER_DES_BREAK 1942254706 / CAREER_DES_SUP 1164328192, picked per role by
  // LuaUIUtils.PET_CAREER_TRAIT_TEXT_KEYS; DPS shows none) say "When ATK is low, ATK and BREAK [BREAK role] /
  // ATK and level [Support, REGEN, Heal] both affect damage within a certain range." Those are exactly the
  // inputs of formula_data 3512 (breakValue, atk) and 3513 (lv, atk), both new in 1.1 (exact bodies). Which
  // role uses which formula is matched by those inputs (inferred: the server calls them, not the client).
  const ROLES = Object.freeze({
    DPS: { key: "DPS", label: "DPS", formula: null },
    BREAK: { key: "BREAK", label: "BREAK", formula: 3512 },
    SUP: { key: "SUP", label: "Support", formula: 3513 },
    ENERGY: { key: "ENERGY", label: "REGEN", formula: 3513 },
    HEAL: { key: "HEAL", label: "Heal", formula: 3513 },
  });
  const ROLE_ALIASES = Object.freeze({ SUPPORT: "SUP", REGEN: "ENERGY", HEALER: "HEAL", HEALING: "HEAL" });
  function roleOf(role) {
    const key = String(role || "").toUpperCase();
    return ROLES[ROLE_ALIASES[key] || key] || null;
  }

  // The ATK a hit of this role puts into formula 3001.
  //   DPS (or unknown): ATK.
  //   BREAK, formula 3512 (exact body): ATK + max(0.42 x (min(BREAK, 2.2 x ATK) - 0.5 x ATK), 0).
  //   Support / REGEN / Heal, formula 3513 (exact body): 7 x min(60, level) + 0.3 x ATK, used only when it is
  //   above ATK (inferred from "When ATK is low": below ATK = 10 x min(60, level) it would lower damage).
  // slope: damage-ATK gained per point of ATK (1 for DPS; 0.79 / 1.714 / 1 for BREAK by range; 0.3 while
  // 3513 is the higher; 1 above it). Returns { atk, base, role, formula, basis, slope, note }.
  function roleAttack(role, atk, breakValue = 0, level = 1) {
    const info = roleOf(role);
    const base = Math.max(Number(atk) || 0, 0);
    if (!info?.formula) {
      return { atk: base, base, role: info, formula: null, basis: "exact", slope: 1, note: info ? `${info.label} role: ATK as is` : "" };
    }
    if (info.formula === 3512) {
      const counted = Math.min(Math.max(Number(breakValue) || 0, 0), 2.2 * base);
      const bonus = Math.max(0.42 * (counted - 0.5 * base), 0);
      const slope = bonus <= 0 ? 1 : counted >= 2.2 * base ? 1 + 0.42 * 1.7 : 1 - 0.42 * 0.5;
      return {
        atk: base + bonus, base, role: info, formula: 3512, basis: "exact", slope,
        note: `${info.label} role, formula 3512: ATK + 0.42 × (min(BREAK, 2.2 × ATK) − 0.5 × ATK) = ${Math.round(base)} + ${Math.round(bonus)}`,
      };
    }
    const lv = Math.max(Number(level) || 1, 1);
    const fromLevel = 7 * Math.min(60, lv) + 0.3 * base;
    return {
      atk: Math.max(base, fromLevel), base, role: info, formula: 3513, basis: "inferred", slope: fromLevel > base ? 0.3 : 1,
      note: `${info.label} role, formula 3513: higher of ATK (${Math.round(base)}) and 7 × min(60, Lv ${lv}) + 0.3 × ATK (${Math.round(fromLevel)})`,
    };
  }

  // --- Damage -----------------------------------------------------------------------------------

  // Defending elements multiply (exact, CombatActionTool 1288-1301). Net advantage x (1 + attacker's
  // Counter Boost); net disadvantage / (1 + defender's Resistance Boost); mixed counts as neutral.
  function elementMatchup(elements, attackElement, defendElements, counterBoost = 0, resistBoost = 0) {
    let factor = 1;
    let side = 1;
    for (const defender of defendElements || []) {
      const value = Number(elements?.[attackElement]?.against?.[defender]);
      if (!Number.isFinite(value)) continue;
      factor *= value;
      side *= value > 1 ? 2 : value < 1 ? 0.5 : 1;
    }
    if (Math.abs(side - 1) < 1e-9) return { factor, kind: "neutral" };
    return side > 1
      ? { factor: factor * (1 + counterBoost), kind: "advantage" }
      : { factor: factor / (1 + resistBoost), kind: "disadvantage" };
  }

  // Sum a side's modifiers into the brackets, keeping only the ones that apply to this skill.
  function bracketTotals(modifiers, side, skill) {
    const totals = {};
    for (const [name, raw] of Object.entries(modifiers || {})) {
      // "crit_dmg_v@6": only for attacks of element 6 (Rose Garden: Grass)
      const [key, element] = name.split("@");
      if (element && element !== String(skill.element)) continue;
      const info = bracketOf(key);
      const value = Number(raw);
      if (!info || !Number.isFinite(value) || info.side !== side) continue;
      if (info.only && info.only !== skill.type && info.only !== skill.category) continue;
      if (info.whenBroken && !skill.broken) continue;
      if (info.bracket === "element" && info.element !== skill.elementKey) continue;
      totals[info.bracket] = (totals[info.bracket] || 0) + value;
    }
    return totals;
  }

  // One hit of a skill. attacker / defender: { atk, pdef, mdef, breakAtk, breakDef, elements: [id],
  // critRate, critDamage (totals, base included), modifiers: { attributeKey: value } }; skill: { might,
  // breakRate, element, category: "Physical" | "Magical", type: "basic" | "skill" | "ultimate", hitShare, sureCrit }.
  // might = ability_param_data.power. BREAK damage (formula 3023) also scales with `power`: its separate
  // bpPower and dmgPercent inputs have no effect (checked by running the formula). breakRate =
  // ability_param_data.bpRate (1 when unset, 0 = no BREAK). tpPower is only for toughness, see
  // toughnessDrain.
  // context: { elements (team_builder_data.elements), sameElementBonus, elementKeys, broken, pvp }.
  // pvp also applies the duel buff to the matchup (duelBoost): expected, no scene turns it on yet.
  // Left out: the level gap (hit takes no levels; see the Guide's level section) and pet_/puppet_element_*: they only
  // count where the server's space sets usePetElementResistProp / usePuppetElementResistProp, which the client doesn't show.
  // The duel buff (11158, sys_config DUEL_ELEMENT_RESIST_V) on a Counter Boost or Resistance Boost: 0.5 off,
  // not below 0, then 0.1 more off. With no boost from gear a countered hit is x0.9, a resisted one / 0.9.
  function duelBoost(boost) {
    return Math.max(0, (Number(boost) || 0) - 0.5) - 0.1;
  }

  // Also left out: 3001's flat terms (additionDamageV before the pots, instantDamageFix - takenDmgDecFix after them),
  // the play/all/one pots and robEggDmg (Egg Heist, by-name; 3023 takes its square root): the server passes them in.
  function hit(attacker, defender, skill, context = {}) {
    const elementKey = context.elementKeys?.[skill.element]?.add?.replace(ELEMENT_KEY, "$1") || null;
    const s = { ...skill, elementKey, broken: Boolean(context.broken) };
    const atk = bracketTotals(attacker.modifiers, "attacker", s);
    const def = bracketTotals(defender.modifiers, "defender", s);
    const steps = [];
    const step = (label, value, basis) => { steps.push({ label, value, basis }); return value; };

    // Physical hits face P.DEF, Magical hits M.DEF (inferred: the server picks the defence passed in).
    const defence = skill.category === "Magical" ? defender.mdef : defender.pdef;
    const share = Number(skill.hitShare ?? 1);
    let damage = step("Base: max(ATK - DEF, 10% of ATK) x Might / 10",
      Math.max(attacker.atk - defence, 0.1 * attacker.atk) * (share * Number(skill.might || 0) / 10), "exact");
    const boost = (value) => (context.pvp ? duelBoost(value) : value || 0);
    const matchup = elementMatchup(context.elements, skill.element, defender.elements, boost(atk.counter), boost(def.resist));
    const duelMatchup = Boolean(context.pvp) && matchup.kind !== "neutral";
    damage *= step(`Element matchup (${matchup.kind}${duelMatchup ? ", expected PvP value" : ""})`, matchup.factor, duelMatchup ? "inferred" : "exact");
    const same = (attacker.elements || []).map(String).includes(String(skill.element)) ? 1 + (context.sameElementBonus ?? 0.1) : 1;
    damage *= step("Same element as the Aniimo", same, "exact");
    const elementalDamage = 1 + (atk.element || 0) - (def.element || 0);
    if (elementalDamage <= 0) return { hit: 0, crit: 0, average: 0, break: 0, steps, ignored: "elemental damage at or below 0" };
    damage *= step("Elemental Boost - target's Elemental Resistance", elementalDamage, "exact");
    damage *= step("Basic / skill / Ultimate damage", 1 + (atk.type || 0) - (def.type || 0), "inferred");
    damage *= step("Damage Amp - target's Damage Reduction (min 0.2)", Math.max(0.2, 1 + (atk.amp || 0) - (def.amp || 0)), "by-name");
    if (context.broken) damage *= step("Damage to a BREAKed target", Math.max(0, 1 + (atk.vs_break || 0) - (def.vs_break || 0)), "inferred");
    damage *= step("Final damage (min 0.2)", Math.max(0.2, 1 + (atk.final || 0) - (def.final || 0)), "by-name");
    if (context.pvp) {
      // Formula 3001: max(0.2, pvpDmg) x 0.15 when isPvp. pvpDmg comes from the server: matched to pvp_taken_* by name.
      damage *= step("PvP-only boosts - target's PvP reduction (min 0.2)", Math.max(0.2, 1 + (atk.pvp || 0) - (def.pvp || 0)), "by-name");
      damage *= step("PvP", 0.15, "exact");
    }
    damage = Math.max(damage, 0);

    // Crit (exact, CombatActionTool 1098-1137): rate from both sides; x(1 + crit damage), capped at 4x (formulas
    // 3001/3023/3067 since build 4157649; 3x before). The CP modifiers 3001/3023 gained in that build are set by the
    // server (formulas 3530/3531), so they are not modelled here.
    // A forced rate replaces it; a skill with a sure crit (sureCrit) forces 100%.
    const forced = skill.sureCrit ? Math.max(1, atk.crit_force || 0) : atk.crit_force || 0;
    const rate = forced > 0 ? forced : Math.max(0, (attacker.critRate ?? 0.1) + (atk.crit_rate || 0) - (def.crit_rate || 0));
    const multiplier = Math.min(4, Math.max(1, 1 + (attacker.critDamage ?? 0.5) + (atk.crit_damage || 0) - (def.crit_damage || 0)
      + Math.max(0, rate - 1) * (attacker.modifiers?.[OVER_CRIT] || 0)));
    const chance = Math.min(1, rate);

    // BREAK damage (formula 3023, exact): (BREAK - target's BREAK DEF) x hit share x Might / 10 x bpRate
    // x efficiency pot (min 0.2) x max(1, matchup) x crit x elemental pot. Damage Amp, Final Damage and the
    // same-element bonus don't touch it. Efficiency and BREAK damage taken share the pot (by-name).
    // 1.1 added x (1 + playBp) inside 3023; playBp is play_bp_add_ratio ("Gameplay BREAK Modifier
    // Multiplier", attribute_id_data; by-name), which no table or buff sets, so it is 0 here (x1).
    const breakHit = Math.max(0, ((attacker.breakAtk || 0) - (defender.breakDef || 0)) * (share * Number(skill.might || 0) / 10)
      * Number(skill.breakRate ?? 1) * Math.max(0.2, 1 + (atk.break || 0) + (def.break || 0)) * Math.max(1, matchup.factor) * elementalDamage);

    return {
      hit: damage,
      crit: damage * multiplier,
      average: damage * (1 + chance * (multiplier - 1)),
      critChance: chance,
      critMultiplier: multiplier,
      break: breakHit,
      breakCrit: breakHit * multiplier,
      steps,
    };
  }

  // Toughness ("tp") a hit takes off (exact, ActorAttributeModifier.processReduceCurTpRate):
  // hitShare x tpPower x level-gap tpDamFixRate x (1 + target's element tp-reduce attribute)
  // x attacker size TpPowerRate / target size TpResistRate (BodyShapeEffectData). Nothing while the
  // target is in BREAK, recovering from it or under super armour. Pets' toughness: tp_max_v (60).
  // Toughness is not the BREAK bar: the BREAK bar shows bp (Utils.getEntityBreakInfo -> curBp / maxBp,
  // TopLogoCombatComponent), which formula 3023 drains. Toughness rises while casting (inCastWeightValue)
  // and is blocked by super armour, so it reads as the stagger / interruption gauge (inferred).
  // options: { hitShare = 1, tpReduceAdd = 0, levelRate = 1, sizePowerRate = 1, sizeResistRate = 1 }
  function toughnessDrain(tpPower, options = {}) {
    const value = Number(options.hitShare ?? 1) * Number(tpPower || 0) * Number(options.levelRate ?? 1)
      * (1 + Number(options.tpReduceAdd || 0)) * Number(options.sizePowerRate ?? 1) / Number(options.sizeResistRate || 1);
    return Math.max(0, value);
  }

  // A pet's BREAK bar at a level (exact: formula 3110 run on property_data's template, staged as
  // data.pet_break_bar) and how many hits of a given BREAK damage empty it.
  function breakBar(data, level) {
    const bars = data?.pet_break_bar?.by_level || [];
    return bars[Math.min(Math.max(Math.round(Number(level) || 1), 1), bars.length) - 1] ?? null;
  }
  function hitsToBreak(data, level, breakPerHit) {
    const bar = breakBar(data, level);
    return bar && breakPerHit > 0 ? Math.ceil(bar / breakPerHit) : null;
  }

  // A buff value that scales with the caster's own stat (exact, checked against the game's formulas):
  // base x min(max, min + stat x per_point), rounded down for some, x factor (e.g. -1 for a debuff).
  // scaling: { stat, bases: [per level], min, per_point, max, round_down?, factor? }; stats: { HP, ATK, ... }.
  function scaledValue(scaling, stats, level = 1) {
    const statValue = Number(stats?.[scaling?.stat]);
    if (!scaling || !Number.isFinite(statValue)) return null;
    const bases = scaling.bases || [];
    const base = Number(bases[Math.min(Math.max(level, 1), bases.length) - 1] ?? bases[0]);
    const raw = base * Math.min(scaling.max, scaling.min + statValue * scaling.per_point);
    return (scaling.round_down ? Math.floor(raw) : raw) * Number(scaling.factor ?? 1);
  }
  // The range the game text shows: the value at 0 of the stat and at the cap.
  // A skill's scaling note, as the data words it ("24.0%, plus an additional 3.60% for every 100 REGEN, up to a total
  // maximum of 42.0%."), at the given stats: the same formula as scaledValue (min(max, base + per x stat / 100)).
  // { value, percent, stat, statValue, decimals } or null when the note isn't that shape or the stat isn't known.
  const SCALING_NOTE = /^\s*(\d+(?:\.\d+)?)(%?),\s*plus an additional (\d+(?:\.\d+)?)%? for every 100 ([A-Za-z]+(?:\.[A-Za-z]+)?),\s*up to a total maximum of (\d+(?:\.\d+)?)%?/u;
  function scalingNote(note, stats) {
    const match = SCALING_NOTE.exec(String(note || ""));
    if (!match) return null;
    const stat = STAT_ALIASES[match[4]] || match[4].toUpperCase();
    const statValue = Number(stats?.[stat]);
    if (!Number.isFinite(statValue)) return null;
    const value = Math.min(Number(match[5]), Number(match[1]) + Number(match[3]) * statValue / 100);
    return { value, percent: match[2] === "%", stat, statValue, decimals: (match[1].split(".")[1] || "").length };
  }

  function scaledRange(scaling) {
    if (!scaling) return null;
    const base = Number(scaling.bases?.[0]);
    const factor = Number(scaling.factor ?? 1);
    return { from: base * scaling.min * factor, to: base * scaling.max * factor, per_100: base * scaling.per_point * 100 * factor,
      cap_at: scaling.per_point > 0 ? (scaling.max - scaling.min) / scaling.per_point : null };
  }

  // --- Buffs and debuffs a team can bring -------------------------------------------------------

  // Every damage-relevant effect the forms' skills, upgrades, Ultimates, traits and recommended held
  // items can apply. Rows with `scaling` and no `values` get their number from the caster's stat
  // (scaledValue). who: self / ally / enemy / player / active Aniimo (as traced); a trait's buffs land
  // on the Aniimo itself unless its `buff_on` says otherwise (read from the game's blueprints).
  // A buff can hold two amounts of one attribute: the second has nth 2 and its `condition`; with `instead` it
  // replaces the first, otherwise it comes on top.
  const traitLinks = (trait) => (trait?.buffs || []).map((id) => ({ id, on: trait.buff_on?.[id] || "self" }));

  // A skill's buffs with the side they are on. "target": what the skill hits, so the opponent (Hypnotic Cloud Shot's
  // Nightmare), unless the same skill names your side for that buff too (Ethereal Light Wave passes through teammates).
  function skillLinks(mechanics) {
    const links = mechanics?.buffs || [];
    const ours = new Set(links.filter((link) => ["ally", "active Aniimo", "self"].includes(link.on)).map((link) => link.id));
    return links.filter((link) => link.on !== "target" || !ours.has(link.id)).map((link) => (link.on === "target" ? { ...link, on: "enemy" } : link));
  }

  function options(data, formIds) {
    const rows = [];
    const seen = new Set();
    const push = (row) => {
      const key = `${row.form_id}|${row.source.kind}|${row.source.id}|${row.buff_id ?? ""}|${row.who}|${row.key}|${row.nth || 1}`;
      if (seen.has(key)) return;
      seen.add(key);
      rows.push(row);
    };
    for (const formId of formIds || []) {
      const form = data?.forms?.[formId];
      if (!form) continue;
      const sources = [
        ...form.skills.map((skill) => [skill.type === "ultimate" ? "ultimate" : "skill", skill]),
        ...form.skills.filter((skill) => skill.upgrade).map((skill) => ["upgrade", skill.upgrade]),
        ...form.traits.map((trait) => ["trait", { id: trait.id, name: trait.name, mechanics: { buffs: traitLinks(trait) } }]),
      ];
      for (const [kind, source] of sources) {
        for (const link of skillLinks(source.mechanics)) {
          const buff = data.buffs?.[link.id];
          const times = {};
          for (const attribute of buff?.attributes || []) {
            const nth = times[attribute.key] = (times[attribute.key] || 0) + 1;
            const info = bracketOf(attribute.key);
            if (!info) continue;
            push({
              form_id: Number(formId), id: `${link.id}:${attribute.key}:${link.on}${nth > 1 ? `:${nth}` : ""}`, buff_id: Number(link.id), name: buff.name || null,
              nth, instead: Boolean(attribute.instead), condition: attribute.condition || null,
              ...(attribute.element ? { element: String(attribute.element) } : {}),
              source: { kind, id: Number(source.id) || null, name: source.name || null },
              // Whole-team buffs (addTeamBuff) are traced by name only, so they can't be surer than that.
              who: link.on, key: attribute.key, label: attribute.label, bracket: info.bracket,
              basis: link.basis === "by-name" && info.basis === "exact" ? "by-name" : info.basis,
              whole_team: Boolean(link.whole_team),
              // A bugged value (team_builder_data "bugged") counts as 0, what the game does now.
              values: attribute.bugged ? [0] : attribute.values, ...(attribute.scaling ? { scaling: attribute.scaling } : {}),
              ...(attribute.bugged ? { bugged: attribute.bugged } : {}),
              stacks: Number(attribute.stacks || link.stacks || buff.max_layer || 1),
              duration: link.duration ?? buff.duration ?? null, requires: link.requires || null,
            });
          }
        }
      }
      for (const item of form.recommended?.held_items || []) {
        for (const tier of item.tiers) {
          for (const stat of tier.stats) {
            for (const key of stat.keys) {
              const info = bracketOf(key);
              if (!info) continue;
              push({
                form_id: Number(formId), id: `item:${tier.item_id}:${key}`, buff_id: null, name: item.name,
                source: { kind: "held item", id: tier.item_id, name: `${item.name} (${tier.quality_label || `quality ${tier.quality}`})` },
                who: "self", key, label: stat.label, bracket: info.bracket, basis: info.basis,
                values: [stat.value], stacks: 1, duration: null, requires: null, scales_with_item_level: true,
              });
            }
          }
        }
      }
    }
    return rows;
  }

  // Saved buff ticks name the side a buff lands on ("91173102:dmg_water_add_ratio:self"). When the data moves a buff to
  // another side, the old key fits nothing: its tick goes over to the same buff (and amount) where it is now, and the
  // old key goes, so a tick the player takes out later stays out. ticks: { key: value }, changed in place; ids: the
  // keys on the page now; current(key): the data still has that key, only not on this page. True when any moved.
  const TICK_SIDE = /:(self|ally|player|active Aniimo|enemy|target)(?=$|:\d+$)/u;
  function carryTicks(ticks, ids, current = () => false) {
    const known = new Set(ids);
    const byBuff = new Map();
    for (const id of known) {
      const buff = id.replace(TICK_SIDE, "");
      byBuff.set(buff, [...(byBuff.get(buff) || []), id]);
    }
    const onFoe = (key) => ["enemy", "target"].includes(TICK_SIDE.exec(key)?.[1]);
    let moved = false;
    for (const key of Object.keys(ticks || {})) {
      if (!ticks[key] || known.has(key) || !TICK_SIDE.test(key) || current(key)) continue;
      const now = byBuff.get(key.replace(TICK_SIDE, ""));
      if (!now) continue;
      const id = now.find((row) => onFoe(row) === onFoe(key)) || now[0];
      // A choice already made under the new key stands.
      if (!Object.hasOwn(ticks, id)) ticks[id] = ticks[key];
      delete ticks[key];
      moved = true;
    }
    return moved;
  }

  window.AniilogsDamage = Object.freeze({
    STATS, STAT_ALIASES, BRACKETS, ROLES, bracketOf, roleOf, roleAttack, baseValue, givenToActive, statTotals, fixedBuild, combatPower, elementMatchup, duelBoost, hit, toughnessDrain, breakBar, hitsToBreak, scaledValue, scaledRange, scalingNote, traitLinks, skillLinks, options, carryTicks,
  });
})();
