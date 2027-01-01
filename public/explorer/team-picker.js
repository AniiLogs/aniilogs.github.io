// Choose an Aniimo: a wall of pictures with filters, and every form of each (sheet "aniimo").
// Part of the Team Builder as columns: see team-columns.js.
//
// One card for each species, in the order of the AniiLogs. Its forms share role, skills and stats and differ in their
// picture and elements, so they are chosen on the card itself: on a computer as small round pictures, with a finger
// behind a button that opens them at the end of the sheet. A place that only supports lists Aniimo with a Core skill
// and tells what that skill does. Elements, levels and roles come from the data: a new one turns up by itself.
(() => {
  "use strict";

  const C = window.AniilogsTeamColumns;
  const T = () => window.AniilogsTeamParts;
  const Site = () => window.AniilogsParts;
  const { h, tx, actions, sheets, pieces } = C;

  const MOST_ELEMENTS = 2;
  // the order of the filters' signs; whatever else the data has comes after them
  const ROLE_ORDER = ["dps", "break", "support", "healer", "regen"];
  const ELEMENT_ORDER = ["fire", "water", "grass", "lightning", "ice", "earth", "wind", "light", "dark"];

  // ---- What is chosen in the filters --------------------------------------------------------------
  // The filters stay for the next place of the same kind, the search starts empty each time.
  // elements: [{ name, levels }], no levels: any. reach: whom the Core skill has to help (C.REACHES), supports only.
  const noFilters = () => ({ roles: [], elements: [], any: false, reach: "" });
  const filters = { full: noFilters(), support: noFilters() };
  let yours = false;   // only the player's own Aniimo, as aLogs read them in the game: stays on for the next place too

  // This opening of the sheet. forms: the species whose forms are open in the foot; peek: the form a mouse or the
  // keyboard is on, its card shows it; active: the card the arrow keys are on; gone: the element a third one took out.
  let visit = null;
  let going = false;
  const open = (params) => ({ params, slot: params.slot, search: "", unfolded: false, forms: "", peek: "", active: "", gone: "" });
  const kind = () => (C.isSupport(visit.slot) ? "support" : "full");
  const chosen = () => filters[kind()];
  const howMany = ({ roles, elements, reach }) => roles.length + elements.length + (reach ? 1 : 0);

  function redraw({ toStart = false } = {}) {
    going = true;
    C.changeSheet({});
    going = false;
    if (toStart) fromTheStart();   // a shorter list is seen from its start
  }
  const fromTheStart = () => document.querySelector(".tcp-sheet .tc-sheet-body")?.scrollTo(0, 0);

  // Little room or a finger: no small round pictures, the filters fold away.
  const compact = () => C.low() || window.matchMedia("(pointer: coarse)").matches;

  // ---- The Aniimo ----------------------------------------------------------------------------------

  // for searching: small letters without accents, without the marks that can't be seen, one kind of apostrophe
  const seen = (text) => window.AniilogsSearch.plain?.(text) ?? text.replace(/[\u2060\u200B-\u200D\uFEFF\u00AD]/gu, "").replace(/[’‘]/gu, "'");
  const fold = (text) => seen(String(text ?? "")).normalize("NFD").replace(/[\u0300-\u036f]/gu, "").toLowerCase();
  const allWords = (list) => fold(list.filter(Boolean).join(" "));

  // Every form with what the search looks through, made once for the data the page has.
  let known = null;
  function species() {
    const { data, aniilog } = T();
    if (known?.data === data && known.aniilog === aniilog) return known;
    const list = new Map();
    for (const entry of aniilog.entries) {
      const id = String(entry.form_id);
      if (!data.forms[id]) continue;
      const base = Site().baseOf(entry);
      if (!list.has(base)) list.set(base, []);
      list.get(base).push(entry);
    }
    const all = [...list].map(([base, entries]) => ({ base, forms: Site().inFormOrder(entries).map((entry) => factsOf(base, entry, data.forms[entry.form_id])) }));
    const names = (values, order) => {
      const place = (name) => (order.indexOf(Site().iconKey(name)) + 1) || order.length + 1;
      return [...new Set(values)].filter(Boolean).sort((left, right) => place(left) - place(right));
    };
    const forms = all.flatMap((one) => one.forms);
    known = {
      data, aniilog, all, byId: new Map(forms.map((form) => [form.id, form])),
      roles: names(forms.map((form) => form.entry.role), ROLE_ORDER),
      elements: names(forms.flatMap((form) => form.elements.map((element) => element.name)), ELEMENT_ORDER),
    };
    return known;
  }

  function factsOf(base, entry, form) {
    const core = T().coreSkill(form);
    const elements = entry.elements || [];
    const names = [entry.name, entry.name_en, entry.aniilog_number, C.word(entry.form_label), entry.form_label, C.word(entry.surface_label), entry.surface_label, entry.role, T().roleWord(entry.role),
      ...elements.flatMap(({ name }) => [name, C.word(name), C.word(C.elementName(name)), Site().iconKey(name)])];
    return {
      id: String(entry.form_id), base, entry, form, core, elements, own: allWords(names), called: allWords([entry.name, entry.name_en]),
      whole: new Set(names.flatMap((name) => [fold(name), ...fold(name).split(/\s+/u)])),
      number: Number(String(entry.aniilog_number || "").replace(/\D/gu, "")),
      full: null, support: null,   // names that match too, worked out by the first search
    };
  }

  // Names that match too: for a full place all its skills, traits, effects and tags; for a support what its Core skill is
  // called and does, as nothing else of it counts there. [{ kind, name, folded }], and all words in one text.
  function keywords(fact) {
    if (fact[kind()]) return fact[kind()];
    const { core } = fact;
    const rows = kind() === "full" ? T().aniimoKeywords(fact.form)
      : [core, core?.upgrade].filter(Boolean).map((skill) => ["Core skill", skill.name, skill.name_en]);
    const list = rows.map(([about, name, english]) => ({ kind: about, name: C.word(name), folded: allWords([C.word(name), name, english]) }));
    const told = kind() === "support" && core ? allWords([C.word(core.description), core.description, C.REACHES[C.reachOf(core)]()]) : "";
    fact[kind()] = { list, text: [fact.own, told, ...list.map((row) => row.folded)].join(" ") };
    return fact[kind()];
  }

  const searches = () => window.AniilogsSearch.parts(fold(visit.search)).map((part) => part.split(/\s+/u).filter(Boolean));
  const bare = (word) => word.replace(/^#/u, "");
  const holds = (fact, word) => (/^#\d+$/u.test(word) ? fact.number === Number(bare(word)) : keywords(fact).text.includes(bare(word)));

  // Whom a search means first: the Aniimo called so (2), then those of that element, form or role (1), then those that
  // only have a skill or a trait called so (0). Whole words before parts of one: "light" is Light, then Lightning.
  const nearness = (fact, words) => {
    const at = [fact.called, fact.own].findIndex((text) => words.every((word) => (/^#\d+$/u.test(word) ? holds(fact, word) : text.includes(bare(word)))));
    return at < 0 ? 0 : 2 - at + (words.every((word) => fact.whole.has(bare(word))) ? .5 : 0);
  };

  // "Skill: Star Glide", when only that name matched
  function reason(fact, words) {
    const missing = words.map(bare).filter((word) => word && !fact.own.includes(word));
    if (!missing.length) return "";
    const hits = keywords(fact).list.map((row) => [missing.filter((word) => row.folded.includes(word)).length, row]).filter(([count]) => count);
    const [, best] = hits.reduce((most, hit) => (hit[0] > most[0] ? hit : most), [0, null]);
    return best ? tx("columns.found_by", "{kind}: {name}", { kind: C.word(best.kind), name: best.name }) : "";
  }

  // ---- What fits ---------------------------------------------------------------------------------------

  const inPool = (fact) => kind() === "full" || Boolean(fact.core);
  const hasElement = (fact, { name, levels }) => fact.elements.some((element) => element.name === name && (!levels.length || levels.includes(element.level)));
  const fits = (fact, { roles, elements, any, reach }) => (!roles.length || roles.includes(fact.entry.role))
    && (!elements.length || elements[any ? "some" : "every"]((element) => hasElement(fact, element)))
    && (!reach || C.reachOf(fact.core) === reach);

  // [{ base, forms, fitting, shown }] in the order of the AniiLogs. shown: the form its card shows and takes.
  function found(places) {
    const asked = searches();
    const wanted = chosen();
    const rows = [];
    const reasons = new Map();
    const near = new Map();
    const searched = [];
    for (const one of species().all) {
      const forms = one.forms.filter(inPool);
      const matching = forms.filter((fact) => {
        const hits = asked.filter((words) => words.every((word) => holds(fact, word)));
        if (hits.length) {
          reasons.set(fact.id, reason(fact, hits.flat()));
          near.set(fact.id, Math.max(...hits.map((words) => nearness(fact, words))));
        }
        return hits.length || !asked.length;
      });
      searched.push(...matching);
      const fitting = matching.filter((fact) => fits(fact, wanted));
      if (!fitting.length) continue;
      const shown = fitting.find((fact) => places.get(fact.id)?.includes(visit.slot)) || fitting.find((fact) => places.has(fact.id)) || fitting[0];
      rows.push({ base: one.base, forms, fitting, shown, reason: reasons.get(shown.id) || "" });
    }
    if (asked.length) rows.sort((left, right) => near.get(right.shown.id) - near.get(left.shown.id));
    // Would a choice leave somebody? Asked for every button of the filters.
    const leaves = (change) => searched.some((fact) => fits(fact, { ...wanted, ...change }));
    return { rows, leaves };
  }

  // form -> the places it has in the team
  function placesOfAll() {
    const places = new Map();
    for (const slot of C.filled()) {
      const id = String(C.member(slot).formId);
      places.set(id, [...(places.get(id) || []), slot]);
    }
    return places;
  }
  const shortPlace = (slot) => (C.oneMain() && slot === T().mainSlot() ? tx("columns.main_short", "Main") : C.isSupport(slot) ? tx("columns.support_short", "Support {n}", { n: slot }) : C.placeName(slot));

  // ---- The filters -------------------------------------------------------------------------------------

  const sign = (name) => Site().icon(name);
  const dim = (on, leaves) => (on ? "is-on" : !leaves && "is-none");

  function withElement(name) {
    const { elements } = chosen();
    if (elements.some((element) => element.name === name)) return elements.filter((element) => element.name !== name);
    return [...elements, { name, levels: [] }].slice(-MOST_ELEMENTS);
  }
  function withLevel(name, level) {
    const now = chosen().elements.find((element) => element.name === name).levels;
    let levels = now.includes(level) ? now.filter((other) => other !== level) : [...now, level];
    if (!level || levels.length === levelsOf(name).length) levels = [];   // all of them: any
    return chosen().elements.map((element) => (element.name === name ? { name, levels } : element));
  }
  const levelsOf = (name) => [...new Set(species().all.flatMap((one) => one.forms).filter(inPool)
    .flatMap((fact) => fact.elements.filter((element) => element.name === name).map((element) => element.level)))].sort((left, right) => left - right);

  const roleButtons = (leaves) => h`<div class="tcp-signs" role="group" aria-label="${tx("explorer.al_role", "Role")}">${species().roles.map((role) => {
    const on = chosen().roles.includes(role);
    return h`<button type="button" class="${dim(on, leaves({ roles: [role] }))}" data-do="tcpRole" data-name="${role}" aria-pressed="${String(on)}" aria-label="${T().roleWord(role)}" title="${T().roleWord(role)}">${sign(role)}</button>`;
  })}</div>`;

  const elementButtons = (leaves) => h`<div class="tcp-signs is-elements" role="group" aria-label="${tx("common.element", "Element")}">${species().elements.map((name) => {
    const on = chosen().elements.some((element) => element.name === name);
    return h`<button type="button" class="${dim(on, leaves({ elements: withElement(name) }))}" data-do="tcpElement" data-name="${name}" aria-pressed="${String(on)}" aria-label="${C.word(C.elementName(name))}" title="${C.word(C.elementName(name))}">${sign(name)}</button>`;
  })}</div>`;

  const reachButtons = (leaves) => h`<div class="tc-set tcp-set tcp-reach" role="group" aria-label="${tx("columns.what_core_does", "What the Core skill does")}">${["", ...Object.keys(C.REACHES)].map((reach) => {
    const on = chosen().reach === reach;
    return h`<button type="button" class="${dim(on, leaves({ reach }))}" data-do="tcpReach" data-name="${reach}" aria-pressed="${String(on)}">${reach ? C.REACHES[reach]() : tx("common.all", "All")}</button>`;
  })}</div>`;

  // For each chosen element its levels, and with two whether both have to be there. (Own words for All and Any of the
  // match: common.all and common.any are one and the same word in Korean, Thai and French.)
  function elementMore(leaves) {
    const { elements, any } = chosen();
    if (!elements.length) return null;
    const level = (element, value) => {
      const on = value ? element.levels.includes(value) : !element.levels.length;
      return h`<button type="button" class="${dim(on, leaves({ elements: elements.map((other) => (other === element ? { ...element, levels: value ? [value] : [] } : other)) }))}" data-do="tcpLevel" data-name="${element.name}" data-level="${value}" aria-pressed="${String(on)}">${value || tx("common.any", "Any")}</button>`;
    };
    return h`<div class="tcp-more" data-key="more">
      ${elements.map((element) => h`<span class="tcp-group" data-key="level-${element.name}" role="group" aria-label="${tx("explorer.al_name_level", "{name}: level", { name: C.word(C.elementName(element.name)) })}">${sign(element.name)}<span class="tcp-word">${tx("common.level", "Level")}</span><span class="tc-set tcp-set">${[0, ...levelsOf(element.name)].map((value) => level(element, value))}</span></span>`)}
      ${elements.length > 1 && h`<span class="tcp-group" data-key="match" role="group" aria-label="${tx("columns.match_label", "Match all or any of the elements")}"><span class="tcp-match">${tx("columns.match", "Match")}</span><span class="tc-set tcp-set">${[false, true].map((value) => h`<button type="button" class="${dim(any === value, leaves({ any: value }))}" data-do="tcpMatch" data-any="${value ? "1" : ""}" aria-pressed="${String(any === value)}">${value ? tx("columns.match_one", "Any") : tx("columns.match_all", "All")}</button>`)}</span></span>`}</div>`;
  }
  const gone = () => visit.gone && h`<span class="tcp-gone" role="status" data-key="gone">${tx("explorer.al_at_most", "{count} at most: {name} is off", { count: MOST_ELEMENTS, name: C.word(C.elementName(visit.gone)) })}</span>`;

  // The player's own ones: there only when there are some. Not in 1v1, whose sides hold their builds in their own way.
  const ownOnes = () => (C.isDuel() ? [] : pieces.ownAniimo?.list() || []);
  const ownChip = (count) => count > 0 && h`<button type="button" class="tc-btn tcp-own ${yours && "is-on"}" data-do="tcpOwn" data-key="own" aria-pressed="${String(yours)}">${tx("columns.yours", "Yours")}<b>${count}</b></button>`;

  const isBusy = () => Boolean(visit.search.trim() || howMany(chosen()));
  const clear = () => isBusy() && h`<button type="button" class="tc-btn tcp-clear" data-do="tcpClear" data-key="clear">${tx("common.clear", "Clear")}</button>`;

  function searchBox() {
    const example = kind() === "support" ? tx("columns.search_support", "Name; element; Core skill") : tx("columns.search_full", "Name; element; skill");
    return h`<input type="search" class="tc-search tcp-search" data-own="title" placeholder="${example}" aria-label="${tx("columns.search_label", "Search. Several searches: put ; between them")}" value="${visit.search}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"/>`;
  }

  function tools(leaves, own) {
    if (compact()) {
      const count = howMany(chosen());
      return h`<div class="tcp-tools" data-i18n-skip>${searchBox()}${ownChip(own)}<button type="button" class="tc-btn tcp-fold ${count && "is-on"}" data-do="tcpFold" aria-expanded="${String(visit.unfolded)}">${tx("explorer.al_filters", "Filters")}${count > 0 && h`<b>${count}</b>`}<span aria-hidden="true">▾</span></button></div>`;
    }
    return h`<div class="tcp-tools" data-i18n-skip>${searchBox()}${ownChip(own)}${elementMore(leaves)}<div class="tcp-filters" data-key="filters">${kind() === "support" && reachButtons(leaves)}${roleButtons(leaves)}${elementButtons(leaves)}${gone()}${clear()}</div></div>`;
  }
  // where they fold they stand above the wall and scroll with it: on a phone on its side they would fill the window
  const unfolded = (leaves) => compact() && visit.unfolded && h`<div class="tcp-filters is-open" data-key="filters">${kind() === "support" && reachButtons(leaves)}
    <div class="tcp-first">${roleButtons(leaves)}${clear()}</div>${elementButtons(leaves)}${gone()}${elementMore(leaves)}</div>`;

  // ---- The wall ------------------------------------------------------------------------------------------

  function picture(fact, size) {
    const image = Site().artImage(fact.id, fact.entry.icon, { size, lazy: true });
    image.dataset.key = `${size}-${fact.id}`;
    image.dataset.own = "class src";
    return image;
  }
  function roleSign(entry) {
    const node = sign(entry.role);
    node.title = T().roleWord(entry.role);
    node.setAttribute("role", "img");
    node.setAttribute("aria-label", node.title);
    node.removeAttribute("aria-hidden");
    return node;
  }
  const elementSigns = (fact) => fact.elements.map((element) => Site().levelIcon(element.name, C.elementName(element.name), element.level));
  const formName = (fact) => C.word(fact.entry.form_label || "Basic Form");
  // "Highland Form: Fire 3, Earth 2"
  const formTitle = (fact) => tx("columns.form_elements", "{form}: {elements}", { form: formName(fact), elements: fact.elements.map((element) => `${C.word(C.elementName(element.name))} ${element.level}`).join(", ") });

  // The last drawn wall: a card is drawn alone while the mouse goes over its forms.
  let wall = { rows: new Map(), places: new Map(), first: "" };

  // On a phone's card "3 forms" stands beside the sign of the role. Where the language needs more room for it (Japanese,
  // Vietnamese, Chinese …), the sign goes below it.
  const wordy = { label: "", is: false };
  function isWordy() {
    const label = formsLabel(3);
    if (wordy.label !== label) {
      const ruler = document.createElement("canvas").getContext("2d");
      ruler.font = `750 11.5px ${window.getComputedStyle(document.body).fontFamily}`;
      Object.assign(wordy, { label, is: ruler.measureText(label).width > 43 });
    }
    return wordy.is;
  }
  const formsLabel = (count) => tx("columns.n_forms", "{n, plural, one {# form} other {# forms}}", { n: count });

  // What the cards of both kinds have beside their button.
  function around(row, shown) {
    const { base, forms, fitting } = row;
    const tab = visit.active === base ? "0" : "-1";
    const name = shown.entry.name;
    const elsewhere = (wall.places.get(shown.id) || []).some((slot) => slot !== visit.slot);
    if (compact()) {
      return (forms.length > 1 || elsewhere) && h`<button type="button" class="tcp-badge" data-do="tcpForms" data-base="${base}" tabindex="${tab}" aria-expanded="${String(visit.forms === base)}" aria-label="${tx("columns.forms_of", "Forms of {name}", { name })}"><span>${forms.length > 1 ? formsLabel(forms.length) : "+1"}</span></button>`;
    }
    return [
      h`<a class="tcp-page" href="/explorer/?aniimo=${encodeURIComponent(shown.id)}" target="_blank" rel="noopener" tabindex="${tab}" title="${tx("columns.open_in_aniilogs", "Open in AniiLogs")}" aria-label="${tx("columns.open_in_aniilogs", "Open in AniiLogs")}">↗</a>`,
      elsewhere && h`<button type="button" class="tcp-again" data-do="tcpAgain" data-id="${shown.id}" tabindex="${tab}" title="${tx("columns.add_once_more", "Add once more")}" aria-label="${tx("columns.add_once_more", "Add once more")}">+1</button>`,
      forms.length > 1 && h`<div class="tcp-forms has-${forms.length > 7 ? "many" : forms.length}" data-own="data-at"><div class="tcp-row" role="group" aria-label="${tx("columns.forms_of", "Forms of {name}", { name })}">${forms.map((fact) => h`<button type="button" class="tcp-round ${fact === shown && "is-shown"} ${wall.places.has(fact.id) && "is-in"} ${!fitting.includes(fact) && "is-none"}" data-key="${fact.id}" data-do="tcpTake" data-id="${fact.id}" tabindex="${tab}" title="${formTitle(fact)}" aria-label="${formTitle(fact)}">${picture(fact, "round")}</button>`)}</div>
        <button type="button" class="tcp-on" data-do="tcpOn" tabindex="-1" aria-label="${tx("columns.more_forms", "More forms")}"><i></i></button></div>`,
    ];
  }

  // The form a card shows: the one under the mouse, else the one it takes.
  const shownOf = (row) => row.forms.find((fact) => fact.id === visit.peek) || row.shown;

  // there: the cards on the page and what each of them says, while the wall is drawn anew with a letter or a filter. One
  // that says the same again is only named (data-same, see dom-morph.js): most of them stay, and building one takes time.
  function card(row, there = null) {
    const shown = shownOf(row);
    const { entry } = shown;
    const places = wall.places.get(shown.id) || [];
    const isFirst = Boolean(visit.search.trim()) && !compact() && wall.first === row.base;
    const tab = visit.active === row.base || (!wall.rows.has(visit.active) && wall.first === row.base) ? "0" : "-1";
    const core = kind() !== "support" ? null : places.length ? C.coreNow(C.at(places[0])) : { skill: shown.core, enhanced: false };
    const says = JSON.stringify([C.mode().id, visit.slot, kind(), compact(), shown.id, row.reason, tab, visit.active === row.base, isFirst, visit.forms === row.base, Boolean(core?.enhanced),
      row.forms.map((fact) => [fact.id, row.fitting.includes(fact), wall.places.get(fact.id)])]);
    if (there?.get(row.base) === says) return h`<div class="tcp-card" data-key="${row.base}" data-same="${says}"></div>`;
    const role = roleSign(entry);
    const where = places.length > 0 && h`<em class="tcp-place">${places.map(shortPlace).join(", ")}</em>`;
    const why = row.reason && h`<small class="tcp-why">${row.reason}</small>`;
    const classes = `${places.length > 0 && "is-in"} ${isFirst && "is-first"}`;
    if (core) {
      const { skill, enhanced } = core;
      return h`<div class="tcp-card tcp-helper ${classes}" data-key="${row.base}" data-same="${says}" style="--el:${Site().iconColor(shown.elements[0]?.name)}">
        <button type="button" class="tcp-take" data-do="tcpTake" data-id="${shown.id}" tabindex="${tab}"><span class="tcp-picture">${picture(shown, "small")}${where}</span>
          <span class="tcp-about"><span class="tcp-name"><strong>${entry.name}</strong><span class="tcp-elements">${role}${elementSigns(shown)}</span></span>
            <span class="tcp-core">${C.skillPicture(skill, enhanced)}<b>${skill.name}</b></span><span>${C.reachTag(skill)}</span><span class="tcp-told">${C.word(skill.description)}</span></span></button>${around(row, shown)}</div>`;
    }
    return h`<div class="tcp-card ${classes}" data-key="${row.base}" data-same="${says}" style="--el:${Site().iconColor(shown.elements[0]?.name)}">
      <button type="button" class="tcp-take" data-do="tcpTake" data-id="${shown.id}" tabindex="${tab}"><span class="tcp-picture">${picture(shown, "small")}<span class="tcp-role">${role}</span>${where}</span>
        <span class="tcp-name"><strong>${entry.name}</strong><span class="tcp-elements">${elementSigns(shown)}</span>${why}</span></button>${around(row, shown)}</div>`;
  }

  function redrawCard(base) {
    const row = wall.rows.get(base);
    const node = row && document.querySelector(`.tcp-card[data-key="${CSS.escape(base)}"]`);
    if (node) window.AniilogsMorph.morph(node, card(row));
  }

  const nothing = (leaves) => h`<div class="tcp-nothing"><strong>${tx("columns.nothing_fits", "No Aniimo fits all of this.")}</strong>
    ${chosen().elements.length > 1 && !chosen().any && leaves({ any: true }) && h`<button type="button" class="tc-btn is-strong" data-do="tcpMatch" data-any="1">${tx("columns.match_any_element", "Match any element")}</button>`}
    <button type="button" class="tc-btn" data-do="tcpClear">${tx("common.clear", "Clear")}</button></div>`;

  // ---- The player's own Aniimo ---------------------------------------------------------------------------
  // One row for each build: several of the same Aniimo are told apart by level, CP, the parties they are in and whether
  // their Core skill is enhanced.

  function ownFound(all) {
    const asked = searches();
    const wanted = chosen();
    const rows = all.map((row) => ({ ...row, fact: species().byId.get(row.build.form) }))
      .filter(({ fact, parties }) => fact && inPool(fact) && (!asked.length || asked.some((words) => words.every((word) => holds(fact, word) || fold(parties.join(" ")).includes(word)))));
    return { rows: rows.filter(({ fact }) => fits(fact, wanted)), leaves: (change) => rows.some(({ fact }) => fits(fact, { ...wanted, ...change })) };
  }
  function ownRow({ build, fact, key, parties }) {
    const here = C.filled().filter((slot) => C.member(slot).formId === build.form && C.member(slot).game?.cp === build.cp);
    const form = species().all.find((one) => one.base === fact.base).forms.length > 1 && formName(fact);
    // (core_up isn't there: nobody has read it yet)
    const core = fact.core && build.core_up !== undefined && C.coreNow({ core: fact.core, form: T().data.forms[build.form], member: { coreUpgraded: build.core_up } });
    return h`<button type="button" class="tc-choice tcp-mine ${here.length > 0 && "is-on"}" data-key="${key}" data-do="tcpMine" data-own-key="${key}" style="--el:${Site().iconColor(fact.elements[0]?.name)}">
      <span class="tcp-mine-face">${picture(fact, "small")}</span><span class="tcp-mine-text"><span class="tcp-mine-name"><strong>${fact.entry.name}${build.gender && C.genderMark({ gender: build.gender }, { press: false })}</strong><span class="tcp-elements">${roleSign(fact.entry)}${elementSigns(fact)}</span></span>
      <span class="tcp-mine-build"><b>${tx("common.lv_aniimolevel", "Lv {aniimoLevel}", { aniimoLevel: build.level })}</b><b>${C.cpText(build)}</b>${build.star?.[0] > 0 && h`<b>${C.starOf({ star: build.star[0], options: { starUp: { level: build.star[1] } } })}${build.star[0]}</b>`}${build.personality && h`<b>${C.lettersOf([...build.personality])}</b>`}</span>
      ${(parties.length > 0 || form) && h`<small>${[form, parties.join(", ")].filter(Boolean).join(" · ")}</small>`}${core && h`<span class="tcp-mine-core" title="${core.skill.name}">${C.skillPicture(core.skill, core.enhanced)}</span>`}</span>${here.length > 0 && h`<em class="tcp-mine-place">${here.map(shortPlace).join(", ")}</em>`}</button>`;
  }
  // Of the ones that are in no party only those somebody built up; the others wait behind a button. While something is searched
  // or filtered, and for a player who has none built up yet, all of them.
  function ownWall(rows) {
    const group = (title, list, more) => (list.length > 0 || more) && h`<section class="tcp-mines"><h3>${title}</h3>${list.length > 0 && h`<div class="tcp-mine-list">${list.map(ownRow)}</div>`}${more}</section>`;
    const others = rows.filter(({ isUsed }) => !isUsed);
    const built = others.filter(({ isBuilt }) => isBuilt);
    const isCut = !visit.allOwn && built.length < others.length && rows.length === ownOnes().length && rows.some(({ isBuilt }) => isBuilt);
    return [group(tx("columns.in_battle_parties", "In your Battle Parties"), rows.filter(({ isUsed }) => isUsed)),
      group(tx("columns.other_aniimo", "Other Aniimo"), isCut ? built : others,
        isCut && h`<button type="button" class="tc-btn tct-all" data-do="tcpOwnAll">${tx("columns.show_all_n", "Show all {n}", { n: others.length })}</button>`)];
  }

  // ---- The foot --------------------------------------------------------------------------------------------
  // On a computer the forms of the one that stands here. Where the page shows its small table also what else can be done
  // with this place; with a finger the forms take the place of these buttons while they are open.

  function formButtons(base) {
    const row = species().all.find((one) => one.base === base);
    return h`<div class="tcp-choices" role="group" aria-label="${tx("columns.forms_of", "Forms of {name}", { name: row.forms[0].entry.name })}">${row.forms.filter(inPool).map((fact) => {
      const on = String(C.member(visit.slot).formId) === fact.id;
      return h`<button type="button" class="tcp-form ${on && "is-on"}" data-key="${fact.id}" data-do="tcpTake" data-id="${fact.id}" aria-pressed="${String(on)}" aria-label="${formTitle(fact)}" title="${formTitle(fact)}">${picture(fact, "round")}<span class="tcp-form-text"><span class="tcp-form-name">${formName(fact)}</span><span class="tcp-elements">${elementSigns(fact)}</span></span></button>`;
    })}</div>`;
  }

  function foot() {
    const a = C.at(visit.slot);
    const here = a && species().byId.get(a.id);
    const forms = here ? species().all.find((one) => one.base === here.base).forms.filter(inPool).length : 0;
    const move = !a ? null : C.isSupport(visit.slot) ? ["main", tx("columns.make_main", "Make main")]
      : T().model.mode === "holosim" && !C.isReserve(visit.slot) && C.at(T().RESERVE_SLOT) ? ["bench", tx("columns.to_reserve", "To reserve")] : null;
    const buttons = a && C.layout() !== "columns" && !C.isDuel() && [
      h`<button type="button" class="tc-btn" data-key="remove" data-do="tcpPlace" data-act="remove">${tx("common.remove", "Remove")}</button>`,
      move && h`<button type="button" class="tc-btn" data-key="move" data-do="tcpPlace" data-act="${move[0]}">${move[1]}</button>`,
    ];
    if (!compact()) {
      if (forms < 2 && !buttons) return null;
      return h`<div class="tcp-foot" data-i18n-skip>${forms > 1 && [h`<strong>${tx("columns.forms_of", "Forms of {name}", { name: a.name })}</strong>`, formButtons(here.base)]}${buttons}</div>`;
    }
    const one = visit.forms && wall.rows.get(visit.forms);
    if (one || (visit.forms && visit.forms === here?.base)) {
      const shown = one?.shown || here;
      const elsewhere = (wall.places.get(shown.id) || []).some((slot) => slot !== visit.slot);
      return h`<div class="tcp-foot is-forms" data-i18n-skip><div class="tcp-foot-head"><h3>${C.nameLink({ id: shown.id, name: shown.entry.name, entry: shown.entry })}</h3>
        ${elsewhere && h`<button type="button" class="tc-btn" data-key="again" data-do="tcpAgain" data-id="${shown.id}">${tx("columns.add_once_more", "Add once more")}</button>`}
        <button type="button" class="tc-close" data-key="shut" data-do="tcpForms" data-base="" aria-label="${tx("columns.close_forms", "Close the forms")}">×</button></div>${formButtons(shown.base)}</div>`;
    }
    if (!buttons && forms < 2) return null;
    return h`<div class="tcp-foot" data-i18n-skip>${buttons}${forms > 1 && h`<button type="button" class="tc-btn" data-key="forms" data-do="tcpForms" data-base="${here.base}">${formsLabel(forms)}<span aria-hidden="true">▴</span></button>`}</div>`;
  }

  // ---- The sheet ---------------------------------------------------------------------------------------------

  function title(slot) {
    if (C.isDuel()) return slot ? tx("columns.choose_opponent", "Choose the opponent") : tx("columns.choose_yours", "Choose your Aniimo");
    if (C.isReserve(slot)) return tx("columns.choose_reserve", "Choose the reserve");
    if (C.isSupport(slot)) return tx("columns.choose_support", "Choose support {index}", { index: slot });
    if (C.oneMain()) return tx("columns.choose_main", "Choose your main Aniimo");
    return tx("columns.choose_for_slot", "Choose for slot {position}", { position: slot + 1 });
  }

  sheets.aniimo = (params) => {
    if (!visit || (params !== visit.params && !going)) {
      visit = open(params);
      queueMicrotask(fromTheStart);   // the wall is where it was scrolled to last time
      queueMicrotask(() => pieces.ownAniimo?.ask());
    }
    visit.params = params;
    const places = placesOfAll();
    const mine = ownOnes();
    const isOwn = yours && mine.length > 0;
    const { rows, leaves } = isOwn ? ownFound(mine) : found(places);
    wall = { rows: new Map(rows.map((row) => [row.base, row])), places, first: rows[0]?.base || "" };
    if (isOwn) wall = { rows: new Map(), places, first: "" };
    const isSupport = kind() === "support";
    const there = going && new Map([...document.querySelectorAll(".tcp-wall > .tcp-card")].map((node) => [node.dataset.key, node.dataset.same]));
    return {
      className: `is-wide tcp-sheet ${compact() && "is-compact"}`.replace("false", ""),
      head: h`<h2 id="tcSheetTitle" data-i18n-skip>${title(visit.slot)} <small aria-live="polite">${tx("explorer.count_aniimo", "{count} Aniimo", { count: rows.length })}</small></h2>`,
      sub: tools(leaves, mine.length),
      body: h`<div class="tcp-body" data-i18n-skip>${unfolded(leaves)}${isOwn && rows.length ? ownWall(rows) : rows.length ? h`<div class="tcp-wall ${isSupport && "is-helpers"} ${compact() && isWordy() && "is-wordy"}">${rows.map((row) => card(row, there || null))}</div>` : nothing(leaves)}
        ${isSupport && h`<p class="tc-note">${tx("columns.no_core_not_listed", "Aniimo without a Core skill aren't listed: as a support they can do nothing.")}</p>`}</div>`,
      foot: foot(),
      focus: compact() ? ".tc-close" : ".tcp-search",
    };
  };

  // ---- Presses --------------------------------------------------------------------------------------------------

  function change(next, options = { toStart: true }) {
    visit.gone = "";
    Object.assign(chosen(), next);
    redraw(options);
  }
  const toggled = (list, value) => (list.includes(value) ? list.filter((other) => other !== value) : [...list, value]);

  // The sheet closes first: a message in it would go with it.
  function take(id, options) {
    const { slot } = visit;
    const now = species().byId.get(String(C.member(slot).formId));
    const next = species().byId.get(id);
    C.closeSheet();
    if (now === next && !options) return;
    C.state.focus = `[data-do="pick"][data-slot="${slot}"]`;
    // another form of the one that stands here keeps its build, unless that form is in the team as well
    if (now && next && now.base === next.base && !C.filled().some((other) => String(C.member(other).formId) === id)) C.changeForm(slot, id);
    else C.put(slot, id, options);
  }

  Object.assign(actions, {
    tcpOwn: () => {
      yours = !yours;
      visit.forms = "";
      redraw({ toStart: true });
    },
    tcpOwnAll: () => {
      visit.allOwn = true;
      redraw();
    },
    tcpMine: ({ ownKey }) => {
      const { slot } = visit;
      const row = pieces.ownAniimo.list().find(({ key }) => key === ownKey);
      if (!row) return;
      C.closeSheet();
      C.state.focus = `[data-do="pick"][data-slot="${slot}"]`;
      C.putBuild(slot, pieces.ownAniimo.memberOf(row.build));
    },
    tcpTake: ({ id }) => take(id),
    tcpAgain: ({ id }) => take(id, { again: true }),
    tcpRole: ({ name }) => change({ roles: toggled(chosen().roles, name) }),
    tcpReach: ({ name }) => change({ reach: name }),
    tcpElement: ({ name }) => {
      const before = chosen().elements;
      const elements = withElement(name);
      const [gone] = before.filter((element) => element.name !== name && !elements.some((other) => other.name === element.name));
      Object.assign(chosen(), { elements });
      visit.gone = gone?.name || "";
      redraw({ toStart: true });
    },
    tcpLevel: ({ name, level }) => change({ elements: withLevel(name, Number(level)) }),
    tcpMatch: ({ any }) => change({ any: Boolean(any) }),
    tcpClear: () => {
      visit.search = "";
      const box = document.querySelector(".tcp-search");
      box.value = "";
      if (!compact()) box.focus();
      change(noFilters());
    },
    tcpFold: () => {
      visit.unfolded = !visit.unfolded;
      redraw({ toStart: visit.unfolded });
    },
    tcpForms: ({ base }) => {
      visit.forms = visit.forms === base ? "" : base;
      redraw();
      document.querySelector(".tcp-foot.is-forms .tcp-form.is-on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    },
    tcpOn: (_, node) => {
      const line = node.previousElementSibling;
      const atEnd = node.parentElement.dataset.at === "end";
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      line.scrollTo({ left: atEnd ? 0 : line.scrollLeft + line.clientWidth * .7, behavior: calm ? "auto" : "smooth" });
    },
    tcpPlace: ({ act }) => {
      const { slot } = visit;
      C.closeSheet();
      actions[act]({ slot });
    },
  });

  // On a phone the wall follows a moment after the last letter: drawing it takes longer there than typing one.
  let soon = 0;
  function catchUp() {
    window.clearTimeout(soon);
    soon = 0;
    if (C.sheetNow()?.name === "aniimo") redraw({ toStart: true });
  }
  document.addEventListener("input", (event) => {
    if (!event.target.matches?.(".tc .tcp-search")) return;
    visit.search = event.target.value;
    visit.gone = "";
    window.clearTimeout(soon);
    if (compact()) soon = window.setTimeout(catchUp, 120);
    else catchUp();
  });

  // A row of forms that goes on beyond its edge says so; at its end the arrow leads back.
  document.addEventListener("scroll", (event) => {
    const line = event.target;
    if (!line.classList?.contains("tcp-row")) return;
    line.parentElement.dataset.at = line.scrollLeft > line.scrollWidth - line.clientWidth - 2 ? "end" : line.scrollLeft > 2 ? "middle" : "";
  }, { capture: true, passive: true });

  // The card shows the form the mouse or the keyboard is on, as long as it is on it.
  const baseAt = (node) => node?.closest?.(".tcp-card")?.dataset.key || "";
  function peek(node) {
    const id = (!compact() && node?.closest?.(".tcp-round")?.dataset.id) || "";
    if (!visit || id === visit.peek) return;
    const bases = new Set([visit.peek, id].filter(Boolean).map((form) => species().byId.get(form).base));
    visit.peek = id;
    bases.forEach(redrawCard);
  }
  document.addEventListener("pointerover", (event) => { if (event.pointerType === "mouse" && C.sheetNow()?.name === "aniimo") peek(event.target); });

  document.addEventListener("focusin", (event) => {
    if (visit?.peek && event.target.matches(".tcp-search")) peek(null);   // back in the search: the cards show their own form
    const base = baseAt(event.target);
    if (!base || !visit || !event.target.matches(":focus-visible")) return;
    const before = visit.active || wall.first;
    visit.active = base;
    if (before !== base) redrawCard(before);
    redrawCard(base);
    peek(event.target);
  });

  // ---- Keys --------------------------------------------------------------------------------------------------------
  // Arrows go over the cards by row and column, and along the forms when one of them has the focus. Typing goes on in the
  // search from anywhere on the wall, and Enter there takes the first card.

  function step(cards, now, key) {
    if (key === "ArrowLeft") return now - 1;
    if (key === "ArrowRight") return now + 1;
    const top = cards[0].offsetTop;
    const across = Math.max(1, cards.findIndex((node) => node.offsetTop > top) < 0 ? cards.length : cards.findIndex((node) => node.offsetTop > top));
    if (key === "ArrowUp") return now - across;
    const last = cards.length - 1;
    return now + across > last && Math.floor(now / across) < Math.floor(last / across) ? last : now + across;
  }

  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    const node = event.target.closest?.(".tcp-sheet");
    if (!node) return;
    const search = node.querySelector(".tcp-search");
    const cards = [...node.querySelectorAll(".tcp-card")];
    const isArrow = event.key.startsWith("Arrow");
    if (event.target === search) {
      if (event.key === "ArrowDown" && cards.length) {
        event.preventDefault();
        cards[0].querySelector(".tcp-take").focus();
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (compact()) search.blur();   // the keyboard of the phone goes away
        else if (visit.search.trim() && wall.first) take(shownOf(wall.rows.get(wall.first)).id);
      }
      return;
    }
    const now = cards.indexOf(event.target.closest(".tcp-card"));
    if (now < 0) return;
    const round = event.target.closest(".tcp-round");
    if (round && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      (event.key === "ArrowLeft" ? round.previousElementSibling : round.nextElementSibling)?.focus();
    } else if (isArrow) {
      event.preventDefault();
      const next = round && event.key === "ArrowUp" ? now : step(cards, now, event.key);
      if (next < 0 && event.key === "ArrowUp") search.focus();
      else cards[next]?.querySelector(".tcp-take").focus();
    } else if ((event.key.length === 1 && event.key !== " ") || event.key === "Backspace") search.focus();   // the letter lands there
  });
})();
