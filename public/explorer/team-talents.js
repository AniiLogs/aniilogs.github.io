// game-audit: 1.2.4238634 2026-12-30 how Egg Heist's talents count (rob_egg_talent_new_data): all before one at level 1 or more, a Combat Role's talents only with a main Aniimo of that role
// Egg Heist's talents: the strip above the columns and the board (sheet "talents").
// Part of the Team Builder as columns: see team-columns.js.
//
// The talents, their places, values and texts come with team_builder_data.json (`egg_talents`, made from the game's
// table); without it nothing shows. What a team has learned is model.talents { talent id: level }. A value is what the
// talent gives at that level, not what the level adds.
(() => {
  "use strict";

  const C = window.AniilogsTeamColumns;
  const T = () => window.AniilogsTeamParts;
  const { h, tx, num, actions, sheets, pieces } = C;

  // ---- The talents -----------------------------------------------------------------------------

  // { halves: [{ name, all }], list, byId, all, rows }, worked out once for the data the page has; null without talents.
  // all: how many levels there are
  let known = null;
  let knownOf = null;
  function board() {
    const data = T().data?.egg_talents;
    if (!data?.talents?.length) return null;
    if (knownOf !== data) {
      const list = data.talents;
      const levels = (rows) => rows.reduce((sum, talent) => sum + talent.levels, 0);
      known = {
        list,
        byId: new Map(list.map((talent) => [talent.id, talent])),
        halves: data.halves.map(({ name }, half) => ({ name, all: levels(list.filter((talent) => talent.half === half)) })),
        all: levels(list),
        rows: Math.max(...list.map((talent) => talent.row)),
      };
      knownOf = data;
    }
    return known;
  }

  // The game's text in the player's language.
  const say = ({ uid, text }) => window.AniipediaI18n?.translateUid?.(uid, text) ?? text;

  const learned = () => T().model.talents || {};
  const levelOf = (talent, levels = learned()) => Math.max(0, Math.min(talent.levels, Math.floor(Number(levels[talent.id])) || 0));
  const count = (half = null) => board().list.reduce((sum, talent) => sum + (half === null || talent.half === half ? levelOf(talent) : 0), 0);
  const mainRole = () => T().entryForForm(C.member(T().mainSlot() ?? 0)?.formId)?.role;
  const counts = (talent) => !talent.role || talent.role === mainRole();
  const isOpen = (talent, levels = learned()) => talent.needs.every((id) => levelOf(board().byId.get(id), levels) > 0);

  // What has to be learned before a talent and isn't yet, the first one first.
  function missing(talent, levels, found = []) {
    talent.needs.map((id) => board().byId.get(id)).filter((before) => !levelOf(before, levels) && !found.includes(before)).forEach((before) => {
      missing(before, levels, found);
      if (!found.includes(before)) found.push(before);
    });
    return found;
  }
  // What is learned and can't stay without it.
  function hanging(talent, levels, found = []) {
    board().list.filter((next) => next.needs.includes(talent.id) && levelOf(next, levels) && !found.includes(next)).forEach((next) => {
      found.push(next);
      hanging(next, levels, found);
    });
    return found;
  }

  // Plain sums, one for each text of the game: Load Upgrade I, II and III are one line. [{ talent, amount, of, total }]
  // of: how many of the `total` talents with this text are learned
  function sums(half) {
    const rows = new Map();
    board().list.filter((talent) => talent.half === half).forEach((talent) => {
      const key = talent.text.text.toLowerCase();
      const row = rows.get(key) || rows.set(key, { talent, amount: 0, of: 0, total: 0 }).get(key);
      const level = levelOf(talent);
      row.total += 1;
      if (level) row.of += 1;
      if (level && talent.values) row.amount += talent.values[level - 1];
    });
    return [...rows.values()].filter((row) => row.of);
  }

  // What the strip names: the talents with one of these signs together.
  const TILES = [
    [{ sign: "luck", signs: ["luck"], name: () => tx("columns.luck", "Luck") },
      { sign: "bag", signs: ["bag"], name: () => tx("explorer.fact_load", "Load"), unit: (n) => tx("explorer.value_kg", "{value} kg", { value: n }) },
      { sign: "find", signs: ["find"], name: () => tx("columns.item_search", "Item search") }],
    [{ sign: "sword", signs: ["sword"], name: () => tx("columns.physical_damage", "Physical damage"), short: () => tx("team.physical", "Physical") },
      { sign: "star", signs: ["star"], name: () => tx("columns.magical_damage", "Magical damage"), short: () => tx("common.magical", "Magical") },
      { sign: "heart", signs: ["heart"], name: () => tx("team.stat_hp", "HP") }],
  ];
  const amountOf = (tile) => board().list.filter((talent) => tile.signs.includes(talent.sign) && counts(talent))
    .reduce((sum, talent) => sum + (levelOf(talent) ? talent.values[levelOf(talent) - 1] : 0), 0);

  // They count in the numbers of the page: all that raise something, except what only works under a condition.
  C.gives.push(() => (board()?.list || []).filter((talent) => talent.adds && !talent.only_if && levelOf(talent) && counts(talent)).flatMap((talent) => {
    const at = levelOf(talent) - 1;
    const value = talent.gives ? talent.gives[at] : talent.values[at] / (talent.percent ? 100 : 1);
    return talent.adds.map((key) => ({ key, value, source: say(talent.name), from: "talents" }));
  }));

  // ---- Changes ---------------------------------------------------------------------------------

  // The open sheet. picked: the chosen talent of each half; tapped: the one that was pressed last, a second press on it
  // adds a level; sums: a phone shows the sums in place of the board; note: what the last change did besides
  let view = { half: 0, picked: [0, 0], tapped: 0, sums: false, note: "", undo: [] };
  const STEPS_KEPT = 200;

  function put(levels) {
    view.undo = [...view.undo, learned()].slice(-STEPS_KEPT);
    keep(levels);
  }
  const keep = (levels) => T().changeTeam((model) => {
    if (Object.keys(levels).length) model.talents = levels;
    else delete model.talents;
  });

  const names = (talents) => {
    const first = talents.slice(0, 2).map((talent) => say(talent.name)).join(", ");
    return talents.length > 2 ? tx("columns.names_and_more", "{names} and {n, plural, one {# other} other {# others}}", { names: first, n: talents.length - 2 }) : first;
  };

  // Learning one learns what has to be there before it, taking one back takes back what hangs on it.
  function setLevel(talent, wanted) {
    const levels = { ...learned() };
    const now = levelOf(talent);
    const next = Math.max(0, Math.min(talent.levels, wanted));
    view.note = "";
    if (next === now) {
      if (now === talent.levels) view.note = tx("columns.talent_full", "It is at its highest level.");
      C.changeSheet({});
      return;
    }
    if (next) {
      const before = missing(talent, levels);
      before.forEach((other) => { levels[other.id] = 1; });
      levels[talent.id] = next;
      if (before.length) view.note = tx("columns.talents_also_learned", "Also learned: {names}.", { names: names(before) });
    } else {
      const lost = hanging(talent, levels);
      [talent, ...lost].forEach((other) => { delete levels[other.id]; });
      if (lost.length) view.note = tx("columns.talents_also_lost", "Also taken back: {names}.", { names: names(lost) });
    }
    put(levels);
  }

  function setHalf(all) {
    const levels = { ...learned() };
    board().list.filter((talent) => talent.half === view.half).forEach((talent) => {
      if (all) levels[talent.id] = talent.levels;
      else delete levels[talent.id];
    });
    const half = say(board().halves[view.half].name);
    view.note = all ? tx("columns.talents_all_learned", "{half}: everything is learned now.", { half }) : tx("columns.talents_none_learned", "{half}: nothing is learned now.", { half });
    put(levels);
  }

  // The one a half starts with: the first that can be learned further.
  function firstOf(half) {
    const own = board().list.filter((talent) => talent.half === half);
    return own.find((talent) => isOpen(talent) && levelOf(talent) < talent.levels) || own[0];
  }
  const picked = () => board().byId.get(view.picked[view.half]) || firstOf(view.half);
  function pick(talent) {
    view.picked[view.half] = talent.id;
    view.tapped = talent.id;
    view.note = "";
  }
  // The keyboard goes along with what is chosen.
  const focusOn = (selector) => document.querySelector(`.tc-sheet ${selector}`)?.focus();
  function openHalf(half) {
    Object.assign(view, { half, tapped: 0, note: "", sums: false });
    C.changeSheet({});
  }

  Object.assign(actions, {
    talents: () => {
      view = { half: 0, picked: [firstOf(0).id, firstOf(1).id], tapped: 0, sums: false, note: "", undo: [] };
      C.openSheet("talents");
      document.querySelector(".tc-sheet .tce-node.is-picked")?.scrollIntoView({ block: "center" });
    },
    talentHalf: ({ half }) => { if (Number(half) !== view.half) openHalf(Number(half)); },
    talentPick: ({ id }) => {
      const talent = board().byId.get(Number(id));
      if (view.tapped === talent.id) return setLevel(talent, levelOf(talent) + 1);
      pick(talent);
      return C.changeSheet({});
    },
    talentStep: ({ by }) => setLevel(picked(), levelOf(picked()) + Number(by)),
    talentLevel: ({ level }) => setLevel(picked(), Number(level)),
    talentAll: ({ all }) => setHalf(all === "1"),
    talentUndo: () => {
      const levels = view.undo[view.undo.length - 1];
      view.undo = view.undo.slice(0, -1);
      view.note = "";
      keep(levels);
    },
    talentSums: () => {
      view.sums = !view.sums;
      C.changeSheet({});
    },
  });

  document.addEventListener("keydown", (event) => {
    const node = event.target.closest?.(".tc :is(.tce-node, .tce-half)");
    if (!node || event.ctrlKey || event.altKey || event.metaKey) return;
    const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] || [0, 0];
    if (node.matches(".tce-half")) {
      if (!x) return;
      event.preventDefault();
      openHalf((view.half + 1) % board().halves.length);
      focusOn(".tce-half[tabindex=\"0\"]");
      return;
    }
    const by = { "+": 1, "=": 1, "-": -1 }[event.key];
    if (by) {
      event.preventDefault();
      setLevel(picked(), levelOf(picked()) + by);
      return;
    }
    if (!x && !y) return;
    event.preventDefault();
    // the nearest one that way; what lies straight ahead comes before what is closer but to the side
    const from = picked();
    const way = (talent) => (x ? Math.abs(talent.row - from.row) * 3 + Math.abs(talent.column - from.column) : Math.abs(talent.row - from.row) + Math.abs(talent.column - from.column) * 3);
    const [next] = board().list.filter((talent) => talent.half === view.half && (x ? (talent.column - from.column) * x > 0 : (talent.row - from.row) * y > 0))
      .sort((left, right) => way(left) - way(right));
    if (!next) return;
    pick(next);
    C.changeSheet({});
    focusOn(".tce-node.is-picked");
  });

  // ---- Small pieces ----------------------------------------------------------------------------

  // The signs, our own drawings on 24 by 24.
  const CLOVER = "M8.6 5.2a3.3 3.3 0 1 0 0 6.6h3.2V8.4a3.2 3.2 0 0 0-3.2-3.2z"
      + "M15.4 5.2a3.3 3.3 0 1 1 0 6.6h-3.2V8.4a3.2 3.2 0 0 1 3.2-3.2z"
      + "M8.6 18.4a3.3 3.3 0 1 1 0-6.6h3.2v3.4a3.2 3.2 0 0 1-3.2 3.2z"
      + "M15.4 18.4a3.3 3.3 0 1 0 0-6.6h-3.2v3.4a3.2 3.2 0 0 0 3.2 3.2z";
  const EGG = "M12 2.8c4 0 7.2 5.9 7.2 10.8a7.2 7.2 0 0 1-14.4 0C4.8 8.7 8 2.8 12 2.8z";
  const SHIELD = "M12 2.8l8 2.9v6.1c0 5-3.9 8-8 9.4-4.1-1.4-8-4.4-8-9.4V5.7z";
  const DROP = "M12 2.8s6.5 6.7 6.5 11.7a6.5 6.5 0 0 1-13 0C5.5 9.5 12 2.8 12 2.8z";
  const BOLT = "M13 2.8L5.5 13.6H11l-1 7.6 7.9-11.2H12z";
  const STAR = "M12 2.8l2.8 5.9 6.4.8-4.7 4.5 1.2 6.4L12 17.2l-5.7 3.2 1.2-6.4-4.7-4.5 6.4-.8z";
  const BOTH_SIDES = "M3.2 5.5c-2 4-2 9 0 13M20.8 5.5c2 4 2 9 0 13";
  const SIGNS = {
    find: "M10.5 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14M15.6 15.6L21 21",
    egg: EGG + "M8.5 13.5l2.5 2.5 4.5-5",
    bag: "M6 10.5a6 6 0 0 1 12 0V20.5H6zM9.3 5V4.2a2.7 2.7 0 0 1 5.4 0V5M9 14.5h6",
    safe: "M3.5 4h17v14.5h-17zM12 8a3.2 3.2 0 1 0 0 6.4A3.2 3.2 0 0 0 12 8M7 18.5V21M17 18.5V21",
    bolt: BOLT,
    luck: CLOVER + "M12.5 14l1.8 7.4",
    eggrun: EGG + "M8.5 13.5h7M12.8 10.7l2.8 2.8-2.8 2.8",
    boltback: "M20.5 12a8.5 8.5 0 1 1-2.6-6.1M20.5 2.8v4.7h-4.7M12.8 7.5l-3.3 5h3.4l-.7 4",
    shop: "M4.5 4h15l1.7 5.5H2.8zM4.5 9.5v11h15v-11M10 20.5V14h4v6.5",
    unit: SHIELD + "M8 11.5h8",
    slots: "M3.5 3.5h17v17h-17zM12 8v8M8 12h8",
    amp: "M5 14.5l7-7 7 7M5 20l7-7 7 7M12 7V2.5",
    weight: "M6 9h12l2.5 11.5h-17zM12 9a3 3 0 1 1 .1 0",
    egghp: EGG + "M8.5 13.5h7",
    swim: "M2 8.5c2.5-3 4.5-3 7 0s4.5 3 7 0 4-2.7 6-1M2 15.5c2.5-3 4.5-3 7 0s4.5 3 7 0 4-2.7 6-1",
    dash: "M4 5l7 7-7 7M12 5l7 7-7 7",
    luckall: CLOVER + BOTH_SIDES,
    eggup: EGG + "M12 10v7M8.5 13.5h7",
    sprint: "M14 4.5l7 7.5-7 7.5M10 8H3M12 12H2M10 16H3",
    luckstar: "M8 5.8a2.7 2.7 0 1 0 0 5.4h2.7V8.5A2.7 2.7 0 0 0 8 5.8zM8 16.6a2.7 2.7 0 1 1 0-5.4h2.7v2.7A2.7 2.7 0 0 1 8 16.6z"
      + "M13.4 16.6a2.7 2.7 0 1 0 0-5.4h-2.7v2.7a2.7 2.7 0 0 0 2.7 2.7z"
      + "M17.5 2.5c.5 3 1.5 4 4.5 4.5-3 .5-4 1.5-4.5 4.5-.5-3-1.5-4-4.5-4.5 3-.5 4-1.5 4.5-4.5z",
    gem: "M6.5 4h11L22 9.8 12 20.8 2 9.8zM2 9.8h20M9 9.8l3 11 3-11L12 4z",
    boltall: BOLT + BOTH_SIDES,
    run: "M13 5l7 7-7 7M3 12h16M3 7h5M3 17h5",
    team: "M8 4.5a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4M2.5 19.5c0-7 11-7 11 0M16.5 5.5a2.7 2.7 0 1 0 0 5.4"
      + "M17 13.5c3 0 4.8 2 4.8 5",
    gift: "M3.5 8.5h17v4h-17zM5.5 12.5v8h13v-8M12 8.5v12M12 8.5c-5.5 0-5.5-5-2.5-5 2.5 0 2.5 5 2.5 5z"
      + "M12 8.5c5.5 0 5.5-5 2.5-5-2.5 0-2.5 5-2.5 5z",
    sword: "M20.8 3.2v4.3L11 17.3 6.7 13 16.5 3.2zM4.5 11.5l8 8M7.7 16.3L3 21",
    shield: SHIELD,
    star: "M12 2c1 6.2 3.8 9 10 10-6.2 1-9 3.8-10 10-1-6.2-3.8-9-10-10 6.2-1 9-3.8 10-10z",
    shieldstar: SHIELD + "M12 7c.5 3.2 1.5 4.2 4.5 4.7-3 .5-4 1.5-4.5 4.7-.5-3.2-1.5-4.2-4.5-4.7 3-.5 4-1.5 4.5-4.7z",
    shields: SHIELD + "M12 7.5v8M8 11.5h8",
    heart: "M12 20.5S3 15 3 8.8A4.6 4.6 0 0 1 12 7.3a4.6 4.6 0 0 1 9 1.5C21 15 12 20.5 12 20.5z",
    swords: "M4 3.5l13.5 13.5M20 3.5L6.5 17M14 19.5l5.5-5.5M4.5 14l5.5 5.5M17.5 17.5l3 3M6.5 17.5l-3 3",
    crack: SHIELD + "M13 3l-3.5 7 5 2.5L11.5 21",
    drop: DROP + "M12 17.5v-6M9.3 14l2.7-2.7 2.7 2.7",
    aim: "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14M12 1.8V8M12 16v6.2M1.8 12H8M16 12h6.2",
    broken: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M13.5 3.2L9.5 10l5 2.5-3 8.3",
    dropshield: SHIELD + "M12 6.5s3.5 3.6 3.5 6.3a3.5 3.5 0 0 1-7 0C8.5 10.1 12 6.5 12 6.5z",
    shieldnear: SHIELD + "M8.3 9.5l3.7 3.7 3.7-3.7M12 13V6.5",
    cross: "M9 3.5h6V9h5.5v6H15v5.5H9V15H3.5V9H9z",
    swordhp: "M20.8 3.2v3.6L12.5 15 9 11.5l8.3-8.3zM7 10.5l6.5 6.5M10 14l-3 3"
      + "M6.3 21.5s-4-2.3-4-5c0-2.2 3-2.6 4-.5 1-2.1 4-1.7 4 .5 0 2.7-4 5-4 5z",
    burst: "M12 2l2.4 5.5L20 5l-2.5 5.6L22 13l-5 1.8L18 20l-5-2.3L10.5 22 9 17.5 3.5 19 6 14l-4-3 5-1L6 4.5 10 7.5z",
    ultup: STAR + "M12 9v5.5M9.3 11.8h5.4",
    ult: STAR,
    cell: "M2.5 7.5h16v9h-16zM21.5 10.5v3M11.5 8.5l-3 3.7h4l-3 3.5",
    ultback: "M20.8 12a8.8 8.8 0 1 1-2.7-6.3M20.8 2.5v4.8H16M12 7.5l1.4 3 3.3.4-2.4 2.3.6 3.3-2.9-1.6-2.9 1.6.6-3.3-2.4-2.3 3.3-.4z",
    cellup: "M2.5 7.5h16v9h-16zM21.5 10.5v3M10.5 9.5v5M8 12h5",
  };

  const sign = (name) => h`<svg class="tce-sign" viewBox="0 0 24 24" aria-hidden="true"><path d="${SIGNS[name] || STAR}"/></svg>`;
  const roleSign = (role) => {
    const node = window.AniilogsParts.icon(role);
    node.title = T().roleWord(role);
    return node;
  };
  const ofTotal = (n, total) => tx("explorer.card_n_of_total", "{n} of {total}", { n, total });

  const written = (value, percent) => `${(Math.round(value * 100) / 100).toLocaleString(window.AniipediaI18n?.intlLocale)}${percent ? "%" : ""}`;
  // The game's sentence with the value in its place.
  function sentence(talent, value) {
    const [before, after] = say(talent.text).split("{0}");
    if (after === undefined) return before;
    const plus = /[+\-−]$/u.exec(before)?.[0] || "";
    return [before.slice(0, before.length - plus.length), h`<b>${plus}${written(value, talent.percent)}</b>`, after];
  }

  function tile(entry, short = false) {
    const { percent } = board().list.find((talent) => entry.signs.includes(talent.sign));
    const value = `+${written(amountOf(entry), percent)}`;
    return h`<span class="tce-tile">${sign(entry.sign)}<b>${entry.unit ? entry.unit(value) : value}</b><small>${short && entry.short ? entry.short() : entry.name()}</small></span>`;
  }

  // ---- The strip above the columns ---------------------------------------------------------------

  pieces.talents = () => {
    if (T().model.mode !== "eggheist" || !board()) return null;
    const now = count();
    const { all } = board();
    return h`<div class="tce-place" data-i18n-skip><div class="tce-strips"><button type="button" class="tce-strip" data-do="talents" aria-haspopup="dialog">
      <span class="tce-state"><strong><span class="tce-long">${tx("explorer.uses_raid_talent", "Egg Heist talents")}</span><span class="tce-short">${tx("team.bonus_talents", "Talents")}</span></strong><span><span class="tce-long">${ofTotal(now, all)}</span><span class="tce-short">${now}/${all}</span></span><i><u style="width:${(now / all) * 100}%"></u></i></span>
      <span class="tce-tiles">${now ? [...TILES[1], ...TILES[0]].map((entry) => tile(entry)) : h`<span class="tce-hint">${tx("columns.talents_hint", "Enter what you have learned in the game and see what it adds up to.")}</span>`}</span>
      <span class="tce-go" aria-hidden="true">›</span></button>${pieces.gear?.()}</div></div>`;
  };

  // ---- The sheet -------------------------------------------------------------------------------

  // From the middle of one talent down, across and into the next one; one row is 1 high, one column 2 wide.
  const line = (before, talent) => {
    const [x, y] = [before.column * 2 - 1, before.row - 1];
    return `M${x} ${y}V${y + 0.62}H${talent.column * 2 - 1}V${talent.row - 1}`;
  };

  function talentBoard(half) {
    const { list, byId, rows } = board();
    const own = list.filter((talent) => talent.half === half);
    const lines = (state) => own.flatMap((talent) => talent.needs.map((id) => ({ talent, before: byId.get(id) })))
      .filter(({ talent, before }) => (levelOf(talent) ? "learned" : levelOf(before) ? "open" : "") === state)
      .map(({ talent, before }) => line(before, talent)).join("");
    const now = picked();
    const node = (talent) => {
      const level = levelOf(talent);
      const isPicked = talent === now;
      const locked = !level && !isOpen(talent);
      const beside = own.some((other) => other.row === talent.row && Math.abs(other.column - talent.column) === 1);
      return h`<button type="button" class="tce-node ${talent.big && "is-big"} ${level > 0 && "is-learned"} ${level === talent.levels && "is-full"} ${locked && "is-locked"} ${!counts(talent) && "is-off"} ${isPicked && "is-picked"} ${!beside && "has-room"} ${[1, 5].includes(talent.column) && "is-edge"}" data-key="${talent.id}" data-do="talentPick" data-id="${talent.id}" style="grid-area:${talent.row}/${talent.column};--part:${(level / talent.levels) * 100}%" tabindex="${isPicked ? 0 : -1}" aria-pressed="${String(isPicked)}" title="${say(talent.name)}">
        <span class="tce-disc">${sign(talent.sign)}${talent.role && h`<span class="tce-role">${roleSign(talent.role)}</span>`}<b>${level}/${talent.levels}</b></span><span class="tce-name">${say(talent.name)}</span>${locked && h`<span class="tc-vh">${tx("columns.talent_locked", "Locked")}</span>`}</button>`;
    };
    return h`<div class="tce-board" id="tceBoard" role="tabpanel" aria-labelledby="tceHalf${half}" data-key="half-${half}">
      <div class="tce-tools"><button type="button" class="tc-btn" data-do="talentAll" data-all="1" aria-disabled="${String(count(half) === board().halves[half].all)}">${tx("columns.learn_all", "Learn all")}</button>
        <button type="button" class="tc-btn" data-do="talentAll" data-all="0" aria-disabled="${String(!count(half))}">${tx("common.clear", "Clear")}</button>
        <button type="button" class="tc-btn tce-undo" data-do="talentUndo" aria-disabled="${String(!view.undo.length)}">${tx("common.undo", "Undo")}</button></div>
      <div class="tce-grid" style="--rows:${rows}"><svg class="tce-lines" viewBox="0 0 10 ${rows - 1}" preserveAspectRatio="none" aria-hidden="true"><path d="${lines("")}"/><path class="is-open" d="${lines("open")}"/><path class="is-learned" d="${lines("learned")}"/></svg>${own.map(node)}</div></div>`;
  }

  // The chosen talent: its level, what each level gives, the game's text.
  function chosen() {
    const talent = picked();
    const level = levelOf(talent);
    const shown = Math.max(1, level);
    const before = level ? [] : missing(talent, learned());
    const role = talent.role && T().roleWord(talent.role);
    return h`<div class="tce-chosen"><div class="tce-head">${sign(talent.sign)}<strong>${say(talent.name)}</strong>
        <button type="button" data-do="talentStep" data-by="-1" aria-disabled="${String(!level)}" aria-label="${tx("columns.one_level_less", "One level less")}">−</button><b>${level}/${talent.levels}</b>
        <button type="button" data-do="talentStep" data-by="1" aria-disabled="${String(level === talent.levels)}" aria-label="${tx("columns.one_level_more", "One level more")}">+</button></div>
      <div class="tce-levels">${Array.from({ length: talent.levels }, (_, index) => index + 1).map((step) => h`<button type="button" class="${step === level ? "is-on" : step < level && "is-past"}" data-do="talentLevel" data-level="${step}" aria-pressed="${String(step === level)}">${talent.values
        ? h`<span class="tc-vh">${tx("explorer.level_n", "Level {n}", { n: step })}: </span><b>${written(talent.values[step - 1], talent.percent)}</b>` : h`<b>${tx("explorer.level_n", "Level {n}", { n: step })}</b>`}</button>`)}</div>
      <div class="tce-text"><p>${talent.levels > 1 && h`<span class="tce-at">${tx("explorer.level_n", "Level {n}", { n: shown })}</span>`}${sentence(talent, talent.values?.[shown - 1])}</p>
        <p class="tce-more" role="status">${view.note ? h`<b>${view.note}</b>`
          : [role && !counts(talent) && h`<span class="is-bad">${tx("columns.talent_needs_role", "Counts only with a {role} Aniimo as the main one.", { role })} </span>`,
            before.length > 0 ? h`<span>${tx("columns.talent_also_learns", "Also learns: {names}.", { names: names(before) })}</span>`
              : role && counts(talent) && h`<span class="is-good">${tx("columns.talent_counts", "Counts: your main Aniimo is {role}.", { role })}</span>`]}</p></div></div>`;
  }

  // Everything the learned talents of this half give, and greyed what waits for a main Aniimo of the other role.
  function sumList(half) {
    const rows = sums(half);
    const row = ({ talent, amount, of, total }, off) => h`<li class="${off && "is-off"}">${sign(talent.sign)}<span>${sentence(talent, amount)}</span>${!talent.values && total > 1 && h`<small>${ofTotal(of, total)}</small>`}</li>`;
    const waiting = [...new Set(rows.filter(({ talent }) => !counts(talent)).map(({ talent }) => talent.role))];
    return h`<div class="tce-sums" id="tceSums" tabindex="0" role="region" aria-labelledby="tceSumsTitle"><h3 id="tceSumsTitle">${tx("columns.talents_give_now", "What they give now")}</h3>
      ${rows.length ? h`<ul>${rows.filter(({ talent }) => counts(talent)).map((entry) => row(entry, false))}</ul>` : h`<p class="tc-note">${tx("columns.talents_nothing", "Nothing yet. Press a talent, then +.")}</p>`}
      ${waiting.map((role) => h`<h3 class="is-off">${roleSign(role)}<span>${tx("columns.talents_other_role", "Only with a {role} Aniimo as the main one", { role: T().roleWord(role) })}</span></h3>
        <ul>${rows.filter(({ talent }) => talent.role === role && !counts(talent)).map((entry) => row(entry, true))}</ul>`)}
      <p class="tc-note">${tx("columns.talents_note", "Values are simply added up. What raises stats or damage counts in the numbers on the page, except what only works under a condition.")}</p></div>`;
  }

  sheets.talents = () => {
    if (!board()) return null;
    const { halves, all } = board();
    const { half } = view;
    return {
      className: "tce-sheet",
      focus: ".tce-node.is-picked",
      head: h`<div class="tce-title" data-i18n-skip><h2 id="tcSheetTitle">${tx("explorer.uses_raid_talent", "Egg Heist talents")}</h2><span class="tce-total">${ofTotal(count(), all)}</span>
        <div class="tce-halves" role="tablist" aria-labelledby="tcSheetTitle">${halves.map((entry, index) => h`<button type="button" class="tc-chip tce-half" role="tab" id="tceHalf${index}" data-do="talentHalf" data-half="${index}" aria-selected="${String(index === half)}" aria-controls="tceBoard" tabindex="${index === half ? 0 : -1}"><b>${say(entry.name)}</b><small>${ofTotal(count(index), entry.all)}</small></button>`)}</div></div>`,
      body: h`<div class="tce" data-i18n-skip><div class="tce-parts ${view.sums && "has-sums"}">${talentBoard(half)}${chosen()}
        <div class="tce-quick">${TILES[half].map((entry) => tile(entry, true))}<button type="button" class="tc-btn" data-do="talentSums" aria-expanded="${String(view.sums)}" aria-controls="tceSums">${view.sums ? tx("team.bonus_talents", "Talents") : tx("columns.talent_sums", "Totals")}</button></div>${sumList(half)}</div></div>`,
    };
  };
})();
