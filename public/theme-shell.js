(() => {
  // Inside aLogs (?embed=app, remembered for the visit): it shows the site beside its own menu, so the site hides its
  // logo, account and footer, and its bar becomes a row of tabs and icons (app-bar.css). &bar=site says that aLogs
  // (0.1.49 and later) leaves the tabs to the site: a new page of the site is there without an update of aLogs. The
  // earlier ones draw tabs themselves and get the icons only. aLogs also passes its theme (&theme=), used for the visit
  // without changing the one saved for the website, and the character being played (&uid=, explorer/app.js).
  const pageParams = new URLSearchParams(window.location.search);
  let embedded = pageParams.get("embed") === "app";
  let embedTheme = pageParams.get("theme");
  let siteTabs = pageParams.get("bar") === "site";
  try {
    const visit = window.sessionStorage;
    if (embedded) {
      visit.setItem("aniilogs:embed", "app");
      if (embedTheme) visit.setItem("aniilogs:embed-theme", embedTheme);
      else visit.removeItem("aniilogs:embed-theme");   // a theme of the player's own in aLogs: the website's is shown
      // whose map and checklists a page opened from here shows (explorer/app.js), whichever page came first
      const uid = pageParams.get("uid") || "";
      if (/^\d{1,24}$/u.test(uid)) visit.setItem("aniilogs:embed-uid", uid);
    } else {
      embedded = visit.getItem("aniilogs:embed") === "app";
      embedTheme = embedTheme || visit.getItem("aniilogs:embed-theme");
    }
    if (siteTabs) visit.setItem("aniilogs:embed-bar", "site");
    else siteTabs = visit.getItem("aniilogs:embed-bar") === "site";
  } catch {
    // no session storage: only the first page knows it is embedded
  }
  // The app's language (&lang=, aLogs' docs/languages.md): the site in the app shows itself in it. Written where the
  // site keeps its language (the explorer preferences) before localization.js reads it; the app's own view only. It
  // counts when it is another than the last time: a language picked on the site in the app stays until then (the
  // address still says the app's when the page loads again into the picked one).
  const LANGUAGES = ["en", "de-DE", "es-ES", "fr-FR", "id-ID", "zh-CN", "zh-TW", "ja", "ko", "pt-PT", "ru-RU", "th-TH", "vi-VN"];
  const LANGUAGE_KEY = "aniilogs:explorer:preferences:v1";
  const storedLanguage = () => {
    try { return JSON.parse(window.localStorage.getItem(LANGUAGE_KEY) || "{}").language || null; } catch { return null; }
  };
  const storeLanguage = (language) => {
    try {
      const preferences = JSON.parse(window.localStorage.getItem(LANGUAGE_KEY) || "{}");
      window.localStorage.setItem(LANGUAGE_KEY, JSON.stringify({ ...preferences, language }));
    } catch {
      // no storage: the page stays in its language
    }
  };
  const embedLanguage = pageParams.get("lang");
  if (embedded && LANGUAGES.includes(embedLanguage)) {
    let last = null;
    try {
      last = window.localStorage.getItem("aniilogs:embed-language");
      window.localStorage.setItem("aniilogs:embed-language", embedLanguage);
    } catch { /* no storage: the page stays in its language */ }
    if (last !== embedLanguage || !storedLanguage()) storeLanguage(embedLanguage);
  }

  // The page is served in English, and localization.js, which runs after the page's styles and scripts, puts it into
  // the reader's language once that language's files are here. They are asked for now, at the very start, so the page is
  // in English for a shorter time: localization.js asks for the same addresses and gets these answers. Which ones the
  // page needs is in its <meta name="aniilogs-i18n"> (the catalogues' version, then the areas), which
  // `node scripts/i18n.mjs --write` keeps like localization.js and its tag. English needs none.
  const readerLanguage = () => {
    const wanted = String(storedLanguage() || window.navigator?.language || "en").trim().replaceAll("_", "-").toLowerCase();
    if (/^zh-(?:tw|hk|mo|hant|hant-tw)$/u.test(wanted)) return "zh-TW";
    return LANGUAGES.find((code) => code.toLowerCase() === wanted)
      || LANGUAGES.find((code) => code.split("-")[0] === wanted.split("-")[0]) || "en";
  };
  const askForTexts = () => {
    const [version, ...areas] = String(document.querySelector('meta[name="aniilogs-i18n"]')?.content || "").split(" ").filter(Boolean);
    const language = readerLanguage();
    if (!version || language === "en") return;
    for (const folder of ["en", language]) {
      for (const area of areas) {
        const link = document.createElement("link");
        link.rel = "preload";
        link.as = "fetch";
        link.crossOrigin = "anonymous";   // as fetch() asks, or the browser would load the file twice
        link.href = `/i18n/${folder}/${area}.json?v=${version}`;
        document.head.append(link);
      }
    }
  };
  askForTexts();
  // The bar inside aLogs. Its parts are made as soon as the page's own bar is parsed, before it is painted.
  function appBar() {
    const root = document.documentElement;
    const whenMade = (selector, run) => {
      const node = document.querySelector(selector);
      if (node) { run(node); return; }
      if (!window.MutationObserver) return;
      const watch = new window.MutationObserver(() => {
        const made = document.querySelector(selector);
        if (!made) return;
        watch.disconnect();
        run(made);
      });
      watch.observe(document, { childList: true, subtree: true });
      document.addEventListener("DOMContentLoaded", () => watch.disconnect(), { once: true });
    };

    // aLogs has no logo to click, so the way home is a tab. Its word is looked up by its id: "Home" alone is the
    // Homeland's in the game's languages.
    if (siteTabs) whenMade(".app-topbar nav", (nav) => {
      const home = document.createElement("a");
      home.href = "/";
      home.dataset.chromeLink = "home";   // site-chrome.js marks it on the home page
      home.dataset.i18nSkip = "";
      home.textContent = "Home";
      nav.prepend(home);
      window.addEventListener("aniilogs:i18nready", () => {
        const texts = window.AniipediaI18n;
        home.textContent = !texts || texts.locale === "en" ? "Home" : texts.t("common.home_page");
      });
    });

    // aLogs has the theme, so the gear's menu of the pages outside the explorer has one line left: the gear goes there.
    document.addEventListener("click", (event) => {
      if (!event.target.closest?.("[data-site-menu] > summary")) return;
      event.preventDefault();
      window.location.assign("/explorer/?settings=1");
    }, true);

    // The page starts under the bar, however high that is (one line of tabs or two). The height is kept for the visit, so
    // the next page stands right from its first moment; until a page has its language's words, the bar only grows.
    let high = 0;
    try { high = Number(window.sessionStorage.getItem("aniilogs:embed-bar-height")) || 0; } catch { /* measured below */ }
    if (high) {
      root.style.setProperty("--app-bar", `${high}px`);
      root.style.setProperty("--app-bar-kept", `${high}px`);
    }
    if (window.ResizeObserver) whenMade(".app-topbar", (bar) => {
      const measure = () => {
        const scale = Number(window.getComputedStyle(root).getPropertyValue("--ui-scale")) || 1;
        const height = Math.round((bar.getBoundingClientRect().height / scale) * 100) / 100;
        if (!height || height === high) return;   // no height: the 3D view has the whole window
        high = height;
        root.style.setProperty("--app-bar", `${height}px`);
        try { window.sessionStorage.setItem("aniilogs:embed-bar-height", String(height)); } catch { /* measured again */ }
      };
      const settled = () => { root.style.removeProperty("--app-bar-kept"); measure(); };
      if (readerLanguage() === "en") document.addEventListener("DOMContentLoaded", settled, { once: true });
      else window.addEventListener("aniilogs:i18nready", settled, { once: true });
      window.addEventListener("load", () => window.setTimeout(settled, 3000), { once: true });
      new window.ResizeObserver(measure).observe(bar);
    });

    // "Open in browser": the page as it is now, without the app's own parameters (the app opens target="_blank"
    // links in the system browser).
    whenMade(".app-topbar-actions", (actions) => {
      const link = document.createElement("a");
      link.id = "openInBrowserLink";
      link.className = "open-in-browser-link";
      link.target = "_blank";
      link.rel = "noopener";
      link.title = "Open in browser";
      link.setAttribute("aria-label", "Open in browser");
      link.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
      const update = () => {
        const url = new URL(window.location.href);
        ["embed", "bar", "uid", "theme", "lang", "alogs_account", "alogs_shared", "v"].forEach((name) => url.searchParams.delete(name));
        url.hash = "";
        link.href = url.toString();
      };
      update();
      link.addEventListener("pointerdown", update);
      link.addEventListener("focus", update);
      actions.prepend(link);
    });
  }
  if (embedded) {
    document.documentElement.dataset.embed = "app";
    if (siteTabs) document.documentElement.dataset.embedBar = "site";
    appBar();
  }

  const PREFERENCES_KEY = "aniilogs:explorer:preferences:v1";
  const LEGACY_MODE_KEY = "aniilogs:color-mode:v1";
  const PRESETS = Object.freeze({
    default: Object.freeze({
      label: "AniiLogs Night",
      motif: "signal",
      colors: Object.freeze({
        background: "#0b1215", backgroundAlt: "#10242a", surface: "#121d21",
        surfaceRaised: "#1a2a2f", border: "#315057", text: "#f4f4e9",
        muted: "#9bb5b2", primary: "#62d9b3", secondary: "#2d9d82", highlight: "#f4bd4f",
      }),
    }),
    meadow: Object.freeze({
      label: "AniiLogs Meadow",
      motif: "signal",
      colors: Object.freeze({
        background: "#f8f2d7", backgroundAlt: "#ccebe4", surface: "#fffaf0",
        surfaceRaised: "#f3edd8", border: "#b7d2c7", text: "#24473f",
        muted: "#506a62", primary: "#4fcda5", secondary: "#258c76", highlight: "#f4bd4f",
      }),
    }),
    emberpup: Object.freeze({
      label: "Emberpup",
      motif: "paw",
      colors: Object.freeze({
        background: "#111218", backgroundAlt: "#2b1815", surface: "#1c1d27",
        surfaceRaised: "#292a36", border: "#4b4650", text: "#fff4e8",
        muted: "#bdb4b5", primary: "#ff742e", secondary: "#d9471d", highlight: "#ffc857",
      }),
    }),
    pawney: Object.freeze({
      label: "Pawney",
      motif: "armor",
      colors: Object.freeze({
        background: "#0e1120", backgroundAlt: "#171b3a", surface: "#171b2d",
        surfaceRaised: "#232844", border: "#444d76", text: "#f5f4ff",
        muted: "#aeb3cf", primary: "#7a84f7", secondary: "#4d57bc", highlight: "#ee8bd4",
      }),
    }),
  });
  const COLOR_KEYS = Object.keys(PRESETS.default.colors);
  const HOME_ACCENTS = Object.freeze({
    default: Object.freeze({ teal: "#79e5c2", coral: "#f48972" }),
    meadow: Object.freeze({ teal: "#1c756b", coral: "#b84c3b" }),
    emberpup: Object.freeze({ teal: "#ffad82", coral: "#ff742e" }),
    pawney: Object.freeze({ teal: "#adb5ff", coral: "#ee8bd4" }),
  });

  function normalizeHex(value, fallback) {
    const source = String(value || "").trim();
    const expanded = /^#[0-9a-f]{3}$/iu.test(source)
      ? `#${source.slice(1).split("").map((part) => part + part).join("")}`
      : source;
    return /^#[0-9a-f]{6}$/iu.test(expanded) ? expanded.toLowerCase() : fallback;
  }

  function normalizeColors(value, fallback = PRESETS.default.colors) {
    const source = value && typeof value === "object" ? value : {};
    return Object.fromEntries(COLOR_KEYS.map((key) => [key, normalizeHex(source[key], fallback[key])]));
  }

  function readPreferences() {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(PREFERENCES_KEY) || "{}");
      const storedTheme = String(parsed.theme || "").toLowerCase();
      if (storedTheme === "custom" || Object.hasOwn(PRESETS, storedTheme)) return parsed;
      const legacyMode = window.localStorage.getItem(LEGACY_MODE_KEY);
      return { ...parsed, theme: legacyMode === "light" ? "meadow" : "default" };
    } catch {
      return { theme: "default" };
    }
  }

  function rgb(hex) {
    return [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
  }

  function relativeLuminance(hex) {
    const channels = rgb(hex).map((value) => {
      const normalized = value / 255;
      return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }

  function contrastRatio(first, second) {
    const light = Math.max(relativeLuminance(first), relativeLuminance(second));
    const dark = Math.min(relativeLuminance(first), relativeLuminance(second));
    return (light + 0.05) / (dark + 0.05);
  }

  function readableText(background) {
    return contrastRatio("#08110f", background) >= contrastRatio("#fffdf3", background)
      ? "#08110f"
      : "#fffdf3";
  }

  function paletteFor(theme, customTheme) {
    if (theme === "custom") return normalizeColors(customTheme, PRESETS.default.colors);
    return normalizeColors(PRESETS[theme]?.colors || PRESETS.default.colors);
  }

  function syncControls(theme) {
    document.querySelectorAll("[data-site-theme-select]").forEach((select) => {
      if (theme === "custom" && !select.querySelector('option[value="custom"]')) {
        select.add(new Option("Custom", "custom"));
      }
      select.value = theme;
      select.setAttribute("aria-label", `Website theme: ${select.selectedOptions[0]?.textContent || theme}`);
    });
  }

  function apply(theme, customTheme, { persist = false, notify = false } = {}) {
    const id = theme === "custom" || Object.hasOwn(PRESETS, theme) ? theme : "default";
    const colors = paletteFor(id, customTheme);
    const [backgroundR, backgroundG, backgroundB] = rgb(colors.background);
    const [panelR, panelG, panelB] = rgb(colors.surface);
    const [primaryR, primaryG, primaryB] = rgb(colors.primary);
    const [highlightR, highlightG, highlightB] = rgb(colors.highlight);
    const luminance = (backgroundR * 299 + backgroundG * 587 + backgroundB * 114) / 1000;
    const homeAccents = HOME_ACCENTS[id] || { teal: colors.primary, coral: colors.secondary };
    const root = document.documentElement;
    root.dataset.theme = id;
    root.dataset.themeMotif = id === "custom" ? "custom" : PRESETS[id].motif;
    root.dataset.colorMode = luminance >= 150 ? "light" : "dark";
    root.style.colorScheme = luminance >= 150 ? "light" : "dark";
    const variables = {
      "--background": colors.background, "--background-2": colors.backgroundAlt,
      "--background-rgb": `${backgroundR}, ${backgroundG}, ${backgroundB}`,
      "--panel": colors.surface, "--panel-2": colors.surfaceRaised,
      "--panel-rgb": `${panelR}, ${panelG}, ${panelB}`, "--line": colors.border,
      "--text": colors.text, "--muted": colors.muted, "--accent": colors.primary,
      "--accent-strong": colors.secondary, "--accent-rgb": `${primaryR}, ${primaryG}, ${primaryB}`,
      "--accent-2": colors.highlight, "--accent-2-rgb": `${highlightR}, ${highlightG}, ${highlightB}`,
      "--ink": colors.text, "--ink-soft": colors.muted, "--cream": colors.surface,
      "--paper": colors.background, "--mint": colors.primary, "--mint-dark": colors.secondary,
      "--teal": homeAccents.teal, "--gold": colors.highlight, "--coral": homeAccents.coral,
      "--on-primary": readableText(colors.primary), "--on-highlight": readableText(colors.highlight),
      "--on-coral": readableText(homeAccents.coral), "--on-lavender": readableText("#9d91dc"),
    };
    Object.entries(variables).forEach(([name, value]) => root.style.setProperty(name, value));
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", colors.surface);
    syncControls(id);
    if (persist) {
      try {
        const current = readPreferences();
        window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify({
          ...current,
          theme: id,
          customTheme: normalizeColors(customTheme || current.customTheme || colors),
        }));
        window.localStorage.setItem(LEGACY_MODE_KEY, luminance >= 150 ? "light" : "dark");
      } catch {
        // The chosen theme still applies to the current page when storage is unavailable.
      }
    }
    if (notify) window.dispatchEvent(new CustomEvent("aniilogs:themechange", { detail: { theme: id, colors } }));
    return colors;
  }

  function bindControls() {
    document.querySelectorAll("[data-site-theme-select]").forEach((select) => {
      select.addEventListener("change", () => {
        const preferences = readPreferences();
        try { window.sessionStorage.removeItem("aniilogs:embed-theme"); } catch { /* picked here: the app's theme no longer applies */ }
        apply(select.value, preferences.customTheme, { persist: true, notify: true });
        share(select.value, preferences.customTheme);
      });
    });
    const preferences = readPreferences();
    syncControls(String(preferences.theme || "default").toLowerCase());
  }

  function bindAccountMenus() {
    // the account menu, and the signed-out settings menu (the gear) that holds the Theme picker
    document.querySelectorAll("[data-account-menu], [data-site-menu]").forEach((menu) => {
      let closeTimer = 0;
      let openedByHover = false;
      const cancelClose = () => window.clearTimeout(closeTimer);
      const openForPointer = (event) => {
        if (event.pointerType && event.pointerType !== "mouse") return;
        cancelClose();
        if (!menu.open) {
          menu.open = true;
          openedByHover = true;
        }
      };
      const closeAfterPointer = () => {
        cancelClose();
        closeTimer = window.setTimeout(() => {
          if (!menu.matches(":focus-within")) menu.open = false;
        }, 140);
      };
      menu.addEventListener("pointerenter", openForPointer);
      menu.addEventListener("pointerleave", closeAfterPointer);
      menu.querySelector("summary")?.addEventListener("click", (event) => {
        if (!openedByHover) return;
        event.preventDefault();
        openedByHover = false;
      });
      menu.addEventListener("focusin", cancelClose);
      menu.addEventListener("focusout", closeAfterPointer);
      menu.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        menu.open = false;
        menu.querySelector("summary")?.focus();
      });
    });
  }

  // Signed in, the theme follows the account, shared with the aLogs app (POST/GET /api/account/preferences): a change
  // here is sent, and each page takes the account's theme when it opens. Inside the app, the app's own theme applies.
  function accountApi() {
    try {
      const base = String(window.ANIILOGS_CONFIG?.apiUrl || "").replace(/\/+$/u, "");
      const token = String(window.localStorage.getItem("aniilogs:auth:session:v1") || "");
      return base && token ? { base, headers: { authorization: `Bearer ${token}` } } : null;
    } catch {
      return null;
    }
  }

  function share(theme, customTheme) {
    const account = accountApi();
    if (!account || embedded) return;
    const id = theme === "custom" || Object.hasOwn(PRESETS, theme) ? theme : "default";
    const body = { theme: id === "custom" ? { id, custom: normalizeColors(customTheme, PRESETS.default.colors) } : { id } };
    fetch(`${account.base}/account/preferences`, {
      method: "POST", headers: { ...account.headers, "content-type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => { /* offline: shared the next time it changes */ });
  }

  async function loadAccountTheme() {
    const account = accountApi();
    if (!account || embedded) return;
    try {
      const response = await fetch(`${account.base}/account/preferences`, { headers: account.headers });
      if (!response.ok) return;
      const preferences = await response.json();
      const { theme, language } = preferences;
      // the page's own kept choices (the AniiLogs' chart or table)
      window.AniilogsAccountPreferences = preferences;
      window.dispatchEvent(new CustomEvent("aniilogs:accountpreferences", { detail: preferences }));
      syncLanguage(language);
      const current = readPreferences();
      if (!theme) { share(String(current.theme || "default"), current.customTheme); return; }   // first time: this one
      if (theme.id !== "custom" && !Object.hasOwn(PRESETS, theme.id)) return;
      const custom = theme.id === "custom" ? normalizeColors(theme.custom, PRESETS.default.colors) : current.customTheme;
      if (theme.id === current.theme && JSON.stringify(normalizeColors(custom)) === JSON.stringify(normalizeColors(current.customTheme))) return;
      apply(theme.id, custom, { persist: true, notify: true });
    } catch {
      // offline: this browser's theme stays
    }
  }

  // Signed in, the display language follows the account too, shared with the aLogs app (aLogs' docs/languages.md):
  // a language picked here is sent (localization.js says so with "aniilogs:languagechange"), and a page that opens
  // takes the account's, reloading once into it. Nothing on the account yet: this browser's pick, if it made one.
  function shareLanguage(language) {
    const account = accountApi();
    if (!account || embedded || !LANGUAGES.includes(language)) return;
    // keepalive: the page reloads into the new language right after
    fetch(`${account.base}/account/preferences`, {
      method: "POST", keepalive: true, headers: { ...account.headers, "content-type": "application/json" }, body: JSON.stringify({ language }),
    }).catch(() => { /* offline: shared the next time it changes */ });
  }
  window.addEventListener("aniilogs:languagechange", (event) => shareLanguage(event.detail?.locale));
  function syncLanguage(language) {
    const mine = storedLanguage();
    if (!LANGUAGES.includes(language)) {
      if (LANGUAGES.includes(mine)) shareLanguage(mine);
      return;
    }
    if (language === mine) return;
    storeLanguage(language);
    try {
      // one reload per language, so a storage that won't keep it can't loop
      if (window.sessionStorage.getItem("aniilogs:language-reload") === language) return;
      window.sessionStorage.setItem("aniilogs:language-reload", language);
    } catch {
      return;
    }
    window.location.reload();
  }

  function bindShell() {
    bindControls();
    bindAccountMenus();
    void loadAccountTheme();
  }

  const initial = readPreferences();
  const appTheme = embedded && embedTheme && Object.hasOwn(PRESETS, embedTheme) ? embedTheme : null;
  apply(appTheme || String(initial.theme || "default").toLowerCase(), initial.customTheme);
  // appTheme: the theme of the aLogs the page is in, or null (the explorer shows it too, and keeps the website's own)
  window.AniiLogsTheme = Object.freeze({ PRESETS, apply, bindControls, readPreferences, syncControls, share, appTheme });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindShell, { once: true });
  else bindShell();

  // A tab left open (or restored from history) after a deploy keeps its old HTML, and with it the old ?v=
  // scripts and styles. Compare them with a fresh copy of the page and reload once when the site has moved on,
  // so nobody needs Ctrl+F5. Scripts the page adds later are ignored: only the fresh page's tags are looked up.
  const versioned = (doc) => [...doc.querySelectorAll("script[src], link[rel=stylesheet][href]")]
    .map((node) => new URL(node.getAttribute("src") || node.getAttribute("href"), window.location.href))
    .filter((url) => url.origin === window.location.origin && url.searchParams.has("v"))
    .map((url) => url.href);
  let checkedAt = 0;
  async function reloadIfStale() {
    if (Date.now() - checkedAt < 5 * 60 * 1000) return;
    checkedAt = Date.now();
    try {
      const response = await fetch(window.location.href, { cache: "no-store", credentials: "same-origin" });
      if (!response.ok) return;
      const fresh = versioned(new DOMParser().parseFromString(await response.text(), "text/html"));
      const current = new Set(versioned(document));
      const missing = fresh.filter((href) => !current.has(href));
      if (!missing.length) return;
      // One reload per new version: a CDN still serving the old file can't cause a loop.
      const key = missing.sort().join("\n");
      if (window.sessionStorage.getItem("aniilogs:fresh-reload") === key) return;
      window.sessionStorage.setItem("aniilogs:fresh-reload", key);
      window.location.reload();
    } catch {
      // offline, or no session storage: keep the page as it is
    }
  }
  if (window.fetch && window.DOMParser && /^https?:$/u.test(window.location.protocol)) {
    window.addEventListener("load", () => window.setTimeout(reloadIfStale, 1500), { once: true });
    window.addEventListener("pageshow", (event) => { if (event.persisted) { checkedAt = 0; void reloadIfStale(); } });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void reloadIfStale(); });
  }
})();
