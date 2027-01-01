// game-audit: 1.2.4238634 2026-12-30 who plays and who only supports in each mode, Egg Heist's level 60 (Team Mode), two skill places the Core skill shares (battle skill page)
// The Team Builder as columns: every Aniimo of the team side by side, with its skills, its item and its stats
// (/explorer/?view=team; with &layout=old the layout from before).
//
// team-builder.js keeps the teams, the data and every calculation and hands them over as window.AniilogsTeamParts; this
// file and those beside it only show them and ask for changes. The page is written as "this is how it looks now" and put
// in place by dom-morph.js, so it can be drawn anew at any moment, also in the middle of a drag.
//
//   team-columns.js    the frame: modes, team bar, columns, stat bars, sheets, messages (this file)
//   team-picker.js     choose an Aniimo
//   team-kit.js        its skills, its held item, the rest of its training
//   team-teams.js      saved teams, import, sharing, PvP
//   team-tabs.js       the tabs below the columns
//   team-phone.js      the small table of a narrow window
//   team-talents.js    Egg Heist's talents
//   team-gear.js       Egg Heist's gear, the player's own
//   team-duel.js       1v1: two sides that face each other
//
// The others add themselves to window.AniilogsTeamColumns: `actions` (what a press on data-do="name" does), `sheets`,
// `tabs` and `pieces`. They load when this layout is opened (team-builder.js loadColumns). The data and the teams are
// replaced now and then: AniilogsTeamParts is read when something is drawn, never kept.
(() => {
  "use strict";

  const { h } = window.AniilogsHtml;
  const { morph } = window.AniilogsMorph;
  const T = () => window.AniilogsTeamParts;
  const Site = () => window.AniilogsParts;

  // The order of the stats on the page, with the game's icons.
  const STATS = Object.freeze([["HP", "hp"], ["ATK", "attack"], ["P.DEF", "defense"], ["M.DEF", "magic-defense"], ["REGEN", "regen"], ["BREAK", "break"]]);
  const POTENTIAL_CAP = 20;
  const QUICK_POTENTIAL = Object.freeze([0, 16, 20]);
  const EGG_HEIST_LEVEL = 60;
  // for an Aniimo whose stats the site doesn't have yet
  const NO_BAR = Object.freeze({ points: 0, value: NaN, from: NaN, to: NaN, start: 0, end: 0, true: 0, knob: 0, own: NaN, plus: 0, sum: 0, rank: 1, of: 1, others: Object.freeze([]) });

  const actions = {};   // name: (data, node, event) => …
  const sheets = {};    // name: (params) => { title, body, … } (see sheet())
  const tabs = [];      // { id, label(), shown(), render() }
  const pieces = {};    // table() and phoneBar() for a narrow window, talents() and gear() above the columns
  const gives = [];     // Egg Heist: () => [{ key, value, source, from }], what talents and gear raise (damage-model.js `extra`)

  // What only this visit knows.
  const state = {
    training: new Set(),   // slots with the Training panel open, of the team `trainingOf`
    trainingOf: "",
    risen: -1,             // the slot whose panel was opened just now: it comes up once
    tip: null,             // { slot, stat }: the bar the words below the columns tell about
    gain: null,            // { slot, stat, stays }: the bar that shows what comes from outside; stays: it was pressed, not only pointed at
    kept: new Map(),       // builds of Aniimo that were taken out, by team and form: chosen again, they have them again
    focus: "",             // where the focus goes when what had it is gone (a selector)
  };

  // ---- Words ---------------------------------------------------------------------------------

  const i18n = () => window.AniipediaI18n;

  // A text of ours, by its id in public/i18n/<language>/columns.json. In English no catalogue is loaded: then it is the
  // text beside the id (test/team-columns.test.js keeps both the same).
  function tx(id, english, values = {}) {
    const found = i18n()?.t?.(id, values);
    return found && found !== id ? found : i18n()?.format?.(english, values) ?? english;
  }

  // *…* in a text of ours is bold.
  const rich = (text) => String(text).split("*").map((part, index) => (index % 2 ? h`<b>${part}</b>` : part));
  const num = (value) => (Number.isFinite(value) ? Math.round(value).toLocaleString(i18n()?.intlLocale) : "–");
  const word = (text) => T().word(text);

  // ---- The mode ------------------------------------------------------------------------------

  // dots: how the mode is drawn on its button. One big dot is the Aniimo you play, small ones only support it.
  const MODES = Object.freeze([
    { id: "standard", dots: "four", name: () => tx("columns.normal", "Normal"),
      rule: () => tx("columns.rule_normal", "Whoever is fighting is the main one. Also the team for Pathfinder Challenges and the Starfrost event; the event's hard stages limit who may join.") },
    { id: "interlink", dots: "main", name: () => tx("team.bonus_interlink", "Interlink"),
      rule: () => tx("columns.rule_interlink", "You play the first one. The other three only come in for their Core skill and have no HP of their own. One team for each Alpha, three Alphas a week.") },
    { id: "holosim", dots: "five", name: () => tx("common.holo_battle_sim", "Holo-Battle Sim"), short: () => tx("common.holo_sim", "Holo-Sim"),
      rule: () => tx("columns.rule_holosim", "The five stay the same for the whole run. Four fight, each with all its skills; the fifth is swapped in between fights. When you Twine with an Alpha, its stats come from the four highest CP of the five.") },
    { id: "eggheist", dots: "main", name: () => tx("team.bonus_egg_heist", "Egg Heist"),
      rule: () => tx("columns.rule_eggheist", "You play the first one. The other three only come in for their Core skill. Levels are counted at 60.") },
    { id: "pvpfair", pvp: true, name: () => tx("columns.fair_match", "Fair Match"),
      rule: () => tx("columns.rule_fair", "Four Aniimo against another player's team. The game gives every Aniimo its own fixed build there: only your skills, your held item and your personality count.") },
    { id: "pvpunfair", pvp: true, name: () => tx("columns.unfair_match", "Unfair Match"),
      rule: () => tx("columns.rule_unfair", "Four Aniimo with your own builds against another player's team.") },
    { id: "eggheistpvp", pvp: true, name: () => tx("columns.egg_heist_pvp", "Egg Heist PvP"),
      rule: () => tx("columns.rule_eggheistpvp", "You play the first one, the other three only come in for their Core skill. The game gives every Aniimo its own fixed build. This mode is closed in the game for now.") },
  ]);
  // 1v1 is a page of its own: "You" and "Opponent" are its two places (team-duel.js).
  const DUEL = Object.freeze({ id: "duel", pvp: true, name: () => "1v1", setsLevel: () => pieces.duelRulesName(), rule: () => "" });
  const isDuel = () => T().model.mode === DUEL.id;
  const mode = () => (isDuel() ? DUEL : MODES.find((entry) => entry.id === T().model.mode) || MODES[0]);
  const oneMain = () => T().mainSlot() !== null;
  const isReserve = (slot) => T().model.mode === "holosim" && slot === T().RESERVE_SLOT;
  const isSupport = (slot) => T().supportOnly(slot);
  // the game's own build for each Aniimo ("fair", "eggheist"), or null when the player's counts
  const fixedRules = () => T().MODES.find((entry) => entry.id === T().model.mode)?.rules || null;

  function placeName(slot) {
    if (isDuel()) return slot ? tx("team.opponent", "Opponent") : tx("columns.you", "You");
    if (isReserve(slot)) return tx("team.reserve", "Reserve");
    if (oneMain()) return slot === T().mainSlot() ? tx("common.main_aniimo", "Main Aniimo") : tx("team.support_index", "Support {index}", { index: slot });
    return tx("columns.slot_n", "Slot {n}", { n: slot + 1 });
  }

  // ---- Who is in the team --------------------------------------------------------------------

  const member = (slot) => T().model.members[slot];
  const filled = () => T().slotIndexes().filter((slot) => T().formFor(member(slot)));
  const teamId = () => T().store.activeId;
  const team = () => T().store.loadouts.find((loadout) => loadout.id === teamId());
  const levelCap = () => Number(T().aniilog.stat_growth?.level_cap) || 70;

  // One scale for the bars of all Aniimo (team-scale.js), made once for the data the page has.
  let scale = null;
  let scaleOf = [];
  function ranks() {
    const { data, aniilog } = T();
    if (!scale || scaleOf[0] !== data || scaleOf[1] !== aniilog) {
      scale = window.AniilogsTeamScale.create({ data, aniilog, damage: window.AniilogsDamage, items: window.AniilogsHeldItems });
      scaleOf = [data, aniilog];
    }
    return scale;
  }

  // ---- Male or female
  // data.genders: { none, female, mostly_female: [form id, …], traits: { trait id: { family?: [form id, …] } } }

  // "m", "f", or "" for one that has none (and while the data doesn't say). As long as nobody has said which it is, what
  // most of its kind are, male where it is even.
  function genderOf(build) {
    const kinds = T().data.genders;
    const id = Number(build.formId);
    if (!kinds || !id || kinds.none.includes(id)) return "";
    if (kinds.female.includes(id)) return "f";
    return build.gender || (kinds.mostly_female.includes(id) ? "f" : "m");
  }
  const canBeBoth = (build) => Boolean(genderOf(build)) && !T().data.genders.female.includes(Number(build.formId));

  // Two traits look for the other gender: the places of those one of them finds; null for any other trait. The game asks
  // whether the two genders differ, so one without a gender counts as the other one too.
  function opposites(slot, trait) {
    const rule = T().data.genders?.traits?.[trait?.id];
    if (!rule) return null;
    const own = genderOf(member(slot));
    return T().slotIndexes().filter((other) => other !== slot && !isReserve(other) && T().formFor(member(other))
      && genderOf(member(other)) !== own && (!rule.family || rule.family.includes(Number(member(other).formId))));
  }

  // Everything the page shows about the Aniimo at a place, as the open mode counts it; null for an empty place. Worked
  // out once for each time the page is drawn.
  let known = new Map();
  function at(slot) {
    if (!known.has(slot)) known.set(slot, read(slot));
    return known.get(slot);
  }
  function read(slot) {
    const { data, aniilog, model } = T();
    const own = model.members[slot];
    const form = T().formFor(own);
    if (!form) return null;
    const entry = T().entryForForm(own.formId) || { form_id: own.formId, name: form.name, role: "", elements: [] };
    const damage = window.AniilogsDamage;
    const build = window.AniilogsPotentialEditor.totalsOptions(T().memberBuild(own), levelCap(), data);
    const core = T().coreSkill(form);
    // Soleon and Fennelun have the other version as a skill of its own: the game counts no CP for that one.
    if (!core?.upgrade) build.coreUpgraded = false;
    const rules = fixedRules();
    const fixed = rules ? damage.fixedBuild(data, rules, own.formId, entry.role, build) : null;
    if (!fixed && model.mode === "eggheist") build.level = EGG_HEIST_LEVEL;
    // Egg Heist counts the player's talents and gear in
    // and 1v1 the bonuses the player picked, on the own side
    const given = isDuel() ? window.AniilogsDuel.fightOf(T().duelOptions(), slot ? "foe" : "you").extra : !fixed && model.mode === "eggheist" ? gives.flatMap((give) => give()) : [];
    const base = fixed || build;
    const rings = fromTeammates(slot);
    const outside = [...given, ...rings];
    const options = outside.length ? { ...base, extra: [...(base.extra || []), ...outside] } : base;
    // Without what comes from outside the Aniimo: that is what its potential is set on.
    const alone = outside.length || base.formResearch?.length ? { ...base, formResearch: [] } : options;
    const level = options.level;
    const totals = damage.statTotals(data, aniilog, own.formId, options);
    const bars = ranks().bars(own.formId, options, { rules: fixed ? rules : null, own: alone, outside }) || STATS.map(([stat]) => ({ ...NO_BAR, stat }));
    return {
      slot, member: own, form, entry, options, alone, research: base.formResearch || [], given, rings, level, isFixed: Boolean(fixed), rules: fixed ? rules : null,
      id: String(own.formId), name: entry.name || form.name, item: T().heldItemOf(own),
      star: options.starUp?.stage || 0, letters: own.personality || [],
      core, color: Site().iconColor(entry.elements?.[0]?.name),
      gender: genderOf(own), canBeBoth: canBeBoth(own),
      cp: totals?.cp, modifiers: totals?.modifiers || {}, isRaised: bars.some((bar) => bar.plus > 0), bars,
    };
  }

  // What the items of the others give this one while it is out, each effect once (its own item counts in its build). Only
  // where all of them fight: what a support's item does isn't known.
  function fromTeammates(slot) {
    if (isDuel() || oneMain()) return [];
    const { data } = T();
    const gifts = (index) => window.AniilogsDamage.givenToActive(data, T().heldItemOf(member(index)) || {});
    const had = new Set(gifts(slot).map(({ once }) => once));
    return filled().filter((index) => index !== slot && !isReserve(index)).flatMap((index) => gifts(index)
      .filter(({ once }) => !had.has(once) && had.add(once))
      .map(({ key, value }) => ({ key, value, source: "A teammate's item", giver: index })));
  }

  // "+37 ATK from Streap's Ring of Tidal Surge, while this Aniimo is on the field": where the part of a stat comes from that isn't the Aniimo's own. Counted
  // one on top of the other, so that the lines add up to the whole. only: "item" for the teammates' items alone.
  function outsideLines(a, stat, only = "") {
    const { data, aniilog } = T();
    const count = (options) => window.AniilogsDamage.statTotals(data, aniilog, a.id, options)?.total[stat];
    const say = (kind, values) => ({
      research: () => tx("columns.from_research", "{n} {stat} from Form Research", values),
      talents: () => tx("columns.from_talents", "{n} {stat} from your talents", values),
      gear: () => tx("columns.from_gear", "{n} {stat} from your gear", values),
      bonus: () => tx("columns.from_source", "{n} {stat} from {source}", values),
      item: () => tx("columns.from_teammate", "{n} {stat} from {name}'s {item}, while this Aniimo is on the field", values),
    })[kind]();
    const parts = new Map();
    const part = (kind, key, row, values) => {
      if (!parts.has(key)) parts.set(key, { kind, values, rows: [] });
      parts.get(key).rows.push(row);
    };
    a.given.forEach((row) => part(row.from || "bonus", row.from || row.source, row, { source: row.source }));
    a.rings.forEach((row) => part("item", row.giver, row, { name: nameOf(member(row.giver).formId), item: itemName(T().heldItemOf(member(row.giver)).itemId) }));
    let options = { ...a.alone, formResearch: a.research };
    let before = count(a.alone);
    return [{ kind: "research", rows: [] }, ...parts.values()].map(({ kind, rows: added, values }) => {
      options = { ...options, extra: [...(options.extra || []), ...added] };
      const now = count(options);
      const n = now - before;
      before = now;
      return n && (!only || kind === only) ? say(kind, { ...values, n: `${n < 0 ? "−" : "+"}${num(Math.abs(n))}`, stat: word(stat) }) : "";
    }).filter(Boolean);
  }

  // ---- Changes -------------------------------------------------------------------------------

  // The column touched last: the team card, the round button and the tabs' colour go by it.
  function touch(slot) {
    T().model.activeSlot = slot;
  }

  // Changes the Aniimo at a place, saves and draws.
  function edit(slot, change) {
    touch(slot);
    T().changeTeam((model) => change(model.members[slot], model));
  }

  // A change the message can take back, until the team changes again.
  const stamp = () => {
    const { mode: kind, members, scenario, sim, talents, gear } = T().model;
    return `${teamId()} ${JSON.stringify([kind, members, scenario, sim, talents, gear])}`;
  };
  // After any other change it would take that one back too.
  function dropOldUndo() {
    if (!taken || taken.stamp === stamp()) return;
    taken = null;
    if (message.isUndo) putAway();
  }
  function withUndo(text, change, focus = "") {
    const before = structuredClone(T().model);
    change();
    toast(text, () => {
      state.focus = focus;
      T().replaceTeam(before);
    });
  }

  // Skills for an Aniimo that is new in the team: its Core skill and the first other one, of its own element if it has
  // one. A skill's element stands in its number (1 06 000 80: element 6).
  function newMember(formId) {
    const form = T().data.forms[formId];
    const elements = T().elementIds(form).map(Number);
    const core = T().coreSkill(form);
    const own = (skill) => elements.includes(Math.floor(Number(skill.id) / 100000) % 100);
    const others = T().skillsOf(form, "skill").filter((skill) => !skill.core && !isLocked(skill, formId))
      .sort((left, right) => Number(own(right)) - Number(own(left)));
    const picks = others.slice(0, core ? 1 : 2).map((skill) => String(skill.id));
    return { formId: String(formId), activeSkills: [picks[0] || "", picks[1] || ""], corePlace: core ? 1 : -1 };
  }
  // Some skills are learned by another form of the Aniimo only.
  const isLocked = (skill, formId) => Boolean(skill.unlock_forms?.length) && !skill.unlock_forms.map(String).includes(String(formId));

  // The two skill places after `id` was put at `place`. A skill that stood at the other one changes places with it. The
  // pick that is under the Core skill stays in activeSkills: views without places show both picks beside it.
  function placeSkill({ activeSkills, corePlace }, place, id, coreId = "") {
    const now = [0, 1].map((index) => (coreId && corePlace === index ? coreId : activeSkills[index]));
    const next = [...now];
    if (id && now[1 - place] === id) next[1 - place] = now[place];
    next[place] = id;
    if (!coreId) return { activeSkills: next };
    const at_ = next.indexOf(coreId);
    const picks = next.map((skill, index) => (index === at_ ? "" : skill));
    if (at_ >= 0) picks[at_] = [activeSkills[at_], ...activeSkills, ...now].find((skill) => skill && skill !== coreId && !picks.includes(skill)) || "";
    return { activeSkills: picks, corePlace: at_ };
  }
  const setSkill = (slot, place, id) => edit(slot, (build) => {
    Object.assign(build, placeSkill(build, place, String(id), String(T().coreSkill(T().formFor(build))?.id || "")));
  });

  // Another form of the same Aniimo keeps the build; a skill that only the form before learns leaves its place empty.
  const changeForm = (slot, id) => edit(slot, (build) => {
    const lost = T().skillsOf(T().data.forms[id], "skill").filter((skill) => isLocked(skill, id) && !isLocked(skill, build.formId)).map((skill) => String(skill.id));
    build.formId = String(id);
    build.activeSkills = build.activeSkills.map((skill) => (lost.includes(skill) ? "" : skill));
    delete build.game;
  });

  const keptKey = (formId) => `${teamId()}:${formId}`;
  const keep = (old) => { if (old?.formId) state.kept.set(keptKey(old.formId), structuredClone(old)); };

  // Puts an Aniimo at a place. One that is in the team already changes places with who stands there; one that is
  // replaced keeps its build for when it is chosen again. again: put in a second one on purpose.
  // focus: what gets the keyboard after an Undo; the place's own button if nothing else is said.
  function put(slot, formId, { again = false, focus = `[data-do="pick"][data-slot="${slot}"]` } = {}) {
    const id = String(formId);
    const name = nameOf(id);
    const from = again || isDuel() ? -1 : T().slotIndexes().find((index) => member(index).formId === id) ?? -1;
    if (from === slot) return;
    const old = at(slot);
    if (isDuel()) {   // the same one may stand on both sides
      if (old?.id === id) return;
      const take = () => edit(slot, (_, model) => { model.members[slot] = pieces.duelBuild(slot, id); });
      if (old) withUndo(tx("columns.is_in_out", "{a} is in, {b} is out", { a: name, b: old.name }), take, focus);
      else take();
      return;
    }
    if (from >= 0) {
      const text = old ? tx("columns.changed_places", "{a} and {b} changed places", { a: name, b: old.name }) : tx("columns.moved_here", "{name} moved here", { name });
      withUndo(text, () => swap(from, slot), focus);
      return;
    }
    const change = () => {
      keep(member(slot));
      const build = state.kept.get(keptKey(id)) || newMember(id);
      edit(slot, (_, model) => { model.members[slot] = structuredClone(build); });
    };
    if (old) withUndo(tx("columns.is_in_out", "{a} is in, {b} is out", { a: name, b: old.name }), change, focus);
    else change();
  }

  // Puts a build of the player's own at a place (team-teams.js makes it). The same Aniimo, the one with that CP, is in a
  // team once: standing somewhere else already, it changes places with who is here.
  function putBuild(slot, build) {
    const name = nameOf(build.formId);
    const old = at(slot);
    const focus = `[data-do="pick"][data-slot="${slot}"]`;
    const from = T().slotIndexes().find((index) => index !== slot && member(index).formId === build.formId && member(index).game?.cp === build.game.cp);
    const change = () => {
      keep(member(slot));
      edit(slot, (_, model) => {
        if (from !== undefined) model.members[from] = structuredClone(model.members[slot]);
        model.members[slot] = structuredClone(build);
      });
    };
    if (from !== undefined && old) withUndo(tx("columns.changed_places", "{a} and {b} changed places", { a: name, b: old.name }), change, focus);
    else if (from !== undefined) withUndo(tx("columns.moved_here", "{name} moved here", { name }), change, focus);
    else if (old && old.id !== build.formId) withUndo(tx("columns.is_in_out", "{a} is in, {b} is out", { a: name, b: old.name }), change, focus);
    else if (old) withUndo(tx("columns.own_build_in", "{name}: your own build is in", { name }), change, focus);
    else change();
  }

  const nameOf = (formId) => T().entryForForm(formId)?.name || T().data.forms[formId]?.name || "Aniimo";

  // Two places trade their Aniimo; an open Training panel goes along.
  function swap(from, to) {
    const open = [from, to].map((slot) => state.training.has(slot));
    [[to, open[0]], [from, open[1]]].forEach(([slot, on]) => (on ? state.training.add(slot) : state.training.delete(slot)));
    T().swapSlots(from, to);
  }

  Object.assign(actions, {
    mode: ({ id }) => { if (!T().openMode(id, firstName(id))) tellStatus(); },
    pvp: () => openSheet("pvp"),
    pick: ({ slot }) => openSheet("aniimo", { slot: Number(slot) }),
    remove: ({ slot }) => {
      const index = Number(slot);
      const { name } = at(index);
      state.focus = `[data-do="pick"][data-slot="${index}"]`;
      withUndo(tx("columns.removed", "{name} removed", { name }), () => {
        keep(member(index));
        state.training.delete(index);
        edit(index, (_, model) => { model.members[index] = { formId: "", activeSkills: ["", ""] }; });
      }, `[data-do="remove"][data-slot="${index}"]`);
    },
    main: ({ slot }) => {
      const index = Number(slot);
      const { name } = at(index);
      const old = at(T().mainSlot());
      const text = old && !old.core
        ? tx("columns.no_core_support", "{name} has no Core skill: it can do nothing as a support", { name: old.name })
        : tx("columns.is_main_now", "{name} is the main one now", { name });
      withUndo(text, () => swap(index, T().mainSlot()), `[data-do="main"][data-slot="${index}"]`);
    },
    bench: ({ slot }) => {
      const index = Number(slot);
      const [out, reserve] = [at(index), at(T().RESERVE_SLOT)];
      withUndo(tx("columns.waits_as_reserve", "{a} is in, {b} waits as the reserve", { a: reserve.name, b: out.name }), () => swap(index, T().RESERVE_SLOT), `[data-do="bench"][data-slot="${index}"]`);
    },
    training: ({ slot }) => {
      const index = Number(slot);
      touch(index);
      if (state.training.delete(index)) return draw();
      state.training.add(index);
      state.risen = index;
      return draw();
    },
    all: ({ slot, points }) => {
      const index = Number(slot);
      const change = () => edit(index, (build) => { build.potential = Object.fromEntries(STATS.map(([stat]) => [stat, Number(points)])); });
      if (new Set(at(index).bars.map((bar) => bar.points)).size < 2) return change();
      return withUndo(tx("columns.all_six_to", "Potential {n} for all six", { n: Number(points) }), change, `[data-do="all"][data-slot="${index}"][data-points="${points}"]`);
    },
    gain: ({ slot, stat }) => (state.gain?.stays && state.gain.slot === Number(slot) && state.gain.stat === stat ? tellGain(null) : tellGain(Number(slot), stat, true)),
    step: ({ slot, stat, by }) => setPotential(Number(slot), stat, pointsOf(Number(slot), stat) + Number(by)),
    star: ({ slot, stage }) => edit(Number(slot), (build) => {
      const now = Number(build.starUp?.stage) || 0;
      const next = Number(stage) === now ? now - 1 : Number(stage);
      if (next > 0) build.starUp = { stage: next, level: 0 };
      else delete build.starUp;
    }),
    letter: ({ slot, letter }) => edit(Number(slot), (build) => {
      const pair = T().PERSONALITY_PAIRS.find((letters) => letters.includes(letter));
      const had = build.personality?.includes(letter);
      build.personality = [...(build.personality || []).filter((other) => !pair.includes(other)), ...(had ? [] : [letter])];
    }),
    gender: ({ slot }) => edit(Number(slot), (build) => { build.gender = genderOf(build) === "m" ? "f" : "m"; }),
    equipCore: () => withUndo(tx("columns.core_equipped", "Core skills equipped."), () => T().changeTeam((model) => model.members.forEach((build, slot) => {
      if (isUndecided(slot) && T().coreSkill(T().formFor(build))) build.corePlace = 1;
    })), '[data-do="equipCore"]'),
    keepPicks: () => T().changeTeam((model) => model.members.forEach((build, slot) => { if (isUndecided(slot)) build.corePlace = -1; })),
    tab: ({ id }) => {
      T().view.columns = { ...T().view.columns, tab: id };
      T().saveViewState();
      const top = root.querySelector(".tc-tabs").getBoundingClientRect().top;
      state.room = 0;
      draw();
      if (layout() !== "phone") holdTabs(top);
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // on a phone what it opens lies below the edge: the tabs go up to the modes
      root?.querySelector('.tc-tabs [aria-selected="true"]')?.scrollIntoView({ block: layout() === "phone" ? "start" : "nearest", inline: "nearest", behavior: calm ? "auto" : "smooth" });
    },
    teams: () => openSheet("teams"),
    copyTeam: () => openSheet("copy"),
    import: () => openSheet("import"),
    more: () => openSheet("more"),
    link: async () => { await T().shareTeam(); tellStatus(); },
    card: () => openSheet("card"),
    types: () => {
      T().goToPage("types");
      T().host.panel.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
    },
    changelog: () => document.querySelector("#appVersion")?.click(),
    undo: () => {
      const back = taken?.undo;
      taken = null;
      if (message.isUndo) putAway();
      back?.();
    },
    close: () => closeSheet(),
    turn: ({ by }) => {
      const places = filled();
      const now = places.indexOf(sheetNow().params.slot);
      changeSheet({ slot: places[(now + Number(by) + places.length) % places.length] });
    },
  });

  const firstName = (id) => {
    const entry = MODES.find((other) => other.id === id);
    return tx("columns.first_team", "{mode} team", { mode: (entry?.short || entry?.name)?.() || "" });
  };
  // What team-builder.js has to say after sharing, a file or a card.
  const tellStatus = () => {
    const text = T().takeStatus();
    if (text) toast(word(text));
  };

  // A team from before: its Aniimo has two skills picked and its Core skill beside them, which the game doesn't have.
  const isUndecided = (slot) => {
    const build = member(slot);
    return Boolean(build.formId) && build.corePlace === undefined && !isSupport(slot) && Boolean(T().coreSkill(T().formFor(build)));
  };

  // ---- Small pieces --------------------------------------------------------------------------

  const asset = (path) => T().host.contentUrl(path);
  const background = (path) => (path ? `background-image:url("${asset(path).replace(/["\\\s]/gu, encodeURIComponent)}")` : "");
  const statIcon = (stat) => Site().statIcon(STATS.find(([name]) => name === stat)[1]);
  const skillPicture = (skill, enhanced = false) => h`<i class="tc-skill ${enhanced && "is-up"}" style="${background(skill?.icon)}">${enhanced && h`<span class="tc-vh">${tx("columns.enhanced", "Enhanced")}</span>`}</i>`;
  const itemPicture = (item) => h`<i class="tc-item" style="${background(item?.icon)}"></i>`;

  // The Aniimo cut out; the node stays the same while the Aniimo does.
  function figure(formId, { size = "large", className = "" } = {}) {
    const image = Site().artImage(formId, T().entryForForm(formId)?.icon, { size, className });
    image.dataset.key = `art-${size}-${formId}`;
    image.dataset.own = "class src";
    return image;
  }

  // "Prismana Form"; nothing for an Aniimo with one form only
  const formName = (entry) => {
    if (!entry) return "";
    const forms = T().aniilog.entries.filter((other) => other.base_id === entry.base_id && T().data.forms[other.form_id]);
    return forms.length > 1 && entry.form_label ? word(entry.form_label) : "";
  };

  // Its name leads to its page in the AniiLogs.
  const nameLink = (a) => h`<a href="/explorer/?aniimo=${encodeURIComponent(a.id)}" target="_blank" rel="noopener" title="${[formName(a.entry), tx("columns.open_in_aniilogs", "Open in AniiLogs")].filter(Boolean).join(" · ")}">${a.name}</a>`;

  // The game's two signs, drawn here. Where it can be either, a press changes it.
  const GENDERS = {
    m: { name: () => tx("columns.male", "Male"), path: "M13 11.2a8 8 0 1 0 0 16 8 8 0 0 0 0-16M18.8 13.4l7.2-7.2M17.6 5.4h9v9" },
    f: { name: () => tx("columns.female", "Female"), path: "M19 5.2a8 8 0 1 0 0 16 8 8 0 0 0 0-16M13.2 19L5 27.2M5.2 19.4l7.4 7.4" },
  };
  const genderSign = (gender) => h`<svg viewBox="0 0 32 32" aria-hidden="true"><path d="${GENDERS[gender].path}"/></svg>`;
  function genderMark(a, { press = true } = {}) {
    if (!a.gender) return null;
    const name = GENDERS[a.gender].name();
    if (!press || !a.canBeBoth) return h`<span class="tc-gender is-${a.gender}" role="img" aria-label="${name}" title="${name}">${genderSign(a.gender)}</span>`;
    const label = tx("columns.gender_press", "{gender}. Press to change", { gender: name });
    return h`<button type="button" class="tc-gender is-${a.gender}" data-do="gender" data-slot="${a.slot}" aria-label="${label}" title="${label}">${genderSign(a.gender)}</button>`;
  }
  // Both to choose from, with their names
  const genderButtons = (a) => h`<span class="tc-genders" role="group">${Object.entries(GENDERS).filter(([gender]) => a.canBeBoth || gender === a.gender).map(([gender, { name }]) => h`<button type="button" class="is-${gender} ${gender === a.gender && "is-on"}" data-do="${gender !== a.gender && "gender"}" data-slot="${a.slot}" aria-pressed="${String(gender === a.gender)}">${genderSign(gender)}<span>${name()}</span></button>`)}</span>`;

  // "CP 3,274", never on two lines
  const cpText = (a) => tx("common.cp_cp", "CP {cp}", { cp: num(a.cp) }).replace(/ /gu, "\u00a0");

  // How wide a name is, in em of a heading: names stay on one line, a long one is written smaller (team-columns.css).
  const nameWidths = new Map();
  let ruler = null;
  function widthOf(name) {
    if (!ruler) {
      ruler = document.createElement("canvas").getContext("2d");
      ruler.font = `850 100px ${window.getComputedStyle(document.body).fontFamily}`;
    }
    if (!nameWidths.has(name)) nameWidths.set(name, Math.max(1, ruler.measureText(name).width / 100).toFixed(2));
    return nameWidths.get(name);
  }

  // An element's English name as the rest of the site has it: the Aniilog calls three of them by older ones ("Rock").
  const elementName = (name) => Object.values(T().data.elements).find((one) => Site().iconKey(one.name) === Site().iconKey(name))?.name || name;

  // Its role and its elements, with their levels.
  function signs(entry) {
    const role = Site().icon(entry.role);
    role.title = T().roleWord(entry.role);
    role.setAttribute("role", "img");
    role.setAttribute("aria-label", role.title);
    role.removeAttribute("aria-hidden");
    return h`<span class="tc-signs">${entry.role && role}${(entry.elements || []).map((element) => Site().levelIcon(element.name, elementName(element.name), element.level))}</span>`;
  }

  const tint = (letter) => ("INFP".includes(letter) ? "is-pink" : "is-blue");
  const lettersOf = (letters) => T().PERSONALITY_PAIRS.map((pair) => pair.find((letter) => letters.includes(letter))).filter(Boolean)
    .map((letter) => h`<b class="tc-letter ${tint(letter)}">${letter}</b>`);

  // "Might 75", "EP 10", "12s": the numbers the game lists for a skill
  function facts(skill) {
    const rows = Object.fromEntries(T().panelNumbers(skill).map((row) => [row.key, row]));
    return [
      rows.might && `${rows.might.label} ${rows.might.value}`,
      rows.cost && skill.type !== "ultimate" && tx("team.ep_ep_cost", "EP {ep_cost}", { ep_cost: rows.cost.value }),
      rows.cd?.value,
    ].filter(Boolean);
  }
  // … on one line; where there is no room for all of them, the last one goes instead of being cut
  function factLine(a, skill) {
    const own = new Set(facts(skill));
    return facts(raised(a, skill)).map((text) => h`<span class="tc-fact ${!own.has(text) && "tc-up"}">${text}</span>`);
  }

  // ---- Might and BREAK in Egg Heist: with what is always on, the talents, the player's gear and the held item. Each of
  // these places of the game's formula is a sum of its own; the sums are multiplied (damage-model.js).
  const PLACES = ["pvp", "amp", "type", "element", "final"];
  function boosts(a, skill) {
    if (T().model.mode !== "eggheist" || a.isFixed) return [];
    const { bracketOf } = window.AniilogsDamage;
    const id = String(skill.core && a.core ? a.core.id : skill.id);
    const combat = [...(a.entry.skills || []), ...(a.entry.ultimates || [])].find((row) => String(row.skill_id || row.ultimate_id) === id)?.combat;
    const kind = (combat ? combat.category === "Physical" : skill.attack_type === 1) ? "Physical" : "Magical";
    const element = combat && Object.keys(T().data.elements).find((number) => Site().iconKey(T().data.elements[number].name) === Site().iconKey(combat.element));
    const key = T().data.combat.element_damage_keys[element]?.add;
    return Object.entries(a.modifiers).flatMap(([full, value]) => {
      const [name, only] = full.split("@");
      const rule = bracketOf(name);
      if (rule?.side !== "attacker" || rule.whenBroken || (only && only !== element) || ![...PLACES, "break"].includes(rule.bracket)) return [];
      if ((rule.only && rule.only !== kind && rule.only !== skill.type) || (rule.element && name !== key)) return [];
      return [{ key: name, place: rule.bracket, value, element: combat?.element }];
    });
  }
  // The skill with its final numbers; the same one where nothing changes them.
  function raised(a, skill) {
    const list = boosts(a, skill);
    if (!list.length) return skill;
    const sum = (place) => 1 + list.filter((row) => row.place === place).reduce((all, row) => all + row.value, 0);
    const times = PLACES.reduce((all, place) => all * sum(place), 1);
    const round = (value) => (value < 20 ? Math.round(value * 10) / 10 : Math.round(value));
    return {
      ...skill, might: skill.might == null ? skill.might : round(skill.might * times), break_percent: Number.isFinite(skill.break_percent) ? Math.round(skill.break_percent * sum("break")) : skill.break_percent,
      ...(skill.might_text && { might_text: skill.might_text.replace(/\d+(?:\.\d+)?/gu, (value) => round(Number(value) * times)) }),
    };
  }
  // What raised it: [{ name, value }]
  const BOOST_NAMES = {
    pvp_taken_dmg_inc_rate_v: () => gameSay(T().data.egg_gear.places[0].name),
    taken_phy_dmg_inc_rate_v: () => tx("columns.physical_damage", "Physical damage"),
    taken_mag_dmg_inc_rate_v: () => tx("columns.magical_damage", "Magical damage"),
    taken_skill_dmg_inc_rate_v: () => tx("team.holo_skill_damage", "Skill damage"),
    taken_ultimate_dmg_inc_rate_v: () => tx("team.holo_ultimate_damage", "Ultimate damage"),
    taken_dmg_inc_rate_v: () => word("Damage Amp"),
    final_taken_dmg_inc_rate_v: () => tx("columns.final_damage", "Final damage"),
  };
  function raisedBy(a, skill) {
    const shown = new Set(T().panelNumbers(skill).map(({ key }) => key));
    return boosts(a, skill).filter(({ place }) => shown.has(place === "break" ? "break" : "might")).map(({ key, place, value, element }) => ({
      value, name: place === "break" ? word("BREAK") : place === "element" ? tx("columns.element_damage", "{element} damage", { element: word(elementName(element)) }) : BOOST_NAMES[key]?.() || word("Damage Amp"),
    }));
  }
  // A text of the game that comes with its number, in the player's language
  const gameSay = ({ uid, text }) => window.AniipediaI18n?.translateUid?.(uid, text) ?? text;

  // Whom a Core skill helps, from the data (mechanics.team_role).
  const REACHES = {
    team: () => tx("columns.helps_team", "Helps the team"),
    enemy: () => tx("columns.weakens_enemy", "Weakens the enemy"),
    damage: () => tx("columns.deals_damage", "Deals damage"),
  };
  function reachOf(skill) {
    const role = skill?.mechanics?.team_role;
    return role === "Team" || role === "Carries over on switch" ? "team" : role === "Enemy debuff" ? "enemy" : "damage";
  }
  const reachTag = (skill) => h`<span class="tc-tag is-${reachOf(skill)}">${REACHES[reachOf(skill)]()}</span>`;

  // The Core skill as this Aniimo has it now; a build fixed by the game puts an enhanced one back to normal.
  function coreNow(a) {
    const upgrade = a.member.coreUpgraded && !a.isFixed ? T().coreUpgrade(a.form) : null;
    return { skill: upgrade ? { ...a.core, ...upgrade, core: true } : a.core, enhanced: Boolean(upgrade) };
  }

  // ---- The stat bars -------------------------------------------------------------------------
  // One bar for each stat, and it is the slider for that stat's potential. The groove is one scale for all Aniimo
  // (team-scale.js). The full part is what this one has at potential 0, the lighter part is what its potential adds, the
  // dim part how far 20 would go. The thin lines are the other Aniimo, lit up to where this one stands.
  // What comes from outside (Form Research, a teammate's item, talents …) is a part of its own right of the knob and goes
  // along with it: it only shows, no press sets anything in there. The number counts it in, green, with "+56" beside it.

  const pointsOf = (slot, stat) => at(slot).bars.find((bar) => bar.stat === stat).points;
  const rankText = (bar) => tx("columns.rank_of", "#{n} of {total}", { n: bar.rank, total: bar.of });
  const barText = (bar) => tx("columns.bar_value", "{points} of 20. {stat} {value}, #{n} of {total}",
    { points: bar.points, stat: word(bar.stat), value: num(bar.value), n: bar.rank, total: bar.of });
  const marks = (places) => places.map((place) => `M${Math.round(place * 1000)} 0v4`).join("");

  function statBar(slot, bar, locked) {
    const held = drag?.on && drag.slot === slot && drag.stat === bar.stat;
    const others = [...bar.others].sort((left, right) => right - left);
    const step = (by, label) => h`<button type="button" data-do="step" data-hold data-slot="${slot}" data-stat="${bar.stat}" data-by="${by}" tabindex="-1" aria-label="${label}" aria-disabled="${String(bar.points === (by < 0 ? 0 : POTENTIAL_CAP))}">${by < 0 ? "−" : "+"}</button>`;
    const told = bar.plus > 0 && state.gain?.slot === slot && state.gain.stat === bar.stat && !held;
    const plus = () => h`<button type="button" class="tc-plus" data-do="gain" data-slot="${slot}" data-stat="${bar.stat}" aria-expanded="${String(told)}" aria-label="${`${word(bar.stat)}: ${outsideLines(at(slot), bar.stat).join(", ")}`}">+${num(bar.plus)}</button>`;
    const tip = () => h`<div class="tc-gain" data-key="gain" aria-hidden="true"><b>${tx("columns.its_own", "{n} of its own, and on top:", { n: num(bar.own) })}</b>${outsideLines(at(slot), bar.stat).map((line) => h`<span>${line}</span>`)}</div>`;
    return h`<div class="tc-bar ${held && "is-held"} ${locked && "is-fixed"} ${told && "is-told"}" data-row="${slot}:${bar.stat}" style="--a:${bar.start};--z:${bar.end};--x:${held ? drag.at : bar.knob};--t:${bar.true};--g:${bar.sum}">
      <span class="tc-bar-name">${statIcon(bar.stat)}<span>${word(bar.stat)}</span></span>
      <b class="tc-bar-value ${bar.plus > 0 && "tc-up"}">${num(bar.value)}${bar.plus > 0 && plus()}</b>
      <small class="tc-bar-rank"><span class="tc-short">#${bar.rank}</span><span class="tc-long">${rankText(bar)}</span></small>
      ${!locked && h`<span class="tc-bar-points">${step(-1, tx("columns.one_less", "{stat}: potential one less", { stat: word(bar.stat) }))}<b>${bar.points}</b>${step(1, tx("columns.one_more", "{stat}: potential one more", { stat: word(bar.stat) }))}</span>`}
      ${locked ? h`<div class="tc-track">${grooves(others, bar)}${told && tip()}</div>`
        : h`<div class="tc-track" data-bar="${slot}:${bar.stat}" role="slider" tabindex="0" aria-label="${tx("team.stat_potential", "{stat} potential", { stat: word(bar.stat) })}" aria-valuemin="0" aria-valuemax="${POTENTIAL_CAP}" aria-valuenow="${bar.points}" aria-valuetext="${barText(bar)}">${grooves(others, bar)}<s class="tc-knob"></s>${told && tip()}</div>
          <div class="tc-bubble" aria-hidden="true"><b>${bar.points}</b><span>${word(bar.stat)} <em>${num(bar.value)}</em><small>${rankText(bar)}</small></span></div>`}
    </div>`;
  }
  const grooves = (others, bar) => h`<i class="tc-groove"><u class="tc-room"></u>${bar.plus > 0 && h`<u class="tc-more"></u>`}<u class="tc-now"></u><u class="tc-base"></u></i>
    <svg class="tc-marks" viewBox="0 0 1000 4" preserveAspectRatio="none" aria-hidden="true"><path class="tc-stronger" d="${marks(others.slice(0, bar.rank - 1))}"/><path class="tc-weaker" d="${marks(others.slice(bar.rank - 1))}"/></svg>`;

  // "All six 0 16 20"
  const quick = (a) => h`<span class="tc-quick"><span>${tx("columns.all_six", "All six")}</span><span class="tc-set">${QUICK_POTENTIAL.map((points) => {
    const on = a.bars.every((bar) => bar.points === points);
    return h`<button type="button" class="${on && "is-on"}" data-do="all" data-slot="${a.slot}" data-points="${points}" aria-label="${tx("columns.all_six_to", "Potential {n} for all six", { n: points })}" aria-pressed="${String(on)}">${points}</button>`;
  })}</span></span>`;

  function statBars(a) {
    const inOrder = STATS.map(([stat]) => a.bars.find((bar) => bar.stat === stat));
    return h`<div class="tc-bars" style="--el:${a.color}">
      <div class="tc-bars-head"><strong>${tx("columns.potential", "Potential")}</strong>${a.isFixed ? h`<small>${tx("columns.fixed_build", "Fixed build")}</small>` : quick(a)}</div>
      <div class="tc-bars-list">${inOrder.map((bar) => statBar(a.slot, bar, a.isFixed))}</div>
    </div>`;
  }

  // The words below the bars tell what the lines mean, or more about the bar the mouse, the finger or the keyboard is on.
  function words() {
    const a = state.tip && at(state.tip.slot);
    if (!a) {
      const fixed = filled().map(at).find((entry) => entry.isFixed);
      if (fixed) return tx("columns.bars_fixed", "The game fixes these builds. Thin lines: the other Aniimo with theirs, colored if yours is stronger. #1 is the strongest of all {n}.", { n: fixed.bars[0].of });
      const about = low()
        ? tx("columns.bars_short", "Solid: potential 0. Lighter: what you add. Thin lines: the others, trained the same, colored if yours is stronger.")
        : tx("columns.bars_long", "Solid: potential 0. Lighter: what you add. Dim: the rest up to 20. Thin lines: the other Aniimo with the same item and training, at potential 20, colored if yours is stronger. #1 is the strongest of all {n}.", { n: ranks().count });
      return filled().some((slot) => at(slot).isRaised) ? [h`<b class="tc-up">${low() ? `${tx("columns.outside_short", "Green: added from outside")}.` : tx("columns.outside_green", "Green and the bar's dark end: added from outside. Press the green number to see what.")}</b>`, " ", about] : about;
    }
    const bar = a.bars.find(({ stat }) => stat === state.tip.stat);
    const most = ranks().most(a.level)[bar.stat];
    const about = { name: a.name, stat: word(bar.stat), value: num(bar.value), n: bar.rank, total: bar.of };
    if (a.isFixed) return rich(tx("columns.stat_fixed", "*{name}, {stat} {value}* is #{n} of all {total} Aniimo, each with the build the game gives it in this mode.", about));
    if (low()) return rich(tx("columns.stat_short", "*{stat} {value}* is #{n} of {total} if all had its item and training, at potential 20. Most possible: {most}.", { ...about, most: num(most.value) }));
    const best = {
      level: a.level, most: num(most.value), best: most.forms.length > 1 ? tx("columns.or_others", "{name} (or {n, plural, one {# other} other {# others}})", { name: nameOf(most.forms[0]), n: most.forms.length - 1 }) : nameOf(most.forms[0]),
      item: most.items.length > 1 ? tx("columns.or_items", "{name} (or {n, plural, one {# other item} other {# other items}})", { name: itemName(most.items[0]), n: most.items.length - 1 }) : most.items.length ? itemName(most.items[0]) : "",
    };
    return [
      ...rich(tx("columns.stat_place", "*{name}, {stat} {value}* is #{n} of all {total} Aniimo, if the others have the same item and training, at potential 20.", about)), " ",
      tx("columns.stat_range", "It has {low} at potential 0 and {high} at potential 20.", { low: num(bar.from), high: num(bar.to) }), " ",
      ...(bar.plus > 0 ? [h`<b class="tc-up">${tx("columns.stat_outside", "{n} of it comes from outside.", { n: num(bar.plus) })}</b>`, " "] : []),
      best.item ? tx("columns.stat_most_item", "The most possible at level {level} is {most}: {best} with {item}.", best) : tx("columns.stat_most", "The most possible at level {level} is {most}: {best}.", best),
    ];
  }
  const itemName = (id) => T().data.held_item_catalog[id]?.name || "";

  function tellAbout(slot, stat) {
    if (state.tip?.slot === slot && state.tip.stat === stat) return;
    state.tip = slot === null ? null : { slot, stat };
    document.querySelectorAll(".tc .tc-words").forEach((line) => morph(line, wordsLine(line.className)));
  }
  // Shows where the part from outside comes from, above the bar; null puts it away.
  function tellGain(slot, stat, stays = false) {
    const old = state.gain;
    if (slot === null ? !old : old?.slot === slot && old.stat === stat && old.stays === stays) return;
    state.gain = slot === null ? null : { slot, stat, stays };
    [old, state.gain].filter(Boolean).forEach((one) => {
      const a = at(one.slot);
      const bar = a?.bars.find((entry) => entry.stat === one.stat);
      if (bar) document.querySelectorAll(`.tc .tc-bar[data-row="${one.slot}:${one.stat}"]`).forEach((row) => morph(row, statBar(one.slot, bar, a.isFixed)));
    });
  }
  const wordsLine = (className = "tc-words") => h`<p class="${className}" data-i18n-skip>${words()}</p>`;

  // ---- A column ------------------------------------------------------------------------------

  // "Trait"; one that looks for the other gender says whom it finds.
  function traitLine(a, trait) {
    if (isSupport(a.slot)) return tx("columns.trait_may_not_count", "Trait, may not count here");
    const found = opposites(a.slot, trait);
    if (!found) return tx("common.trait", "Trait");
    return found.length ? tx("columns.trait_counts_with", "Trait, counts with {names}", { names: found.map((slot) => at(slot).name).join(", ") })
      : tx("columns.trait_needs_gender", "Trait, needs the other gender");
  }

  // What an Aniimo uses: five rows of the same height in every column, so that the columns line up. Two skills, the
  // Ultimate, the trait, the held item; a support has its Core skill in place of the first three, with as much of its
  // text as fits.
  function rows(a) {
    const row = (at_, picture, name, about, tag = "") => h`<button type="button" class="tc-row" data-do="${at_.do}" data-slot="${a.slot}" data-place="${at_.place}" data-id="${at_.id}">
      ${picture || h`<i class="tc-nothing"></i>`}<span class="tc-row-text"><strong>${name}</strong><small class="${Array.isArray(about) && "tc-facts"}">${about}</small></span>${tag}</button>`;
    const kind = (text, className = "") => h`<span class="tc-kind ${className}">${text}</span>`;
    const trait = a.form.traits?.[0];
    const item = a.item && T().data.held_item_catalog[a.item.itemId];
    const core = a.core && coreNow(a);
    const used = [];
    if (isSupport(a.slot)) {
      used.push(core
        ? h`<button type="button" class="tc-row tc-gives" data-do="about" data-slot="${a.slot}" data-id="${a.core.id}">${skillPicture(core.skill, core.enhanced)}<span class="tc-row-text"><strong>${core.skill.name}</strong>${reachTag(core.skill)}<span class="tc-gives-text">${word(core.skill.description)}</span></span></button>`
        : h`<p class="tc-warn">${tx("columns.support_without_core", "{name} has no Core skill. As a support it can do nothing, and the game doesn't show its icon. Choose another one.", { name: a.name })}</p>`);
    } else {
      T().skillPlaces(a.member, a.form).forEach((skill, place) => {
        const isCore = skill && skill === a.core;
        const shown = isCore ? core : { skill, enhanced: false };
        used.push(skill
          ? row({ do: "skill", place }, skillPicture(shown.skill, shown.enhanced), shown.skill.name, factLine(a, shown.skill), isCore ? kind(tx("common.core", "Core"), "is-core") : kind(tx("columns.skill_n", "Skill {n}", { n: place + 1 }), "is-quiet"))
          : row({ do: "skill", place }, null, tx("columns.choose_skill", "Choose a skill"), tx("columns.skill_n", "Skill {n}", { n: place + 1 })));
      });
      const ultimate = T().skillsOf(a.form, "ultimate")[0];
      used.push(ultimate
        ? row({ do: "about", id: ultimate.id }, skillPicture(ultimate), ultimate.name, factLine(a, ultimate), kind(tx("common.ultimate", "Ultimate")))
        : h`<div class="tc-row"><i class="tc-nothing"></i><span class="tc-row-text"><strong>${tx("columns.no_ultimate", "No Ultimate")}</strong><small>${tx("columns.has_none", "It has none")}</small></span></div>`);
    }
    if (trait) used.push(row({ do: "about", id: "trait" }, skillPicture(trait), trait.name, traitLine(a, trait)));
    used.push(row({ do: "item" }, itemPicture(item), item ? item.name : tx("columns.no_item", "No held item"),
      item ? tx("columns.item_level", "Held item, Lv {n}", { n: a.item.level }) : tx("columns.choose_item", "Choose one"), kind(tx("common.item", "Item"), "is-quiet")));
    return used;
  }

  // The game's sign of a Star-Up stage: one petal for each stage, lit as far as the levels of that stage go. Stage 7 is
  // the whole crystal; without Star-Up it is one petal that isn't lit. Drawn here, in the places the game gives them:
  // [x, y, turn] from the middle.
  const PETAL = [[0, -50.5], [12, -18], [35.4, -11], [11, -4], [0, 52.5], [-11, -4], [-35.4, -11], [-12, -18], [0, -50.5]];
  const PETALS = {
    0: [[0, 0, 0]],
    1: [[0, 0, 0]],
    2: [[0, -64, 0], [0, 64, 180]],
    3: [[0, -64, 0], [-56.5, 36, -120], [56.5, 36, 120]],
    4: [[0, -64, 0], [-64, 0, -90], [0, 64, 180], [64, 0, 90]],
    5: [[0, -64, 0], [-61.3, -17.3, -72], [-40.9, 53.3, -144], [40.9, 53.3, 144], [61.3, -17.3, 72]],
    6: [[0, -64, 0], [-56.5, -36, -60], [-56.5, 36, -120], [0, 64, 180], [56.5, 36, 120], [56.5, -36, 60]],
  };
  const LEAF = [[0, -16], [4, -4], [8, 0], [4, 4], [0, 16], [-4, 4], [-8, 0], [-4, -4], [0, -16]];
  const LEAVES = [30, 90, 150, 210, 270, 330].map((turn) => [46 * Math.sin(turn * Math.PI / 180), -46 * Math.cos(turn * Math.PI / 180), turn]);
  const drawn = (shape, places) => places.map(([x, y, turn]) => {
    const [cos, sin] = [Math.cos(turn * Math.PI / 180), Math.sin(turn * Math.PI / 180)];
    const [first, ...others] = shape.map(([across, down]) => `${(x + across * cos - down * sin).toFixed(1)} ${(y + across * sin + down * cos).toFixed(1)}`);
    return `M${first}Q${others.join(" ")}Z`;
  }).join("");
  function starSign(stage, lit = 0) {
    const isWhole = stage > 6;
    const petals = PETALS[isWhole ? 6 : stage];
    const room = petals.length > 1 ? 118 : 76;   // one petal alone would be tiny
    return h`<svg class="tc-sign ${isWhole && "is-whole"}" viewBox="${-room} ${-room} ${2 * room} ${2 * room}" aria-hidden="true"><path class="is-rim" d="${isWhole ? drawn(PETAL, petals) : ""}"/><path class="is-dim" d="${isWhole ? "" : drawn(PETAL, petals.slice(lit))}"/><path class="is-lit" d="${drawn(PETAL, isWhole ? petals : petals.slice(0, lit))}"/><path class="is-leaf" d="${isWhole ? drawn(LEAF, LEAVES) : ""}"/></svg>`;
  }
  // Of an Aniimo of the team: its stage and how many of the stage's levels it has.
  const starOf = (a) => starSign(a.star, a.options.starUp?.level || 0);
  // The stages to choose from: those behind it are whole.
  const stageButtons = (a) => Object.keys(T().data.star_up || {}).map(Number).sort((left, right) => left - right)
    .map((stage) => h`<button type="button" class="${stage <= a.star && "is-on"} ${stage === a.star && "is-now"}" data-do="star" data-slot="${a.slot}" data-stage="${stage}" aria-label="${tx("common.stage_value", "Stage {value}", { value: stage })}" aria-pressed="${String(stage <= a.star)}">${stage === a.star ? starOf(a) : starSign(stage, stage < a.star ? stage : 0)}</button>`);

  // "Lv 70 · (sign) 5 · ESTJ · CP 12,345"
  const buildLine = (a) => h`<span class="tc-line">${tx("common.lv_aniimolevel", "Lv {aniimoLevel}", { aniimoLevel: a.level })} · ${starOf(a)}${a.star}${a.letters.length ? [" · ", lettersOf(a.letters)] : ""}</span>`;

  // What of an Aniimo from the player's own game isn't a reading, in plain words; "" when there is nothing to say.
  const PART_NAMES = {
    potential: () => tx("columns.potential", "Potential"), star: () => tx("common.star_up", "Star-Up"), personality: () => tx("team.personality", "Personality"),
    perfect: () => tx("team.perfect_quality", "Perfect quality"), skills: () => tx("common.skills", "Skills"), item: () => tx("team.held_item", "Held item"),
    gender: () => tx("columns.gender", "Gender"),
  };
  const partNames = (parts) => parts.map((part) => PART_NAMES[part]()).join(", ");
  function gameNoteOf(a) {
    const Own = window.AniilogsOwnAniimo;
    const left = Own?.leftOf(a.member) || [];
    return [left.includes(Own?.WHOLE) ? tx("columns.only_who_known", "Only the Aniimo is from your game. Set its training yourself.")
      : left.length > 0 && tx("columns.parts_not_read", "Not read in your game: {parts}.", { parts: partNames(left) }),
    Own?.differs(a.member) && tx("columns.stats_differ", "The stats in the game are different. Check this one.")].filter(Boolean).join(" ");
  }
  const gameNote = (a) => {
    const text = gameNoteOf(a);
    return text && h`<p class="tc-game" data-key="game">${text}</p>`;
  };

  function levelRow(a) {
    if (a.isFixed || T().model.mode === "eggheist") return h`<div class="tc-level"><span>${tx("common.level", "Level")}</span><b>${a.level}</b><small>${tx("columns.level_set", "{mode} sets every Aniimo to {n}", { mode: (mode().setsLevel || mode().name)(), n: a.level })}</small></div>`;
    return h`<label class="tc-level"><span>${tx("common.level", "Level")}</span><input type="range" min="1" max="${levelCap()}" value="${a.level}" data-level="${a.slot}"/><b>${a.level}</b></label>`;
  }

  function starRow(a) {
    return h`<div class="tc-field"><span class="tc-field-name"><span>${tx("columns.star_up_stage", "Star-Up, stage {n}", { n: a.star })}</span><button type="button" class="tc-link" data-do="fullTraining" data-slot="${a.slot}">${tx("common.more", "More")}</button></span>
      <span class="tc-stages">${stageButtons(a)}</span></div>`;
  }

  function lettersRow(a) {
    return h`<div class="tc-field"><span class="tc-field-name">${tx("team.personality", "Personality")}</span>
      <span class="tc-pairs">${T().PERSONALITY_PAIRS.map((pair) => h`<span>${pair.map((letter) => {
        const on = a.letters.includes(letter);
        return h`<button type="button" class="${tint(letter)} ${on && "is-on"}" data-do="letter" data-slot="${a.slot}" data-letter="${letter}" aria-pressed="${String(on)}">${letter}</button>`;
      })}</span>`)}</span></div>`;
  }

  // The six values with their places, in the Training panel that lies over the bars.
  const sixValues = (a) => h`<div class="tc-six">${STATS.map(([stat]) => {
    const bar = a.bars.find((entry) => entry.stat === stat);
    return h`<span title="${rankText(bar)}">${statIcon(stat)}<em>${word(stat)}</em><b class="${bar.plus > 0 && "tc-up"}">${num(bar.value)}</b><small>#${bar.rank}</small></span>`;
  })}</div>`;

  // Lies over the bars and is as high as they are, so opening it moves nothing on the page.
  function trainingPanel(a) {
    return h`<div class="tc-training ${state.risen === a.slot && "is-new"}" id="tcTraining${a.slot}" role="group" aria-label="${tx("columns.training_of", "Training of {name}", { name: a.name })}">
      ${sixValues(a)}${levelRow(a)}${a.isFixed ? h`<div class="tc-fixed"><p class="tc-note">${fixedText(a)}</p><button type="button" class="tc-link" data-do="fullTraining" data-slot="${a.slot}">${tx("common.more", "More")}</button></div>` : starRow(a)}${lettersRow(a)}</div>`;
  }
  const fixedText = (a) => (a.star
    ? tx("columns.fixed_build_star", "Fixed build: Lv {level}, Star-Up {stage}. Your held item and your personality count.", { level: a.level, stage: `${a.star}-${a.options.starUp?.level || 0}` })
    : tx("columns.fixed_build_plain", "Fixed build: Lv {level}, no Star-Up. Your held item and your personality count.", { level: a.level }));

  function emptyPlace(slot) {
    const text = isDuel() ? (slot ? tx("columns.choose_opponent", "Choose the opponent") : tx("columns.choose_yours", "Choose your Aniimo")) : isReserve(slot) ? tx("columns.add_reserve", "Add a reserve") : isSupport(slot) ? tx("columns.add_support", "Add a support") : tx("columns.add_aniimo", "Add an Aniimo");
    return h`<button type="button" class="tc-empty" data-do="pick" data-slot="${slot}"><b aria-hidden="true">+</b><span>${text}</span></button>`;
  }

  function column(slot) {
    const a = at(slot);
    if (!a) return h`<div class="tc-column is-empty" data-key="column-${slot}" data-column="${slot}">${emptyPlace(slot)}${isDuel() && pieces.duelTeam(slot)}</div>`;
    const open = state.training.has(slot);
    const isMain = oneMain() && slot === T().mainSlot();
    const move = isSupport(slot) ? ["main", tx("columns.make_main", "Make main")]
      : T().model.mode === "holosim" && !isReserve(slot) && at(T().RESERVE_SLOT) ? ["bench", tx("columns.to_reserve", "To reserve")] : null;
    return h`<div class="tc-column" data-key="column-${slot}" data-column="${slot}" role="group" aria-label="${placeName(slot)}: ${a.name}" style="--el:${a.color}">
      <span class="tc-place">${isMain ? tx("columns.main_you_play", "Main Aniimo, you play it") : placeName(slot)}</span>
      <div class="tc-art">${figure(a.id)}${isDuel() && pieces.duelTeam(slot)}</div>
      <div class="tc-name" style="--em:${(Number(widthOf(a.name)) + (a.gender ? 0.95 : 0)).toFixed(2)}">${signs(a.entry)}<h2>${nameLink(a)}${genderMark(a)}</h2></div>
      ${move && h`<button type="button" class="tc-btn tc-move" data-do="${move[0]}" data-slot="${slot}">${move[1]}</button>`}
      <small class="tc-about">${buildLine(a)} · ${cpText(a)}</small>
      <div class="tc-rows">${rows(a)}</div>
      <div class="tc-lift ${open && "is-open"}">${statBars(a)}${open && trainingPanel(a)}</div>
      <div class="tc-acts">
        <button type="button" class="tc-btn tc-train" data-do="training" data-slot="${slot}" aria-expanded="${String(open)}" aria-controls="${open && `tcTraining${slot}`}">${tx("columns.training", "Training")}<span aria-hidden="true">▴</span></button>
        <button type="button" class="tc-btn" data-do="pick" data-slot="${slot}">${tx("columns.change", "Change")}</button>
        ${!isDuel() && h`<button type="button" class="tc-btn tc-remove" data-do="remove" data-slot="${slot}" title="${tx("common.remove", "Remove")}"><span>${tx("common.remove", "Remove")}</span></button>`}
      </div>${gameNote(a)}
    </div>`;
  }

  // ---- The page ------------------------------------------------------------------------------

  // How much room there is, in the page's own pixels (big screens show the site enlarged).
  //   columns: side by side; table: the small table; phone: the same, and sheets fill the window
  // A phone on its side is still a phone; five places need more room to stand side by side.
  const isLow = () => window.matchMedia("(max-height: 520px)").matches;
  function layout() {
    const width = T().host.panel.clientWidth;
    if (width <= 760 || (width <= 1000 && isLow())) return "phone";
    return width <= (T().slotIndexes().length > 4 || isDuel() ? 1060 : 900) ? "table" : "columns";
  }
  // Little room in height too: shorter words.
  const low = () => layout() === "phone" || isLow();

  const dots = (kind) => h`<span class="tc-dots is-${kind}" aria-hidden="true">${kind === "main" ? h`<i class="is-big"></i><i></i><i></i><i></i>` : Array.from({ length: kind === "five" ? 5 : 4 }, () => h`<i class="is-big"></i>`)}</span>`;

  function head() {
    const now = mode();
    const isTypes = T().isTypes;
    const small = layout() === "phone";
    const button = (entry) => h`<button type="button" class="tc-mode" data-do="mode" data-id="${entry.id}" aria-pressed="${String(entry === now && !isTypes)}">${dots(entry.dots)}<span>${small && entry.short ? entry.short() : entry.name()}</span></button>`;
    return h`<header class="tc-head" data-i18n-skip><h1>${tx("common.team_builder", "Team Builder")}</h1>
      <div class="tc-modes" role="group" aria-label="${tx("columns.what_for", "What is the team for?")}">${MODES.filter((entry) => !entry.pvp).map(button)}
        <button type="button" class="tc-mode tc-pvp" data-do="pvp" aria-haspopup="dialog" aria-pressed="${String(Boolean(now.pvp) && !isTypes)}"><b>PvP</b><span>${now.pvp ? now.name() : tx("columns.against_players", "Against players")}</span></button></div></header>`;
  }

  function teamBar() {
    return h`<div class="tc-team" data-i18n-skip>
      <button type="button" class="tc-btn tc-teams" data-do="teams" aria-haspopup="dialog"><span>${team()?.name}</span><i aria-hidden="true">▾</i></button>
      <button type="button" class="tc-btn" data-do="copyTeam" aria-haspopup="dialog">${tx("columns.use_in_other_mode", "Use in another mode")}</button>
      <span class="tc-space"></span>
      <button type="button" class="tc-btn" data-do="import" aria-haspopup="dialog">${tx("team.import", "Import")}</button>
      <button type="button" class="tc-btn" data-do="card">${tx("columns.team_card", "Team card")}</button>
      <button type="button" class="tc-btn is-strong" data-do="link">${tx("explorer.copy_link", "Copy link")}</button>
      <button type="button" class="tc-btn tc-dots-button" data-do="more" aria-haspopup="dialog" aria-label="${tx("common.more", "More")}">⋯</button>
    </div><p class="tc-rule" data-i18n-skip>${mode().rule()}</p>`;
  }

  // For teams from before the Core skill had its place among the two skills.
  function coreHint() {
    if (!T().slotIndexes().some(isUndecided)) return null;
    return h`<div class="tc-hint" data-i18n-skip><p>${tx("columns.core_hint", "In the game a Core skill takes one of the two skill places. In this team they aren't equipped yet.")}</p>
      <button type="button" class="tc-btn is-strong" data-do="equipCore">${tx("columns.core_equip", "Equip them")}</button>
      <button type="button" class="tc-btn" data-do="keepPicks">${tx("columns.core_keep", "Keep as is")}</button></div>`;
  }

  // What stands under the tabs got shorter, and with it the page: it keeps the height that leaves the tabs in their place.
  function holdTabs(top) {
    const row = root.querySelector(".tc-tabs");
    const slipped = row.getBoundingClientRect().top - top;
    if (slipped < 1) return;
    const zoom = row.currentCSSZoom || 1;
    const part = row.closest(".tc-below");
    state.room = part.offsetHeight + Math.ceil(slipped / zoom);
    part.style.minHeight = `${state.room}px`;
    T().host.panel.scrollTop += slipped / zoom;
    window.scrollBy(0, row.getBoundingClientRect().top - top);
  }

  function below() {
    const shown = tabs.filter((tab) => tab.shown?.() ?? true);
    if (!shown.length) return null;
    const open = shown.find((tab) => tab.id === T().view.columns?.tab) || shown[0];
    const touched = at(T().model.activeSlot) || at(filled()[0]);
    return h`<div class="tc-below" style="--el:${touched?.color || "var(--accent)"}${state.room ? `;min-height:${state.room}px` : ""}">
      <div class="tc-tabs" role="tablist" data-i18n-skip>${shown.map((tab) => h`<button type="button" role="tab" id="tcTab-${tab.id}" aria-selected="${String(tab === open)}" tabindex="${tab === open ? "0" : "-1"}" aria-controls="tcTabBody" data-do="tab" data-id="${tab.id}">${tab.label()}</button>`)}</div>
      <div class="tc-tab-body" id="tcTabBody" role="tabpanel" aria-labelledby="tcTab-${open.id}">${open.render()}</div></div>`;
  }

  function foot() {
    const build = document.querySelector("#appVersion")?.textContent.trim();
    return h`<footer class="tc-foot" data-i18n-skip><button type="button" class="tc-link" data-do="types" aria-current="${T().isTypes && "page"}">${tx("common.type_matchups", "Type matchups")}</button><a class="tc-link" href="/guides/">${tx("common.guides", "Guides")}</a>
      ${build && h`<button type="button" class="tc-link" data-do="changelog">${build}</button>`}
      <span>${T().isSaved ? tx("columns.saved_here", "Teams are saved in this browser.") : notSaved()}</span></footer>`;
  }

  function page() {
    const kind = layout();
    const slots = T().slotIndexes();
    if (isDuel()) return pieces.duel(head(), foot());
    return h`<div class="tc is-${kind} ${low() && "is-low"}" aria-live="off">${head()}${kind === "phone" && pieces.phoneBar ? pieces.phoneBar() : teamBar()}${coreHint()}${pieces.talents?.()}
      ${kind !== "columns" && pieces.table ? pieces.table()
        : h`<div class="tc-columns" style="--places:${slots.length}" data-i18n-skip>${slots.map(column)}</div>`}
      ${filled().length > 0 && wordsLine()}${below()}${foot()}</div>`;
  }

  let root = null;
  let lastLayout = "";
  function draw() {
    if (!T()?.host || !T().data || T().host.panel.hidden) return;   // an answer that comes after the page was left
    known = new Map();
    if (isDuel()) pieces.duelReady();
    if (state.trainingOf !== teamId()) {
      state.trainingOf = teamId();
      state.training.clear();
      state.tip = null;
    }
    if (state.tip && !at(state.tip.slot)) state.tip = null;
    const { panel } = T().host;
    const types = T().typesPage();
    if (types) {
      drawTypes(panel, types);
      return;
    }
    panel.classList.remove("tcd-types");
    if (root?.classList.contains("tcd-part")) root = null;
    const fresh = page();
    let isFirst = false;
    if (root?.isConnected) root = morph(root, fresh);
    else {
      panel.replaceChildren(fresh);
      root = panel.firstElementChild;
      watch(panel);
      isFirst = true;
    }
    lastLayout = layout();
    document.body.classList.add("team-columns-open");
    state.risen = -1;
    dropOldUndo();
    drawSheet();
    if (state.focus) {
      const now = document.activeElement;
      const lost = !now || now === document.body || now === dialog;
      const node = lost && (dialog?.open ? dialog : root).querySelector(state.focus);
      if (node) {
        node.focus({ preventScroll: true });
        if ("tcKeys" in document.documentElement.dataset) node.scrollIntoView({ block: "nearest" });
      }
      if (node || !dialog?.open) state.focus = "";   // what isn't in the open sheet waits until it is closed
    }
    if (isFirst) tellStatus();   // a shared link was opened, or couldn't be
    if (!T().isSaved && !toldUnsaved) window.setTimeout(() => toast(notSaved()), 0);   // after what the change itself says
    toldUnsaved = !T().isSaved;
  }
  let toldUnsaved = false;
  const notSaved = () => tx("columns.not_saved", "This browser can't save right now: your changes last until you close the page.");

  // Type matchups: the page as it was, under the head of all the others. It is drawn anew each time.
  function drawTypes(panel, types) {
    const place = document.scrollingElement.scrollTop;
    const part = (inner) => h`<div class="tc is-${layout()} tcd-part">${inner}</div>`;
    panel.classList.add("tcd-types");
    panel.replaceChildren(part(head()), types, part(foot()));
    document.scrollingElement.scrollTop = place;
    root = panel.firstElementChild;
    lastLayout = layout();
    watch(panel);
    document.body.classList.add("team-columns-open");
    drawSheet();
  }

  // While something is dragged: only the Aniimo it is about, or the sheet it is in.
  function drawOnly(slot) {
    known = new Map();
    if (dialog?.open) drawSheet();
    else {
      const old = root?.querySelector(`[data-column="${slot}"]`);
      if (old) morph(old, column(slot));
      else if (root?.isConnected) morph(root, page());
      const beside = isDuel() && root?.querySelector(".tcd-result");
      if (old && beside) morph(beside, pieces.duelResult());
    }
    document.querySelectorAll(".tc .tc-words").forEach((line) => morph(line, wordsLine(line.className)));
  }

  let observer = null;
  function watch(panel) {
    observer?.disconnect();
    observer = new ResizeObserver(() => { if (root?.isConnected && layout() !== lastLayout) draw(); });
    observer.observe(panel);
  }

  // The page is left: another section of the site, or the layout from before.
  function leave() {
    if (!root && !dialog) return;
    T().host?.panel.classList.remove("tcd-types");
    endDrag(false);
    observer?.disconnect();
    document.body.classList.remove("team-columns-open");
    taken = null;
    putAway();
    document.querySelectorAll(".tc-say").forEach((line) => line.remove());
    sheetStack = [];
    drawSheet();
    root = null;
  }

  // ---- Sheets --------------------------------------------------------------------------------
  // What opens on top of the page. sheets[name](params) gives { title, body } and, if wanted:
  //   sub: stands under the title and doesn't scroll   foot: the same at the end   className
  //   head: in place of the title (the × stays)        focus: a selector, where the focus goes when it opens
  // A sheet opened from another one goes back to it. An open sheet is drawn anew with the page.

  let dialog = null;
  let sheetStack = [];   // [{ name, params }], the last one is shown
  const sheetNow = () => sheetStack[sheetStack.length - 1] || null;

  // over: true opens it on top of the one that is open now, else it takes its place
  function openSheet(name, params = {}, { over = false } = {}) {
    if (!sheets[name]) return;
    putAway();
    flipped = performance.now();
    state.tip = null;
    const next = { name, params };
    if (over) keepPlace();
    sheetStack = over ? [...sheetStack, next] : [next];
    drawSheet();
  }

  // Before another sheet opens over it: how far this one is scrolled and what was pressed in it.
  function keepPlace() {
    const pressed = document.activeElement?.closest?.("[data-do]");
    if (!sheetNow() || !dialog?.open) return;
    sheetNow().back = {
      top: dialog.querySelector(".tc-sheet-body")?.scrollTop || 0,
      pressed: pressed && dialog.contains(pressed) ? [...pressed.attributes].filter(({ name }) => /^data-(?!key|own|same)/u.test(name)).map(({ name, value }) => `[${name}="${CSS.escape(value)}"]`).join("") : "",
    };
  }

  // Closes the sheet on top; all: every one.
  function closeSheet({ all = false } = {}) {
    sheetStack = all ? [] : sheetStack.slice(0, -1);
    state.tip = null;
    if (!sheetStack.length) flipped = performance.now();
    drawSheet();
    if (!sheetStack.length && root?.isConnected) draw();
    bringBack();
  }

  // Another place, another part: the open sheet goes on with other params.
  function changeSheet(params) {
    const now = sheetStack.pop();
    if (!now) return;
    sheetStack.push({ ...now, params: { ...now.params, ...params } });
    drawSheet();
  }

  // The head of a phone's sheet about one Aniimo: who it is, and ‹ › to the others of the team.
  function whoHead(slot) {
    const a = at(slot);
    const go = (by, label) => filled().length > 1 && h`<button type="button" class="tc-turn" data-do="turn" data-by="${by}" aria-label="${label}">${by < 0 ? "‹" : "›"}</button>`;
    return h`<div class="tc-who">${go(-1, tx("columns.previous_one", "Previous Aniimo"))}<span class="tc-who-picture">${figure(a.id, { size: "small" })}</span>
      <span class="tc-who-name"><h2 id="tcSheetTitle">${a.name}${genderMark(a)}</h2><small class="tc-dotted" data-i18n-skip="">${[placeName(slot), formName(a.entry), cpText(a)].filter(Boolean).map((text) => h`<span>${text}</span>`)}</small></span>${go(1, tx("columns.next_one", "Next Aniimo"))}</div>`;
  }

  function drawSheet() {
    const now = sheetNow();
    if (!now) {
      if (message.node?.parentNode === dialog) {   // it goes on without the sheet
        message.node.style.bottom = "";
        document.body.append(message.node);
      }
      if (dialog?.open) dialog.close();
      return;
    }
    if (!dialog) {
      dialog = h`<dialog class="tc tc-sheet" aria-labelledby="tcSheetTitle"></dialog>`;
      // Escape and a press beside the sheet close the one on top.
      dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        closeSheet();
      });
      dialog.addEventListener("click", (event) => { if (event.target === dialog) closeSheet(); });
      // Pressed several times without anything in between, the browser closes it without asking.
      dialog.addEventListener("close", () => { if (!dialog.open && sheetStack.length) closeSheet({ all: true }); });
      document.body.append(dialog);
    }
    const parts = sheets[now.name](now.params);
    if (!parts) {   // what it was about is gone
      closeSheet();
      return;
    }
    const isNew = !dialog.open || dialog.dataset.sheet !== now.name;
    dialog.dataset.sheet = now.name;
    dialog.className = ["tc tc-sheet", `is-${layout()}`, low() && "is-low", parts.className].filter(Boolean).join(" ");
    const fresh = h`<div class="tc-sheet-box" data-key="${now.name}">
      <header class="tc-sheet-head" data-i18n-skip>${parts.head || h`<h2 id="tcSheetTitle">${parts.title}</h2>`}<button type="button" class="tc-close" data-do="close" aria-label="${tx("common.close", "Close")}">×</button></header>
      ${parts.sub && h`<div class="tc-sheet-sub">${parts.sub}</div>`}
      <div class="tc-sheet-body">${parts.body}</div>
      ${parts.foot && h`<div class="tc-sheet-foot">${parts.foot}</div>`}</div>`;
    if (dialog.firstElementChild) morph(dialog.firstElementChild, fresh);
    else dialog.append(fresh);
    if (!dialog.open) {
      dialog.showModal();
      dialog.querySelector(".tc-sheet-body").scrollTop = 0;   // not where it was left the last time
    }
    if (!isNew) return;
    const { back } = now;
    delete now.back;
    if (back) dialog.querySelector(".tc-sheet-body").scrollTop = back.top;
    ((back?.pressed && dialog.querySelector(back.pressed)) || dialog.querySelector(parts.focus || ".tc-close") || dialog).focus({ preventScroll: true });
  }

  // ---- Messages ------------------------------------------------------------------------------

  // One at a time. What can be taken back waits while a sheet or another message is there, and goes when its message has
  // been seen for long enough or the team changes again.
  const message = { node: null, timer: 0, isUndo: false };
  let taken = null;   // { text, undo, stamp }
  function toast(text, undo = null) {
    if (undo) taken = { text, undo, stamp: stamp() };
    show(text, Boolean(undo));
    say(text);
  }
  function show(text, isUndo) {
    putAway();
    message.isUndo = isUndo;
    message.node = h`<div class="tc tc-toast ${isUndo && "has-undo"}" data-i18n-skip><span>${text}</span>${isUndo && h`<button type="button" data-do="undo" title="Ctrl+Z" aria-keyshortcuts="Control+Z">${tx("common.undo", "Undo")}</button>`}</div>`;
    const host = dialog?.open ? dialog : document.body;
    host.append(message.node);
    // Over a short sheet on a phone there is room: not over its rows.
    const room = host === dialog && layout() === "phone" ? dialog.getBoundingClientRect().top : 0;
    if (room > message.node.offsetHeight + 16) message.node.style.bottom = `${window.innerHeight - room + 8}px`;
    const { node } = message;
    const inUse = () => node.contains(document.activeElement) || (node.matches(":hover") && window.matchMedia("(hover: hover)").matches);
    const goUnlessUsed = () => {
      if (inUse()) {
        message.timer = window.setTimeout(goUnlessUsed, 1500);
        return;
      }
      if (isUndo) taken = null;
      hush();
    };
    message.timer = window.setTimeout(goUnlessUsed, Math.max(isUndo ? 7000 : 2800, String(text).length * 60));
  }
  // For a screen reader: it reads what changes in a line that is there already, and only inside an open dialog.
  let spoken = 0;
  function say(text) {
    const host = dialog?.open ? dialog : document.body;
    const line = host.querySelector(":scope > .tc-say") || host.appendChild(h`<div class="tc-vh tc-say" role="status" data-i18n-skip></div>`);
    line.textContent = "";
    window.clearTimeout(spoken);
    spoken = window.setTimeout(() => { line.textContent = text; }, 80);
  }
  function putAway() {
    window.clearTimeout(message.timer);
    message.node?.remove();
    Object.assign(message, { node: null, isUndo: false });
  }
  function hush() {
    putAway();
    bringBack();
  }
  function bringBack() {
    dropOldUndo();
    if (taken && !message.node && root?.isConnected) show(taken.text, true);
  }

  // ---- Changing potential ----------------------------------------------------------------------

  const between = (value, low_, high) => Math.max(low_, Math.min(high, value));

  // A drag changes the member itself and draws; it is saved when it ends.
  function putPotential(slot, stat, points) {
    const build = member(slot);
    build.potential = { ...window.AniilogsPotentialEditor.ownPotential(build.potential), [stat]: between(points, 0, POTENTIAL_CAP) };
    drawOnly(slot);
  }
  function setPotential(slot, stat, points) {
    const value = between(points, 0, POTENTIAL_CAP);
    touch(slot);
    state.tip = { slot, stat };
    if (value === pointsOf(slot, stat)) return;
    putPotential(slot, stat, value);
    T().changeTeam(() => {}, { redraw: false });
    known = new Map();
    dropOldUndo();
    drawSoon();
  }
  // The rest of the page follows a bar that was moved: the tabs go by the Aniimo touched last and by its stats.
  let soon = 0;
  function drawSoon() {
    window.clearTimeout(soon);
    soon = window.setTimeout(() => { if (root?.isConnected && !drag) draw(); }, 160);
  }

  // The knob stands at the stat's place on the scale and goes where the mouse or the finger goes, from the place of
  // potential 0 to that of 20; left of it is 0, right of it is 20.
  // Mouse: a press puts it there. Finger: a tap sets it, sideways drags, up and down scrolls the page (touch-action), and
  // a scroll changes nothing, nor does the tap that stops a page still rolling.
  // Gripped beside its middle the knob doesn't jump: that bit of distance is gone after 40 px of way. Between two steps
  // it stays with the finger and settles when it is let go.
  const GRIP = 10;
  let drag = null;
  let rolled = 0;

  const trackOf = (event) => event.target.closest?.(".tc-track[data-bar]");
  const aim = (node) => {
    const [slot, stat] = node.dataset.bar.split(":");
    return { slot: Number(slot), stat };
  };

  // Whether a place on the screen is on the part from outside: from the knob's edge (a bar without a knob: from the
  // Aniimo's own end) to its end, as the styles draw it, and a little more for a finger.
  const MORE_LEAST = 6;
  function onMore(event) {
    const track = event.target.closest?.(".tc .tc-track");
    if (!track) return null;
    const [slot, stat] = track.closest(".tc-bar").dataset.row.split(":");
    const a = at(Number(slot));
    const bar = a?.bars.find((entry) => entry.stat === stat);
    if (!(bar?.plus > 0)) return null;
    const box = track.getBoundingClientRect();
    const zoom = track.currentCSSZoom || 1;
    const spot = (place) => box.left + GRIP * zoom + (box.width - 2 * GRIP * zoom) * place;
    const from = a.isFixed ? spot(bar.true) : spot(bar.knob) + GRIP * zoom;
    const to = Math.max(spot(bar.sum), from + MORE_LEAST * zoom) + (event.pointerType === "mouse" ? 2 : 8) * zoom;
    const aside = Math.abs(event.clientY - box.top - box.height / 2);
    return event.clientX > from && event.clientX <= to && aside < 15 * zoom ? { slot: Number(slot), stat } : null;
  }

  function startDrag(event, node) {
    const { slot, stat } = aim(node);
    const a = at(slot);
    const bar = a.bars.find((entry) => entry.stat === stat);
    const box = node.getBoundingClientRect();
    const grip = GRIP * (node.currentCSSZoom || 1);
    const own = window.AniilogsPotentialEditor.ownPotential(a.member.potential);
    const off = event.clientX - (box.left + grip + (box.width - 2 * grip) * bar.knob);
    const down = event.clientY - box.top - box.height / 2;
    drag = {
      node, slot, stat, who: a.id, id: event.pointerId, x: event.clientX, y: event.clientY, grip, before: a.member.potential, on: false, at: bar.knob,
      low: bar.start, high: bar.end, isMore: Boolean(onMore(event)), off: Math.abs(off) > grip && !onMore(event) ? 0 : off,
      // where the knob stands at each of the 21 steps
      steps: Array.from({ length: POTENTIAL_CAP + 1 }, (_, points) => ranks().bars(a.id, { ...a.alone, potential: { ...own, [stat]: points } }).find((entry) => entry.stat === stat).knob),
      isTap: down > -12 * (node.currentCSSZoom || 1) && down < 17 * (node.currentCSSZoom || 1) && performance.now() - rolled > 120,
    };
  }
  function placeUnder(x) {
    const box = drag.node.getBoundingClientRect();
    const off = drag.off * Math.max(0, 1 - Math.abs(x - drag.x) / 40);
    return between((x - off - box.left - drag.grip) / (box.width - 2 * drag.grip), drag.low, drag.high);
  }
  const nearest = (place) => drag.steps.reduce((best, step, points) => (Math.abs(step - place) < Math.abs(drag.steps[best] - place) ? points : best), 0);

  function follow(x) {
    drag.at = Number(placeUnder(x).toFixed(4));
    const points = nearest(drag.at);
    if (points !== pointsOf(drag.slot, drag.stat)) putPotential(drag.slot, drag.stat, points);
    else drag.node.closest(".tc-bar")?.style.setProperty("--x", drag.at);
  }
  function grab() {
    drag.on = true;
    tellGain(null);
    drag.node.setPointerCapture?.(drag.id);
    drag.node.focus({ preventScroll: true });
    drag.node.closest(".tc-bar")?.classList.add("is-held");
    touch(drag.slot);
    tellAbout(drag.slot, drag.stat);
  }
  function endDrag(keepIt) {
    const ended = drag;
    if (ended?.on && keepIt && at(ended.slot)?.id === ended.who) {
      const points = nearest(ended.at);
      if (points !== pointsOf(ended.slot, ended.stat)) putPotential(ended.slot, ended.stat, points);   // another tab saved meanwhile
    }
    drag = null;
    if (!ended?.on) return;
    const build = member(ended.slot);
    if (!keepIt && build) {
      if (ended.before === undefined) delete build.potential;
      else build.potential = ended.before;
    }
    T().changeTeam(() => {}, { redraw: false });
    dropOldUndo();
    if (root?.isConnected) draw();
  }

  // ---- Presses and keys ------------------------------------------------------------------------

  const inView = (node) => Boolean(node?.closest?.(".tc"));

  // The ring around a bar is for the keyboard only: a press focuses the bar too.
  document.addEventListener("keydown", () => { document.documentElement.dataset.tcKeys = ""; }, true);
  document.addEventListener("pointerdown", () => { delete document.documentElement.dataset.tcKeys; }, true);

  document.addEventListener("scroll", () => { rolled = performance.now(); }, { capture: true, passive: true });

  // Buttons with data-hold (− and +) go on as long as they are held.
  let hold = null;   // { node, timer, went }
  const endHold = () => window.clearTimeout(hold?.timer);
  document.addEventListener("pointerdown", (event) => {
    const node = event.target.closest?.(".tc [data-hold]");
    endHold();
    hold = null;
    if (!node || event.button) return;
    const again = () => {
      if (!node.isConnected || node.getAttribute("aria-disabled") === "true") return;
      hold.went = true;
      actions[node.dataset.do](node.dataset, node, event);
      hold.timer = window.setTimeout(again, 90);
    };
    hold = { node, went: false, timer: window.setTimeout(again, 420) };
  });
  ["pointerup", "pointercancel"].forEach((type) => document.addEventListener(type, endHold));
  window.addEventListener("blur", endHold);
  document.addEventListener("contextmenu", (event) => { if (hold?.node.contains(event.target)) event.preventDefault(); });   // a long press

  // The second half of a double tap lands on what came up or what was underneath, also outside of this page (the bar at
  // the bottom): right after a sheet opened or closed a press in the same spot doesn't count.
  let flipped = -1000;
  let pressed = { x: -99, y: -99 };
  document.addEventListener("click", (event) => {
    if (!event.detail) return;   // by the keyboard
    if (performance.now() - flipped < 500 && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < 40) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    pressed = { x: event.clientX, y: event.clientY };
  }, true);

  document.addEventListener("click", (event) => {
    const node = event.target.closest?.(".tc [data-do]");
    if (node) {
      if (hold?.went && hold.node === node && event.detail) {   // the click that ends it
        hold = null;
        return;
      }
      // the second half of a double click on "Remove" lands on the empty place
      if (event.detail > 1 && node.matches(".tc-empty, .tcm-empty")) return;
      if (node.getAttribute("aria-disabled") === "true") return;
      actions[node.dataset.do]?.(node.dataset, node, event);
      return;
    }
    const more = event.target.closest?.(".tc .tc-bar.is-fixed") && onMore(event);   // (a bar with a knob: pointerup)
    if (more) actions.gain(more);
    const row = event.target.closest?.(".tc .tc-bar");   // a press beside a bar tells about it
    if (row) tellAbout(Number(row.dataset.row.split(":")[0]), row.dataset.row.split(":")[1]);
  });

  document.addEventListener("input", (event) => {
    const { level } = event.target.dataset || {};
    if (level === undefined || !inView(event.target)) return;
    touch(Number(level));
    member(Number(level)).level = Number(event.target.value);
    drawOnly(Number(level));
  });
  document.addEventListener("change", (event) => {
    if (event.target.dataset?.level !== undefined && inView(event.target)) T().changeTeam(() => {});
  });

  document.addEventListener("pointerdown", (event) => {
    const node = trackOf(event);
    if (state.gain?.stays && !event.target.closest?.(".tc-plus") && !onMore(event)) tellGain(null);
    if (!node || drag || event.button) return;
    startDrag(event, node);
    // On the part from outside nothing is set: a press tells about it, and who drags from there has the knob in hand.
    if (event.pointerType !== "mouse" || drag.isMore) return;
    grab();
    follow(event.clientX);
  });
  document.addEventListener("pointermove", (event) => {
    if (!drag) {
      if (event.pointerType !== "mouse" || !root) return;
      const row = event.target.closest?.(".tc .tc-bar");
      if (row) tellAbout(Number(row.dataset.row.split(":")[0]), row.dataset.row.split(":")[1]);
      else if (state.tip) tellAbout(null);
      const plus = event.target.closest?.(".tc .tc-plus");
      const more = plus ? { slot: Number(plus.dataset.slot), stat: plus.dataset.stat } : onMore(event);
      if (!state.gain?.stays) tellGain(more ? more.slot : null, more?.stat);
      return;
    }
    if (event.pointerId !== drag.id) return;
    if (!drag.node.isConnected || (event.pointerType === "mouse" && !event.buttons)) {
      endDrag(true);
      return;
    }
    if (!drag.on) {
      const across = Math.abs(event.clientX - drag.x);
      if (across < 4 || across < Math.abs(event.clientY - drag.y)) return;
      grab();
    }
    follow(event.clientX);
  });
  document.addEventListener("pointerup", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.on && drag.isMore) {
      if (drag.isTap && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 10) actions.gain(drag);
    } else if (!drag.on && drag.isTap && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 10) {
      drag.at = placeUnder(drag.x);   // endDrag goes by it
      grab();
      putPotential(drag.slot, drag.stat, nearest(drag.at));
    }
    endDrag(true);
  });
  document.addEventListener("pointercancel", (event) => { if (drag && event.pointerId === drag.id) endDrag(false); });

  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && state.gain) tellGain(null); });
  document.addEventListener("focusin", (event) => {
    const node = trackOf(event);
    if (node?.matches(":focus-visible") && !drag) tellAbout(aim(node).slot, aim(node).stat);
  });
  document.addEventListener("keydown", (event) => {
    const node = trackOf(event);
    if (!node || event.ctrlKey || event.altKey || event.metaKey) return;
    const { slot, stat } = aim(node);
    const points = pointsOf(slot, stat);
    const to = { ArrowRight: points + 1, ArrowUp: points + 1, ArrowLeft: points - 1, ArrowDown: points - 1, PageUp: points + 5, PageDown: points - 5, Home: 0, End: POTENTIAL_CAP }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setPotential(slot, stat, to);
  });

  document.addEventListener("keydown", (event) => {
    const isZ = event.key.toLowerCase() === "z" || (event.code === "KeyZ" && /[^\p{ASCII}\p{Script=Latin}]/u.test(event.key));   // Cyrillic, Greek …: by its place
    if (!taken || !isZ || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
    if (event.target.closest?.("input:not([type=range]), textarea, [contenteditable]")) return;   // there it takes back what was typed
    event.preventDefault();
    actions.undo();
  });

  // The arrows go from tab to tab, as in every row of tabs.
  document.addEventListener("keydown", (event) => {
    const tab = event.target.closest?.(".tc .tc-tabs [role=tab]");
    if (!tab || event.ctrlKey || event.altKey || event.metaKey) return;
    const list = [...tab.parentNode.children];
    const place = list.indexOf(tab);
    const next = { ArrowRight: list[(place + 1) % list.length], ArrowLeft: list.at(place - 1), Home: list[0], End: list.at(-1) }[event.key];
    if (!next) return;
    event.preventDefault();
    next.focus({ preventScroll: true });
    actions.tab(next.dataset);
  });

  // Whether the files beside this one came too, and work.
  const isWhole = () => ["aniimo", "skill", "teams", "trainer", "talents", "gear", "duelAttack", "card"].every((name) => sheets[name]) && tabs.length > 0;

  pieces.column = column;

  window.AniilogsTeamColumns = Object.freeze({
    render: draw, leave, isWhole,
    actions, sheets, tabs, pieces, gives, state,
    // for the files beside this one
    h, tx, rich, num, word, STATS, MODES, POTENTIAL_CAP,
    mode, isDuel, oneMain, isReserve, isSupport, placeName, layout, low,
    member, filled, team, teamId, at, ranks, nameOf, itemName, isLocked, newMember,
    draw, edit, put, putBuild, swap, changeForm, placeSkill, setSkill, touch, withUndo, toast, hush, elementName, openSheet, closeSheet, changeSheet, sheetNow, tellStatus, firstName,
    outsideLines, figure, whoHead, nameLink, formName, cpText, signs, dots, skillPicture, itemPicture, statIcon, facts, factLine, raised, raisedBy, gameSay, opposites, traitLine, genderMark, genderButtons, reachOf, reachTag, REACHES, coreNow, lettersOf, tint, buildLine, gameNote, gameNoteOf, partNames, rankText,
    statBars, sixValues, levelRow, starRow, starOf, stageButtons, lettersRow, fixedText, wordsLine, emptyPlace, rows, asset, background,
  });
})();
