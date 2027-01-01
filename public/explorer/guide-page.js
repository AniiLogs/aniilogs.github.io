// game-audit: n/a renders damage-guide.js; no game rules of its own
(() => {
  "use strict";

  // One guide from the Guides page (/guides/, guides.js): a guide registered in window.AniilogsGuides (damage-guide.js,
  // interlink-guide.js) laid out with a table of contents, a link for every section (#guide-<id>, also usable in a
  // shared link), "Back to contents" after each section and, on desktop, contents that stay beside the text and mark
  // the section being read. guides.js mounts it with render({ guide, aniilog }).
  const BASIS_LABELS = Object.freeze({
    exact: ["From the game files", "Read straight from the game's scripts or tables."],
    "by-name": ["Not verified: matched by name", "The formula input is matched to a game stat by its name; the code that passes it in runs on the game's server. Not yet checked in the game."],
    inferred: ["Not verified: inferred", "A reasoned reading of the game data, not something the files state outright. Not yet checked in the game."],
    text: ["From the game text", "Taken from the game's own skill text rather than its effect data."],
    server: ["Worked out on the server", "The game's server computes this and only sends the result, so the formula isn't in the game files."],
    measured: ["Measured from real results", "Read from real results by the aLogs meter, not from the game files."],
    ours: ["AniiLogs' own rule", "How AniiLogs works this out. It isn't a rule of the game, and it may still change."],
  });
  const SECTION_PREFIX = "guide-";
  // Aniimo named in the text, as { pattern, ids }: each name gets the "take me there" link (/aniimo-link.js) after it.
  let aniimoNames = null;

  function el(tag, className = "", text = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== "") node.textContent = text;
    return node;
  }

  // The Basic Form of every Aniimo the Aniilog lists, by name (longest first, so "Flameruff" isn't cut short).
  function readAniimoNames(aniilog) {
    const ids = new Map();
    for (const entry of aniilog?.entries || []) {
      const name = String(entry?.name || "").trim();
      if (!name || !/^\d+$/u.test(String(entry.form_id || ""))) continue;
      const basic = /^basic/iu.test(String(entry.form_key || entry.form_label || "basic"));
      if (!ids.has(name) || basic && !ids.get(name).basic) ids.set(name, { id: String(entry.form_id), basic });
    }
    if (!ids.size) return null;
    const names = [...ids.keys()].sort((left, right) => right.length - left.length)
      .map((name) => name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
    return { pattern: new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join("|")})(?![\\p{L}\\p{N}])`, "gu"), ids };
  }

  // Plain text as nodes, with a link after the first mention of each Aniimo it names (the text itself is never parsed as HTML).
  function linkedText(text) {
    const value = String(text);
    if (!aniimoNames || !window.AniilogsAniimoLink) return [document.createTextNode(value)];
    const nodes = [];
    const linked = new Set();   // one link per Aniimo per paragraph
    let last = 0;
    for (const match of value.matchAll(aniimoNames.pattern)) {
      if (linked.has(match[0])) continue;
      linked.add(match[0]);
      const end = match.index + match[0].length;
      nodes.push(document.createTextNode(value.slice(last, end)));
      const link = window.AniilogsAniimoLink.create(aniimoNames.ids.get(match[0]).id, match[0]);
      if (link) nodes.push(link);
      last = end;
    }
    nodes.push(document.createTextNode(value.slice(last)));
    return nodes;
  }

  function linkedEl(tag, className, text) {
    const node = el(tag, className);
    node.append(...linkedText(text));
    return node;
  }

  function scrollToId(id, focus) {
    const target = document.getElementById(id);
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "start" });
    if (focus) target.focus({ preventScroll: true });
    try {
      const url = new URL(window.location.href);
      url.hash = id;
      window.history.replaceState(window.history.state, "", url);
    } catch {
      // The link still scrolls; only the address bar doesn't update.
    }
  }

  function basisBadge(basis) {
    const [label, detail] = BASIS_LABELS[basis] || [basis, ""];
    const badge = el("span", `guide-basis is-${basis}`, label);
    if (detail) badge.title = detail;
    return badge;
  }

  function renderTable(table) {
    const wrap = el("div", "guide-table-wrap");
    const node = el("table", "guide-table");
    const head = el("tr");
    table.columns.forEach((column) => head.append(el("th", "", column)));
    const thead = el("thead");
    thead.append(head);
    const tbody = el("tbody");
    table.rows.forEach((row) => {
      const line = el("tr");
      row.forEach((cell, index) => line.append(linkedEl(index === 0 ? "th" : "td", "", String(cell))));
      tbody.append(line);
    });
    node.append(thead, tbody);
    wrap.append(node);
    return wrap;
  }

  // parts: [[heading, [section id]]], for a guide whose contents are grouped (and which shows one section at a time).
  function renderContents(sections, compact, parts) {
    const nav = el(compact ? "details" : "nav", "guide-toc");
    nav.id = compact ? "guide-contents" : "guide-contents-side";
    nav.tabIndex = -1;
    if (compact) nav.open = !parts;
    const title = el(compact ? "summary" : "h2", "guide-toc-title", "Contents");
    const lists = (parts || [["", sections.map((section) => section.id)]]).map(([heading, ids]) => {
      const list = el(parts ? "ul" : "ol");
      if (heading) {
        const all = el("button", "guide-toc-part", heading);   // shows the whole part (showOneSection)
        all.type = "button";
        all.dataset.guidePart = ids.join(" ");
        const item = el("li");
        item.append(all);
        list.append(item);
      }
      ids.forEach((id) => {
        const section = sections.find((one) => one.id === id);
        if (section) list.append(contentsItem(section));
      });
      return list;
    });
    nav.append(title, ...lists);
    return nav;
  }

  function contentsItem(section) {
    const item = el("li");
    const link = el("a", "", section.title);
    link.href = `#${SECTION_PREFIX}${section.id}`;
    link.dataset.guideSection = section.id;
    link.addEventListener("click", (event) => {
      event.preventDefault();
      scrollToId(`${SECTION_PREFIX}${section.id}`, true);
    });
    item.append(link);
    return item;
  }

  function renderSection(section) {
    const node = el("section", "guide-section");
    node.id = `${SECTION_PREFIX}${section.id}`;
    node.tabIndex = -1;
    const head = el("header", "guide-section-head");
    const title = el("h2", "", section.title);
    const anchor = el("a", "guide-anchor", "#");
    anchor.href = `#${SECTION_PREFIX}${section.id}`;
    anchor.setAttribute("aria-label", `Link to ${section.title}`);
    anchor.addEventListener("click", (event) => {
      event.preventDefault();
      scrollToId(node.id, false);
    });
    title.append(" ", anchor);
    head.append(title);
    if (section.basis) head.append(basisBadge(section.basis));
    node.append(head);
    (section.paragraphs || []).forEach((text) => node.append(linkedEl("p", "", text)));
    if (section.table?.rows?.length) node.append(renderTable(section.table));
    // a list the page loads by itself (/guides/guides.js)
    if (section.data) {
      const box = el("div", "skill-formulas");
      box.dataset.load = section.data;
      node.append(box);
    }
    // formulas, each as a card with its graphs (/guides/formula-cards.js)
    if (section.formulas?.length && window.AniilogsFormulaCards) {
      const cards = el("div", "formula-cards");
      cards.append(...section.formulas.map((card) => window.AniilogsFormulaCards.render(card, { renderTable, basisBadge })));
      node.append(cards);
    }
    // Open questions to test in the game, as a checklist.
    if (section.tests?.length) {
      const list = el("ul", "guide-tests");
      section.tests.forEach((test) => {
        const item = el("li");
        item.id = `${SECTION_PREFIX}test-${test.id}`;
        item.append(el("span", "guide-test-box", ""), linkedEl("span", "", test.text));
        list.append(item);
      });
      node.append(list);
    }
    if (section.note) node.append(linkedEl("p", "guide-note", section.note));
    const back = el("a", "guide-back", "Back to contents");
    back.href = "#guide-contents";
    back.addEventListener("click", (event) => {
      event.preventDefault();
      // Desktop shows the side contents; phones the fold-out list at the top.
      const side = document.getElementById("guide-contents-side");
      scrollToId(side && side.getClientRects().length && getComputedStyle(side).display !== "none" ? "guide-contents-side" : "guide-contents", true);
    });
    node.append(back);
    return node;
  }

  // Marks the contents entry of the section being read (desktop contents).
  function watchCurrentSection(root) {
    if (!("IntersectionObserver" in window)) return;
    const links = new Map([...root.querySelectorAll(".guide-toc a[data-guide-section]")].map((link) => [`${SECTION_PREFIX}${link.dataset.guideSection}`, link]));
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (!visible) return;
      links.forEach((link, id) => link.toggleAttribute("aria-current", id === visible.target.id));
    }, { rootMargin: "-15% 0px -70% 0px" });
    root.querySelectorAll(".guide-section").forEach((section) => observer.observe(section));
  }

  // One section at a time, or one whole part: the contents (or a link to a section) choose it.
  function showOneSection(root, guide) {
    const show = (id) => {
      const ids = id.split(" ");
      if (!guide.sections.some((section) => section.id === ids[0])) return;
      root.querySelectorAll(".guide-section").forEach((node) => { node.hidden = !ids.some((one) => node.id === `${SECTION_PREFIX}${one}`); });
      root.querySelectorAll(".guide-toc [data-guide-section], .guide-toc [data-guide-part]")
        .forEach((link) => link.toggleAttribute("aria-current", (link.dataset.guideSection || link.dataset.guidePart) === id));
    };
    // before the link's own click, which scrolls to the section
    root.addEventListener("click", (event) => {
      const link = event.target.closest("[data-guide-section], [data-guide-part]");
      if (!link) return;
      show(link.dataset.guideSection || link.dataset.guidePart);
      if (link.dataset.guidePart) scrollToId(`${SECTION_PREFIX}${link.dataset.guidePart.split(" ")[0]}`, true);
      const fold = link.closest("details.guide-toc");
      if (fold) fold.open = false;
    }, true);
    show(guide.sections[0].id);
    show(decodeURIComponent(window.location.hash).replace(`#${SECTION_PREFIX}`, ""));
  }

  // render({ guide, aniilog }): the Aniilog data, when given, links every Aniimo the guide names to its page.
  function render({ guide = null, aniilog = null } = {}) {
    aniimoNames = readAniimoNames(aniilog);
    const root = el("div", "guide-page");
    if (!guide?.sections?.length) {
      root.append(el("p", "duel-note", "The guide isn't available right now."));
      return root;
    }
    const intro = el("p", "guide-intro", guide.intro || "");
    const layout = el("div", "guide-layout");
    const contents = renderContents(guide.sections, false, guide.parts);
    const article = el("article", "guide-article");
    article.append(intro, renderContents(guide.sections, true, guide.parts), ...guide.sections.map(renderSection));
    layout.append(contents, article);
    root.append(layout);
    if (guide.parts) showOneSection(root, guide);
    else window.setTimeout(() => watchCurrentSection(root), 0);
    // A shared link to a section opens on it.
    const hash = decodeURIComponent(window.location.hash.replace(/^#/u, ""));
    if (hash.startsWith(SECTION_PREFIX)) window.setTimeout(() => scrollToId(hash, false), 60);
    return root;
  }

  window.AniilogsGuidePage = Object.freeze({ render, SECTION_PREFIX });
})();
