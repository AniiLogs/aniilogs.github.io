// The AniiLogs list: a wall of picture cards, one for each species and Aniilog number. Its forms stand on a card as round
// portraits; pointing at one turns the whole card to it, a press opens it. Above the wall: search, area, order and the
// filters (aniilog-filters.js). app.js calls AniilogsList.render(api) with its helpers (aniilogPageApi) and puts the result
// on the page. The wall is made once and kept: coming back from an Aniimo it stands as it was left.
(() => {
  "use strict";

  const Parts = window.AniilogsParts;
  const { el, button, icon, slide } = Parts;
  const { Bits } = window.AniilogsFilters;
  const Moving = window.AniilogsMoving;

  const KEPT = "aniilogs:aniilog:list:v1";   // sessionStorage: for coming back from another page of the site
  const ORDER = Object.freeze({
    element: ["fire", "water", "grass", "lightning", "ice", "earth", "wind", "light", "dark"],
    home: ["hauling", "artisanship", "play", "perfumery"],
    role: ["dps", "break", "support", "healer", "regen"],
    stage: ["lumin", "gamma", "nova", "legendary"],
  });
  const PHONE_LINE = 62;   // the slim line that stays on top of a phone, and a little air under it

  let api = null;
  let stand = null;        // the wall that is made: { entries, phone, root, filters, controls, … }
  let kept = null;         // what was picked, for a wall that has to be made anew: { filters, … }
  let pin = null;
  let unwatch = null;      // ends what the slim line listens to

  const own = (node) => { node.dataset.i18nSkip = ""; return node; };
  const nameKey = (name) => String(name || "").trim().toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-+|-+$/gu, "");
  const fullName = (entry) => [entry.name, entry.form_label].filter(Boolean).map((words) => api.translate(words)).join(", ");

  // "Lumin" for "Lumin Stage"; another language keeps the game's whole word.
  function stageName(label) {
    const said = api.translate(label);
    return said === label ? label.replace(/ Stage$/u, "") : said;
  }

  // An element among the Homeland abilities is said by the element already, also one the site has no id for yet.
  function homesOf(entry) {
    const elements = new Set((entry.elements || []).map((one) => Parts.iconKey(one?.name)));
    return (entry.homeland || []).filter((one) => one?.name && !api.isElementalHomeland(one) && !elements.has(Parts.iconKey(one.name)));
  }

  // ---- What the filters ask about a form
  function factsOf(entry) {
    const skill = (one) => ({ key: nameKey(one?.name), name: one?.name });
    const named = (one) => one.key;
    const stage = api.evolutionStage(entry);
    return {
      entry,
      counted: !api.isGated(entry),
      species: Parts.baseOf(entry),
      element: (entry.elements || []).filter((one) => one?.name).map((one) => ({ key: Parts.iconKey(one.name), name: api.elementLabel(one), level: Number(one.level) || 0 })),
      home: homesOf(entry).map((one) => ({ key: Parts.iconKey(one.name), name: api.homelandLabel(one), level: Number(one.level) || 0 })),
      role: entry.role ? { key: Parts.iconKey(entry.role), name: entry.role } : null,
      stage: stage ? { key: stage.id, name: stageName(stage.label) } : null,
      form: api.specialForm(entry),
      mobility: api.mobilitySkills(entry).map(skill).filter(named),
      exploration: (entry.exploration || []).map(skill).filter(named),
      core: (entry.skills || []).some((one) => Boolean(one?.core)),
      tagged: window.AniilogsSkillTags.abilities(entry).map((one) => window.AniilogsSkillTags.tagsOf(one).map(window.AniilogsSkillTags.key)),
      stats: Object.fromEntries(api.listStats().map((stat) => [stat.id, api.listStatValue(entry, stat.id)])),
    };
  }

  function wordsOf(facts) {
    const roles = new Map();
    const homes = new Map();
    for (const { entry, role } of facts) {
      if (role && !roles.has(role.key)) roles.set(role.key, { name: api.roleName(entry), text: api.roleExplanation(entry)?.text || "" });
      for (const one of entry.homeland || []) {
        const key = Parts.iconKey(one?.name);
        if (one?.description && !homes.has(key)) homes.set(key, { text: one.description, uid: one.localization_uids?.description });
      }
    }
    return { role: (key) => roles.get(key) || { name: key, text: "" }, home: (key) => homes.get(key) || null };
  }

  // ---- A card
  // Small and tall Aniimo look right next to each other when they cover about the same area; all stand on the same line.
  function fitPicture(image, room) {
    const fit = () => {
      if (!image.naturalWidth || image.classList.contains("is-portrait")) { image.style.width = image.style.height = ""; return; }
      const ratio = image.naturalWidth / image.naturalHeight;
      const height = Math.sqrt(room.area / ratio);
      const scale = Math.min(1, room.width / (height * ratio), room.height / height);
      image.style.width = `${Math.round(height * ratio * scale)}px`;
      image.style.height = `${Math.round(height * scale)}px`;
    };
    image.addEventListener("load", fit);
    if (image.complete) fit();
    return image;
  }

  function levelIcons(entry) {
    const line = (className, list, labelOf) => el("span", `al-lvs ${className}`, ...list.map((one) => {
      const node = one.level ? Parts.levelIcon(one.name, labelOf(one), one.level) : icon(one.name);
      node.dataset.key = Parts.iconKey(one.name);
      return node;
    }));
    const home = homesOf(entry);
    return el("span", "al-levelled", line("is-el", (entry.elements || []).filter((one) => one?.name), api.elementLabel), home.length ? line("is-home", home, api.homelandLabel) : null);
  }

  const inSight = new IntersectionObserver((seen) => {
    for (const { target, isIntersecting } of seen) {
      target.inSight = isIntersecting;
      if (isIntersecting) target.place();
    }
  });

  function makeCard(card, at, phone) {
    const { forms } = card;
    const many = forms.length > 1;
    const room = { area: phone ? 13000 : 19000, width: phone ? (many ? 122 : 146) : (many ? 160 : 184), height: phone ? 134 : 160 };
    const node = el("article", `al-card${many ? " has-forms" : ""}`);
    const floor = el("span", "al-floor");
    const kinds = el("span", "al-kinds");
    const formName = el("small", "al-form");
    const skill = own(el("small", "al-skill"));
    const value = own(el("span", "al-value"));
    const badge = el("span", "al-badge");
    let shown = null;
    const drawn = new Map();   // form id -> { picture, levels }
    const parts = (form) => {
      if (!drawn.has(form.id)) {
        drawn.set(form.id, {
          picture: el("span", "al-figure", fitPicture(Parts.artImage(form.form_id, form.icon, { size: "small", className: "al-art", lazy: at >= 24 && !node.warm, plain: api.isGated(form) }), room)),
          levels: levelIcons(form),
        });
      }
      return drawn.get(form.id);
    };
    const open = Parts.linkTo(el("a", "al-open", el("strong", "", api.gameTextNode(el("span"), card.face.name, card.face.localization_uids?.name))), () => stand.open(shown, card));
    const line = el("span", "al-line");

    function face(form) {
      if (shown === form) return;
      shown = form;
      const colours = (form.elements || []).filter((one) => one?.name).map((one) => Parts.iconColor(one.name));
      node.style.setProperty("--el", colours[0] || "var(--line)");
      const { picture, levels } = parts(form);
      floor.replaceChildren(picture);
      Moving.of(node, picture, form);
      kinds.replaceChildren(levels);
      badge.replaceChildren(...[api.badge(form.availability, form.availability_note)].filter(Boolean));
      const label = Parts.formName(form);
      formName.textContent = label === "Basic" ? "" : label;
      open.href = api.href(form.form_id);
      open.setAttribute("aria-label", many ? fullName(form) : api.translate(form.name));
      for (const mark of line.children) mark.toggleAttribute("data-on", mark.form === form);
      node.tell();
    }
    // The skill with the chosen tags, and the stat the list is sorted by, of the form that is shown.
    node.tell = () => {
      const [first = "", ...others] = stand?.taggedNames(shown) || [];
      skill.textContent = others.length ? `${first} +${others.length}` : first;
      skill.title = [first, ...others].join(", ");
      node.classList.toggle("has-skill", Boolean(first));
      const said = stand?.statOf(shown) || "";
      if (value.textContent === said) return;
      value.replaceChildren(...(said ? [stand.statSign(), said] : []));
      node.classList.toggle("has-value", Boolean(said));
    };

    let marks = null;
    let row = null;
    if (many) {
      for (const form of forms) {
        const small = Parts.artImage(form.form_id, form.icon, { size: "round", lazy: true, plain: api.isGated(form) });   // 96 points wide, the full picture where there is none
        const mark = Parts.linkTo(el("a", "al-variant", small), () => stand.open(form, card));
        mark.form = form;
        mark.href = api.href(form.form_id);
        mark.style.setProperty("--el", Parts.iconColor((form.elements || [])[0]?.name));
        own(mark).title = [fullName(form), (form.elements || []).map((one) => api.translate(api.elementLabel(one))).join(", ")].filter(Boolean).join(" · ");
        mark.setAttribute("aria-label", fullName(form));
        mark.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") face(form); });
        mark.addEventListener("focus", () => face(form));
        mark.addEventListener("blur", () => node.rest());
        line.append(mark);
      }
      marks = el("span", "al-variants", line);
      marks.setAttribute("role", "group");
      marks.setAttribute("aria-label", "Forms");
      marks.addEventListener("pointerleave", () => { if (!marks.contains(document.activeElement)) node.rest(); });
      if (forms.length > 4) row = slide(marks, line, "y");
    }
    node.addEventListener("pointerenter", () => {   // the other forms' pictures, before one points at them
      if (node.warm) return;
      node.warm = true;
      for (const form of forms) if (!api.isGated(form)) new Image().src = Parts.art(form.form_id, "small");
    });
    // the levels and the skill have their own titles, so they lie above the card's link and hand a press on to it
    const press = (keys) => open.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...keys }));
    for (const strip of [kinds, skill]) {
      strip.addEventListener("click", ({ ctrlKey, metaKey, shiftKey, altKey }) => press({ ctrlKey, metaKey, shiftKey, altKey }));
      strip.addEventListener("mousedown", (event) => { if (event.button === 1) event.preventDefault(); });   // no autoscroll
      strip.addEventListener("auxclick", (event) => { if (event.button === 1) press({ ctrlKey: true, metaKey: true }); });   // a new tab
    }

    const role = card.face.role ? el("em", "", icon(card.face.role), own(el("span", "", api.roleName(card.face)))) : null;
    node.append(el("span", "al-top", card.number ? own(el("b", "", card.number)) : null, badge, value, role), floor,
      el("span", "al-label", el("span", "al-named", open, formName), skill, kinds), ...(marks ? [marks] : []));

    node.card = card;
    // The form the card shows when nobody points at it: the one that fits, sorted by a stat the best of those.
    node.rest = () => {
      const form = node.best || card.face;
      if (shown === form) return;
      face(form);
      node.unplaced = Boolean(row);
      if (node.inSight) node.place();
    };
    // A long column of forms shows the one the card stands for; measured only while the card is in sight.
    node.place = () => {
      if (!node.unplaced) return;
      node.unplaced = false;
      requestAnimationFrame(() => row.show(line.children[forms.indexOf(shown)]));
    };
    if (row) inSight.observe(node);
    Moving.watch(node);
    open.addEventListener("focus", () => node.classList.toggle("is-focused", open.matches(":focus-visible")));
    open.addEventListener("blur", () => node.classList.remove("is-focused"));
    node.marks = [...line.children];
    node.asked = (isAsked) => {
      for (const { levels } of drawn.values()) for (const one of levels.querySelectorAll("[data-key]")) one.classList.toggle("is-asked", isAsked(one.dataset.key));
    };
    return node;
  }

  // ---- The bar above the wall: title, search, area and order
  function picker(text, label, options, value, onChange) {
    const select = el("select", "catalog-sort-select");
    select.setAttribute("aria-label", label);
    for (const [key, words] of options) {
      const option = el("option", "", words);
      option.value = key;
      option.selected = key === value;
      select.append(option);
    }
    select.addEventListener("change", () => onChange(select.value));
    return el("label", "catalog-sort-label", el("span", "", text), select);
  }

  function areaPickers(entries, onChange) {
    const areas = new Map();
    for (const entry of entries) {   // in the list's order: Breezy Plains, Whisperwake Isles, …, Seasonal Keepsakes
      if (api.isGated(entry)) continue;
      const area = api.area(entry);
      const row = areas.get(area.id) || { label: area.label, count: 0, seasons: new Map() };
      row.count += 1;
      if (area.season) row.seasons.set(area.season, (row.seasons.get(area.season) || 0) + 1);
      areas.set(area.id, row);
    }
    const number = (value) => api.number(value);
    if (!areas.has(api.listChoice("area"))) api.setListChoice("area", "all");
    const seasons = areas.get("seasonal")?.seasons || new Map();
    if (!seasons.has(Number(api.listChoice("season")))) api.setListChoice("season", "all");
    const total = [...areas.values()].reduce((sum, row) => sum + row.count, 0);
    const list = [picker("Area", "Aniilog area", [["all", `All areas (${number(total)})`], ...[...areas].map(([id, row]) => [id, `${row.label} (${number(row.count)})`])],
      api.listChoice("area"), (value) => { api.setListChoice("area", value); api.setListChoice("season", "all"); onChange(); })];
    if (api.listChoice("area") === "seasonal" && seasons.size) {
      list.push(picker("Season", "Seasonal Keepsakes season", [["all", `All seasons (${number(areas.get("seasonal").count)})`],
        ...[...seasons].sort(([a], [b]) => a - b).map(([season, count]) => [String(season), `Season ${season} (${number(count)})`])],
      api.listChoice("season"), (value) => { api.setListChoice("season", value); onChange(); }));
    }
    return list;
  }

  // ---- The wall
  function build(entries, phone) {
    Moving.use(api);
    const cards = api.cards();
    const facts = entries.map(factsOf);
    const at = new Map(entries.map((entry, i) => [entry.id, i]));
    const filters = window.AniilogsFilters.model(facts, { order: ORDER, tags: window.AniilogsSkillTags.options(entries.filter((entry) => !api.isGated(entry))), stats: api.listStats() });
    if (kept?.filters) filters.load(kept.filters);

    const scroller = () => (phone ? document.scrollingElement : document.querySelector("#catalogPanel"));
    const root = el("div", `al${phone ? " is-phone" : ""}`);
    const wall = el("div", "al-wall");
    const none = el("div", "af-none");
    const total = el("span", "al-count");
    none.hidden = true;

    const field = el("input", "catalog-search");
    field.type = "search";
    field.autocomplete = "off";
    field.value = api.listChoice("search");
    field.setAttribute("aria-label", "Search");
    const label = el("label", "catalog-search-label", field);
    const hint = () => {
      field.placeholder = field.clientWidth > 460 ? "Aniimo, element, form, skill, or effect" : "Search all Aniimo";
      total.classList.toggle("is-stacked", field.offsetWidth < 760);   // species over forms, where one line would leave too little room to type
    };
    new ResizeObserver(hint).observe(field);
    new ResizeObserver(() => label.style.setProperty("--count", `${total.offsetWidth}px`)).observe(total);   // (as long as its words are in each language)

    const nodes = cards.map((card, i) => {
      card.at = card.own.map((form) => at.get(form.id));
      return makeCard(card, i, phone);
    });
    const controls = window.AniilogsFilters.controls(filters, api, { phone, words: wordsOf(facts), scroller, onChange() { show(); fromFirst(); } });

    const sortOption = () => api.sortOptions().find((option) => option.id === api.listChoice("sort")) || api.sortOptions()[0];
    const narrowed = () => filters.active() > 0 || narrowing;
    let narrowing = false;   // by the search word or the area

    function searched() {
      const words = field.value.trim();
      const inArea = api.areaTest();
      const test = words ? api.searchTest(words) : null;
      narrowing = Boolean(test || inArea);
      filters.setSearch(narrowing ? Bits.where(entries.length, (i) => (!inArea || inArea(entries[i])) && (!test || test(entries[i]))) : null);
    }

    let order = nodes;
    function show() {
      const sort = sortOption();
      const some = narrowed();
      const valueOf = (form) => (sort.stat ? facts[at.get(form.id)].stats[sort.stat] : null);
      const askedNow = [...filters.picked.element.keys(), "|", ...filters.picked.home.keys()].join(" ");
      const toldNow = [...filters.picked.tag, filters.picked.across, sort.id].join(" ");
      for (const node of nodes) {
        const { card } = node;
        const fitting = some ? card.own.filter((form, i) => filters.fits(card.at[i])) : card.own;
        node.gone = !fitting.length;
        node.classList.toggle("is-gone", node.gone);   // (not the attribute: other styles of the site watch that one)
        if (node.gone) continue;
        const best = sort.stat ? fitting.reduce((a, b) => ((valueOf(b) ?? -1) > (valueOf(a) ?? -1) ? b : a)) : some ? fitting[0] : card.face;
        node.best = best;
        node.value = valueOf(best);
        node.rest();
        if (node.told !== toldNow) { node.told = toldNow; node.tell(); }
        if (node.keys !== askedNow || node.drawnBest !== best) {
          node.keys = askedNow;
          node.drawnBest = best;
          node.asked((key) => filters.asked("element", key) || filters.asked("home", key));
        }
        for (const mark of node.marks) mark.classList.toggle("is-out", some && !filters.fits(at.get(mark.form.id)));
      }
      const sorted = [...nodes];
      const uid = (node) => (/^\d+$/u.test(String(node.card.face.form_id ?? "")) ? Number(node.card.face.form_id) : Infinity);
      if (sort.stat) sorted.sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
      else if (sort.id === "uid") sorted.sort((a, b) => uid(a) - uid(b));
      if (sorted.some((node, i) => node !== order[i])) wall.append(...sorted);
      order = sorted;

      const found = (some, all, what) => el("span", "", own(el("b", "", String(some))), own(el("i", "", ` / ${all} `)), el("span", "", what));
      total.replaceChildren(found(filters.species(), filters.allSpecies, "species"), found(filters.count(), filters.total, "forms"));
      const anyone = filters.anyone();
      none.hidden = anyone;
      if (!anyone) nobody();
    }
    function nobody() {
      const ways = controls.ways().map((way) => {
        const node = button("af-again", way.text);
        node.addEventListener("click", way.go);
        return node;
      });
      const reset = button("af-again", "Clear search and filters");
      reset.addEventListener("click", () => {
        clearAll();
        (phone ? controls.bar : field).focus({ preventScroll: true });
      });
      none.replaceChildren(el("p", "", ways.length ? "No Aniimo has all of that at once." : "No Aniimo fits."), el("div", "", ...ways, reset));
    }
    function clearAll() {
      field.value = "";
      api.setListChoice("search", "");
      api.setListChoice("area", "all");
      api.setListChoice("season", "all");
      choices();
      searched();
      controls.clear();
    }

    // The filters stay in sight on a wide screen: changed further down, the list shows its hits from the first one on.
    let first = 0;
    function fromFirst() {   // (measured once everything is changed, before it is painted)
      if (phone) return;
      cancelAnimationFrame(first);
      first = requestAnimationFrame(toFirst);
    }
    function toFirst() {
      if (!controls.bar.isConnected) return;
      const under = controls.bar.getBoundingClientRect().bottom + 14;
      const top = wall.getBoundingClientRect().top;
      if (top < under - 1) scroller().scrollTop += (top - under) / Parts.zoomOf(wall);
    }

    field.addEventListener("input", () => {
      api.setListChoice("search", field.value);
      searched();
      controls.repaint();
      show();
      fromFirst();
    });
    const selects = el("div", "al-selects");
    function choices() {
      const again = () => { choices(); searched(); controls.repaint(); show(); fromFirst(); };
      const focused = [...selects.querySelectorAll("select")].indexOf(document.activeElement);
      const options = api.sortOptions();
      selects.replaceChildren(...areaPickers(entries, again),
        picker("Sort", "Sort Aniimo results", options.map((option) => [option.id, option.label]), sortOption().id, (value) => { api.setListChoice("sort", value); show(); fromFirst(); }));
      selects.classList.toggle("is-three", selects.children.length > 2);
      selects.closest(".al-bar")?.classList.toggle("has-three", selects.children.length > 2);
      if (focused >= 0) selects.querySelectorAll("select")[focused]?.focus();
      if (phone) for (const one of selects.children) line.observe(one.firstElementChild);
    }
    // On a phone the box stands in the line of the lists' names. Where a language's words leave it no room there, it gets a line of its own.
    const settings = el("div", "al-settings", selects, Moving.box());
    const line = new ResizeObserver(() => {
      const [name, box] = [selects.children[1]?.firstElementChild, settings.lastElementChild].map((node) => node?.getBoundingClientRect());
      if (name && box.width) settings.classList.toggle("is-apart", name.right + 10 > settings.getBoundingClientRect().right - box.width);
    });
    if (phone) for (const one of [settings, settings.lastElementChild]) line.observe(one);
    choices();

    const version = document.querySelector("#appVersion");
    const release = button("al-build", version?.textContent || "");
    release.setAttribute("aria-haspopup", "dialog");
    release.addEventListener("click", () => version?.click());
    const heading = el("div", "al-heading", el("h1", "", "AniiLogs"), phone ? null : release);
    const head = el("header", "al-bar", heading, label, total, ...(phone ? [controls.bar, settings] : [settings]));
    head.classList.toggle("has-three", selects.children.length > 2);
    wall.append(...nodes);
    root.append(head, ...api.listNotes().map((note) => el("p", "al-note", note)), ...(phone ? [] : [controls.bar]), wall, none, controls.status, ...(phone ? [release] : []));

    stand = {
      entries, phone, root, filters, controls, field, wall, label, clearAll, show, release, version,
      open(form, card) {
        const first = taggedSkills(form).find((one) => one.skill_id);
        if (first) window.AniilogsEntry.showSkill(form.id, first.skill_id);
        pressed = card.face.id;   // a portrait on it can have a card of its own as well
        api.open(form.id, first ? { tab: "skills" } : {});
        pressed = "";
      },
      // With skill tags chosen a card names the skill that has them ("Tail Slam +1" when more than one does, all in its title).
      taggedNames: (form) => taggedSkills(form).map((one) => api.gameName(one, "Skill")),
      statSign() {
        const { stat } = sortOption();
        return stat && stat !== api.listStats()[0].id ? Parts.statIcon(stat) : "";   // the sum of all has none
      },
      statOf(form) {
        const sort = sortOption();
        const value = sort.stat ? facts[at.get(form.id)]?.stats[sort.stat] : null;
        return Number.isFinite(value) ? `${api.translate(sort.short)} ${api.number(value, 0)}` : "";
      },
    };
    function taggedSkills(form) {
      return filters.picked.tag.size ? window.AniilogsSkillTags.matchingSkills(form, filters.picked.tag, filters.picked.across ? "any" : "same") : [];
    }
    if (!phone) {
      new IntersectionObserver(([seen]) => controls.bar.classList.toggle("is-stuck", !seen.isIntersecting && seen.boundingClientRect.top < 200),
        { root: document.querySelector("#catalogPanel") }).observe(head);
    }
    searched();
    controls.repaint();
    show();
  }

  // ---- Phones: the slim line that stays on top while scrolling down: the search and the way to the filters.
  function pinLine() {
    const { field, controls, filters, wall, label } = stand;
    const top = () => wall.getBoundingClientRect().top + window.scrollY - PHONE_LINE - Parts.barAbove();
    const twin = el("input", "catalog-search");
    twin.type = "search";
    twin.autocomplete = "off";
    twin.placeholder = "Search all Aniimo";
    twin.setAttribute("aria-label", "Search all Aniimo");
    twin.value = field.value;
    twin.addEventListener("input", () => {
      field.value = twin.value;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      window.scrollTo(0, top());
    });
    const sheet = button("ap-filters", el("span", "", "Filters"));
    // With few hits the line goes as the typing ends: the press must not end it before it has become a click.
    sheet.addEventListener("mousedown", (event) => event.preventDefault());
    sheet.addEventListener("click", () => { twin.blur(); controls.open(); });
    const tell = () => {
      sheet.querySelector("b")?.remove();
      if (filters.active()) sheet.append(own(el("b", "", String(filters.active()))));
      if (document.activeElement !== twin) twin.value = field.value;
    };
    pin = el("div", "ap-pin is-list", twin, sheet);
    pin.inert = true;
    stand.pinned = tell;
    if (!stand.tells) { stand.tells = true; controls.tell(() => stand.pinned?.()); }
    tell();
    controls.onSheetClosed = () => { if (window.scrollY > top()) window.scrollTo(0, top()); };
    document.body.append(pin);
    const line = pin;
    let away = false;
    const set = () => {   // never taken away while someone types in it: fewer hits can bring the page's own search back in sight
      const on = away || document.activeElement === twin;
      line.classList.toggle("is-on", on);
      line.inert = !on;
    };
    twin.addEventListener("blur", () => requestAnimationFrame(set));
    // But a finger that pulls the page back to its own search ends the typing: the line would cover the site's top bar.
    let pulled = false;
    const back = () => { if (pulled && !away && document.activeElement === twin) twin.blur(); };
    for (const name of ["focus", "input"]) twin.addEventListener(name, () => { pulled = false; });
    const pull = () => { pulled = true; back(); };
    document.addEventListener("touchmove", pull, { passive: true });
    const above = Parts.barAbove();
    const watch = new IntersectionObserver(([seen]) => {
      away = !seen.isIntersecting && seen.boundingClientRect.bottom < 200 + above;
      back();   // (let go, the page still rolls on)
      set();
    }, { rootMargin: `${-64 - above}px 0px 0px 0px` });
    watch.observe(label);
    unwatch = () => { watch.disconnect(); document.removeEventListener("touchmove", pull); };
  }

  function leave() {
    stand?.controls.leave();
    unwatch?.();
    unwatch = null;
    pin?.remove();
    pin = null;
    clearTimeout(noting);
    cardInSight = "";
    document.querySelector(".af-sheet[open]")?.close();
    Parts.closeTips();
  }
  // Each list that a skill's tag opened is one of its own, with a number its entries in the history carry (app.js,
  // pushAddress): going back finds the list before as it was.
  const CHOICES = ["search", "area", "season", "sort"];
  const picks = () => (!stand && !kept && lists.get(number))   // not opened since this page was made
    || { filters: stand ? stand.filters.state() : kept?.filters, ...Object.fromEntries(CHOICES.map((name) => [name, api.listChoice(name)])) };
  // They outlive the page: another page of the site in between, or a reload, makes this one anew.
  const lists = new Map();   // number -> what was picked there
  try {
    for (const [at, was] of JSON.parse(window.sessionStorage.getItem(KEPT) || "null")?.lists || []) if (Number.isInteger(at) && was) lists.set(at, was);
  } catch { /* they start anew */ }
  let number = Number(window.history.state?.list) || 0;
  const choose = (was) => { for (const name of CHOICES) if (typeof was[name] === "string") api.setListChoice(name, was[name]); };
  function goTo(to, helpers) {
    const next = Number(to) || 0;
    if (next === number) return;
    api = helpers;
    lists.set(number, picks());
    number = next;
    const was = lists.get(next);
    if (!was) return;
    choose(was);
    drop();
    kept = { filters: was.filters };
  }
  // Another language, other entries: the wall is made anew, with what was picked.
  function drop() {
    if (!stand) return;
    kept = { filters: stand.filters.state() };
    stand.controls.dispose();
    stand = null;
  }

  function render(helpers) {
    api = helpers;
    const entries = api.entries();
    const phone = Parts.isPhone();
    const same = stand && stand.phone === phone && stand.entries.length === entries.length && stand.entries.every((entry, i) => entry === entries[i]);
    if (!same) {
      drop();
      comeBack();
      build(entries, phone);
      kept = null;
    } else {
      if (stand.version) stand.release.textContent = stand.version.textContent;
      stand.controls.repaint();
    }
    requestAnimationFrame(() => { if (stand?.phone && stand.root.isConnected && !pin) pinLine(); noteCard(); });
    return stand.root;
  }

  // From a skill's tag on an Aniimo's page: the list with every Aniimo that has a skill with it, and nothing else picked.
  function showTag(key, helpers) {
    api = helpers;
    lists.set(number, picks());
    number = Math.max(...lists.keys()) + 1;
    if (stand) {
      stand.clearAll();
      stand.filters.picked.tag.add(key);
      stand.filters.changed();
      stand.controls.repaint();
      stand.show();
    } else {
      for (const [name, value] of [["search", ""], ["area", "all"], ["season", "all"]]) api.setListChoice(name, value);
      kept = { filters: JSON.stringify({ tag: [key] }) };
    }
  }

  // Back from another page of the site (a guide, a profile): the browser made this page anew, the list stands as it was.
  let asked = false;
  function comeBack() {
    if (asked) return;
    asked = true;
    if (kept || window.performance.getEntriesByType("navigation")[0]?.type !== "back_forward") return;
    const was = lists.get(number);
    if (!was) return;
    kept = { filters: was.filters };
    choose(was);
  }
  window.addEventListener("pagehide", () => {
    if (!api) return;
    lists.set(number, picks());
    try {
      window.sessionStorage.setItem(KEPT, JSON.stringify({ lists: [...lists] }));
    } catch { /* not kept */ }
  });
  // The window crosses the phone's line (a tablet is turned): the list is made anew, with the card in sight before. That one
  // is noted while scrolling, the old place is gone when the change is told.
  let cardInSight = "";
  let noting = 0;
  function noteCard() {
    if (!stand?.root.isConnected) return;
    const cards = [...stand.wall.children].filter((node) => !node.gone);
    const line = 100 + Parts.barAbove();
    const scrolled = stand.wall.getBoundingClientRect().top < line;
    cardInSight = (scrolled && cards.find((node) => node.getBoundingClientRect().top >= line)?.card.face.id) || "";
  }
  window.addEventListener("scroll", () => {
    clearTimeout(noting);
    noting = setTimeout(noteCard, 150);
  }, { capture: true, passive: true });
  window.matchMedia(Parts.PHONE).addEventListener("change", () => {
    if (!stand?.root.isConnected) return;
    const id = cardInSight;
    api.redraw();
    if (id) requestAnimationFrame(() => showCard(id));
  });
  // For an entry of the history (app.js, rememberScrollPosition): the card pressed, else the one in sight.
  let pressed = "";
  function cardToKeep() {
    if (!stand?.root.isConnected) return "";
    noteCard();
    return pressed || cardInSight;
  }
  function showCard(id) {
    const node = stand?.root.isConnected && [...stand.wall.children].find((one) => one.card.face.id === id && !one.gone);
    node?.scrollIntoView({ block: "center" });
    return Boolean(node);
  }

  window.AniilogsList = Object.freeze({ render, leave, drop, showTag, goTo, cardToKeep, showCard, number: () => number, current: () => stand });
})();
