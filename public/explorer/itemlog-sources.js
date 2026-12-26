// The lines under "How to obtain" on an item's page, in the reader's language. The item file writes them in English, put
// together from a name of the game and words around it ("Alpha Jabster (Held Item) levels 1–10 · 150x"). As a whole such a
// line is no text the game or the site has, so it is taken apart here and each piece translated by itself.
(() => {
  "use strict";

  // Shops whose English name the game uses for two shops with different names in other languages: the name's text id.
  const SHOP_UIDS = { "Holo-gizmo Shop": "1532944981" }; // shop_tag_data[12], the tab all its goods are listed under

  // A word the game has twice, spelled a little differently in French, so the English alone does not find it.
  const WORD_UIDS = { "Capability Awakening Materials": "1904855724" };

  // The item file's words where the game writes the same thing a little differently.
  const GAME_WORDING = {
    "first clear": "First Clear",
    "Rank reward": "Rank Rewards",
    "Home production": "Home Production",
    "Claim after completing 1 Safe Evacuation in any mode": "Claim after completing Safe Evacuation once in any mode",
  };

  function shopName(name, i18n) {
    if (i18n.locale === "en") return name;
    return SHOP_UIDS[name] ? i18n.translateUid(SHOP_UIDS[name], name) : i18n.translate(name);
  }

  // "Holo-gizmo Shop, Holiday Sale (from, to)": the names, not cut inside brackets
  function names(list) {
    return list.split(/, (?![^()]*\))/u);
  }

  function words(text, i18n) {
    const known = i18n.translate(GAME_WORDING[text] || text);
    if (known === GAME_WORDING[text]) return text;
    return Object.entries(WORD_UIDS).reduce((result, [word, uid]) => result.replace(word, () => i18n.translateUid(uid, word)), known);
  }

  // "1,500x", "2–5x, 75% chance"; "" for anything else
  function amount(text, i18n) {
    const match = text.match(/^([\d,]+)(?:–([\d,]+))?x(?:, (\d+)% chance)?$/u);
    if (!match) return "";
    const number = (value) => Number(value.replaceAll(",", "")).toLocaleString(i18n.intlLocale);
    const count = `${match.slice(1, 3).filter(Boolean).map(number).join("–")}x`;
    return match[3] ? `${count}, ${i18n.t("explorer.source_chance", { percent: match[3] })}` : count;
  }

  function source(text, i18n) {
    const more = text.match(/^…and ([\d,]+) more .+ sources$/u);
    if (more) return i18n.t("explorer.source_more", { count: more[1] });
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
      return /^(?:RV|Trainer)$/u.test(levels[1]) ? range : `${words(levels[1], i18n)} · ${range}`;
    }
    // "Breezy Plains: 56 forms researched"
    const counted = text.match(/^(.+): (\d[^:]*)$/u) || text.match(/^(Rank reward|Lucky Chest): (.+)$/u);
    if (counted) return `${words(counted[1], i18n)}: ${words(counted[2], i18n)}`;
    const ranks = text.match(/^(.+) \(ranks? (\d[\d,–]*)\)$/u);
    if (ranks) return `${words(ranks[1], i18n)} · ${i18n.t("explorer.source_ranks", { range: ranks[2] })}`;
    const noted = text.match(/^(.+) \((first clear|repeat clear|chapter reward|party loot the leader collected for you)\)$/u);
    if (noted) return `${words(noted[1], i18n)} · ${words(noted[2], i18n)}`;
    const known = words(text, i18n);
    if (known !== text && !/^(?:Harvest|Release) /u.test(known)) return known;
    // "Harvest Agave", "Release Bolty", "Helmut's Wish order": the heading above says what it is, the name is enough
    const name = text.match(/^(?:Harvest|Release) (.+)$/u) || text.match(/^(.+)'s Wish order$/u);
    return name ? words(name[1], i18n) : text;
  }

  /** One line. detail: as the item file has it; i18n: AniipediaI18n. English stays as it is. */
  function text(label, detail, i18n) {
    const line = String(detail ?? "");
    if (!line || !i18n || i18n.locale === "en") return line;
    const joined = (list) => list.join(/^(?:ja|zh)/u.test(i18n.locale) ? "、" : ", ");
    if (label === "Shop" && !/^[^,]+ · male version of /u.test(line)) return joined(names(line).map((name) => shopName(name, i18n)));
    if (label === "Crafting") return joined(names(line).map((name) => words(name, i18n)));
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
    return [source(pieces.join(" · "), i18n), ...after].join(" · ");
  }

  window.AniilogsItemSources = Object.freeze({ text, shopName });
})();
