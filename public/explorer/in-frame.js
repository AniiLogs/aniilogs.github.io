// game-audit: n/a the page inside a frame of a mock-up page, no game data
// The explorer as a design that is live, on a mock-up page (/preview/team-builder/, preview.js). There it stands in a
// sandboxed frame without an origin: the browser keeps nothing for it and has no sign-in in it, so nobody's own teams,
// checklists or account can change. For the page in such a frame, and for nobody else:
// - localStorage and sessionStorage are kept in memory. They start with what the mock-up page wrote into the frame's
//   name (the visitor's language and theme, sample teams). The name keeps them when the frame loads again.
// - The site's bar and "Teams are saved in this browser" are gone. The address asks for the rest of the look inside
//   aLogs (?embed=app, theme-shell.js): no bar at the bottom either.
// - A link to another page opens a tab of its own: only the explorer may stand in a frame (public/_headers).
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

  const look = document.createElement("style");
  look.textContent = "html { --app-bar: 0px !important; } body > .app-topbar, .tc-foot > span { display: none !important; }";
  document.head.append(look);

  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (link && !link.target && !link.getAttribute("href").startsWith("#")) link.target = "_blank";
  }, true);
})();
