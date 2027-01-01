// game-audit: 1.2.4238634 2026-12-30 what the player wears in Egg Heist (robegg_equip_data, robegg_chip_data, robegg_chip_slot_data): Attack Amplifier, Protective Unit, their chips and main attribute
// Egg Heist's gear, the player's own: the button beside the talents and the sheet "gear".
// Part of the Team Builder as columns: see team-columns.js.
//
// Pieces, chips, their values and texts come with team_builder_data.json (`egg_gear`, made from the game's tables);
// without it nothing shows. What is worn is model.gear, see normalizeGear in team-builder.js.
(() => {
  "use strict";

  const C = window.AniilogsTeamColumns;
  const T = () => window.AniilogsTeamParts;
  const { h, tx, actions, sheets, pieces } = C;

  const PLACES = [0, 1];   // Attack Amplifier, Protective Unit
  const data = () => (T().data?.egg_gear?.pieces?.length ? T().data.egg_gear : null);

  // The game's text in the player's language, with its numbers in it.
  const say = (text) => C.gameSay(text).replace(/<customRichText\(([^)]*)\)>/gu, (_, key) => data().fills[key] ?? "").replace(/<\/?style[^>]*>/gu, "");
  const firstLine = (text) => say(text).split("\n")[0].trim();

  // ---- What is worn ----------------------------------------------------------------------------

  const pieceOf = (id) => data().pieces.find((piece) => piece.id === id);
  const chipOf = (id) => data().chips.find((chip) => chip.id === id);
  const isStandard = (piece) => Boolean(piece.mains) || piece.slots.includes(1003) || piece.slots.includes(1002);

  // { piece, chips: [chip or null, one for each slot], main } or null
  function worn(place) {
    const own = T().model.gear?.[place];
    const piece = own && pieceOf(own.id);
    if (!piece || piece.place !== place) return null;
    return {
      piece, main: (piece.mains && data().mains.find(({ id }) => id === own.main)) || null,
      chips: piece.slots.map((kind, at) => { const chip = chipOf(own.chips?.[at]); return chip?.fits.includes(kind) ? chip : null; }),
    };
  }

  // The pieces of a level, the ones of today's shop first; two that are the same (level 1) are one.
  function kindsOf(place, level) {
    const seen = new Set();
    return data().pieces.filter((piece) => piece.place === place && piece.level === level)
      .sort((left, right) => isStandard(right) - isStandard(left) || left.id - right.id)
      .filter((piece) => { const key = piece.slots.join() + Boolean(piece.mains); return !seen.has(key) && seen.add(key); });
  }
  // "Attack Amplifier - Might": what follows the place's name, in every language.
  function kindName(piece) {
    const own = C.gameSay(piece.name).replace(C.gameSay(data().places[piece.place].name), "").replace(/^[\s\-–—:：(（]+|[\s)）]+$/gu, "");
    return own ? own[0].toUpperCase() + own.slice(1) : tx("common.standard", "Standard");
  }

  // Everything it raises, one row for each value: { key, value, text }, text a sentence of the game's with one such value.
  function sums() {
    const rows = new Map();
    const add = (adds, text) => Object.entries(adds || {}).forEach(([key, value]) => {
      const row = rows.get(key) || rows.set(key, { key, value: 0, text }).get(key);
      row.value += value;
      row.text ||= text;
    });
    // the first ones only lend their sentence
    ["pvp_taken_dmg_inc_rate_v", "pvp_taken_dmg_dec_rate_v"].forEach((key) => rows.set(key, { key, value: 0, text: data().chips.find((chip) => chip.adds[key]).text }));
    PLACES.map(worn).filter(Boolean).forEach(({ piece, chips, main }) => {
      add(piece.adds);
      if (main) add(main.adds, main.text);
      chips.filter(Boolean).forEach((chip) => add(chip.adds, chip.text));
    });
    return [...rows.values()].filter((row) => row.value);
  }
  const written = (key, value) => (key === "weight" ? value : Math.round(value * 1000) / 10).toLocaleString(window.AniipediaI18n?.intlLocale);
  // The main attributes in a word or two: "ATK +7%"
  const MAINS = { atk_p: () => C.word("ATK"), bp_atk_p: () => C.word("BREAK"), caster_heal_add_ratio: () => tx("common.healing", "Healing") };
  const mainLine = (key, value) => [`${MAINS[key]()} `, h`<b>+${written(key, value)}%</b>`];
  // For the others the game's sentence with this sum in place of its number.
  function summed({ key, value, text }) {
    if (MAINS[key]) return mainLine(key, value);
    const [before, after] = say(text).split(/\d+(?:[.,]\d+)?/u);
    return [before, h`<b>${written(key, value)}</b>`, after];
  }

  // It counts in the numbers of the page.
  C.gives.push(() => (data() ? PLACES : []).map(worn).filter(Boolean).flatMap(({ piece, chips, main }) => [piece, main, ...chips].filter(Boolean)
    .flatMap((part) => Object.entries(part.adds).map(([key, value]) => ({ key, value, source: C.gameSay(piece.name), from: "gear" })))));

  // ---- Changes ---------------------------------------------------------------------------------

  const view = { place: 0, open: [0, 0] };   // a phone shows one of the two; open: the slot of each whose chips are listed

  const wear = (place, own) => T().changeTeam((model) => {
    const next = PLACES.map((at) => (at === place ? own : model.gear?.[at] || null));
    if (next.some(Boolean)) model.gear = next;
    else delete model.gear;
  });
  const idsOf = ({ piece, chips, main }) => ({ id: piece.id, chips: chips.map((chip) => chip?.id || 0), main: main?.id || 0 });

  // Another piece: chips go along where it has a slot for them.
  function change(place, piece) {
    const left = (worn(place)?.chips || []).filter(Boolean);
    const chips = piece.slots.map((kind) => {
      const at = left.findIndex((chip) => chip.fits.includes(kind));
      return at < 0 ? 0 : left.splice(at, 1)[0].id;
    });
    view.open[place] = Math.max(0, chips.indexOf(0));
    wear(place, { id: piece.id, chips, main: (piece.mains && T().model.gear?.[place]?.main) || 0 });
  }

  Object.assign(actions, {
    gear: () => {
      Object.assign(view, { place: 0, open: [0, 0] });
      C.openSheet("gear");
    },
    gearPlace: ({ place }) => {
      view.place = Number(place);
      C.changeSheet({});
    },
    gearLevel: ({ place, level }) => {
      const now = worn(Number(place))?.piece;
      if (!Number(level)) return wear(Number(place), null);
      if (now?.level === Number(level)) return undefined;
      const kinds = kindsOf(Number(place), Number(level));
      return change(Number(place), (now && kinds.find((piece) => kindName(piece) === kindName(now))) || kinds[0]);
    },
    gearKind: ({ place, id }) => change(Number(place), pieceOf(Number(id))),
    gearMain: ({ place, id }) => {
      const own = idsOf(worn(Number(place)));
      wear(Number(place), { ...own, main: own.main === Number(id) ? 0 : Number(id) });
    },
    gearSlot: ({ place, at }) => {
      view.open[Number(place)] = Number(at);
      C.changeSheet({});
    },
    gearChip: ({ place, at, id }) => {
      const own = idsOf(worn(Number(place)));
      own.chips[Number(at)] = own.chips[Number(at)] === Number(id) ? 0 : Number(id);
      wear(Number(place), own);
    },
  });

  // ---- The button beside the talents -------------------------------------------------------------

  const picture = (thing) => (thing ? h`<i class="tcg-picture" style="${C.background(thing.icon)}"></i>` : h`<i class="tcg-picture is-none" aria-hidden="true">+</i>`);
  const words = (place) => C.gameSay(place ? data().words.reduction : data().words.damage);

  pieces.gear = () => {
    if (T().model.mode !== "eggheist" || !data()) return null;
    const amount = Object.fromEntries(sums().map((row) => [row.key, row]));
    return h`<button type="button" class="tce-strip tcg-strip" data-do="gear" aria-haspopup="dialog"><strong>${tx("columns.gear", "Gear")}</strong>
      ${PLACES.map((place) => {
        const own = worn(place);
        const row = amount[place ? "pvp_taken_dmg_dec_rate_v" : "pvp_taken_dmg_inc_rate_v"];
        return h`<span class="tcg-worn">${picture(own?.piece)}<span class="tce-tile">${own ? [h`<b>+${written(row.key, row.value)}%</b>`, h`<small>${words(place)}</small>`] : h`<small>${C.gameSay(data().places[place].name)}</small>`}</span></span>`;
      })}
      <span class="tce-go" aria-hidden="true">›</span></button>`;
  };

  // ---- The sheet -------------------------------------------------------------------------------

  const field = (name, inside) => h`<div class="tcg-field"><span class="tc-field-name">${name}</span>${inside}</div>`;
  const levelName = (level) => tx("common.lv_level_2", "Lv {level}", { level });

  function levels(place, own) {
    const now = own?.piece.level || 0;
    return field(words(place), h`<div class="tcg-levels" role="group">${[0, 1, 2, 3, 4].map((level) => {
      const [piece] = level ? kindsOf(place, level) : [];
      return h`<button type="button" class="is-level-${level} ${level === now && "is-on"}" data-do="gearLevel" data-place="${place}" data-level="${level}" aria-pressed="${String(level === now)}">${piece ? [h`<b>+${written("", Object.values(piece.adds)[0])}%</b>`, h`<small>${levelName(level)}</small>`] : h`<b>${tx("common.none", "None")}</b>`}</button>`;
    })}</div>`);
  }

  function kinds(place, { piece }) {
    const list = kindsOf(place, piece.level);
    return list.length > 1 && field(tx("columns.gear_kind", "Type and chip slots"), h`<div class="tcg-kinds" role="group">${list.map((entry) => {
      const isOn = entry.id === piece.id;
      const each = [...new Set(entry.slots)].map((kind) => { const n = entry.slots.filter((other) => other === kind).length; return `${n > 1 ? `${n}× ` : ""}${C.gameSay(data().slots[kind])}`; });
      return h`<button type="button" class="${isOn && "is-on"}" data-do="${!isOn && "gearKind"}" data-place="${place}" data-id="${entry.id}" aria-pressed="${String(isOn)}"><b>${kindName(entry)}</b><small>${each.join(", ")}</small></button>`;
    })}</div>`);
  }

  const mains = (place, { piece, main }) => piece.mains && field(tx("columns.gear_main", "Main attribute, one of three"), h`<div class="tcg-mains" role="group">${data().mains.map((entry) => h`<button type="button" class="${entry === main && "is-on"}" data-do="gearMain" data-place="${place}" data-id="${entry.id}" aria-pressed="${String(entry === main)}">${mainLine(...Object.entries(entry.adds)[0])}</button>`)}</div>`);

  // What a chip's button says: its value; for one that is a skill, its level.
  const NUMBER = /[+\-−]?\s?\d+(?:[.,]\d+)?(?:\s?%)?/u;
  const chipShort = (chip, family) => (Object.keys(chip.adds).length || family.length === 1 ? (NUMBER.exec(say(chip.text)) || [""])[0].trim() : levelName(chip.level));

  function slots(place, { piece, chips }) {
    if (!piece.slots.length) return h`<p class="tc-note">${tx("columns.gear_no_slots", "This one has no chip slots.")}</p>`;
    const open = Math.min(view.open[place], piece.slots.length - 1);
    const families = new Map();
    data().chips.filter((chip) => chip.fits.includes(piece.slots[open])).forEach((chip) => families.set(chip.group, [...(families.get(chip.group) || []), chip]));
    return [
      field(tx("columns.gear_chips", "Chips"), h`<div class="tcg-slots" role="tablist" aria-label="${tx("columns.gear_chips", "Chips")}">${piece.slots.map((kind, at) => {
        const chip = chips[at];
        return h`<button type="button" role="tab" id="tcgSlot${place}${at}" class="${at === open && "is-on"}" data-do="gearSlot" data-place="${place}" data-at="${at}" aria-selected="${String(at === open)}" aria-controls="tcgChips${place}">${picture(chip)}<small>${C.gameSay(data().slots[kind])}</small><b>${chip ? C.gameSay(chip.name) : tx("columns.gear_slot_free", "Empty")}</b></button>`;
      })}</div>`),
      h`<div class="tcg-chips" id="tcgChips${place}" role="tabpanel" aria-labelledby="tcgSlot${place}${open}" data-key="chips-${place}-${piece.slots[open]}">${[...families].map(([group, family]) => {
        const own = family.find((chip) => chip === chips[open]);
        const shown = own || family[family.length - 1];
        return h`<div class="tcg-chip ${own && "is-on"}" data-key="chip-${group}">${picture(shown)}<span><b>${C.gameSay(shown.name)}</b><small>${say(shown.text)}</small></span>
          <span class="tcg-steps">${family.map((chip) => h`<button type="button" class="is-level-${chip.level + 1} ${chip === own && "is-on"}" data-do="gearChip" data-place="${place}" data-at="${open}" data-id="${chip.id}" aria-pressed="${String(chip === own)}" aria-label="${C.gameSay(chip.name)}">${chipShort(chip, family)}</button>`)}</span></div>`;
      })}</div>`,
    ];
  }

  function card(place) {
    const own = worn(place);
    const name = C.gameSay(data().places[place].name);
    return h`<section class="tcg-card" data-key="place-${place}" id="tcgPlace${place}" aria-label="${name}">
      <div class="tcg-head">${picture(own?.piece)}<span><strong>${own ? C.gameSay(own.piece.name) : name}</strong><small>${own ? firstLine(own.piece.text) : tx("columns.gear_nothing", "Not worn. Choose its level.")}</small></span></div>
      ${levels(place, own)}${own && [kinds(place, own), mains(place, own), slots(place, own)]}</section>`;
  }

  sheets.gear = () => {
    if (!data()) return null;
    const isPhone = C.layout() === "phone";
    const list = sums();
    return {
      className: "tcg-sheet",
      head: h`<div class="tcg-title" data-i18n-skip><h2 id="tcSheetTitle">${tx("columns.your_gear", "Your gear in Egg Heist")}</h2>${isPhone && h`<div class="tcg-places" role="group" aria-labelledby="tcSheetTitle">${PLACES.map((place) => h`<button type="button" class="tc-chip" data-do="gearPlace" data-place="${place}" aria-pressed="${String(place === view.place)}">${picture(worn(place)?.piece)}<span>${C.gameSay(data().places[place].name)}</span></button>`)}</div>`}</div>`,
      body: h`<div class="tcg" data-i18n-skip>${(isPhone ? [view.place] : PLACES).map(card)}</div>`,
      foot: h`<div class="tcg-sums" data-i18n-skip>${list.length ? h`<ul>${list.map((row) => h`<li>${summed(row)}</li>`)}</ul>` : h`<p>${tx("columns.gear_none_yet", "What it adds up to stands here.")}</p>`}
        <p class="tc-note">${tx("columns.gear_note", "Counted in the stats and the Might on the page. What it does against enemies above its difficulty isn't known.")}</p></div>`,
    };
  };
})();
