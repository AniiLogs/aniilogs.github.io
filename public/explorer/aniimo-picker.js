// Type-to-filter for the site's dropdowns (Aniimo, held items, skills, Star Up, saved teams, 1v1 settings). It wraps an existing
// <select>, which stays the source of truth: picking an entry sets the select's value and fires its
// "change" event, so the code that built the select keeps working unchanged.
// Each option can carry extra words in data-search (element names, Aniilog number); every word typed
// has to appear somewhere in the option's text, its group or those extra words ("fulm", "lightning"), and a
// "#45" word matches the number 45 (also written #045). Matches are highlighted in the list. "wind; fire" lists what
// matches either one (/multi-search.js).
// An option can also carry named keywords in data-keywords, a JSON list of [kind, name] or [kind, name, English] (the Team
// Builder's skills, traits and the effects they apply): typed words match those names too, and the matching
// ones are shown under the option ("Skill · Star Glide") so it's clear why it's in the list.
// An option with data-aniimo-link (an Aniimo's form id) shows a link to that Aniimo's page beside its name.
(() => {
  let nextId = 0;
  // the site's language arrived after a box was filled (localization.js): show the choice in it. One listener for all
  // boxes, which holds none of those that have gone from the page.
  const boxes = new Set();
  window.addEventListener("aniilogs:i18nready", () => {
    for (const held of boxes) {
      const wrap = held.deref();
      if (wrap) wrap.pickerLanguageChanged();
      else boxes.delete(held);
    }
  });

  const fold = (value) => window.AniilogsSearch.plain(value).normalize("NFD").replace(/[̀-ͯ]/gu, "").toLowerCase();

  function entriesOf(select) {
    const rows = [];
    for (const child of select.children) {
      if (child.tagName === "OPTGROUP") {
        for (const option of child.children) rows.push({ option, group: child.label });
      } else if (child.tagName === "OPTION") {
        rows.push({ option: child, group: "" });
      }
    }
    return rows.map((row) => {
      const own = fold(`${row.option.textContent} ${row.group} ${row.option.dataset.search || ""}`);
      const numbers = new Set((own.match(/\d+/gu) || []).map((digits) => String(Number(digits))));
      let keywords = [];
      try { keywords = JSON.parse(row.option.dataset.keywords || "[]"); } catch { keywords = []; }
      keywords = keywords.filter((pair) => Array.isArray(pair) && pair[1])
        .map(([kind, name, alias]) => ({ kind: String(kind || ""), name: String(name), folded: fold(alias ? `${name} ${alias}` : name) }));
      const haystack = [own, ...keywords.map((keyword) => keyword.folded)].join(" ");
      return { ...row, own, haystack, numbers, keywords };
    });
  }

  const matches = (entry, word) => (/^#\d+$/u.test(word) ? entry.numbers.has(String(Number(word.slice(1))))
    : entry.haystack.includes(word.replace(/^#/u, "")));

  // The option's text with every typed word marked, as DOM nodes (no HTML parsing of game text).
  function highlighted(text, words) {
    // One sign each, but a Thai tone mark and the vowel beside it together: fold() puts those two in one order.
    const chars = String(text).match(/[\u0e48-\u0e4b]\u0e33|\u0e4d[\u0e48-\u0e4b]|[^]/gu) || [];
    const folded = chars.map((char) => fold(char));
    const flat = folded.join("");
    // Index in `flat` -> index in `chars`.
    const owner = [];
    folded.forEach((part, index) => { for (let step = 0; step < part.length; step += 1) owner.push(index); });
    const marked = new Array(chars.length).fill(false);
    for (const word of words.map((value) => value.replace(/^#/u, "")).filter(Boolean)) {
      let at = flat.indexOf(word);
      while (at >= 0) {
        for (let index = at; index < at + word.length; index += 1) marked[owner[index]] = true;
        at = flat.indexOf(word, at + word.length);
      }
    }
    const nodes = [];
    let run = "";
    let runMarked = false;
    const flush = () => {
      if (!run) return;
      if (runMarked) {
        const mark = document.createElement("mark");
        mark.textContent = run;
        nodes.push(mark);
      } else {
        nodes.push(document.createTextNode(run));
      }
      run = "";
    };
    chars.forEach((char, index) => {
      if (marked[index] !== runMarked) { flush(); runMarked = marked[index]; }
      run += char;
    });
    flush();
    return nodes;
  }

  // The keywords that explain a match: those holding a typed word the option's own text doesn't have.
  // Names holding more of the words come first; at most two are shown, then "+N more".
  function keywordHints(entry, words) {
    const missing = words.map((word) => word.replace(/^#/u, "")).filter((word) => word && !entry.own.includes(word));
    if (!missing.length || !entry.keywords.length) return null;
    const hits = entry.keywords
      .map((keyword) => ({ keyword, count: missing.filter((word) => keyword.folded.includes(word)).length }))
      .filter((hit) => hit.count)
      .sort((left, right) => right.count - left.count);
    if (!hits.length) return null;
    const hint = document.createElement("span");
    hint.className = "aniimo-picker-hint";
    hits.slice(0, 2).forEach(({ keyword }, index) => {
      if (index) hint.append(", ");
      const kind = document.createElement("span");
      kind.className = "aniimo-picker-hint-kind";
      kind.textContent = `${keyword.kind} · `;
      hint.append(kind, ...highlighted(keyword.name, missing));
    });
    if (hits.length > 2) hint.append(` +${hits.length - 2} more`);
    return hint;
  }

  // Returns { wrap, input, list, close }, or null when the select is missing or already enhanced.
  // rename: { label, applies(option), onRename(value, name) } adds a small link-style action on the right of each
  // row it applies to (the Team Builder's saved teams). It edits that row's name in place: Enter or clicking away
  // saves (onRename), Esc cancels. Clicking the name itself still picks it.
  function enhance(select, { placeholder = "Type to filter", emptyText = "No matches", rename = null } = {}) {
    if (!select || select.dataset.pickerEnhanced) return null;
    select.dataset.pickerEnhanced = "true";
    const id = `aniimo-picker-${nextId += 1}`;
    const wrap = document.createElement("div");
    wrap.className = "aniimo-picker";
    const input = document.createElement("input");
    input.type = "text";
    input.className = `${select.className} aniimo-picker-input`.trim();
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", `${id}-list`);
    input.setAttribute("aria-label", select.getAttribute("aria-label") || "Aniimo");
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = placeholder;
    const list = document.createElement("ul");
    list.className = "aniimo-picker-list";
    list.id = `${id}-list`;
    list.setAttribute("role", "listbox");
    list.hidden = true;

    // Empties the text box (the chosen entry stays until another is picked).
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "aniimo-picker-clear";
    clear.tabIndex = -1;
    clear.setAttribute("aria-label", "Clear the search");
    clear.textContent = "×";
    clear.hidden = true;

    // In the page already: the picker takes the select's place. Otherwise the caller adds `wrap`.
    if (select.parentNode) select.parentNode.insertBefore(wrap, select);
    wrap.append(input, clear, list, select);
    select.classList.add("aniimo-picker-native");
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");

    let entries = entriesOf(select);
    let shown = [];
    let active = -1;
    // While a row's name is being edited the list stays open though the box loses focus.
    let editing = false;
    let editor = null;
    // A click elsewhere in the list while editing saves the edit (as clicking away does) instead of picking.
    const endEdit = () => { if (editing && editor) editor.blur(); };
    // the box shows the choice in the site's language (an option's text may still be the English: localization.js)
    const selectedText = () => {
      const text = select.selectedOptions[0]?.textContent || "";
      return window.AniipediaI18n?.translate(text) ?? text;
    };
    const showClear = () => { clear.hidden = !input.value || input.disabled; };
    const showSelected = () => { input.value = select.value ? selectedText() : ""; showClear(); };

    // The list is fixed to the window so a scrolling sidebar can't clip it: under the box, or above it
    // when there's more room there. While open it sits in <body>: a panel with CSS containment (the Team
    // Builder's map-panel has contain: layout paint) would otherwise offset the fixed list and cut it off.
    function place() {
      if (list.hidden) return;
      if (!input.isConnected) { close(); return; }
      const box = input.getBoundingClientRect();
      const zoom = list.currentCSSZoom || 1;       // on big screens the list is drawn larger (site-chrome.css)
      const px = (value) => `${Math.round(value / zoom)}px`;
      // Narrow boxes (a 1v1 hit-strength cell) still get a readable list, kept inside the window.
      const width = Math.min(Math.max(box.width, 160 * zoom), window.innerWidth - 16);
      const left = Math.max(8, Math.min(box.left, window.innerWidth - width - 8));
      const below = window.innerHeight - box.bottom - 8;
      const above = box.top - 8;
      const up = below < 200 && above > below;
      const height = Math.max(120, Math.min(320 * zoom, (up ? above : below) - 4));
      Object.assign(list.style, {
        left: px(left),
        width: px(width),
        maxHeight: px(height),
        top: up ? "" : px(box.bottom + 4),
        bottom: up ? px(window.innerHeight - box.top + 4) : "",
      });
    }
    const onMove = () => place();
    // Phones: the on-screen keyboard shrinks the visual viewport; keep the list beside the box.
    const viewport = window.visualViewport;

    function close() {
      editing = false;
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
      viewport?.removeEventListener("resize", onMove);
      viewport?.removeEventListener("scroll", onMove);
      list.hidden = true;
      if (list.parentNode !== wrap) wrap.insertBefore(list, select);
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      active = -1;
    }

    function setActive(index) {
      const items = list.querySelectorAll("[role=option]");
      items.forEach((item, position) => item.classList.toggle("is-active", position === index));
      active = index;
      const item = items[index];
      if (item) {
        input.setAttribute("aria-activedescendant", item.id);
        item.scrollIntoView({ block: "nearest" });
      } else {
        input.removeAttribute("aria-activedescendant");
      }
    }

    function render(query) {
      const searches = window.AniilogsSearch.parts(fold(query)).map((part) => part.split(/\s+/u).filter(Boolean));
      // each entry listed -> the words it matched, for the marks and the hints: those of the searches it answers
      const matched = new Map();
      for (const entry of entries) {
        const hits = searches.filter((words) => words.every((word) => matches(entry, word)));
        if (hits.length || !searches.length) matched.set(entry, hits.flat());
      }
      shown = [...matched.keys()];
      list.textContent = "";
      let group = null;
      shown.forEach((entry, index) => {
        if (entry.group && entry.group !== group) {
          group = entry.group;
          const header = document.createElement("li");
          header.className = "aniimo-picker-group";
          header.setAttribute("role", "presentation");
          header.textContent = group;
          list.append(header);
        }
        const item = document.createElement("li");
        item.id = `${id}-option-${index}`;
        item.className = "aniimo-picker-option";
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", String(entry.option.selected && entry.option.value === select.value));
        const words = matched.get(entry);
        const hint = keywordHints(entry, words);
        if (hint) {
          const name = document.createElement("span");
          name.className = "aniimo-picker-name";
          name.append(...highlighted(entry.option.textContent, words));
          item.append(name, hint);
        } else {
          item.append(...highlighted(entry.option.textContent, words));
        }
        // An Aniimo option (data-aniimo-link: its form id) also gets the "take me there" link (/aniimo-link.js);
        // the link keeps its clicks, so it opens the Aniimo's page without picking it.
        const link = entry.option.dataset.aniimoLink && window.AniilogsAniimoLink?.create(entry.option.dataset.aniimoLink, entry.option.textContent);
        if (link) item.prepend(link);
        if (entry.option.disabled) {
          item.classList.add("is-disabled");
          item.setAttribute("aria-disabled", "true");
        }
        if (rename && rename.applies?.(entry.option) !== false) {
          const action = document.createElement("button");
          action.type = "button";
          action.tabIndex = -1;
          action.className = "aniimo-picker-row-action";
          action.textContent = rename.label || "Rename";
          action.setAttribute("aria-label", `${rename.label || "Rename"} ${entry.option.textContent}`);
          action.addEventListener("mousedown", (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (editing) { endEdit(); return; }
            editRow(item, entry);
          });
          item.classList.add("has-row-action");
          item.append(action);
        }
        // mousedown runs before the input's blur, so the pick isn't lost when the list closes.
        item.addEventListener("mousedown", (event) => {
          if (item.classList.contains("is-editing")) return;
          event.preventDefault();
          if (editing) { endEdit(); return; }
          choose(index);
        });
        list.append(item);
      });
      if (!shown.length) {
        const empty = document.createElement("li");
        empty.className = "aniimo-picker-empty";
        empty.setAttribute("role", "presentation");
        empty.textContent = emptyText;
        list.append(empty);
      }
      if (list.hidden) {
        document.body.append(list);
        window.addEventListener("scroll", onMove, true);
        window.addEventListener("resize", onMove);
        viewport?.addEventListener("resize", onMove);
        viewport?.addEventListener("scroll", onMove);
      }
      list.hidden = false;
      place();
      input.setAttribute("aria-expanded", "true");
      setActive(shown.findIndex((entry) => !entry.option.disabled));
    }

    // The row becomes a text box with the name; Enter or clicking away saves, Esc cancels.
    function editRow(item, entry) {
      editing = true;
      const box = document.createElement("input");
      editor = box;
      box.type = "text";
      box.className = "aniimo-picker-row-edit";
      box.value = entry.option.textContent;
      box.maxLength = 80;
      box.setAttribute("aria-label", `New name for ${entry.option.textContent}`);
      item.classList.add("is-editing");
      item.textContent = "";
      item.append(editor);
      let done = false;
      const finish = (save) => {
        if (done) return;
        done = true;
        const name = box.value;
        editor = null;
        close();
        showSelected();
        if (save && name.trim() && name.trim() !== entry.option.textContent) rename.onRename(entry.option.value, name);
      };
      box.addEventListener("keydown", (event) => {
        event.stopPropagation();
        if (event.key === "Enter") { event.preventDefault(); finish(true); }
        else if (event.key === "Escape") { event.preventDefault(); finish(false); }
      });
      box.addEventListener("blur", () => finish(true));
      box.focus();
      box.select();
    }

    function choose(index) {
      const entry = shown[index];
      if (!entry || entry.option.disabled) return;
      close();
      if (entry.option.value === select.value && entry.option.selected) {
        showSelected();
        return;
      }
      entry.option.selected = true;
      select.value = entry.option.value;
      showSelected();
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }

    input.addEventListener("focus", () => { input.select(); render(""); });
    input.addEventListener("input", () => { showClear(); render(input.value); });
    // mousedown so the box keeps focus (and the list stays open) while the text is cleared.
    clear.addEventListener("mousedown", (event) => {
      event.preventDefault();
      input.value = "";
      showClear();
      if (document.activeElement !== input) input.focus();
      render("");
    });
    input.addEventListener("blur", () => { if (editing) return; close(); showSelected(); });
    input.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (list.hidden) render("");
        else if (shown.length) setActive((active + (event.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length);
      } else if (event.key === "Enter") {
        if (!list.hidden && active >= 0) { event.preventDefault(); choose(active); }
      } else if (event.key === "Escape") {
        if (!list.hidden) { event.preventDefault(); close(); showSelected(); }
      }
    });
    showSelected();
    wrap.pickerLanguageChanged = () => { if (list.hidden && document.activeElement !== input) showSelected(); };
    boxes.add(new WeakRef(wrap));
    // refresh(): re-read the select after its options or value changed in code (the "change" event isn't
    // fired for those), so the list and the box match it again.
    function refresh() {
      entries = entriesOf(select);
      if (!list.hidden) render(input.value);
      else showSelected();
    }
    return { wrap, input, list, close, refresh };
  }

  // makeCombobox(select, { placeholder, emptyText }) is the same call under the name other pages use.
  window.AniilogsPicker = Object.freeze({ enhance, makeCombobox: enhance });
})();
