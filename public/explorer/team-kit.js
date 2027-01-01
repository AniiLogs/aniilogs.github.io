// game-audit: 1.2.4238634 2026-12-30 the Core skill takes one of the two skill places (battle skill page), enhanced skills go back to normal in fixed builds (TempPetTeamUtils), item levels by quality (core_carry_level_data)
// What an Aniimo uses: its skills and their texts, its held item, and the part of its training that a column has no room
// for. Part of the Team Builder as columns: see team-columns.js.
//
//   skill    { slot, place }  choose a skill (computer)          about     { slot, id }  one skill, or the trait, in full
//   item     { slot }         choose a held item (computer)      training  { slot }      the rest of the training
//   loadout  { slot, part }   the first three in one sheet, for a phone and a small window
(() => {
  "use strict";

  const C = window.AniilogsTeamColumns;
  const T = () => window.AniilogsTeamParts;
  const Items = () => window.AniilogsHeldItems;
  const { h, tx, actions, sheets } = C;
  const word = (text) => C.word(text);

  const LEGENDARY = 5;
  const PARTS = Object.freeze({ gifts: 2, item: 3 });   // of the loadout sheet; 0 and 1 are the two skills

  // What only the open sheet knows.
  const seen = {
    open: new Set(),    // rows with their whole text shown
    query: "",          // what is searched for among the items
    first: "",          // the item held when the list was opened: it stands first, and choosing another moves nothing
    of: "",             // which Aniimo `first` is about
    place: "",          // which list is shown: another one starts at its top
    back: null,         // { place, top, id }: where the list was when "How it works" was opened over it
  };
  const isSmall = () => C.layout() !== "columns";
  const isName = (name) => C.sheetNow()?.name === name;

  // ---- A row to choose from ------------------------------------------------------------------
  // The whole row can be pressed: the button's ::before lies over it, and what has its own press stands above that.

  // How wide a text is, in letters: those of Chinese, Japanese and Korean take two.
  const lengthOf = (text) => [...String(text)].reduce((sum, letter) => sum + (/[\u1100-\u11ff\u2e80-\ud7af\uf900-\ufaff\uff00-\uffef]/u.test(letter) ? 2 : 1), 0);
  // Does a text need more than its two lines? Rather yes than no: a text without ▾ is shown whole.
  function isLong(text) {
    const width = C.layout() === "phone" ? T().host.panel.clientWidth - 104 : isSmall() ? 580 : 680;
    return lengthOf(text) * 6.9 > width * 1.85;
  }

  function row({ key, act, isOn = false, isOff = false, picture, name, tags, facts, side, text, plain, fold = false, more, always }) {
    const long = fold && isLong(plain);
    const open = !long || seen.open.has(key);
    const top = [picture, h`<span class="tck-top"><span class="tck-name"><strong>${name}</strong>${tags}</span>${facts && h`<small class="tck-facts tc-dotted">${facts}</small>`}</span>`];
    return h`<div class="tck-row ${isOn && "is-on"} ${isOff && "is-off"} ${long && open && "is-open"}" data-key="${key}">
      ${act ? h`<button type="button" class="tck-pick" data-do="${act.do}" data-slot="${act.slot}" data-place="${act.place}" data-id="${act.id}" aria-pressed="${String(isOn)}">${top}</button>` : h`<div class="tck-pick">${top}</div>`}
      ${side && h`<span class="tck-side">${side}</span>`}
      ${text && h`<div class="tck-text ${!open && "is-cut"}">${text}</div>`}
      ${long && h`<button type="button" class="tck-fold" data-do="tckFold" data-key="${key}" data-id="${key}" aria-expanded="${String(open)}" aria-label="${tx("columns.whole_text", "The whole text of {name}", { name })}">▾</button>`}
      ${always}${open && more}</div>`;
  }
  const howLink = (slot, id) => h`<button type="button" class="tc-link tck-how-link" data-do="tckHow" data-slot="${slot}" data-id="${id}">${tx("columns.how_it_works", "How it works")}</button>`;

  // ---- The enhanced Core skill ---------------------------------------------------------------

  // The Core skill as it counts here: with a fixed build the game puts it back to normal.
  const coreOf = (a) => (a.isFixed ? { skill: a.core, enhanced: false } : C.coreNow(a));
  // Soleon and Fennelun have the other version as a skill of its own, not as an enhanced one.
  const isTwin = (a) => !a.core?.upgrade && Boolean(T().coreUpgrade(a.form));

  // A text in pieces that can be compared: numbers, words, spaces, signs. Languages written without spaces go letter by
  // letter (numbers stay whole there too).
  const WORDS = /\d+(?:[.,]\d+)*%?|[\p{L}\p{M}'’-]+|\s+|[^\s]/gu;
  const LETTERS = /\d+(?:[.,]\d+)*%?|[A-Za-z]+|\s+|[^\s]\p{M}*/gu;
  const isWord = (piece) => /[\p{L}\d]/u.test(piece);

  // What is new in the second text: { pieces: [{ text, is: "" | "new" | "gone" }], reworded }.
  // Found by the longest row of pieces both have. A sentence that is only left out is given as "gone"; a text of which
  // most is said in other words isn't marked at all, it would only be colorful.
  const compared = new Map();
  function changes(before, after) {
    const key = `${before}\n${after}`;
    if (!compared.has(key)) compared.set(key, compare(before, after));
    return compared.get(key);
  }
  function compare(before, after) {
    const letters = /[\u0e00-\u0e7f\u3040-\u30ff\u4e00-\u9fff]/u.test(after);
    // languages without spaces between words: the browser knows their words (older ones: letter by letter)
    const segments = letters && window.Intl?.Segmenter ? new Intl.Segmenter(window.AniipediaI18n?.intlLocale, { granularity: "word" }) : null;
    const split = (text) => (segments ? [...segments.segment(text)].map(({ segment }) => segment) : text.match(letters ? LETTERS : WORDS) || []);
    const old = split(before).filter((piece) => piece.trim());
    const now = split(after);
    const fresh = now.map((text, index) => ({ text, index })).filter(({ text }) => text.trim());
    const most = Array.from({ length: old.length + 1 }, () => new Uint16Array(fresh.length + 1));
    for (let i = old.length - 1; i >= 0; i -= 1) {
      for (let j = fresh.length - 1; j >= 0; j -= 1) most[i][j] = old[i] === fresh[j].text ? most[i + 1][j + 1] + 1 : Math.max(most[i + 1][j], most[i][j + 1]);
    }
    const state = now.map((text) => ({ text, is: "" }));
    const left = [];   // rows of old pieces without a counterpart: { at: before which new one, pieces, added }
    let run = null;
    let changed = 0;
    let gone = 0;
    for (let i = 0, j = 0; i < old.length || j < fresh.length;) {
      if (i < old.length && j < fresh.length && old[i] === fresh[j].text) {
        run = null;
        i += 1;
        j += 1;
        continue;
      }
      run ||= left[left.push({ at: fresh[j]?.index ?? now.length, pieces: [], added: 0 }) - 1];
      if (j >= fresh.length || (i < old.length && most[i + 1][j] >= most[i][j + 1])) {
        run.pieces.push(old[i]);
        gone += Number(isWord(old[i]));
        i += 1;
      } else {
        if (isWord(fresh[j].text)) {
          state[fresh[j].index].is = "new";
          run.added += 1;
          changed += 1;
        }
        j += 1;
      }
    }
    const count = (list) => list.filter(isWord).length || 1;
    if (changed / count(now) > 0.5 && gone / count(old) > 0.25) return { reworded: true, pieces: [{ text: after, is: "" }] };
    // the spaces and signs between two marked words belong to them
    state.forEach((piece, index) => {
      if (piece.is || isWord(piece.text)) return;
      let next = index + 1;
      while (next < state.length && !isWord(state[next].text)) next += 1;
      if (state[index - 1]?.is && state[next]?.is) piece.is = "new";
    });
    const glue = letters ? "" : " ";
    left.filter((part) => !part.added && part.pieces.filter(isWord).length >= (letters ? 6 : 3) && part.pieces.some((piece) => /[.!?。！？]/u.test(piece))).reverse()
      .forEach((part) => state.splice(part.at, 0, { text: `${part.pieces.join(glue).replace(/ (?=[.,;:!?\])])/gu, "").replace(/([[(]) /gu, "$1")}${glue}`, is: "gone" }));
    const pieces = state.reduce((list, piece) => {
      const last = list[list.length - 1];
      if (last && last.is === piece.is) last.text += piece.text;
      else list.push({ ...piece });
      return list;
    }, []);
    return { reworded: false, pieces };
  }

  // The skill's text; for an enhanced one with what changes in color.
  const plainText = (skill) => word(skill?.description || "");
  function textOf(a, skill, enhanced) {
    if (!enhanced) return plainText(skill);
    return changes(plainText(a.core), plainText(skill)).pieces
      .map(({ text, is }) => (is === "new" ? h`<mark class="tck-new">${text}</mark>` : is === "gone" ? h`<del class="tck-gone">${text}</del>` : text));
  }
  // An enhanced one that costs no EP any more (Nimbi Burst): the game leaves a cost of 0 out, here it is said.
  const isFree = (a, skill, enhanced) => enhanced && Number(a.core.ep_cost) > 0 && !Number(skill.ep_cost) && !skill.cost_text;
  // "Might 75 · EP 10 · 12s", those that differ from the normal version in color.
  function factsOf(a, skill, enhanced) {
    const normal = new Set(enhanced ? C.facts(C.raised(a, a.core)) : []);
    const own = new Set(C.facts(skill));
    const list = C.facts(C.raised(a, skill));
    if (isFree(a, skill, enhanced)) list.splice(Number(T().panelNumbers(skill)[0]?.key === "might"), 0, tx("team.ep_ep_cost", "EP {ep_cost}", { ep_cost: 0 }));
    return list.map((text) => h`<span class="tc-fact ${enhanced && !normal.has(text) ? "tck-new" : !enhanced && !own.has(text) && "tc-up"}">${text}</span>`);
  }
  // Egg Heist: what the skill has without talents, gear and held item, and what raises it.
  function raisedLine(a, skill) {
    const list = C.raisedBy(a, skill);
    const [might] = T().panelNumbers(skill);
    return list.length > 0 && h`<p class="tck-raised"><span>${might?.key === "might" ? tx("columns.raised_from", "Might {n}, raised by:", { n: might.value }) : tx("columns.raised", "Raised by:")}</span>${list.map(({ name, value }) => h`<span class="tc-tag">${name} <b class="tc-up">+${T().formatNumber(Math.round(value * 1000) / 10)}%</b></span>`)}</p>`;
  }

  // Wherever the Core skill is shown its enhanced version can be switched on; three species have none.
  function enhancedSwitch(a, { short = false } = {}) {
    if (!a.core || !T().coreUpgrade(a.form)) return null;
    if (a.isFixed) return h`<p class="tck-up tc-note">${tx("columns.enhanced_not_here", "With the game's fixed build the Core skill is always the normal one.")}</p>`;
    const { skill, enhanced } = coreOf(a);
    const { reworded, pieces } = changes(plainText(a.core), plainText(skill));
    const about = !enhanced || (!reworded && !pieces.some(({ is }) => is)) ? howEnhanced(a)
      : reworded ? tx("columns.enhanced_reworded", "The game words this version differently, so nothing is colored.")
        : tx("columns.enhanced_colored", "Colored: where the text differs");
    return h`<div class="tck-up"><button type="button" class="tc-switch" role="switch" aria-checked="${String(enhanced)}" data-do="tckEnhanced" data-slot="${a.slot}"><i></i><span>${tx("team.enhanced", "Enhanced")}</span></button>${!short && h`<small>${enhanced && isTwin(a) ? [howEnhanced(a), " ", about] : about}</small>`}</div>`;
  }
  // Worded anew as a whole, nothing is colored: then the normal text stands below, to compare.
  const normalText = (a, skill, enhanced) => enhanced && changes(plainText(a.core), plainText(skill)).reworded
    && h`<p class="tc-note tck-normal">${tx("columns.normal_version", "Normal version: {text}", { text: plainText(a.core) })}</p>`;
  const howEnhanced = (a) => (isTwin(a) ? tx("columns.enhanced_twin", "The game lists both versions of this Aniimo's Core skill.")
    : tx("team.enhanced_with_a_prismatic_stone_also", "Enhanced with a Prismatic Stone. Also adds to CP: +5% on the level part and +20."));
  function contractNote(a) {
    const contract = T().data.held_item_contract;
    if (!contract || !T().coreUpgrade(a.form) || isTwin(a) || a.isFixed) return null;
    const item = window.AniipediaI18n?.translateUid?.(contract.name.uid, contract.name.text) ?? contract.name.text;
    return h`<p class="tc-note">${tx("team.contract_note", "A Legendary held item at level {level} can also do it: a contract for {count} {item} enhances the Core skill of every Aniimo of that kind that wears the item.", { level: contract.level, count: contract.count, item })}</p>`;
  }

  // ---- Skills --------------------------------------------------------------------------------

  const coreNote = () => tx("columns.core_takes_place", "The Core skill takes one of the two places. Left out, it can't be used.");
  // The forms that learn a skill this one doesn't.
  const learners = (skill) => [...new Set(skill.unlock_forms.map((id) => word(T().entryForForm(id)?.form_label || C.nameOf(id))))].join(", ");

  function skillRows(a, place, { fold = false } = {}) {
    const all = T().skillsOf(a.form, "skill").filter((skill) => !skill.core);
    const isLocked = (skill) => C.isLocked(skill, a.id);
    const list = [...(a.core ? [a.core] : []), ...all.filter((skill) => !isLocked(skill)), ...all.filter(isLocked)];
    const used = T().skillPlaces(a.member, a.form);
    return list.map((base) => {
      const isCore = base === a.core;
      const { skill, enhanced } = isCore ? coreOf(a) : { skill: base, enhanced: false };
      const at = used.indexOf(base);
      const off = isLocked(base) && at < 0;
      const key = `skill-${base.id}`;
      return row({
        key, fold, isOn: at === place, isOff: off,
        act: !off && { do: "tckSkill", slot: a.slot, place, id: base.id },
        picture: C.skillPicture(skill, enhanced), name: skill.name,
        tags: isCore && h`<span class="tc-kind is-core">${tx("common.core", "Core")}</span>`,
        facts: factsOf(a, skill, enhanced),
        side: at >= 0 && h`<span class="tck-used ${at === place && "is-here"}">${tx("columns.skill_n", "Skill {n}", { n: at + 1 })}</span>`,
        text: textOf(a, skill, enhanced), plain: plainText(skill),
        always: isCore && [enhancedSwitch(a, { short: fold && !seen.open.has(key) }), (!fold || seen.open.has(key)) && normalText(a, skill, enhanced)],
        more: h`<div class="tck-more">${isLocked(base) && h`<small>${tx("columns.learned_by", "Only learned by: {forms}", { forms: learners(base) })}</small>`}${howLink(a.slot, base.id)}</div>`,
      });
    });
  }
  const leaveEmpty = (a, place) => T().skillPlaces(a.member, a.form)[place]
    && h`<button type="button" class="tc-link tck-empty" data-do="tckSkill" data-slot="${a.slot}" data-place="${place}" data-id="">${tx("columns.leave_empty", "Leave this place empty")}</button>`;

  sheets.skill = ({ slot, place }) => {
    const a = C.at(slot);
    if (!a || C.isSupport(slot)) return null;
    fromTheTop(`skill ${slot} ${place}`);
    return {
      title: tx("columns.skill_for", "Skill {n} for {name}", { n: place + 1, name: a.name }),
      body: h`<div class="tck-list" data-i18n-skip>${a.core && h`<p class="tc-note">${coreNote()}</p>`}${skillRows(a, place)}${leaveEmpty(a, place)}</div>`,
      focus: ".tck-row.is-on .tck-pick",
    };
  };

  // ---- One skill or trait in full ------------------------------------------------------------

  const kindOf = (a, skill) => (skill === a.core ? tx("columns.core_skill", "Core skill") : skill.type === "ultimate" ? tx("common.ultimate", "Ultimate") : tx("common.skill", "Skill"));

  // Today's own piece with every effect, how long it lasts and when it counts. It is translated by the site.
  const howItWorks = (node) => node && h`<section class="tck-how" data-whole>${node}</section>`;

  sheets.about = ({ slot, id }) => {
    const a = C.at(slot);
    if (!a) return null;
    if (id === "trait") {
      const trait = a.form.traits?.[0];
      return trait && {
        title: trait.name,
        body: [h`<div class="tck-about" data-i18n-skip><div class="tck-line">${C.skillPicture(trait)}<span><strong>${C.traitLine(a, trait)}</strong><small>${tx("columns.comes_with", "Comes with the Aniimo")}</small></span></div>
          <p class="tck-whole">${word(trait.description)}</p></div>`,
        howItWorks(T().withStatsOf(slot, () => T().renderTraits(a.form, C.isSupport(slot))))],
      };
    }
    const base = T().skillFor(a.form, id);
    if (!base) return null;
    const isCore = base === a.core;
    const { skill, enhanced } = isCore ? coreOf(a) : { skill: base, enhanced: false };
    const normal = new Set(enhanced ? T().panelNumbers(C.raised(a, base)).map((entry) => entry.value) : []);
    const own = new Set(T().panelNumbers(skill).map((entry) => entry.value));
    const numbers = T().panelNumbers(C.raised(a, skill));
    if (isFree(a, skill, enhanced)) numbers.splice(Number(numbers[0]?.key === "might"), 0, { ...T().panelNumbers(base).find(({ key }) => key === "cost"), value: "0" });
    // Today's piece without what stands above it already. The enhanced version is told as it is, not as a list of changes.
    const shown = { ...skill, core: false, unlock_forms: [], description: skill.scaling?.length ? skill.description : "", upgrade: enhanced ? null : base.upgrade };
    const isGift = base.type === "ultimate" || (isCore && C.isSupport(slot));
    return {
      title: skill.name,
      body: [h`<div class="tck-about" data-i18n-skip><div class="tck-line">${C.skillPicture(skill, enhanced)}<span><strong>${kindOf(a, base)}</strong>${isGift && h`<small>${tx("columns.comes_with", "Comes with the Aniimo")}</small>`}</span>${isCore && C.reachTag(base)}</div>
        <dl class="tck-numbers">${numbers.map((entry) => h`<div><dt>${entry.label}</dt><dd class="${enhanced && !normal.has(entry.value) ? "tck-new" : !enhanced && !own.has(entry.value) && "tc-up"}">${entry.value}</dd></div>`)}</dl>${raisedLine(a, skill)}
        ${skill.tags?.length > 0 && h`<div class="tck-tags">${skill.tags.map((tag) => h`<span class="tc-tag">${word(tag)}</span>`)}</div>`}
        ${isCore && enhancedSwitch(a)}<p class="tck-whole">${textOf(a, skill, enhanced)}</p>${isCore && [normalText(a, skill, enhanced), contractNote(a)]}
        ${C.isLocked(base, a.id) && h`<p class="tc-note">${tx("columns.learned_by", "Only learned by: {forms}", { forms: learners(base) })}</p>`}</div>`,
      howItWorks(T().withStatsOf(slot, () => T().renderSkillCard(shown, kindOf(a, base), a.id)))],
    };
  };

  // ---- Held items ----------------------------------------------------------------------------

  const itemOf = (id) => T().data.held_item_catalog[id];
  const topLevel = (item) => Items().maxLevel(T().data, item.quality);
  // Invisible marks in the names, accents and apostrophes (’, ' or none) don't matter in a search.
  const plain = (text) => String(text ?? "").replace(/[\u2060\u200b-\u200d\ufeff\u00ad'’‘`´]/gu, "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

  // What the item does, in the game's words: its effect, then what comes on top at level 10 and 15.
  function effectsOf(item) {
    const text = (effect) => window.AniilogsHoloSim.gameText(T().data.held_item_texts || {}, effect);
    return [
      ...(item.core_buffs || []).map((effect) => ({ level: 0, text: text(effect) })),
      ...(item.tiers || []).flatMap((tier) => tier.buffs.map((effect) => ({ level: tier.level, text: text(effect) }))),
    ].filter((effect) => effect.text);
  }
  function statsOf(item, level) {
    const more = T().data.held_item_levels?.[level]?.enhance_ratio || 0;
    return item.stats.map((stat) => `${word(stat.label)} +${(Math.round(stat.value * (1 + more) * 1000) / 10).toLocaleString(window.AniipediaI18n?.intlLocale)}%`);
  }

  // What an item is found by, worked out once for the data the page has.
  let found = { data: null, texts: new Map() };
  function searchText(id, item) {
    if (found.data !== T().data) found = { data: T().data, texts: new Map() };
    if (!found.texts.has(id)) {
      found.texts.set(id, plain([item.name, item.name_en, item.quality_label, word(item.quality_label),
        ...item.stats.flatMap((stat) => [stat.label, word(stat.label)]), ...effectsOf(item).map((effect) => effect.text)].join(" ")));
    }
    return found.texts.get(id);
  }
  const fits = (id, item) => {
    const parts = window.AniilogsSearch.parts(seen.query);
    return window.AniilogsSearch.any(parts, (part) => plain(part).split(/\s+/u).filter(Boolean).every((one) => searchText(id, item).includes(one)));
  };

  // The list as it was opened: the held one first, then by quality with the suggested ones on top.
  function itemList(a) {
    const of = `${C.teamId()} ${a.slot} ${a.id}`;
    if (seen.of !== of) Object.assign(seen, { of, first: a.item?.itemId || "" });
    return Items().listItems(T().data, a.id, { legendaryOnly: Items().legendaryOnly(), keepId: a.item?.itemId || "" })
      .filter(({ id, item }) => fits(id, item))
      .sort((left, right) => Number(right.id === seen.first) - Number(left.id === seen.first) || right.item.quality - left.item.quality
        || Number(right.recommended) - Number(left.recommended) || plain(left.item.name).localeCompare(plain(right.item.name)));
  }

  function itemTools(a) {
    const item = a.item && itemOf(a.item.itemId);
    const top = item ? topLevel(item) : 0;
    const step = (by) => h`<button type="button" class="tc-btn tck-step" data-do="tckLevel" data-hold data-slot="${a.slot}" data-level="${(a.item?.level || 0) + by}" aria-disabled="${String(!item || a.item.level + by < 0 || a.item.level + by > top)}" aria-label="${by < 0 ? tx("columns.one_level_less", "One level less") : tx("columns.one_level_more", "One level more")}">${by < 0 ? "−" : "+"}</button>`;
    return h`<div class="tck-tools" data-i18n-skip>
      <input type="search" class="tc-search tck-search" data-own="placeholder title" value="${seen.query}" placeholder="${C.layout() === "phone" ? tx("common.search", "Search") : tx("columns.item_search_hint", "Name, stat or effect")}" aria-label="${tx("columns.item_search_label", "Search items. Several searches: put ; between them")}" autocomplete="off" enterkeyhint="search"/>
      <button type="button" class="tc-switch" role="switch" aria-checked="${String(Items().legendaryOnly())}" data-do="tckLegendary"><i></i><span>${tx("team.legendary_only", "Legendary only")}</span></button>
      <div class="tck-level" role="group" aria-label="${tx("common.held_item_level", "Held item level")}"><span class="tck-level-name">${tx("columns.item_level_short", "Item level")}</span>
        <span class="tc-set">${[0, 5, 10, 15].filter((level) => !item || level <= top).map((level) => h`<button type="button" class="${a.item?.level === level && "is-on"}" data-do="tckLevel" data-slot="${a.slot}" data-level="${level}" aria-disabled="${String(!item)}" aria-pressed="${String(a.item?.level === level)}">${level}</button>`)}</span>
        <span class="tck-steps">${step(-1)}<b>${item ? tx("common.lv_level_2", "Lv {level}", { level: a.item.level }) : "–"}</b>${step(1)}</span></div></div>`;
  }

  // The switch for effects that only count after something happens, with what there is to know about them.
  function triggerSwitch(a) {
    const rows = window.AniilogsHoloSim.heldTriggers(T().data, a.item);
    if (!rows.length) return null;
    const differs = rows.flatMap((effect) => effect.triggered).filter((effect) => effect.text_differs);
    const percent = (value) => `${(Math.round(value * 10000) / 100).toLocaleString(window.AniipediaI18n?.intlLocale)}%`;
    return h`<div class="tck-up is-trigger"><button type="button" class="tc-switch" role="switch" aria-checked="${String(a.item.timed === true)}" data-do="tckTimed" data-slot="${a.slot}"><i></i><span>${tx("team.holo_timed", "Count effects that need a trigger too, at full stacks")}</span></button>
      ${differs.map((effect) => h`<small>${tx("team.holo_counted_as", "Counted as {value}: that is what the game's data adds, not what its text says.", { value: percent(effect.value) })}</small>`)}
      ${rows.some((effect) => effect.support_slot) && h`<small>${tx("team.held_support_slot", "“Support Aniimo” here means one in a support slot, which only comes in for its core skill. Aniimo with the Support role do get this effect.")}</small>`}</div>`;
  }

  function itemRows(a) {
    const suggested = Items().defaultFor(T().data, T().aniilog, a.id);
    const isOwn = a.member.heldItem !== undefined;
    const list = itemList(a);
    const level = (n) => tx("common.lv_level_2", "Lv {level}", { level: n });
    const chip = (name, isOn, text) => h`<button type="button" class="tc-chip" data-do="${name}" data-slot="${a.slot}" aria-pressed="${String(isOn)}"><span>${text}</span></button>`;
    return h`<div class="tck-list" data-i18n-skip>
      ${a.isFixed && h`<p class="tc-note">${tx("columns.item_fixed", "In this mode only the item's effects count, not its stats.")}</p>`}
      <div class="tck-chips">${isOwn && suggested && suggested.itemId !== a.item?.itemId && chip("tckSuggested", false, tx("columns.suggested_item", "Suggested: {item}", { item: itemOf(suggested.itemId).name }))}${chip("tckNoItem", !a.item, tx("team.no_held_item", "No held item"))}</div>
      ${list.map(({ id, item, recommended }) => {
        const isOn = id === a.item?.itemId;
        const at = isOn ? a.item.level : topLevel(item);
        const effects = effectsOf(item);
        return row({
          key: `item-${id}`, fold: true, isOn, act: { do: "tckItem", slot: a.slot, id }, picture: C.itemPicture(item), name: item.name,
          tags: h`<span class="tck-quality is-q${item.quality}">${word(item.quality_label)}</span>`,
          facts: [level(at), ...statsOf(item, at)].map((text) => h`<span class="tc-fact">${text}</span>`),
          side: [isOn && h`<span class="tck-used is-here">${tx("columns.held", "Held")}</span>`, recommended && h`<span class="tck-used">${tx("columns.suggested", "Suggested")}</span>`].filter(Boolean),
          text: effects.map((effect) => h`<span class="tck-effect ${isOn && effect.level > at && "is-later"}">${effect.level > 0 && h`<b>${level(effect.level)}</b>`}${effect.level > 0 && " "}${effect.text} </span>`),
          plain: effects.map((effect) => effect.text).join(" "),
          always: isOn && triggerSwitch(a),
        });
      })}
      ${!list.length && h`<p class="tc-note">${tx("columns.no_item_fits", "No item fits.")}</p>`}</div>`;
  }

  sheets.item = ({ slot }) => {
    const a = C.at(slot);
    if (!a) return null;
    fromTheTop(`item ${slot} ${seen.query} ${Items().legendaryOnly()}`);
    return { className: "tck-items", title: tx("columns.item_for", "Held item for {name}", { name: a.name }), sub: itemTools(a), body: itemRows(a), focus: ".tck-search" };
  };

  // Another list starts at its top, or as far down as its chosen skill needs; the same list stays where it was scrolled to.
  // Back from "How it works" it is where it was.
  const bodyNow = () => document.querySelector(".tc-sheet[open] .tc-sheet-body");
  function fromTheTop(place) {
    const { back } = seen;
    seen.back = null;
    if (back?.place === place) {
      queueMicrotask(() => {
        bodyNow()?.scrollTo(0, back.top);
        bodyNow()?.querySelector(`.tck-how-link[data-id="${back.id}"]`)?.focus({ preventScroll: true });
      });
      return;
    }
    if (seen.place === place) return;
    seen.place = place;
    queueMicrotask(() => {
      const list = bodyNow();
      list?.scrollTo(0, 0);
      list?.querySelector('.tck-row.is-on:has(> [data-do="tckSkill"])')?.scrollIntoView({ block: "nearest" });
    });
  }

  // ---- Everything it uses, in one sheet (phone and small window) -------------------------------

  const partOf = (slot, part) => (C.isSupport(slot) && part < PARTS.item ? 0 : part);

  function partTabs(a, part) {
    const tab = (id, picture, label, name) => h`<button type="button" class="tc-chip tck-part" data-do="tckPart" data-part="${id}" aria-pressed="${String(part === id)}" aria-label="${`${label}: ${name || tx("common.none", "None")}`}">${picture || h`<i class="tc-nothing"></i>`}<span>${label}</span></button>`;
    const core = a.core && coreOf(a);
    const item = a.item && itemOf(a.item.itemId);
    const list = [];
    if (C.isSupport(a.slot)) list.push(tab(0, core && C.skillPicture(core.skill, core.enhanced), tx("columns.core_and_trait", "Core skill and trait"), core?.skill.name));
    else {
      T().skillPlaces(a.member, a.form).forEach((skill, place) => {
        const now = skill && skill === a.core ? core : { skill, enhanced: false };
        list.push(tab(place, now.skill && C.skillPicture(now.skill, now.enhanced), tx("columns.skill_n", "Skill {n}", { n: place + 1 }), now.skill?.name));
      });
      const ultimate = T().skillsOf(a.form, "ultimate")[0];
      list.push(tab(PARTS.gifts, C.skillPicture(ultimate || a.form.traits?.[0]), tx("columns.ultimate_and_trait", "Ultimate and trait"), [ultimate?.name, a.form.traits?.[0]?.name].filter(Boolean).join(", ")));
    }
    list.push(tab(PARTS.item, item && C.itemPicture(item), tx("common.item", "Item"), item?.name));
    return h`<div class="tck-parts" role="group" data-i18n-skip>${list}</div>`;
  }

  // What comes with the Aniimo: its Ultimate and its trait; for a support its Core skill and its trait.
  function gifts(a) {
    const card = (key, id, skill, enhanced, kind, { tag, more } = {}) => h`<div class="tck-row is-still" data-key="${key}"><div class="tck-pick">${C.skillPicture(skill, enhanced)}<span class="tck-top"><span class="tck-name"><strong>${skill.name}</strong>${tag}</span><small class="tck-facts tc-dotted">${kind && h`<span class="tc-fact">${kind}</span>`}${id !== "trait" && factsOf(a, skill, enhanced)}</small></span></div>
      <div class="tck-text">${textOf(a, skill, enhanced)}</div>${more}<div class="tck-more">${howLink(a.slot, id)}</div></div>`;
    const support = C.isSupport(a.slot);
    const ultimate = T().skillsOf(a.form, "ultimate")[0];
    const trait = a.form.traits?.[0];
    const core = a.core && coreOf(a);
    return h`<div class="tck-list" data-i18n-skip>
      ${support && (core ? card("core", a.core.id, core.skill, core.enhanced, null, { tag: C.reachTag(a.core), more: [enhancedSwitch(a), normalText(a, core.skill, core.enhanced), contractNote(a)] })
        : h`<p class="tc-warn">${tx("columns.support_without_core", "{name} has no Core skill. As a support it can do nothing, and the game doesn't show its icon. Choose another one.", { name: a.name })}</p>`)}
      ${!support && (ultimate ? card("ultimate", ultimate.id, ultimate, false, tx("common.ultimate", "Ultimate")) : h`<p class="tc-note">${tx("columns.name_no_ultimate", "{name} has no Ultimate.", { name: a.name })}</p>`)}
      ${trait && card("trait", "trait", trait, false, C.traitLine(a, trait))}
      <p class="tc-note">${tx("columns.cant_be_changed", "What comes with the Aniimo can't be changed.")}</p></div>`;
  }

  sheets.loadout = ({ slot, part: wanted = 0 }) => {
    const a = C.at(slot);
    if (!a) return null;
    const part = partOf(slot, Number(wanted));
    fromTheTop(`loadout ${slot} ${part} ${part === PARTS.item && `${seen.query} ${Items().legendaryOnly()}`}`);
    const body = part === PARTS.item ? itemRows(a)
      : part === PARTS.gifts || C.isSupport(slot) ? gifts(a)
        : h`<div class="tck-list" data-i18n-skip>${skillRows(a, part, { fold: true })}${a.core && h`<p class="tc-note">${coreNote()}</p>`}${leaveEmpty(a, part)}</div>`;
    return { head: C.whoHead(slot), sub: [partTabs(a, part), part === PARTS.item && itemTools(a)], body, className: "tck-loadout" };
  };

  // ---- The rest of the training ----------------------------------------------------------------

  const card = (title, inside, className = "") => h`<section class="tck-card ${className}" data-i18n-skip><h3>${title}</h3>${inside}</section>`;
  const toggle = (name, slot, id, isOn, text, note) => h`<div class="tck-toggle"><button type="button" class="tc-switch" role="switch" aria-checked="${String(isOn)}" data-do="${name}" data-slot="${slot}" data-id="${id}"><i></i><span>${text}</span></button>${note && h`<small>${note}</small>`}</div>`;

  function starUp(a) {
    const steps = Object.keys(T().data.star_up?.[a.star] || {}).map(Number).sort((left, right) => left - right);
    const now = a.options.starUp?.level || 0;
    return card(tx("common.star_up", "Star-Up"), [
      h`<div class="tck-field"><span class="tc-stages">${C.stageButtons(a)}</span><b>${a.star ? tx("common.stage_value", "Stage {value}", { value: a.star }) : tx("common.none", "None")}</b></div>`,
      h`<div class="tck-field"><span>${tx("columns.level_in_stage", "Level in this stage")}</span>${steps.length > 1 ? h`<span class="tc-set">${steps.map((level) => h`<button type="button" class="${level === now && "is-on"}" data-do="tckStarLevel" data-slot="${a.slot}" data-level="${level}" aria-pressed="${String(level === now)}">${level}</button>`)}</span>` : h`<small>${tx("columns.star_up_first", "Choose a stage first.")}</small>`}</div>`,
    ]);
  }

  // The other forms of its species, as the AniiLogs lists them.
  const formsOf = (a) => T().aniilog.entries.filter((entry) => a.entry.base_id && entry.base_id === a.entry.base_id && T().data.forms[entry.form_id]);

  function collection(a) {
    const most = Math.max(1, T().aniilog.entries.filter((entry) => a.entry.base_id && entry.base_id === a.entry.base_id).length);
    const own = new Set((a.member.formResearch || []).map(String));
    const counter = (key, least, label, note) => {
      const now = Math.max(least, Math.min(most, Number(a.member[key]) || least));
      const step = (by, text) => h`<button type="button" class="tc-btn tck-step" data-do="tckCaught" data-slot="${a.slot}" data-id="${key}" data-value="${now + by}" aria-disabled="${String(now + by < least || now + by > most)}" aria-label="${text}">${by < 0 ? "−" : "+"}</button>`;
      return h`<div class="tck-count"><span>${label}<small>${note}</small></span><span class="tck-steps">${step(-1, tx("columns.name_one_less", "{name}: one less", { name: label }))}<b>${now}</b>${step(1, tx("columns.name_one_more", "{name}: one more", { name: label }))}</span></div>`;
    };
    const amount = (research) => (Math.abs(research.value) < 1 ? `${Math.round(research.value * 1000) / 10}%` : String(research.value));
    return card(tx("columns.quality_and_collection", "Quality and collection"), [
      toggle("tckPerfect", a.slot, "", Boolean(a.member.perfect), tx("team.perfect_quality", "Perfect quality"), tx("columns.perfect_note", "Adds the extra species points of a Perfect one. Seen on one real card, not found in the game's code.")),
      (a.form.form_research || []).map((research) => toggle("tckResearch", a.slot, research.form_id, own.has(String(research.form_id)),
        tx("team.value_researched_label_percent", "{value} researched ({label} +{percent})", { value: word(research.form_label || "Form"), label: word(research.label), percent: amount(research) }))),
      a.form.form_research?.length > 0 && h`<small>${tx("team.form_research_bonus_once_this_form", "Form Research Bonus: once this form is researched, every form of this Aniimo gets the bonus.")}</small>`,
      counter("formsCaught", 1, tx("team.forms_caught", "Forms caught"), tx("columns.forms_caught_note", "CP only: +5 for each after the first")),
      counter("prismanaCaught", 0, tx("team.prismana_caught", "Prismana caught"), tx("columns.prismana_caught_note", "CP only: +5 for each")),
    ]);
  }

  // Where each stat comes from: the species, the level and the potential, then every bonus by its name.
  function origins(a) {
    const totals = window.AniilogsDamage.statTotals(T().data, T().aniilog, a.id, a.options);
    if (!totals) return null;
    const alias = window.AniilogsDamage.STAT_ALIASES || {};
    const species = Object.fromEntries((a.entry.stats || []).map((entry) => [alias[entry.label] || entry.label, entry.value]));
    const signed = (key, value) => `${value < 0 ? "−" : "+"}${/_p$/u.test(key) ? `${T().formatNumber(Math.abs(value) * 100)}%` : T().formatNumber(Math.abs(value))}`;
    // One entry for each source: "Star-Up 5 +640, +2%". The item's name is in the player's language already.
    const sources = (stat) => {
      const list = new Map();
      (totals.bonus[stat]?.sources || []).forEach(({ source, key, value }) => {
        const [, kind, own] = /^(Held item|Personality): (.*)$/u.exec(source) || [];
        const name = kind === "Held item" ? own : word(own || source);
        list.set(name, [...(list.get(name) || []), signed(key, value)]);
      });
      return [...list].map(([name, values]) => `${name} ${values.join(", ")}`);
    };
    const bonuses = window.AniilogsHoloSim?.buildBonuses?.(totals);
    return card(tx("columns.where_from", "Where the stats come from"), [
      h`<div class="tck-origins">${C.STATS.map(([stat]) => {
        const points = totals.potential[stat];
        const extra = points.star_up + points.held_items + points.other;
        return h`<div>${C.statIcon(stat)}<strong>${word(stat)}</strong><b>${C.num(totals.total[stat])}</b>
          <small><span>${tx("columns.from_species", "Species {n}", { n: species[stat] ?? "–" })}</span><span>${tx("columns.from_level", "Level {level}, potential {potential}: {value}", { level: totals.level, potential: extra ? `${points.own} + ${extra}` : points.own, value: C.num(totals.base[stat]) })}</span>${[...sources(stat), ...C.outsideLines(a, stat, "item")].map((text) => h`<span>${text}</span>`)}</small></div>`;
      })}</div>`,
      h`<p class="tc-note">${tx("columns.extra_potential", "After the +: extra potential from Star-Up and the item. It can go past 20.")}</p>`,
      bonuses && h`<div data-whole>${bonuses}</div>`,
      !a.isFixed && Number(T().data.pathfinder_levels?.free_up_to) < a.level && h`<p class="tc-note">${tx("team.pathfinder_level", "Training an Aniimo to this level takes Pathfinder Level {level}.", { level: a.level })}</p>`,
    ]);
  }

  // The eight letters with what each one does in battle; one of a pair, or none.
  function letters(a) {
    const traits = T().data.personality?.traits || [];
    return card(tx("team.personality", "Personality"), h`<div class="tck-letters">${T().PERSONALITY_PAIRS.flat().map((letter) => {
      const trait = traits.find((entry) => entry.letter === letter);
      const isOn = a.letters.includes(letter);
      return h`<button type="button" class="${C.tint(letter)} ${isOn && "is-on"}" data-do="letter" data-slot="${a.slot}" data-letter="${letter}" aria-pressed="${String(isOn)}"><b>${letter}</b><span><strong>${word(trait?.name || "")}</strong><small>${word(trait?.battle || "").replace(/(\d) %/gu, "$1\u00a0%")}</small></span></button>`;
    })}</div>`);
  }

  function forms(a) {
    const list = formsOf(a);
    if (list.length < 2) return null;
    return card(tx("columns.form_keeps_build", "Form (the build stays)"), h`<div class="tck-forms">${list.map((entry) => {
      const isOn = String(entry.form_id) === a.id;
      return h`<button type="button" class="${isOn && "is-on"}" data-key="form-${entry.form_id}" data-do="tckForm" data-slot="${a.slot}" data-id="${entry.form_id}" aria-pressed="${String(isOn)}">${C.figure(entry.form_id, { size: "small" })}<span>${word(entry.form_label)}</span>${C.signs({ elements: entry.elements })}</button>`;
    })}</div>`);
  }

  // Today's piece without the picks by element, which are about the team (tab "Partners"), and without the note about its
  // items: that tells about tabs this page doesn't have.
  function gameNotes(a) {
    const piece = T().renderRecommended(a.member, a.form, a.entry);
    piece.querySelector(".team-element-picks")?.remove();
    piece.firstElementChild?.querySelector(".team-data-note")?.remove();
    return piece;
  }

  // Where the game's tables have no fixed build (Soleon, Fennelun): its own build counts there too.
  const noFixed = (a) => T().MODES.find((mode) => mode.id === T().model.mode)?.rules
    && h`<p class="tck-up tc-note">${tx("team.no_fixed_build", "The game has no fixed build for {name}, so its own build counts.", { name: a.name })}</p>`;

  sheets.training = ({ slot }) => {
    const a = C.at(slot);
    if (!a) return null;
    return {
      title: tx("columns.training_of", "Training of {name}", { name: a.name }),
      className: "tck-training",
      body: [
        h`<div class="tck-columns"><div>${a.isFixed ? card(tx("columns.fixed_build", "Fixed build"), h`<p class="tc-note">${C.fixedText(a)}</p><p class="tc-note">${tx("columns.fixed_from_tables", "From the game's own tables, not compared with a real fight.")}</p>`) : [noFixed(a), starUp(a)]}${a.gender && card(tx("columns.gender", "Gender"), C.genderButtons(a))}${letters(a)}${a.isFixed ? forms(a) : collection(a)}</div><div>${origins(a)}${!a.isFixed && forms(a)}</div></div>`,
        h`<details class="tck-picks" data-own="open"><summary data-i18n-skip>${tx("columns.items_home_natures", "Suggested items, personality at home, natures")}</summary><div data-whole>${gameNotes(a)}</div></details>`,
      ],
    };
  };

  // ---- Presses -------------------------------------------------------------------------------

  const rowOf = (slot, name, place = null) => `.tc-column .tc-row[data-do="${name}"][data-slot="${slot}"]${place === null ? "" : `[data-place="${place}"]`}`;

  function open(name, params, options) {
    Object.assign(seen, { query: "", of: "", place: "", back: null });
    seen.open.clear();
    C.openSheet(name, params, options);
  }
  // On a computer the sheet of its own, else the one that has all of it, at the right part.
  function openPart(name, params, part) {
    if (!isSmall()) return open(name, params);
    if (isName("loadout")) return C.changeSheet({ slot: params.slot, part });
    return open("loadout", { slot: params.slot, part }, { over: Boolean(C.sheetNow()) });
  }
  // Something was chosen: on a computer the sheet has done its work, the loadout stays for the next part.
  function chosen(focus) {
    if (isName("loadout")) return;
    C.state.focus = focus;
    C.closeSheet();
  }
  // The item changes; a chosen one keeps its level where it can have it.
  const holdItem = (slot, held) => C.edit(slot, (build) => { build.heldItem = held; });

  Object.assign(actions, {
    skill: ({ slot, place }) => openPart("skill", { slot: Number(slot), place: Number(place) || 0 }, Number(place) || 0),
    item: ({ slot }) => openPart("item", { slot: Number(slot) }, PARTS.item),
    about: ({ slot, id }) => openPart("about", { slot: Number(slot), id: String(id) }, partOf(Number(slot), PARTS.gifts)),
    fullTraining: ({ slot }) => open("training", { slot: Number(slot) }, { over: Boolean(C.sheetNow()) }),

    tckHow: ({ slot, id }) => {
      seen.back = { place: seen.place, top: bodyNow()?.scrollTop || 0, id };
      C.openSheet("about", { slot: Number(slot), id: String(id) }, { over: true });
    },
    tckPart: ({ part }) => {
      Object.assign(seen, { query: "", of: "" });
      C.changeSheet({ part: Number(part) });
    },
    tckFold: ({ id }) => {
      if (!seen.open.delete(id)) seen.open.add(id);
      C.changeSheet({});
    },
    tckSkill: ({ slot, place, id }) => {
      C.setSkill(Number(slot), Number(place), id);
      chosen(rowOf(slot, "skill", place));
    },
    tckEnhanced: ({ slot }) => {
      const a = C.at(Number(slot));
      // its whole text opens, so that one sees what changes
      if (!a.member.coreUpgraded) seen.open.add(`skill-${a.core.id}`);
      C.edit(a.slot, (build) => {
        if (build.coreUpgraded) delete build.coreUpgraded;
        else build.coreUpgraded = true;
      });
    },
    tckItem: ({ slot, id }) => {
      const { item: had } = C.at(Number(slot));
      const top = topLevel(itemOf(id));
      const level = had && had.level < topLevel(itemOf(had.itemId)) ? Math.min(had.level, top) : top;
      if (had?.itemId !== id) holdItem(Number(slot), { itemId: id, level });
      chosen(rowOf(slot, "item"));
    },
    tckNoItem: ({ slot }) => {
      holdItem(Number(slot), null);
      chosen(rowOf(slot, "item"));
    },
    tckSuggested: ({ slot }) => {
      C.edit(Number(slot), (build) => { delete build.heldItem; });
      chosen(rowOf(slot, "item"));
    },
    tckLevel: ({ slot, level }) => {
      const { item } = C.at(Number(slot));
      if (item) holdItem(Number(slot), { ...item, level: Math.max(0, Math.min(topLevel(itemOf(item.itemId)), Number(level))) });
    },
    tckTimed: ({ slot }) => {
      const { timed, ...item } = C.at(Number(slot)).item;
      holdItem(Number(slot), timed ? item : { ...item, timed: true });
    },
    tckLegendary: () => {
      Items().setLegendaryOnly(!Items().legendaryOnly());
      C.changeSheet({});
    },
    tckStarLevel: ({ slot, level }) => C.edit(Number(slot), (build) => { build.starUp = { stage: build.starUp.stage, level: Number(level) }; }),
    tckPerfect: ({ slot }) => C.edit(Number(slot), (build) => {
      if (build.perfect) delete build.perfect;
      else build.perfect = true;
    }),
    tckResearch: ({ slot, id }) => C.edit(Number(slot), (build) => {
      const had = (build.formResearch || []).map(String);
      build.formResearch = had.includes(id) ? had.filter((other) => other !== id) : [...had, id];
    }),
    tckCaught: ({ slot, id, value }) => C.edit(Number(slot), (build) => { build[id] = Number(value); }),
    tckForm: ({ slot, id }) => C.changeForm(Number(slot), id),
  });

  // As in the choice of an Aniimo: Enter takes the first item found, the arrow goes down into the list.
  document.addEventListener("keydown", (event) => {
    if (event.isComposing || !["Enter", "ArrowDown"].includes(event.key) || !event.target.closest?.(".tc .tck-search")) return;
    const first = document.querySelector('.tc-sheet .tck-row [data-do="tckItem"]');
    event.preventDefault();
    if (event.key === "ArrowDown") first?.focus();
    else if (C.layout() === "phone") event.target.blur();   // the keyboard of the phone goes away
    else if (seen.query.trim()) first?.click();
  });
  document.addEventListener("input", (event) => {
    if (!event.target.closest?.(".tc .tck-search")) return;
    seen.query = event.target.value;
    C.changeSheet({});
  });
})();
