// game-audit: n/a lists and mounts the guides (damage-guide.js, interlink-guide.js); no game rules of its own
// The Guides page (/guides/): without ?guide= it lists every guide in window.AniilogsGuides as a card, then the guides
// hosted elsewhere (window.AniilogsLinkedGuides, linked-guides.js), with ended event guides under Archived; with
// ?guide=<id> it shows that guide (guide-page.js), with a link back to the list. Section links (#guide-<id>) work as
// before. The Aniilog data, when it loads, links every Aniimo a guide names to its page.
(() => {
  "use strict";
  const root = document.querySelector("[data-guides]");
  if (!root) return;
  const body = root.querySelector("[data-guides-body]");
  const title = root.querySelector("[data-guides-title]");
  const lead = root.querySelector("[data-guides-lead]");
  const config = window.ANIILOGS_CONFIG || {};

  function el(tag, className = "", text = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== "") node.textContent = text;
    return node;
  }

  function contentUrl(path) {
    const base = String(config.contentBaseUrl || "").replace(/\/+$/u, "");
    if (!base) return "";
    const url = new URL(`${base}/${path}`, window.location.href);
    if (config.contentRevision) url.searchParams.set("v", config.contentRevision);
    return url.href;
  }

  // The Aniilog's entries, for the Aniimo links; the guides read fine without them.
  async function loadAniilog() {
    const url = contentUrl("data/aniilog_data.json");
    if (!url) return null;
    try {
      const response = await fetch(url);
      return response.ok ? await response.json() : null;
    } catch {
      return null;
    }
  }

  // Guides whose data the API serves (too big for this site's files). Everyone gets the public copy; with Developer
  // Mode on, the developers' copy: the same with the game's code (the API checks Developer Mode again).
  const DATA_GUIDES = ["formulas"];
  async function getJson(url, init) {
    if (!url) return null;
    try {
      const response = await fetch(url, init);
      return response.ok ? await response.json() : null;
    } catch {
      return null;
    }
  }
  const publicFile = (id) => getJson(contentUrl(`guides/${id}.json`));
  let guideFile = publicFile;
  let codeFile = null;                                          // Developer Mode only
  async function loadDataGuides() {
    let token = "";
    try {
      const preferences = JSON.parse(window.localStorage.getItem("aniilogs:explorer:preferences:v1") || "{}");
      if (preferences.developerMode === true) token = String(window.localStorage.getItem("aniilogs:auth:session:v1") || "");
    } catch { /* signed out */ }
    const api = String(config.apiUrl || config.shareApiUrl || "").replace(/\/+$/u, "");
    if (token && api) {
      const developerFile = (id) => getJson(`${api}/dev-content/guides/${id}.json`, { credentials: "omit", headers: { authorization: `Bearer ${token}` } });
      const first = await developerFile(DATA_GUIDES[0]);
      if (first) {
        guideFile = async (id) => (await developerFile(id)) || publicFile(id);
        codeFile = developerFile;
      }
    }
    const [loaded, text] = await Promise.all([Promise.all(DATA_GUIDES.map(guideFile)), guideText()]);
    return loaded.filter((guide) => guide?.id && guide.sections?.length).map((guide) => ({ ...localGuide(guide, text), dev: false, loaded: true }));
  }

  // The formula guide in the visitor's language (one of the game's 13): its lines come from the catalogue the guide's
  // generator translates once, its names and skill texts from the game's own text (guides/i18n/<locale>/guide-text.json:
  // { text: { English line: the line }, rows: { "group/id": { d, dn } } }). A line it doesn't have stays English.
  let guideTextLoad = null;
  function guideText() {
    const locale = window.AniipediaI18n?.locale;
    if (!locale || locale === "en") return Promise.resolve(null);
    guideTextLoad ||= getJson(contentUrl(`guides/i18n/${encodeURIComponent(locale)}/guide-text.json`))
      .then((data) => (data?.locale === locale && data.text ? data : null));
    return guideTextLoad;
  }
  // A guide's text in the language; ids, the game's code and the graphs' numbers stay as they are.
  const KEEP = new Set(["id", "ids", "code", "xs", "ys", "data", "basis", "fixed"]);
  function localGuide(guide, text) {
    if (!text) return guide;
    const line = (value) => text.text[value] ?? value;
    const walk = (value, key) => {
      if (KEEP.has(key)) return value;
      if (typeof value === "string") return line(value);
      if (Array.isArray(value)) return value.map((item) => walk(item, key));
      if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, k)]));
      return value;
    };
    const out = walk({ ...guide, parts: undefined }, "");
    if (guide.parts) out.parts = guide.parts.map(([heading, ids]) => [line(heading), ids]);
    return out;
  }

  function guideHref(id) {
    return `/guides/?guide=${encodeURIComponent(id)}`;
  }

  // The end of an event guide as the visitor's local month and day.
  function endDate(guide) {
    return new Date(guide.ends).toLocaleDateString(window.AniipediaI18n?.intlLocale, { month: "short", day: "numeric" });
  }

  function group(heading, line, cards) {
    const section = el("section", "guides-group");
    const list = el("div", "guides-list");
    list.append(...cards);
    section.append(el("h2", "guides-group-title", heading), el("p", "guides-group-line", line), list);
    return section;
  }

  // A guide hosted elsewhere: the card opens that guide itself in a new tab.
  function linkedCard(guide, archived) {
    const card = el("a", archived ? "guides-card is-linked is-archived" : "guides-card is-linked");
    card.href = guide.url;
    card.target = "_blank";
    card.rel = "noopener";
    // The event pill comes first so that, when it wraps, the host line still sits at the bottom like its neighbours'.
    const foot = el("div", "guides-card-foot");
    if (guide.ends) {
      foot.append(el("span", "guides-event", archived ? `Event ended ${endDate(guide)}` : `Event · ends ${endDate(guide)}`));
    }
    foot.append(el("span", "guides-card-host", `${guide.host} ↗`));
    card.append(el("h2", "", guide.title), el("p", "", guide.summary || ""), foot);
    return card;
  }

  function renderList(guides) {
    title.textContent = "Guides";
    lead.textContent = "Guides by AniiLogs and by sargeeva.";
    document.title = "Aniimo Guides · AniiLogs";
    const card = (guide) => {
      const node = el("a", "guides-card");
      node.href = guideHref(guide.id);
      const heading = el("h2", "", guide.title);
      // A guide to something not built yet (rating-guide.js) says so on its card and its page.
      if (guide.wip) heading.append(" ", el("span", "guides-wip", "WIP"));
      node.append(heading, el("p", "", guide.summary || ""));
      return node;
    };
    const own = guides.filter((guide) => !guide.dev).map(card);
    const developers = guides.filter((guide) => guide.dev).map(card);
    const groups = [group("AniiLogs", "How Aniimo works under the hood, read from the game's own files, and how the AniiLogs boards rank runs. Each section says how sure it is.", own)];
    if (developers.length) groups.push(group("Developer Mode", "Only developers see these.", developers));
    const linked = window.AniilogsLinkedGuides;
    if (linked && Array.isArray(linked.guides)) {
      const now = Date.now();
      const archived = linked.guides.filter((guide) => linked.isArchived(guide, now));
      const current = linked.guides.filter((guide) => !archived.includes(guide));
      if (current.length) {
        groups.push(group("By sargeeva", "Planners, loot tables and event guides on sargeeva.github.io. Each card opens that guide in a new tab.",
          current.map((guide) => linkedCard(guide, false))));
      }
      if (archived.length) {
        groups.push(group("Archived", "Guides for events that have ended.", archived.map((guide) => linkedCard(guide, true))));
      }
    }
    body.replaceChildren(...groups);
  }

  function renderGuide(guide, aniilog) {
    root.classList.toggle("is-wide", Boolean(guide.parts));   // a guide in parts uses the whole window
    title.textContent = guide.title;
    if (guide.wip) title.append(" ", el("span", "guides-wip", "WIP"));
    lead.textContent = "";
    const back = el("a", "guides-back", "All guides");
    back.href = "/guides/";
    lead.append(back);
    document.title = `${guide.title} · Aniimo Guides · AniiLogs`;
    body.replaceChildren(window.AniilogsGuidePage.render({ guide, aniilog }));
    body.querySelectorAll("[data-load]").forEach(async (box) => {
      // the site's own phrases in the language too (skill-list.js words some of them itself)
      const [data, text] = await Promise.all([guideFile(box.dataset.load), guideText(), window.AniipediaI18n?.ready]);
      if (data?.groups) box.replaceChildren(window.AniilogsSkillList.render(data, { iconUrl: contentUrl, loadCode: codeFile && ((id) => codeFile(`skill-code-${id}`)), guideText: text }));
      else box.textContent = "Couldn't load this list. Reload the page to try again.";
    });
  }

  async function start() {
    const guides = Array.isArray(window.AniilogsGuides) ? [...window.AniilogsGuides] : [];
    const id = new URLSearchParams(window.location.search).get("guide");
    let guide = guides.find((item) => item.id === id);
    if (!guide || !window.AniilogsGuidePage) {
      renderList(guides);
      const loaded = await loadDataGuides();
      if (!loaded.length) return;
      guides.push(...loaded);
      guide = loaded.find((item) => item.id === id);
      if (!guide || !window.AniilogsGuidePage) {
        renderList(guides);
        return;
      }
    }
    renderGuide(guide, null);
    if (guide.loaded) return;                                  // its lists load once
    // Re-render with the Aniimo links once the Aniilog arrives, keeping the reader's place.
    const aniilog = await loadAniilog();
    if (!aniilog) return;
    const scroll = window.scrollY;
    renderGuide(guide, aniilog);
    window.scrollTo(0, scroll);
  }

  start();
})();
