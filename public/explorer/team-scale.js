// Where a stat stands among every Aniimo: the one scale behind the bars of the Team Builder's columns
// (team-columns.js). Only numbers in here, nothing of the page, so test/team-scale.test.js can run it on its own.
//
// Each stat has one scale, the same for every Aniimo: its left end is the weakest of all (potential 0, nothing on), its
// right end the most any of them can have. Half of a value's place goes by the value itself (every step the same share
// more), half by how many Aniimo are about there, so there is more room where many are close together.
(() => {
  const POTENTIAL_CAP = 20;
  const LETTER_PAIRS = [["E", "I"], ["S", "N"], ["T", "F"], ["J", "P"]];
  // The curve of "how many are there": points along the scale, and how sharply an Aniimo counts at its own place.
  const CROWD_POINTS = 48;
  const CROWD_SHARPNESS = 20;
  const KEPT_COMPARISONS = 150;
  // How near an Aniimo must come to its role's best to be tried for "the most possible" with every item and letter.
  const NEAR_BEST = 0.95;

  const between = (value, low, high) => Math.max(low, Math.min(high, value));
  const last = (table) => Math.max(...Object.keys(table || {}).map(Number).filter(Number.isFinite), 0);

  // data: the Team Builder's; aniilog: { entries, stat_growth }; damage: AniilogsDamage; items: AniilogsHeldItems.
  function create({ data, aniilog, damage, items }) {
    const { STATS } = damage;
    const growth = aniilog.stat_growth;
    const cap = growth.level_cap;

    const rows = new Map(aniilog.entries.filter((entry) => data.forms[entry.form_id]).map((entry) => [String(entry.form_id), {
      id: String(entry.form_id), kind: String(entry.base_id ?? entry.form_id), form: data.forms[entry.form_id], role: entry.role,
      book: { entries: [entry], stat_growth: growth },
    }]));
    // One of each kind: all forms of an Aniimo have the same stats.
    const everyone = [...new Map([...rows.values()].reverse().map((row) => [row.kind, row])).values()].reverse();
    const totals = (row, options) => damage.statTotals(data, row.book, row.id, options)?.total;
    const fullResearch = (row) => (row.form.form_research || []).map((entry) => String(entry.form_id));
    const lastStar = () => {
      const stage = last(data.star_up);
      return stage ? { stage, level: last(data.star_up[stage]) } : null;
    };

    // ---- The two ends of a scale
    const weakest = new Map();
    function least(level) {
      if (!weakest.has(level)) {
        const all = everyone.map((row) => totals(row, { level, potential: 0 }));
        weakest.set(level, Object.fromEntries(STATS.map((stat) => [stat, Math.max(1, Math.min(...all.map((total) => total[stat])))])));
      }
      return weakest.get(level);
    }

    // What can hold the most of a stat: in each role the Aniimo with about the most of it (besides an Aniimo's own points
    // only its role matters, some items ask for it), the letters and the top items that raise it.
    let champions = null;
    function findChampions() {
      const grown = { potential: POTENTIAL_CAP, starUp: lastStar(), useTemplate: true };
      const top = everyone.map((row) => ({ row, total: totals(row, { ...grown, level: cap, formResearch: fullResearch(row) }) }));
      const roles = [...new Set(everyone.map((row) => row.role))];
      const quality = items.LEGENDARY;
      const topItems = Object.entries(data.held_item_catalog || {}).filter(([, item]) => Number(item.quality) === quality)
        .flatMap(([itemId]) => [false, true].map((timed) => ({ itemId, level: items.maxLevel(data, quality), timed })));   // timed: its effects that need a trigger count too
      const raises = roles.map((role) => {
        const { row } = top.find((entry) => entry.row.role === role);
        const plain = [1, cap].map((level) => totals(row, { ...grown, level }));
        return topItems.map((item) => {
          const held = [1, cap].map((level) => totals(row, { ...grown, level, heldItems: [item] }));
          return STATS.filter((stat) => held.some((total, index) => total[stat] > plain[index][stat]));
        });
      });
      const letterTotals = new Map([null, ...LETTER_PAIRS.flat()].map((letter) => [letter,
        totals(everyone[0], { ...grown, level: cap, personality: letter ? [letter] : [] })]));
      return Object.fromEntries(STATS.map((stat) => [stat, {
        letters: LETTER_PAIRS.map((pair) => [...pair].sort((left, right) => letterTotals.get(right)[stat] - letterTotals.get(left)[stat])[0])
          .filter((letter) => letterTotals.get(letter)[stat] > letterTotals.get(null)[stat]),
        roles: roles.map((role, index) => {
          const own = top.filter((entry) => entry.row.role === role);
          const most = Math.max(...own.map((entry) => entry.total[stat]));
          return { best: own.filter((entry) => entry.total[stat] >= most * NEAR_BEST).map((entry) => entry.row), items: topItems.filter((_, item) => raises[index][item].includes(stat)) };
        }),
      }]));
    }

    // { stat: { value, forms, items } }: the most there can be, which Aniimo have it, and with which items (form and item ids).
    const strongest = new Map();
    function most(level) {
      if (!strongest.has(level)) {
        champions ||= findChampions();
        const grown = { level, potential: POTENTIAL_CAP, starUp: lastStar(), useTemplate: true };
        strongest.set(level, Object.fromEntries(STATS.map((stat) => {
          const found = { value: 0, forms: new Set(), items: new Set() };
          champions[stat].roles.forEach(({ best, items: held }) => best.forEach((row) => [null, ...held].forEach((item) => {
            const value = totals(row, { ...grown, formResearch: fullResearch(row), personality: champions[stat].letters, heldItems: item ? [item] : [] })[stat];
            if (value < found.value) return;
            if (value > found.value) Object.assign(found, { value, forms: new Set(), items: new Set() });
            found.forms.add(row.id);
            found.items.add(item?.itemId || "");
          })));
          return [stat, { value: found.value, forms: [...found.forms], items: found.items.has("") ? [] : [...found.items] }];
        })));
      }
      return strongest.get(level);
    }

    // ---- The place of a value on its scale, 0 to 1: more is always further right.
    const share = (stat, value, level) => {
      const low = least(level)[stat];
      return between(Math.log(value / low) / Math.log(most(level)[stat].value / low) || 0, 0, 1);
    };

    // The Aniimo as players have them: grown, with the first item the game recommends, at three stages of Star-Up.
    let crowds = null;
    function findCrowds() {
      const firstItem = (row) => {
        const tiers = [...(row.form.recommended?.held_items?.[0]?.tiers || [])].sort((left, right) => Number(right.quality) - Number(left.quality));
        return items.normalize(data, tiers[0] && { itemId: tiers[0].item_id });
      };
      const all = everyone.flatMap((row) => {
        const held = firstItem(row);
        return [0, 3, 5].map((stage) => totals(row, { level: cap, potential: POTENTIAL_CAP, starUp: stage ? { stage, level: 0 } : null, heldItems: held ? [held] : [] }));
      });
      return Object.fromEntries(STATS.map((stat) => {
        const places = all.map((total) => share(stat, total[stat], cap));
        const counted = Array.from({ length: CROWD_POINTS + 1 }, (_, point) => places
          .reduce((sum, place) => sum + 1 / (1 + Math.exp((place - point / CROWD_POINTS) * CROWD_SHARPNESS)), 0));
        const first = counted[0];
        const whole = counted[CROWD_POINTS] - first || 1;
        return [stat, counted.map((count) => (count - first) / whole)];
      }));
    }

    function place(stat, value, level) {
      crowds ||= findCrowds();
      const curve = crowds[stat];
      const at = share(stat, value, level);
      const point = Math.min(CROWD_POINTS - 1, Math.floor(at * CROWD_POINTS));
      const crowd = curve[point] + (curve[point + 1] - curve[point]) * (at * CROWD_POINTS - point);
      return Number(((at + crowd) / 2).toFixed(4));
    }

    // ---- The others: what every other Aniimo has when it is trained the same way (level, Star-Up, letters, item,
    // quality, bonuses from outside the build), with its potential at 20; with a build fixed by the game (rules), each has its own fixed one.
    const comparisons = new Map();
    function others(id, options, rules = null) {
      const { kind } = rows.get(String(id));
      const same = { level: options.level, personality: options.personality || [], heldItems: options.heldItems || [] };
      const training = rules ? { rules, ...same, extra: options.outside || [] } : {
        ...same, ...(options.extra?.length && { extra: options.extra }), starUp: options.starUp || null, useTemplate: Boolean(options.useTemplate), research: Boolean(options.formResearch?.length),
      };
      const key = JSON.stringify([kind, training]);
      let found = comparisons.get(key);
      if (!found) {
        const all = everyone.filter((row) => row.kind !== kind).map((row) => {
          if (rules) {
            const fixed = damage.fixedBuild(data, rules, row.id, row.role, same);
            return fixed && totals(row, { ...fixed, extra: [...(fixed.extra || []), ...training.extra] });
          }
          return totals(row, { ...training, potential: POTENTIAL_CAP, formResearch: training.research ? fullResearch(row) : [] });
        }).filter(Boolean);
        found = Object.fromEntries(STATS.map((stat) => {
          const values = all.map((total) => total[stat]);
          return [stat, { values, places: values.map((value) => place(stat, value, options.level)) }];
        }));
        if (comparisons.size >= KEPT_COMPARISONS) comparisons.clear();
        comparisons.set(key, found);
      }
      return found;
    }

    // The bars of one Aniimo, one for each stat. options: damage-model.js statTotals options, its own potential in them.
    // own: the same without what comes from outside the Aniimo (Form Research, a teammate's item, talents …); outside: the
    // `extra` rows among that, which the others get too where the game fixes the builds.
    //   points: its potential; value: the stat; from, to: the stat at potential 0 and 20;
    //   own: the stat by itself, plus: what comes on top of it; start, end, true: the places of the stat by itself at
    //   potential 0, at 20 and as it is; knob: where the slider's knob stands; sum: the place of the whole value;
    //   rank: 1 is the strongest of `of`; others: the places of all other Aniimo.
    function bars(id, options, { rules = null, own = options, outside = [] } = {}) {
      const row = rows.get(String(id));
      if (!row) return null;
      const level = options.level;
      const range = (build) => {
        const now = totals(row, build);
        const at = (potential) => (rules ? now : totals(row, { ...build, potential }));
        return { now, low: at(0), high: at(POTENTIAL_CAP) };
      };
      const { now, low, high } = range(options);
      const mine = own === options ? { now, low, high } : range(own);
      const compared = others(id, rules ? { ...options, outside } : options, rules);
      return STATS.map((stat) => {
        const points = Number(typeof options.potential === "object" ? options.potential?.[stat] : options.potential) || 0;
        const start = place(stat, mine.low[stat], level);
        const end = place(stat, mine.high[stat], level);
        const real = place(stat, mine.now[stat], level);
        const { values, places } = compared[stat];
        return {
          stat, points, value: now[stat], from: low[stat], to: high[stat], own: mine.now[stat], plus: now[stat] - mine.now[stat] || 0, start, end, true: real,
          knob: knob(start, end, real, points), sum: place(stat, now[stat], level),
          rank: 1 + values.filter((value) => value > now[stat]).length, of: values.length + 1, others: places,
        };
      });
    }

    return Object.freeze({ least, most, place, bars, count: everyone.length });
  }

  // Half way between the stat's true place and 20 equal steps from start to end. The game's growth jumps at every fourth
  // potential, so the true places of two steps can lie a pixel apart; this way each of them can be hit, and the knob
  // still covers the true place.
  const knob = (start, end, real, points) => Number(((start + (end - start) * points / POTENTIAL_CAP + real) / 2).toFixed(4));

  window.AniilogsTeamScale = Object.freeze({ create, knob, POTENTIAL_CAP });
})();
