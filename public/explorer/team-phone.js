// The small table of a narrow window, and what a phone has in place of the wide page.
// Part of the Team Builder as columns: see team-columns.js.
//
// The whole team at once without scrolling: one column for each Aniimo, its picture (press: another one), its skills and
// its item (press: change them) and its numbers (press: train it). Everything that is changed opens in a sheet.
(() => {
  "use strict";

  const C = window.AniilogsTeamColumns;
  const T = () => window.AniilogsTeamParts;
  const { h, tx, actions, sheets, pieces } = C;

  // ---- The bar under the modes ---------------------------------------------------------------

  let showsRule = false; // the mode's rule under the bar, until the page is left

  pieces.phoneBar = () => h`<div class="tc-team tcm-bar" data-i18n-skip>
      <button type="button" class="tc-btn tc-teams" data-do="teams" aria-haspopup="dialog"><span>${C.team()?.name}</span><i aria-hidden="true">▾</i></button>
      <button type="button" class="tc-btn tcm-sign" data-do="phoneRule" aria-expanded="${String(showsRule)}" aria-controls="tcmRule" aria-label="${tx("columns.what_mode_asks", "Rules of this mode")}"><i aria-hidden="true">i</i></button>
      <button type="button" class="tc-btn tcm-sign" data-do="more" aria-haspopup="dialog" aria-label="${tx("common.more", "More")}">⋯</button>
    </div>${showsRule && h`<p class="tc-rule tcm-rule" id="tcmRule" data-i18n-skip>${C.mode().rule()}</p>`}`;
  actions.phoneRule = () => {
    showsRule = !showsRule;
    C.draw();
  };

  // ---- Names ---------------------------------------------------------------------------------

  const plain = (name) => String(name).replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/gu, "");

  // How wide a name is, in ems: the table makes the letters of a long one smaller, down to a size that is still read.
  const WIDE = /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/u;
  const MARK = /\p{M}/u;
  const ems = (name) => [...name].reduce((sum, letter) => sum + (WIDE.test(letter) ? 1 : MARK.test(letter) ? 0 : 0.62), 0).toFixed(2);

  // Where a long word may break when its column is too narrow even for the smallest letters: near its middle, between
  // two consonants, else after a vowel. Shown as a hyphen, and only when it breaks. Chinese, Japanese, Korean and Thai
  // names break anywhere.
  const VOWEL = /[aeiouyàáâãäåæèéêëìíîïòóôõöøùúûüýÿœаеёиоуыэюя]/u;
  const LETTER = /[\p{Script=Latin}\p{Script=Cyrillic}]/u;
  const TOGETHER = new Set(["ch", "sh", "th", "ck", "ph", "gh", "wh", "qu", "gr", "cl", "bl", "tr", "br", "cr", "dr", "fr", "pr", "fl", "gl", "pl"]);
  function softly(word) {
    const letters = [...word];
    if (letters.length < 8 || !letters.every((letter) => LETTER.test(letter))) return word;
    const low = letters.map((letter) => letter.toLowerCase());
    const vowel = (index) => VOWEL.test(low[index]);
    const middle = (fits) => low.map((_, index) => index).filter((index) => index > 2 && index < low.length - 2 && fits(index))
      .sort((left, right) => Math.abs(left - low.length / 2) - Math.abs(right - low.length / 2))[0];
    const at = middle((index) => !vowel(index - 1) && !vowel(index) && !TOGETHER.has(low[index - 1] + low[index]) && (vowel(index + 1) || vowel(index + 2)))
      ?? middle((index) => vowel(index - 1) && !vowel(index));
    return at === undefined ? word : `${letters.slice(0, at).join("")}\u00ad${letters.slice(at).join("")}`;
  }
  const breakable = (name) => plain(name).split(" ").map(softly).join(" ");
  // (its gender's sign stands right behind the last word)
  const longest = (name, hasSign) => Math.max(...plain(name).split(" ").map((word, index, words) => Number(ems(word)) + (hasSign && index === words.length - 1 ? 0.95 : 0)));

  // ---- The table -----------------------------------------------------------------------------

  // The place in as few letters as there is room for: "1", "Main", "Support 1", "Reserve". Where the word is too long,
  // it is cut and the number stays.
  function placeShort(slot) {
    const text = C.isDuel() ? C.placeName(slot) : !C.oneMain() ? (C.isReserve(slot) ? C.placeName(slot) : String(slot + 1)) : C.isSupport(slot) ? tx("columns.support_short", "Support {n}", { n: slot }) : tx("columns.main", "Main");
    const at = text.indexOf(String(slot));
    if (!C.isSupport(slot) || at < 1) return h`<span>${text}</span>`;
    return [h`<span>${text.slice(0, at).trimEnd()}</span>`, h`<b>${text.slice(at)}</b>`];
  }
  const cell = (slot, row) => `--i:${slot};--row:${row}`;

  function figureCell(a) {
    return h`<button type="button" class="tcm-figure" data-do="pick" data-slot="${a.slot}" style="${cell(a.slot, 1)};--el:${a.color}" aria-label="${tx("columns.place_change", "{place}: {name}. Change", { place: C.placeName(a.slot), name: a.name })}">
      <span class="tcm-place">${placeShort(a.slot)}</span><span class="tcm-art">${C.figure(a.id, { size: "small" })}</span>${C.signs(a.entry)}
      <strong style="--ems:${longest(a.name, a.gender)}">${breakable(a.name)}${a.gender && ["\u2060", C.genderMark(a, { press: false })]}</strong></button>`;
  }

  // What it uses, as pictures: two skills, the Ultimate, the item; a support has its Core skill and its item.
  function usedCell(a) {
    const { name, slot } = a;
    const part = (at, picture, label, sign = "") => h`<button type="button" data-do="${at.do}" data-slot="${slot}" data-place="${at.place}" data-id="${at.id}" aria-label="${label}">${picture || h`<i class="tc-nothing"></i>`}${sign && h`<em>${sign}</em>`}</button>`;
    const item = a.item && T().data.held_item_catalog[a.item.itemId];
    const support = C.isSupport(slot);
    const core = a.core && C.coreNow(a);
    const parts = [];
    if (support) {
      parts.push(core
        ? part({ do: "about", id: a.core.id }, C.skillPicture(core.skill, core.enhanced), tx("columns.has_core_skill", "{name}, Core skill: {skill}", { name, skill: core.skill.name }), tx("common.core", "Core"))
        : part({ do: "pick" }, null, tx("columns.has_no_core_skill", "{name} has no Core skill", { name }), tx("team.bonus_none", "None")));
    } else {
      T().skillPlaces(a.member, a.form).forEach((skill, place) => {
        const isCore = skill && skill === a.core;
        const shown = isCore ? core : { skill, enhanced: false };
        parts.push(part({ do: "skill", place }, skill && C.skillPicture(shown.skill, shown.enhanced),
          skill ? tx("columns.has_skill", "{name}, Skill {n}: {skill}", { name, n: place + 1, skill: shown.skill.name }) : tx("columns.has_free_skill", "{name}, Skill {n}: choose one", { name, n: place + 1 }),
          isCore && tx("common.core", "Core")));
      });
      const ultimate = T().skillsOf(a.form, "ultimate")[0];
      parts.push(part({ do: "about", id: ultimate ? ultimate.id : "trait" }, ultimate && C.skillPicture(ultimate),
        ultimate ? tx("columns.has_ultimate", "{name}, Ultimate: {skill}", { name, skill: ultimate.name }) : tx("columns.has_no_ultimate", "{name} has no Ultimate", { name })));
    }
    parts.push(part({ do: "item" }, item && C.itemPicture(item),
      item ? tx("columns.has_item", "{name}, held item: {item}", { name, item: item.name }) : tx("columns.has_no_item", "{name} has no held item", { name }),
      support && tx("common.item", "Item")));
    return h`<div class="tcm-used ${support && "is-support"}" style="${cell(slot, 2)};--el:${a.color}">${parts}</div>`;
  }

  const inOrder = (a) => C.STATS.map(([stat]) => a.bars.find((bar) => bar.stat === stat));

  function numbersCell(a) {
    const stats = inOrder(a).map((bar) => `${C.word(bar.stat)} ${C.num(bar.value)}`).join(", ");
    const label = tx("columns.training_now", "Training of {name}: level {level}, Star-Up {star}. {stats}", { name: a.name, level: a.level, star: a.star, stats: [a.letters.join(""), stats].filter(Boolean).join(", ") });
    const note = C.gameNoteOf(a);
    return h`<button type="button" class="tcm-numbers ${a.isFixed && "is-fixed"}" data-do="trainer" data-slot="${a.slot}" style="${cell(a.slot, 3)};--el:${a.color}" aria-label="${[label, note].filter(Boolean).join(". ")}">
      <span class="tcm-build"><b>${tx("common.lv_aniimolevel", "Lv {aniimoLevel}", { aniimoLevel: a.level })}</b>${note && h`<i class="tcm-check">!</i>`}<b>${C.starOf(a)}${a.star}</b></span>
      <span class="tcm-letters">${T().PERSONALITY_PAIRS.map((pair) => {
        const letter = pair.find((one) => a.letters.includes(one));
        return letter ? h`<b class="${`is-${C.tint(letter).slice(3)}`} tc-letter">${letter}</b>` : h`<b>·</b>`;
      })}</span>
      <span class="tcm-values">${inOrder(a).map((bar) => h`<span class="tcm-value">${C.statIcon(bar.stat)}<b class="${bar.plus > 0 && "tc-up"}">${C.num(bar.value)}</b>
        <i class="tcm-line" style="--a:${bar.start};--z:${bar.end};--x:${a.isFixed ? bar.true : bar.knob};--g:${bar.sum}"><u class="tcm-room"></u>${bar.plus > 0 && h`<u class="tcm-more"></u>`}<u class="tcm-now"></u><u class="tcm-base"></u></i></span>`)}</span></button>`;
  }

  const emptyCells = (slot, more) => {
    const text = C.isDuel() ? (slot ? tx("columns.choose_opponent", "Choose the opponent") : tx("columns.choose_yours", "Choose your Aniimo")) : C.isReserve(slot) ? tx("columns.add_reserve", "Add a reserve") : C.isSupport(slot) ? tx("columns.add_support", "Add a support") : tx("columns.add_aniimo", "Add an Aniimo");
    return [h`<button type="button" class="tcm-empty" data-do="pick" data-slot="${slot}" style="${cell(slot, 1)}" aria-label="${`${C.placeName(slot)}: ${text}`}"><b aria-hidden="true">+</b><span class="tcm-place">${placeShort(slot)}</span></button>`,
      ...(more ? [2, 3].map((row) => h`<i class="tcm-hollow" style="${cell(slot, row)}"></i>`) : [])];
  };

  pieces.cells = { figureCell, usedCell, numbersCell, emptyCells };
  pieces.table = () => {
    const slots = T().slotIndexes();
    const some = C.filled().length > 0;
    const caption = (row, text, note) => some && h`<p class="tcm-caption" style="--row:${row}"><span>${text}</span><small>${note}</small></p>`;
    return h`<section class="tcm-table ${slots.length > 4 && "is-five"}" style="--places:${slots.length}" aria-label="${tx("columns.the_team", "The team")}" data-i18n-skip>
      ${caption(1, tx("columns.skills_and_item", "Skills and held item"), tx("columns.tap_to_change", "Tap to change"))}
      ${caption(2, tx("columns.training_and_stats", "Training and stats"),
        C.filled().some((slot) => C.gameNoteOf(C.at(slot))) ? h`<b class="tcm-tells"><i class="tcm-check">!</i> ${tx("columns.tap_what_is_missing", "Not all from your game: tap")}</b>`
          : C.filled().some((slot) => C.at(slot).isRaised) ? h`<b class="tc-up">${tx("columns.outside_short", "Green: added from outside")}</b>` : tx("columns.full_bar", "Full bar: the most possible"))}
      ${slots.map((slot) => {
        const a = C.at(slot);
        return a ? [figureCell(a), usedCell(a), numbersCell(a)] : emptyCells(slot, some);
      })}</section>`;
  };

  // ---- Training, as a sheet ------------------------------------------------------------------

  const topLevel = () => Number(T().aniilog.stat_growth?.level_cap) || 70;
  const setLevel = (slot, level) => C.edit(slot, (build) => { build.level = Math.max(1, Math.min(topLevel(), level)); });

  actions.trainer = ({ slot }) => {
    C.touch(Number(slot));
    C.openSheet("trainer", { slot: Number(slot) });
  };
  // (a tap on − or + leaves the focus in the field on an iPhone, and a field somebody types in isn't written anew)
  const showLevel = (field, slot) => { if (field) field.value = C.at(slot).level; };
  actions.levelStep = ({ slot, by }) => {
    setLevel(Number(slot), C.at(Number(slot)).level + Number(by));
    showLevel(document.querySelector("#tcmLevel"), Number(slot));
  };

  function levelField(a) {
    if (T().model.mode === "eggheist") {
      return h`<div><span class="tc-field-name">${tx("common.level", "Level")}</span><span class="tcm-set-level"><b>${a.level}</b><small>${tx("columns.set_by", "set by {mode}", { mode: C.mode().name() })}</small></span></div>`;
    }
    const step = (by, label) => h`<button type="button" data-do="levelStep" data-hold data-slot="${a.slot}" data-by="${by}" aria-label="${label}" aria-disabled="${String(a.level === (by < 0 ? 1 : topLevel()))}">${by < 0 ? "−" : "+"}</button>`;
    return h`<div class="tcm-level"><label class="tc-field-name" for="tcmLevel">${tx("common.level", "Level")}</label>
      <span class="tcm-stepper">${step(-1, tx("columns.level_less", "One level less"))}<input id="tcmLevel" data-key="level-${a.slot}" type="text" inputmode="numeric" maxlength="${String(topLevel()).length}" autocomplete="off" value="${a.level}" data-type-level="${a.slot}"/>${step(1, tx("columns.level_more", "One level more"))}</span></div>`;
  }

  sheets.trainer = ({ slot }) => {
    const a = C.at(slot);
    if (!a) return null;
    return {
      className: "tcm-trainer",
      head: C.whoHead(slot),
      body: h`<div class="tcm-train" style="--el:${a.color}" data-i18n-skip>${C.gameNote(a)}
        <div class="tcm-build-rows">${a.isFixed ? h`<p class="tc-note tcm-fixed"><span>${C.fixedText(a)}</span><button type="button" class="tc-btn" data-do="fullTraining" data-slot="${a.slot}">${tx("common.more", "More")}</button></p>` : [levelField(a), C.starRow(a)]}${C.lettersRow(a)}</div>
        ${C.statBars(a)}${C.wordsLine("tc-words tcm-words")}</div>`,
    };
  };

  // A typed level counts at once; what is no level (nothing, 0, 99) is put right when the field is left.
  const levelOf = (event) => event.target.closest?.(".tc [data-type-level]");
  document.addEventListener("input", (event) => {
    const field = levelOf(event);
    const level = Number.parseInt(field?.value, 10);
    if (level > 0) setLevel(Number(field.dataset.typeLevel), level);
  });
  document.addEventListener("focusin", (event) => levelOf(event)?.select());
  document.addEventListener("focusout", (event) => {
    const field = levelOf(event);
    if (field && C.at(Number(field.dataset.typeLevel))) showLevel(field, Number(field.dataset.typeLevel));
  });
  document.addEventListener("keydown", (event) => {
    const field = levelOf(event);
    const by = { ArrowUp: 1, ArrowDown: -1, Enter: 0 }[event.key];
    if (!field || by === undefined) return;
    event.preventDefault();
    if (by) {
      const slot = Number(field.dataset.typeLevel);
      setLevel(slot, C.at(slot).level + by);
      showLevel(field, slot);
    } else field.blur();
  });

  // ---- The site's round button ---------------------------------------------------------------
  // It has the way to the top, the link and the card. At the top of the page all three are in sight or under ⋯, and there
  // it would cover the table's last numbers: it comes once the team's bar has been scrolled away.
  const root = document.documentElement;
  document.addEventListener("scroll", () => {
    const bar = document.querySelector(".tcm-bar");
    const away = Boolean(bar) && bar.getBoundingClientRect().bottom < 0;
    if (away !== root.hasAttribute("data-tcm-down")) root.toggleAttribute("data-tcm-down", away);
  }, { capture: true, passive: true });
})();
