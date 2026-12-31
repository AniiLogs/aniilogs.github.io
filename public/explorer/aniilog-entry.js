// An Aniimo's page in the AniiLogs. From top to bottom: the line of all Aniimo, the Aniimo's own bar (picture, name,
// labels, forms, buttons: the same on every tab), the tabs, and what the open tab holds. On the Overview the Aniimo
// stands large between its two charts. On a phone the line sits in the bar and a slim line stays on top.
// app.js calls AniilogsEntry.render(entry, api) and passes its data helpers and the contents it draws itself in `api`
// (aniilogPageApi); AniilogsEntry.leave() removes what stands outside the page.
(() => {
  "use strict";

  const Parts = window.AniilogsParts;
  const { el, button, svg, icon, statIcon, tooltip, slide } = Parts;

  const TABS = Object.freeze([
    { id: "overview", name: "Overview", left: ["evolution"], right: ["profile"], phone: ["stats", "matchups", "evolution", "profile"] },
    { id: "skills", name: "Skills", left: ["skills"], right: ["ultimate", "traits", "exploration"], phone: ["skills", "ultimate", "traits", "exploration"] },
    { id: "build", name: "Build", left: ["growth", "held"], right: ["partners", "resonance"], phone: ["held", "partners", "growth", "resonance"] },
    { id: "habitat", name: "Habitat & research", left: ["where", "bosses", "topics", "rewards"], right: ["odds", "stories"], phone: ["where", "odds", "bosses", "topics", "stories", "rewards"], even: true },
    { id: "developer", name: "Developer", left: ["developer"], right: [], phone: ["developer"], gated: true },
  ]);
  const TAB_IDS = Object.freeze(TABS.map((tab) => tab.id));

  let api = null;
  let shown = null;          // the page that stands: { entry, record, draw() }
  const chosenSkill = {};    // entry id -> { id, upgraded }

  const text = (words, uid) => api.gameTextNode(el("span"), words, uid);
  // names that are already in the page's language, or have none
  function asIs(node) { node.dataset.i18nSkip = ""; return node; }
  const toTop = (entry) => `${api.translate(entry.name)}: ${api.translate("Back to top")}`;
  const tabsFor = () => TABS.filter((tab) => !tab.gated || api.developerMode());
  const openTab = () => (tabsFor().some((tab) => tab.id === api.tab()) ? api.tab() : "overview");

  function aniimoLink(className, entry, ...kids) {
    const node = Parts.linkTo(el("a", className, ...kids), () => api.open(entry.id));
    node.href = api.href(entry.form_id);
    return node;
  }
  function backLink(...words) {
    const node = Parts.linkTo(el("a", "ab-back", ...words), () => api.back());
    node.href = api.listHref();
    node.setAttribute("aria-label", "All Aniimo");
    return node;
  }
  function portrait(entry, className = "", lazy = false) {
    const image = api.makeIcon(className || "ab-face", entry.icon);
    image.loading = lazy ? "lazy" : "eager";
    image.alt = "";
    return image;
  }
  const picture = (entry, className, size = "large") => Parts.artImage(entry.form_id, entry.icon, { size, className, plain: api.isGated(entry) });
  const elementsOf = (entry) => (entry.elements || []).filter((element) => element?.name);
  function tint(node, entry) {
    const [first, second] = elementsOf(entry).map((element) => Parts.iconColor(element.name));
    node.style.setProperty("--el", first || "var(--accent)");
    node.style.setProperty("--el2", second || first || "var(--accent)");
    return node;
  }
  const kinds = (entry) => el("span", "ab-kinds", ...elementsOf(entry).map((element) => icon(element.name)));
  const fullName = (entry) => [entry.name, entry.form_label].filter(Boolean).map((words) => api.translate(words)).join(", ");

  // ---- Cards

  function card(name, title, aside, ...body) {
    const section = el("section", `afp-panel ae-card ae-card--${name}`);
    section.dataset.card = name;
    const header = el("header", "", title instanceof Node ? title : el("h3", "", title));
    if (aside) header.append(el("div", "afp-aside", ...[aside].flat()));
    section.append(header);
    const contents = body.filter(Boolean);
    if (contents.length) section.append(el("div", "afp-body", ...contents));
    return section;
  }
  const bodyOf = (section) => section.querySelector(".afp-body");

  // ---- The Aniimo's labels: role | elements | what else it does in Homeland, each with the game's own explanation.
  // A type counts in Homeland with the same level, so only the other abilities get a label of their own.
  function chip(className, kind, name, level, tip) {
    const node = el("span", `catalog-tag ae-chip ${className}`, icon(kind), el("span", "ae-chip-name", name, level ? el("b", "", String(level)) : null));
    node.style.setProperty("--catalog-tag-color", Parts.iconColor(kind));
    return tooltip(node, tip);
  }
  function tags(entry) {
    const row = el("div", "catalog-tags ae-tags");
    const group = (chips) => { if (chips.length) row.append(el("span", "ae-taggroup", ...chips)); };
    if (entry.role) group([chip("catalog-role-tag", entry.role, asIs(el("span", "", api.roleName(entry))), "", Parts.roleTip(entry))]);
    const elements = elementsOf(entry);
    const home = (entry.homeland || []).filter((ability) => ability?.name);
    group(elements.map((element) => chip("catalog-element-tag", element.name, api.elementLabel(element), element.level, home.length ? Parts.homelandTip(entry) : elementTip(entry))));
    const own = new Set(elements.map((element) => Parts.iconKey(element.name)));
    group(home.filter((ability) => !own.has(Parts.iconKey(ability.name)))
      .map((ability) => chip("catalog-homeland-tag", ability.name, api.homelandLabel(ability), ability.level, Parts.homelandTip(entry))));
    if (home.length) {
      const about = homelandInfo();
      const last = row.lastElementChild.lastElementChild;   // the sign stays with the last label
      const together = el("span", "ae-home");
      last.replaceWith(together);
      together.append(last, about);
    }
    return row;
  }
  // The "i" at the Homeland labels: the page's own tooltip with app.js's paragraphs.
  function homelandInfo() {
    const source = api.homelandInfo();
    const sign = button("catalog-section-info-button ae-homeland-info", asIs(el("span", "", "i")));
    sign.setAttribute("aria-label", source.querySelector("summary").getAttribute("aria-label"));
    return tooltip(sign, (box) => {
      box.classList.add("is-long");
      box.append(...source.querySelector(".catalog-section-info-tooltip").cloneNode(true).childNodes);
    });
  }
  const elementTip = (entry) => (box) => box.append(...elementsOf(entry).map((element) => Parts.pill(element.name, api.elementLabel(element), element.level ? ` ${element.level}` : "")));

  // ---- The Aniimo's bar

  function title(entry) {
    const name = el("h2", "ae-name", text(entry.name, entry.localization_uids?.name));
    name.tabIndex = -1;
    const badge = api.badge(entry.availability, entry.availability_note);
    if (badge) name.append(" ", badge);
    return el("div", "ae-title", el("p", "ae-number", api.numberLabel(entry), " - ", el("span", "", entry.form_label || "Basic Form")), name);
  }

  // The forms in one row, the Basic Form first and Prismana last; where they don't all fit, the row slides.
  function formsRow(entry) {
    const forms = Parts.inFormOrder(api.familyOf(entry));
    if (forms.length < 2) return null;
    const line = el("nav", "afp-forms", ...forms.map((form) => {
      const link = aniimoLink("afp-form", form, portrait(form, "afp-form-icon"), el("span", "", Parts.formName(form)));
      const badge = api.badge(form.availability, form.availability_note);
      if (badge) link.append(" ", badge);
      if (form.id === entry.id) link.setAttribute("aria-current", "page");
      return link;
    }));
    line.setAttribute("aria-label", "Forms");
    const box = el("div", "ae-formsbox", line);
    const row = slide(box, line, "x");
    box.showCurrent = () => row.show(line.querySelector("[aria-current]"));
    requestAnimationFrame(box.showCurrent);
    return box;
  }
  // The forms stand beside the labels while they have room there (all of them, or 300 px), else in a line of their own.
  function placeForms(node, forms) {
    let known = "";
    const place = () => {
      const now = `${node.clientWidth}|${node.querySelector(".ae-who").textContent}|${node.querySelector(".ae-actions")?.offsetWidth}`;
      if (now === known || !node.clientWidth) return;
      known = now;
      node.classList.remove("is-two");
      const line = forms?.querySelector(".afp-forms");
      const tight = line && forms.clientWidth < Math.min(300, line.scrollWidth);
      node.classList.toggle("is-two", node.clientWidth <= 1250 || Boolean(tight));
      forms?.showCurrent();
    };
    const watch = new ResizeObserver(place);
    for (const part of [node, node.querySelector(".ae-who")]) watch.observe(part);
  }

  function actions(entry, modelButton) {
    const row = el("div", "ae-actions");
    if (entry.map_ids?.length) {
      const locate = button("catalog-locate-button", "Locate on Map");
      locate.addEventListener("click", () => api.locate(entry));
      row.append(locate);
    }
    if (modelButton) row.append(modelButton);
    return row;
  }

  // ---- All Aniimo in one line on top: slides with the wheel, by dragging, with the buttons at its ends or its bar.
  // A "+3" on a portrait says it has three more forms; they open below it. The search opens the list itself.
  function allAniimo(entry, phone) {
    const cards = api.cards();
    const at = Math.max(0, cards.findIndex((one) => one.own.includes(entry)));
    const bar = el("nav", "ab-strip ab-bar", backLink("‹", el("span", "", phone ? "All" : "All Aniimo")));
    bar.setAttribute("aria-label", "All Aniimo");
    const line = el("div", "ab-line");
    const walk = el("div", "ab-walk", line);
    let area = "";
    const ones = cards.map((one, index) => {
      const current = index === at;
      const face = current ? entry : one.face;
      const link = aniimoLink("ab-one", face, portrait(face, "ab-face", Math.abs(index - at) > 30), current && !phone ? el("strong", "", text(face.name, face.localization_uids?.name)) : null);
      link.card = one;
      const more = one.forms.length - 1;
      link.setAttribute("aria-label", api.translate(face.name) + (more > 0 ? `, ${api.format("{count, plural, one {# more form} other {# more forms}}", { count: more })}` : ""));
      if (current) link.setAttribute("aria-current", "page");
      else if (more > 0) link.append(asIs(el("small", "ab-more", `+${more}`)));
      const label = api.areaLabel(one.face);
      if (label !== area) {
        if (area) line.append(el("span", "ab-area", label));
        area = label;
      }
      line.append(link);
      return link;
    });
    const row = slide(walk, line, "x", { both: !phone, notch: 4, items: ".ab-one", noun: "Aniimo" });
    // One Tab stop for the whole line; the arrow keys walk along it.
    const stopAt = (link) => { for (const one of ones) one.tabIndex = one === link ? 0 : -1; };
    stopAt(ones[at]);
    line.addEventListener("focusin", (event) => { const link = event.target.closest(".ab-one"); if (link) stopAt(link); });
    line.addEventListener("keydown", (event) => {
      const now = ones.indexOf(event.target.closest(".ab-one"));
      const to = { ArrowRight: now + 1, ArrowLeft: now - 1, Home: 0, End: ones.length - 1 }[event.key];
      if (now < 0 || to === undefined) return;
      event.preventDefault();
      const next = ones[Math.max(0, Math.min(ones.length - 1, to))];
      next.focus({ preventScroll: true });
      row.show(next);
    });
    requestAnimationFrame(() => row.show(ones[at], true));
    bar.append(walk);
    if (!phone) bar.append(...searchBox(cards, entry), peekBox(bar, walk, line, row, entry));
    return bar;
  }

  // One Aniimo's forms under its portrait in the line, each to choose.
  function peekBox(bar, walk, line, row, entry) {
    const peek = el("div", "ab-peek");
    peek.hidden = true;
    let timer = 0;
    let of = null;
    const later = (what, delay) => { clearTimeout(timer); timer = setTimeout(what, delay); };
    const hide = () => { peek.hidden = true; of = null; };
    const show = (link) => {
      if (!link.isConnected || (of === link && !peek.hidden)) return;
      of = link;
      const { face, forms } = link.card;
      const about = el("small", "", face.aniilog_number ? asIs(el("span", "", face.aniilog_number)) : null, face.aniilog_number && face.role ? " · " : null, face.role ? asIs(el("span", "", api.roleName(face))) : null);
      peek.replaceChildren(el("p", "ab-head", el("strong", "", text(face.name, face.localization_uids?.name)), about, forms.length > 1 ? null : kinds(face)));
      if (forms.length > 1) {
        peek.append(el("div", "ab-forms", ...forms.map((form) => {
          const link = tint(aniimoLink("ab-form", form, portrait(form), el("span", "", Parts.formName(form)), kinds(form)), form);
          if (form.id === entry.id) link.setAttribute("aria-current", "page");
          return link;
        })));
      }
      peek.hidden = false;
      const zoom = Parts.zoomOf(bar);
      const rect = link.getBoundingClientRect();
      const outer = bar.getBoundingClientRect();
      const middle = (rect.left + rect.width / 2 - outer.left) / zoom;
      const left = Math.max(10, Math.min(outer.width / zoom - peek.offsetWidth - 10, middle - peek.offsetWidth / 2));
      peek.style.left = `${left}px`;
      peek.style.setProperty("--tip", `${middle - left}px`);
    };
    line.addEventListener("pointerover", (event) => {
      const link = event.target.closest(".ab-one");
      if (event.pointerType !== "mouse" || !link || walk.classList.contains("is-dragged")) return;
      later(() => show(link), peek.hidden ? 130 : 50);
    });
    line.addEventListener("pointerleave", () => later(hide, 220));
    peek.addEventListener("pointerenter", () => clearTimeout(timer));
    peek.addEventListener("pointerleave", () => later(hide, 220));
    line.addEventListener("scroll", () => { if (!peek.hidden) hide(); }, { passive: true });
    line.addEventListener("pointerdown", () => { clearTimeout(timer); hide(); });
    line.addEventListener("focusin", (event) => {
      const link = event.target.closest(".ab-one");
      if (quietly || !link?.matches(":focus-visible")) return;
      row.show(link);
      later(() => show(link), 60);
    });
    line.addEventListener("focusout", (event) => { if (!peek.contains(event.relatedTarget)) later(hide, 100); });
    line.addEventListener("keydown", (event) => {
      if (event.key === "Escape") hide();
      const link = event.target.closest(".ab-one");
      if (event.key !== "ArrowDown" || !link) return;
      event.preventDefault();
      clearTimeout(timer);
      show(link);
      peek.querySelector("a")?.focus();
    });
    peek.addEventListener("focusout", (event) => { if (!peek.contains(event.relatedTarget)) later(hide, 100); });
    peek.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { focusQuietly(of); hide(); }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const forms = [...peek.querySelectorAll("a")];
      const next = forms.indexOf(document.activeElement) + (event.key === "ArrowDown" ? 1 : -1);
      if (next < 0) focusQuietly(of);
      else forms[next]?.focus();
    });
    return peek;
  }

  // The search beside the line: the list itself, with every form.
  function searchBox(cards, entry) {
    const input = el("input", "catalog-search");
    input.type = "search";
    input.placeholder = "Search all Aniimo";
    input.setAttribute("aria-label", "Search all Aniimo");
    input.autocomplete = "off";
    const search = el("label", "ab-search", input);
    const none = el("p", "ab-none", "No Aniimo match.");
    const rows = el("div", "ab-rows");
    rows.id = "aniilogFound";
    rows.setAttribute("role", "listbox");
    rows.setAttribute("aria-label", "All Aniimo");
    for (const [name, value] of [["role", "combobox"], ["aria-autocomplete", "list"], ["aria-expanded", "false"], ["aria-controls", rows.id]]) input.setAttribute(name, value);
    const found = el("div", "ab-found", none, rows);
    found.hidden = true;
    let hits = null;      // the forms that match, or null without a word
    let chosen = null;
    const rowOf = (one) => {
      const face = el("span", "ab-pic");
      const about = el("small");
      const open = aniimoLink("ab-open", one.face, face, el("span", "ab-name", el("strong", "", text(one.face.name, one.face.localization_uids?.name)), about));
      const marks = el("span", "ab-marks");
      const node = el("div", "ab-row", open, marks);
      node.card = one;
      node.id = `aniilogFound-${one.face.form_id}`;
      node.setAttribute("role", "option");
      node.setAttribute("aria-label", api.translate(one.face.name));
      node.setAttribute("aria-selected", "false");
      open.tabIndex = -1;   // the field keeps the focus: arrow keys choose, Enter opens
      node.turn = (form) => {
        if (node.shown === form) return;
        node.shown = form;
        face.replaceChildren(portrait(form, "", true));
        about.replaceChildren(kinds(form), form === one.face && one.number ? asIs(el("span", "", one.number)) : el("span", "", form === one.face ? api.areaLabel(form) : Parts.formName(form)));
        open.href = api.href(form.form_id);
        tint(node, form);
      };
      node.rest = () => node.turn((hits && one.own.find((form) => hits.has(form))) || one.face);
      if (one.forms.length > 1) {
        marks.append(...one.forms.map((form) => {
          const mark = tint(aniimoLink("ab-mark", form, portrait(form, "", true)), form);
          mark.form = form;
          mark.tabIndex = -1;
          mark.title = `${api.translate(form.form_label || "Basic Form")} · ${elementsOf(form).map((element) => api.translate(api.elementLabel(element))).join(", ")}`;
          mark.setAttribute("aria-label", fullName(form));
          mark.addEventListener("pointerenter", () => node.turn(form));
          mark.addEventListener("focus", () => node.turn(form));
          return mark;
        }));
        marks.addEventListener("pointerleave", () => node.rest());
      }
      open.addEventListener("click", (event) => {   // the form it shows, not always its first one
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        api.open(node.shown.id);
      }, true);
      if (one.own.includes(entry)) node.setAttribute("aria-current", "true");
      return node;
    };
    const choose = (node, scroll) => {
      chosen?.classList.remove("is-chosen");
      chosen?.setAttribute("aria-selected", "false");
      chosen = node || null;
      chosen?.classList.add("is-chosen");
      chosen?.setAttribute("aria-selected", "true");
      if (chosen) input.setAttribute("aria-activedescendant", chosen.id);
      else input.removeAttribute("aria-activedescendant");
      if (scroll) chosen?.scrollIntoView({ block: "nearest" });
    };
    const visible = () => [...rows.children].filter((node) => !node.hidden);
    // A name that is the word comes first, then one that begins with it, one with a word that does, one that has it
    // anywhere, and then everyone found by something else; among equals the list's order stays.
    const rank = (card, word) => Math.min(...[card.face.name, api.translate(card.face.name)].map((name) => {
      const said = api.withoutAccents(window.AniilogsSearch.plain(name).toLocaleLowerCase());
      if (said === word) return 0;
      if (said.startsWith(word)) return 1;
      if (said.split(/[\s-]+/u).some((part) => part.startsWith(word))) return 2;
      return said.includes(word) ? 3 : 4;
    }));
    let all = null;       // every row, in the list's order
    const look = () => {
      all ||= cards.map(rowOf);
      const word = input.value.trim();
      const low = api.withoutAccents(window.AniilogsSearch.plain(word).toLocaleLowerCase());
      rows.replaceChildren(...(word ? all.map((node) => [rank(node.card, low), node]).sort((a, b) => a[0] - b[0]).map((pair) => pair[1]) : all));
      hits = word ? new Set(api.search(word)) : null;
      for (const node of rows.children) {
        node.hidden = Boolean(hits) && !node.card.own.some((form) => hits.has(form));
        if (node.hidden) continue;
        node.rest();
        for (const mark of node.querySelectorAll(".ab-mark")) mark.classList.toggle("is-out", Boolean(hits) && !hits.has(mark.form));
      }
      const seen = visible();
      none.hidden = seen.length > 0;
      choose(word ? seen[0] : rows.querySelector("[aria-current]"));
      found.hidden = false;
      input.setAttribute("aria-expanded", "true");
      document.addEventListener("pointerdown", outside, true);
      if (word) found.scrollTop = 0;
      else if (chosen) found.scrollTop = chosen.offsetTop - found.clientHeight / 2;
    };
    const shut = () => {
      found.hidden = true;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      document.removeEventListener("pointerdown", outside, true);
    };
    input.addEventListener("focus", look);
    input.addEventListener("pointerdown", () => { if (found.hidden && document.activeElement === input) look(); });
    input.addEventListener("input", look);
    input.addEventListener("keydown", (event) => {
      if (event.isComposing || event.keyCode === 229) return;   // the keys of an input method: Enter only confirms its word
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const seen = visible();
        event.preventDefault();
        if (found.hidden) look();
        else choose(seen[Math.max(0, Math.min(seen.length - 1, seen.indexOf(chosen) + (event.key === "ArrowDown" ? 1 : -1)))], true);
      } else if (event.key === "Enter" && chosen && !found.hidden) {
        event.preventDefault();
        shut();
        goOnAt("name");
        api.open(chosen.shown.id);
      } else if (event.key === "Escape") {
        event.preventDefault();
        if (input.value) { input.value = ""; look(); } else shut();
      }
    });
    function outside(event) {
      if (!found.isConnected || (!found.contains(event.target) && !search.contains(event.target))) shut();
    }
    input.addEventListener("blur", (event) => { if (event.relatedTarget && !found.contains(event.relatedTarget)) shut(); });
    found.addEventListener("focusout", (event) => { if (event.relatedTarget && !found.contains(event.relatedTarget) && event.relatedTarget !== input) shut(); });
    return [search, found];
  }

  function band(entry, phone, modelButton) {
    const node = tint(el("header", "ae-stage ae-band"), entry);
    const bust = el("div", "ae-bust", picture(entry, "ae-art", phone ? "small" : "large"));
    const who = el("div", "ae-who", title(entry), tags(entry));
    const forms = formsRow(entry);
    if (phone) node.append(allAniimo(entry, true), el("div", "ae-bandrow", bust, who), ...(forms ? [forms] : []));
    else {
      node.append(bust, who, forms || el("span"), actions(entry, modelButton));
      placeForms(node, forms);
    }
    return node;
  }

  // ---- The stage (Overview)

  function figure(entry) {
    const big = el("b", "ae-big", text(entry.name, entry.localization_uids?.name));
    big.setAttribute("aria-hidden", "true");
    const image = picture(entry, "ae-art");
    image.alt = fullName(entry);
    const node = el("div", "ae-figure", big, el("i", "ae-floor"), image);
    // Names are of any length, and longer in some languages: as large as the room allows, its words under each other where that makes it larger.
    const fit = () => {
      const room = node.clientWidth * 0.94;
      if (!room) return;
      big.style.fontSize = "";
      big.classList.remove("is-stacked");
      const full = parseFloat(getComputedStyle(big).fontSize);
      const sizeNow = () => Math.min(1, room / Math.max(1, big.offsetWidth)) * full;
      let size = sizeNow();
      const words = big.textContent.trim().split(/\s+/u).length;
      if (words > 1 && words < 4) {
        big.classList.add("is-stacked");
        const stacked = Math.min(sizeNow(), (full * 1.35) / words);
        if (stacked > size) size = stacked;
        else big.classList.remove("is-stacked");
      }
      big.style.fontSize = `${Math.floor(size)}px`;
    };
    const watch = new ResizeObserver(fit);
    watch.observe(node);
    watch.observe(big);
    requestAnimationFrame(() => void Parts.playFilm(image, entry.form_id, entry.video));
    return node;
  }
  function onStage(section) {
    section.classList.remove("afp-panel");
    section.classList.add("ae-free");
    return section;
  }
  function stage(entry, phone, modelButton) {
    const node = tint(el("section", "ae-stage ae-overview"), entry);
    if (phone) node.append(figure(entry), actions(entry, modelButton));
    else node.append(el("div", "ae-left", onStage(stats(entry))), el("div", "ae-mid", figure(entry)), el("div", "ae-right", onStage(matchups(entry))));
    return node;
  }

  // ---- Base stats: a chart with the average of all Aniimo in it, or bars

  const RADAR = Object.freeze({ cx: 190, cy: 165, outer: 112, inner: 34, label: 138 });
  function statChart(entry, rows) {
    const { mean, top } = api.statAverages();
    const high = Math.ceil(top / 10) * 10 || 1;
    const radius = (value) => RADAR.inner + Math.min(1, value / high) * (RADAR.outer - RADAR.inner);
    const point = (index, distance) => {
      const angle = -Math.PI / 2 + (index * 2 * Math.PI) / rows.length;
      return [RADAR.cx + distance * Math.cos(angle), RADAR.cy + distance * Math.sin(angle)].map((value) => value.toFixed(1));
    };
    const shape = (className, distance) => svg("polygon", { class: className, points: rows.map((_, index) => point(index, distance(index)).join(",")).join(" ") });
    const chart = svg("svg", { viewBox: "40 8 300 314", role: "img", "aria-label": rows.map((row) => `${api.translate(row.display)} ${row.value}`).join(", ") });
    for (const share of [1, 0.75, 0.5, 0.25]) chart.append(shape("matchup-radar-ring", () => RADAR.inner + share * (RADAR.outer - RADAR.inner)));
    chart.append(shape("matchup-radar-ring matchup-radar-ring--even", (index) => radius(mean[rows[index].label] || 0)));
    rows.forEach((_, index) => {
      const [x1, y1] = point(index, RADAR.inner);
      const [x2, y2] = point(index, RADAR.outer);
      chart.append(svg("line", { x1, y1, x2, y2, class: "matchup-radar-spoke" }));
    });
    chart.append(shape("matchup-radar-shape", (index) => radius(Number(rows[index].value) || 0)));
    const names = el("div", "ae-statnames");   // the chart itself says them too (aria-label)
    names.setAttribute("aria-hidden", "true");
    rows.forEach((row, index) => {
      const [cx, cy] = point(index, radius(Number(row.value) || 0));
      const [x, y] = point(index, RADAR.label).map(Number);
      const tone = Number(row.value) > (mean[row.label] || 0) ? "less" : "even";   // above the average: the accent
      chart.append(svg("circle", { cx, cy, r: 4.5, class: `matchup-radar-dot matchup-tone-${tone}` }));
      const said = el("span", "ae-statname", el("span", "", statIcon(row.id), el("span", "", row.display)), el("b", `matchup-tone-${tone}`, String(row.value)));
      said.style.left = `${((x - 40) / 300) * 100}%`;
      said.style.top = `${((y + 1 - 8) / 314) * 100}%`;
      names.append(said);
    });
    return el("div", "matchup-radar ae-statchart", chart, names, portrait(entry, "afp-form-icon matchup-radar-head"));
  }

  // Two views of one thing. On a phone only the chosen one stands; on a wider page both lie in the same place, so the
  // stage keeps its height whichever is shown.
  function views(...nodes) {
    const box = el("div", "ae-views", ...nodes);
    const one = Parts.isPhone();
    box.pick = (chosen) => {
      for (const node of nodes) {
        const off = node !== chosen;
        node.hidden = one && off;
        node.inert = off;
        node.classList.toggle("is-away", !one && off);
      }
    };
    return box;
  }

  function stats(entry) {
    const rows = api.stats(entry);
    if (!rows.length) return card("stats", "Base stats", null, api.none("No stats are listed for this form."));
    const highest = Math.max(140, ...rows.map((row) => Number(row.value) || 0));
    const bars = el("div", "ae-stat-bars", ...rows.map((row) => {
      const label = el("span", "afp-stat-label", statIcon(row.id), el("span", "", row.display));
      const about = api.statExplanation(row);
      if (about) label.append(" ", api.info(about));
      const fill = el("i");
      fill.style.width = `${Math.min(100, (Number(row.value) / highest) * 100)}%`;
      return el("div", "afp-stat-row", label, el("span", "afp-stat-bar", fill), el("b", "", api.number(row.value, 0)));
    }));
    const average = el("p", "afp-matchups-note ae-average", el("i"), el("span", "", "average of all Aniimo"));
    const chart = el("div", "ae-stat-chart", statChart(entry, rows), average);
    const both = views(chart, bars);
    const show = (view) => both.pick(view === "bars" ? bars : chart);
    const switched = choice([["chart", "Chart"], ["bars", "Bars"]], api.choice("statView"), (view) => { api.setChoice("statView", view); show(view); }, "Stat view");
    show(api.choice("statView"));
    const total = el("span", "ae-total", el("b", "", api.number(api.statTotal(entry), 0)), " ", el("span", "", "in total"));
    return card("stats", "Base stats", [total, switched], both, el("p", "afp-growth-note afp-base-note", "Base stats, before personality, held items and other bonuses."));
  }

  // A small switch: [[id, name], ...]; picks without drawing the page again.
  function choice(options, value, onPick, label) {
    const group = el("div", "afp-segmented");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", label);
    const press = (picked) => { for (const node of group.children) node.setAttribute("aria-pressed", String(node.value === picked)); };
    for (const [id, name] of options) {
      const node = button("", name);
      node.value = id;
      node.addEventListener("click", () => { press(id); onPick(id); });
      group.append(node);
    }
    press(value);
    return group;
  }

  // ---- Damage it takes: the chart around its head, or the table with every form of the Aniimo. Which one, and PvE or
  // PvP, is kept (api.choice: in the account, or in the browser when signed out).

  function matchupChart(entry, table, defending, mode) {
    const Matchups = window.AniilogsMatchups;
    const row = Matchups.row(table, defending, mode);
    const box = Matchups.renderRadar(row, { mode, color: table[defending[0]]?.color, image: portrait(entry, "afp-form-icon") });
    const chart = box.querySelector("svg");
    const [left, top, width, height] = [14, 4, 338, 308];   // without the empty rim: larger in the same room
    chart.setAttribute("viewBox", [left, top, width, height].join(" "));
    const head = box.querySelector(".matchup-radar-head");
    Object.assign(head.style, { left: `${((190 - left) / width) * 100}%`, top: `${((165 - top) / height) * 100}%`, width: "15.7%" });
    // the elements by their icons; the name's own width decides where its icon stands, in every language
    chart.querySelectorAll("circle:not([class])").forEach((dot, index) => {
      const label = dot.nextElementSibling;
      const name = api.translate(row[index].name);
      asIs(label).textContent = name;
      const middle = Number(label.getAttribute("x"));
      const y = Number(dot.getAttribute("cy"));
      const x = middle - wordWidth(name) / 2 - 14;
      const source = Parts.iconUrl(row[index].name);
      dot.setAttribute("cx", x.toFixed(1));
      if (!source) return;
      dot.setAttribute("r", "8.5");
      dot.setAttribute("fill", Parts.iconColor(row[index].name));
      dot.after(svg("image", { href: source, x: (x - 5.75).toFixed(1), y: (y - 5.75).toFixed(1), width: 11.5, height: 11.5 }));
    });
    return box;
  }
  let ruler = null;
  function wordWidth(word) {
    ruler ||= document.createElement("canvas").getContext("2d");
    ruler.font = `700 ${Parts.isPhone() ? 14.5 : 13}px ${getComputedStyle(document.body).fontFamily}`;
    return ruler.measureText(word).width;
  }

  // Elements down, forms across: seven forms fit beside the Aniimo and on a phone.
  function matchupTable(entry, table, mode) {
    const Matchups = window.AniilogsMatchups;
    const forms = Parts.inFormOrder(api.familyOf(entry)).map((form) => ({ form, defending: api.defending(form) })).filter((line) => line.defending.length);
    const head = el("tr", "", el("th"));
    for (const { form } of forms) {
      const cell = el("th", form.id === entry.id ? "is-current" : "", forms.length > 1
        ? aniimoLink("ae-formhead", form, portrait(form, "afp-form-icon"), el("span", "", Parts.formName(form)))
        : el("span", "ae-formhead", portrait(form, "afp-form-icon"), el("span", "", Parts.formName(form))));
      cell.scope = "col";
      head.append(cell);
    }
    const node = el("table", "ae-forms", head);
    for (const id of Matchups.order(table)) {
      const name = el("th", "", el("span", "ae-element", icon(table[id].name), el("span", "", table[id].name || id)));
      name.scope = "row";
      node.append(el("tr", "", name, ...forms.map(({ defending }) => {
        const value = Matchups.net(table, defending, id, mode);
        const said = Matchups.format(value);
        return asIs(el("td", `matchup-cell matchup-cell--${Matchups.cellLevel(value)}`, said.startsWith("×") ? el("i", "ae-times", "×") : null, said.replace(/^×/u, "")));
      })));
    }
    return node;
  }

  // Makes the table fit its room, one step after the other: the forms' names upright, the numbers without their "×",
  // smaller, the elements as icons only; if even that isn't enough, the table slides under the elements.
  const TABLE_STEPS = ["is-upright", "is-bare", "is-small", "is-icons", "is-sliding"];
  function fitTable(box) {
    const table = box.firstElementChild;
    if (!table || !box.clientWidth) return;
    table.classList.remove(...TABLE_STEPS);
    const range = document.createRange();
    const over = (nodes) => nodes.some((node) => {
      range.selectNodeContents(node);
      return range.getBoundingClientRect().width > node.getBoundingClientRect().width + 0.5;
    });
    const heads = [...table.rows[0].cells].slice(1);
    const cells = [...table.querySelectorAll("td")];
    const elements = [...table.rows].slice(1).map((row) => row.cells[0]);
    if (over(heads)) table.classList.add("is-upright");
    for (const step of TABLE_STEPS.slice(1)) {
      if (!over(table.classList.contains("is-icons") ? cells : [...cells, ...elements])) return;
      table.classList.add(step);
    }
  }

  function matchups(entry) {
    const Matchups = window.AniilogsMatchups;
    const team = api.teamData();
    if (!team) return card("matchups", "Damage it takes", null, api.none(api.teamDataFailed() ? "Matchup data could not be loaded." : "Loading matchups…"));
    const defending = team.elements ? api.defending(entry) : [];
    if (!Matchups || !defending.length) return card("matchups", "Damage it takes", null, api.none("No matchup data is listed for this form."));
    let view = api.choice("matchupView") === "table" ? "table" : "chart";
    let mode = api.choice("matchupMode") === "pvp" ? "pvp" : "pve";
    const chart = el("div", "ae-match-chart");
    const table = el("div", "ae-match-table");
    const both = views(chart, table);
    const perMode = (className, words) => {   // the same line for PvE and for PvP
      const lines = Matchups.MODES.map((item) => Object.assign(el("p", className, words(item.id)), { mode: item.id }));
      const box = views(...lines);
      box.classList.add("ae-lines");
      box.pickMode = () => box.pick(lines.find((line) => line.mode === mode));
      return box;
    };
    const summary = perMode("ae-summary", (id) => Matchups.sentence(Matchups.row(team.elements, defending, id)));
    const note = perMode("afp-matchups-note", (id) => Matchups.note(id));
    const show = () => both.pick(view === "table" ? table : chart);
    const draw = () => {
      summary.pickMode();
      note.pickMode();
      chart.replaceChildren(matchupChart(entry, team.elements, defending, mode));
      table.replaceChildren(matchupTable(entry, team.elements, mode));
      fitTable(table);
    };
    draw();
    show();
    new ResizeObserver(() => fitTable(table)).observe(table);
    const switches = el("span", "ae-switches",
      choice([["chart", "Chart"], ["table", "Table"]], view, (picked) => { view = picked; api.setChoice("matchupView", picked); show(); }, "View"),
      choice(Matchups.MODES.map((item) => [item.id, item.label]), mode, (picked) => { mode = picked; api.setChoice("matchupMode", picked); draw(); }, "Matchup values"));
    return card("matchups", "Damage it takes", switches, summary, both, Matchups.renderLegend(), note);
  }

  // ---- Evolution: the Aniimo themselves, each with what it takes

  function evolutionNode(label, node, requirements, uids, current) {
    const entry = api.entryById(node.id) || { id: node.id, form_id: String(node.id || "").replace(/^aniimo(?:-special)?:/u, ""), name: node.name, form_label: node.form_label, icon: node.icon };
    const frame = el("span", "ae-evoframe", picture(entry, "ae-evoart", "small"));
    const copy = el("span", "ae-evocopy", el("small", "catalog-evolution-label", label), el("strong", "", text(node.name, entry.localization_uids?.name)), el("small", "", node.form_label || "Basic Form"));
    const list = el("ul", "catalog-evolution-requirements", ...requirements.map((line) => (line.alternative
      ? el("li", "", line.text, " ", "or", " ", line.alternative)
      : api.gameTextNode(el("li"), line, uids?.[line]))));
    return el("article", `catalog-evolution-node${current ? " is-current" : ""}`,
      current ? el("div", "ae-evohere", frame, copy) : aniimoLink("catalog-evolution-link", entry, frame, copy), requirements.length ? list : null);
  }
  function evolution(entry) {
    const { from, to, reached, quotes } = api.evolution(entry);
    if (!from.length && !to.length) return null;
    const arrow = () => { const node = asIs(el("span", "catalog-evolution-arrow", "→")); node.setAttribute("aria-hidden", "true"); return node; };
    const now = evolutionNode("Current form", entry, reached.lines, reached.uids, true);
    const flow = el("div", "catalog-evolution-flow");
    if (from.length) flow.append(...from.map((node) => evolutionNode("Evolved from", node, node.requirements || [], null, false)), arrow());
    if (to.length) flow.append(now, arrow(), el("div", "ae-next", ...to.map((node) => evolutionNode("Can evolve to", node, node.lines, node.uids, false))));
    else flow.append(el("div", "ae-next", now));
    const foot = el("div", "ae-evofoot", ...quotes.map((row) => el("p", "afp-quote", api.quoted(text(row.flavour, row.text_uids?.[row.flavour])))));
    if (entry.form_change_cost) foot.append(el("div", "afp-inline-row", el("span", "", "Change into this form:"), api.itemReference(entry.form_change_cost)));
    const section = card("evolution", "Evolution", null, flow, foot.childElementCount ? foot : null);
    if (to.length > 1) section.classList.add("is-branched");
    if (from.length && to.length) section.classList.add("is-long");
    return section;
  }

  function profile(entry) {
    const section = card("profile", "Profile", null, ...api.profile(entry));
    const role = api.roleExplanation(entry);
    if (role?.text) {
      const line = el("p", "afp-role-line", asIs(el("strong", "", api.roleName(entry))), " · ", el("span", "", role.text));
      bodyOf(section).querySelector(".afp-facts").before(line);
    }
    return section;
  }

  // ---- Skills: every skill says what it does; the chosen one opens where it stands, with its other level, what it
  // scales with and how it works.

  const levelOf = (skill, upgraded) => (upgraded && skill.upgrade ? { ...skill, ...skill.upgrade, core: skill.core } : skill);
  const isNumber = (value) => value !== null && value !== undefined && Number.isFinite(Number(value));

  function skillRow(skill, on, upgraded) {
    const said = levelOf(skill, on && upgraded);
    const combat = said.combat || {};
    const heading = el("span", "afp-skill-heading", el("strong", "", text(said.name || "Skill", said.localization_uids?.name)),
      el("span", `afp-skill-kind${skill.core ? " is-core" : ""}`, skill.group === "Normal" ? "Basic" : skill.core ? "Core" : "Active"),
      skill.upgrade ? el("span", "afp-skill-kind", "Lv 1 ↔ 2") : null);
    const copy = el("span", "afp-skill-copy", heading);
    if (!on) {   // the open one has them as buttons
      const list = el("span", "afp-skill-tags", ...[combat.category === "Magic" ? "Magical" : combat.category, ...(combat.types || [])].filter(Boolean).map((words) => el("span", "", words)));
      if (combat.element) {
        const element = el("span", "is-element ae-marked", icon(combat.element), el("span", "", api.elementLabel(combat.element)));
        element.style.setProperty("--afp-element", combat.element_color || Parts.iconColor(combat.element));
        list.append(element);
      }
      if (list.childElementCount) copy.append(list);
    }
    const numbers = el("span", "afp-skill-numbers", ...[
      ["Might", combat.might, "", combat.might_text],
      isNumber(combat.sp_cost) ? ["Ultimate Cost", combat.sp_cost, ""] : ["EP", combat.ep_cost, "", combat.cost_text],
      ["BREAK", isNumber(combat.break_power) ? Number(combat.break_power) * 100 : null, "%"],
      ["CD", combat.cooldown, "s"],
    ].map(([label, value, suffix, own]) => {
      const number = el("b", own ? "is-text" : "", own ? api.abilityNumber(own) : isNumber(value) ? `${api.number(value, 2)}${suffix}` : "–");
      if (own) asIs(number);
      return el("span", "", number, el("small", "", label));
    }));
    const row = button("afp-skill-slot", api.makeIcon("afp-skill-icon", said.icon || skill.icon), copy, numbers);
    if (!on && said.description) row.append(api.richText(el("span", "ae-says"), said.description, said.localization_uids?.description));
    return row;
  }
  function skills(entry) {
    const all = api.orderedSkills(entry);
    const aside = el("span", "", `${all.length} skill${all.length === 1 ? "" : "s"} · select one for details`);
    if (!all.length) return card("skills", "Skills", null, api.none("No combat skill data is currently available."));
    api.teamData();   // what the numbers grow with comes from it
    const list = el("div", "afp-skill-slots");
    // The numbers go under the names, in every row alike, as soon as a name would have to break inside a word.
    const fit = () => {
      list.classList.remove("is-under");
      list.classList.toggle("is-under", [...list.querySelectorAll(".afp-skill-slot")].some((row) => row.scrollWidth > row.clientWidth + 1));
    };
    new ResizeObserver(fit).observe(list);
    const draw = () => {
      const picked = chosenSkill[entry.id];
      const at = Math.max(0, all.findIndex((skill) => skill.skill_id === picked?.id));
      list.replaceChildren(...all.map((skill, index) => {
        const on = index === at;
        const upgraded = Boolean(on && picked?.upgraded && skill.upgrade);
        const row = skillRow(skill, on, upgraded);
        row.setAttribute("aria-expanded", String(on));
        if (!on) {
          row.addEventListener("click", () => {
            const top = row.getBoundingClientRect().top;
            chosenSkill[entry.id] = { id: skill.skill_id };
            draw();
            const opened = list.querySelector(".ae-open > button");
            opened?.focus({ preventScroll: true });
            if (opened) api.scrollBy(opened.getBoundingClientRect().top - top);   // the one above it has closed: it stays under the finger
          });
          return el("div", "ae-skill", row);
        }
        const detail = api.skillDetail(skill, upgraded, (next) => {
          chosenSkill[entry.id] = { id: skill.skill_id, upgraded: next };
          draw();
          list.querySelector(".catalog-skill-level-button")?.focus({ preventScroll: true });
        });
        return el("div", "ae-skill ae-open", row, el("div", "afp-skill-detail", detail));
      }));
      const empty = Math.max(0, 7 - all.length);   // the slots a form leaves unused: one quiet line for all of them
      if (empty) list.append(el("div", "afp-skill-slot is-empty", `${empty} empty skill slot${empty === 1 ? "" : "s"}`));
      fit();
      requestAnimationFrame(() => api.refreshScaling(entry));
    };
    draw();
    return card("skills", "Skills", aside, list);
  }
  function ultimate(entry) {
    if (entry.ultimates?.length) return card("ultimate", "Ultimate", null, api.abilities("Ultimate", entry.ultimates));
    const section = card("ultimate", "Ultimate", el("span", "", "No Ultimate for this form."));
    section.classList.add("is-none");
    return section;
  }
  const traits = (entry) => (entry.traits?.length ? card("traits", "Traits", null, api.abilities("Traits", entry.traits)) : null);
  function exploration(entry) {
    const contents = api.exploration(entry);
    return contents ? card("exploration", "Exploration", null, contents) : null;
  }

  // ---- Build

  function growth(entry) {
    const contents = api.growth(entry);
    return contents ? card("growth", "Stats at your level", null, ...contents) : null;
  }
  function held(entry) {
    const items = api.heldItems(entry);
    const attributes = entry.recommended?.attributes || [];
    if (!items && !attributes.length) return null;
    const names = attributes.length ? api.pieces(attributes.map((name) => [name])) : null;
    if (!items) return card("held", el("h3", "", text("Recommended Attributes", "1085538532")), null, el("div", "", names));
    const facts = names ? el("dl", "afp-facts ae-attributes", el("div", "", el("dt", "", text("Recommended Attributes", "1085538532")), el("dd", "", names))) : null;
    return card("held", "Recommended held items", null, items, facts);
  }
  function partners(entry) {
    const list = (entry.recommended?.partners || []).filter((partner) => partner?.name);
    if (!list.length) return null;
    return card("partners", "Recommended partners", null, el("div", "ae-partners", ...list.map((partner) => {
      const known = partner.published ? api.entryById(partner.id) : null;
      const name = el("span", "", partner.name, ...(partner.form_label && partner.form_label !== "Basic Form" ? [" (", el("span", "", partner.form_label), ")"] : []));
      return known
        ? aniimoLink("catalog-item-reference is-linked", known, portrait(known, "ae-partner"), name)
        : el("span", "catalog-item-reference", partner.icon ? portrait(partner, "ae-partner") : null, name);
    })));
  }
  function resonance(entry) {
    const progression = api.progression(entry);
    return progression ? card("resonance", "Resonance Training", el("span", "", api.format("{count} stages", { count: progression.stages })), ...progression.contents) : null;
  }

  // ---- Habitat & research

  function where(entry) {
    const requirements = api.spawnRequirements(entry);
    if (!entry.locations?.length && !entry.areas_without_pin?.length && !requirements) return null;
    const section = card("where", "Where to find it", null, api.locations(entry), requirements);
    for (const details of section.querySelectorAll("details")) details.open = true;
    return section;
  }
  function bosses(entry) {
    const contents = api.bossVariants(entry);
    return contents ? card("bosses", "Boss variants", null, ...contents) : null;
  }
  function odds(entry) {
    const facts = api.odds(entry);
    return facts.childElementCount ? card("odds", "Rare looks", null, facts) : null;
  }
  function topics(entry) {
    const research = api.research(entry);
    if (!research) return null;
    const aside = research.topics ? el("span", "", el("span", "", `${research.topics} topics`), " · ", el("span", "", `${research.points} total research points`)) : null;
    const facts = research.facts;
    return card("topics", "Research topics", aside, research.list, researchLevels(entry, research.rewards), facts.childElementCount ? facts : null);
  }
  // What each research level takes and gives: a column per level, on a phone a row per level (long words need the room).
  function researchLevels(entry, rewards) {
    const points = entry.research_points?.per_level || [];
    const count = Math.max(points.length, ...rewards.map((reward) => Number(reward.level) || 0));
    if (!count) return null;
    const head = (scope, words) => Object.assign(el("th", "", words), { scope });
    const levels = Array.from({ length: count }, (_, index) => index + 1);
    const facts = [];     // [name, what stands in a level's cell]
    if (points.length) facts.push(["Research points", (level) => [api.number(points[level - 1] ?? 0, 0)]]);
    if (rewards.length) {
      facts.push(["Rewards", (level) => rewards.filter((reward) => Number(reward.level) === level)
        .map((reward) => el("span", "", el("span", "", reward.label), ` +${reward.quantity ?? 1}`))]);
    }
    if (Parts.isPhone()) {
      return el("table", "ae-levels is-turned", el("tr", "", el("td"), ...facts.map(([name]) => head("col", name))),
        ...levels.map((level) => el("tr", "", head("row", `Lv ${level}`), ...facts.map(([, cell]) => el("td", "", ...cell(level))))));
    }
    return el("table", "ae-levels", el("tr", "", el("td"), ...levels.map((level) => head("col", `Lv ${level}`))),
      ...facts.map(([name, cell]) => el("tr", "", head("row", name), ...levels.map((level) => el("td", "", ...cell(level))))));
  }
  function stories(entry) {
    return entry.aniilog_research?.length ? card("stories", "Aniilog Research", null, api.abilities("Aniilog Research", entry.aniilog_research)) : null;
  }
  function rewards(entry) {
    const rows = [["Release rewards", entry.rewards?.release], ["Report rewards", entry.rewards?.report],
      ["Research completion", entry.research_points?.completion_reward ? [entry.research_points.completion_reward] : []]]
      .filter(([, items]) => items?.length)
      .map(([label, items]) => el("div", "", el("dt", "", label), el("dd", "", ...items.map((item) => api.itemReference(item)))));
    return rows.length ? card("rewards", "Rewards", null, el("dl", "afp-facts", ...rows)) : null;
  }
  const developer = (entry) => card("developer", "Developer", null, api.developer(entry));

  const CARDS = Object.freeze({ stats, matchups, evolution, profile, skills, ultimate, traits, exploration, growth, held, partners, resonance, where, bosses, topics, rewards, odds, stories, developer });

  function pageOf(entry, tab, phone) {
    const page = el("div", `ae-page ae-page--${tab.id}`);
    const draw = (names) => names.map((name) => CARDS[name](entry)).filter(Boolean);
    if (phone) page.append(...draw(tab.phone));
    else {
      const columns = [draw(tab.left), draw(tab.right)].filter((cards) => cards.length);
      page.append(...columns.map((cards) => el("div", "ae-col", ...cards)));
      if (columns.length < 2) page.classList.add("is-single");
      if (page.querySelector(".ae-card--evolution:is(.is-branched, .is-long)")) page.classList.add("is-wide");
    }
    if (!page.childElementCount) page.append(api.none("Nothing is listed here for this form."));
    return page;
  }

  // Each card into the column that is shorter so far (Habitat & research: which cards there are differs a lot).
  function evenOut(page, tab) {
    const columns = [...page.querySelectorAll(":scope > .ae-col")];
    if (!tab.even || columns.length < 2) return;
    const cards = tab.phone.map((name) => page.querySelector(`.ae-card--${name}`)).filter(Boolean).map((node) => [node, node.offsetHeight]);
    const heights = [0, 0];
    for (const [node, height] of cards) {
      const at = heights[1] < heights[0] ? 1 : 0;
      columns[at].append(node);
      heights[at] += height + 16;
    }
  }

  // ---- Phones: the site's top row scrolls away with the page; this slim line stays: back, the Aniimo, its forms. The
  // tabs stand right under it.
  let pinWatch = null;
  function pin(entry, end) {
    const who = button("ap-who", portrait(entry), el("span", "", el("strong", "", text(entry.name, entry.localization_uids?.name)), api.familyOf(entry).length > 1 ? el("small", "", Parts.formName(entry)) : null));
    who.setAttribute("aria-label", toTop(entry));
    who.addEventListener("click", () => window.scrollTo({ top: 0, behavior: Parts.isCalm() || window.scrollY > 4000 ? "auto" : "smooth" }));
    const node = el("div", "ap-pin", backLink("‹"), who);
    const forms = Parts.inFormOrder(api.familyOf(entry));
    if (forms.length > 1) {
      const line = el("div", "ap-line", ...forms.map((form) => {
        const mark = tint(aniimoLink("ab-mark", form, portrait(form)), form);
        mark.setAttribute("aria-label", fullName(form));
        if (form.id === entry.id) mark.setAttribute("aria-current", "page");
        return mark;
      }));
      const box = el("div", "ap-forms", line);
      node.append(box);
      const row = slide(box, line, "x");
      requestAnimationFrame(() => row.show(line.querySelector("[aria-current]")));
    }
    node.inert = true;
    node.addEventListener("click", noteFocus, true);
    document.body.append(node);
    const above = Parts.barAbove();
    pinWatch = new IntersectionObserver(([seen]) => {
      const on = !seen.isIntersecting && seen.boundingClientRect.bottom < 200 + above;
      node.classList.toggle("is-on", on);
      node.inert = !on;
    }, { rootMargin: `${-104 - above}px 0px 0px 0px` });
    pinWatch.observe(end);
  }
  function tabFace(entry) {
    const node = button("ae-tabface", portrait(entry), el("strong", "", text(entry.name, entry.localization_uids?.name)));
    node.inert = true;
    node.setAttribute("aria-label", toTop(entry));
    node.addEventListener("click", () => node.closest("#catalogPanel")?.scrollTo({ top: 0, behavior: Parts.isCalm() ? "auto" : "smooth" }));
    return node;
  }

  // Another Aniimo or form opened with the keyboard: the focus goes on from the same place on the new page.
  let focusNext = null;   // { to, time }
  let quietly = false;   // the line opens no forms for a focus we set
  function focusQuietly(node) {
    quietly = true;
    node?.focus({ preventScroll: true });
    quietly = false;
  }
  function goOnAt(to) { focusNext = { to, time: performance.now() }; }
  function noteFocus(event) {
    if (event.detail || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;   // the mouse, or a new tab
    const link = event.target.closest("a[href]");
    if (link) goOnAt(link.closest(".ae-formsbox") ? "forms" : link.closest(".ab-walk, .ab-peek") ? "line" : link.closest(".ap-pin") ? "pin" : "name");
  }
  function restoreFocus(record) {
    const to = focusNext && performance.now() - focusNext.time < 2000 ? focusNext.to : "";
    focusNext = null;
    if (!to) return;
    queueMicrotask(() => {   // app.js puts the page in place right after render()
      if (!record.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
      const place = { forms: ".ae-formsbox [aria-current]", line: ".ab-one[aria-current]" }[to];
      focusQuietly((to === "pin" ? document.querySelector(".ap-pin:not([inert]) [aria-current]") : place && record.querySelector(place)) || record.querySelector(".ae-name"));
    });
  }
  function unpin() {
    pinWatch?.disconnect();
    pinWatch = null;
    document.querySelector(".ap-pin")?.remove();
  }

  // ---- The page

  function render(entry, helpers, { modelButton = null } = {}) {
    api = helpers;
    unpin();
    Parts.closeTips();
    const phone = Parts.isPhone();
    const record = el("article", `catalog-record catalog-aniilog-record ae${phone ? " is-phone" : ""}`);
    record.dataset.catalogEntryId = entry.id;
    tint(record, entry);   // the tabs take its colours too
    const bar = band(entry, phone, modelButton);
    const tabs = el("div", "ae-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", "Form details");
    const tabline = el("div", "ae-tabline", phone ? null : tabFace(entry), tabs);
    const contents = el("div", "ae-contents");
    contents.id = "aniilogTabPanel";
    contents.setAttribute("role", "tabpanel");
    const draw = () => {
      const tab = TABS.find((one) => one.id === openTab());
      for (const node of tabs.children) {
        const on = node.value === tab.id;
        node.setAttribute("aria-selected", String(on));
        node.tabIndex = on ? 0 : -1;
      }
      Parts.closeTips();
      contents.setAttribute("aria-labelledby", `aniilogTab-${tab.id}`);
      const page = pageOf(entry, tab, phone);
      contents.replaceChildren(...(tab.id === "overview" ? [stage(entry, phone, modelButton)] : []), page);
      if (!phone) requestAnimationFrame(() => { if (page.isConnected) evenOut(page, tab); });
      if (phone && modelButton && tab.id !== "overview") modelButton.remove();
      requestAnimationFrame(() => api.refreshScaling(entry));
    };
    const pick = (id) => {
      if (id === openTab()) return;
      const under = bar.getBoundingClientRect().bottom < tabline.getBoundingClientRect().top - 1;   // the bar has scrolled away
      api.setTab(id);
      draw();
      // the new contents start at their first line, right under the tabs
      if (under) api.scrollBy(bar.getBoundingClientRect().bottom - tabline.getBoundingClientRect().top);
    };
    for (const tab of tabsFor()) {
      const node = button("ae-tab", tab.name);
      node.value = tab.id;
      node.id = `aniilogTab-${tab.id}`;
      node.setAttribute("role", "tab");
      node.setAttribute("aria-controls", "aniilogTabPanel");
      node.addEventListener("click", () => pick(tab.id));
      tabs.append(node);
    }
    tabs.style.setProperty("--tabs", tabs.childElementCount);
    tabs.addEventListener("keydown", (event) => {
      const all = [...tabs.children];
      const at = all.indexOf(document.activeElement);
      const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[event.key];
      if (at < 0 || to === undefined) return;
      event.preventDefault();
      const next = all[(to + all.length) % all.length];
      pick(next.value);
      next.focus({ preventScroll: true });
    });
    if (!phone) record.append(allAniimo(entry, false));
    record.append(bar, tabline, contents);
    draw();
    if (phone) pin(entry, bar);
    else {   // once the bar has scrolled away, the Aniimo's portrait takes its place beside the tabs
      const face = tabline.firstElementChild;
      new IntersectionObserver(([seen]) => {
        const away = !seen.isIntersecting && seen.boundingClientRect.height > 0;
        tabline.classList.toggle("is-stuck", away);
        face.inert = !away;
      }).observe(bar);
    }
    record.addEventListener("click", noteFocus, true);
    restoreFocus(record);
    shown = { entry, record, draw };
    return record;
  }

  // The skill to open on an entry's Skills tab (from the list, filtered by a skill tag).
  function showSkill(entryId, skillId) { chosenSkill[entryId] = { id: skillId }; }

  function leave() {
    unpin();
    Parts.closeTips();
    shown = null;
  }

  // Data that came late (the type table): only the open tab's contents are drawn anew, the search beside it keeps its words.
  function redraw() {
    if (!shown?.record.isConnected) return;
    const focused = document.activeElement;
    if (focused?.closest(".ae-contents")) focused.blur();   // a number typed there counts as entered
    shown.draw();
  }

  // a phone turned on its side and back
  window.matchMedia(Parts.PHONE).addEventListener("change", () => { if (shown?.record.isConnected) api.redraw(); });

  window.AniilogsEntry = Object.freeze({ TAB_IDS, render, leave, showSkill, redraw });
})();
