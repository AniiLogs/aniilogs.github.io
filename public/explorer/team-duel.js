// game-audit: n/a shows what duel.js works out; no game rules of its own
// 1v1 as columns: "You" and "Opponent" face each other, the result between them.
// Part of the Team Builder as columns: see team-columns.js.
//
// The two sides are a team of two places (duel.js `team`, handed over by team-builder.js while 1v1 is open), so the
// columns, the sliders, the choice of an Aniimo and all of the training are the page's own. duel.js works everything out
// (calculate) and keeps what is set; this file only shows it.
//
//   duelSet     what is assumed (phone)        duelBuffs   buffs and debuffs to tick     duelBonuses  the player's own
//   duelAttack  one attack with all its numbers   duelTable   all numbers of all attacks   duelHow      how it is counted
(() => {
  "use strict";

  const C = window.AniilogsTeamColumns;
  const T = () => window.AniilogsTeamParts;
  const D = () => window.AniilogsDuel;
  const { h, tx, word, actions, sheets, pieces } = C;

  const SIDES = Object.freeze(["you", "foe"]);
  const onPhone = () => C.layout() === "phone";
  const isOpen = () => T()?.model?.mode === "duel";

  // ---- The two sides -------------------------------------------------------------------------

  const teamBuild = (id) => T().teamMembers.find((member) => String(member.formId) === String(id));
  const picks = ({ activeSkills, corePlace, gender }) => ({ activeSkills: [...activeSkills], corePlace, gender });

  // Whoever is chosen from the team comes with its build and its skills. Anybody else keeps the training this side has:
  // so one opponent after the other can be tried under the same terms.
  pieces.duelBuild = (slot, id, from = teamBuild(id)) => {
    const side = { ...C.member(slot), formId: String(id), ...picks(from || C.newMember(id)) };
    if (from) D().copyBuild(side, T().duelOptions().memberStats[id], Number(T().aniilog.stat_growth?.level_cap) || 70);
    return side;
  };

  // Before anything is drawn: your side starts as the first of your team, and a side saved before this view gets its
  // skills.
  pieces.duelReady = () => {
    result = null;
    D().prepare(T().duelOptions());
    T().model.members.forEach((side) => {
      if (side.formId && !Array.isArray(side.activeSkills) && T().formFor(side)) Object.assign(side, picks(teamBuild(side.formId) || C.newMember(side.formId)));
    });
  };

  // The open team beside the picture: a press puts one of them on this side.
  pieces.duelTeam = (slot) => {
    const seen = new Set();
    const team = T().teamMembers.filter(({ formId }) => !seen.has(formId) && seen.add(formId));
    if (!team.length) return null;
    const now = String(C.member(slot).formId);
    return h`<div class="tcd-team" role="group" aria-label="${tx("common.your_team", "Your team")}">${team.map(({ formId }) => {
      const name = C.nameOf(formId);
      const label = slot ? tx("columns.duel_as_opponent", "{name} as the opponent", { name }) : tx("columns.duel_as_you", "{name} on your side", { name });
      return h`<button type="button" data-key="team-${formId}" data-do="duelFrom" data-slot="${slot}" data-id="${formId}" aria-pressed="${String(now === String(formId))}" aria-label="${label}" title="${label}">${C.figure(formId, { size: "small" })}</button>`;
    })}</div>`;
  };

  // ---- The numbers ---------------------------------------------------------------------------

  // Worked out once for each time the page is drawn, and again with every step of a bar that is pulled.
  let result = null;
  const numbers = () => (result ||= D().calculate(T().duelOptions()));
  const hitsOf = (side) => (side === "you" ? numbers().youHit : numbers().foeHit);
  const share = (hit, value) => (hit.maxHp ? value / hit.maxHp * 100 : NaN);
  const toKo = (hit, row) => (row.average > 0 ? Math.ceil(hit.startHp / row.average) : NaN);
  const count = (value) => (Number.isFinite(value) ? String(value) : "–");
  const arrow = (side) => (side === "you" ? tx("team.you_opponent", "You → Opponent") : tx("team.opponent_you", "Opponent → You"));

  // Who is faster: "you", "foe", "even", "none" (no KO on either side), "" while there is nothing to compare
  function winner() {
    const [mine, theirs] = SIDES.map((side) => hitsOf(side)?.average);
    if (!mine || !theirs) return "";
    if (mine.ko && (!theirs.ko || mine.time < theirs.time)) return "you";
    if (theirs.ko && (!mine.ko || theirs.time < mine.time)) return "foe";
    return mine.ko ? "even" : "none";
  }
  function verdict() {
    const wins = winner();
    if (!wins) return null;
    const text = { you: () => tx("columns.duel_you_win", "You win"), foe: () => tx("columns.duel_opponent_wins", "The opponent wins"), even: () => tx("columns.duel_even", "Dead even"),
      none: () => tx("columns.duel_nobody", "No KO on either side in {n} s", { n: D().rules.maxSeconds }) }[wins]();
    return h`<p class="tcd-verdict is-${wins}" role="status">${text}</p>`;
  }

  const plan = (one) => (one.ko ? tx("team.ko_in_hits", "KO in {hits, plural, one {# hit} other {# hits}} · {time}", { hits: one.hits, time: D().seconds(one.time) }) : tx("team.no_ko_in_maxseconds_s", "No KO in {maxSeconds} s", { maxSeconds: D().rules.maxSeconds }));
  const short = (one) => (one.ko ? tx("team.hits_hits_time", "{hits} hits, {time}", { hits: one.hits, time: D().seconds(one.time) }) : tx("team.no_ko", "no KO"));
  const range = (hit) => tx("team.no_crits_value_every_hit_crits", "No crits: {value} · Every hit crits: {value2}", { value: short(hit.normal), value2: short(hit.crit) });

  function half(side) {
    const hit = hitsOf(side);
    const a = C.at(SIDES.indexOf(side));
    if (!hit) return null;
    return h`<div class="tcd-half ${winner() === side && "is-first"}" style="--el:${a.color}"><small>${arrow(side)}</small>
      ${hit.average ? [h`<strong>${plan(hit.average)}</strong>`, h`<small class="tcd-range">${range(hit)}</small>`] : h`<strong>${tx("team.turn_on_at_least_one_attack", "Turn on at least one attack.")}</strong>`}</div>`;
  }

  // The attacks of one side, the strongest first: how much of the other's HP one hit takes, and how many it needs.
  function attackList(side) {
    const hit = hitsOf(side);
    const a = C.at(SIDES.indexOf(side));
    if (!hit) return null;
    const rows = [...hit.rows].sort((left, right) => Number(right.enabled) - Number(left.enabled) || right.average - left.average);
    const most = Math.max(...rows.map((row) => row.average), 1);
    return h`<div class="tcd-attacks" style="--el:${a.color}" data-key="attacks-${side}">
      <p class="tcd-list-head"><span>${arrow(side)}</span><small>${tx("columns.duel_hp_taken", "HP taken")}</small><small class="tcd-ko">${tx("team.hits_to_ko", "Hits to KO")}</small></p>
      ${rows.map((row) => h`<button type="button" class="tcd-attack ${!row.enabled && "is-off"}" data-key="${row.attack.id}" data-do="duelAttack" data-side="${side}" data-id="${row.attack.id}" style="--share:${(row.average / most).toFixed(3)}">
        ${C.skillPicture(row.attack)}<span class="tcd-attack-name"><strong>${row.attack.name}</strong><small>${kindOf(row.attack)}</small></span>
        <b>${D().percent(share(hit, row.average))}</b><span class="tcd-ko">${count(toKo(hit, row))}</span></button>`)}</div>`;
  }
  const kindOf = (attack) => [attack.group, attack.elementName && C.elementName(attack.elementName)].filter(Boolean).map(word).join(" · ");

  // ---- What is assumed -----------------------------------------------------------------------

  const settings = () => D().settings;
  const hasRules = () => Boolean(T().data.pvp?.rules);
  const RULES = { "": () => tx("columns.duel_own_builds", "Own builds"), fair: () => tx("columns.fair_match", "Fair Match"), eggheist: () => tx("columns.egg_heist_pvp", "Egg Heist PvP") };
  pieces.duelRulesName = () => RULES[settings().rules]();
  const seconds = () => D().seconds(settings().actionSeconds);

  const builds = () => hasRules() && h`<div class="tcd-builds" role="group" aria-label="${tx("team.builds", "Builds")}"><span class="tc-set">${Object.entries(RULES).map(([id, name]) => {
    const on = settings().rules === id;
    return h`<button type="button" class="${on && "is-on"}" data-do="duelRules" data-id="${id}" aria-pressed="${String(on)}">${name()}</button>`;
  })}</span></div>`;
  const toggle = (key, on, text, off = false) => h`<button type="button" class="tc-switch" role="switch" aria-checked="${String(Boolean(on))}" aria-disabled="${String(off)}" data-do="duelToggle" data-id="${key}"><i></i><span>${text}</span></button>`;
  const slider = (key, text, shown, { min, max, step }) => h`<label class="tcd-slider"><span>${text}</span><b>${shown}</b><input type="range" min="${min}" max="${max}" step="${step}" value="${settings()[key]}" data-duel="${key}"/></label>`;

  const conditions = () => h`<div class="tcd-set">
    ${builds()}
    <div class="tcd-sliders">${slider("startHp", tx("team.opponent_starts_at", "Opponent starts at"), `${Math.round(settings().startHp * 10) / 10}% ${word("HP")}`, { min: 1, max: 100, step: 1 })}
      ${slider("actionSeconds", tx("team.time_per_attack", "Time per attack"), seconds(), { min: 0.3, max: 5, step: 0.1 })}</div>
    <div class="tcd-toggles">${toggle("pvp", settings().pvp || settings().rules, tx("explorer.pvp", "PvP"), Boolean(settings().rules))}
      ${toggle("equipped", settings().equipped, tx("columns.duel_equipped", "Only equipped skills"))}
      ${toggle("broken", settings().broken, tx("team.opponent_is_broken_lasts_breaktime_s", "Opponent is broken (lasts {breakTime} s)", { breakTime: D().rules.breakTime }))}
      ${settings().broken && h`<label class="tcd-bonus"><span>${tx("team.extra_damage_while_broken", "Extra damage while broken")}</span><input type="number" inputmode="numeric" min="0" max="500" value="${Math.round(settings().brokenBonus * 100)}" data-duel="brokenBonus"/><span>%</span></label>`}</div></div>`;

  const ticked = () => numbers().effects.filter((effect) => D().pickedStacks(effect) > 0 && D().effectValue(effect) !== null).length;
  const hasBonuses = () => Boolean(window.AniilogsBonuses?.groupsFor(T().data, D().modeOf()[1]).length);
  const both = () => SIDES.every((_, slot) => C.at(slot));

  const swap = () => h`<button type="button" class="tc-btn tcd-swap" data-do="duelSwap" title="${tx("columns.duel_swap", "Swap sides")}" aria-label="${tx("columns.duel_swap", "Swap sides")}"><span aria-hidden="true">⇄</span></button>`;
  const buffs = () => {
    const n = ticked();
    return h`<button type="button" class="tc-btn ${n && "is-lit"}" data-do="duelSheet" data-id="duelBuffs" aria-haspopup="dialog">${onPhone() ? tx("columns.duel_buffs_short", "Buffs") : tx("team.buffs_and_debuffs", "Buffs and debuffs")}${n > 0 && h`<b class="tcd-count">${n}</b>`}</button>`;
  };
  const opens = (id, text) => h`<button type="button" class="tc-btn" data-do="duelSheet" data-id="${id}" aria-haspopup="dialog">${text}</button>`;
  const links = () => [hasBonuses() && opens("duelBonuses", tx("columns.bonuses", "Bonuses")), both() && opens("duelTable", tx("columns.duel_all_numbers", "All numbers")), opens("duelHow", tx("columns.duel_how", "How it's counted"))];

  // ---- The page ------------------------------------------------------------------------------

  // On a computer: between the two columns.
  pieces.duelResult = () => {
    result = null;
    return h`<section class="tcd-result" data-key="result" aria-label="${tx("columns.duel_result", "Result")}">
      ${both() ? [h`<div class="tcd-top">${verdict()}${swap()}</div>`, h`<div class="tcd-halves">${SIDES.map(half)}</div>`] : h`<p class="tcd-verdict">${tx("team.pick_both_aniimo_to_see_the", "Pick both Aniimo to see the numbers.")}</p>`}
      ${onPhone() ? null : h`<div class="tcd-tools">${conditions()}<div class="tcd-links">${buffs()}${links()}</div></div>`}
      ${C.layout() === "columns" && both() && h`<div class="tcd-lists">${SIDES.map(attackList)}</div>`}</section>`;
  };

  pieces.duel = (head, foot) => {
    const kind = C.layout();
    if (kind === "columns") {
      return h`<div class="tc is-columns tcd ${C.low() && "is-low"}" aria-live="off">${head}
        <div class="tc-columns tcd-columns" data-i18n-skip>${pieces.column(0)}${pieces.duelResult()}${pieces.column(1)}</div>${C.wordsLine()}${foot}</div>`;
    }
    // The small table in two parts: who, then what one takes off the other, then what both use and their numbers.
    const { figureCell, usedCell, numbersCell, emptyCells } = pieces.cells;
    const sides = [0, 1].map((slot) => C.at(slot));
    return h`<div class="tc is-${kind} tcd ${C.low() && "is-low"}" aria-live="off">${head}
      ${kind === "phone" && h`<div class="tcd-bar" data-i18n-skip><button type="button" class="tc-btn tcd-now" data-do="duelSheet" data-id="duelSet" aria-haspopup="dialog"><span>${summary()}</span><i aria-hidden="true">▾</i></button>${buffs()}</div>`}
      <div data-i18n-skip>${pieces.duelResult()}
        <section class="tcm-table tcd-who" style="--places:2">${sides.map((a, slot) => (a ? figureCell(a) : emptyCells(slot, false)))}</section>
        <div class="tcd-from">${[0, 1].map((slot) => pieces.duelTeam(slot))}</div>
        ${both() && h`<div class="tcd-lists">${SIDES.map(attackList)}</div>`}
        <section class="tcm-table tcd-use" style="--places:2">${sides.map((a) => a && [usedCell(a), numbersCell(a)])}</section>
        ${kind === "phone" && h`<div class="tcd-links">${links()}</div>`}</div>${foot}</div>`;
  };
  // "Own builds · 100% HP · 1.0 s": what is assumed, on the phone's button
  const summary = () => [hasRules() && RULES[settings().rules](), settings().pvp && !settings().rules && tx("explorer.pvp", "PvP"), `${Math.round(settings().startHp)}% ${word("HP")}`, seconds(),
    settings().broken && word("BREAK"), settings().equipped && tx("columns.duel_equipped", "Only equipped skills")].filter(Boolean).join(" · ");

  // ---- Sheets --------------------------------------------------------------------------------

  sheets.duelSet = () => isOpen() && { title: tx("team.scenario", "Scenario"), className: "tcd-sheet", body: h`<div data-i18n-skip>${conditions()}${notes()}</div>` };

  const notes = () => h`<div class="tcd-notes">
    <p class="tc-note">${settings().broken ? tx("team.each_enemy_sets_its_own_bonus", "Each enemy sets its own bonus for being broken (bosses show it on their BREAK bar), so enter it if you know it. 0% means no bonus.") : tx("team.time_per_attack_is_how_long", "Time per attack is how long one attack takes before the next. Animation times aren't in the game data, so 1 s is a stand-in.")}</p>
    ${settings().rules && [h`<p class="tc-note">${settings().rules === "fair" ? tx("team.fair_rules", "In a Fair Match every Aniimo gets the game’s fixed build, plus extra ATK, Crit Rate and Final Damage, and more by role. Your held item’s stats, Form Research and upgraded skills don’t count.") : tx("team.egg_heist_rules", "In Egg Heist against players every Aniimo gets the game’s fixed build, plus extra HP, ATK and Crit Rate, and more by role. Your held item’s stats, Form Research and upgraded skills don’t count.")}</p>`, h`<p class="tc-note">${tx("team.fixed_not_compared", "These values are from the game’s own tables. They haven’t been compared with a real match.")}</p>`]}</div>`;

  // One attack, all it does and how that was worked out
  const rowOf = (side, id) => hitsOf(side)?.rows.find((row) => row.attack.id === id);
  sheets.duelAttack = ({ side, id }) => {
    const hit = isOpen() && hitsOf(side);
    const row = hit && rowOf(side, id);
    if (!row) return null;
    const { attack } = row;
    const on = !settings().off[id];
    const facts = [
      [tx("common.damage", "Damage"), D().percent(share(hit, row.normal))], [tx("team.with_crit", "With crit"), D().percent(share(hit, row.crit))], [tx("team.average", "Average"), D().percent(share(hit, row.average))],
      [tx("team.hits_to_ko", "Hits to KO"), count(toKo(hit, row))], [tx("common.cooldown", "Cooldown"), attack.cooldown ? `${attack.cooldown} s` : "–"],
      [tx("team.break_dmg", "BREAK dmg"), D().whole(row.breakAverage)], [tx("team.hits_to_break", "Hits to BREAK*"), count(row.hitsToBreak)],
    ];
    return {
      title: attack.name, className: "tcd-sheet",
      body: h`<div data-i18n-skip><div class="tcd-about">${C.skillPicture(attack)}<span><strong>${arrow(side)}</strong><small>${[attack.group, attack.category, attack.elementName && C.elementName(attack.elementName)].filter(Boolean).map(word).join(" · ")}</small></span></div>
        <dl class="tcd-facts">${facts.map(([name, value]) => h`<div><dt>${name}</dt><dd>${value}</dd></div>`)}</dl>
        <button type="button" class="tc-switch" role="switch" aria-checked="${String(on)}" data-do="duelUse" data-id="${id}"><i></i><span>${tx("team.use_this_attack_in_the_ko", "Use this attack in the KO plan")}</span></button>
        ${attack.rates.length > 1 && h`<div class="tcd-rates"><strong>${tx("team.hit", "Hit")}</strong><span class="tc-set">${attack.rates.map((rate) => h`<button type="button" class="${rate === D().chosenRate(attack) && "is-on"}" data-do="duelRate" data-id="${id}" data-rate="${rate}" aria-pressed="${String(rate === D().chosenRate(attack))}">${Math.round(rate * 100)}%</button>`)}</span><p class="tc-note">${tx("team.this_attack_s_hits_use_these", "This attack's hits use these shares of its Might in the game data (for example a stronger follow-up or a dodge bonus).")}</p></div>`}
        ${steps(hit, row)}${breakNote(hit)}</div>`,
    };
  };

  const BASIS = { inferred: () => tx("team.not_verified_inferred_2", "not verified: inferred"), "by-name": () => tx("team.not_verified_matched_by_name", "not verified: matched by name") };
  function steps(hit, row) {
    if (!row.steps?.length) return null;
    const show = (step) => (step.whole || step.label.startsWith("Base") ? D().whole(Number(step.value)) : `×${Math.round(Number(step.value) * 1000) / 1000}`);
    return h`<h3 class="tcd-h">${tx("columns.duel_worked_out", "How this was worked out")}</h3><ol class="tcd-steps">${row.steps.map((step) => h`<li><span>${word(step.label)}${step.basis && step.basis !== "exact" && h`<small>${BASIS[step.basis]?.() || word(step.basis)}</small>`}</span><b>${show(step)}</b></li>`)}</ol>
      <p class="tc-note">${tx("columns.duel_one_hit", "One hit: {damage} damage ({share} of max HP), {break} BREAK.", { damage: D().whole(row.normal), share: D().percent(share(hit, row.normal)), break: D().whole(row.breakAverage) })}
        ${Number.isFinite(row.critChance) && ` ${tx("columns.duel_crit", "Crit: {chance}% chance for ×{times}.", { chance: Math.round(row.critChance * 100), times: Math.round(row.critMultiplier * 100) / 100 })}`}
        ${Number.isFinite(row.toughness) && ` ${tx("team.toughness_drained_value_not_verified_a", "Toughness drained: {value} (not verified: a separate stagger gauge).", { value: Math.round(row.toughness * 10) / 10 })}`}</p>`;
  }
  const breakNote = (hit) => Number.isFinite(hit.breakBar) && h`<p class="tc-note"><b>${tx("team.not_verified", "Not verified")}</b> * ${tx("team.the_opponents_break_bar_at_lv", "The opponent's BREAK bar at Lv {level} is {bar} (formula 3110). Hits to BREAK counts one attack over and over (average BREAK with crits). Not yet checked in the game: use one attack on a same-level Aniimo until it’s BREAKed, then compare the count with this column.", { level: hit.defender.level, bar: D().whole(hit.breakBar) })}</p>`;

  // All numbers of all attacks, sorted by a press on a column's head; both tables by the same one. Not saved.
  let sorted = { key: "", down: false };
  const COLUMNS = [
    { key: "name", name: () => tx("common.attack", "Attack"), value: (_, row) => row.attack.name, down: false },
    { key: "rate", name: () => tx("team.hit", "Hit"), value: (_, row) => D().chosenRate(row.attack), show: (value) => `${Math.round(value * 100)}%`, down: true },
    { key: "cooldown", name: () => tx("common.cooldown", "Cooldown"), value: (_, row) => row.attack.cooldown || NaN, show: (value) => (value ? `${value} s` : "–"), down: false },
    { key: "normal", name: () => tx("common.damage", "Damage"), value: (hit, row) => share(hit, row.normal), show: (value) => D().percent(value), down: true },
    { key: "crit", name: () => tx("team.with_crit", "With crit"), value: (hit, row) => share(hit, row.crit), show: (value) => D().percent(value), down: true },
    { key: "average", name: () => tx("team.average", "Average"), value: (hit, row) => share(hit, row.average), show: (value) => D().percent(value), down: true },
    { key: "ko", name: () => tx("team.hits_to_ko", "Hits to KO"), value: toKo, show: count, down: false },
    { key: "break", name: () => tx("team.break_dmg", "BREAK dmg"), value: (_, row) => row.breakAverage, show: (value) => D().whole(value), down: true },
    { key: "bar", name: () => tx("team.hits_to_break", "Hits to BREAK*"), value: (_, row) => row.hitsToBreak ?? NaN, show: count, down: false },
  ];
  function inOrder(hit) {
    const by = COLUMNS.find(({ key }) => key === sorted.key);
    if (!by) return hit.rows;
    return hit.rows.map((row) => [by.value(hit, row), row]).sort(([left], [right]) => {
      if (typeof left === "string") return left.localeCompare(right) * (sorted.down ? -1 : 1);
      if (!Number.isFinite(left) || !Number.isFinite(right)) return Number(Number.isFinite(right)) - Number(Number.isFinite(left));   // "–" stays below
      return sorted.down ? right - left : left - right;
    }).map(([, row]) => row);
  }
  function table(side) {
    const hit = hitsOf(side);
    const used = hit.average && tx("team.uses_value_value2", "Uses {value}{value2}", { value: [...hit.average.used].map(([name, n]) => `${name} ×${n}`).join(", "),
      value2: hit.average.ep ? ` ${tx("team.spends_ep_ep_ep_isnt_limited", "· spends {ep} EP (EP isn’t limited here)", { ep: D().whole(hit.average.ep) })}` : "" });
    const start = `${D().whole(hit.startHp)} ${word("HP")}`;
    return h`<section class="tcd-side"><h3 class="tcd-h">${arrow(side)} <small>${start}</small></h3>
      ${hit.average && h`<p class="tcd-plan"><strong>${plan(hit.average)}</strong> <span>${range(hit)}</span><small>${used}</small>
        ${hit.breakWindow && h`<small>${tx("team.during_the_breaktime_s_break_hits", "During the {breakTime} s break: {hits} hits for {value} of max HP.", { breakTime: D().rules.breakTime, hits: hit.breakWindow.hits, value: D().percent(share(hit, hit.breakWindow.dealt)) })}</small>`}</p>`}
      <div class="tcd-table" role="table"><div class="tcd-line is-head" role="row">${COLUMNS.map(({ key, name }) => h`<button type="button" role="columnheader" class="${sorted.key === key && "is-on"}" data-do="duelSort" data-id="${key}" aria-sort="${sorted.key === key ? (sorted.down ? "descending" : "ascending") : "none"}">${name()}${sorted.key === key && (sorted.down ? " ▾" : " ▴")}</button>`)}<span></span></div>
        ${inOrder(hit).map((row) => h`<div class="tcd-line ${!row.enabled && "is-off"}" role="row" data-key="${row.attack.id}">${COLUMNS.map((column, index) => (index
          ? h`<span role="cell"><small>${column.name()}</small>${column.show(column.value(hit, row))}</span>`
          : h`<button type="button" role="cell" class="tcd-line-name" data-do="duelAttack" data-side="${side}" data-id="${row.attack.id}">${C.skillPicture(row.attack)}<strong>${row.attack.name}</strong></button>`))}
          <button type="button" class="tc-switch" role="switch" aria-checked="${String(!settings().off[row.attack.id])}" data-do="duelUse" data-id="${row.attack.id}" title="${tx("team.use_this_attack_in_the_ko", "Use this attack in the KO plan")}" aria-label="${row.attack.name}: ${tx("team.use_this_attack_in_the_ko", "Use this attack in the KO plan")}"><i></i></button></div>`)}</div>
      ${breakNote(hit)}</section>`;
  }
  sheets.duelTable = () => isOpen() && both() && { title: tx("columns.duel_all_numbers", "All numbers"), className: "tcd-sheet tcd-wide", body: h`<div data-i18n-skip>${SIDES.map(table)}</div>` };

  // Buffs and debuffs of the open team
  const WHO = { self: () => tx("team.self", "Self"), ally: () => tx("team.allies", "Allies"), player: () => tx("team.allies", "Allies"), "active Aniimo": () => tx("team.active_aniimo_2", "Active Aniimo"), enemy: () => tx("team.enemies", "Enemies"), target: () => tx("team.affected_targets", "Affected targets") };
  function buffRow(effect, index) {
    const value = D().effectValue(effect);
    const stacks = D().pickedStacks(effect);
    const once = (list) => [...new Set(list)];
    const who = once(effect.from.map((row) => String(row.form_id)));
    const about = [once(effect.from.map((row) => `${word(row.source?.name || row.name)}${row.source?.kind === "upgrade" ? ` ${tx("team.upgraded", "(upgraded)")}` : ""}`)).join(", "), once(effect.from.map((row) => WHO[row.who]?.() || word(row.who))).join(", "),
      effect.condition && word(effect.condition), effect.scaledNote, effect.basis !== "exact" && (BASIS[effect.basis]?.() || effect.basis)].filter(Boolean);
    const step = (by) => h`<button type="button" class="tc-btn" data-do="duelStacks" data-index="${index}" data-n="${stacks + by}" aria-disabled="${String(stacks + by < 1 || stacks + by > effect.stacks)}" aria-label="${tx("team.label_stacks", "{label} stacks", { label: word(effect.label) })} ${by < 0 ? "−" : "+"}">${by < 0 ? "−" : "+"}</button>`;
    return h`<div class="tcd-buff ${value === null && "is-off"}" data-key="${effect.id}">
      <button type="button" class="tc-switch" role="switch" aria-checked="${String(stacks > 0)}" aria-disabled="${String(value === null)}" data-do="duelBuff" data-index="${index}"><i></i><span>${word(effect.label)} <b>${word(D().formatEffect(effect, value))}</b></span></button>
      ${stacks > 0 && (effect.stacks || 1) > 1 && h`<span class="tcd-stacks">${step(-1)}<b>${stacks} / ${effect.stacks}</b>${step(1)}</span>`}
      <small>${who.map((id, place) => [place > 0 && ", ", C.nameLink({ id, name: C.nameOf(id), entry: T().entryForForm(id) })])} · ${about.join(" · ")}</small></div>`;
  }
  sheets.duelBuffs = () => {
    if (!isOpen()) return null;
    const { effects } = numbers();
    const group = (title, isFoe) => {
      const rows = effects.map((effect, index) => [effect, index]).filter(([effect]) => (effect.who === "enemy") === isFoe);
      return rows.length > 0 && h`<section><h3 class="tcd-h">${title}</h3>${rows.map(([effect, index]) => buffRow(effect, index))}</section>`;
    };
    return {
      title: tx("team.buffs_and_debuffs", "Buffs and debuffs"), className: `tcd-sheet ${onPhone() ? "" : "tcd-wide"}`,
      body: h`<div data-i18n-skip><div class="tcd-buffs">${effects.length ? [group(tx("team.on_your_aniimo", "On your Aniimo"), false), group(tx("team.on_the_opponent", "On the opponent"), true)]
        : h`<p>${T().teamMembers.length ? tx("team.your_teams_aniimo_dont_list_any", "Your team’s Aniimo don’t list any damage effects.") : tx("team.add_aniimo_to_your_team_on", "Add Aniimo to your team on the Team page to pick their buffs and debuffs here.")}</p>`}</div><p class="tc-note">${tx("team.from_the_aniimo_on_your_team_their_skills", "From the Aniimo on your team: their skills, Ultimates and traits. Buffs go on your Aniimo; debuffs go on the opponent, where they also weaken its hits on you. Each uses its strongest listed level. The held item picked on each side already counts.")}</p></div>`,
    };
  };

  sheets.duelBonuses = () => {
    if (!isOpen() || !hasBonuses()) return null;
    const node = window.AniilogsBonuses.render({ data: T().data, mode: D().modeOf()[1], onChange: pieces.bonusChosen, isOpen: true });
    return { title: tx("columns.bonuses", "Bonuses"), className: "tcd-sheet tcd-wide", body: h`<div class="tcb-bonuses">${pieces.old("bonuses", node)}</div>` };
  };

  sheets.duelHow = () => isOpen() && {
    title: tx("columns.duel_how", "How it's counted"), className: "tcd-sheet",
    body: h`<div class="tcd-notes" data-i18n-skip><p><b>${tx("team.assumes_every_attack_lands", "Assumes every attack lands.")}</b> ${tx("columns.duel_assumes", "No dodges, misses or blocks, and only the buffs and debuffs you switch on. Crits use the game's base {value}% chance for {critDamage}× damage; \"Average\" mixes them in, and the KO time also shows the range without crits and with only crits.", { value: Math.round(D().rules.critRate * 100), critDamage: 1 + D().rules.critDamage })}</p>
      <p>${tx("columns.duel_equipped_note", "The KO time uses every attack that is switched on. With \"Only equipped skills\" it uses what is in the two skill places, the Ultimate and the normal attacks.")}</p>
      ${SIDES.map((side, slot) => roleLine(slot))}${notes()}<p class="tc-note">${tx("team.from_the_games_own_scripts_hp_damage", "From the game's own scripts: HP damage formula 3001 (ATK − DEF, at least 10% of ATK, × Might ÷ 10), BREAK damage formula 3023, crits and elements from the combat code. The ATK that goes in depends on the attacker's role, as the game's role-trait tooltips say: DPS uses ATK; BREAK uses formula 3512, ATK + 0.42 × (BREAK − half of ATK), with BREAK counted up to 2.2× ATK; Support, REGEN and Heal use formula 3513, 7 × level (up to Lv 60) + 0.3 × ATK, when that is more than ATK (the “when more” part is inferred from the tooltip, not read from the game). Two elements multiply (1.6 × 1.6 = 2.56×). With PvP ticked, matchups use the expected PvP values (×1.44 and ×0.69; ×2.3 and ×0.43 with two elements) and 50 points of Counter Boost and Resistance Boost from gear are left out: the game files hold a duel-only effect that does this, but no mode uses it yet, so it isn't confirmed in play. Same-element attacks get +10%. BREAK dmg is formula 3023: BREAK stat × Might ÷ 10 × the skill’s BREAK rate, and it can crit. Hits to BREAK divides the opponent’s BREAK bar by it and isn’t checked in the game yet. Toughness (a separate stagger gauge) is in each attack’s working. Physical skills hit P.DEF and magic skills M.DEF, both with the role's ATK. Stats and damage bonuses include each side’s level, potential, Star-Up, personality and held item. EP isn't limited. Of buffs, debuffs and traits, only what you tick counts; other skill effects beyond damage aren't included.")}</p></div>`,
  };
  // The role and the ATK its hits use, when the role changes it
  function roleLine(slot) {
    const a = C.at(slot);
    const side = a && hitsOf(SIDES[slot])?.attacker;
    const used = side && D().roleAttack(side);
    if (!used?.role) return null;
    return h`<p><b>${a.name}</b> · ${tx("team.role_label", "Role: {label}.", { label: word(used.role.label) })}${Math.round(used.atk) !== Math.round(used.base) && ` ${tx("team.its_hits_use_atk_atk_formula", "Its hits use ATK {atk} (formula {formula}{value}).", { atk: D().whole(used.atk), formula: used.role.formula, value: used.basis === "inferred" ? word(", not verified: inferred") : "" })}`}</p>`;
  }

  // ---- Presses -------------------------------------------------------------------------------

  // Something that is set: kept, and everything drawn with it.
  function set(change) {
    change(settings());
    D().saveSettings();
    C.draw();
  }

  Object.assign(actions, {
    duelFrom: ({ slot, id }) => C.put(Number(slot), id, { focus: `[data-do="duelFrom"][data-slot="${slot}"][data-id="${id}"]` }),
    duelSwap: () => C.swap(0, 1),
    duelSheet: ({ id }) => C.openSheet(id),
    duelAttack: ({ side, id }) => C.openSheet("duelAttack", { side, id }, { over: Boolean(C.sheetNow()) }),
    duelRules: ({ id }) => set((all) => { all.rules = D().rulesOf(id); }),
    duelToggle: ({ id }) => set((all) => { all[id] = !all[id]; }),
    duelUse: ({ id }) => set(({ off }) => {
      if (off[id]) delete off[id];
      else off[id] = true;
    }),
    duelRate: ({ id, rate }) => set(({ rates }) => { rates[id] = Number(rate); }),
    duelSort: ({ id }) => {
      const { down } = COLUMNS.find(({ key }) => key === id);
      // the first press as the column begins, the second the other way round, the third as the game lists them
      if (sorted.key !== id) sorted = { key: id, down };
      else sorted = sorted.down === down ? { key: id, down: !down } : { key: "", down: false };
      C.changeSheet({});
    },
    duelBuff: ({ index }) => {
      const { effects } = numbers();
      const effect = effects[Number(index)];
      const had = D().pickedStacks(effect) > 0;
      set(({ buffs: list }) => {
        D().unpick(effect, effects);
        if (!had) list[effect.id] = 1;
      });
    },
    duelStacks: ({ index, n }) => {
      const { effects } = numbers();
      const effect = effects[Number(index)];
      set(({ buffs: list }) => {
        D().unpick(effect, effects);
        list[effect.id] = D().clamp(n, 1, effect.stacks, 1);
      });
    },
  });

  // The two sliders count while they are pulled; the number field when it is left.
  const LIMITS = { startHp: [1, 100, 100], actionSeconds: [0.3, 5, 1] };
  const keyOf = (event) => event.target.closest?.(".tc [data-duel]")?.dataset.duel;
  document.addEventListener("input", (event) => {
    const limits = LIMITS[keyOf(event)];
    if (limits) set((all) => { all[keyOf(event)] = D().clamp(event.target.value, ...limits); });
  });
  document.addEventListener("change", (event) => {
    if (keyOf(event) === "brokenBonus") set((all) => { all.brokenBonus = D().clamp(event.target.value, 0, 500, 0) / 100; });
  });
})();
