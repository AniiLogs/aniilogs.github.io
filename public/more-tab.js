// The phone bottom bar's "More" tab, shared by the explorer (explorer/app.js) and the other pages (site-chrome.js):
// the bar holds Map, Aniilog, Boards and Team, and More opens a list above it with every other page of the top bar.
// window.AniilogsMoreTab.attach(nav, { current, onPick }) adds the tab and its list to a .bottom-tabs nav:
//   current: the key of the page shown now (one of MORE's keys, or anything else for none);
//   onPick(key, event): called when a list item is tapped, before the link is followed (the explorer opens its own
//   sections in place there and calls event.preventDefault()).
// The returned { setCurrent(key) } moves the mark when the explorer switches sections without a page load.
(() => {
  const MORE = [
    ["itemlog", "Item-log", "/explorer/?view=itemlog", "M12 3 4 7v10l8 4 8-4V7l-8-4Zm0 0v18M4 7l8 4 8-4"],
    ["checklist", "Checklists", "/explorer/?view=checklist", "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"],
    ["guides", "Guides", "/guides/", "M4 5a2 2 0 0 1 2-2h5v16H6a2 2 0 0 0-2 2V5Zm16 0a2 2 0 0 0-2-2h-5v16h5a2 2 0 0 1 2 2V5Z"],
    ["companion", "Companion App", "/companion/", "M3 5h18v11H3V5Zm6 15h6m-3-4v4"],
    ["profiles", "Profiles", "/?view=profile", "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0"],
  ];
  const KEYS = new Set(MORE.map(([key]) => key));
  const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;

  function attach(nav, { current = "", onPick = null } = {}) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "bottom-tabs-more";
    button.setAttribute("aria-haspopup", "true");
    button.setAttribute("aria-expanded", "false");
    button.innerHTML = `${icon("M4 7h16M4 12h16M4 17h16")}<span>More</span>`;

    const sheet = document.createElement("div");
    sheet.className = "bottom-tabs-sheet";
    sheet.id = `${nav.id || "bottomTabs"}More`;
    sheet.hidden = true;
    button.setAttribute("aria-controls", sheet.id);
    const links = new Map();
    for (const [key, label, href, path] of MORE) {
      const link = document.createElement("a");
      link.href = href;
      link.innerHTML = `${icon(path)}<span></span>`;
      link.querySelector("span").textContent = label;
      link.addEventListener("click", (event) => {
        close();
        if (onPick) onPick(key, event);
      });
      links.set(key, link);
      sheet.append(link);
    }
    const shade = document.createElement("div");
    shade.className = "bottom-tabs-shade";
    shade.hidden = true;

    function open() {
      sheet.hidden = false;
      shade.hidden = false;
      button.setAttribute("aria-expanded", "true");
      (sheet.querySelector('a[aria-current="page"]') || sheet.querySelector("a"))?.focus({ preventScroll: true });
    }
    function close() {
      if (sheet.hidden) return;
      sheet.hidden = true;
      shade.hidden = true;
      button.setAttribute("aria-expanded", "false");
    }
    button.addEventListener("click", () => (sheet.hidden ? open() : close()));
    shade.addEventListener("click", close);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !sheet.hidden) { close(); button.focus(); }
    });
    window.addEventListener("pagehide", close);

    function setCurrent(key) {
      for (const [name, link] of links) {
        if (name === key) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
      }
      if (KEYS.has(key)) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
    setCurrent(current);
    nav.append(button);
    document.body.append(shade, sheet);
    return { setCurrent, close };
  }

  window.AniilogsMoreTab = { attach, keys: KEYS };
})();
