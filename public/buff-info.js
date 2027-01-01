// game-audit: 1.2.4238634 2026-12-25 bossrush_buff_data buffIcon / buffType / buffName (text_en)
// Interlink buffs on the site: each buff's game icon and the pop-up with its full text, shared by the boards, the run
// viewer and Battle History. window.AniilogsBuffs:
//   icon(name, { fallback }) - the buff's icon (an <img> from the content store, assets/ui/bossrush/<icon>.webp), or a
//     neutral glyph when the game has no icon for the name (a read the app couldn't settle, "A or B") and fallback is
//     set; null otherwise. A picture that doesn't load turns into the same glyph.
//   kind(name) - "season" | "offering" | "effect" | "mechanic" | "assist" | null
//   groups(buffs) - a run's buffs as [{ id, label, note, buffs }]: the Season Buffs, the picked Blessing
//   label(name, { level, kind, desc, note, className }) - the icon and the name together, with the pop-up (below)
//   tip(node, { title, text, note }) - makes node show the pop-up: on hover or keyboard focus, and on a tap or click
//     (a phone has no hover), closed by a tap elsewhere, Esc or moving away. Text only: pictures never open on hover.
// The icons are the game's own pictures, kept in the content store (never in this repository). Rebuild the table from
// the game files when a game update adds buffs: bossrush_buff_data buffType Special (Special Offering), General
// (Season Buff), Env (a week's effect), Interact (a week's arena mechanic), Assist (Grenadier, Rolling Aniipod);
// buffIcon is the picture's name.
(() => {
  const ICONS = Object.freeze({
    "Element Affinity Field β": ["ui_icon_bossrush_affix_101", "offering"],
    "Charged Impact": ["ui_icon_bossrush_affix_102", "offering"],
    "Resonant Combo": ["ui_skillicon_dark_breakslash", "offering"],
    "Rain of Blessing": ["ui_icon_bossrush_affix_104", "offering"],
    "Ultimate Enhancement": ["ui_icon_bossrush_affix_105", "offering"],
    "Strike and Move": ["ui_icon_bossrush_affix_106", "offering"],
    "Basic Attack Enhancement": ["ui_skillicon_common_tackle", "offering"],
    "Battlebond": ["ui_icon_bossrush_affix_204", "offering"],
    "Resurgence": ["ui_icon_bossrush_affix_202", "offering"],
    "Overflowing Power": ["ui_icon_bossrush_affix_105", "offering"],
    "Breaking Force": ["ui_icon_bossrush_affix_301", "offering"],
    "Elemental Concerto": ["ui_img_skill_icon_buff_1047502", "offering"],
    "Unstoppable Momentum": ["ui_icon_bossrush_affix_201", "offering"],
    "Essence Leech": ["ui_icon_bossrush_affix_202", "offering"],
    "Primary Attacker Rune": ["ui_icon_bossrush_affix_203", "offering"],
    "Blessing": ["ui_icon_bossrush_affix_204", "offering"],
    "Crushing Momentum": ["ui_icon_bossrush_affix_102", "offering"],
    "Element Mastery": ["ui_icon_bossrush_affix_104", "offering"],
    "Overtime": ["ui_img_skill_icon_bossrush_affix_buff_201", "offering"],
    "Pulse Crystal": ["ui_icon_bossrush_env_301", "mechanic"],
    "Chain Snare": ["ui_icon_bossrush_env_302", "mechanic"],
    "Time Bomb": ["ui_icon_bossrush_env_304", "mechanic"],
    "Trick Bomb": ["ui_icon_bossrush_env_304", "mechanic"],
    "Chainbot": ["ui_icon_bossrush_env_305", "mechanic"],
    "Bubble": ["ui_icon_bossrush_env_306", "mechanic"],
    "One-after-one": ["ui_icon_bossrush_env_307", "mechanic"],
    "Giltressix": ["ui_icon_bossrush_env_308", "mechanic"],
    "Magical Shell": ["ui_icon_gamemodboss_icon_environment2", "effect"],
    "Frequency Overload": ["ui_icon_gamemodboss_icon_environment2", "effect"],
    "Reflective Field": ["ui_icon_gamemodboss_icon_environment2", "effect"],
    "Call Lightning": ["ui_icon_gamemodboss_icon_environment2", "effect"],
    "Turf": ["ui_icon_gamemodboss_icon_environment2", "effect"],
    "Vein Resonance": ["ui_icon_gamemodboss_icon_environment2", "effect"],
    "Anomaly Spark": ["ui_icon_bossrush_env_407", "effect"],
    "Multi-Cast": ["ui_icon_bossrush_env_408", "effect"],
    "Kinetic Recovery": ["ui_icon_bossrush_env_409", "effect"],
    "BREAK Crit": ["ui_icon_bossrush_env_410", "effect"],
    "Hydraulic Imbalance": ["ui_icon_bossrush_env_411", "effect"],
    "Unscathed": ["ui_icon_bossrush_env_412", "effect"],
    "Cold Snap": ["ui_icon_bossrush_env_413", "effect"],
    "Volt Surge": ["ui_icon_bossrush_env_414", "effect"],
    "Reversal Strike": ["ui_icon_bossrush_env_415", "effect"],
    "BREAK Pursuit": ["ui_icon_bossrush_env_416", "effect"],
    "Magical Missile": ["ui_icon_bossrush_env_417", "effect"],
    "High Energy Ahead": ["ui_icon_bossrush_env_418", "effect"],
    "Water Reservoir": ["ui_icon_bossrush_env_419", "effect"],
    "Medley": ["ui_icon_bossrush_env_420", "effect"],
    "Berserker": ["ui_icon_bossrush_env_421", "effect"],
    "Charge Crit": ["ui_icon_bossrush_env_422", "effect"],
    "Grenadier": ["ui_img_skill_icon_buff_fire", "assist"],
    "Rolling Aniipod": ["ui_img_skill_icon_buff_03", "assist"],
    "Coordinated Offensive": ["ui_icon_bossrush_affix_204", "season"],
    "Joint Defense": ["ui_icon_bossrush_affix_403", "season"],
  });
  const KIND_LABELS = Object.freeze({ season: "Season Buff", offering: "Blessing", effect: "Effect", mechanic: "Mechanic", assist: "Assist" });
  // Names the site also uses for something else (Bubble, a skill; Turf, a terrain; Resurgence, a buff of earlier weeks:
  // the API sends that one's id), where the game has another word for the buff in some languages: the buff's own words
  const OWN_WORDS = Object.freeze({ Bubble: "names.buff_bubble", Turf: "names.buff_turf", 109: "names.buff_resurgence_109" });
  function ownWord(name, id = null) {
    const i18n = window.AniipediaI18n;
    const key = OWN_WORDS[id] || OWN_WORDS[name];
    if (!key || !i18n?.t || i18n.locale === "en") return null;
    const word = i18n.t(key);
    return word && word !== key ? word : null;            // the names aren't loaded yet: the page's own translation
  }
  const entry = (name) => ICONS[String(name || "").trim()] || null;
  const kind = (name) => entry(name)?.[1] || null;
  function contentUrl(path) {
    const config = window.ANIILOGS_CONFIG || {};
    const base = String(config.contentBaseUrl || "").replace(/\/+$/u, "");
    if (!base) return "";
    const url = new URL(`${base}/${path}`, window.location.href);
    if (config.contentRevision) url.searchParams.set("v", String(config.contentRevision));
    return url.toString();
  }
  function glyph(forKind) {
    const node = document.createElement("span");
    node.className = `buff-icon is-glyph${forKind ? ` is-${forKind}` : ""}`;
    node.setAttribute("aria-hidden", "true");
    return node;
  }
  function icon(name, { fallback = false } = {}) {
    const found = entry(name);
    if (!found) return fallback ? glyph(null) : null;
    const src = contentUrl(`assets/ui/bossrush/${found[0]}.webp`);
    if (!src) return glyph(found[1]);
    const picture = document.createElement("img");
    picture.className = `buff-icon is-${found[1]}`;
    picture.src = src;
    picture.alt = "";
    picture.width = 48;
    picture.height = 48;
    picture.decoding = "async";
    picture.loading = "lazy";
    picture.addEventListener("error", () => picture.replaceWith(glyph(found[1])), { once: true });
    return picture;
  }

  // The pop-up: one at a time, inside the open dialog when its buff is in one (a page-level box would sit under a
  // modal), placed under the buff (over it when there's no room below) and kept on screen.
  let box = null;
  let shownFor = null;
  let pinned = false;                                  // opened by a tap or click: stays until a tap elsewhere or Esc
  function tip(node, { title = "", text = "", note = "" } = {}) {
    if (!node || !(title || text || note)) return node;
    node.classList.add("has-buff-tip");
    node.dataset.buffTip = text || "";
    if (title) node.dataset.buffTipTitle = title;
    if (note) node.dataset.buffTipNote = note;
    if (!node.hasAttribute("tabindex")) node.tabIndex = 0;
    node.setAttribute("role", "button");
    node.setAttribute("aria-expanded", "false");
    return node;
  }
  function hide() {
    if (shownFor) shownFor.setAttribute("aria-expanded", "false");
    shownFor?.removeAttribute("aria-describedby");
    box?.remove();
    shownFor = null;
    pinned = false;
  }
  // The game's full texts in the page's language (public/i18n/<language>/buffs.json), loaded when the first pop-up opens
  let texts = null;
  function loadTexts() {
    const i18n = window.AniipediaI18n;
    if (!i18n?.useAreas || i18n.locale === "en") return;
    texts ||= i18n.useAreas("buffs").then(() => {
      if (!shownFor) return;
      fill(shownFor);
      place(shownFor);
    }, () => { texts = null; });
  }
  // "Name: text" (a read the app couldn't settle, "A or B", has a part for each) is put together from both halves
  function inLanguage(text) {
    const translate = (value) => window.AniipediaI18n?.translate(value) || value;
    const parts = [];
    for (const line of text.split("\n")) {
      const name = line.slice(0, Math.max(0, line.indexOf(": ")));
      if (Object.hasOwn(ICONS, name)) parts.push({ name, text: line.slice(name.length + 2) });
      else if (parts.length) parts.at(-1).text += `\n${line}`;
      else parts.push({ name: "", text: line });
    }
    return parts.map((part) => `${part.name ? `${translate(part.name)}: ` : ""}${translate(part.text)}`).join("\n");
  }
  function show(node) {
    if (shownFor === node) return;
    hide();
    if (!box) {
      box = document.createElement("div");
      box.className = "buff-tip";
      box.id = "buff-tip";
      box.setAttribute("role", "tooltip");
    }
    fill(node);
    (node.closest("dialog[open]") || document.body).append(box);
    shownFor = node;
    node.setAttribute("aria-expanded", "true");
    node.setAttribute("aria-describedby", box.id);
    place(node);
    loadTexts();
  }
  function fill(node) {
    const parts = [];
    const head = document.createElement("strong");
    head.className = "buff-tip-title";
    head.textContent = node.dataset.buffTipTitle || "";
    if (head.textContent) parts.push(head);
    for (const line of inLanguage(node.dataset.buffTip || "").split("\n")) {
      if (!line.trim()) continue;
      const p = document.createElement("p");
      p.textContent = line;
      parts.push(p);
    }
    if (node.dataset.buffTipNote) {
      const p = document.createElement("p");
      p.className = "buff-tip-note";
      p.textContent = node.dataset.buffTipNote;
      parts.push(p);
    }
    box.replaceChildren(...parts);
  }
  function place(node) {
    const gap = 6;
    const rect = node.getBoundingClientRect();
    const zoom = box.currentCSSZoom || 1;          // on big screens the box is drawn larger (site-chrome.css)
    const width = box.offsetWidth * zoom;
    const height = box.offsetHeight * zoom;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = rect.bottom + gap + height <= window.innerHeight - 8 || rect.top - gap - height < 8;
    box.style.left = `${Math.round(left / zoom)}px`;
    box.style.top = `${Math.round((below ? rect.bottom + gap : rect.top - gap - height) / zoom)}px`;
  }
  const target = (event) => (event.target instanceof Element ? event.target.closest(".has-buff-tip") : null);
  // a mouse or pen hovering shows it; touch has no hover (its tap is the click below)
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch" || pinned) return;
    const node = target(event);
    if (node) show(node);
  });
  document.addEventListener("pointerout", (event) => {
    if (event.pointerType === "touch" || pinned || !shownFor) return;
    const node = target(event);
    if (node === shownFor && !node.contains(event.relatedTarget)) hide();
  });
  // a tap or click on a buff opens (or closes) its pop-up and does nothing else (a board row under it doesn't open);
  // anywhere else closes it
  document.addEventListener("click", (event) => {
    const node = target(event);
    if (!node) { if (shownFor) hide(); return; }
    event.preventDefault();
    event.stopPropagation();
    if (shownFor === node && pinned) { hide(); return; }
    show(node);
    pinned = true;
  }, true);
  document.addEventListener("focusin", (event) => { const node = target(event); if (node && !pinned) show(node); });
  document.addEventListener("focusout", (event) => { if (!pinned && target(event) === shownFor) hide(); });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && shownFor) {
      const inDialog = shownFor.closest("dialog[open]");
      hide();
      if (inDialog) event.preventDefault();          // the first Esc closes the pop-up, not the run viewer
      return;
    }
    const node = (event.key === "Enter" || event.key === " ") ? target(event) : null;
    if (!node) return;
    event.preventDefault();
    event.stopPropagation();
    if (shownFor === node && pinned) { hide(); return; }
    show(node);
    pinned = true;
  }, true);
  window.addEventListener("scroll", () => { if (shownFor) hide(); }, true);
  window.addEventListener("resize", () => { if (shownFor) hide(); });
  // A buff as the site shows it: its icon, then its name (and level), with the pop-up: the name and what kind of buff
  // it is, the game's full text (desc), then a line on where it came from (note). options.kind: the kind when the
  // caller knows it (a week's effect or mechanic), else the table's; options.className: the element's class.
  function label(name, { level = null, kind: known = null, id = null, desc = "", note = "", className = "buff-label" } = {}) {
    const node = document.createElement("span");
    node.className = className;
    const own = ownWord(name, id);
    const shown = `${own || name}${Number.isInteger(level) ? ` Lv ${level}` : ""}`;
    const text = document.createElement("span");
    text.className = "buff-label-name";
    text.textContent = shown;
    if (own) text.setAttribute("data-i18n-skip", "");
    node.append(icon(name, { fallback: true }), text);
    const forKind = known || kind(name);
    return tip(node, { title: [shown, KIND_LABELS[forKind]].filter(Boolean).join(" · "), text: desc, note });
  }
  // A run's buffs in two lists, never in one (the owner, 1 Jan): the Season Buffs (Joint Defense, Coordinated Offensive; season
  // stars), which always apply, and the Blessing the team picked (Elemental Concerto ...; the game's "Special Offering")
  function groups(buffs) {
    const season = buffs.filter((buff) => kind(buff.name) === "season");
    const blessings = buffs.filter((buff) => !season.includes(buff));
    return [
      { id: "season", label: "Season Buffs", note: "Season Buffs are active by default. In co-op, the team leader’s Season Buffs will apply.", buffs: season },
      { id: "picked", label: blessings.length > 1 ? "Blessings" : "Blessing", note: "Picked by the team on the Party screen.", buffs: blessings },
    ].filter((group) => group.buffs.length);
  }

  window.AniilogsBuffs = Object.freeze({ icon, kind, tip, label, groups, KIND_LABELS });
})();
