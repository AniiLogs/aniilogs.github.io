// The mock-ups of planned features (/preview/): people try the designs and comment on them.
// - /preview/<feature>/ shows one mock-up in a sandboxed frame, with its comments beside it (on a phone: over it). The
//   mock-up is a small site of its own under /preview/mock/<feature>/ and has no access to this page, its sign-in or
//   storage (public/_headers). It says which design it shows: postMessage({ mockup, design }). Nothing else it says
//   counts. "#B" in the address opens design B.
// - A design that is live by now is no mock-up any more: the site's own page stands in its place, in a second frame that
//   has no more access than the first one (data-preview-live in the page, explorer/in-frame.js).
// - The comments are the runs' (comments.js, src/comments.js): one thread per design, one for the feature as a whole.
// - Its designs stand in one row under the title, letter and name; the mock-up in the frame shows no switch of its own.
// - Every feature has a page, a link and a link picture of its own. /preview/ is the list of the ones that are up.
// A new mock-up: its files, its page (a copy of run-history/index.html), a card on /preview/, and its line in MOCKUPS
// here and in src/comments.js.
(() => {
  // the designs' letters and names, and the one the mock-up opens with (the live one, once there is one); pick: the one chosen so far. frame: shows
  // another feature's mock-up; at: where it opens in it (a mock-up without designs has one thread only)
  const MOCKUPS = {
    "run-history": { designs: "ABCD", start: "A", names: ["Logbook", "Boss shelf", "Journal", "Side by side"], pick: "A" },
    "site-run-history": { designs: "", start: "", frame: "profile", at: "A-runs" },
    profile: { designs: "ABC", start: "B", names: ["Cards", "Tabs", "Story"] },
    leaderboards: { designs: "ABCDE", start: "A", names: ["Three stages", "Main stage", "Lanes", "Score sheet", "Podium"] },
    "team-builder": { designs: "ABCDE", start: "B", names: ["Stage", "Line-up", "Picture wall", "Loadout", "Battle plan"] },
  };
  const LOADER_MS = 10_000; // the loader over a mock-up that hasn't drawn yet; never longer
  const DRAFT_KEY = "aniilogs:preview:draft:v1";
  const DRAFT_MS = 24 * 60 * 60 * 1000;
  const siteConfig = window.ANIILOGS_CONFIG || {};
  const API_URL = String(siteConfig.apiUrl || siteConfig.shareApiUrl || "").replace(/\/+$/u, "");
  const chrome = () => window.AniilogsChrome?.ready ?? Promise.resolve(null);

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? "" : String(value));
    }
    for (const child of children.flat()) if (child !== null && child !== undefined && child !== false) node.append(child);
    return node;
  }

  // What someone typed and didn't post, per thread, for a day: it is there again after signing in with Discord.
  function drafts() {
    try {
      const kept = JSON.parse(window.localStorage.getItem(DRAFT_KEY) || "{}");
      return Object.fromEntries(Object.entries(kept).filter(([, draft]) => typeof draft?.text === "string" && Date.now() - draft.at < DRAFT_MS));
    } catch { return {}; }
  }
  try { window.localStorage.setItem(DRAFT_KEY, JSON.stringify(drafts())); } catch { /* the day is over: gone */ }
  const draftOf = (thread) => ({
    load: () => drafts()[thread]?.text || "",
    save(text) {
      const kept = drafts();
      if (text) kept[thread] = { text: text.slice(0, 2000), at: Date.now() };
      else delete kept[thread];
      try { window.localStorage.setItem(DRAFT_KEY, JSON.stringify(kept)); } catch { /* it stays in the box only */ }
    },
  });

  // ---------------------------------------------------------------- one mock-up
  const stage = document.querySelector("[data-mockup]");
  if (stage && Object.hasOwn(MOCKUPS, stage.dataset.mockup)) viewer(stage, stage.dataset.mockup, MOCKUPS[stage.dataset.mockup]);

  function viewer(root, feature, { designs, start, names = [], pick = "", frame: folder = feature, at = "" }) {
    const find = (name) => root.querySelector(`[data-preview-${name}]`);
    const frame = find("frame");
    const panel = root.querySelector(".pv-comments");
    const host = root.querySelector(".pv-thread");
    const open = find("open");
    const total = find("total");
    const tabs = { design: root.querySelector('[data-preview-tab="design"]'), all: root.querySelector('[data-preview-tab="all"]') };
    const phone = window.matchMedia("(max-width: 1099px)");
    const known = (letter) => typeof letter === "string" && letter.length === 1 && designs.includes(letter);
    // { design, page: its address, storage: what the page finds saved, such as sample teams, answers: a file that
    // answers for the server }, or null
    const live = JSON.parse(find("live")?.textContent || "null");

    // The address: "#B"; from a notification and back from Discord "?design=B&comments=design|all" (the sign-in's answer
    // takes the hash, site-chrome.js).
    const address = new URL(window.location.href);
    const fromHash = () => window.location.hash.slice(1).toUpperCase();
    const asked = [fromHash(), address.searchParams.get("design")?.toUpperCase()].find(known);
    const wanted = address.searchParams.get("comments");
    let design = asked || start;
    let tab = wanted === "all" || !designs ? "all" : "design";
    const base = `/preview/mock/${folder}/`;

    function settleAddress() {
      const url = new URL(window.location.href);
      url.searchParams.delete("design");
      url.searchParams.delete("comments");
      url.hash = design;
      window.history.replaceState(null, "", url);
    }
    // where signing in comes back to: this design, these comments
    function returnTo() {
      const url = new URL(window.location.href);
      url.hash = "";
      if (design) url.searchParams.set("design", design);
      if (panel.hidden) url.searchParams.delete("comments");
      else url.searchParams.set("comments", tab);
      return url.href;
    }
    const login = document.querySelector("[data-login]");
    function settle() {
      settleAddress();
      if (login && API_URL) login.href = `${API_URL}/auth/discord/start?return_to=${encodeURIComponent(returnTo())}`;
    }

    // ---- the threads: loaded once each, kept while the page is open
    const threads = new Map();
    const idOf = (which) => (which === "all" ? `mockup-${feature}` : `mockup-${feature}-${design}`);
    const counts = new Map();
    function showCounts() {
      let sum = 0;
      for (const which of designs ? ["design", "all"] : ["all"]) {
        const n = counts.get(idOf(which)) || 0;
        const badge = tabs[which].querySelector("b");
        badge.textContent = String(n);
        badge.hidden = n === 0;
        sum += n;
      }
      total.textContent = String(sum);
      total.hidden = sum === 0;
    }
    function thread(which) {
      const id = idOf(which);
      if (!threads.has(id)) {
        threads.set(id, window.AniilogsComments.mount(id, {
          draft: draftOf(id), returnTo, maxChars: 1000, hint: "What do you like, what's missing, what would you change?", onCount: (n) => { counts.set(id, n); showCounts(); },
        }));
      }
      return threads.get(id);
    }
    // ---- the designs, in a row under the title
    const row = el("div", { class: "pv-designs", role: "group", "aria-label": "Designs", "data-i18n-skip": "" }, [...designs].map((letter, index) =>
      el("button", { type: "button", "data-letter": letter, onclick: () => openDesign(letter) },
        el("b", { text: letter }), el("span", { text: names[index] }), letter === pick && el("em", { text: "★ pick" }), letter === live?.design && el("em", { text: "● live" }))));
    if (designs) root.querySelector(".pv-bar").after(row);
    let settled = false;                              // signed in or not is known
    let shown = null;
    tabs.design.hidden = !designs;
    function draw() {
      tabs.design.querySelector("[data-preview-design]").textContent = `Design ${design}`;
      for (const [which, button] of Object.entries(tabs)) {
        button.setAttribute("aria-selected", String(which === tab));
        button.tabIndex = which === tab ? 0 : -1;
      }
      for (const button of row.children) button.setAttribute("aria-pressed", String(button.dataset.letter === design));
      host.setAttribute("aria-labelledby", tabs[tab].id);
      showCounts();
      if (!settled) return;
      if (designs) thread("design");
      thread("all");
      if (panel.hidden) return;
      const now = thread(tab);
      if (shown === now) return;
      shown?.detach();
      shown = now;
      void now.show(host);
    }
    function pickTab(which, focus = false) {
      tab = which;
      if (focus) tabs[which].focus();
      settle();
      draw();
    }
    for (const [which, button] of Object.entries(tabs)) {
      button.addEventListener("click", () => pickTab(which));
      button.addEventListener("keydown", (event) => {
        if (!designs) return;
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        pickTab(which === "all" ? "design" : "all", true);
      });
    }

    // ---- the comments beside the mock-up, or over it on a phone
    function show(on, focus = true) {
      panel.hidden = !on;
      open.setAttribute("aria-expanded", String(on));
      keepBehind();
      root.classList.toggle("has-comments", on);
      if (!on) { shown?.detach(); shown = null; }
      settle();
      draw();
      if (focus) (on ? tabs[tab] : open).focus();
    }
    open.addEventListener("click", () => show(panel.hidden));
    find("close").addEventListener("click", () => show(false));
    phone.addEventListener("change", keepBehind);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !panel.hidden && phone.matches) show(false);
    });

    // what's new: open beside the mock-up, folded on a phone, where it would push the comments down
    const news = find("news");
    if (news && phone.matches) news.open = false;

    // ---- which design
    function setDesign(letter) {
      if (letter === design) return;
      design = letter;
      settle();
      draw();
    }
    // Each frame has its place, with the loader over it until it has drawn.
    function place(node) {
      const loader = el("div", { class: "pv-loader", "aria-hidden": "true" }, el("span"));
      const view = el("div", { class: "pv-view" }, node, loader);
      root.querySelector(".pv-body").prepend(view);
      try { window.AlogsLoader?.create(loader.firstChild).loop(); } catch { /* without the picture the area is only dark */ }
      const drawn = () => loader.remove();
      window.setTimeout(drawn, LOADER_MS);
      return { view, drawn };
    }
    const views = { mock: null, live: null };
    frame.remove();   // place() brings it back, with the first design that is a mock-up
    // what lies under the comments on a phone can't be reached
    function keepBehind() {
      for (const shownIn of Object.values(views)) if (shownIn) shownIn.view.inert = !panel.hidden && phone.matches;
    }
    // The live page starts with the visitor's language and theme, and with the sample. The frame's name brings it there.
    function livePage() {
      const settings = "aniilogs:explorer:preferences:v1";
      let mine = {};
      try { mine = JSON.parse(window.localStorage.getItem(settings) || "{}"); } catch { /* as for a new visitor */ }
      const start = { ...live.storage, [settings]: { language: mine.language, theme: mine.theme, customTheme: mine.customTheme } };
      const page = el("iframe", { class: "pv-frame", title: root.querySelector("h1").textContent, referrerpolicy: "no-referrer", allow: "clipboard-write",
        sandbox: "allow-scripts allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox", src: live.page,
        name: JSON.stringify({ localStorage: Object.fromEntries(Object.entries(start).map(([key, value]) => [key, JSON.stringify(value)])), answers: live.answers }) });
      views.live = place(page);
      page.addEventListener("load", views.live.drawn);
    }
    // the mock-up listens to its address
    function openDesign(letter) {
      const isLive = Boolean(live) && letter === live.design;
      setDesign(letter);
      if (isLive && !views.live) livePage();
      if (!isLive && views.mock) frame.contentWindow.location.replace(`${base}#${letter}`);
      if (!isLive && !views.mock) {
        views.mock = place(frame);
        frame.src = `${base}#${at || letter}`;
      }
      if (views.mock) views.mock.view.hidden = isLive;
      if (views.live) views.live.view.hidden = !isLive;
      root.classList.toggle("is-live", isLive);
      keepBehind();
    }
    window.addEventListener("message", (event) => {
      // only this page's own frame, only a design it has; the frame's origin is "null" (its own), so its window says who
      if (event.source !== frame.contentWindow || event.data?.mockup !== folder) return;
      views.mock?.drawn();
      if (known(event.data.design) && !root.classList.contains("is-live")) setDesign(event.data.design);
    });
    window.addEventListener("hashchange", () => {
      if (!designs) return;
      const letter = fromHash();
      if (!known(letter)) { settleAddress(); return; }
      openDesign(letter);
    });
    openDesign(design);
    show(wanted === "all" || wanted === "design" || !phone.matches, false);
    void chrome().then(() => { settled = true; settle(); draw(); });
  }

})();
