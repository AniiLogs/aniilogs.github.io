// game-audit: n/a the page inside a frame of a mock-up page, no game data
// The explorer or the profile page as a design that is live, on a mock-up page (/preview/, preview.js). There it stands in a
// sandboxed frame without an origin: the browser keeps nothing for it and has no sign-in in it, so nobody's own teams,
// checklists or account can change. For the page in such a frame, and for nobody else:
// - localStorage and sessionStorage are kept in memory. They start with what the mock-up page wrote into the frame's
//   name (the visitor's language and theme, sample teams). The name keeps them when the frame loads again.
// - The site's bar and "Teams are saved in this browser" are gone. The address asks for the rest of the look inside
//   aLogs (?embed=app, theme-shell.js): no bar at the bottom either.
// - A link to another page opens a tab of its own: only these two pages may stand in a frame (public/_headers). A link
//   within the made-up player's profile stays.
// - The profile's page has nobody to show: the name can give a file with made-up answers ("answers"), and what the page
//   asks the API goes there. Only the content files (pictures, names of the game) come from the site.
(() => {
  if (window.origin !== "null" || window.parent === window) return;

  let kept = {};
  try { kept = JSON.parse(window.name) || {}; } catch { /* nothing to start with */ }
  for (const area of ["localStorage", "sessionStorage"]) {
    const items = new Map(Object.entries(kept[area] || {}));
    const keep = () => {
      kept[area] = Object.fromEntries(items);
      window.name = JSON.stringify(kept);
    };
    Object.defineProperty(window, area, { configurable: true, value: {
      get length() { return items.size; },
      key: (index) => [...items.keys()][index] ?? null,
      getItem: (key) => items.get(String(key)) ?? null,
      setItem(key, value) { items.set(String(key), String(value)); keep(); },
      removeItem(key) { items.delete(String(key)); keep(); },
      clear() { items.clear(); keep(); },
    } });
  }

  // theme-shell.js has drawn the page without a storage: once more, in the visitor's theme
  const { theme, customTheme } = window.AniiLogsTheme?.readPreferences() || {};
  window.AniiLogsTheme?.apply(theme, customTheme);

  if (/^\/preview\/mock\/[\w/-]+\.js\?v=[\w.-]+$/u.test(kept.answers || "")) {
    const loaded = new Promise((done, failed) => {
      const script = document.createElement("script");
      script.src = kept.answers;
      script.onload = () => done(window.AniiLogsSampleAnswers);
      script.onerror = failed;
      document.head.append(script);
    });
    loaded.catch(() => {});
    const real = window.fetch.bind(window);
    window.fetch = async (asked, options) => {
      const { pathname, searchParams } = new URL(asked.url || asked, window.location.href);
      if (!pathname.startsWith("/api/") || /^\/api\/(?:content|sim-art)\//u.test(pathname)) return real(asked, options);
      const answer = (options?.method || "GET") === "GET" ? (await loaded)(pathname.slice(4), searchParams) : null;
      return new Response(JSON.stringify(answer || { error: "Not found." }), { status: answer ? 200 : 404, headers: { "content-type": "application/json" } });
    };
  }
  // the same player's page: Run History and back
  const stays = (link) => {
    const mine = new URLSearchParams(window.location.search).get("profile");
    if (!mine) return false;
    const to = new URL(link.href, window.location.href);
    return to.pathname === window.location.pathname && to.searchParams.get("profile") === mine;
  };

  const look = document.createElement("style");
  look.textContent = "html { --app-bar: 0px !important; } body > .app-topbar, .tc-foot > span { display: none !important; }";
  document.head.append(look);

  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (link && !link.target && !link.getAttribute("href").startsWith("#") && !stays(link)) link.target = "_blank";
  }, true);
})();
