// game-audit: n/a draws effects, matchups, partners, picks and bonuses as team-builder.js hands them out; no game rules of its own
// The tabs below the columns: what the four do for each other, matchups, partners, bonuses, Gizmos.
// Part of the Team Builder as columns: see team-columns.js. Nothing here is a list of ours: effects, matchups, partners
// and picks all come from the data team-builder.js hands out.
(() => {
  "use strict";

  const C = window.AniilogsTeamColumns;
  const T = () => window.AniilogsTeamParts;
  const Site = () => window.AniilogsParts;
  const { h, tx, word, actions, sheets, tabs } = C;

  const MOST_EFFECTS = 3;   // of one skill in the list; pressing it tells everything

  // What only this visit knows.
  const own = {
    details: false,   // the list of all effects with its switches is open
    whole: true,      // phone: the chart shows the whole team, not one Aniimo
    element: "",      // whose picks are shown, "" = the team's own element
  };

  const onPhone = () => C.layout() === "phone";
  const plain = (text) => String(text || "").replace(/\u2060/gu, "").trim();
  const card = (title, side, body, className = "") => h`<section class="tc-card tcb-card ${className}" data-i18n-skip><header class="tcb-head"><h2>${title}</h2>${side}</header>${body}</section>`;
  const nobody = () => h`<section class="tc-card tcb-card" data-i18n-skip><p class="tc-note">${tx("columns.add_first", "Add an Aniimo first.")}</p></section>`;

  // The Aniimo the page is about: the one touched last, else the first there is.
  const touched = () => C.at(T().model.activeSlot) || C.at(C.filled()[0]);
  // Places in a fight: a reserve only waits.
  const fighting = () => C.filled().filter((slot) => !C.isReserve(slot));

  // A finished piece of today's page is replaced as a whole with every change. Its parts are numbered, so that the
  // keyboard is on the same one again afterwards.
  function oldPiece(name, node) {
    if (!node) return null;
    // "Switch all off" in a heading comes and goes: it isn't counted, the others would change their numbers
    [...node.querySelectorAll("button, input, select, summary, a[href]")].filter((part) => !part.closest(".team-section-heading"))
      .forEach((part, index) => { part.dataset.tcbPart = `${name}-${index}`; });
    const now = document.activeElement?.dataset?.tcbPart;
    if (now?.startsWith(`${name}-`)) C.state.focus = `[data-tcb-part="${now}"]`;
    node.setAttribute("data-whole", "");
    return h`<div class="tcb-old">${node}</div>`;
  }

  // Small pictures to choose one Aniimo of the team. `all`: a button for the whole team before them.
  function people(slots, chosen, all = null) {
    return h`<div class="tcb-people" role="group" aria-label="${tx("columns.whose", "Which Aniimo?")}">
      ${all && h`<button type="button" class="tc-chip" data-do="tcbWhole" aria-pressed="${String(all.on)}">${tx("common.all", "All")}</button>`}
      ${slots.map((slot) => {
        const a = C.at(slot);
        return h`<button type="button" class="tc-chip tcb-person" data-do="tcbWho" data-slot="${slot}" aria-pressed="${String(slot === chosen)}" title="${a.name}" style="--el:${a.color}">${C.figure(a.id, { size: "small" })}<span>${a.name}</span></button>`;
      })}</div>`;
  }

  // ---- Together ------------------------------------------------------------------------------

  // A condition in words. The data also knows states that nothing in the game puts on: what needs one never happens
  // (null here, it is in the full list below), and that one is missing goes without saying.
  function whenLine(requires) {
    const text = T().conditionText(requires);
    if (text.includes(word("Only in a special state that no skill in the game files applies."))) return null;
    return text.replace(word("Normal case (without that special state)."), "").trim();
  }

  // One value of an effect in words: "Fire-type Resistance -1% per stack". Null without a number.
  function valueLine(attribute, effect) {
    const amounts = T().attributeAmounts(attribute, effect);
    if (!amounts.length) return null;
    const when = attribute.condition ? ` (${word(attribute.condition)})` : "";
    const bugged = attribute.bugged ? ` ${T().say("(bugged in the game right now: {bugged})", { bugged: word(attribute.bugged) })}` : "";
    return `${word(attribute.label)} ${T().formatValues(attribute.key, amounts)}${attribute.per_stack ? ` ${word("per stack")}` : ""}${when}${bugged}`;
  }

  // An effect in few words: { name, text, facts, when }. The game's own sentence says it best. What that leaves out
  // stands beside it: the amount, if the sentence has no number or only a range that depends on the build, and how long.
  function inWords(effect, origin) {
    if (effect.operation) {
      const { operation } = effect;
      const hits = ["enemy", "target"].includes(operation.on);   // "9 hits" says nothing good about a healing
      return { name: word(operation.label), text: "", facts: [T().valueText(operation), hits && T().countText(operation)].filter(Boolean), when: whenLine(operation.requires) };
    }
    const { detail, link } = effect;
    const text = detail.description ? word(detail.description) : "";
    const values = (detail.attributes || []).map((attribute) => ({ attribute, line: valueLine(attribute, effect) })).filter((row) => row.line);
    const facts = [];
    values.forEach(({ attribute, line }) => {
      if (attribute.scaling && !attribute.values?.length) facts.push(tx("columns.with_its_build", "With its build: {effect}", { effect: line }));
      else if (!/\d/u.test(text)) facts.push(line);
    });
    const seconds = Number(link.duration ?? detail.duration);
    if (seconds > 0 && !text.includes(String(seconds))) facts.push(T().gameText("team.panel_value_unit", `${seconds}s`, { value: T().formatNumber(seconds), unit: T().gameText("team.unit_second", "s") }));
    const name = detail.name && plain(word(detail.name)) !== plain(origin) ? word(detail.name) : "";
    return { name, text, facts, when: whenLine(link.requires) };
  }

  // Everything the team's skills and traits do for others, one row for each skill and kind of help:
  // { reach: "team" | "enemy" | "damage", slot, skill, kind, enhanced, effects }
  function gifts() {
    const supports = C.oneMain();
    const slots = fighting().filter((slot) => !supports || C.isSupport(slot));
    const rows = new Map();
    const origins = new Map();
    slots.forEach((slot) => {
      const a = C.at(slot);
      T().memberSkills(a.member, slot).forEach(({ skill, enhanced, slot: kind }) => origins.set(`${slot}:${skill.id}`, { skill, enhanced: Boolean(enhanced), kind: skill.core ? "core" : kind === "Ultimate" ? "ultimate" : "skill" }));
      (a.form.traits || []).forEach((trait) => origins.set(`${slot}:${trait.id}`, { skill: trait, enhanced: false, kind: "trait" }));
    });
    const REACH = { team: "team", switch: "team", enemy: "enemy" };
    T().synergyEffects().forEach((effect) => {
      const reach = REACH[effect.reach];
      const [slot, , id] = effect.key.split(":");
      const origin = origins.get(`${slot}:${id}`);
      if (!reach || !origin || whenLine((effect.link || effect.operation).requires) === null) return;
      const key = `${reach}:${slot}:${id}`;
      if (!rows.has(key)) rows.set(key, { key, reach, slot: Number(slot), ...origin, effects: [] });
      rows.get(key).effects.push(effect);
    });
    // A Core skill whose help the data can't trace step by step is told in the game's words, as is a support's that
    // only deals damage: it is all this support brings.
    slots.forEach((slot) => {
      const a = C.at(slot);
      const origin = a.core && origins.get(`${slot}:${a.core.id}`);
      if (!origin || [...rows.values()].some((row) => row.slot === slot && row.kind === "core")) return;
      const reach = C.reachOf(origin.skill);
      if (reach !== "damage" || supports) rows.set(`${reach}:${slot}:core`, { key: `${reach}:${slot}:core`, reach, slot, ...origin, effects: [] });
    });
    const order = { core: 0, ultimate: 1, skill: 2, trait: 3 };
    return [...rows.values()].sort((left, right) => order[left.kind] - order[right.kind] || left.slot - right.slot);
  }

  const KINDS = {
    core: () => tx("common.core", "Core"),
    ultimate: () => tx("common.ultimate", "Ultimate"),
    skill: () => tx("common.skill", "Skill"),
    trait: () => (C.oneMain() ? tx("columns.trait_may_not_count", "Trait, may not count here") : tx("common.trait", "Trait")),
  };

  // What heals is traced step by step ("1% of its max HP" with every pulse): there the game's own sentence says how much
  // it is in all.
  const HEALING = ["add_cur_hp_fix", "add_cur_hp_max_p", "hp_max_p"];
  const heals = ({ operation }) => HEALING.includes(operation?.key);

  function gift(row) {
    const a = C.at(row.slot);
    const shown = row.kind === "core" ? C.coreNow(a) : { skill: row.skill, enhanced: false };
    const name = shown.skill.name || row.skill.name;
    const isHealing = row.effects.some(heals) && /\d/u.test(shown.skill.description || "");
    const told = [...(isHealing ? [{ name: "", text: word(shown.skill.description), facts: [], when: "" }] : []),
      ...row.effects.filter((effect) => !isHealing || !heals(effect)).map((effect) => inWords(effect, name))];
    const effects = told.slice(0, told.length === MOST_EFFECTS + 1 ? told.length : MOST_EFFECTS);
    const more = told.length - effects.length;
    const whom = row.kind === "trait" && C.opposites(row.slot, row.skill);   // a trait for the other gender
    return h`<button type="button" class="tcb-gift" data-key="${row.key}" data-do="tcbGift" data-slot="${row.slot}" data-id="${row.kind === "trait" ? "trait" : row.skill.id}">
      ${C.skillPicture(shown.skill, shown.enhanced)}
      <span class="tcb-gift-text"><strong>${name}</strong><small>${a.name} · ${KINDS[row.kind]()}${whom && ` · ${tx("columns.only_for", "only for {names}", { names: whom.map((slot) => C.at(slot).name).join(", ") })}`}</small>
        <span class="tcb-effects">${effects.length ? effects.map(({ name: title, text, facts, when }) => h`<span class="tcb-effect">${title && h`<b>${title}</b>`}${text && h`<span>${text}</span>`}${facts.map((fact) => h`<em>${fact}</em>`)}${when && h`<i>${when}</i>`}</span>`)
          : h`<span class="tcb-effect"><span>${word(shown.skill.description)}</span></span>`}
        ${more > 0 && h`<span class="tcb-effect"><i>${tx("columns.n_more_effects", "{n, plural, one {# more effect} other {# more effects}}", { n: more })}</i></span>`}</span></span></button>`;
  }

  function together() {
    if (!C.filled().length) return h`<div class="tcb">${nobody()}</div>`;
    const supports = C.oneMain();
    const rows = gifts();
    const title = supports ? tx("columns.what_supports_give", "What the supports give") : tx("columns.what_they_give", "What they give each other");
    const groups = ["team", "enemy", "damage"].map((reach) => [reach, rows.filter((row) => row.reach === reach)]).filter(([, list]) => list.length);
    const nothing = supports && !fighting().some(C.isSupport)
      ? tx("columns.no_supports_yet", "No supports yet. Add one, and what its Core skill gives stands here.")
      : tx("columns.nothing_given", "Nothing yet: none of the chosen skills and traits helps the others.");
    const spare = supports ? [] : fighting().map(C.at).filter((a) => a.core && C.reachOf(a.core) !== "damage" && !T().skillPlaces(a.member, a.form).includes(a.core));
    const empty = supports ? fighting().filter((slot) => C.isSupport(slot) && !C.at(slot).core).map(C.at) : [];
    const body = [
      groups.length ? h`<div class="tcb-groups is-${groups.length}">${groups.map(([reach, list]) => h`<div class="tcb-group" data-key="${reach}"><h3><span class="tc-tag is-${reach}">${C.REACHES[reach]()}</span></h3>${list.map(gift)}</div>`)}</div>`
        : !empty.length && h`<p class="tc-note">${nothing}</p>`,
      empty.map((a) => h`<p class="tc-warn tcb-without">${tx("columns.support_without_core", "{name} has no Core skill. As a support it can do nothing, and the game doesn't show its icon. Choose another one.", { name: a.name })}</p>`),
      spare.length > 0 && h`<ul class="tcb-spare">${spare.map((a) => h`<li>${C.skillPicture(a.core)}<span>${tx("columns.core_left_out", "{skill}, the Core skill of {name}, would help too. It isn't equipped.", { skill: a.core.name, name: a.name })}</span></li>`)}</ul>`,
      h`<button type="button" class="tc-btn tcb-fold" data-do="tcbDetails" aria-haspopup="${onPhone() && "dialog"}" aria-expanded="${!onPhone() && String(own.details)}"><span>${tx("columns.all_effects", "All effects with switches and totals")}</span><b aria-hidden="true">${onPhone() ? "›" : "▾"}</b></button>`,
    ];
    return h`<div class="tcb">${card(title, null, body)}${own.details && !onPhone() && h`<div class="tc-card tcb-card">${oldPiece("scenario", T().renderScenario())}</div>`}</div>`;
  }

  // On a phone the whole list is a sheet of its own: on the page it would be several screens long.
  sheets.effects = () => (C.filled().length ? { title: tx("columns.all_effects", "All effects with switches and totals"), body: oldPiece("scenario", T().renderScenario()) } : null);

  // ---- Matchups ------------------------------------------------------------------------------

  const M = () => window.AniilogsMatchups;
  const matchMode = () => (T().view.matchupMode === "pvp" ? "pvp" : "pve");
  const entriesOf = (a) => M().row(T().data.elements, a.form.elements, matchMode());
  const elementName = (id) => word(T().data.elements[id].name);
  const elementIcon = (id) => {
    const node = Site().icon(T().data.elements[id].name);
    node.title = elementName(id);
    return node;
  };

  // Several Aniimo can have the same element and so the same color: the second and third get other lines.
  const LINES = Object.freeze(["", "9 4", "2 4", "9 3 2 3"]);
  function lined(list) {
    const seen = {};
    return list.map((a) => {
      seen[a.color] = (seen[a.color] ?? -1) + 1;
      return { a, line: LINES[seen[a.color] % LINES.length] };
    });
  }

  // Parts of a drawing are only read as such inside an <svg>.
  const inside = (svg) => [...svg.childNodes];

  // The chart: one corner for each element, further out = takes more damage from it. With several Aniimo each corner
  // says how many of them are weak to it, with one the number itself.
  function chart(list, lead = null) {
    const ids = M().order(T().data.elements);
    const count = ids.length;
    const points = (radiusAt) => ids.map((_, index) => M().radarPoint(index, count, radiusAt(index)).map((value) => value.toFixed(1)).join()).join(" ");
    const shapes = lined(list).map(({ a, line }) => ({ a, line, entries: entriesOf(a) })).sort((left, right) => Number(left.a === lead) - Number(right.a === lead));
    const alone = list.length === 1;
    const label = (id, index) => {
      const [x, y] = M().radarPoint(index, count, 138);
      const values = shapes.map(({ entries }) => entries[index]);
      const weak = values.filter((entry) => entry.tone === "more").length;
      const tone = alone ? values[0].tone : weak ? "more" : "even";
      const text = alone ? M().format(values[0].value) : weak ? tx("columns.n_weak", "{n} weak", { n: weak }) : tx("columns.none_weak", "none");
      const { name } = T().data.elements[id];
      return h`<svg><circle fill="${Site().iconColor(name)}" cx="${x.toFixed(1)}" cy="${(y - 9).toFixed(1)}" r="13"/><image href="${Site().iconUrl(name)}" x="${(x - 9).toFixed(1)}" y="${(y - 18).toFixed(1)}" width="18" height="18"/><text class="tcb-chart-text is-${tone}" x="${x.toFixed(1)}" y="${(y + 19).toFixed(1)}">${text}</text></svg>`;
    };
    return h`<svg class="tcb-chart" viewBox="22 0 336 330" aria-hidden="true">
      ${M().steps(matchMode()).map((value) => inside(h`<svg><polygon class="tcb-ring" points="${points(() => M().radarRadius(value))}"/></svg>`))}
      ${ids.map((_, index) => {
        const [[x1, y1], [x2, y2]] = [34, 112].map((radius) => M().radarPoint(index, count, radius));
        return inside(h`<svg><line class="tcb-ring" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/></svg>`);
      })}
      <polygon class="tcb-ring is-even" points="${points(() => M().radarRadius(1))}"/>
      ${shapes.map(({ a, line, entries }) => inside(h`<svg><polygon class="tcb-shape ${alone && "is-alone"} ${!alone && a === lead && "is-lead"}" style="--el:${a.color}" stroke-dasharray="${line || false}" points="${points((index) => M().radarRadius(entries[index].value))}"/></svg>`))}
      ${ids.map((id, index) => inside(label(id, index)))}</svg>`;
  }

  // The same numbers as text, for screen readers.
  const spoken = (list) => h`<ul class="tc-vh">${list.map((a) => h`<li>${a.name}: ${entriesOf(a).map((entry) => `${elementName(entry.id)} ${M().format(entry.value)}`).join(", ")}</li>`)}</ul>`;

  // On a phone without the ×: five numbers have to fit side by side.
  const cell = (entry) => h`<td class="is-${entry.tone} ${Math.abs(Math.log(entry.value)) > 0.6 && "is-twice"}">${onPhone() ? M().format(entry.value).slice(1) : M().format(entry.value)}</td>`;
  // Side by side the Aniimo are the rows; on a phone they are the columns, so that the numbers keep their size.
  function table(list) {
    const rows = list.map((a) => ({ a, entries: entriesOf(a) }));
    const ids = M().order(T().data.elements);
    const lead = touched();
    const who = (a) => [C.figure(a.id, { size: "small" }), h`<span>${a.name}${C.isReserve(a.slot) && h`<small>${tx("team.reserve", "Reserve")}</small>`}</span>`];
    // beside each other a press on a name shows that one in the card on the right
    const head = (a) => (onPhone() ? h`<th scope="col" class="${C.isReserve(a.slot) && "is-reserve"}">${who(a)}</th>`
      : h`<th scope="row"><button type="button" data-do="tcbWho" data-slot="${a.slot}" aria-pressed="${String(a === lead)}">${who(a)}</button></th>`);
    const counted = rows.filter(({ a }) => !C.isReserve(a.slot));
    const weak = ids.map((_, index) => counted.filter(({ entries }) => entries[index].tone === "more").length);
    const total = (n) => h`<td class="${n > 1 && "is-more"}">${n || "–"}</td>`;
    const weakName = tx("columns.how_many_weak", "How many are weak");
    if (onPhone()) {
      return h`<table class="tcb-table is-turned"><thead><tr><td></td>${rows.map(({ a }) => head(a))}<th scope="col">${tx("columns.weak", "Weak")}</th></tr></thead>
        <tbody>${ids.map((id, index) => h`<tr><th scope="row"><span class="tcb-element">${elementIcon(id)}<span>${elementName(id)}</span></span></th>${rows.map(({ entries }) => cell(entries[index]))}${total(weak[index])}</tr>`)}</tbody></table>`;
    }
    return h`<table class="tcb-table"><thead><tr><td></td>${ids.map((id) => h`<th scope="col"><span class="tcb-element">${elementIcon(id)}<span>${elementName(id)}</span></span></th>`)}</tr></thead>
      <tbody>${rows.map(({ a, entries }) => h`<tr class="${a === lead && "is-lead"}">${head(a)}${entries.map(cell)}</tr>`)}${counted.length > 1 && h`<tr class="is-total"><th scope="row"><span>${weakName}</span></th>${weak.map(total)}</tr>`}</tbody></table>`;
  }

  // "×1.6  Fire, Ice": what one Aniimo takes, in lists; normal damage isn't listed.
  function takes(a) {
    const groups = M().groups(entriesOf(a)).filter((group) => group.tone !== "even");
    return h`<dl class="tcb-takes">${groups.map((group) => h`<div><dt class="is-${group.tone}">${M().format(group.value)}</dt><dd>${group.entries.map(({ id }) => h`<span class="tcb-element">${elementIcon(id)}<span>${elementName(id)}</span></span>`)}</dd></div>`)}</dl>`;
  }

  function matchups() {
    if (!C.filled().length) return h`<div class="tcb">${nobody()}</div>`;
    const phone = onPhone();
    const list = fighting().map(C.at);
    const lead = touched();
    const isTable = T().view.columns?.chart === "table";
    const team = list.length ? list : [lead];
    const alone = phone ? !own.whole || team.length === 1 : false;
    const set = (name, label, options, now) => h`<span class="tc-set" role="group" aria-label="${label}">${options.map(([id, text]) => h`<button type="button" class="${id === now && "is-on"}" data-do="${name}" data-id="${id}" aria-pressed="${String(id === now)}">${text}</button>`)}</span>`;
    const sides = h`<span class="tcb-sets">${set("tcbMode", tx("common.matchup_values", "Matchup values"), [["pve", tx("explorer.pve", "PvE")], ["pvp", tx("explorer.pvp", "PvP")]], matchMode())}
      ${set("tcbChart", tx("columns.shown_as", "Shown as"), [["chart", tx("explorer.al_chart", "Chart")], ["table", tx("explorer.al_table", "Table")]], isTable ? "table" : "chart")}</span>`;
    const all = C.filled().map(C.at);   // the reserve is the last place
    const legend = h`<div class="tcb-people is-legend">${lined(team).map(({ a, line }) => h`<button type="button" class="tc-chip tcb-person" data-do="tcbWho" data-slot="${a.slot}" aria-pressed="${String(a === lead)}" style="--el:${a.color}">${C.figure(a.id, { size: "small" })}<span>${a.name}</span><svg viewBox="0 0 26 6" aria-hidden="true"><path d="M1 3h24" stroke-dasharray="${line || false}"/></svg></button>`)}</div>`;
    const how = h`<p class="tc-note">${tx("columns.chart_how", "Further out: takes more damage. Dashed line: normal damage.")}</p>`;
    const notes = [
      T().model.mode === "interlink" && h`<p class="tc-note">${tx("columns.supports_no_hp", "The supports have no HP of their own here. What counts is what your main Aniimo takes.")}</p>`,
      matchMode() === "pvp" && h`<p class="tc-note">${word(M().note("pvp"))}</p>`,
      !phone && h`<p class="tcb-links"><button type="button" class="tc-link" data-do="types">${tx("common.type_matchups", "Type matchups")}</button></p>`,
    ];
    const damage = tx("columns.damage_they_take", "Damage they take");
    if (phone) {
      const shown = alone ? [lead] : team;
      const body = isTable ? [table(all), notes]
        : [people(C.filled(), alone ? lead.slot : -1, team.length > 1 && { on: !alone }), chart(shown), spoken(shown), alone ? takes(lead) : how, notes];
      return h`<div class="tcb">${card(damage, sides, body)}</div>`;
    }
    const one = card(lead.name, h`<small>${C.placeName(lead.slot)}</small>`, h`<div class="tcb-one">${chart([lead])}${takes(lead)}</div>${spoken([lead])}`, "tcb-alone");
    return h`<div class="tcb"><div class="tcb-two ${isTable && "is-table"}">${card(damage, sides, [isTable ? table(all) : [legend, chart(team, lead), spoken(team), how], notes])}${one}</div></div>`;
  }

  // ---- Partners ------------------------------------------------------------------------------

  // In the team, in this or another form.
  const speciesOf = (id) => T().entryForForm(id)?.base_id ?? id;
  const inTeam = (id) => C.filled().some((slot) => speciesOf(C.at(slot).id) === speciesOf(id));
  const coreOf = (id) => T().coreSkill(T().data.forms[id]);
  // The free place an Aniimo would go to; a support's place only for one with a Core skill.
  const freeFor = (id) => T().slotIndexes().find((slot) => !C.at(slot) && (!C.isSupport(slot) || coreOf(id))) ?? -1;
  const uselessAsSupport = (id) => C.oneMain() && !coreOf(id);

  // One Aniimo to add: picture, name, role and elements, why, and the button.
  function candidate(id, why) {
    const entry = T().entryForForm(id);
    const form = T().data.forms[id];
    const has = inTeam(id);
    const free = freeFor(id) >= 0;
    return h`<li class="tcb-candidate ${uselessAsSupport(id) && !has && "is-weak"}" data-key="${id}">
      <span class="tcb-picture">${C.figure(id, { size: "small" })}</span>
      <span class="tcb-candidate-text"><strong title="${T().formLabel(entry, form)}">${C.nameLink({ id, name: C.nameOf(id), entry: entry || {} })}</strong>${entry && C.signs(entry)}<small>${why}</small>
        ${uselessAsSupport(id) && !has && h`<small class="tcb-warn">${tx("columns.not_as_support", "No Core skill: of no use as a support")}</small>`}</span>
      ${has ? h`<span class="tcb-in">${tx("team.in_team", "In team")}</span>`
        : free ? h`<button type="button" class="tc-btn" data-do="tcbAdd" data-id="${id}" aria-label="${tx("columns.add_name", "Add {name}", { name: C.nameOf(id) })}">${tx("columns.add", "Add")}</button>`
          : h`<button type="button" class="tc-btn" data-do="tcbSwap" data-id="${id}" aria-haspopup="dialog" aria-label="${tx("columns.swap_in_name", "Swap in {name}", { name: C.nameOf(id) })}">${tx("columns.swap_in", "Swap in")}</button>`}</li>`;
  }

  // Developer Mode only: an Aniimo the site has no page for yet.
  const unreleased = ({ name, elements = [], ...more }, why) => h`<li class="tcb-candidate"><span class="tcb-picture">?</span><span class="tcb-candidate-text"><strong>${name} ${T().availabilityBadge(more)}</strong><small>${elements.map(elementName).join(", ")}</small><small>${why}</small></span></li>`;

  function partners() {
    const has = C.filled().length > 0;
    const list = T().recommendedPartners().filter(({ formId, unreleased: extra }) => extra || !inTeam(formId))
      .sort((left, right) => Number(uselessAsSupport(left.formId) && !left.unreleased) - Number(uselessAsSupport(right.formId) && !right.unreleased) || right.by.length - left.by.length);
    const suggested = card(tx("columns.partners_suggested", "Partners the game suggests"), null, list.length
      ? h`<ul class="tcb-candidates">${list.map(({ formId, unreleased: extra, by }) => {
        const why = tx("team.recommended_for_value", "Recommended for {value}", { value: by.join(", ") });
        return extra ? unreleased(extra, why) : candidate(formId, why);
      })}</ul>`
      : h`<p class="tc-note">${has ? tx("team.every_partner_the_game_recommends_for", "Every partner the game recommends for this team is already on it.") : tx("common.add_an_aniimo_to_see_the", "Add an Aniimo to see the partners the game recommends for it.")}</p>`);
    return h`<div class="tcb"><div class="tcb-two is-partners">${suggested}${elementPicks()}</div></div>`;
  }

  // The game's list for a team of one element, by role.
  function elementPicks() {
    const picks = T().data.element_picks || {};
    const ids = M().order(T().data.elements).filter((id) => picks[id]?.length);
    if (!ids.length) return null;
    const counts = Object.fromEntries(ids.map((id) => [id, C.filled().filter((slot) => C.at(slot).form.elements?.map(String).includes(id)).length]));
    const chosen = ids.includes(own.element) ? own.element : [...ids].sort((left, right) => counts[right] - counts[left])[0];
    const list = picks[chosen].flatMap(([role, forms]) => forms.map(String).filter((id) => T().data.forms[id]).map((id) => [id, window.AniilogsDamage?.roleOf?.(role)?.label || role]));
    return card(tx("team.element_picks", "The game’s picks by element"), null, [
      h`<div class="tcb-elements" role="group" aria-label="${tx("team.element_picks", "The game’s picks by element")}">${ids.map((id) => h`<button type="button" class="tc-chip" data-do="tcbElement" data-id="${id}" aria-pressed="${String(id === chosen)}" aria-label="${elementName(id)}" title="${elementName(id)}">${elementIcon(id)}</button>`)}</div>`,
      h`<ul class="tcb-candidates">${list.map(([id, role]) => candidate(id, T().roleWord(role)))}</ul>`,
    ]);
  }

  // Everyone's place is taken: who goes?
  sheets.swapIn = ({ id }) => {
    if (!T().data.forms[id]) return null;
    const name = C.nameOf(id);
    return {
      title: tx("columns.for_whom", "{name} for whom?", { name }),
      body: h`<div class="tc-choices tcb-swap" data-i18n-skip>${T().slotIndexes().filter((slot) => C.at(slot)).map((slot) => {
        const a = C.at(slot);
        return h`<button type="button" class="tc-choice" data-do="tcbPut" data-slot="${slot}" data-id="${id}"><span class="tcb-picture">${C.figure(a.id, { size: "small" })}</span><span><strong>${a.name}</strong><small>${C.placeName(slot)}</small>${C.isSupport(slot) && !coreOf(id) && h`<small class="tcb-warn">${tx("columns.can_do_nothing", "{name} can do nothing there: it has no Core skill", { name })}</small>`}</span></button>`;
      })}</div>`,
      focus: ".tc-choice",
    };
  };

  // ---- Bonuses and the Sim ---------------------------------------------------------------------

  // A field that gets the focus opens its list. After a choice it stays closed: the keyboard goes on from the same
  // field, a finger is done with it.
  function bonusChosen() {
    C.draw();
    const field = document.activeElement;
    if (!field?.matches?.(".tcb-bonuses .aniimo-picker-input")) return;
    if (document.documentElement.dataset.tcKeys === undefined) field.blur();
    else field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
  }

  // for 1v1 (team-duel.js)
  Object.assign(C.pieces, { old: oldPiece, bonusChosen });

  const notInBars = () => h`<p class="tc-note" data-i18n-skip>${tx("columns.not_in_bars", "The stat bars don't count these.")}</p>`;

  function bonuses() {
    const a = touched();
    if (!a) return h`<div class="tcb">${nobody()}</div>`;
    // Not T().renderBonuses: that counts with the saved build, the columns with the one of the mode (Egg Heist at level
    // 60, its PvP with the game's own build).
    const { data, aniilog, model } = T();
    const from = window.AniilogsBonuses;
    const total = (extra) => window.AniilogsDamage.statTotals(data, aniilog, a.id, { ...a.options, extra: [...(a.options.extra || []), ...extra] })?.total;
    const node = from.render({
      data, mode: model.mode, onChange: bonusChosen, isOpen: true,
      rows: [{ name: a.name, stats: total([]), withBonuses: total(from.extra(data, model.mode)) }],
      statNames: C.STATS.map(([stat]) => stat), stat: word,
    });
    const summary = node?.querySelector("summary");   // here it is the whole tab: nothing to fold
    if (summary) summary.tabIndex = -1;
    node?.querySelectorAll(".aniimo-picker-input").forEach((field) => { field.placeholder = tx("team.bonus_none", "None"); });
    return h`<div class="tcb"><div class="tc-card tcb-card tcb-bonuses">${C.filled().length > 1 && h`<div data-i18n-skip>${people(C.filled(), a.slot)}</div>`}${notInBars()}${oldPiece("bonuses", node)}</div></div>`;
  }

  // ---- The tabs --------------------------------------------------------------------------------

  tabs.push(
    { id: "together", label: () => (C.oneMain() ? (onPhone() ? tx("columns.supports_tab", "Supports") : tx("columns.what_supports_give", "What the supports give")) : tx("columns.together", "Together")), render: together },
    { id: "matchups", label: () => tx("common.matchups", "Matchups"), shown: () => Boolean(M()), render: matchups },
    { id: "partners", label: () => tx("columns.partners", "Partners"), render: partners },
    { id: "bonuses", label: () => tx("columns.bonuses", "Bonuses"), shown: () => Boolean(window.AniilogsBonuses?.groupsFor(T().data, T().model.mode).length), render: bonuses },
    { id: "sim", label: () => (onPhone() ? tx("common.gizmos", "Gizmos") : tx("columns.sim_tab", "Gizmos and talents")),
      shown: () => T().model.mode === "holosim" && Boolean(T().data.holo_sim), render: () => h`<div class="tcb"><div class="tc-card tcb-card">${notInBars()}${oldPiece("sim", T().renderHoloSim())}</div></div>` },
  );

  Object.assign(actions, {
    // the sheet with the whole skill, also on a phone, where the column's own rows open the one to choose in
    tcbGift: ({ slot, id }) => C.openSheet("about", { slot: Number(slot), id }),
    tcbDetails: () => {
      if (onPhone()) {
        C.openSheet("effects");
        return;
      }
      own.details = !own.details;
      C.draw();
    },
    tcbWho: ({ slot }) => {
      own.whole = false;
      C.touch(Number(slot));
      C.draw();
    },
    tcbWhole: () => {
      own.whole = true;
      C.draw();
    },
    tcbMode: ({ id }) => {
      T().view.matchupMode = id;
      T().saveViewState();
      C.draw();
    },
    tcbChart: ({ id }) => {
      T().view.columns = { ...T().view.columns, chart: id };
      T().saveViewState();
      C.draw();
    },
    tcbElement: ({ id }) => {
      own.element = id;
      C.draw();
    },
    tcbAdd: ({ id }) => {
      const slot = freeFor(id);
      if (slot < 0) return;
      C.state.focus = ".tcb-candidate button";
      C.put(slot, id);
      C.toast(tx("columns.is_in_now", "{name} is in the team now: {place}", { name: C.nameOf(id), place: C.placeName(slot) }));
    },
    tcbSwap: ({ id }) => C.openSheet("swapIn", { id }),
    tcbPut: ({ slot, id }) => {
      C.closeSheet({ all: true });
      C.state.focus = ".tcb-candidate button";
      C.put(Number(slot), id, { focus: ".tcb-candidate button" });
    },
  });
})();
