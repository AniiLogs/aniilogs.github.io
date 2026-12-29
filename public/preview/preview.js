// The mock-ups of planned features (/preview/): people try the designs and comment on them.
// - /preview/<feature>/ shows one mock-up in a sandboxed frame, with its comments beside it (on a phone: over it). The
//   mock-up is a small site of its own under /preview/mock/<feature>/ and has no access to this page, its sign-in or
//   storage (public/_headers). It says which design it shows: postMessage({ mockup, design }). Nothing else it says
//   counts. "#B" in the address opens design B.
// - The comments are the runs' (comments.js, src/comments.js): one thread per design, one for the feature as a whole.
// - /preview/ lists the mock-ups and shows staff every new comment in one list (the API decides who is staff).
// A new mock-up: its files, its page (a copy of run-history/index.html), a card on /preview/, and its line in MOCKUPS
// here and in src/comments.js.
(() => {
  // the designs' letters, and the one the mock-up opens with
  const MOCKUPS = {
    "run-history": { designs: "ABCD", start: "B" },
  };
  const DRAFT_KEY = "aniilogs:preview:draft:v1";
  const DRAFT_MS = 24 * 60 * 60 * 1000;
  const SEEN_KEY = "aniilogs:preview:staff-seen:v1";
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

  function viewer(root, feature, { designs, start }) {
    const find = (name) => root.querySelector(`[data-preview-${name}]`);
    const frame = find("frame");
    const panel = root.querySelector(".pv-comments");
    const host = root.querySelector(".pv-thread");
    const open = find("open");
    const total = find("total");
    const tabs = { design: root.querySelector('[data-preview-tab="design"]'), all: root.querySelector('[data-preview-tab="all"]') };
    const phone = window.matchMedia("(max-width: 1099px)");
    const known = (letter) => typeof letter === "string" && letter.length === 1 && designs.includes(letter);

    // The address: "#B"; from a notification and back from Discord "?design=B&comments=design|all" (the sign-in's answer
    // takes the hash, site-chrome.js).
    const address = new URL(window.location.href);
    const fromHash = () => window.location.hash.slice(1).toUpperCase();
    const asked = [fromHash(), address.searchParams.get("design")?.toUpperCase()].find(known);
    const wanted = address.searchParams.get("comments");
    let design = asked || start;
    let tab = wanted === "all" ? "all" : "design";
    const base = `/preview/mock/${feature}/`;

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
      url.searchParams.set("design", design);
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
      for (const which of ["design", "all"]) {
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
          draft: draftOf(id), returnTo, onCount: (n) => { counts.set(id, n); showCounts(); },
        }));
      }
      return threads.get(id);
    }
    let settled = false;                              // signed in or not is known
    let shown = null;
    function draw() {
      tabs.design.querySelector("[data-preview-design]").textContent = `Design ${design}`;
      for (const [which, button] of Object.entries(tabs)) {
        button.setAttribute("aria-selected", String(which === tab));
        button.tabIndex = which === tab ? 0 : -1;
      }
      host.setAttribute("aria-labelledby", tabs[tab].id);
      showCounts();
      if (!settled) return;
      thread("design");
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
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        pickTab(which === "all" ? "design" : "all", true);
      });
    }

    // ---- the comments beside the mock-up, or over it on a phone
    function show(on, focus = true) {
      panel.hidden = !on;
      open.setAttribute("aria-expanded", String(on));
      const over = on && phone.matches;
      frame.inert = over;
      root.classList.toggle("has-comments", on);
      if (!on) { shown?.detach(); shown = null; }
      settle();
      draw();
      if (focus) (on ? tabs[tab] : open).focus();
    }
    open.addEventListener("click", () => show(panel.hidden));
    find("close").addEventListener("click", () => show(false));
    phone.addEventListener("change", () => { frame.inert = !panel.hidden && phone.matches; });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !panel.hidden && phone.matches) show(false);
    });

    // ---- which design
    function setDesign(letter) {
      if (letter === design) return;
      design = letter;
      settle();
      draw();
    }
    window.addEventListener("message", (event) => {
      // only this page's own frame, only a design it has; the frame's origin is "null" (its own), so its window says who
      if (event.source !== frame.contentWindow || event.data?.mockup !== feature || !known(event.data.design)) return;
      setDesign(event.data.design);
    });
    window.addEventListener("hashchange", () => {
      const letter = fromHash();
      if (!known(letter)) { settleAddress(); return; }
      setDesign(letter);
      frame.contentWindow.location.replace(`${base}#${letter}`);
    });
    frame.src = `${base}#${design}`;
    show(wanted === "all" || wanted === "design" || !phone.matches, false);
    void chrome().then(() => { settled = true; settle(); draw(); });
  }

  // ---------------------------------------------------------------- staff: every new comment in one list
  const staff = document.querySelector("[data-preview-staff]");
  if (staff) void chrome().then((account) => (account ? staffList(staff) : null));

  // Staff views stay in English (docs/i18n.md).
  async function staffList(root) {
    const token = () => { try { return String(window.localStorage.getItem("aniilogs:auth:session:v1") || ""); } catch { return ""; } };
    const ask = (path, options = {}) => fetch(`${API_URL}${path}`, { ...options, credentials: "omit",
      headers: { authorization: `Bearer ${token()}`, ...(options.body === undefined ? {} : { "content-type": "application/json" }) } }).catch(() => null);
    let seen = 0;
    try { seen = Number(window.localStorage.getItem(SEEN_KEY)) || 0; } catch { /* everything counts as new */ }
    const list = el("div", { class: "pv-staff-list" });
    const status = el("p", { class: "pv-staff-note", role: "status" });
    const more = el("button", { type: "button", class: "cm-link-button", text: "Older comments", hidden: true, onclick: () => load(more.dataset.before) });

    async function load(before = "") {
      more.disabled = true;
      const response = await ask(`/admin/comments/mockups${before ? `?before=${encodeURIComponent(before)}` : ""}`);
      if (response?.status === 401 || response?.status === 403) return;          // not staff: the section stays away
      if (root.hidden && !response?.ok) return;                                  // not known to be staff: nothing to say
      root.hidden = false;
      more.disabled = false;
      if (!response?.ok) { status.textContent = "Could not load the comments. Try again in a moment."; more.hidden = false; more.dataset.before = before; more.textContent = "Try again"; return; }
      const { comments, next } = await response.json();
      list.append(...comments.map(entry));
      status.textContent = list.childElementCount ? "" : "No comments yet.";
      more.textContent = "Older comments";
      more.hidden = !next;
      more.dataset.before = next || "";
      if (!before && comments.length) try { window.localStorage.setItem(SEEN_KEY, String(comments[0].at)); } catch { /* the marks stay */ }
    }
    function entry(comment) {
      const { mockup } = comment;
      const where = mockup ? `${mockup.name} · ${mockup.design ? `Design ${mockup.design}` : "The whole feature"}` : comment.thread;
      const node = el("article", { class: "pv-staff-entry" });
      const hide = el("button", { type: "button", class: "pv-staff-hide" });
      const note = el("p", { class: "cm-error", role: "alert", hidden: true });
      const draw = () => {
        node.classList.toggle("is-hidden", Boolean(comment.hidden));
        hide.textContent = comment.hidden ? "Show again" : "Hide";
      };
      hide.addEventListener("click", async () => {
        hide.disabled = true;
        const response = await ask(`/comments/${encodeURIComponent(comment.id)}`, { method: "PATCH", body: JSON.stringify({ hidden: !comment.hidden }) });
        hide.disabled = false;
        note.hidden = Boolean(response?.ok);
        if (response?.ok) comment.hidden = !comment.hidden;
        else note.textContent = "Could not change this comment.";
        draw();
      });
      node.append(
        el("div", { class: "pv-staff-head" },
          mockup ? el("a", { href: `/preview/${encodeURIComponent(mockup.feature)}/?comments=${mockup.design ? `design&design=${mockup.design}` : "all"}`, text: where }) : el("span", { text: where }),
          comment.at > seen ? el("b", { class: "pv-new", text: "New" }) : null,
          comment.reports ? el("b", { class: "pv-reported", text: `Reported ${comment.reports}×` }) : null,
          el("time", { datetime: new Date(comment.at).toISOString(), text: new Date(comment.at).toLocaleString(window.AniipediaI18n?.intlLocale, { dateStyle: "medium", timeStyle: "short" }) })),
        el("p", { class: "pv-staff-text" }, el("strong", { text: comment.author.name }), el("span", { text: comment.text })), hide, note);
      draw();
      return node;
    }
    root.replaceChildren(el("h2", { text: "Comments on the mock-ups" }), el("p", { class: "pv-staff-note", text: "Only staff see this list. Newest first." }), list, status, more);
    await load();
  }
})();
