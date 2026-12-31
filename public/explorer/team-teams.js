// Saved teams, the same team in another mode, import and export, the team card, PvP (sheets "teams", "copy", "import",
// "card", "more", "pvp"). Part of the Team Builder as columns: see team-columns.js. The teams themselves, the files, the
// links and the card's picture are made by team-builder.js.
(() => {
  "use strict";

  const C = window.AniilogsTeamColumns;
  const T = () => window.AniilogsTeamParts;
  const { h, tx, actions, sheets, pieces } = C;

  const SEARCH_FROM = 9;       // this many teams and more get a search box
  const DRAWING_EVERY = 2600;  // a message stays 2.8 seconds: while a card takes longer, it is said again

  const find = { text: "" };                      // what is typed in the search box of the teams
  const shots = { parties: [], busy: 0, note: "", mode: "", open: "", last: 0 };   // read from screenshots of the game
  const game = { loading: false, error: "", all: false };     // asking for the teams from the game
  let parties = [];            // the player's Battle Parties from aLogs: [{ gameUid, character, name, forms, cp }]
  let builds = new Map();      // the training of their own Aniimo from aLogs: character's UID -> [build] (own-aniimo.js)
  const runs = { teams: [], all: false };   // the last teams of their own runs, newest first
  const GAME_TEAMS = 6;        // of the teams from the game this many show at first
  const RUN_TEAMS = 3;         // and of the teams from runs this many
  const ASK_AGAIN = 60000;     // choosing an Aniimo asks for the own ones once a minute at most

  const modeOf = (id) => C.MODES.find((entry) => entry.id === id);
  const inTeam = (loadout) => loadout.model.members.slice(0, T().slotCount(loadout.model.mode)).filter((member) => T().formFor(member));
  const isFull = () => T().store.loadouts.length >= T().MAX_LOCAL_LOADOUTS;
  const fullNote = () => h`<p class="tc-note">${tx("columns.teams_full", "{n} teams are saved: that is the most. Delete one to make room.", { n: T().MAX_LOCAL_LOADOUTS })}</p>`;
  const small = (formId) => h`<span class="tct-face">${C.figure(formId, { size: "small" })}</span>`;
  const closeAll = () => C.closeSheet({ all: true });

  // ---- Saved teams -----------------------------------------------------------------------------

  const PENCIL = "M4 20l1-4L16.5 4.500a2.100 2.100 0 0 1 3 3L8 19zM14.500 6.500l3 3";
  const BIN = "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5";
  const sign = (path) => h`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;

  const spelled = (text) => String(text || "").toLocaleLowerCase();
  function fits(loadout) {
    const words = [loadout.name, ...inTeam(loadout).flatMap(({ formId }) => [C.nameOf(formId), T().entryForForm(formId)?.name_en])]
      .map(plain).join(" ");
    return window.AniilogsSearch.any(window.AniilogsSearch.parts(find.text), (part) => plain(part).split(/\s+/u).every((word) => words.includes(word)));
  }
  // The game's names can hold characters nobody sees.
  const plain = (text) => window.AniilogsSearch.plain?.(text) ?? spelled(text).replace(/[\u2060\u200B-\u200D\uFEFF\u00AD]/gu, "").replaceAll("’", "'");

  function teamRow(loadout, renamed) {
    const { id, name } = loadout;
    const open = id === C.teamId();
    if (id === renamed) {
      return h`<div class="tc-choice tct-team tct-renaming" data-key="rename-${id}" role="listitem"><input class="tc-search" data-tct="name" data-id="${id}" value="${name}" maxlength="80" autocomplete="off" aria-label="${tx("columns.team_name", "Team name")}"/>
        <button type="button" class="tc-btn" data-do="teamRename">${tx("common.cancel", "Cancel")}</button><button type="button" class="tc-btn is-strong" data-do="teamNamed" data-id="${id}">${tx("columns.save", "Save")}</button></div>`;
    }
    const who = inTeam(loadout);
    return h`<div class="tc-choice tct-team ${open && "is-on"}" data-key="team-${id}" role="listitem">
      <button type="button" class="tct-open" data-do="teamOpen" data-id="${id}" aria-current="${open && "true"}"><span class="tct-name"><strong>${name}</strong>${open && h`<span class="tc-tag">${tx("columns.open_now", "Open")}</span>`}</span>
        <span class="tct-faces">${who.length ? who.map(({ formId }) => small(formId)) : h`<small>${tx("team.empty", "Empty")}</small>`}</span></button>
      <button type="button" class="tct-tool" data-do="teamRename" data-id="${id}" title="${tx("common.rename", "Rename")}" aria-label="${tx("columns.rename_team", "Rename {name}", { name })}">${sign(PENCIL)}</button>
      <button type="button" class="tct-tool" data-do="teamDelete" data-id="${id}" title="${tx("columns.delete", "Delete")}" aria-label="${tx("columns.delete_team", "Delete {name}", { name })}">${sign(BIN)}</button></div>`;
  }

  // The teams of one mode: the open one, or another one that is looked into from here.
  sheets.teams = ({ mode = T().model.mode, rename = "" }) => {
    const teams = T().teamsOf(mode);
    const searchable = teams.length >= SEARCH_FROM;
    const shown = searchable ? teams.filter(fits) : teams;
    const others = C.MODES.filter(({ id }) => id !== mode && (id === T().model.mode || T().teamsOf(id).some((loadout) => inTeam(loadout).length)));
    return {
      title: tx("columns.mode_teams", "{mode} teams", { mode: modeOf(mode).name() }),
      focus: ".tct-team.is-on .tct-open",
      sub: searchable && h`<input class="tc-search" type="search" data-i18n-skip data-tct="find" value="${find.text}" autocomplete="off" placeholder="${tx("team.type_a_team_name", "Type a team name")}" aria-label="${tx("columns.search_teams", "Search the teams by name or Aniimo")}"/>`,
      body: h`<div data-i18n-skip><div class="tc-choices" role="list">${shown.map((loadout) => teamRow(loadout, rename))}</div>
        ${!shown.length && h`<p class="tc-note tct-none">${teams.length ? tx("team.no_team_matches", "No team matches") : tx("columns.no_team_yet", "No team yet")}</p>`}</div>`,
      foot: h`<div class="tct-foot" data-i18n-skip>${isFull() ? fullNote()
        : h`<button type="button" class="tc-btn is-strong" data-do="teamNew" data-mode="${mode}">${tx("columns.new_team", "New team")}</button>`}
        ${mode === T().model.mode && C.filled().length > 0 && h`<button type="button" class="tc-btn" data-do="teamClear">${tx("columns.clear_team", "Clear this team")}</button>`}
        ${others.length > 0 && h`<div class="tct-others"><small>${tx("columns.teams_in_other_modes", "Teams in the other modes")}</small>${others.map(({ id, name }) => h`<button type="button" class="tc-chip" data-do="teamsIn" data-mode="${id}">${name()}<b>${T().teamsOf(id).filter((loadout) => inTeam(loadout).length || id === T().model.mode).length}</b></button>`)}</div>`}</div>`,
    };
  };

  function saveName(id) {
    const field = document.querySelector('.tc-sheet [data-tct="name"]');
    if (!field) return;
    const wanted = field.value.replace(/\s+/gu, " ").trim();
    const before = T().store.loadouts.find((loadout) => loadout.id === id)?.name;
    if (wanted && wanted !== before) {
      T().renameLoadout(id, wanted);
      if (T().store.loadouts.find((loadout) => loadout.id === id)?.name !== wanted) {   // another team has that name
        C.tellStatus();
        field.focus();
        return;
      }
      T().takeStatus();   // the list shows the new name
    }
    stopRenaming(id);
  }
  function stopRenaming(id) {
    C.changeSheet({ rename: "" });
    document.querySelector(`.tc-sheet [data-do="teamRename"][data-id="${CSS.escape(id)}"]`)?.focus();
  }

  Object.assign(actions, {
    teams: () => {
      find.text = "";
      C.openSheet("teams");
      document.querySelector(".tc-sheet .tc-sheet-body")?.scrollTo(0, 0);
      document.querySelector(".tc-sheet .tct-team.is-on")?.scrollIntoView({ block: "nearest" });   // the open one of many
    },
    teamsIn: ({ mode }) => {
      find.text = "";
      C.changeSheet({ mode, rename: "" });
      document.querySelector(".tc-sheet .tc-sheet-body")?.scrollTo(0, 0);
    },
    teamOpen: ({ id }) => {
      closeAll();
      if (id !== C.teamId()) T().openTeam(id);
      T().takeStatus();   // "Loaded …": the bar shows it
    },
    teamRename: ({ id = "" }) => {
      const now = C.sheetNow()?.params.rename;
      if (!id) return stopRenaming(now);
      C.changeSheet({ rename: id });
      document.querySelector('.tc-sheet [data-tct="name"]')?.select();
      return document.querySelector('.tc-sheet [data-tct="name"]')?.focus();
    },
    teamNamed: ({ id }) => saveName(id),
    teamDelete: ({ id }) => {
      const { name } = T().store.loadouts.find((loadout) => loadout.id === id);
      const back = T().takeOutTeam(id);
      const toList = () => [".tct-team.is-on .tct-open", ".tct-open", '[data-do="teamNew"]', ".tc-close"]
        .map((where) => document.querySelector(`.tc-sheet ${where}`)).find(Boolean)?.focus();
      toList();
      C.toast(tx("columns.team_deleted", "{name} deleted", { name }), () => {
        if (back?.() === false) C.toast(tx("columns.teams_full_short", "There is no room for it anymore"));
        toList();
      });
    },
    teamNew: ({ mode }) => {
      closeAll();
      if (!T().newTeam(C.firstName(mode), { mode })) C.tellStatus();
    },
    // The mode and the name stay, and what belongs to the player and to none of the Aniimo: Gizmos, talents and gear.
    teamClear: () => {
      closeAll();
      C.withUndo(tx("columns.team_cleared", "{name} cleared", { name: C.team().name }), () => {
        C.state.training.clear();
        const { mode, sim, talents, gear } = T().model;
        T().replaceTeam({ mode, mainFirst: true, members: [], sim, talents, gear });
      }, '[data-do="teams"]');
    },
  });

  // ---- The same team in another mode -------------------------------------------------------------

  // Who goes where: with a main one it comes first; when there are more Aniimo than places, one stays out.
  function plan({ to, main, out }) {
    const target = T().MODES.find((entry) => entry.id === to);
    const slots = C.filled();
    const oneMain = target.main !== undefined;
    const first = !oneMain ? null : slots.includes(main) ? main : slots.includes(T().mainSlot()) ? T().mainSlot() : slots[0];
    const tooMany = slots.length > T().slotCount(to);
    const others = slots.filter((slot) => slot !== first);
    // one that would be of no use there, else the reserve or the last one
    const left = !tooMany ? null : others.includes(out) ? out
      : (oneMain && [...others].reverse().find((slot) => !C.at(slot).core)) || others[others.length - 1];
    return { target, oneMain, main: first, tooMany, out: left, slots, order: [...(oneMain ? [first] : []), ...others.filter((slot) => slot !== left)] };
  }

  function comesAlong(slot, place, { target, oneMain }) {
    const a = C.at(slot);
    const support = oneMain && place > 0;
    const text = support
      ? a.core ? tx("columns.comes_core", "Only its Core skill: {name}", { name: C.coreNow({ ...a, isFixed: Boolean(target.rules) }).skill.name }) : tx("columns.comes_nothing", "No Core skill: it can do nothing here")
      : target.rules ? tx("columns.comes_fixed", "Its skills, its item and its personality") : tx("columns.comes_whole", "Its whole build");
    return h`<li data-key="${slot}">${small(a.id)}<span><strong>${a.name}</strong><small class="${support && !a.core && "is-bad"}">${text}</small></span></li>`;
  }

  const faces = (name, slots, chosen, label) => h`<div class="tct-who" role="group" aria-label="${label}">${slots.map((slot) => h`<button type="button" class="${slot === chosen && "is-on"}" data-do="copyWho" data-as="${name}" data-slot="${slot}" aria-pressed="${String(slot === chosen)}" style="--el:${C.at(slot).color}">${small(C.at(slot).id)}<span>${C.at(slot).name}</span></button>`)}</div>`;

  sheets.copy = (params) => {
    const modes = C.MODES.filter(({ id }) => id !== T().model.mode);
    const to = params.to || modes[0].id;
    const now = plan({ ...params, to });
    const button = ({ id, name, short, dots: kind, pvp }) => h`<button type="button" class="tc-mode ${pvp && "tct-pvp"}" data-do="copyTo" data-to="${id}" aria-pressed="${String(id === to)}">${kind && C.dots(kind)}<span>${C.low() && short ? short() : name()}</span></button>`;
    return {
      title: tx("columns.use_in_mode_title", "Use this team in another mode"),
      focus: '.tct-modes [aria-pressed="true"]',
      sub: h`<div data-i18n-skip><p class="tc-note">${tx("columns.makes_a_copy", "This makes a copy. {name} stays as it is.", { name: C.team().name })}</p>
        <div class="tct-both"><div class="tct-modes">${modes.filter(({ pvp }) => !pvp).map(button)}</div><div class="tct-modes">${modes.filter(({ pvp }) => pvp).map(button)}</div></div></div>`,
      body: h`<div class="tct-copy" data-i18n-skip>${!now.slots.length ? h`<p class="tc-note tct-none">${tx("columns.nobody_in_team", "Nobody is in this team yet.")}</p>` : [
        now.oneMain && [h`<h3>${tx("columns.who_is_main", "Who is the main one?")}</h3>`, faces("main", now.slots, now.main, tx("columns.who_is_main", "Who is the main one?"))],
        now.tooMany && [h`<h3>${tx("columns.who_stays_out", "Who stays out?")}</h3>`, faces("out", now.slots.filter((slot) => slot !== now.main), now.out, tx("columns.who_stays_out", "Who stays out?"))],
        h`<h3>${tx("columns.what_comes_along", "What comes along")}</h3>`,
        h`<ul class="tct-along">${now.order.map((slot, place) => comesAlong(slot, place, now))}</ul>`]}</div>`,
      foot: now.slots.length > 0 && h`<div class="tct-foot" data-i18n-skip>${isFull() ? fullNote()
        : h`<button type="button" class="tc-btn is-strong" data-do="copyMake">${tx("columns.make_mode_team", "Make the {mode} team", { mode: modeOf(to).name() })}</button>`}</div>`,
    };
  };

  // A name the page gave ("Normal team 2", or "Team 1" of the layout before this one) becomes that of the other mode; a
  // name of the player's own stays. The number
  // a copy got goes first: the copy of "Fire 2" is "Fire 3", not "Fire 2 2".
  function copyName(to) {
    const { name } = C.team();
    const given = C.firstName(T().model.mode);
    if (/^Team \d+$/u.test(name) || (name.startsWith(given) && /^(?: \d+)?$/u.test(name.slice(given.length)))) return C.firstName(to);
    const first = name.replace(/ \d+$/u, "");
    return T().store.loadouts.some((loadout) => loadout.name.toLocaleLowerCase() === first.toLocaleLowerCase()) ? first : name;
  }

  Object.assign(actions, {
    copyTo: ({ to }) => C.changeSheet({ to }),
    copyWho: ({ as, slot }) => C.changeSheet({ [as]: Number(slot) }),
    copyMake: () => {
      const { params } = C.sheetNow();
      const to = params.to || C.MODES.find(({ id }) => id !== T().model.mode).id;
      const { order } = plan({ ...params, to });
      const { model } = T();
      const start = { mode: to, members: order.map((slot) => structuredClone(model.members[slot])) };
      if (to === "holosim" && model.sim) start.sim = structuredClone(model.sim);
      if (to === "eggheist" && model.talents) start.talents = structuredClone(model.talents);
      if (to === "eggheist" && model.gear) start.gear = structuredClone(model.gear);
      if (!T().newTeam(copyName(to), start)) return C.tellStatus();
      closeAll();
      return C.toast(tx("columns.now_in_mode", "Now in {mode}", { mode: modeOf(to).name() }));
    },
  });

  // ---- PvP -----------------------------------------------------------------------------------------

  sheets.pvp = () => ({
    title: tx("explorer.pvp", "PvP"),
    focus: C.mode().pvp ? ".tc-choice.is-on" : ".tc-choice",
    body: h`<div class="tc-choices" data-i18n-skip>${C.MODES.filter(({ pvp }) => pvp).map(({ id, name, rule }) => {
      const on = id === T().model.mode;
      return h`<button type="button" class="tc-choice tct-line ${on && "is-on"}" data-do="pvpOpen" data-id="${id}" aria-current="${on && "true"}"><strong>${name()}</strong><span>${rule()}</span></button>`;
    })}<button type="button" class="tc-choice tct-line ${C.isDuel() && "is-on"}" data-do="pvpDuel" aria-current="${C.isDuel() && "true"}"><strong>1v1</strong><span>${tx("team.how_much_one_aniimos_attacks_take", "How much one Aniimo’s attacks take off another, and how fast each side gets the KO.")}</span></button></div>`,
  });
  Object.assign(actions, {
    pvpOpen: (data) => {
      closeAll();
      actions.mode(data);
    },
    pvpDuel: () => {
      closeAll();
      T().openDuel();
    },
  });

  // ---- From a screenshot of the game's party list ------------------------------------------------------
  // party-picture.js reads it on this device. The parties it found stand in the sheet until they are imported or left out.

  const shotMode = () => shots.mode || (C.mode().pvp ? "standard" : C.mode().id);
  const shotOf = (id) => shots.parties.find((party) => party.id === Number(id));
  const importOpen = () => C.sheetNow()?.name === "import";
  const CROSS = "M6 6l12 12M18 6L6 18";

  const modeChips = () => h`<div class="tct-for" role="group" aria-label="${tx("columns.import_for", "For")}"><b>${tx("columns.import_for", "For")}</b>${C.MODES.filter(({ pvp }) => !pvp).map(({ id, name, short }) => h`<button type="button" class="tc-chip" data-do="shotMode" data-id="${id}" aria-pressed="${String(id === shotMode())}">${(short || name)()}</button>`)}</div>`;
  const membersOf = (forms) => forms.map((form) => (form ? C.newMember(form) : { formId: "", activeSkills: ["", ""] }));

  async function readShots(files) {
    const pictures = [...files].filter(({ type }) => type.startsWith("image/"));
    if (!pictures.length) return;
    Object.assign(shots, { busy: shots.busy + 1, note: "", open: "" });
    C.changeSheet({});
    let found = 0;
    let isCut = false;
    let failed = "";
    for (const file of pictures) {
      try {
        const { parties, cut } = await window.AniilogsPartyPicture.read(file, T().host.contentUrl);
        isCut ||= cut > 0;
        found += parties.length;
        for (const { name, places } of parties) {
          const known = places.map(({ form, others, sure }) => {
            const choices = [form, ...others].filter((id) => id && T().data.forms[id]);
            return { form: T().data.forms[form] ? form : "", sure, choices };
          });
          const key = known.map(({ form }) => form).join();
          if (shots.parties.some((party) => party.key === key)) continue;   // the picture before showed it too
          shots.last += 1;
          shots.parties.push({ id: shots.last, key, name, title: "", places: known });
        }
      } catch (error) {
        failed = error.message;
      }
    }
    shots.busy -= 1;
    if (failed === "picture") shots.note = tx("columns.screenshot_unreadable", "This file can't be opened as a picture.");
    else if (failed) shots.note = tx("columns.screenshot_failed", "The Aniimo to compare with couldn't be loaded. Try again.");
    else if (!found) shots.note = tx("columns.screenshot_nothing", "No Battle Party found in this picture. Whole cards of the list have to be in it: the party's name and its four Aniimo.");
    else if (isCut) shots.note = tx("columns.screenshot_cut", "Cards that are cut off are left out. Scroll the list in the game and add another screenshot.");
    if (importOpen()) C.changeSheet({});
  }

  // What the screenshot has to show: the list, a name and four portraits on each card.
  const sketch = () => h`<svg class="tct-sketch" viewBox="0 0 104 92" aria-hidden="true"><rect x="1" y="1" width="102" height="90" rx="9"/><g><rect x="8" y="8" width="88" height="35" rx="5"/><rect x="8" y="49" width="88" height="35" rx="5"/></g><path d="M15 15.500h24M15 56.500h34"/><path d="M20.500 22l7 4v8l-7 4-7-4v-8zM41.500 22l7 4v8l-7 4-7-4v-8zM62.500 22l7 4v8l-7 4-7-4v-8zM83.500 22l7 4v8l-7 4-7-4v-8zM20.500 63l7 4v8l-7 4-7-4v-8zM41.500 63l7 4v8l-7 4-7-4v-8zM62.500 63l7 4v8l-7 4-7-4v-8zM83.500 63l7 4v8l-7 4-7-4v-8z"/></svg>`;

  const toneOf = (form) => window.AniilogsParts.iconColor(T().entryForForm(form)?.elements?.[0]?.name);
  const fullName = (form) => [C.nameOf(form), C.formName(T().entryForForm(form))].filter(Boolean).join(" · ");
  const faceOf = (form, name = C.nameOf(form)) => (form ? [small(form), h`<span>${name}</span>`] : [h`<span class="tct-face tct-nobody">?</span>`, h`<span>${tx("team.empty", "Empty")}</span>`]);

  function shotRow({ id, name, title, places }) {
    const open = places.findIndex((_, slot) => shots.open === `${id}-${slot}`);
    const choices = open < 0 ? [] : [...places[open].choices.slice(0, 5), ""];
    // two forms of one Aniimo next to each other are told apart by the form's name
    const label = (form) => (choices.filter((other) => C.nameOf(other) === C.nameOf(form)).length > 1 ? C.formName(T().entryForForm(form)) : "") || C.nameOf(form);
    return h`<div class="tct-shot" data-key="shot-${id}">
      <div class="tct-shot-head"><img src="${name}" alt=""/><input class="tc-search" data-tct="shotName" data-id="${id}" value="${title}" maxlength="60" autocomplete="off" placeholder="${tx("columns.name_it", "Name it")}" aria-label="${tx("columns.name_it", "Name it")}"/>
        <button type="button" class="tct-tool" data-do="shotDrop" data-id="${id}" aria-label="${tx("columns.leave_party_out", "Leave this party out")}" title="${tx("columns.leave_party_out", "Leave this party out")}">${sign(CROSS)}</button></div>
      <div class="tct-who">${places.map(({ form, sure }, slot) => h`<button type="button" class="${slot === open && "is-on"} ${!sure && "is-unsure"}" data-do="shotFix" data-id="${id}" data-slot="${slot}" aria-expanded="${String(slot === open)}" title="${form ? fullName(form) : ""}" style="--el:${form ? toneOf(form) : "var(--tc-edge)"}">${faceOf(form)}</button>`)}</div>
      ${open >= 0 && h`<div class="tct-fix"><h4>${tx("columns.which_one_is_it", "Which one is it?")}</h4><div class="tct-who">${choices.map((form) => h`<button type="button" class="${form === places[open].form && "is-on"}" data-do="shotIs" data-id="${id}" data-slot="${open}" data-form="${form}" aria-pressed="${String(form === places[open].form)}" title="${form ? fullName(form) : ""}" style="--el:${form ? toneOf(form) : "var(--tc-edge)"}">${faceOf(form, form && label(form))}</button>`)}</div></div>`}
    </div>`;
  }

  function fromPicture() {
    const { parties, busy, note } = shots;
    const any = parties.length > 0;
    return h`<section class="tct-picture"><h3>${tx("columns.from_a_screenshot", "From a screenshot")}</h3>
      ${!any && h`<div class="tct-how">${sketch()}<p class="tc-note">${tx("columns.screenshot_how", "In the game, open your Aniimo and press the party's name: the list of your Battle Parties opens. Take a screenshot of it and add it here. It is read on your device and isn't sent anywhere.")}</p></div>`}
      ${any && [modeChips(),
        h`<div class="tct-shots">${parties.map(shotRow)}</div>`]}
      ${busy > 0 && h`<p class="tc-note" role="status">${tx("columns.screenshot_reading", "Reading the picture…")}</p>`}
      ${note && h`<p class="tc-note" role="status">${note}</p>`}
      <div class="tct-add"><button type="button" class="tc-btn ${!any && "is-strong"}" data-do="shotChoose">${any ? tx("columns.another_screenshot", "Add another screenshot") : tx("columns.choose_screenshot", "Choose a screenshot")}</button>
        ${C.layout() !== "phone" && h`<small>${tx("columns.screenshot_paste", "or paste it with Ctrl+V, or drop it here")}</small>`}<input type="file" hidden multiple data-tct="shot" accept="image/*" tabindex="-1"/></div></section>`;
  }

  // The first party is the one that is open afterwards, so it comes last.
  function importShots() {
    const mode = shotMode();
    const room = T().MAX_LOCAL_LOADOUTS - T().store.loadouts.length;
    const now = shots.parties.slice(0, room);
    [...now].reverse().forEach(({ title, places }) => T().newTeam(title.trim() || C.firstName(mode),
      { mode, members: membersOf(places.map(({ form }) => form)) }));
    Object.assign(shots, { parties: shots.parties.slice(room), note: "", open: "", mode: "" });
    closeAll();
    T().takeStatus();
    C.toast(now.length === 1 ? tx("columns.one_team_imported", "{name} imported", { name: C.team().name }) : tx("columns.teams_imported", "{n} teams imported", { n: now.length }));
  }

  Object.assign(actions, {
    shotChoose: (_, node) => node.parentElement.querySelector('[data-tct="shot"]').click(),
    shotMode: ({ id }) => {
      shots.mode = id;
      C.changeSheet({});
    },
    shotFix: ({ id, slot }) => {
      shots.open = shots.open === `${id}-${slot}` ? "" : `${id}-${slot}`;
      C.changeSheet({});
    },
    shotIs: ({ id, slot, form }) => {
      const party = shotOf(id);
      if (party) Object.assign(party.places[Number(slot)], { form, sure: true });
      shots.open = "";
      C.changeSheet({});
      document.querySelector(`.tc-sheet [data-do="shotFix"][data-id="${Number(id)}"][data-slot="${Number(slot)}"]`)?.focus();
    },
    shotDrop: ({ id }) => {
      const parties = shots.parties.filter((party) => party.id !== Number(id));
      Object.assign(shots, { parties, open: "", note: parties.length ? shots.note : "" });
      C.changeSheet({});
    },
    shotsImport: importShots,
  });

  // ---- Import and export -----------------------------------------------------------------------------

  const canAsk = () => Boolean(T().host.signedIn?.() && T().host.simTeams);

  async function askGame() {
    if (game.loading || !canAsk()) return;
    Object.assign(game, { loading: true, error: "" });
    const answer = T().loadGameTeams();
    T().takeStatus();   // "Getting …" stands in the sheet
    await answer;
    const text = T().takeStatus();
    Object.assign(game, { loading: false, error: T().gameTeams ? "" : text });
    if (C.sheetNow()?.name === "import") C.draw();
  }

  // "Trial name · Level 12", as team-builder.js names the team it makes of it
  const gameTitle = (team) => [team.trial ? T().gameName(team.trial) : team.levelId ? tx("team.sim_level_id", "Sim level {id}", { id: team.levelId }) : tx("common.holo_battle_sim", "Holo-Battle Sim"),
    team.level && tx("common.level_level", "Level {level}", { level: team.level })].filter(Boolean).join(" · ");
  const gameRow = (team) => h`<button type="button" class="tc-choice tct-line" data-do="gameTeam" data-index="${T().gameTeams.indexOf(team)}"><strong>${gameTitle(team)}</strong><span>${(team.aniimo || []).map((species) => (species ? T().gameName(species) : "?")).join(", ")}</span></button>`;

  function fromGame() {
    if (!canAsk()) {
      const link = document.querySelector("#topbarSignInLink");
      const ready = link && !link.hidden && link.getAttribute("aria-disabled") !== "true";
      return [h`<p class="tc-note">${tx("columns.game_teams_sign_in", "Sign in to open the Holo-Battle Sim teams aLogs has seen in your game.")}</p>`,
        ready && h`<a class="tc-btn" href="${link.href}">${tx("common.sign_in_with_discord", "Sign in with Discord")}</a>`];
    }
    const teams = T().gameTeams;
    if (!teams && !game.loading && game.error) return [h`<p class="tc-note">${T().word(game.error)}</p>`, h`<button type="button" class="tc-btn" data-do="gameAsk">${tx("runs.try_again", "Try again")}</button>`];
    if (!teams) return h`<p class="tc-note" role="status">${tx("team.getting_your_sim_teams", "Getting your Holo-Battle Sim teams from aLogs…")}</p>`;
    if (!teams.length) return h`<p class="tc-note">${tx("team.no_sim_teams_yet", "No Holo-Battle Sim teams from aLogs yet. With aLogs running and sending on, open a level's Training Details in the game.")}</p>`;
    const characters = [...new Set(teams.map((team) => team.gameUid))];
    const isLong = !game.all && teams.length > GAME_TEAMS + 2;
    const shown = isLong ? teams.slice(0, GAME_TEAMS) : teams;
    return [isFull() ? fullNote() : h`<p class="tc-note">${tx("columns.game_teams_note", "Only who is in the team comes along. Set the skills, items and training yourself.")}</p>`,
      teams.some((team) => (team.aniimo || []).some((species) => !species))
        && h`<p class="tc-note">${tx("columns.game_teams_unknown", "“?” is one of your Aniimo that aLogs hasn't seen yet. With aLogs running, open that level's Training Details in the game once.")}</p>`,
      characters.map((uid) => {
        const own = shown.filter((team) => team.gameUid === uid);
        return own.length > 0 && h`<div class="tc-choices" data-key="who-${uid}">${characters.length > 1 && h`<h4>${own.find((team) => team.name)?.name}</h4>`}${own.map(gameRow)}</div>`;
      }),
      isLong && h`<button type="button" class="tc-btn tct-all" data-do="gameAll">${tx("columns.show_all_n", "Show all {n}", { n: teams.length })}</button>`];
  }

  // ---- The Battle Parties aLogs read in the game -----------------------------------------------------

  const Own = () => window.AniilogsOwnAniimo;
  let asked = 0;

  // The own parties and Aniimo, for the Import sheet and for choosing an Aniimo.
  async function askOwn({ again = true } = {}) {
    const { host } = T();
    if (!host.signedIn?.() || !host.battleParties) {
      parties = [];
      builds = new Map();
      runs.teams = [];
      asked = 0;
      return;
    }
    if (!again && Date.now() - asked < ASK_AGAIN) return;
    asked = Date.now();
    // (what was there before stays when an answer doesn't come; without any, there is no such part)
    const [newParties, newBuilds] = await Promise.all([host.battleParties(), host.ownAniimo()].map((answer) => answer.catch(() => null)));
    if (newParties) parties = newParties;
    if (newBuilds) builds = new Map(newBuilds.map(({ gameUid, aniimo }) => [gameUid, aniimo.filter(({ form }) => T().data.forms[form])]));
    if (["import", "aniimo"].includes(C.sheetNow()?.name)) C.draw();
  }
  async function askRuns() {
    if (!T().host.signedIn?.() || !T().host.runTeams) return;
    runs.teams = await T().host.runTeams().catch(() => runs.teams);
    if (importOpen()) C.draw();
  }

  const sources = () => ({ data: T().data, aniilog: T().aniilog, damage: window.AniilogsDamage });
  const memberOf = (build) => Own().memberOf(build, C.newMember(build.form), sources());
  const unreadOf = (build) => Own().understand(build, T().data).unread;
  const nobody = () => ({ formId: "", activeSkills: ["", ""] });

  // A head of a party. The check: its whole training comes along; pale: only who it is. "": an empty place; no form, or one that isn't in the Team
  // Builder: "?"
  function headOf({ form, build }) {
    if (!T().data.forms[form]) return h`<span class="tct-face tct-nobody">${form === "" ? "" : "?"}</span>`;
    return h`<span class="tct-face ${!build && "is-bare"}" title="${fullName(form)}">${C.figure(form, { size: "small" })}${build && !unreadOf(build).length && h`<i class="tct-check">✓</i>`}</span>`;
  }
  // "Puffby, Eko (Skills, Held item)": of whom nothing was read, and what of whom
  const missingOf = (places) => places.filter(({ form }) => T().data.forms[form]).map(({ form, build }) => {
    if (!build) return C.nameOf(form);
    const parts = unreadOf(build);
    return parts.length > 0 && tx("columns.name_and_parts", "{name} ({parts})", { name: C.nameOf(form), parts: C.partNames(parts) });
  }).filter(Boolean).join(", ");

  const placesOf = (party) => party.forms.map((form, place) => ({ form, cp: party.cp?.[place], build: Own().buildAt(builds.get(party.gameUid) || [], form, party.cp?.[place]) }));
  function partyRow(party) {
    const places = placesOf(party);
    const missing = missingOf(places);
    const who = party.forms.filter((form) => form !== "").map((form) => (T().data.forms[form] ? C.nameOf(form) : "?")).join(", ");
    return h`<button type="button" class="tc-choice tct-party" data-do="partyImport" data-index="${parties.indexOf(party)}"><span class="tct-line"><strong>${party.name || C.firstName(shotMode())}</strong><span class="tct-names">${who}</span></span><span class="tct-faces" aria-hidden="true">${places.map(headOf)}</span>
      ${missing && h`<small class="tct-missing">${tx("columns.not_read_yet", "Not read yet: {who}", { who: missing })}</small>`}</button>`;
  }

  // The way in the game, once for all parties: its places as the game calls them.
  const howToRead = () => h`<p class="tc-note">${C.rich(tx("columns.how_to_read", "For the others, once in the game with aLogs running: *Aniimo page > the party > click the Aniimo > first two tabs*."))}</p>`;

  function fromParties() {
    const characters = [...new Set(parties.map(({ gameUid }) => gameUid))];
    const some = parties.some((party) => missingOf(placesOf(party)));
    return h`<section class="tct-parties"><h3>${tx("columns.battle_parties_from_alogs", "Battle Parties from aLogs")}</h3>
      ${isFull() ? fullNote() : [h`<p class="tc-note tct-legend"><i class="tct-check">✓</i><span>${tx("columns.check_means", "Its training, skills and held item come along.")}</span></p>`, some && howToRead(), modeChips()]}
      ${characters.map((uid) => {
        const own = parties.filter(({ gameUid }) => gameUid === uid);
        return h`<div class="tc-choices" data-key="parties-${uid}">${characters.length > 1 && h`<h4>${own[0].character}</h4>`}${own.map(partyRow)}</div>`;
      })}</section>`;
  }

  // ---- The teams of the player's own runs ---------------------------------------------------------------

  // The form of an Aniimo is sure, or a build of its species with the run's CP says which one it is.
  const runPlaces = (team) => team.aniimo.map((one) => {
    if (!one) return { form: null };
    const own = builds.get(team.gameUid) || [];
    const base = T().entryForForm(one.form)?.base_id;
    const kin = base === undefined ? [one.form] : T().aniilog.entries.filter((entry) => entry.base_id === base).map((entry) => String(entry.form_id));
    const build = one.sure ? Own().buildAt(own, one.form, one.cp) : Own().buildOfSpecies(own, kin, one.cp);
    return { form: build?.form || one.form, sure: one.sure || Boolean(build), level: one.level, cp: one.cp, build };
  });
  const runTitle = (team) => (team.mode === "interlink" ? [T().gameName(team.boss || "Interlink"), team.level && tx("common.level_level", "Level {level}", { level: team.level })]
    : [T().gameName(team.trial || "Holo-Battle Sim"), team.difficulty && T().gameName(team.difficulty)]).filter(Boolean).join(" · ");
  const runDate = ({ at }) => new Date(at * 1000).toLocaleDateString(window.AniipediaI18n?.intlLocale, { day: "numeric", month: "short" });

  function runRow(team) {
    const places = runPlaces(team);
    const unsure = places.filter(({ form, sure }) => T().data.forms[form] && !sure).map(({ form }) => C.nameOf(form)).join(", ");
    return h`<button type="button" class="tc-choice tct-party" data-do="runImport" data-index="${runs.teams.indexOf(team)}"><span class="tct-line"><strong>${runTitle(team)}</strong><span>${runDate(team)}</span></span><span class="tct-faces" aria-hidden="true">${places.map(headOf)}</span>
      ${unsure && h`<small class="tct-missing">${tx("columns.form_not_known", "Form not known: {who}", { who: unsure })}</small>`}</button>`;
  }
  function fromRuns() {
    const shown = runs.all || runs.teams.length <= RUN_TEAMS + 1 ? runs.teams : runs.teams.slice(0, RUN_TEAMS);
    return h`<section class="tct-parties"><h3>${tx("columns.from_your_runs", "From your runs")}</h3>
      ${isFull() ? fullNote() : h`<p class="tc-note">${tx("columns.from_your_runs_note", "Your last teams in Interlink and the Holo-Battle Sim. What a run doesn't know you set yourself.")}</p>`}
      <div class="tc-choices">${shown.map(runRow)}</div>
      ${shown.length < runs.teams.length && h`<button type="button" class="tc-btn tct-all" data-do="runsAll">${tx("columns.show_all_n", "Show all {n}", { n: runs.teams.length })}</button>`}</section>`;
  }

  // ---- The player's own Aniimo, for choosing one ----------------------------------------------------------

  // [{ build, key, parties: [names], isUsed, isBuilt }]: the ones of a Battle Party first, each group by CP. isBuilt: more
  // CP than one nobody put anything into.
  pieces.ownAniimo = {
    ask: () => askOwn({ again: false }),
    list: () => [...builds].flatMap(([uid, own]) => own.map((build, index) => {
      const at = parties.filter((party) => party.gameUid === uid && placesOf(party).some((place) => place.build === build));
      return { build, key: `${uid}-${index}`, parties: [...new Set(at.map(({ name }) => name).filter(Boolean))], isUsed: at.length > 0 || build.party === true, isBuilt: Own().isBuilt(build) };
    })).sort((left, right) => Number(right.isUsed) - Number(left.isUsed) || right.build.cp - left.build.cp),
    memberOf,
  };

  // A new team out of places that are known; what came along is on the page.
  function importPlaces(name, mode, places) {
    const members = places.map(({ form, build, level, cp }) => (!T().data.forms[form] ? nobody() : build ? memberOf(build) : Own().onlyWho(C.newMember(form), { level, cp })));
    if (!T().newTeam(name || C.firstName(mode), { mode, members })) {
      C.tellStatus();
      return;
    }
    shots.mode = "";
    closeAll();
    T().takeStatus();
    C.toast(tx("columns.one_team_imported", "{name} imported", { name: C.team().name }));
  }

  Object.assign(actions, {
    partyImport: ({ index }) => {
      const party = parties[Number(index)];
      if (party) importPlaces(party.name, shotMode(), placesOf(party));
    },
    runImport: ({ index }) => {
      const team = runs.teams[Number(index)];
      if (team) importPlaces(runTitle(team), team.mode, runPlaces(team));
    },
    runsAll: () => {
      runs.all = true;
      C.changeSheet({});
    },
  });

  sheets.import = () => ({
    title: tx("columns.import_team", "Import a team"),
    // with parties from a screenshot in it, the sheet is about them alone; parties from the game itself know more, so they come first
    body: h`<div class="tct-import" data-i18n-skip>${!shots.parties.length && parties.length > 0 && fromParties()}
      ${fromPicture()}
      ${!shots.parties.length && runs.teams.length > 0 && fromRuns()}
      ${!shots.parties.length && h`<section><h3>${tx("columns.sim_teams_from_alogs", "Holo-Battle Sim teams from aLogs")}</h3>${fromGame()}</section>`}
      ${!shots.parties.length && h`<section><h3>${tx("columns.from_a_file", "From a file")}</h3><p class="tc-note">${tx("columns.from_a_file_note", "A team somebody exported here. The file ends in .aniiteam.")}</p>
        <button type="button" class="tc-btn" data-do="teamFile">${tx("columns.choose_file", "Choose a file")}</button><input type="file" hidden data-tct="file" accept=".aniiteam,application/json" tabindex="-1"/></section>`}</div>`,
    foot: shots.parties.length > 0 ? h`<div class="tct-foot" data-i18n-skip>${isFull() ? fullNote() : h`<button type="button" class="tc-btn is-strong" data-do="shotsImport">${shots.parties.length === 1
      ? tx("columns.import_one_team", "Import this team") : tx("columns.import_n_teams", "Import {n} teams", { n: Math.min(shots.parties.length, T().MAX_LOCAL_LOADOUTS - T().store.loadouts.length) })}</button>`}</div>`
      : h`<div class="tct-foot tct-export" data-i18n-skip><button type="button" class="tc-btn" data-do="teamExport">${tx("columns.export_team", "Export this team as a file")}</button><p class="tc-note">${tx("columns.what_is_shared", "Holds the mode, the Aniimo and their skills, not their item and training.")}</p></div>`,
  });

  // After something that opens a new team: it is on the page, or the sheet stays and says why not.
  function opened(before) {
    if (C.teamId() !== before) closeAll();
    C.tellStatus();
  }
  async function importFile(file) {
    const before = C.teamId();
    // For something that is no team file at all the browser's own words would be shown ("Unexpected token …").
    const readable = await file.text().then((text) => Boolean(JSON.parse(text))).catch(() => false);
    if (!readable) {
      C.toast(tx("team.that_file_is_not_an_aniilogs", "That file is not an AniiLogs team file."));
      return;
    }
    await T().importLoadout(file);
    opened(before);
  }

  Object.assign(actions, {
    import: () => {
      Object.assign(shots, { note: "", open: "" });
      game.all = false;
      runs.all = false;
      C.openSheet("import");
      askGame();
      askOwn();
      askRuns();
    },
    gameAll: () => {
      game.all = true;
      C.changeSheet({});
    },
    gameAsk: () => {
      askGame();
      C.draw();
    },
    gameTeam: ({ index }) => {
      const before = C.teamId();
      T().importGameTeam(T().gameTeams[Number(index)]);
      // the same skills as an Aniimo that is chosen here: aLogs knows only who is in the team
      if (C.teamId() !== before) T().changeTeam((model) => model.members.forEach((member) => { if (member.formId) Object.assign(member, C.newMember(member.formId)); }));
      else askGame();   // the list went with the failed try
      opened(before);
    },
    teamFile: (_, node) => node.parentElement.querySelector('[data-tct="file"]').click(),
    teamExport: () => {
      T().exportLoadout();
      C.tellStatus();
    },
  });

  // ---- The team card -----------------------------------------------------------------------------------

  // The picture opens in its own window when it is drawn.
  let drawing = false;
  async function drawCard(slot) {
    closeAll();
    if (drawing) return;   // pressed twice
    drawing = true;
    const say = () => C.toast(tx("team.drawing_card", "Drawing card…"));
    say();
    const again = window.setInterval(say, DRAWING_EVERY);
    try {
      const done = await T().makeShareCard({ member: C.member(slot), index: slot });
      window.clearInterval(again);
      C.hush();
      if (!done) C.tellStatus();
    } finally {
      window.clearInterval(again);
      drawing = false;
    }
  }

  sheets.card = () => (C.filled().length ? {
    title: tx("columns.whose_card", "Whose card?"),
    focus: ".tct-who button",
    body: h`<div data-i18n-skip><p class="tc-note">${tx("columns.whose_card_note", "A picture of one Aniimo's build, with the rest of the team below. Nothing is uploaded.")}</p>
      <div class="tct-who">${C.filled().map((slot) => h`<button type="button" data-do="cardOf" data-slot="${slot}" style="--el:${C.at(slot).color}">${small(C.at(slot).id)}<span>${C.at(slot).name}</span></button>`)}</div></div>`,
  } : null);

  Object.assign(actions, {
    card: () => {
      const slots = C.filled();
      const main = T().mainSlot();
      if (!slots.length) return C.toast(tx("columns.nobody_in_team", "Nobody is in this team yet."));
      if (main !== null && !slots.includes(main)) return C.toast(tx("columns.card_needs_main", "Choose your main Aniimo first: the card is about it."));
      if (main !== null || slots.length === 1) return drawCard(main ?? slots[0]);
      return C.openSheet("card");
    },
    cardOf: ({ slot }) => drawCard(Number(slot)),
  });

  // ---- More ----------------------------------------------------------------------------------------------

  // On a phone everything the team's bar has on a computer, too.
  sheets.more = () => {
    const phone = C.layout() === "phone";
    const some = C.filled().length > 0;
    const build = document.querySelector("#appVersion")?.textContent.trim();
    const row = (to, name, about) => h`<button type="button" class="tc-choice tct-line" data-do="moreTo" data-to="${to}"><strong>${name}</strong><span>${about}</span></button>`;
    const team = [
      phone && row("copyTeam", tx("columns.use_in_other_mode", "Use in another mode"), tx("columns.copy_note", "A copy of this team, set up for that mode")),
      phone && row("link", tx("explorer.copy_link", "Copy link"), tx("columns.what_is_shared", "Holds the mode, the Aniimo and their skills, not their item and training.")),
      phone && row("card", tx("columns.team_card", "Team card"), tx("columns.card_note", "A picture of the build to share")),
      phone && row("import", tx("team.import", "Import"), tx("columns.import_note", "A team from the game or from a file")),
      row("teamExport", tx("team.export", "Export"), tx("columns.export_note", "This team as a file")),
      some && row("teamClear", tx("columns.clear_team", "Clear this team"), tx("columns.clear_note", "Takes everybody out, with Undo")),
    ].filter(Boolean);
    return {
      title: tx("common.more", "More"),
      body: h`<div class="tct-more" data-i18n-skip><div class="tc-choices">${team}</div><div class="tc-choices">
        ${row("types", tx("common.type_matchups", "Type matchups"), tx("columns.types_note", "What each element is weak to and strong against"))}
        <a class="tc-choice tct-line" href="/guides/"><strong>${tx("common.guides", "Guides")}</strong><span>${tx("columns.guides_note", "How fighting, training and the modes work")}</span></a>
        ${build && row("changelog", tx("explorer.changelog", "Changelog"), tx("columns.numbers_from", "What the numbers are from: {build}", { build }))}</div></div>`,
    };
  };
  actions.moreTo = ({ to }) => {
    closeAll();
    actions[to]({});
  };

  // ---- Fields --------------------------------------------------------------------------------------------

  const fieldOf = (event, name) => event.target.closest?.(`.tc-sheet [data-tct="${name}"]`);

  document.addEventListener("input", (event) => {
    if (!fieldOf(event, "find")) return;
    find.text = event.target.value;
    C.changeSheet({});
  });
  document.addEventListener("input", (event) => {   // the name of a party from a screenshot
    const party = fieldOf(event, "shotName") && shotOf(event.target.dataset.id);
    if (party) party.title = event.target.value;
  });
  document.addEventListener("change", (event) => {
    if (fieldOf(event, "shot")) {
      const pictures = [...event.target.files];
      event.target.value = "";
      readShots(pictures);
      return;
    }
    if (!fieldOf(event, "file")) return;
    const [file] = event.target.files || [];
    event.target.value = "";
    if (file) importFile(file);
  });
  // While the sheet is open a screenshot can be pasted or dropped anywhere, a team file can be dropped too.
  document.addEventListener("paste", (event) => {
    if (!importOpen() || !event.clipboardData?.files.length) return;
    event.preventDefault();
    readShots(event.clipboardData.files);
  });
  document.addEventListener("dragover", (event) => {
    if (importOpen() && event.dataTransfer?.types.includes("Files")) event.preventDefault();
  });
  document.addEventListener("drop", (event) => {
    if (!importOpen() || !event.dataTransfer?.files.length) return;
    event.preventDefault();
    const files = [...event.dataTransfer.files];
    const pictures = files.filter(({ type }) => type.startsWith("image/"));
    if (pictures.length) readShots(pictures);
    else importFile(files[0]);
  });
  document.addEventListener("keydown", (event) => {
    if (!fieldOf(event, "name") || event.isComposing || !["Enter", "Escape"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "Enter") saveName(event.target.dataset.id);
    else stopRenaming(event.target.dataset.id);
  });
})();
