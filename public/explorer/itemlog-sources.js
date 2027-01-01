// The lines under "How to obtain" on an item's page, in the reader's language. The item file writes them in English, put
// together from a name of the game and words around it ("Alpha Jabster (Held Item) levels 1–10 · 150x"). As a whole such a
// line is no text the game or the site has, so it is taken apart here and each piece translated by itself.
(() => {
  "use strict";

  // Shops whose English name the game uses for two shops with different names in other languages: the name's text id.
  const SHOP_UIDS = { "Holo-gizmo Shop": "1532944981" }; // shop_tag_data[12], the tab all its goods are listed under

  // A word the game has twice, spelled a little differently in French, so the English alone does not find it.
  const WORD_UIDS = { "Capability Awakening Materials": "1904855724", "Personal Co-building Points": "1131197568" };

  // A name the page's own rule for "Season 1" would cut in two.
  const WHOLE_NAMES = { "Season Achievement": "1167744799" };

  // The item file's words where the game writes the same thing a little differently.
  const GAME_WORDING = {
    "first clear": "First Clear",
    "Rank reward": "Rank Rewards",
    "first-time reward": "First-Time Bonus",
    "Home production": "Home Production",
    "Claim after completing 1 Safe Evacuation in any mode": "Claim after completing Safe Evacuation once in any mode",
  };

  // When something is on: "(Ended, Aniimo-Europe 10/29/2026 10:00-11/25/2026 09:59:59 UTC+0, Aniimo-Americas …)", the
  // clock of each server. It becomes one date: every start and end is either the same time of day on all three (server
  // time) or the same moment (then in the reader's own time zone; "(09/15/2026 20:00-10/28/2026 23:59:59 UTC+0)" is one too). Whether it is over goes by today, not by the file.
  const DATES = / \((?:Ended, )?((?:Aniimo-\w+ )?\d+\/\d+\/\d+ [^()]+)\)/gu;
  const SERVER = /^(?:Aniimo-\w+ )?(\S+ [\d:]+)-(\S+ [\d:]+)? UTC([+-]\d+)$/u;
  const HOUR = 3600000;

  function clock(text) {
    const [, month, day, year, hour, minute, second = 0] = text.match(/^(\d+)\/(\d+)\/(\d+) (\d+):(\d+)(?::(\d+))?$/u) || [];
    return Date.UTC(year, month - 1, day, hour, minute, second);
  }

  function dates(inside, i18n, now = Date.now()) {
    const servers = inside.split(", ").map((part) => part.match(SERVER));
    if (servers.some((server) => !server)) return inside;
    const point = (field) => {
      if (servers.some((server) => !server[field])) return null;
      const clocks = servers.map((server) => clock(server[field]));
      const moments = servers.map((server, index) => clocks[index] - Number(server[3]) * HOUR);
      const [first, last] = [Math.min(...moments), Math.max(...moments)];
      return { clocks, first, last, sameClock: new Set(clocks).size === 1, sameMoment: first === last };
    };
    const [start, end] = [point(1), point(2)];
    if (!start || Number.isNaN(start.first) || [start, end].some((at) => at && !at.sameClock && !at.sameMoment)) return inside;
    const day = { day: "numeric", month: "short", year: "numeric" };
    if (end && end.last <= now) {
      const range = new Intl.DateTimeFormat(i18n.intlLocale, { ...day, timeZone: "UTC" }).formatRange(Math.min(...start.clocks), Math.max(...end.clocks));
      return i18n.format("ended, {range}", { range });
    }
    const write = (at) => {
      const time = { ...day, hour: "numeric", minute: "2-digit" };
      return !at.sameMoment
        ? i18n.format("{date}, server time", { date: new Intl.DateTimeFormat(i18n.intlLocale, { ...time, timeZone: "UTC" }).format(at.clocks[0]) })
        : new Intl.DateTimeFormat(i18n.intlLocale, { ...time, timeZoneName: "short" }).format(at.first);
    };
    const running = start.first <= now;
    if (!end) return running
      ? i18n.format("available since {date}", { date: new Intl.DateTimeFormat(i18n.intlLocale, { ...day, timeZone: "UTC" }).format(start.clocks[0]) })
      : i18n.format("available from {date}", { date: write(start) });
    return running ? i18n.format("available until {date}", { date: write(end) }) : `${write(start)} – ${write(end)}`;
  }

  /** Runs `translate(line, i18n)` with the dates taken out, so that a name is looked up without them, and puts them back short. */
  function withDates(line, i18n, translate) {
    const found = [];
    const mark = (index) => ` (${String.fromCharCode(0xf000 + index)})`;
    const marked = line.replace(DATES, (_, inside) => mark(found.push(inside) - 1));
    if (!found.length || !i18n) return translate(line, i18n);
    const named = { __proto__: i18n, translate: (text) => {
      const dated = String(text).match(/^(.+?)( \([\uf000-\uf8ff]\))$/u);
      return dated ? i18n.translate(dated[1]) + dated[2] : i18n.translate(text);
    } };
    return found.reduce((result, inside, index) => result.replaceAll(mark(index), () => ` (${dates(inside, i18n)})`), translate(marked, named));
  }

  // Names that English writes the same and another language does not ("Bear's Dream" is two outfits): the item file says
  // which text of the game is meant, { name: text id }. They are set aside as marks while the line is taken apart.
  function setAside(line, uids, i18n) {
    const marks = Object.entries({ ...WHOLE_NAMES, ...uids }).sort(([a], [b]) => b.length - a.length);
    const mark = (index) => String.fromCharCode(0xe000 + index);
    const marked = marks.reduce((result, [name], index) => result.replace(
      new RegExp(`(?<=^|: | · |\\(|, | vs | of |^Harvest |^Release )${name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}(?=$|: | · | \\(|\\)|, |'s | order| levels? | research | courses: )`, "gu"), () => mark(index)), line);
    const back = (text) => marks.reduce((result, [name, uid], index) => result.replaceAll(mark(index), () => i18n.translateUid(uid, name)), text);
    return [marked, back];
  }

  const shopName = (shop, i18n, uids) => withDates(String(shop ?? ""), i18n, (line, words) => nameOfShop(line, words, uids));

  function nameOfShop(shop, i18n, uids) {
    if (i18n.locale === "en") return shop;
    const [name, back] = setAside(shop, uids, i18n);
    if (name !== shop) return back(i18n.translate(name));
    return SHOP_UIDS[name] ? i18n.translateUid(SHOP_UIDS[name], name) : i18n.translate(name);
  }

  // "Holo-gizmo Shop, Holiday Sale (from, to)": the names, not cut inside brackets
  function names(list) {
    return list.split(/, (?![^()]*\))/u);
  }

  const joined = (list, i18n) => list.join(/^(?:ja|zh)/u.test(i18n.locale) ? "、" : ", ");
  const listed = (list, i18n) => joined(names(list).map((name) => words(name, i18n)), i18n);

  function words(text, i18n) {
    const known = i18n.translate(GAME_WORDING[text] || text);
    if (known === GAME_WORDING[text]) return text;
    return Object.entries(WORD_UIDS).reduce((result, [word, uid]) => result.replace(word, () => i18n.translateUid(uid, word)), known);
  }

  // "1,500x", "2–5x, 75% chance"; "" for anything else
  function amount(text, i18n) {
    const match = text.match(/^([\d,]+)(?:–([\d,]+))?x(?:, ([\d.]+)% chance)?$/u);
    if (!match) return "";
    const count = `${match.slice(1, 3).filter(Boolean).map((value) => number(value, i18n)).join("–")}x`;
    return match[3] ? `${count}, ${i18n.t("explorer.source_chance", { percent: number(match[3], i18n) })}` : count;
  }

  const number = (value, i18n) => Number(value.replaceAll(",", "")).toLocaleString(i18n.intlLocale);

  // "Building Materials: 18 collected": a name, and a count with words of the item file's own
  const COUNTED = [
    [/^(.+): ([\d,]+) collected$/u, "explorer.source_collected"],
    [/^(.+): ([\d,]+) entries$/u, "explorer.source_entries"],
    [/^(.+): ([\d,]+) mutation collection points$/u, "explorer.source_mutation_points"],
    [/^(.+): ([\d,]+) collection points$/u, "explorer.source_collection_points"],
    [/^(.+): ([\d,]+) species researched$/u, "explorer.source_species"],
    [/^(.+): ([\d,]+) forms researched$/u, "explorer.source_forms"],
    [/^(.+): score ([\d,]+)$/u, "explorer.source_score"],
    [/^(.+): tier (\d+) limited item$/u, "explorer.source_tier_item"],
  ];

  function source(text, i18n) {
    const more = text.match(/^…and ([\d,]+) more .+ sources$/u);
    if (more) return i18n.t("explorer.source_more", { count: more[1] });
    if (text === "Own every part of the outfit") return i18n.t("explorer.source_all_parts");
    // "Starfrost Ode (from-to): for each Starfrost Crystal left over at the end"
    const left = text.match(/^(.+): for each (.+) left over at the end$/u);
    if (left) return `${words(left[1], i18n)}: ${i18n.t("explorer.source_left_over", { name: words(left[2], i18n) })}`;
    // "4, 8, 12 stars", "1, 5 weekly bosses defeated"
    const steps = text.match(/^(\d[\d, ]*) (stars|weekly bosses defeated)$/u);
    if (steps) return i18n.format(steps[2] === "stars" ? "Stars: {list}" : "Weekly bosses defeated: {list}", { list: steps[1] });
    // "Pebble Coast, Fern Ridge: 40%, 70% of the Aniimo collected", "every area: …"
    const area = text.match(/^(.+): ([\d%, ]+) of the Aniimo collected$/u);
    if (area) return `${listed(area[1], i18n)}: ${i18n.format("{percent} of the Aniimo collected", { percent: area[2] })}`;
    // "Fire Training, Ice Training: Easy, Normal (first clear)"
    const cleared = text.match(/^(.+): (.+) \((first clear|weekly reward)\)$/u);
    if (cleared) return `${listed(cleared[1], i18n)}: ${listed(cleared[2], i18n)} · ${words(cleared[3], i18n)}`;
    // "Season 1 · Rank reward: Rookie Egg Hunter II"
    const season = text.match(/^(Season \d+) · (.+)$/u);
    if (season) return `${words(season[1], i18n)} · ${source(season[2], i18n)}`;
    const kept = COUNTED.map(([pattern, id]) => [text.match(pattern), id]).find(([match]) => match);
    if (kept) return `${kept[0][1] === "Plant Book" ? i18n.t("explorer.source_plant_book") : words(kept[0][1], i18n)}: ${i18n.t(kept[1], { count: number(kept[0][2], i18n) })}`;
    const draws = text.match(/^(.+): (?:every (\d+)th draw|duplicates converted)$/u);
    if (draws) return `${words(draws[1], i18n)}: ${draws[2] ? i18n.t("explorer.source_every_draws", { count: draws[2] }) : i18n.t("explorer.source_duplicates")}`;
    const plant = text.match(/^Plant Book: (.+)$/u);
    if (plant) return `${i18n.t("explorer.source_plant_book")}: ${words(plant[1], i18n)}`;
    const pass = text.match(/^(.+): loop reward \((free|advanced)\)$/u);
    if (pass) return `${words(pass[1], i18n)}: ${pass[2] === "free" ? i18n.t("explorer.source_loop_free") : i18n.t("explorer.source_loop_advanced")}`;
    const grade = text.match(/^Collection grade ([\d,]+) \((.+)\)$/u);
    if (grade) return `${words(grade[2], i18n)} · ${i18n.t("explorer.source_collection_grade", { count: number(grade[1], i18n) })}`;
    const roll = text.match(/^(.+) \(([\d.]+)% roll\)$/u);
    if (roll) return `${words(roll[1], i18n)} · ${i18n.t("explorer.source_chance", { percent: number(roll[2], i18n) })}`;
    const duel = text.match(/^First win vs (.+)$/u);
    if (duel) return i18n.t("explorer.source_first_win", { name: words(duel[1], i18n) });
    const badges = text.match(/^(\d+) training badges collected$/u);
    if (badges) return i18n.t("explorer.source_badges", { count: badges[1] });
    const courses = text.match(/^(.+) courses: (\d+) completed$/u);
    if (courses) return `${words(courses[1], i18n)} · ${i18n.t("explorer.source_completed", { count: courses[2] })}`;
    const levels = text.match(/^(.+?)(?: research)? levels? (\d[\d,– ]*)$/u);
    if (levels) {
      const range = /^\d+$/u.test(levels[2]) ? i18n.t("explorer.level_n", { n: levels[2] }) : i18n.t("explorer.source_levels", { range: levels[2] });
      // the heading above ("RV upgrade", "Level-up reward") already says whose level it is
      return /^(?:RV|Pathfinder|Trainer)$/u.test(levels[1]) ? range : `${words(levels[1], i18n)} · ${range}`;
    }
    // "Breezy Plains: 56 forms researched"
    const counted = text.match(/^(.+): (\d[^:]*)$/u) || text.match(/^(Rank reward|Lucky Chest): (.+)$/u);
    if (counted) return `${words(counted[1], i18n)}: ${source(counted[2], i18n)}`;
    const ranks = text.match(/^(.+) \(ranks? (\d[\d,–]*)\)$/u);
    if (ranks) return `${words(ranks[1], i18n)} · ${i18n.t("explorer.source_ranks", { range: ranks[2] })}`;
    const noted = text.match(/^(.+) \((first clear|repeat clear|chapter reward|first-time reward|party loot the leader collected for you)\)$/u);
    if (noted) return `${words(noted[1], i18n)} · ${words(noted[2], i18n)}`;
    const known = words(text, i18n);
    if (known !== text && !/^(?:Harvest|Release) /u.test(known)) return known;
    // "Harvest Agave", "Release Bolty", "Helmut's Wish order", "Lumen order": the heading above says what it is, the name is enough
    const name = text.match(/^(?:Harvest|Release) (.+)$/u) || text.match(/^(.+)'s Wish order$/u) || text.match(/^(.+) order$/u);
    return name ? words(name[1], i18n) : text;
  }

  function lineText(label, line, i18n) {
    if (label === "Shop" && !/^[^,]+ · male version of /u.test(line)) return joined(names(line).map((name) => nameOfShop(name, i18n)), i18n);
    if (label === "Crafting") return listed(line, i18n);
    // from the end: whose male version it is, the amount, and what is left is the name (some names have a " · " of their own)
    const pieces = line.split(" · ");
    const after = [];
    const male = pieces.length > 1 && pieces.at(-1).match(/^male version of (.+)$/u);
    if (male) {
      pieces.pop();
      after.unshift(i18n.t("explorer.source_male_version", { name: words(male[1], i18n) }));
    }
    const count = pieces.length > 1 && amount(pieces.at(-1), i18n);
    if (count) {
      pieces.pop();
      after.unshift(count);
    }
    const what = pieces.join(" · ");
    return [label === "Full Set Rewards" ? listed(what, i18n) : source(what, i18n), ...after].join(" · ");
  }

  /** One line. detail: as the item file has it; i18n: AniipediaI18n; uid: the text id when the line is a sentence of the
   *  game's own ("Unlock Badge - Windchaser"); uids: see setAside. English stays as it is. */
  const text = (label, detail, i18n, uid, uids) => withDates(String(detail ?? ""), i18n, (line, words) => textOf(label, line, words, uid, uids));

  function textOf(label, line, i18n, uid, uids) {
    if (!line || !i18n || i18n.locale === "en") return line;
    if (uid) return i18n.translateUid(uid, line);
    const [marked, back] = setAside(line, uids, i18n);
    return back(lineText(label, marked, i18n));
  }

  /** " · one of 66 possible results" behind a line, for a reward that is drawn. results: [66], or [9, 12] when the ways to
   *  it differ. How likely each result is isn't known. */
  function possible(results, i18n) {
    if (!Array.isArray(results) || !results.length || !i18n) return "";
    return ` · ${i18n.format("one of {count} possible results", { count: results.map((value) => value.toLocaleString(i18n.intlLocale)).join("–") })}`;
  }

  // Whom an outfit fits: people, so not the words the page has for an Aniimo's sex
  function body(value, i18n) {
    if (!i18n || i18n.locale === "en") return value;
    return value === "Female" ? i18n.t("explorer.outfit_female") : value === "Male" ? i18n.t("explorer.outfit_male") : i18n.translate(value);
  }

  // "Chest: Chest", a source without a name of its own
  const SAME_TWICE = /^(.+): \1$/u;

  // What tells items of the same name apart, { label, value }: "Male Outfit (Top, Shoes)", "Item pack: Accessory Pack"
  const factValue = (fact, i18n, entry) => withDates(String(fact?.value ?? "").replace(SAME_TWICE, "$1"), i18n, (value, words) => valueOf(fact, value, words, entry));

  function valueOf(fact, value, i18n, entry) {
    if (!value || !i18n || i18n.locale === "en") return value;
    if (fact.label === "Appearance") {
      const part = value.match(/^(Female & Male|Female|Male) (.+)$/u);
      if (part) return `${body(part[1], i18n)} · ${i18n.translate(part[2])}`;
    }
    if (fact.value_uid) return i18n.translateUid(fact.value_uid, value);
    // "Shop: Pawprint Shop" is a line of "How to obtain" with its heading; anything else is a sentence of the game's own
    const heading = fact.label === "Source"
      && (entry?.obtain_methods || []).find((method) => value.startsWith(`${method.label}: `))?.label;
    return heading
      ? `${i18n.translate(heading)}: ${text(heading, value.slice(heading.length + 2), i18n, "", nameUids(entry))}`
      : words(value, i18n);
  }

  const factText = (fact, i18n, entry) => (i18n && i18n.locale !== "en"
    ? i18n.translate(fact.label) : fact.label) + `: ${factValue(fact, i18n, entry)}`;

  // the text ids of an entry's own source lines (see setAside)
  const nameUids = (entry) => Object.assign({}, ...(entry?.obtain_methods || []).map((method) => method?.name_uids));

  // "Aniimo accessory · Common Items · #811153": the values of the item's facts, joined
  function variantLabel(entry, i18n) {
    const label = String(entry?.variant_label ?? "");
    if (!label || SAME_TWICE.test(label)) return ""; // it tells nothing apart
    if (!i18n || i18n.locale === "en") return withDates(label, i18n, (line) => line);
    const facts = [...(Array.isArray(entry.variant_facts) ? entry.variant_facts : [])]
      .sort((a, b) => String(b.value).length - String(a.value).length);
    const mark = (index) => String.fromCharCode(0xe000 + index);
    const marked = facts.reduce((result, fact, index) => result.replace(fact.value, () => mark(index)), label)
      .split(" · ").map((piece) => (/^[\ue000-\uf8ff]$/u.test(piece) ? piece : i18n.translate(piece))).join(" · ");
    return facts.reduce((result, fact, index) => result.replace(mark(index), () => factValue(fact, i18n, entry)), marked);
  }

  // Where the game's own link leads: "Institute Guide › Aniimo Challenge › Rewarded by Alpha Rookey, Omega Tuckin"
  function path(target, i18n) {
    if (!i18n || i18n.locale === "en") return target;
    return target.split(" › ").map((step) => {
      const bosses = step.match(/^Rewarded by (.+)$/u);
      if (bosses) return i18n.t("explorer.rewarded_by", { names: names(bosses[1]).map((name) => i18n.translate(name)).join(/^(?:ja|zh)/u.test(i18n.locale) ? "、" : ", ") });
      const price = step.match(/^(.+) for ([\d,]+)x (.+)$/u);
      if (price) return `${i18n.translate(price[1])} · ${number(price[2], i18n)}x ${i18n.translate(price[3])}`;
      return i18n.translate(step);
    }).join(" › ");
  }

  /** A sentence of the game as a page can show it. The game fills in who plays and what they own; a page does not know:
   *  "mon ami / mon amie", "Enveloppé(e)", "reunite with … from …". english: the item file's own text, which shows
   *  whether a {0} is a gap or only a mark that a translation kept around a coloured word. */
  function sentence(value, english) {
    return String(value ?? "")
      .replace(/\{playerGender, ?select, ?female\{([^{}]*)\} ?other\{([^{}]*)\}\}/gu, (_, female, other) => (
        female === other ? other : other && female ? `${other} / ${female}` : `(${other || female})`))
      .replace(/\{\d\}(?: ?\{\d\})*/gu, /\{\d\}/u.test(english) ? "…" : "");
  }

  window.AniilogsItemSources = Object.freeze({ text, possible, sentence, shopName, body, factText, variantLabel, path, dates });
})();
