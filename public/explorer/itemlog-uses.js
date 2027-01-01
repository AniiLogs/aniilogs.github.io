// "What it is used for" on an item's page: everything that asks for the item besides recipes, shops and Aniimo progression
// (home orders, RV upgrades, talents …), and the things that belong with it (an outfit and its accessories, furniture
// and its blueprint). The item file names the use and holds the rows; the words are here and in public/i18n.
(() => {
  // use -> [the site's English heading] or [the game's own name, its text id]
  const USES = Object.freeze({
    home_orders: ["Home Orders", "1313341013"],
    rv_upgrade: ["RV level-ups"],
    rv_module: ["RV module upgrades"],
    home_piece: ["Home upgrades"],
    home_plot: ["Home plots"],
    season_points: ["Season Collection", "1437798873"],
    season_vote: ["Starwish Vote", "1114830534"],
    season_end: ["Each one left at the end of the season becomes"],
    raid_talent: ["Egg Heist talents"],
    raid_polish: ["Polishing Egg Heist collection pieces"],
    skill: ["Enhancing an Aniimo's core skill"],
    star_up: ["Star Up", "1115907054"],
    potential: ["Capability Awakening", "1130565239"],
    held_contract: ["Contract between an Aniimo and its held items"],
    hues: ["Sparkling Hue", "1396909779"],
    talent: ["Talents", "1124889478"],
    open_chest: ["Opening chests"],
    open_item: ["Needed to open"],
    used_with: ["Used together with"],
    aniimo_exchange: ["Aniimo Exchange", "1192837197"],
    redesign: ["Changing your look"],
    stands_in: ["Can stand in for"],
    branch: ["Nurture Branch", "2074848014"],
    machine: ["Exchange machine"],
    blueprint: ["Unlocks this furniture"],
    recipe_note: ["Unlocks these recipes"],
  });
  const RELATED = Object.freeze({
    needs_blueprint: "Blueprint needed",
    outfit_parts: "Also belongs to this outfit",
    part_of_outfit: "Part of this outfit",
    set_pieces: "Pieces of this set",
    set_reward: "Reward for the full set",
    part_of_set: "Part of this set",
    special_forms: "Special forms of this crop",
  });
  const SHOWN = 8;

  const number = (value, i18n, options) => Number(value).toLocaleString(i18n.intlLocale, options);
  const range = ([from, to], i18n) => (from === to ? number(from, i18n) : `${number(from, i18n)}–${number(to, i18n)}`);

  function heading(use, i18n) {
    const [english, uid] = USES[use] || [];
    if (!english) return "";
    return uid ? i18n.translateUid(uid, english) : i18n.translate(english);
  }

  /** The words of a row, without the name of a linked item: "Level 3 · 25x", "Plot 2 · 2,000x", "Levels 1–4 · 10x". */
  function rowText(row, i18n) {
    const amount = row.amounts ? range(row.amounts, i18n) : row.amount ? number(row.amount, i18n) : "";
    return [
      row.text && (row.uid ? i18n.translateUid(row.uid, row.text) : i18n.translate(row.text)),
      row.stage && i18n.format("Stage {n}", { n: row.stage }),
      row.level && i18n.format("Level {n}", { n: row.level }),
      row.levels && i18n.format("Levels {range}", { range: range(row.levels, i18n) }),
      amount && (row.per === "order" ? i18n.format("{amount}x per order", { amount }) : `${amount}x`),
      row.votes && i18n.format("{count, plural, one {# vote} other {# votes}}", { count: row.votes }),
      row.points && i18n.format("{count, plural, one {# point each} other {# points each}}", { count: row.points }),
    ].filter(Boolean).join(" · ");
  }

  /** The uses that still count: one with an end goes when its season does. */
  function current(uses, now = Date.now()) {
    return (Array.isArray(uses) ? uses : []).filter((use) => USES[use?.use] && Array.isArray(use.rows) && !(use.until && use.until * 1000 < now));
  }

  function limitText(count, period, i18n) {
    const words = {
      day: "Limit: {count} a day",
      week: "Limit: {count} a week",
      month: "Limit: {count} a month",
      raid: "Limit: {count} per raid",
      once: "Limit: {count} in all",
    }[period];
    return words ? i18n.format(words, { count: number(count, i18n) }) : "";
  }

  /** Rows about the same item, one for each of its levels, stand together: [[row, row …], [row] …]. */
  function grouped(rows) {
    const groups = [];
    rows.forEach((row) => {
      const last = groups.at(-1);
      if (row.item_id && row.level && last?.[0].item_id === row.item_id) last.push(row);
      else groups.push([row]);
    });
    return groups;
  }

  function rowElement(rows, { i18n, reference, own }) {
    const [row] = rows;
    if (!row.item_id) {
      const line = document.createElement("p");
      own(line, rowText(row, i18n));
      return line;
    }
    const line = document.createElement("div");
    line.className = "catalog-use-row";
    // a row that says a level shows its amount beside it; else the amount stands before the item's name
    const { amount, ...item } = row;
    line.append(reference(row.level ? item : { ...item, amount }));
    if (row.level) {
      const levels = document.createElement("small");
      rows.forEach((one) => {
        const words = document.createElement("span");
        own(words, rowText(one, i18n));
        levels.append(words);
      });
      line.append(levels);
    }
    return line;
  }

  function card(title, allRows, options, until) {
    const rows = grouped(allRows);
    const { i18n, own } = options;
    const element = document.createElement("article");
    element.className = "catalog-progression-use-card";
    const strong = document.createElement("strong");
    own(strong, title);
    element.append(strong);
    if (until) {
      const date = document.createElement("small");
      own(date, i18n.format("Until {date}", { date: new Date(until * 1000).toLocaleDateString(i18n.intlLocale, { dateStyle: "medium" }) }));
      element.append(date);
    }
    rows.slice(0, SHOWN).forEach((row) => element.append(rowElement(row, options)));
    if (rows.length > SHOWN) {
      const more = document.createElement("details");
      const summary = document.createElement("summary");
      own(summary, i18n.format("{count} more", { count: number(rows.length - SHOWN, i18n) }));
      more.append(summary);
      // a coin has over a hundred rows: they are made when the list is opened
      more.addEventListener("toggle", () => {
        if (more.childElementCount === 1) rows.slice(SHOWN).forEach((row) => more.append(rowElement(row, options)));
      });
      element.append(more);
    }
    return element;
  }

  function grid(cards) {
    const element = document.createElement("div");
    element.className = "catalog-progression-use-grid";
    element.append(...cards);
    return element;
  }

  /** options: i18n; section(title) makes a section; reference(item) a link to an item; own(element, text) sets a finished text. */
  function render(entry, options) {
    const uses = current(entry?.other_uses);
    if (!uses.length) return null;
    const section = options.section("What it is used for");
    section.append(grid(uses.map((use) => card(heading(use.use, options.i18n), use.rows, options, use.until))));
    return section;
  }

  function renderRelated(entry, options) {
    const groups = (Array.isArray(entry?.related) ? entry.related : []).filter((group) => RELATED[group?.kind] && group.rows?.length);
    if (!groups.length) return null;
    const section = options.section("Belongs together");
    section.append(grid(groups.map((group) => card(options.i18n.translate(RELATED[group.kind]), group.rows, options))));
    return section;
  }

  /** A special crop: the module that lets it grow, and how likely it is at each of the module's levels. */
  function chanceTexts(crop, i18n) {
    const percent = (value) => `${number(parseFloat(value), i18n, { maximumFractionDigits: 6 })}%`;
    return (Array.isArray(crop?.chances) ? crop.chances : []).map((chance) => [
      chance.level ? i18n.format("Level {n}", { n: chance.level }) : i18n.translate("Without the module"), percent(chance.percent),
    ].join(" · "));
  }

  function renderCrop(entry, options) {
    const crop = entry?.special_crop;
    if (!crop?.module) return null;
    const { i18n, own, reference } = options;
    const section = options.section("How this special crop grows");
    const element = document.createElement("article");
    element.className = "catalog-progression-use-card";
    const title = document.createElement("strong");
    own(title, crop.needs_level ? i18n.format("Level needed from this module: {n}", { n: crop.needs_level }) : i18n.translate("More likely with"));
    element.append(title, reference(crop.module));
    const texts = chanceTexts(crop, i18n);
    if (texts.length) {
      const chance = document.createElement("strong");
      own(chance, i18n.translate("Chance by the module's level"));
      element.append(chance, ...texts.map((text) => {
        const line = document.createElement("p");
        own(line, text);
        return line;
      }));
    }
    section.append(grid([element]));
    return section;
  }

  /** A text of the game with the values it leaves open: values maps the words of a mark to what stands there. */
  function filled(text, values) {
    return String(text ?? "").replace(/<customRichText\(([^>]*)\)>/gu, (mark, words) => values?.[words.replace(/\s/gu, "")] ?? "?");
  }

  window.AniilogsItemUses = Object.freeze({ render, renderCrop, chanceTexts, filled, renderRelated, current, grouped, heading, rowText, limitText });
})();
