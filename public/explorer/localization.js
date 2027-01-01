// The site's one translation system (every page loads it): the game's 13 languages.
//
// Catalogues: public/i18n/<language>/<area>.json, one flat object per file, a stable id -> the text (see
// docs/i18n.md). English (public/i18n/en) is the source and has every id; a language that lacks an id shows
// the English. A page names the areas it uses on this script (data-i18n-areas="home leaderboard"; "common" and "api"
// always load).
//
// The pages and their scripts keep writing English. Here every text node, every translated attribute (title,
// placeholder, aria-label, alt, data-label...) and every block of text with inline markup (<p>Text <a>link</a>.</p>)
// is looked up by its English: exactly, then as a template ("{n} runs", values put back in, plural forms by the
// language's rules), then in the game's own text (data/i18n/<language>.json of the reviewed release; pages that show
// game data: data-game-text="true"). A MutationObserver does the same for whatever the scripts add later.
// In JS: AniipediaI18n.translate(english), .format(english, { name }), .t(id, { name }), .serverMessage(body, fallback)
// (an API error's `code`, else its English), .intlLocale (for Intl and toLocaleString).
(() => {
  "use strict";

  const AUTO_START = document.currentScript?.dataset.autoStart === "true";
  const SCRIPT = document.currentScript;
  // written by `node scripts/i18n.mjs --write` from the catalogues' contents: a change gets a new URL
  const CATALOGUE_VERSION = "ee8696e10b10";

  const ASSET_VERSION = String(window.ANIILOGS_CONFIG?.contentRevision || "20260915-build3509129-eggs-traits-video-r3");
  const CONTENT_BASE_URL = String(window.ANIILOGS_CONFIG?.contentBaseUrl || ".").replace(/\/+$/u, "");
  const contentUrl = (value) => {
    const resolved = `${CONTENT_BASE_URL}/${String(value || "").replace(/^\.\//u, "")}`;
    const url = new URL(resolved, window.location.href);
    url.searchParams.set("v", ASSET_VERSION);
    return url.toString();
  };
  const CATALOGUE_BASE = (() => {
    try { return new URL("/i18n/", SCRIPT?.src || window.location.href).toString(); } catch { return "/i18n/"; }
  })();
  const PAGE_AREAS = [...new Set(["common", "api", ...String(SCRIPT?.dataset.i18nAreas || "").split(/[\s,]+/u)])]
    .filter((area) => /^[a-z0-9-]+$/u.test(area));
  const PAGE_GAME_TEXT = SCRIPT?.dataset.gameText === "true";

  const SUPPORTED_LANGUAGES = Object.freeze({
    en: { label: "English", htmlLang: "en" },
    "de-DE": { label: "Deutsch", htmlLang: "de" },
    "es-ES": { label: "Español", htmlLang: "es" },
    "fr-FR": { label: "Français", htmlLang: "fr" },
    "id-ID": { label: "Bahasa Indonesia", htmlLang: "id" },
    "zh-CN": { label: "简体中文", htmlLang: "zh-CN" },
    "zh-TW": { label: "繁體中文", htmlLang: "zh-TW" },
    ja: { label: "日本語", htmlLang: "ja" },
    ko: { label: "한국어", htmlLang: "ko" },
    "pt-PT": { label: "Português", htmlLang: "pt" },
    "ru-RU": { label: "Русский", htmlLang: "ru" },
    "th-TH": { label: "ไทย", htmlLang: "th" },
    "vi-VN": { label: "Tiếng Việt", htmlLang: "vi" },
  });

  // attributes people read: tooltips, placeholders, screen-reader labels, picture text, and the ones the CSS shows
  // with content: attr(...)
  const ATTRIBUTES = ["placeholder", "title", "aria-label", "alt", "data-label", "data-tip", "data-unavailable-message", "label"];
  // inline elements a block of text may hold and still be translated as one sentence
  const INLINE = new Set(["A", "ABBR", "B", "BDI", "BR", "CITE", "CODE", "DFN", "EM", "I", "KBD", "MARK", "Q", "S",
    "SAMP", "SMALL", "SPAN", "STRONG", "SUB", "SUP", "TIME", "U", "VAR", "WBR"]);
  const VOID_INLINE = new Set(["BR", "WBR"]);
  // placeholders that hold a number: matched as one, and they choose the plural form
  const NUMERIC = /^(?:n|count|total|number|num|amount|rank|level|seconds|minutes|hours|days|weeks|percent|score|points|place|size|max|min|page|year|tier|stars|week)\d*$/u;

  let activeLocale = "en";
  let payload = null;              // the game's text for the language (pages with data-game-text)
  let observer = null;
  let registeredDisplay = new Map();
  let gameTemplateMatchers = [];
  // the site's catalogues
  let english = new Map();         // id -> English
  let localized = new Map();       // id -> the language's text
  let englishIndex = new Map();    // English text -> id (plain text)
  let messageIds = new Map();      // the same for every text as written, {placeholders} and all (format)
  let richIndex = new Map();       // English with inline tags (normalized) -> id
  let richTemplates = [];          // the same with {placeholders}
  let templates = { prefix: new Map(), suffix: new Map(), loose: [] };
  let pluralRules = null;
  let sameNames = null;            // the game's names in the language (sameInLanguage)
  let ready = Promise.resolve();
  const loadedAreas = new Set();
  const own = new WeakSet();       // text nodes written here: already in the language
  const richDone = new WeakMap();  // block -> its content as written here
  const debug = (() => {
    try {
      return /(?:^|[?&])i18n-debug(?:=|&|$)/u.test(window.location.search)
        || window.localStorage.getItem("aniilogs:i18n-debug") === "1";
    } catch { return false; }
  })();
  const missing = new Set();
  if (debug) window.__i18nMissing = missing;

  // ------------------------------------------------------------------ the language

  function normalizeLocale(value) {
    const locale = String(value || "").trim();
    if (Object.hasOwn(SUPPORTED_LANGUAGES, locale)) return locale;
    const normalized = locale.replaceAll("_", "-").toLowerCase();
    if (!normalized) return "en";
    const aliases = {
      de: "de-DE", es: "es-ES", fr: "fr-FR", id: "id-ID", ja: "ja", ko: "ko",
      pt: "pt-PT", ru: "ru-RU", th: "th-TH", vi: "vi-VN", zh: "zh-CN",
      "ja-jp": "ja", "ko-kr": "ko", "zh-cn": "zh-CN", "zh-hans": "zh-CN", "zh-sg": "zh-CN", "zh-hans-cn": "zh-CN",
      "zh-tw": "zh-TW", "zh-hant": "zh-TW", "zh-hk": "zh-TW", "zh-mo": "zh-TW", "zh-hant-tw": "zh-TW",
    };
    if (aliases[normalized]) return aliases[normalized];
    const exact = Object.keys(SUPPORTED_LANGUAGES).find((code) => code.toLowerCase() === normalized);
    if (exact) return exact;
    return aliases[normalized.split("-")[0]] || "en";
  }

  function readPreferredLocale() {
    try {
      const preferences = JSON.parse(localStorage.getItem("aniilogs:explorer:preferences:v1") || "{}");
      return normalizeLocale(preferences.language || navigator.language || "en");
    } catch {
      return normalizeLocale(navigator.language || "en");
    }
  }

  // <html lang> at once, so scripts that format dates and numbers (AniipediaI18n.intlLocale) use the language
  try {
    document.documentElement.lang = SUPPORTED_LANGUAGES[readPreferredLocale()].htmlLang;
  } catch {
    // stays as the page wrote it
  }

  function syncLanguageControls(locale = readPreferredLocale()) {
    const normalized = normalizeLocale(locale);
    const label = SUPPORTED_LANGUAGES[normalized].label;
    document.querySelectorAll("[data-site-language-select]").forEach((select) => {
      select.value = normalized;
      const text = `${translate("Display language")}: ${label}`;
      select.setAttribute("aria-label", text);
      select.title = text;
    });
  }

  function setPreferredLocale(locale, { reload = true } = {}) {
    const normalized = normalizeLocale(locale);
    try {
      const preferences = JSON.parse(localStorage.getItem("aniilogs:explorer:preferences:v1") || "{}");
      localStorage.setItem("aniilogs:explorer:preferences:v1", JSON.stringify({ ...preferences, language: normalized }));
    } catch {
      // The current page can still use the selection when storage is unavailable.
    }
    syncLanguageControls(normalized);
    window.dispatchEvent(new CustomEvent("aniilogs:languagechange", { detail: { locale: normalized } }));
    if (reload) window.location.reload();
    return normalized;
  }

  function bindLanguageControls() {
    document.querySelectorAll("[data-site-language-select]").forEach((select) => {
      if (select.dataset.languageBound === "true") return;
      select.dataset.languageBound = "true";
      select.addEventListener("change", () => setPreferredLocale(select.value));
    });
    syncLanguageControls();
  }

  // ------------------------------------------------------------------ messages: placeholders and plurals

  function escapePattern(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  }

  // "{n, plural, one {# run} other {# runs}}" -> [text | { name, forms }]
  function parseMessage(source) {
    const parts = [];
    let text = "";
    let index = 0;
    while (index < source.length) {
      const open = source.indexOf("{", index);
      if (open < 0) { text += source.slice(index); break; }
      text += source.slice(index, open);
      const head = source.slice(open + 1).match(/^\s*([A-Za-z_]\w*)\s*,\s*plural\s*,/u);
      if (!head) {
        const close = source.indexOf("}", open);
        if (close < 0) { text += source.slice(open); break; }
        text += source.slice(open, close + 1);
        index = close + 1;
        continue;
      }
      let cursor = open + 1 + head[0].length;
      const forms = {};
      for (;;) {
        const formHead = source.slice(cursor).match(/^\s*(=\d+|zero|one|two|few|many|other)\s*\{/u);
        if (!formHead) break;
        cursor += formHead[0].length;
        let depth = 1;
        const start = cursor;
        while (cursor < source.length && depth > 0) {
          if (source[cursor] === "{") depth += 1;
          else if (source[cursor] === "}") depth -= 1;
          cursor += 1;
        }
        forms[formHead[1]] = source.slice(start, cursor - 1);
      }
      const end = source.indexOf("}", cursor);
      if (text) parts.push(text);
      text = "";
      parts.push({ name: head[1], forms });
      index = end < 0 ? source.length : end + 1;
    }
    if (text) parts.push(text);
    return parts;
  }

  function numberOf(value) {
    const digits = String(value ?? "").replace(/[\s  ,]/gu, "").replace(/[^\d.+-]/gu, "");
    const number = Number.parseFloat(digits);
    return Number.isFinite(number) ? number : NaN;
  }

  function pluralForm(forms, value) {
    const number = numberOf(value);
    if (Number.isFinite(number) && Object.hasOwn(forms, `=${number}`)) return forms[`=${number}`];
    let category = "other";
    try {
      pluralRules = pluralRules || new Intl.PluralRules(SUPPORTED_LANGUAGES[activeLocale].htmlLang);
      if (Number.isFinite(number)) category = pluralRules.select(number);
    } catch {
      category = number === 1 ? "one" : "other";
    }
    return forms[category] ?? forms.other ?? Object.values(forms)[0] ?? "";
  }

  // a message with its values put in; pluralValues (the numbers as first written) choose plural forms
  function render(message, values = {}, pluralValues = values) {
    return parseMessage(String(message ?? "")).map((part) => {
      if (typeof part !== "string") {
        const form = pluralForm(part.forms, pluralValues[part.name] ?? values[part.name]);
        return render(form.replace(/#/gu, () => String(values[part.name] ?? "")), values, pluralValues);
      }
      return part.replace(/\{([A-Za-z_]\w*)\}/gu, (whole, name) => (Object.hasOwn(values, name) ? String(values[name]) : whole));
    }).join("");
  }

  // the English forms of a message, plain strings with {placeholders} (a plural gives one per form)
  function englishForms(message) {
    let forms = [""];
    for (const part of parseMessage(message)) {
      if (typeof part === "string") { forms = forms.map((form) => form + part); continue; }
      const options = Object.values(part.forms).map((form) => form.replace(/#/gu, `{${part.name}}`));
      forms = forms.flatMap((form) => options.map((option) => form + option));
    }
    return [...new Set(forms)];
  }

  function compileTemplate(id, englishText) {
    const pieces = englishText.split(/(\{[A-Za-z_]\w*\})/u);
    const names = [];
    let pattern = "";
    let literal = "";
    pieces.forEach((piece) => {
      const slot = piece.match(/^\{([A-Za-z_]\w*)\}$/u);
      if (slot) {
        names.push(slot[1]);
        pattern += NUMERIC.test(slot[1]) ? "([+\\-−]?\\d(?:[\\d.,\\u00a0\\u202f]| (?=\\d{3}(?!\\d)))*)" : "(.+?)";
        return;
      }
      literal += piece;
      pattern += escapePattern(piece.replace(/\s+/gu, " "));
    });
    // a template needs words of its own, tags aside ("{a} · {b}" or "{a} <a>#</a>" would match anything); between
    // numbers only, one letter does ("≈ {seconds} s")
    const letters = literal.replace(/<[^>]*>/gu, "").replace(/[^\p{L}]/gu, "").length;
    if (!names.length || letters < (names.every((name) => NUMERIC.test(name)) ? 1 : 2)) return null;
    // texts are matched with their spaces collapsed (matchTemplates); a weak template ("{a} of {b}", "{a} to {b}": a
    // short word between open values, which a sentence could fit by chance) only fits a short text
    const literals = pieces.filter((piece, index) => index % 2 === 0).map((piece) => piece.replace(/\s+/gu, " ")).filter(Boolean);
    return {
      id, names, literals, weak: !pieces[0] && !pieces.at(-1) && letters < 4,
      regex: new RegExp(`^${pattern}$`, "u"),
      prefix: pieces[0].replace(/\s+/gu, " "), suffix: pieces.at(-1).replace(/\s+/gu, " "),
    };
  }

  // a template is tried only when its words are all in the text, in order (and the text isn't a whole page):
  // a regular expression with several open values can take very long on a long text it doesn't fit
  function fits(matcher, text) {
    if (text.length > 1500) return false;
    if (matcher.prefix && !text.startsWith(matcher.prefix)) return false;
    if (matcher.suffix && !text.endsWith(matcher.suffix)) return false;
    let at = 0;
    for (const piece of matcher.literals) {
      const found = text.indexOf(piece, at);
      if (found < 0) return false;
      at = found + piece.length;
    }
    return true;
  }

  // a template is keyed by its first (or last) two characters, or the one it has ("+{time}", "{value}.")
  function addTemplate(matcher) {
    if (!matcher) return;
    matcher.weight = matcher.literals.join("").length;
    if (matcher.prefix.length) {
      const key = matcher.prefix.slice(0, 2);
      if (!templates.prefix.has(key)) templates.prefix.set(key, []);
      templates.prefix.get(key).push(matcher);
    } else if (matcher.suffix.length) {
      const key = matcher.suffix.slice(-2);
      if (!templates.suffix.has(key)) templates.suffix.set(key, []);
      templates.suffix.get(key).push(matcher);
    } else {
      templates.loose.push(matcher);
    }
  }

  // ------------------------------------------------------------------ rich text: a block with inline markup

  // tags without their attributes, spaces collapsed: "Text <a href=...>link</a>." -> "Text <a>link</a>."
  function normalizeMarkup(value) {
    return String(value || "")
      .replace(/<\s*(\/?)\s*([a-zA-Z][\w-]*)\b[^>]*>/gu, (whole, close, tag) => `<${close}${tag.toLowerCase()}>`)
      .replace(/\s+/gu, " ")
      .trim();
  }

  // the English key of an element's content when it is text with inline elements (else null)
  function richKeyOf(element, depth = 0) {
    let out = "";
    let text = false;
    let tags = false;
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        out += node.nodeValue;
        if (node.nodeValue.trim()) text = true;
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (!INLINE.has(node.tagName) || node.hasAttribute("data-i18n-skip")) return null;
        const tag = node.tagName.toLowerCase();
        tags = true;
        if (VOID_INLINE.has(node.tagName)) { out += `<${tag}>`; continue; }
        if (depth >= 1 && node.children.length) return null;
        const inner = node.children.length ? richKeyOf(node, depth + 1) : node.textContent;
        if (inner === null) return null;
        out += `<${tag}>${inner}</${tag}>`;
        if (node.textContent.trim()) text = true;
      } else if (node.nodeType !== Node.COMMENT_NODE) {
        return null;
      }
    }
    if (depth === 0 && (!text || !tags)) return null;
    return depth === 0 ? out.replace(/\s+/gu, " ").trim() : out;
  }

  function escapeHtml(value) {
    return String(value).replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
  }

  function childrenByTag(element) {
    const map = new Map();
    for (const child of element.children) {
      const list = map.get(child.tagName) || [];
      list.push(child);
      map.set(child.tagName, list);
    }
    return map;
  }

  // Put a localized rich message into the element, keeping its own inline elements (attributes and listeners):
  // the translation's n-th <a> is the element's n-th <a>, and so on (one level of nesting).
  function fill(target, source, originals, depth) {
    const used = new Map();
    const fragment = document.createDocumentFragment();
    for (const node of [...source.childNodes]) {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = document.createTextNode(node.nodeValue);
        own.add(text);
        fragment.append(text);
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      const index = used.get(node.tagName) || 0;
      used.set(node.tagName, index + 1);
      const original = originals.get(node.tagName)?.[index];
      if (!original) return null;
      if (!VOID_INLINE.has(node.tagName)) {
        if (original.children.length && depth === 0) {
          const inner = fill(original, node, childrenByTag(original), depth + 1);
          if (!inner) return null;
          original.replaceChildren(inner);
        } else if (!original.children.length) {
          original.textContent = node.textContent;
          if (original.firstChild) own.add(original.firstChild);
        }
      }
      fragment.append(original);
    }
    return fragment;
  }

  function applyRich(element, message) {
    const template = document.createElement("template");
    template.innerHTML = message;
    const fragment = fill(element, template.content, childrenByTag(element), 0);
    if (!fragment) return false;
    element.replaceChildren(fragment);
    return true;
  }

  // ------------------------------------------------------------------ looking text up

  function localizedById(id) {
    return localized.get(id) ?? english.get(id);
  }

  // a value with a bracket left open ("Cloak (Epic, up" of "... up to Lv 10)") was cut in the wrong place
  function unbalanced(value) {
    return (value.match(/[([{（]/gu) || []).length !== (value.match(/[)\]}）]/gu) || []).length;
  }

  function matchTemplates(source, depth) {
    // ("21 647": a language's own no-break space inside a number is one of them, and is put back in the values)
    const text = source.replace(/\s+/gu, " ");
    // the one with the most words of its own first ("{n} current Aniimo forms on this map" before "{label} map")
    const candidates = [
      ...(templates.prefix.get(text.slice(0, 2)) || []),
      ...(templates.prefix.get(text.slice(0, 1)) || []),
      ...(templates.suffix.get(text.slice(-2)) || []),
      ...(templates.suffix.get(text.slice(-1)) || []),
      ...templates.loose,
    ].sort((a, b) => b.weight - a.weight);
    for (const matcher of candidates) {
      if (!fits(matcher, text)) continue;
      const match = text.match(matcher.regex);
      // a value holding " · " is two texts put together ("3 online · 4 joined this week"): split them instead
      if (!match || match.slice(1).some((value) => / [·•] /u.test(value))) continue;
      if (matcher.weak && (text.length > 80 || match.slice(1).some(unbalanced))) continue;
      const message = localized.get(matcher.id);
      if (message == null) continue;
      // "{a} to {b}" and "Deals {effect}" also fit a sentence of the game: when the game has all of it, with more words of
      // its own than this text, the game's translation is the right one
      const gameText = translateGameTemplate(source, matcher.weight);
      if (gameText) return gameText;
      const values = {};
      const pluralValues = {};
      matcher.names.forEach((name, index) => {
        const raw = match[index + 1];
        pluralValues[name] = raw;
        values[name] = NUMERIC.test(name) ? raw.trim().replace(/ /gu, "\u00a0") : (depth < 3 ? translate(raw, depth + 1) : raw);
      });
      return render(message, values, pluralValues);
    }
    return "";
  }

  // the game's own templates ("Increases ATK by {value}%") from its text
  // `minimum`: only one with more characters of its own than that
  function translateGameTemplate(text, minimum = 0) {
    for (const matcher of gameTemplateMatchers) {
      if (matcher.weight <= minimum) continue;
      if (matcher.prefix && !text.startsWith(matcher.prefix)) continue;
      const match = text.match(matcher.pattern);
      if (!match) continue;
      let place = 0;
      return matcher.target.replace(/\{value\}/gu, () => {
        place += 1;
        return match[matcher.order ? matcher.order[place - 1] : place] || "";
      });
    }
    return "";
  }

  // `orders` (template_orders in the language file) names the templates whose translation has its numbers in another order:
  // for each place of the translation, which number of the English goes there (1 = its first). "25% for 30s" is
  // "für 30 Sek. um 25 %" in German: [2, 1]. Without an entry, or with one that doesn't fit, the English order stays.
  function gameTemplateOrder(order, englishText, target) {
    const values = englishText.split("{value}").length - 1;
    const places = target.split("{value}").length - 1;
    return Array.isArray(order) && order.length === places
      && order.every((number) => Number.isInteger(number) && number >= 1 && number <= values) ? order : null;
  }

  function compileGameTemplates(source, orders) {
    return Object.entries(source || {}).map(([englishText, target]) => {
      const segments = englishText.split("{value}").map((segment) => escapePattern(segment).replace(/\s+/gu, "\\s*"));
      return {
        pattern: new RegExp(`^${segments.join("([+-]?\\d+(?:\\.\\d+)?)")}$`, "u"),
        prefix: englishText.split("{value}", 1)[0],
        weight: englishText.replaceAll("{value}", "").length,
        target,
        order: gameTemplateOrder(orders?.[englishText], englishText, target),
      };
    });
  }

  function lookup(text) {
    const id = englishIndex.get(text);
    if (id && localized.has(id)) return localized.get(id);
    return registeredDisplay.get(text) || payload?.display?.[text] || "";
  }

  // a name the game writes in this language just as in English ("Aniipod" and "Credits" in German): the language files
  // leave such names out, as there is nothing to change
  function sameInLanguage(text) {
    if (!sameNames) sameNames = new Set(Object.values(payload?.texts || {}).filter((name) => typeof name === "string" && name.length <= 60));
    return text !== "" && sameNames.has(text);
  }

  // "15,000× " as the language writes the number ("15.000× " in German, where 15,000 would read as fifteen)
  function localCount(count) {
    return count.replace(/\d{1,3}(?:,\d{3})+/u, (number) => Number(number.replaceAll(",", "")).toLocaleString(SUPPORTED_LANGUAGES[activeLocale].htmlLang));
  }

  // names put together again as the language writes a list
  function joinNames(names) {
    return names.join(/^(ja|zh)/u.test(activeLocale) ? "、" : ", ");
  }

  // a list whose parts stand by themselves: a part without a translation stays as it is
  function translateParts(source, parts, depth) {
    const translated = parts.map((part) => translate(part, depth));
    return translated.some((part, index) => part !== parts[index]) ? joinNames(translated) : source;
  }

  // the debug list: a half translated "A: B" or "Name (form)" lists the half that stayed English
  function notePartial(piece, result) {
    if (debug && piece === result && /\p{L}/u.test(piece)) missing.add(piece.trim());
  }

  // What a text became, by how deep inside another text it stood: a search or a redraw asks for the same thousands of
  // texts again, and a text no catalogue has as it stands goes through hundreds of patterns each time.
  // Forgotten whenever texts are added (forgetTranslations).
  let translations = [];
  const TRANSLATIONS_KEPT = 30000;

  function forgetTranslations() {
    translations = [];
  }

  function translate(value, depth = 0) {
    const source = String(value ?? "");
    if (activeLocale === "en" || !source) return source;
    const known = translations[depth] ||= new Map();
    const before = known.get(source);
    if (before !== undefined) return before;
    const result = findTranslation(source, depth);
    if (known.size >= TRANSLATIONS_KEPT) known.clear();
    known.set(source, result);
    return result;
  }

  // A date as the site's data writes it, and nothing else in the text: "10 Dec 2026", "18 Dec 2026 10:00 server time",
  // "20 Jan 2027 23:59 UTC", "21–28 Dec 2026", "28 Dec 2026 – 4 Jan 2027", "22 to 29/30 Nov 2026" (its last day is the
  // 29th or the 30th, by server). The browser writes it as the language does.
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DATE = new RegExp(`^(\\d{1,2})(/\\d{1,2})?(?: (${MONTHS.join("|")}))?(?: (\\d{4}))?(?: (\\d{1,2}:\\d{2}))?$`, "u");
  let dateFormat = null;

  function dateText(source) {
    if (source.length > 60 || !/^\d{1,2}(?:[ –/]|$)/u.test(source)) return "";
    const zone = source.match(/ (server time|UTC)$/u);
    const parts = (zone ? source.slice(0, zone.index) : source).split(/\s?–\s?| to /u).map((part) => part.match(DATE));
    const last = parts.at(-1);
    if (parts.length > 2 || parts.some((part) => !part) || !last[3] || !last[4]) return "";
    if (dateFormat?.locale !== activeLocale) {
      dateFormat = {
        locale: activeLocale,
        day: new Intl.DateTimeFormat(SUPPORTED_LANGUAGES[activeLocale].htmlLang, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
      };
    }
    // ("21–28 Dec 2026": the first day has the second's month and year)
    const [first, second] = parts.map((part) => new Date(Date.UTC(
      Number(part[4] || last[4]), MONTHS.indexOf(part[3] || last[3]), Number(part[1]))));
    // (Chinese and Japanese write a range with slashes, "2026/9/27 – 2026/10/4", where a second last day would read as
    // part of the date: there the two days are written out)
    const pieces = !second ? dateFormat.day.formatToParts(first)
      : last[2] && /^(ja|zh)/u.test(activeLocale)
        ? [...dateFormat.day.formatToParts(first), { type: "literal", value: "–" }, ...dateFormat.day.formatToParts(second)]
        : dateFormat.day.formatRangeToParts(first, second);
    const lastDay = pieces.findLastIndex((piece) => piece.type === "day");
    const days = pieces.map((piece, index) => (index === lastDay ? `${piece.value}${last[2] || ""}` : piece.value)).join("");
    const time = [last[5], zone?.[1] === "server time" ? lookup("server time") || zone[1] : zone?.[1]].filter(Boolean).join(" ");
    return time ? `${days}${/^(ja|zh|ko)/u.test(activeLocale) ? " " : ", "}${time}` : days;
  }

  // names the catalogue or the game has, every one of them: "Sunny or Thunder", "Fire, Wind, Dark", "Agent / Envoy"
  function namesText(source) {
    if (source.length > 300) return "";
    const joint = [" or ", " / ", ", "].find((text) => source.includes(text));
    if (!joint) return "";
    const names = source.split(joint).map((name) => lookup(name) || (sameInLanguage(name) ? name : ""));
    if (names.some((name) => !name)) return "";
    if (joint === " or ") return new Intl.ListFormat(SUPPORTED_LANGUAGES[activeLocale].htmlLang, { type: "disjunction" }).format(names);
    return joint === ", " ? joinNames(names) : names.join(joint);
  }

  function findTranslation(source, depth) {
    const trimmed = source.trim();
    if (!trimmed || !/\p{L}/u.test(trimmed)) return source;
    if (trimmed !== source) {
      const inner = translate(trimmed, depth);
      if (inner === trimmed) return source;
      const start = source.indexOf(trimmed);
      return `${source.slice(0, start)}${inner}${source.slice(start + trimmed.length)}`;
    }
    // text written over several lines in the HTML is the same sentence: spaces collapsed
    if (/\s\s|[\n\t]/u.test(source)) {
      const collapsed = source.replace(/\s+/gu, " ");
      const inner = translate(collapsed, depth);
      return inner === collapsed ? source : inner;
    }
    const direct = lookup(source) || dateText(source) || namesText(source);
    if (direct) return direct;
    const templated = matchTemplates(source, depth) || translateGameTemplate(source);
    if (templated) return templated;
    const punctuated = source.match(/^(.*?)([.!?:…])$/u);
    if (punctuated) {
      const base = lookup(punctuated[1]);
      if (base) return `${base}${punctuated[2]}`;
    }
    // a separator or bracket before the words ("· last week", "(main)")
    const lead = source.match(/^([·•|–—\-(]\s*)(.+?)(\)?)$/u);
    // the closing bracket is only cut off when the text opened with one ("· Updated May 2 (3 d ago)" keeps its own)
    if (lead && lead[3] && !lead[1].startsWith("(")) { lead[2] += lead[3]; lead[3] = ""; }
    if (lead && depth < 3) {
      const inner = translate(lead[2], depth + 1);
      if (inner !== lead[2]) return `${lead[1]}${inner}${lead[3]}`;
    }
    // several texts of "words: contents" ("Basic chest contains: ...; Exquisite chest contains: ...")
    if (depth < 2 && source.includes("; ")) {
      const parts = source.split("; ");
      if (parts.every((part) => /^[^:;]+:\s\d[\d,.]*\s?[×x]\s/u.test(part))) return parts.map((part) => translate(part, depth + 1)).join("; ");
    }
    // items with their counts ("9× Wood Block, 1× Aniipod"): each by itself, a name without a translation stays as it is
    if (/^\d[\d,.]*\s?[×x]\s/u.test(source)) {
      const parts = source.split(/,\s(?=\d[\d,.]*\s?[×x]\s)/u);
      if (parts.length > 1) return translateParts(source, parts, depth);
    }
    // names with their forms ("Nimbi (Basic Form), Turbo (Rainfall Form)"): each by itself too
    if (/^[^(),;:]+\s\([^()]+\)(?:,\s[^(),;:]+\s\([^()]+\))+$/u.test(source)) {
      return translateParts(source, source.split("), ").map((part, index, all) => (index < all.length - 1 ? `${part})` : part)), depth);
    }
    // an item with its count ("1,000x Credits", "25× Glimmer", "Morph Orb x1")
    const counted = source.match(/^(\d[\d,.]*\s?[×x]\s)(.+)$/u) || source.match(/^(.+?)(\s[×x]\s?\d[\d,.]*)$/u);
    if (counted && depth < 3) {
      const leading = /^\d/u.test(counted[1]);
      const name = leading ? counted[2] : counted[1];
      const inner = translate(name, depth + 1);
      const count = leading ? counted[1] : counted[2];
      const written = name.includes("×") ? count : localCount(count);      // (one item: in a longer text its other counts would stay)
      if (inner !== name || written !== count) return leading ? `${written}${inner}` : `${inner}${written}`;
    }
    // a sort arrow after the words ("Battle time ▲")
    const arrow = source.match(/^(.+?)(\s+[▲▼↑↓]+)$/u);
    if (arrow && depth < 3) {
      const inner = translate(arrow[1], depth + 1);
      if (inner !== arrow[1]) return `${inner}${arrow[2]}`;
    }
    if (depth < 3) {
      const composite = source.match(/^(.+?)(:\s+|\s[·•|/–—+-]\s)(.+)$/u);
      if (composite) {
        const left = translate(composite[1], depth + 1);
        const right = translate(composite[3], depth + 1);
        if (left !== composite[1] || right !== composite[3]) {
          notePartial(composite[1], left);
          notePartial(composite[3], right);
          return `${left}${composite[2]}${right}`;
        }
      }
      const parenthetical = source.match(/^(.*?)\s\(([^()]+)\)$/u);
      if (parenthetical) {
        const name = translate(parenthetical[1], depth + 1);
        const form = translate(parenthetical[2], depth + 1);
        if (name !== parenthetical[1] || form !== parenthetical[2]) {
          notePartial(parenthetical[1], name);
          notePartial(parenthetical[2], form);
          return `${name} (${form})`;
        }
      }
      // a list of names ("Water, Earth"): only when every name is known, by its translation or as the same name in both
      if (source.includes(", ") && !/[;:()]|\.(?:\s|$)/u.test(source)) {
        const parts = source.split(", ");
        const names = parts.map((part) => translate(part, depth + 1));
        const known = names.map((name, index) => name !== parts[index]);
        if (known.some(Boolean) && names.every((name, index) => known[index] || sameInLanguage(name))) return joinNames(names);
      }
    }
    if (debug && depth === 0) missing.add(source);
    return source;
  }

  // English with {placeholders} -> the language's, values put in (plural forms by the values)
  function format(englishMessage, values = {}) {
    const source = String(englishMessage ?? "");
    const id = englishIndex.get(source) || messageIds.get(source);
    if (activeLocale === "en" || !id || !localized.has(id)) return render(source, values);
    return render(localized.get(id), values);
  }

  // by id: the language's text, else the English, else the id itself
  function t(id, values = {}) {
    const message = localized.get(id) ?? english.get(id);
    return message == null ? String(id) : render(message, values);
  }

  // An API error body ({ error, code, params? }): the language's text for its code, else its English
  function serverMessage(body, fallback = "") {
    const code = typeof body?.code === "string" ? body.code : "";
    const id = code ? `api.${code}` : "";
    const params = body?.params && typeof body.params === "object" ? body.params : {};
    if (id && localized.has(id)) return t(id, params);
    const englishText = typeof body?.error === "string" && body.error ? body.error
      : typeof body?.message === "string" && body.message ? body.message : String(fallback ?? "");
    return translate(englishText);
  }

  // "{playerGender, select, female{Maestra} other{Maestro}}": the page doesn't know the player, so both, as in the
  // Item Log and the checklists: "Maestro / Maestra", or "(a)" where only one of them has something
  function bothForms(text) {
    return text.includes("{playerGender")
      ? text.replace(/\{\s*playerGender\s*,\s*select\s*,\s*female\s*\{([^{}]*)\}\s*other\s*\{([^{}]*)\}\s*\}/gu, (_, female, other) => (
        female === other ? other : other && female ? `${other} / ${female}` : `(${other || female})`))
      : text;
  }

  function translateUid(uid, fallback = "") {
    const source = String(fallback ?? "");
    if (activeLocale === "en") return source;
    return bothForms(payload?.texts?.[String(uid ?? "")] || "") || translate(source);
  }

  // The game's text with this id as plain words; "" when there is none, or when the game fills values into it (those
  // texts go by their English, which has the values). Two texts can share their English and differ in another language:
  // "Meteor Shower" is a skill and an item. An element that shows a text of the game says which one with data-text-id
  // (its English inside, as everywhere), and gets this instead of what the English alone would find.
  const GAME_TAG = /<\/?\s*(?:style|customRichText|color|u|link|sprite|b|i|br|size|quality)(?=[\s=(/>])[^>]*>/giu;
  function gameTextById(uid) {
    const raw = uid ? payload?.texts?.[uid] : "";
    if (!raw || /<customRichText|<eval|<timeAutoChangeServer/iu.test(raw)) return "";
    const text = bothForms(raw).replace(GAME_TAG, "").replace(/\\n|\s+/gu, " ").trim();
    if (/\{[^}]*\}/u.test(text)) return "";
    // the game's line-break marks: only Thai needs them
    return activeLocale === "th-TH" ? text : text.replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/gu, "");
  }

  // ------------------------------------------------------------------ the page

  // what is never translated: code, what people type, and anything marked data-i18n-skip (names, comments)
  function skipped(element) {
    return !element || Boolean(element.closest("script, style, textarea, [data-i18n-skip], [contenteditable=\"true\"]"));
  }

  function translateTextNode(node) {
    if (own.has(node)) return;
    if (skipped(node.parentElement)) return;
    const source = node.nodeValue || "";
    const trimmed = source.trim();
    if (!trimmed) return;
    const translated = gameTextById(node.parentElement?.dataset?.textId) || translate(trimmed);
    if (translated === trimmed) return;
    const start = source.indexOf(trimmed);
    own.add(node);
    node.nodeValue = `${source.slice(0, start)}${translated}${source.slice(start + trimmed.length)}`;
  }

  function translateAttributes(element) {
    if (element.closest?.("[data-i18n-skip]")) return;
    for (const attribute of ATTRIBUTES) {
      const source = element.getAttribute(attribute);
      if (!source) continue;
      const translated = translate(source);
      if (translated !== source) element.setAttribute(attribute, translated);
    }
  }

  function translateRich(element) {
    if ((!richIndex.size && !richTemplates.length) || !(element instanceof Element) || skipped(element)) return false;
    const key = richKeyOf(element);
    // a block put into the language here is left alone (its new text could fit a template again, and again)
    if (!key || richDone.get(element) === key) return false;
    const done = (applied) => {
      if (applied) richDone.set(element, richKeyOf(element));
      return applied;
    };
    const id = richIndex.get(key);
    if (id) {
      const message = localized.get(id);
      return message == null ? false : done(applyRich(element, message));
    }
    // with values in it: "<strong>{name}</strong> commented"
    for (const matcher of richTemplates) {
      if (!fits(matcher, key)) continue;
      const match = key.match(matcher.regex);
      if (!match || /[<>]/u.test(match.slice(1).join(""))) continue;
      const message = localized.get(matcher.id);
      if (message == null) return false;
      const values = {};
      matcher.names.forEach((name, index) => {
        const raw = match[index + 1];
        values[name] = escapeHtml(NUMERIC.test(name) ? raw.trim() : translate(raw, 1));
      });
      const pluralValues = Object.fromEntries(matcher.names.map((name, index) => [name, match[index + 1]]));
      return done(applyRich(element, render(message, values, pluralValues)));
    }
    // the debug list: the block's own texts are looked up one by one next; it is listed only when one of them stays
    // in English (a block whose parts all translate isn't a gap)
    if (debug) {
      queueMicrotask(() => {
        const texts = [...element.childNodes, ...[...element.children].flatMap((child) => [...child.childNodes])]
          .filter((node) => node.nodeType === Node.TEXT_NODE && /\p{L}{2}/u.test(node.nodeValue) && !own.has(node));
        if (texts.some((node) => translate(node.nodeValue.trim()) === node.nodeValue.trim())) missing.add(key);
      });
    }
    return false;
  }

  function translateTree(root = document.body) {
    if (!root || activeLocale === "en") return;
    if (root.nodeType === Node.TEXT_NODE) {
      if (translateRich(root.parentElement)) return;
      translateTextNode(root);
      return;
    }
    if (!(root instanceof Element) && !(root instanceof DocumentFragment)) return;
    if (root instanceof Element) {
      if (skipped(root)) return;
      translateAttributes(root);
    }
    const elements = root.querySelectorAll?.("*") || [];
    elements.forEach(translateAttributes);
    // blocks of text with inline markup first, each as one sentence
    if (richIndex.size || richTemplates.length) {
      let last = null;
      for (const element of root instanceof Element ? [root, ...elements] : elements) {
        if (last && last.contains(element)) continue;
        if (translateRich(element)) last = element;
      }
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      translateTextNode(node);
      node = walker.nextNode();
    }
  }

  function translateHead() {
    if (activeLocale === "en") return;
    if (document.title) {
      const translated = translate(document.title);
      if (translated !== document.title) document.title = translated;
    }
    document.querySelectorAll('meta[name="description"]').forEach((meta) => {
      const translated = translate(meta.content);
      if (translated !== meta.content) meta.content = translated;
    });
  }

  // ------------------------------------------------------------------ loading

  async function fetchCatalogue(locale, area) {
    const response = await fetch(`${CATALOGUE_BASE}${locale}/${area}.json?v=${CATALOGUE_VERSION}`);
    if (response.status === 404) return {};
    if (!response.ok) throw new Error(`Could not load the ${area} texts in ${locale}`);
    return response.json();
  }

  function indexArea(englishEntries, localizedEntries) {
    for (const [id, text] of Object.entries(englishEntries || {})) {
      if (typeof text !== "string") continue;
      english.set(id, text);
      if (!messageIds.has(text)) messageIds.set(text, id);
      for (const form of englishForms(text)) {
        if (/<[a-z][\w-]*\b[^>]*>/iu.test(form)) {
          const key = normalizeMarkup(form);
          if (/\{[A-Za-z_]\w*\}/u.test(key)) {
            const matcher = compileTemplate(id, key);
            if (matcher) richTemplates.push(matcher);
          } else if (!richIndex.has(key)) {
            richIndex.set(key, id);
          }
        } else if (/\{[A-Za-z_]\w*\}/u.test(form)) {
          addTemplate(compileTemplate(id, form));
        } else if (!englishIndex.has(form) || id.includes(".own_")) {     // an area's own word for its pages, over the shared one
          englishIndex.set(form, id);
        }
      }
    }
    for (const [id, text] of Object.entries(localizedEntries || {})) {
      if (typeof text === "string" && text) localized.set(id, text);
    }
    forgetTranslations();
  }

  async function loadAreas(areas) {
    const wanted = [...new Set(areas)].filter((area) => /^[a-z0-9-]+$/u.test(area) && !loadedAreas.has(area));
    wanted.forEach((area) => loadedAreas.add(area));
    if (!wanted.length) return;
    const pairs = await Promise.all(wanted.map((area) => Promise.all([
      fetchCatalogue("en", area),
      activeLocale === "en" ? Promise.resolve({}) : fetchCatalogue(activeLocale, area).catch(() => ({})),
    ])));
    pairs.forEach(([englishEntries, localizedEntries]) => indexArea(englishEntries, localizedEntries));
  }

  async function load(locale, { gameText = PAGE_GAME_TEXT, areas = [] } = {}) {
    activeLocale = normalizeLocale(locale);
    document.documentElement.lang = SUPPORTED_LANGUAGES[activeLocale].htmlLang;
    payload = null;
    pluralRules = null;
    sameNames = null;
    registeredDisplay = new Map();
    gameTemplateMatchers = [];
    english = new Map();
    localized = new Map();
    englishIndex = new Map();
    messageIds = new Map();
    richIndex = new Map();
    richTemplates = [];
    templates = { prefix: new Map(), suffix: new Map(), loose: [] };
    loadedAreas.clear();
    forgetTranslations();
    const tasks = [];
    if (activeLocale !== "en") {
      tasks.push(loadAreas([...PAGE_AREAS, ...areas]).catch((error) => console.error(error)));
      if (gameText) {
        tasks.push((async () => {
          const response = await fetch(contentUrl(`./data/i18n/${activeLocale}.json?v=${ASSET_VERSION}`));
          if (!response.ok) throw new Error(`Could not load the game's text in ${activeLocale}`);
          const data = await response.json();
          if (data?.locale !== activeLocale || !data?.texts || !data?.display) {
            throw new Error(`The game's text in ${activeLocale} has an invalid format`);
          }
          payload = data;
          sameNames = null;        // (a text may have been asked for before the file was here)
          gameTemplateMatchers = compileGameTemplates(data.templates, data.template_orders);
          forgetTranslations();
        })().catch((error) => console.error(error)));
      }
    }
    ready = Promise.all(tasks).then(() => undefined);
    await ready;
    window.__aniipediaI18nDiagnostics = {
      locale: activeLocale,
      fallbackLocale: "en",
      areas: [...loadedAreas],
      catalogueIds: english.size,
      catalogueTranslated: localized.size,
      uidCount: Number(payload?.uid_count || 0),
      missingEnglishUidCount: Array.isArray(payload?.missing_english_uids) ? payload.missing_english_uids.length : 0,
      displayCount: payload?.display ? Object.keys(payload.display).length : 0,
      templateCount: payload?.templates ? Object.keys(payload.templates).length : 0,
    };
  }

  // more areas for this page later (a part that shows another page's texts)
  async function useAreas(areas) {
    if (activeLocale === "en") return;
    await loadAreas([].concat(areas || []));
    translateTree(document.body);
  }

  function registerDisplay(localizations) {
    const additions = localizations?.[activeLocale];
    if (!additions || typeof additions !== "object") return;
    Object.entries(additions).forEach(([source, target]) => {
      if (source && target) registeredDisplay.set(source, target);
    });
    forgetTranslations();
    translateTree(document.body);
  }

  function start() {
    syncLanguageControls(activeLocale);
    if (activeLocale === "en") return;
    translateHead();
    translateTree(document.body);
    observer?.disconnect();
    observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "attributes" && mutation.target instanceof Element) {
          translateAttributes(mutation.target);
          continue;
        }
        if (mutation.type === "characterData") {
          if (!translateRich(mutation.target.parentElement)) translateTextNode(mutation.target);
          continue;
        }
        // text put next to inline elements: the whole block may now be one known sentence
        if (mutation.addedNodes.length && translateRich(mutation.target)) continue;
        mutation.addedNodes.forEach(translateTree);
      }
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ATTRIBUTES,
      characterData: true,
      childList: true,
      subtree: true,
    });
    const title = document.querySelector("title");
    if (title) new MutationObserver(translateHead).observe(title, { childList: true, characterData: true, subtree: true });
    // for what the DOM doesn't hold as text (a combobox's input value): fill it again in the language
    window.dispatchEvent(new CustomEvent("aniilogs:i18nready", { detail: { locale: activeLocale } }));
  }

  function searchAlias(value, uid = "") {
    const source = String(value ?? "");
    const localizedText = gameTextById(uid) || translate(source);
    return localizedText && localizedText !== source ? `${source} ${localizedText}` : source;
  }

  // The browser's own dialogs show their message in the language too (the scripts pass English)
  for (const name of ["alert", "confirm", "prompt"]) {
    const original = window[name];
    if (typeof original !== "function") continue;
    window[name] = function localizedDialog(message, ...rest) {
      return original.call(window, message == null ? message : translate(String(message)), ...rest);
    };
  }

  window.AniipediaI18n = Object.freeze({
    languages: SUPPORTED_LANGUAGES,
    format,
    load,
    normalizeLocale,
    readPreferredLocale,
    registerDisplay,
    searchAlias,
    serverMessage,
    setPreferredLocale,
    start,
    syncLanguageControls,
    t,
    translate: (value) => translate(value),
    translateTree,
    translateUid,
    useAreas,
    // set before the texts load (<html lang>), so dates formatted early are in the language too
    get intlLocale() { return document.documentElement.lang || SUPPORTED_LANGUAGES[activeLocale]?.htmlLang || "en"; },
    get locale() { return activeLocale; },
    get ready() { return ready; },
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindLanguageControls, { once: true });
  else bindLanguageControls();

  if (AUTO_START) {
    // the texts load at once; they go onto the page once it is there
    const loading = load(readPreferredLocale()).catch((error) => {
      console.error(error);
      return load("en");
    });
    const begin = () => void loading.then(start);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", begin, { once: true });
    else begin();
  }
})();
