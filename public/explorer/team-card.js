// game-audit: n/a shows the team as the page has it; no game rules of its own
// The team card: a picture of the whole party or of one build, to copy, save or share (sheet "card").
// Part of the Team Builder as columns: see team-columns.js. card-draw.js draws it, card-themes.js has its colours. It is
// made on the player's device; nothing is uploaded.
(() => {
  "use strict";

  const C = window.AniilogsTeamColumns;
  const T = () => window.AniilogsTeamParts;
  const Site = () => window.AniilogsParts;
  const Draw = () => window.AniilogsCardDraw;
  const Themes = () => window.AniilogsCardThemes;
  const { h, tx, word, actions, sheets } = C;

  const STORAGE_KEY = "aniilogs:team-card:v1";
  const QUALITY = Object.freeze({ 1: "#b8c4c2", 2: "#6fd08c", 3: "#4da3ff", 4: "#b57cff", 5: "#f2a93b" });
  const DESIGNS = Object.freeze({ party: () => tx("columns.card_whole_party", "Whole party"), build: () => tx("columns.card_one_build", "One build") });

  // ---- What is chosen
  // design and theme are remembered in this browser; slot: whom "One build" is about.
  const choice = { design: "party", theme: "element" };
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}");
    if (Object.hasOwn(DESIGNS, saved?.design)) choice.design = saved.design;
    if (typeof saved?.theme === "string") choice.theme = saved.theme;
  } catch {
    // the first ones
  }
  function remember() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
    } catch {
      // not saved; it still counts for this visit
    }
  }

  // The themes: from the Aniimo, the site's (the player's own one too, when that is the one in use), and made ones.
  const SITE_NAMES = { default: () => tx("common.night", "Night"), meadow: () => tx("common.meadow", "Meadow"), emberpup: () => tx("common.emberpup", "Emberpup"), pawney: () => tx("common.pawney", "Pawney"), custom: () => tx("common.custom", "Custom") };
  const NAMES = { element: () => tx("columns.card_element", "Its element"), own: () => tx("columns.card_own_colors", "Its own colors"), paper: () => tx("columns.card_paper", "Paper"), peach: () => tx("columns.card_peach", "Peach"), ink: () => tx("columns.card_ink", "Ink"), aurora: () => tx("columns.card_aurora", "Aurora") };
  const GROUPS = { aniimo: () => tx("columns.card_from_aniimo", "From the Aniimo"), site: () => tx("columns.card_from_site", "Site themes"), made: () => tx("columns.card_made", "Made for the card") };
  function looks() {
    const shell = window.AniiLogsTheme;
    const mine = shell?.readPreferences?.() || {};
    const site = Object.entries(shell?.PRESETS || {}).map(([id, { colors }]) => ({ ...Themes().siteLook(id, colors), name: (SITE_NAMES[id] || (() => id))() }));
    if (mine.theme === "custom" && mine.customTheme) site.push({ ...Themes().siteLook("custom", { ...shell.PRESETS.default.colors, ...mine.customTheme }), name: SITE_NAMES.custom() });
    const own = Themes().LOOKS.map((look) => ({ ...look, name: NAMES[look.id]() }));
    return [...own.filter(({ group }) => group === "aniimo"), ...site, ...own.filter(({ group }) => group === "made")];
  }

  // ---- The party, as the page shows it
  const lineOf = (svg, part = "path") => [...(svg?.querySelectorAll?.(part) || [])];
  function person(slot) {
    const a = C.at(slot);
    const support = C.isSupport(slot);
    const { skill: core, enhanced } = a.core ? C.coreNow(a) : {};
    const ultimate = T().skillsOf(a.form, "ultimate")[0];
    const held = a.item && T().data.held_item_catalog?.[a.item.itemId];
    const level = (n) => tx("common.lv_aniimolevel", "Lv {aniimoLevel}", { aniimoLevel: n });
    const entry = (skill) => skill && { name: word(skill.name), picture: C.asset(skill.icon), isCore: Boolean(skill.core), isUp: Boolean(skill.core && enhanced) };
    const skills = support ? [core] : [...T().skillPlaces(a.member, a.form).map((skill) => (skill && skill === a.core ? core : skill)), ultimate, ...(a.form.traits || [])];
    const elements = (a.entry.elements || []).map((element) => ({ picture: Site().iconUrl(element.name), color: Site().iconColor(element.name), level: element.level }));
    const sign = a.star > 0 && C.starOf(a);
    const mark = C.genderMark({ gender: a.gender }, { press: false });
    return {
      id: a.id, name: a.name, line: [C.formName(a.entry), T().roleWord(a.entry.role)].filter(Boolean).join(" · "),
      art: Site().art(a.id, "large"), head: a.entry.icon ? C.asset(a.entry.icon) : "",
      elements, signs: [...(a.entry.role ? [{ picture: Site().iconUrl(a.entry.role), color: Site().iconColor(a.entry.role) }] : []), ...elements], big: elements[0]?.picture || "",
      level: level(a.level), cp: C.cpText(a),
      star: sign && { stage: a.star, room: Number(sign.getAttribute("viewBox").split(" ")[2]) / 2, parts: lineOf(sign).map((path) => ({ kind: path.getAttribute("class").slice(3), line: path.getAttribute("d") })).filter(({ line }) => line) },
      gender: mark && { isMale: a.gender === "m", line: lineOf(mark)[0].getAttribute("d") },
      letters: T().PERSONALITY_PAIRS.map((pair) => pair.find((letter) => a.letters.includes(letter))).filter(Boolean).map((letter) => ({ letter, isPink: C.tint(letter) === "is-pink" })),
      kit: [...skills.map(entry).filter(Boolean), ...(held ? [{ name: held.name, picture: C.asset(held.icon), item: { color: QUALITY[held.quality] || QUALITY[1], level: level(a.item.level) } }] : [])],
      bars: C.STATS.map(([stat, picture]) => ({ ...a.bars.find((bar) => bar.stat === stat), label: word(stat), picture: C.asset(`assets/game-icons/stat-${picture}.png`) })),
    };
  }
  const party = () => ({ name: C.team()?.name || C.firstName(C.mode().id), mode: C.mode().name(), members: C.filled().map(person) });

  // ---- Drawing
  // view: the picture that is shown, and for what it was made; colours: what was found in the Aniimo's pictures.
  const view = { made: "", wanted: "", url: "", blob: null, shape: [1, 1], failed: false, slot: 0, colours: new Map() };
  const lookNow = () => looks().find(({ id }) => id === choice.theme) || looks()[0];
  const heroSlot = () => (C.filled().includes(view.slot) ? view.slot : C.filled()[0]);

  // Draws it when something it shows has changed. The sheet shows the last picture until the new one is there.
  function keepUp() {
    const look = lookNow();
    const card = { design: choice.design, hero: Math.max(0, C.filled().indexOf(heroSlot())), party: party(), look, family: window.getComputedStyle(document.body).fontFamily, num: C.num };
    const wanted = JSON.stringify([card.design, choice.design === "build" && card.hero, card.party, look.id, look.of({ elements: [] })]);
    if (view.wanted === wanted) return;
    view.wanted = wanted;
    view.failed = false;
    view.shape = Draw().size(card);
    (async () => {
      let done = null;
      try {
        const { canvas, colours } = await Draw().draw(card);
        done = { blob: await Draw().toBlob(canvas), colours };
      } catch {
        // said in the sheet
      }
      if (view.wanted !== wanted) return;   // something else was chosen meanwhile
      if (view.url) URL.revokeObjectURL(view.url);
      Object.assign(view, { made: done ? wanted : "", url: done ? URL.createObjectURL(done.blob) : "", blob: done?.blob || null, failed: !done });
      done?.colours.forEach((found, id) => view.colours.set(id, found));
      if (document.querySelector('.tc-sheet[open][data-sheet="card"]')) C.changeSheet({});
    })();
  }

  const fileName = () => `${(choice.design === "build" ? C.at(heroSlot()).name : party().name).replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/gu, "") || "party"}-aniilogs.png`;
  const fileOf = () => (view.blob && typeof File === "function" ? new File([view.blob], fileName(), { type: "image/png" }) : null);
  const canShare = () => { const file = fileOf(); return Boolean(file && navigator.canShare?.({ files: [file] })); };

  // ---- The sheet
  function swatch(look) {
    const first = C.at(choice.design === "build" ? heroSlot() : C.filled()[0]);
    const t = Themes().tokens(look.of({ elements: (first.entry.elements || []).map(({ name }) => ({ color: Site().iconColor(name) })), colours: view.colours.get(first.id) }));
    return h`<i class="tca-swatch" style="--a:${t.ground};--b:${t.disc};--c:${t.accent}"></i>`;
  }
  sheets.card = () => {
    if (!C.filled().length || C.isDuel()) return null;
    keepUp();
    const all = looks();
    const isReady = view.made === view.wanted;
    const pressed = (on) => String(Boolean(on));
    return {
      className: "tca-sheet",
      title: tx("columns.team_card", "Team card"),
      focus: '[data-do="cardDesign"][aria-pressed="true"]',
      body: h`<div class="tca" data-i18n-skip>
        <div class="tca-stage"><div class="tca-show ${!isReady && "is-drawing"}" style="--wide:${view.shape[0]};--high:${view.shape[1]}" aria-busy="${pressed(!isReady && !view.failed)}">${view.url ? h`<img src="${view.url}" alt="${tx("columns.team_card", "Team card")}: ${choice.design === "build" ? C.at(heroSlot()).name : party().name}"/>`
          : h`<p class="tc-note" role="status">${view.failed ? tx("team.the_card_could_not_be_drawn", "The card could not be drawn.") : tx("team.drawing_card", "Drawing card…")}</p>`}</div></div>
        <div class="tca-choices">
          <div class="tca-designs" role="group" aria-label="${tx("columns.team_card", "Team card")}">${Object.entries(DESIGNS).map(([id, name]) => h`<button type="button" class="tc-btn ${choice.design === id && "is-on"}" data-do="cardDesign" data-id="${id}" aria-pressed="${pressed(choice.design === id)}">${name()}</button>`)}</div>
          ${choice.design === "build" && C.filled().length > 1 && h`<div class="tca-who" data-key="who" role="group">${C.filled().map((slot) => h`<button type="button" class="${slot === heroSlot() && "is-on"}" data-do="cardWho" data-slot="${slot}" aria-pressed="${pressed(slot === heroSlot())}" style="--el:${C.at(slot).color}">${C.figure(C.at(slot).id, { size: "small" })}<span>${C.at(slot).name}</span></button>`)}</div>`}
          ${Object.entries(GROUPS).map(([group, name]) => h`<div class="tca-themes" data-key="${group}" role="group" aria-label="${name()}"><h3>${name()}</h3><div>${all.filter((look) => look.group === group).map((look) => h`<button type="button" class="${look.id === lookNow().id && "is-on"}" data-do="cardTheme" data-id="${look.id}" aria-pressed="${pressed(look.id === lookNow().id)}">${swatch(look)}<span>${look.name}</span></button>`)}</div></div>`)}
          <p class="tc-note">${tx("columns.card_private", "Made on your device. Nothing is uploaded.")}</p></div></div>`,
      foot: h`<div class="tca-do" data-i18n-skip>${navigator.clipboard?.write && window.ClipboardItem && h`<button type="button" class="tc-btn is-strong" data-do="cardCopy" aria-disabled="${pressed(!isReady)}">${tx("team.copy_image", "Copy image")}</button>`}
        ${isReady && view.url ? h`<a class="tc-btn" data-key="save" href="${view.url}" download="${fileName()}">${tx("team.save_png", "Save PNG")}</a>` : h`<button type="button" class="tc-btn" data-key="wait" aria-disabled="true">${tx("team.save_png", "Save PNG")}</button>`}
        ${isReady && canShare() && h`<button type="button" class="tc-btn" data-do="cardShare">${tx("team.share", "Share…")}</button>`}</div>`,
    };
  };

  function choose(change) {
    Object.assign(choice, change);
    remember();
    C.changeSheet({});
  }
  Object.assign(actions, {
    card: () => {
      if (!C.filled().length) return C.toast(tx("columns.nobody_in_team", "Nobody is in this team yet."));
      const main = T().mainSlot();
      view.slot = main !== null && C.filled().includes(main) ? main : T().model.activeSlot;
      return C.openSheet("card");
    },
    cardDesign: ({ id }) => choose({ design: id }),
    cardTheme: ({ id }) => choose({ theme: id }),
    cardWho: ({ slot }) => {
      view.slot = Number(slot);
      C.changeSheet({});
    },
    cardCopy: async () => {
      try {
        await navigator.clipboard.write([new window.ClipboardItem({ "image/png": view.blob })]);
        C.toast(tx("team.copied_paste_it_anywhere", "Copied. Paste it anywhere."));
      } catch {
        C.toast(tx("team.your_browser_didn_t_allow_copying", "Your browser didn't allow copying the picture. Save it instead."));
      }
    },
    cardShare: async () => {
      try {
        await navigator.share({ files: [fileOf()] });
      } catch {
        // closed without sharing
      }
    },
  });
})();
