// Saved teams, the same team in another mode, import and export, the team card, PvP (sheets "teams", "copy", "import",
// "card", "more", "pvp"). Part of the Team Builder as columns: see team-columns.js. The teams themselves, the files, the
// links and the card's picture are made by team-builder.js.
(() => {
  "use strict";

  const C = window.AniilogsTeamColumns;
  const T = () => window.AniilogsTeamParts;
  const { h, tx, actions, sheets } = C;

  const SEARCH_FROM = 9;       // this many teams and more get a search box
  const DRAWING_EVERY = 2600;  // a message stays 2.8 seconds: while a card takes longer, it is said again

  const find = { text: "" };                      // what is typed in the search box of the teams
  const game = { loading: false, error: "" };     // asking for the teams from the game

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
    return [isFull() ? fullNote() : h`<p class="tc-note">${tx("columns.game_teams_note", "Only who is in the team comes along. Set the skills, items and training yourself.")}</p>`,
      characters.map((uid) => {
        const own = teams.filter((team) => team.gameUid === uid);
        return h`<div class="tc-choices" data-key="who-${uid}">${characters.length > 1 && h`<h4>${own.find((team) => team.name)?.name}</h4>`}${own.map(gameRow)}</div>`;
      })];
  }

  sheets.import = () => ({
    title: tx("columns.import_team", "Import a team"),
    body: h`<div class="tct-import" data-i18n-skip><section><h3>${tx("columns.from_the_game", "From the game")}</h3>${fromGame()}</section>
      <section><h3>${tx("columns.from_a_file", "From a file")}</h3><p class="tc-note">${tx("columns.from_a_file_note", "A team somebody exported here. The file ends in .aniiteam.")}</p>
        <button type="button" class="tc-btn" data-do="teamFile">${tx("columns.choose_file", "Choose a file")}</button><input type="file" hidden data-tct="file" accept=".aniiteam,application/json" tabindex="-1"/></section></div>`,
    foot: h`<div class="tct-foot tct-export" data-i18n-skip><button type="button" class="tc-btn" data-do="teamExport">${tx("columns.export_team", "Export this team as a file")}</button><p class="tc-note">${tx("columns.what_is_shared", "Holds the mode, the Aniimo and their skills, not their item and training.")}</p></div>`,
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
      C.openSheet("import");
      askGame();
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
  document.addEventListener("change", (event) => {
    if (!fieldOf(event, "file")) return;
    const [file] = event.target.files || [];
    event.target.value = "";
    if (file) importFile(file);
  });
  document.addEventListener("keydown", (event) => {
    if (!fieldOf(event, "name") || event.isComposing || !["Enter", "Escape"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "Enter") saveName(event.target.dataset.id);
    else stopRenaming(event.target.dataset.id);
  });
})();
