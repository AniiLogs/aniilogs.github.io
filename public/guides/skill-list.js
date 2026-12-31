// game-audit: n/a lists the skills of a guide; what they do comes with the guide
// The searchable skill list of a guide (a section with "data", guides.js): cards under headings, in as many columns as fit.
// Data: { groups: [{ id, title, note, rows }] }; a row: { n: name, y: what it is (Skill, Core Skill, Ultimate, Trait…), yb: y only by its name, w: [Aniimo], d: the game's text, h: heading, t: [tag],
// e: element, p: icon, cd: cooldown, ep: Energy, far: [["hit" | "sent" | "least" | "place" | "attack", distance]], l: effects }; an effect: { v: value,
// t: what, w: who gets it, s: seconds, r: area, c: when, u: the stat it grows with, m: how much of it gives the most,
// a: all values, g: graphs }. Graphs are drawn by formula-cards.js.
(() => {
  "use strict";
  const PAGE = 120;
  const CARD = 320;                                            // a card's narrowest width, and the gap between two
  const GAP = 10;
  const FEW_TAGS = 12;
  // An entry's kind the game's files don't prove (y with yb): why it's only a guess from its name
  const BY_NAME = {
    "Trait": "Trait? Going by its name: the game's server applies traits, so its files don't say which effect belongs to which trait.",
    "Holo-Battle Sim item": "Holo-Battle Sim item? Going by the name of the table that lists it: none of the game's scripts read that table.",
  };
  const REACH = { "Full Team Support": "Teammates too", "Own Party Support": "Own Aniimo" };
  // whole phrases, so each language words them in one piece (public/i18n/<language>/guides.json)
  const FAR = { hit: "{far} range", sent: "{far} range", least: "{far} range, or more", attack: "{far} attack range", place: "{far} placing range" };
  const FAR_TEXT = {
    hit: (far) => `Reaches up to ${far} from the user`,
    sent: (far) => `Reaches up to ${far} without a target; with one, it flies all the way to it`,
    least: (far) => `Reaches at least ${far}; the rest depends on where things land in the fight`,
    place: (far) => `Can be placed up to ${far} away`,
    attack: (far) => `Attacks a locked target from ${far}; farther away, the Aniimo moves closer first`,
  };
  const DEF = 300;
  const SHARES = { hp: ["Max HP", 30000], dmg: ["Damage dealt", 10000], loss: ["Missing HP", 30000], cur: ["Current HP", 30000], def: ["DEF", 1000] };

  function el(tag, className = "", text = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== "") node.textContent = text;
    return node;
  }
  function button(className, text) {
    const node = el("button", className, text);
    node.type = "button";
    return node;
  }
  const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  // The guide's lines in the visitor's language (guides.js, guide-text.json): { text: { English: line }, rows: { "group/id": { d, dn, n } } };
  // n: the name of that very skill, where another one shares its English name.
  // The data stays English (tags, who and kinds are also its keys); only what is shown goes through tr().
  let TEXT = null;
  const tr = (value) => (value && TEXT?.text?.[value]) || value;
  // a line the language file lacks stays whole English: the page's word-by-word lookup would leave it half translated
  const whole = (node, value) => {
    if (TEXT && value && !TEXT.text?.[value]) node.dataset.i18nSkip = "";
    return node;
  };
  const own = (group, row) => TEXT?.rows?.[`${group}/${row.i}`] || null;
  const nameOf = (group, row) => own(group, row)?.n || tr(row.n);
  // a sentence with values, in the language (localization.js format: its catalogue entry by this English)
  const say = (english, values) => (window.AniipediaI18n?.format
    ? window.AniipediaI18n.format(english, values)
    : english.replace(/\{(\w+)\}/gu, (_, name) => values[name]));
  const slug = (text) => text.toLowerCase().replace(/[^a-z]+/gu, "-");
  const lasts = (effect) => (effect.s > 0 && effect.s < 900 ? `${effect.s.toLocaleString(window.AniipediaI18n?.intlLocale, { maximumFractionDigits: 1 })} s` : "");
  const range = (to, steps = 24) => Array.from({ length: steps + 1 }, (_, i) => (to * i) / steps);

  // Graphs: one for each kind of input, up to 4 lines each; boosts that only last for a time are bars instead.
  function graphs(row, group) {
    const found = new Map();
    const bars = [];
    const put = (key, x, xs, name, ys, full) => {
      let n = 0;
      while (found.get(`${key}${n}`)?.series.length >= 4) n += 1;
      const data = found.get(`${key}${n}`) || { x: tr(x), xs, series: [], mark: full ? { x: full, text: say("Full at {value} {x}", { value: full.toLocaleString(window.AniipediaI18n?.intlLocale), x: tr(x) }) } : null };
      if (data.series.some((line) => line.name === name)) return;
      data.series.push({ name, ys });
      found.set(`${key}${n}`, data);
    };
    for (const effect of row.l) {
      const name = `${tr(effect.v)} ${tr(effect.t)}`.trim();
      if (lasts(effect) && !bars.some((bar) => bar.name === name && bar.s === effect.s)) bars.push({ name, s: effect.s });
      for (const g of effect.g || []) {
        if (g.k === "hit") put("hit", `ATK, against ${DEF} DEF`, range(2000), tr(g.n) || name, range(2000).map((atk) => Math.max(atk - DEF, atk / 10) * g.m));
        else if (g.k === "curve") put(`curve${g.x}${g.p}${g.full}-`, g.x, g.xs, name, g.ys, g.full);
        else if (g.k === "share") {
          const [x, to] = SHARES[g.s] || SHARES.hp;
          put(`share${g.s}`, x, range(to), name, range(to).map((value) => value * g.m));
        }
      }
    }
    const out = [...found.values()].map((data) => window.AniilogsFormulaCards.chart(data, nameOf(group, row)));
    if (bars.length) {
      const longest = Math.max(...bars.map((bar) => bar.s));
      const box = el("figure", "skill-bars");
      box.append(el("figcaption", "", "How long it lasts"));
      for (const bar of bars.sort((a, b) => b.s - a.s)) {
        const line = el("div", "skill-bar-row");
        const track = el("span", "skill-track");
        const fill = el("i");
        fill.style.width = `${(bar.s / longest) * 100}%`;
        track.append(fill);
        line.append(el("span", "", bar.name), el("strong", "", lasts(bar)), track);
        box.append(line);
      }
      out.push(box);
    }
    return out;
  }

  const needs = (effect) => (effect.m ? say("full at {value} {u}", { value: effect.m.toLocaleString(window.AniipediaI18n?.intlLocale), u: tr(effect.u) }) : "");

  function effectLine(effect, full) {
    const line = el("li", `skill-effect is-${slug(effect.k)}`);
    const text = whole(el("span", "", effect.v ? tr(effect.t) : capital(tr(effect.t))), effect.t);
    const extra = full
      ? [lasts(effect) && say("for {seconds} s", { seconds: lasts(effect).replace(/ s$/u, "") }), tr(effect.r), needs(effect) || (effect.u && say("more with {u}", { u: tr(effect.u) })), tr(effect.c), effect.a && say("all hits: {a}", { a: tr(effect.a) })]
      : [lasts(effect), tr(effect.r), needs(effect)];
    const small = extra.filter(Boolean).map((part) => (part.length < 30 ? part.replaceAll(" ", " ") : part)).join(" · ");
    if (small) text.append(" ", el("small", "", small));
    if (effect.v) line.append(el("strong", "", tr(effect.v)));
    else line.classList.add("is-long");
    line.append(text);
    return line;
  }

  // Who an effect reaches, said first on its card line, so a minus value reads as what it does to enemies
  const ON = {
    "itself": "On itself", "the player's own Aniimo": "On your own Aniimo", "Aniimo nearby, teammates' too": "On teammates too",
    "enemies it reaches": "On enemies", "its target": "On its target", "every player's Aniimo": "On every player's Aniimo",
    "the one who caused it": "On the one who caused it",
  };
  const foe = (who) => who === "enemies it reaches" || who === "the one who caused it";

  // A card line: the value and what it changes, how long on the right; below it who gets it, where and how it grows
  function cardLine(effect, whos) {
    const line = el("li", `skill-line${whos.every(foe) ? " is-foe" : ""}`);
    const top = el("span", "skill-line-top");
    if (effect.v) top.append(el("strong", "", tr(effect.v)));
    top.append(whole(el("span", "skill-line-what", effect.v ? tr(effect.t) : capital(tr(effect.t))), effect.t));
    if (lasts(effect)) top.append(el("span", "skill-line-time", lasts(effect)));
    // English drops the repeated "On"; another language keeps each phrase whole, as its catalogue words it
    const english = (window.AniipediaI18n?.locale || "en") === "en";
    const phrase = (text) => window.AniipediaI18n?.translate?.(text) || text;
    const on = [...new Set(whos)].map((who, i) => (!ON[who] ? (i ? tr(who) : capital(tr(who)))
      : i && english ? ON[who].replace(/^On /u, "") : phrase(ON[who]))).join(", ");
    line.append(top);
    // its restriction (the owner, 5 Dec: Rose Garden's crit damage is only on Grass attacks) right after who, in its own
    // colour, so a value never reads as more than it is
    const only = restriction(effect.c);
    const rest = [tr(effect.r), needs(effect)].filter(Boolean).join(" · ");
    if (on || only || rest) {
      const small = el("small");
      small.append(on);
      if (only) small.append(on ? " · " : "", whole(el("span", "skill-if", only), effect.c));
      if (rest) small.append(on || only ? " · " : "", rest);
      line.append(small);
    }
    return line;
  }

  // How a card says an effect's condition: as the game's code has it, or that it only sometimes applies
  // the guide's data words every restriction from the game's code (never "in some cases"), so it is shown as it is
  function restriction(c) {
    return tr(c) || "";
  }

  function card(row, iconUrl, group) {
    const node = button("skill-card", "");
    node.setAttribute("aria-expanded", "false");
    if (row.e) node.dataset.element = row.e;
    const head = el("span", "skill-head");
    if (row.p && iconUrl(row.p)) {
      const icon = el("img");
      Object.assign(icon, { alt: "", loading: "lazy", decoding: "async", width: 40, height: 40, src: iconUrl(row.p) });
      icon.addEventListener("error", () => icon.remove(), { once: true });
      head.append(icon);
    }
    const title = el("span", "skill-title");
    if (row.y) title.append(el("span", `skill-kind is-${slug(row.y)}`, row.yb ? `${tr(row.y)}?` : tr(row.y)));
    title.append(el("strong", "", nameOf(group, row)));
    const far = row.far && say(FAR[row.far[0][0]], { far: tr(row.far[0][1]) });
    const who = [(row.w || []).map(tr).join(", "), tr(row.e), far].filter(Boolean).join(" · ");
    if (who) title.append(el("small", "", who));
    head.append(title);
    const reach = (row.t || []).find((tag) => REACH[tag]);
    if (reach) head.append(el("span", `skill-reach is-${slug(reach)}`, REACH[reach]));
    const list = el("ul", "skill-lines");
    // the same effect on two kinds of target is one line here, naming both
    const same = (a, b) => a.v === b.v && a.t === b.t;
    const shown = row.l.filter((effect, i) => row.l.findIndex((one) => same(one, effect)) === i);
    list.append(...shown.slice(0, 2).map((effect) => cardLine(effect, row.l.filter((one) => same(one, effect)).map((one) => one.w))));
    if (shown.length > 2) {
      list.append(el("li", "skill-rest", say("{n, plural, one {+ # more effect, open the card for all} other {+ # more effects, open the card for all}}", { n: shown.length - 2 })));
    }
    // nothing of its own to read a number from (it summons something, say): the game's own text instead
    if (!shown.length && row.d) {
      const local = own(group, row)?.d;
      const text = el("li", "skill-line-text", local || row.d);
      if (local) text.dataset.i18nSkip = "";
      list.append(text);
    }
    node.append(head, list);
    return node;
  }

  // Proof: the game's own code and data behind each effect, from the skill down to the number. code: { s: [line], r: { id: [[effect, [line index]]] } }
  function proof(row, loadCode) {
    const node = el("details", "skill-proof");
    node.append(el("summary", "", "Proof: the game's code"));
    node.addEventListener("toggle", async () => {
      if (!node.open || node.childElementCount > 1) return;
      const wait = el("p", "skill-facts", "Loading");
      node.append(wait);
      const code = await loadCode();
      if (!code?.r?.[row.i]) {
        wait.textContent = "Couldn't load the code. Close this and open it again to retry.";
        node.addEventListener("toggle", () => wait.remove(), { once: true });
        return;
      }
      wait.remove();
      for (const [label, lines] of code.r[row.i]) {
        const source = el("pre", "formula-code");
        source.append(el("code", "", lines.map((at) => code.s[at]).join("\n")));
        node.append(el("h4", "", label), source);
      }
    });
    return node;
  }

  function panel(row, pickTag, loadCode, group) {
    const node = el("section", "skill-panel");
    node.setAttribute("aria-label", nameOf(group, row));
    const about = el("div", "skill-about");
    about.append(el("h3", "", nameOf(group, row)));
    // the game's own text in the language, with its notes, when the game has it
    const words = row.d && own(group, row);
    const local = words?.d ? words : null;
    // the game's own text in the language is shown as it is: the page's word lookup stays out of it
    const asIs = (node) => {
      if (local) node.dataset.i18nSkip = "";
      return node;
    };
    if (row.d) about.append(asIs(el("p", "", local?.d || row.d)));
    (local ? local.dn || [] : (row.dn || []).map(tr)).forEach((note) => about.append(asIs(el("p", "skill-grows", note))));   // how each value in the text grows with a stat
    if (row.yb) about.append(el("p", "skill-grows", BY_NAME[row.y] || `${row.y}: going by its name only.`));
    const facts = [row.cd && `${row.cd} s cooldown`, row.ep && `${row.ep} Energy`].filter(Boolean).join(" · ");
    if (facts) about.append(el("p", "skill-facts", facts));
    (row.far || []).forEach(([how, far]) => about.append(el("p", "skill-facts", FAR_TEXT[how](tr(far)))));
    if (row.st?.length) {                                      // what two copies of its effects do (the game's own buff settings)
      about.append(el("h4", "skill-stack-head", "Two copies"));
      row.st.forEach((note) => about.append(whole(el("p", "skill-grows", tr(note)), note)));
    }
    const tags = el("div", "skill-tags");
    for (const tag of [row.y, row.e, ...(row.t || [])].filter(Boolean)) {
      const chip = button("skill-tag", tr(tag));
      chip.addEventListener("click", () => pickTag(tag));
      tags.append(chip);
    }
    about.append(tags);
    const effects = el("div", "skill-effects");
    for (const who of new Set(row.l.map((effect) => effect.w))) {
      const list = el("ul");
      list.append(...row.l.filter((effect) => effect.w === who).map((effect) => effectLine(effect, true)));
      effects.append(el("h4", "", capital(tr(who))), list);
    }
    const charts = el("div", "skill-graphs");
    charts.append(...graphs(row, group));
    node.append(about, effects, charts, ...(loadCode ? [proof(row, loadCode)] : []));
    return node;
  }

  // data: above; iconUrl(path): the address of a game icon, or ""; loadCode(group id): the code of its skills (Developer
  // Mode only; without it, no Proof section)
  function render(data, { iconUrl = () => "", loadCode = null, guideText = null } = {}) {
    TEXT = guideText;
    const box = el("div", "skill-list");
    const tabs = el("div", "skill-tabs");
    const search = el("input", "skill-search");
    Object.assign(search, { type: "search", placeholder: "Search skills, Aniimo, effects or tags" });
    search.setAttribute("aria-label", "Search skills, Aniimo, effects or tags");
    const chips = el("div", "skill-tags");
    const note = el("p", "skill-note");
    const groups = el("div", "skill-groups");                 // a heading and a grid of cards each
    const more = button("skill-more", "Show more");
    const picked = new Set();
    const text = new Map();
    let current = data.groups[0];
    let allTags = false;
    let found = [];
    let shown = 0;
    let open = null;
    let columns = 1;
    let group = null;                                          // the one being filled

    // As many columns as fit. A small group only takes the columns it needs, so the next one can stand beside it.
    const fit = () => {
      groups.style.setProperty("--columns", columns);
      groups.querySelectorAll(".skill-group").forEach((group) => { group.style.gridColumn = `span ${Math.min(group.dataset.size, columns)}`; });
    };
    new ResizeObserver(([entry]) => {
      const now = Math.max(1, Math.floor((entry.contentRect.width + GAP) / (CARD + GAP)));
      if (now === columns) return;
      columns = now;
      close();
      fit();
    }).observe(groups);
    const codes = new Map();
    const codeOf = async (id) => {
      if (!codes.get(id)) codes.set(id, await loadCode(id));
      return codes.get(id);
    };

    const tagsOf = (row) => [row.y, row.e, ...(row.t || [])].filter(Boolean);
    // the words of each search typed ("wind; fire": /multi-search.js)
    const searches = () => window.AniilogsSearch.parts(window.AniilogsSearch.plain(search.value).toLowerCase()).map((part) => part.split(/\s+/u).filter(Boolean));
    const matches = (group) => {
      const wanted = searches();
      return group.rows.filter((row) => {
        if (!text.has(row)) {
          const words = [row.n, ...(row.w || []), ...tagsOf(row), row.d || "", ...(row.st || []), ...row.l.map((effect) => `${effect.v} ${effect.t}`)];
          // in another language: what is shown too, so a search in that language finds it
          if (TEXT) words.push(...words.map(tr), own(group.id, row)?.d || "", own(group.id, row)?.n || "");
          text.set(row, window.AniilogsSearch.plain(words.join(" ")).toLowerCase());
        }
        return [...picked].every((tag) => tagsOf(row).includes(tag)) && window.AniilogsSearch.any(wanted, (words) => words.every((word) => text.get(row).includes(word)));
      });
    };
    const close = () => {
      open?.card.setAttribute("aria-expanded", "false");
      open?.panel.remove();
      open = null;
    };
    const pickTag = (tag) => {
      if (!picked.delete(tag)) picked.add(tag);
      draw();
      box.scrollIntoView({ block: "nearest" });
    };
    const next = () => {
      for (const row of found.slice(shown, shown + PAGE)) {
        const before = found[shown - 1];
        if (before?.h !== row.h) {
          const heading = el("h3", "skill-heading", tr(row.h));
          const size = found.filter((one) => one.h === row.h).length;
          heading.append(" ", el("small", "", String(size)));
          group = el("section", "skill-group");
          group.dataset.size = size;
          group.append(heading);
          groups.append(group);
        }
        const node = card(row, iconUrl, current.id);
        node.addEventListener("click", () => {
          const again = open?.card === node;
          close();
          if (again) return;
          open = { card: node, panel: panel(row, pickTag, loadCode && (() => codeOf(current.id)), current.id) };
          node.setAttribute("aria-expanded", "true");
          // the grid puts it under the card's row, across the whole width
          // A small group can sit beside groups that come before it on the page (the grid packs gaps), so the panel goes
          // to the row just under the group as it stands on screen, not after it in the page.
          const home = node.parentElement;
          if (home.dataset.size <= columns) {
            const tops = [...new Set([...groups.children].map((one) => one.offsetTop))].sort((a, b) => a - b);
            open.panel.style.gridRow = String(tops.indexOf(home.offsetTop) + 2);
            home.after(open.panel);
          } else {
            node.after(open.panel);
          }
        });
        group.append(node);
        shown += 1;
      }
      more.hidden = shown >= found.length;
      fit();
    };
    function draw() {
      close();
      const results = new Map(data.groups.map((group) => [group, matches(group)]));
      tabs.replaceChildren(...data.groups.map((group) => {
        const tab = button("skill-tab", tr(group.title));
        tab.append(" ", el("small", "", String(results.get(group).length)));
        tab.setAttribute("aria-pressed", String(group === current));
        tab.addEventListener("click", () => { current = group; draw(); });
        return tab;
      }));
      found = results.get(current);
      const count = new Map([...picked].map((tag) => [tag, 0]));
      found.forEach((row) => new Set(tagsOf(row)).forEach((tag) => count.set(tag, (count.get(tag) || 0) + 1)));
      const sorted = [...count].sort((a, b) => picked.has(b[0]) - picked.has(a[0]) || b[1] - a[1]);
      chips.replaceChildren(...(allTags ? sorted : sorted.slice(0, Math.max(FEW_TAGS, picked.size))).map(([tag, n]) => {
        const chip = button("skill-tag", tr(tag));
        chip.append(" ", el("small", "", String(n)));
        chip.setAttribute("aria-pressed", String(picked.has(tag)));
        chip.addEventListener("click", () => pickTag(tag));
        return chip;
      }));
      if (sorted.length > FEW_TAGS) {
        const all = button("skill-tag is-all", allTags ? "Fewer tags" : `All ${sorted.length} tags`);
        all.addEventListener("click", () => { allTags = !allTags; draw(); });
        chips.append(all);
      }
      note.textContent = found.length ? tr(current.note) : "Nothing here matches. The numbers on the tabs show where there are matches.";
      groups.replaceChildren();
      shown = 0;
      next();
    }
    search.addEventListener("input", draw);
    more.addEventListener("click", next);
    draw();
    const bar = el("div", "skill-find");
    bar.append(tabs, search);
    box.append(bar, chips, note, groups, more);
    return box;
  }

  window.AniilogsSkillList = Object.freeze({ render });
})();
