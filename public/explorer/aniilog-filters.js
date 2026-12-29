// The AniiLogs list's filters: what is picked, which forms fit it (AniilogsFilters.model), and how that is picked
// (AniilogsFilters.controls): one row on a wide screen, with the rarer ones behind "More filters", and one sheet on a phone.
//
// Every group has to fit. An Aniimo can have two elements and several Homeland abilities at once, so several picks there
// mean: it has all of them; "Any" makes one of each kind enough. An element or ability goes with no level (any), one or
// several (one of them). Role, evolution stage and special form: one hit is enough. What would leave nobody is dimmed,
// never blocked. Elements, abilities, roles, levels, stages and tags all come from the data: a new one turns up by itself.
(() => {
  "use strict";

  const Parts = window.AniilogsParts;
  const { el, button, icon, tooltip } = Parts;

  // ---- Sets of forms as bits, one per form, so a press on a filter is a few ANDs however many filters there are.
  const Bits = Object.freeze({
    none: (size) => new Uint32Array(Math.ceil(size / 32) || 1),
    all(size) { const bits = Bits.none(size); for (let i = 0; i < size; i += 1) Bits.add(bits, i); return bits; },
    add(bits, i) { bits[i >>> 5] |= 1 << (i & 31); },
    has: (bits, i) => (bits[i >>> 5] >>> (i & 31) & 1) === 1,
    and: (a, b) => a.map((word, i) => word & b[i]),
    or: (a, b) => a.map((word, i) => word | b[i]),
    meet: (a, b) => a.some((word, i) => (word & b[i]) !== 0),
    count(bits) { let sum = 0; for (let word of bits) for (; word; word &= word - 1) sum += 1; return sum; },
    where(size, test) { const bits = Bits.none(size); for (let i = 0; i < size; i += 1) if (test(i)) Bits.add(bits, i); return bits; },
  });

  const LEVELLED = Object.freeze(["element", "home"]);
  const CHOICES = Object.freeze(["role", "stage", "form"]);
  const SKILLS = Object.freeze(["mobility", "exploration", "core"]);
  const compare = (rule, value) => (rule.op === "<" ? value < rule.value : rule.op === "=" ? value === rule.value : value > rule.value);

  // The facts of a form (aniilog-list.js, factsOf): { counted, species, element: [{ key, name, level }], home: [the same],
  // role: { key, name } | null, stage, form, mobility: [{ key, name }], exploration, core, tagged: [[tag key, …] per skill],
  // stats: { id: value } }. `groups` says the known order of a kind's keys; whatever else the data has comes after them.
  function model(facts, { order = {}, tags = [], stats = [] } = {}) {
    const size = facts.length;
    const everyone = Bits.all(size);
    const counted = Bits.where(size, (i) => facts[i].counted);
    const speciesOf = (bits) => new Set(facts.filter((fact, i) => Bits.has(bits, i)).map((fact) => fact.species)).size;
    const listOf = (value) => (Array.isArray(value) ? value : value ? [value] : []);

    function collect(kind) {
      const found = new Map();
      facts.forEach((fact, i) => {
        for (const item of listOf(fact[kind])) {
          if (!found.has(item.key)) found.set(item.key, { key: item.key, name: item.name, entry: fact.entry, bits: Bits.none(size), levels: new Map() });
          const option = found.get(item.key);
          Bits.add(option.bits, i);
          if (!item.level) continue;
          if (!option.levels.has(item.level)) option.levels.set(item.level, Bits.none(size));
          Bits.add(option.levels.get(item.level), i);
        }
      });
      const known = order[kind] || [];
      const place = (key) => (known.includes(key) ? known.indexOf(key) : known.length);
      return new Map([...found].sort(([a], [b]) => place(a) - place(b)));
    }
    const options = Object.fromEntries([...LEVELLED, ...CHOICES, "mobility", "exploration"].map((kind) => [kind, collect(kind)]));
    const core = Bits.where(size, (i) => facts[i].core);
    const levels = Array.from({ length: Math.max(4, ...LEVELLED.flatMap((kind) => [...options[kind].values()].flatMap((option) => [...option.levels.keys()]))) }, (_, i) => i + 1);
    // the most of a kind that one Aniimo has
    const most = Object.fromEntries(LEVELLED.map((kind) => [kind, Math.max(1, ...facts.map((fact) => fact[kind].length))]));

    // Tags sit on skills: two tags have to be on one and the same skill, unless "Across its skills" is on.
    const owners = [];
    const skillsWith = new Map();
    const skillCount = facts.reduce((sum, fact) => sum + fact.tagged.length, 0);
    facts.forEach((fact, i) => fact.tagged.forEach((keys) => {
      for (const key of keys) {
        if (!skillsWith.has(key)) skillsWith.set(key, Bits.none(skillCount));
        Bits.add(skillsWith.get(key), owners.length);
      }
      owners.push(i);
    }));
    function formsOfSkills(skills) {
      const bits = Bits.none(size);
      skills.forEach((word, at) => { for (let i = at * 32; word; word >>>= 1, i += 1) if (word & 1) Bits.add(bits, owners[i]); });
      return bits;
    }
    const tagBits = new Map([...skillsWith].map(([key, skills]) => [key, formsOfSkills(skills)]));

    const picked = {
      element: new Map(), home: new Map(),          // key -> Set of levels, empty: any level
      role: new Set(), stage: new Set(), form: new Set(), tag: new Set(),
      stats: [],                                     // { stat, op: ">" | "=" | "<", value }
      mobility: "", exploration: "", core: "",       // "" any · "has" · "none" · a skill's key
      any: false, across: false,
    };
    let search = everyone;   // what the search word and the area leave

    // ---- What each group leaves
    const ofPick = (kind, key, wanted) => {
      const option = options[kind].get(key);
      if (!option) return Bits.none(size);
      return wanted.size ? [...wanted].reduce((bits, level) => Bits.or(bits, option.levels.get(level) || Bits.none(size)), Bits.none(size)) : option.bits;
    };
    const levelled = (kind, map) => {
      if (!map.size) return everyone;
      const each = [...map].map(([key, wanted]) => ofPick(kind, key, wanted));
      return each.reduce(picked.any ? Bits.or : Bits.and);
    };
    const oneOf = (kind, keys) => ([...keys].length ? [...keys].map((key) => options[kind].get(key)?.bits || Bits.none(size)).reduce(Bits.or) : everyone);
    const tagged = (keys, across = picked.across) => {
      const wanted = [...keys];
      if (!wanted.length) return everyone;
      if (across || wanted.length === 1) return wanted.map((key) => tagBits.get(key) || Bits.none(size)).reduce(Bits.and);
      return formsOfSkills(wanted.map((key) => skillsWith.get(key) || Bits.none(skillCount)).reduce(Bits.and));
    };
    const skill = (kind) => {
      const wanted = picked[kind];
      if (!wanted) return everyone;
      const having = kind === "core" ? core : [...options[kind].values()].map((option) => option.bits).reduce(Bits.or, Bits.none(size));
      if (wanted === "has") return having;
      if (wanted === "none") return Bits.where(size, (i) => !Bits.has(having, i));
      return options[kind].get(wanted)?.bits || Bits.none(size);
    };
    const ruled = () => (picked.stats.length
      ? Bits.where(size, (i) => picked.stats.every((rule) => { const value = facts[i].stats[rule.stat]; return Number.isFinite(value) && compare(rule, value); }))
      : everyone);
    const groups = {
      element: () => levelled("element", picked.element), home: () => levelled("home", picked.home),
      role: () => oneOf("role", picked.role), stage: () => oneOf("stage", picked.stage), form: () => oneOf("form", picked.form),
      tag: () => tagged(picked.tag), stats: ruled,
      mobility: () => skill("mobility"), exploration: () => skill("exploration"), core: () => skill("core"),
    };

    let left = {};
    let filtersOnly = everyone;
    let result = everyone;
    function work() {
      left = Object.fromEntries(Object.entries(groups).map(([kind, leaves]) => [kind, leaves()]));
      filtersOnly = Object.values(left).reduce(Bits.and, everyone);
      result = Bits.and(filtersOnly, search);
    }
    const besides = (kind) => Object.entries(left).reduce((bits, [other, leaves]) => (other === kind ? bits : Bits.and(bits, leaves)), search);

    // ---- Picking
    // With "All" no more of a kind than an Aniimo can have: one more takes the place of the oldest. Says which went.
    function trim(kind, room, map = picked[kind]) {
      const gone = [];
      while (!picked.any && map.size > room) {
        const [first] = map.keys();
        gone.push(first);
        map.delete(first);
      }
      return gone;
    }
    function put(kind, key, wanted, map = picked[kind]) {
      const gone = map.has(key) ? [] : trim(kind, most[kind] - 1, map);
      map.set(key, wanted);
      return gone;
    }
    const several = () => LEVELLED.some((kind) => picked[kind].size > 1);

    const api = {
      facts, size, options, levels, most, tags, statNames: stats, picked, put, trim, several,
      levelsOf: (kind, key) => [...(options[kind].get(key)?.levels.keys() || [])].sort((a, b) => a - b),
      setSearch(bits) { search = bits || everyone; work(); },
      // A switch that is out of sight is back at its start: nothing works on unseen.
      changed() {
        if (!several()) picked.any = false;
        if (picked.tag.size < 2) picked.across = false;
        work();
      },
      clear() {
        for (const kind of [...LEVELLED, ...CHOICES, "tag"]) picked[kind].clear();
        for (const kind of SKILLS) picked[kind] = "";
        picked.stats.length = 0;
        picked.any = picked.across = false;
        work();
      },
      fits: (i) => Bits.has(result, i),
      count: () => Bits.count(Bits.and(result, counted)),
      total: Bits.count(counted),
      species: () => speciesOf(Bits.and(result, counted)),   // different ones: a Prismana form with a card of its own is none more
      allSpecies: speciesOf(counted),
      anyone: () => result.some(Boolean),
      behind: () => picked.stage.size + picked.form.size + picked.tag.size + picked.stats.length + SKILLS.filter((kind) => picked[kind]).length,
      active: () => picked.element.size + picked.home.size + picked.role.size + api.behind(),
      asked: (kind, key) => picked[kind].has(key),
      // Would this pick leave nobody?
      nobody(kind) {
        const others = besides(kind);
        if (LEVELLED.includes(kind)) return (key, wanted) => { const map = new Map(picked[kind]); put(kind, key, wanted, map); return !Bits.meet(levelled(kind, map), others); };
        if (kind === "tag") return (key) => !Bits.meet(tagged([...picked.tag, key]), others);
        return (key) => !Bits.meet(oneOf(kind, [...picked[kind], key]), others);
      },
      // Nobody fits: would the other setting of a switch help?
      helps(switchName) {
        const was = picked[switchName];
        picked[switchName] = true;
        work();
        const found = api.anyone();
        picked[switchName] = was;
        work();
        return found;
      },
      state: () => JSON.stringify({
        element: [...picked.element].map(([key, wanted]) => [key, [...wanted]]), home: [...picked.home].map(([key, wanted]) => [key, [...wanted]]),
        role: [...picked.role], stage: [...picked.stage], form: [...picked.form], tag: [...picked.tag], stats: picked.stats,
        mobility: picked.mobility, exploration: picked.exploration, core: picked.core, any: picked.any, across: picked.across,
      }),
      load(text) {
        let kept = null;
        try { kept = JSON.parse(text); } catch { /* nothing kept */ }
        if (!kept || typeof kept !== "object") return;
        api.clear();
        for (const kind of LEVELLED) for (const [key, wanted] of listOf(kept[kind])) if (options[kind].has(key)) picked[kind].set(key, new Set(wanted));
        for (const kind of CHOICES) for (const key of listOf(kept[kind])) if (options[kind].has(key)) picked[kind].add(key);
        for (const key of listOf(kept.tag)) if (tagBits.has(key)) picked.tag.add(key);
        for (const rule of listOf(kept.stats)) if (Number.isFinite(rule?.value)) picked.stats.push(rule);
        for (const kind of SKILLS) picked[kind] = String(kept[kind] || "");
        picked.any = Boolean(kept.any);
        picked.across = Boolean(kept.across);
        api.changed();
      },
    };
    work();
    return api;
  }

  // The levels in as few signs as possible, for an icon's corner: 3 · 3+ (3 and up) · 1-3 · 1,3
  function shortLevels(wanted, all) {
    const list = [...wanted].sort((a, b) => a - b);
    const run = list.length > 1 && list.every((level, i) => !i || all.indexOf(level) === all.indexOf(list[i - 1]) + 1);
    if (!run) return list.join(",");
    return list[list.length - 1] === all[all.length - 1] ? `${list[0]}+` : `${list[0]}-${list[list.length - 1]}`;
  }

  // ---- The controls. helpers: the page's own (aniilogPageApi); words: { role(key) -> { name, text }, home(key) -> text };
  // onChange: after every change of a filter. Gives back { bar, status, … }; dispose() takes away what lies outside the page.
  let count = 0;
  function controls(filters, api, { phone, words, onChange, scroller }) {
    const { picked } = filters;
    const t = (text) => api.translate(text);
    const say = (text, values) => api.format(text, values);
    const own = (node) => { node.dataset.i18nSkip = ""; return node; };   // words that are already in the page's language
    const nameOf = (kind, key) => (kind === "role" ? words.role(key).name : t(filters.options[kind].get(key)?.name || key));
    const ending = new AbortController();
    const on = (target, name, run, options = {}) => target.addEventListener(name, run, { ...options, signal: ending.signal });
    const id = `aniilogFilters${count += 1}`;

    // paint: what a press shows at once; dim: which others would leave nobody, a moment later.
    const paint = [];
    const dims = [];
    let dimming = 0;
    function repaint() {
      for (const run of paint) run();
      clearTimeout(dimming);
      dimming = setTimeout(dim, 0);
    }
    function dim() {
      const nobody = {};
      const of = (kind) => (nobody[kind] ||= filters.nobody(kind));
      for (const run of dims) run(of);
    }
    let swapped = null;   // a pick that had to make room: { kind, out, by }, said until the next change
    function changed() {
      filters.changed();
      onChange();
      repaint();
      swapped = null;
    }

    const pressed = (node, isOn) => {
      node.setAttribute("aria-pressed", "false");
      paint.push(() => node.setAttribute("aria-pressed", String(isOn())));
      return node;
    };
    const coloured = (node, name) => { node.style.setProperty("--el", Parts.iconColor(name)); return node; };

    // ---- Chips: roles, stages, forms, tags
    function chip(kind, key, label, { sign = "", small = "" } = {}) {
      const node = button(`al-chip${sign ? "" : " af-plain"}`, sign ? icon(sign) : null, el("span", "", label), small ? own(el("small", "", small)) : null);
      if (sign) coloured(node, sign);
      node.addEventListener("click", () => {
        if (!picked[kind].delete(key)) picked[kind].add(key);
        changed();
      });
      dims.push((nobody) => node.classList.toggle("is-none", !picked[kind].has(key) && nobody(kind)(key)));
      return pressed(node, () => picked[kind].has(key));
    }

    function group(kind, title, chips, ...more) {
      const node = el("div", `af-group af-group--${kind}`, el("span", "af-title", el("span", "af-name", title)), el("div", `al-chips al-chips--${kind}`, ...chips), ...more);
      node.setAttribute("role", "group");
      node.setAttribute("aria-label", title);
      return node;
    }

    // Two answers to one question ("All | Any"); out of sight until the question comes up.
    function choice(className, label, options, now, pick, title = "") {
      const node = own(el("span", `af-match${className}`, title ? el("small", "", t(title)) : null, ...options.map(([text, value]) => {
        const answer = button("", t(text));
        answer.addEventListener("click", () => { pick(value); changed(); });
        return pressed(answer, () => now() === value);
      })));
      node.setAttribute("role", "group");
      node.setAttribute("aria-label", t(label));
      node.hidden = true;
      return node;
    }

    // What is asked for, in the page's language: "Fire 3+ and Dark", "Fire or Earth + Hauling or Play".
    function asks() {
      const list = new Intl.ListFormat(document.documentElement.lang || "en", { type: picked.any ? "disjunction" : "conjunction" });
      return LEVELLED.filter((kind) => picked[kind].size)
        .map((kind) => list.format([...picked[kind]].map(([key, wanted]) => (wanted.size ? `${nameOf(kind, key)} ${shortLevels(wanted, filters.levelsOf(kind, key))}` : nameOf(kind, key)))))
        .join(" + ");
    }
    // Two or more of a kind: all of them, or is one enough? One switch for both kinds, after everything else, so nothing moves for it.
    function match() {
      const node = choice("", "Match: all of them or any of them", [["All", false], ["Any", true]], () => picked.any, (value) => {
        picked.any = value;
        for (const kind of LEVELLED) {
          const out = filters.trim(kind, filters.most[kind]);
          if (out.length) swapped = { kind, out };
        }
      }, "Must have");
      paint.push(() => {
        node.hidden = !filters.several();
        if (node.hidden) node.removeAttribute("title");
        else node.title = asks();
      });
      return node;
    }
    function swapNote(kind) {
      if (swapped?.kind !== kind) return "";
      const values = { count: filters.most[kind], name: swapped.out.map((key) => nameOf(kind, key)).join(", ") };
      if (phone) return say("{count} at most: {name} is off", values);
      return kind === "home" ? say("No Aniimo has more than {count} Homeland abilities, so {name} is off.", values)
        : say("No Aniimo has more than {count} elements, so {name} is off.", values);
    }

    // ---- An element or a Homeland ability: its icon switches it on and off; its levels stand in a small box under it
    // (a wide screen) or in a line under the group (a phone).
    let shown = null;   // the box that is open
    // The straight way from an icon to a number in its box may lead over the neighbour. As long as the mouse heads for
    // the open box, that box stays and no other one opens.
    let trail = [];
    let heading = 0;
    function heads(event) {
      if (event.pointerType !== "mouse" || !shown) { trail = []; return; }
      trail = [...trail.filter((point) => event.timeStamp - point.time < 160), { x: event.clientX, y: event.clientY, time: event.timeStamp }];
      const [first, last] = [trail[0], trail[trail.length - 1]];
      const box = shown.querySelector(".af-pop").getBoundingClientRect();
      const [dx, dy] = [last.x - first.x, last.y - first.y];
      if (dy < 1 || last.y > box.top) return;
      const x = last.x + (dx * (box.top - last.y)) / dy;
      if (x > box.left - 30 && x < box.right + 30) heading = performance.now() + 260;
    }

    function pick(kind, option, lines) {
      const { key, name } = option;   // the name is in the page's language, the key is what icons and colours go by
      const map = picked[kind];
      const all = filters.levelsOf(kind, key);
      const said = own(el("b", "af-said"));
      const face = own(button("al-chip", icon(key), el("span", "", t(name)), said));
      const set = (wanted) => {
        const out = wanted ? filters.put(kind, key, wanted) : (map.delete(key), []);
        swapped = out.length ? { kind, out, by: key } : null;
        changed();
      };
      pressed(face, () => map.has(key));

      const any = own(button("af-level is-any", t("Any")));
      any.setAttribute("aria-label", say("Any level of {name}", { name: t(name) }));
      any.addEventListener("click", () => set(new Set()));
      pressed(any, () => map.has(key) && !map.get(key).size);
      const row = el("span", "af-levels", any, ...filters.levels.map((level) => {
        const node = own(button("af-level", String(level)));
        node.setAttribute("aria-label", `${t(name)} ${level}`);
        node.disabled = !all.includes(level);
        if (node.disabled) node.title = say("No Aniimo has {name} at level {level}", { name: t(name), level });
        else dims.push((nobody) => node.classList.toggle("is-none", !map.get(key)?.has(level) && nobody(kind)(key, new Set([level]))));
        node.addEventListener("click", () => {
          const wanted = map.get(key);
          if (!wanted) { set(new Set([level])); return; }
          if (!wanted.delete(level)) wanted.add(level);
          if (all.length > 1 && wanted.size === all.length) wanted.clear();   // all of them on, or the last one off: any level
          changed();
        });
        return pressed(node, () => Boolean(map.get(key)?.has(level)));
      }));
      row.style.setProperty("--n", filters.levels.length);
      row.setAttribute("role", "group");
      own(row).setAttribute("aria-label", say("{name}: level", { name: t(name) }));

      const box = coloured(el("span", "af-pick", face), key);
      paint.push(() => {
        const wanted = map.get(key);
        box.classList.toggle("is-on", Boolean(wanted));
        said.textContent = wanted?.size ? shortLevels(wanted, all) : "";
        said.classList.toggle("is-long", said.textContent.length > 4);
        face.setAttribute("aria-label", !wanted ? t(name) : wanted.size
          ? say("{name}, level {levels}", { name: t(name), levels: [...wanted].sort((a, b) => a - b).join(", ") })
          : say("{name}, any level", { name: t(name) }));
      });
      dims.push((nobody) => box.classList.toggle("is-none", !map.has(key) && nobody(kind)(key, new Set())));

      if (lines) {
        const line = coloured(el("div", "af-line", icon(key), el("span", "", name), row), key);
        line.hidden = true;
        paint.push(() => { line.hidden = !map.has(key); });
        lines.append(line);
        face.addEventListener("click", () => {
          set(map.has(key) ? null : new Set());
          if (map.has(key)) line.scrollIntoView({ block: "nearest" });
        });
        return box;
      }

      // Right under the icon for a mouse; with a finger or the keyboard under the whole row, so that it covers no filter.
      const note = own(el("p", "af-swap"));
      const text = words.home(key);
      const pop = el("div", "af-pop", el("strong", "", el("span", "", name), " ", el("small", "", "level"), own(el("kbd", "", "↓"))), row, note,
        text ? el("p", "", kind === "home" ? null : el("span", "", "In Homeland:"), kind === "home" ? null : " ", api.gameTextNode(el("span"), text.text, text.uid)) : null);
      note.hidden = true;
      paint.push(() => {
        const first = map.keys().next().value;
        note.textContent = swapped?.by === key ? swapNote(kind)
          : !map.has(key) && !picked.any && map.size >= filters.most[kind] ? say("Takes the place of {name}", { name: nameOf(kind, first) }) : "";
        note.hidden = !note.textContent;
      });
      box.append(pop);
      let timer = 0;
      const wait = (run, time) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          const more = shown ? heading - performance.now() : 0;
          if (more > 0) wait(run, more);
          else run();
        }, time);
      };
      for (const node of row.children) node.tabIndex = -1;
      face.setAttribute("aria-expanded", "false");
      face.setAttribute("aria-keyshortcuts", "ArrowDown");
      const open = (how = "mouse") => {
        clearTimeout(timer);
        if (!box.isConnected) return;
        if (shown !== box) shown?.shut();
        shown = box;
        box.classList.add("is-open");
        box.classList.toggle("by-key", how === "key");
        face.setAttribute("aria-expanded", "true");
        const zoom = Parts.zoomOf(box);
        const at = box.getBoundingClientRect();
        const width = pop.offsetWidth;
        const under = how === "mouse" ? at.bottom : controlsApi.bar.getBoundingClientRect().bottom;
        pop.style.left = `${Math.max(10, Math.min((at.left + at.right) / 2 / zoom - width / 2, window.innerWidth / zoom - width - 24)) - at.left / zoom}px`;
        pop.style.top = `${(under - at.top) / zoom + 7}px`;
        if (how !== "mouse") intoSight(pop);
      };
      let quiet = false;
      box.shut = () => {
        clearTimeout(timer);
        if (shown === box) shown = null;
        box.classList.remove("is-open", "by-key");
        face.setAttribute("aria-expanded", "false");
      };
      box.back = () => {
        if (box.contains(document.activeElement)) { quiet = true; face.focus(); quiet = false; }
        box.shut();
      };
      box.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") wait(open, 110); });
      box.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse") wait(box.shut, 200); });
      face.addEventListener("focus", () => { if (!quiet && face.matches(":focus-visible") && shown !== box) open("key"); });
      box.addEventListener("focusout", (event) => { if (!box.contains(event.relatedTarget) && !box.matches(":hover")) box.shut(); });
      box.addEventListener("keydown", (event) => {
        const list = [...row.querySelectorAll("button:enabled")];
        const at = list.indexOf(document.activeElement);
        const to = {
          ArrowDown: at < 0 ? list.find((node) => node.getAttribute("aria-pressed") === "true") || list[0] : list[at],
          ArrowUp: at < 0 ? null : face,
          ArrowRight: at < 0 ? null : list[(at + 1) % list.length],
          ArrowLeft: at < 0 ? null : list[(at - 1 + list.length) % list.length],
        }[event.key];
        if (!to) return;
        event.preventDefault();
        if (shown !== box) open("key");
        to.focus();
      });
      face.addEventListener("click", (event) => {
        const finger = Boolean(event.pointerType) && event.pointerType !== "mouse";
        const how = finger ? "finger" : event.detail ? "mouse" : "key";
        if (finger && map.has(key) && shown !== box) { open(how); return; }   // on already: a tap shows its levels first
        set(map.has(key) ? null : new Set());
        if (map.has(key)) { if (shown !== box) open(how); } else if (finger) box.shut();
      });
      return box;
    }

    function levelled(kind, title) {
      const lines = phone ? el("div", "af-lines") : null;
      const node = group(kind, title, [...filters.options[kind].values()].map((option) => pick(kind, option, lines)), lines);
      const usual = phone ? "tap one to pick its level" : "& level";
      const hint = own(el("small", "af-hint", t(usual)));
      node.querySelector(".af-title").append(hint);
      paint.push(() => {
        const note = phone ? swapNote(kind) : "";
        hint.textContent = note || t(usual);
        hint.classList.toggle("is-said", Boolean(note));
      });
      return node;
    }

    function main() {
      const roles = group("role", "Role", [...filters.options.role.values()].map((option) => {
        const { name, text } = words.role(option.key);
        const node = chip("role", option.key, own(el("span", "", name)), { sign: option.name });
        own(node).setAttribute("aria-label", name);
        if (text && !phone) tooltip(node, (box) => box.append(Parts.pill(option.name, own(el("span", "", name))), el("p", "", text)), { delay: 250 });
        return node;
      }));
      const home = levelled("home", phone ? "Homeland abilities" : "Homeland");
      home.setAttribute("aria-label", "Homeland abilities");
      const about = button("af-about", own(el("span", "", "i")));
      about.setAttribute("aria-label", "About Homeland abilities");
      tooltip(about, (box) => box.append(el("h4", "", "Homeland abilities"),
        el("p", "", "What an Aniimo can do in Homeland besides its element. Fire, Water and the other elements work there too, with the same level, so filter by element for those.")));
      const title = home.querySelector(".af-title");
      if (phone) title.firstChild.after(about);
      else title.append(about);
      return [roles, levelled("element", "Element"), home];
    }

    // ---- The rest: evolution stage, special forms, base stats, skills, skill tags
    function skillSelect(kind, title, texts = ["Has any", "None"]) {
      const node = el("select", "catalog-sort-select");
      const option = (value, text) => { const item = el("option", "", text); item.value = value; node.append(item); };
      option("", "Any");
      option("has", texts[0]);
      option("none", texts[1]);
      for (const item of [...(filters.options[kind]?.values() || [])].map((one) => [one.key, t(one.name)]).sort((a, b) => a[1].localeCompare(b[1]))) option(...item);
      node.addEventListener("change", () => { picked[kind] = node.value; changed(); });
      node.setAttribute("aria-label", title);
      paint.push(() => { node.value = picked[kind]; });
      return el("label", "af-field", el("span", "", title), node);
    }

    function statRules() {
      const select = (className, label, options) => {
        const node = el("select", `catalog-sort-select ${className}`, ...options.map(([value, text]) => { const item = el("option", "", text); item.value = value; return item; }));
        node.setAttribute("aria-label", label);
        return node;
      };
      const stat = select("af-stat", "Base stat", filters.statNames.map((one) => [one.id, one.label]));
      const comparison = select("af-op", "Stat comparison", [">", "=", "<"].map((sign) => [sign, sign]));
      const value = el("input", "af-value");
      value.type = "number";
      value.inputMode = "numeric";
      value.placeholder = "Value";
      value.setAttribute("aria-label", "Stat value");
      const add = button("af-add", "Add");
      add.disabled = true;
      const rules = el("div", "al-chips af-rules");
      value.addEventListener("input", () => { add.disabled = value.value === ""; });
      add.addEventListener("click", () => {
        if (value.value === "") return;
        const rule = { stat: stat.value, op: comparison.value, value: Number(value.value) };
        if (!picked.stats.some((one) => one.stat === rule.stat && one.op === rule.op && one.value === rule.value)) picked.stats.push(rule);
        value.value = "";
        value.focus();
        add.disabled = true;
        changed();
      });
      value.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); add.click(); } });
      paint.push(() => {
        const at = [...rules.children].indexOf(document.activeElement);
        rules.replaceChildren(...picked.stats.map((rule, i) => {
          const label = `${t(filters.statNames.find((one) => one.id === rule.stat)?.label || rule.stat)} ${rule.op} ${rule.value}`;
          const node = own(button("al-chip af-plain", rule.stat === filters.statNames[0]?.id ? null : Parts.statIcon(rule.stat), el("span", "", label), el("span", "af-x", "✕")));
          node.setAttribute("aria-pressed", "true");
          node.setAttribute("aria-label", say("Remove {rule}", { rule: label }));
          node.addEventListener("click", () => { picked.stats.splice(i, 1); changed(); });
          return node;
        }));
        rules.hidden = !picked.stats.length;
        if (at >= 0) (rules.children[Math.min(at, rules.children.length - 1)] || value).focus();
      });
      rules.hidden = true;
      return el("div", "af-group af-group--stats", el("span", "af-title", "Base stats"), el("div", "af-rule", stat, comparison, value, add), rules);
    }

    function rest() {
      // Two or more tags: on one and the same skill, or spread over its skills? Beside the title, before the tags have run out.
      const how = choice(" af-how", "How the chosen tags must match", [["On one skill", false], ["Across its skills", true]], () => picked.across, (value) => { picked.across = value; });
      const tags = group("tag", "Skill tags", filters.tags.map((tag) => {
        const node = chip("tag", tag.id, tag.label, { small: String(tag.count) });
        node.title = say(`{count} Aniimo have a {tag} skill`, { count: tag.count, tag: t(tag.label) });
        return node;
      }));
      tags.querySelector(".af-title").append(how);
      paint.push(() => { how.hidden = picked.tag.size < 2; });
      const plain = (kind, title) => (filters.options[kind].size ? group(kind, title, [...filters.options[kind].values()].map((option) => chip(kind, option.key, option.name))) : null);
      return [
        el("div", "af-col", plain("stage", "Evolution stage"), plain("form", "Special forms"),
          el("div", "af-group af-group--skills", el("span", "af-title", "Skills"), skillSelect("mobility", "Mobility skill"), skillSelect("exploration", "Exploration skill"),
            skillSelect("core", "Core skill", ["Has a core skill", "No core skill"])),
          statRules()),
        el("div", "af-col", tags),
      ];
    }

    // ---- Where it all stands
    const number = (node, value) => {
      node.querySelector("b")?.remove();
      if (value) node.append(own(el("b", "", String(value))));
    };
    // One short line for a screen reader, a moment after the last change.
    const status = own(el("span", "af-status"));
    status.setAttribute("role", "status");
    let telling = 0;
    paint.push(() => {
      clearTimeout(telling);
      telling = setTimeout(() => {
        const now = say("{count} of {total} Aniimo", { count: filters.count(), total: filters.total });
        if (status.textContent !== now) status.textContent = now;
      }, 500);
    });

    const controlsApi = {
      bar: null, status, repaint, open() {}, leave() {}, dispose() { ending.abort(); shown?.shut(); clearTimeout(dimming); clearTimeout(telling); },
      clear() { filters.clear(); changed(); },
      // Nobody fits: what would help, and only if it does.
      ways() {
        const list = [];
        const way = (switchName, text) => {
          if (!filters.helps(switchName)) return;
          list.push({ text, go() { picked[switchName] = true; changed(); controlsApi.toSwitch(switchName); } });
        };
        if (!picked.any && filters.several()) way("any", "Show those with any of them");
        if (!picked.across && picked.tag.size > 1) way("across", "Look for the tags across its skills");
        return list;
      },
      toSwitch() {}, onSheetClosed() {}, tell(run) { paint.push(run); },
    };
    const floor = () => {
      const menu = document.querySelector(".bottom-tabs");
      const at = menu?.getBoundingClientRect();
      return (at?.height && getComputedStyle(menu).display !== "none" ? at.top : window.innerHeight) - 10;
    };
    function intoSight(node) {
      const over = node.getBoundingClientRect().bottom - floor();
      if (over > 0) scroller().scrollBy({ top: over, behavior: Parts.isCalm() ? "auto" : "smooth" });
    }
    const reset = button("al-clear", "Clear");
    let shut = null;
    reset.hidden = true;
    reset.addEventListener("click", () => {
      const focused = document.activeElement === reset;
      controlsApi.clear();
      if (focused) (phone ? shut : controlsApi.bar.querySelector("button")).focus({ preventScroll: true });
    });
    paint.push(() => { reset.hidden = !filters.active(); });

    if (phone) sheet();
    else wideRow();
    repaint();
    return controlsApi;

    function wideRow() {
      const more = button("af-more", el("span", "af-long", "More filters"), el("span", "af-short", "More"));
      const panel = el("div", "af-panel", ...rest());
      const hold = el("div", "af-hold", more, panel);
      panel.id = id;
      panel.hidden = true;
      panel.setAttribute("role", "region");
      panel.setAttribute("aria-label", "More filters");
      more.setAttribute("aria-expanded", "false");
      more.setAttribute("aria-controls", id);
      paint.push(() => number(more, filters.behind()));
      const show = (open) => {
        panel.hidden = !open;
        more.setAttribute("aria-expanded", String(open));
        if (!open) return;
        const zoom = Parts.zoomOf(hold);
        let at = hold.getBoundingClientRect();
        const low = 300 - (floor() - at.bottom);
        if (low > 0) {   // too little room under it (a phone on its side): bring the row up
          scroller().scrollTop += Math.min(low, Math.max(0, at.top - scroller().getBoundingClientRect().top - 8));
          at = hold.getBoundingClientRect();
        }
        panel.style.left = `${Math.max((scroller().getBoundingClientRect().left - at.left) / zoom + 10, Math.min(0, (bar.getBoundingClientRect().right - at.left) / zoom - panel.offsetWidth))}px`;
        panel.style.maxHeight = `${Math.max(160, (floor() - at.bottom) / zoom - 12)}px`;
      };
      more.addEventListener("click", () => show(panel.hidden));
      // Tab leads out of it: it closes, nothing is focused behind it.
      hold.addEventListener("focusout", (event) => { if (!panel.hidden && event.relatedTarget && !hold.contains(event.relatedTarget)) show(false); });
      // Beside the open panel, or beside a small box with a finger: that press only closes it, it opens no card there.
      let eaten = 0;
      on(window, "pointerdown", (event) => {
        eaten = 0;
        const outside = !bar.contains(event.target);
        if (!panel.hidden && !hold.contains(event.target)) { show(false); if (outside) eaten = event.timeStamp; }
        if (shown && !shown.contains(event.target)) { shown.shut(); if (outside && event.pointerType !== "mouse") eaten = event.timeStamp; }
      }, { capture: true });
      on(window, "click", (event) => {
        if (!eaten || event.timeStamp - eaten > 1500 || bar.contains(event.target)) return;
        eaten = 0;
        event.preventDefault();
        event.stopPropagation();
      }, { capture: true });
      on(window, "keydown", (event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        if (shown) shown.back();
        else if (!panel.hidden) { show(false); more.focus(); }
      });
      const [role, element, home] = main();
      const bar = controlsApi.bar = el("div", "al-filters", el("div", "af-row", role, element), el("div", "af-row", home, hold, match(), reset));
      bar.addEventListener("pointermove", heads);
      controlsApi.open = () => show(true);
      controlsApi.leave = () => { show(false); shown?.shut(); eaten = 0; };   // the next page's first press is its own
      controlsApi.toSwitch = (name) => (name === "any" ? bar.querySelectorAll(".af-row > .af-match button")[1] : more).focus();

      // The row fits itself: step by step (t1 to t7, aniilog-list.css) it gives up what is missed least, until everything
      // stands in one line; if even that is not enough, it takes two. "Must have", "Clear" and the number on "More filters"
      // always have their place in this, so nothing moves once something is picked. So it holds in every language, on every
      // screen and for every element still to come.
      const fit = () => {
        if (!bar.clientWidth) return;
        const stuck = bar.classList.contains("is-stuck");
        const fits = () => [...bar.children].slice(bar.classList.contains("is-two") ? 0 : 1)
          .every((row) => row.lastElementChild.offsetLeft + row.lastElementChild.offsetWidth + (row === bar.lastElementChild ? 38 : 8) <= bar.clientWidth);
        let done = false;
        for (const two of ["", " is-two"]) {
          for (let step = 0; step <= 7 && !done; step += 1) {
            bar.className = `al-filters is-measured${two}${Array.from({ length: step }, (_, i) => ` t${i + 1}`).join("")}`;
            done = fits();
          }
        }
        bar.classList.toggle("is-stuck", stuck);
        bar.classList.toggle("is-wrapped", !done);
        bar.classList.remove("is-measured");
      };
      let last = "";
      const refit = () => {
        const now = `${bar.clientWidth}|${[...bar.querySelectorAll(".af-title, .af-row > .af-group--role .al-chip, .af-more > span, .af-match, .al-clear")].map((node) => node.textContent).join("|")}`;
        if (now === last) return;
        last = now;
        fit();
        if (!panel.hidden) show(true);
      };
      const watch = new ResizeObserver(refit);
      watch.observe(bar);
      let soon = 0;
      const translated = new MutationObserver(() => {   // another language's words come a moment later
        cancelAnimationFrame(soon);
        soon = requestAnimationFrame(refit);
      });
      translated.observe(bar, { subtree: true, childList: true, characterData: true });
      ending.signal.addEventListener("abort", () => { watch.disconnect(); translated.disconnect(); });
      document.fonts?.ready.then(() => { last = ""; refit(); });
    }

    // The sheet: from the bottom, over the list, wherever one has scrolled to. Closing it shows the hits from the first
    // one on or, with nothing changed in the end, the same place as before.
    function sheet() {
      const dialog = el("dialog", "af-sheet");
      const done = own(button("af-done"));
      const body = el("div", "af-body", ...main(), ...rest());
      const means = own(el("p", "af-means"));
      shut = own(button("af-close", "✕"));
      shut.setAttribute("aria-label", t("Close"));
      dialog.setAttribute("aria-label", "Filters");
      dialog.append(el("header", "", el("h2", "", "Filters"), reset, shut), body, el("footer", "", means, match(), done));
      means.hidden = true;
      let was = "";
      let place = 0;
      paint.push(() => {
        means.hidden = !filters.several();
        means.textContent = means.hidden ? "" : asks();
        const found = filters.count();
        done.textContent = filters.anyone() ? say("Show {count} of {total}", { count: found, total: filters.total }) : t("Nothing fits");
        done.disabled = !filters.anyone();
      });
      // As many next to each other as their names allow, in as few rows as that takes, the last one as full as can be:
      // 9 is 5 + 4, 12 is 4 + 4 + 4. Where a name is too long to stand beside its levels, it stands over them, in every line.
      const pen = document.createElement("canvas").getContext("2d");
      const wide = (text, font) => { pen.font = `${font} ${getComputedStyle(dialog).fontFamily}`; return pen.measureText(text).width; };
      const columns = () => {
        for (const box of dialog.querySelectorAll(".al-chips--role, .al-chips--element, .al-chips--home")) {
          const chips = [...box.querySelectorAll(".al-chip")];
          const width = Math.max(...chips.map((node) => node.querySelector("span").offsetWidth)) + 8;
          const side = Math.max(2, Math.min(6, Math.floor((box.clientWidth + 6) / (width + 6))));
          box.style.setProperty("--n", Math.ceil(chips.length / Math.ceil(chips.length / side)));
        }
        const longest = Math.max(...LEVELLED.flatMap((kind) => [...filters.options[kind].values()].map((option) => wide(t(option.name), "600 14px"))));
        dialog.classList.toggle("is-stacked", longest + wide(t("Any"), "700 15px") + 66 + filters.levels.length * 42 > body.clientWidth - 28);
      };
      on(window, "resize", () => { if (dialog.open) columns(); });
      const close = () => dialog.close();
      done.addEventListener("click", close);
      shut.addEventListener("click", close);
      dialog.addEventListener("click", (event) => { if (event.target === dialog) close(); });
      dialog.addEventListener("cancel", (event) => { if (Parts.closeTips()) event.preventDefault(); });   // the way back closes a tooltip first
      dialog.addEventListener("close", () => {
        opener.closest(".al")?.append(status);
        if (filters.state() !== was) controlsApi.onSheetClosed();
        else window.scrollTo(0, place);
        dialog.remove();
      });
      const opener = button("af-open", "Filters");
      opener.addEventListener("click", () => controlsApi.open());
      paint.push(() => number(opener, filters.active()));
      controlsApi.bar = opener;
      controlsApi.open = () => {
        was = filters.state();
        place = window.scrollY;
        document.body.append(dialog);
        repaint();
        dialog.append(status);
        dialog.showModal();
        columns();
        requestAnimationFrame(columns);
        body.scrollTop = 0;
      };
      controlsApi.toSwitch = () => opener.focus({ preventScroll: true });
      ending.signal.addEventListener("abort", () => dialog.remove());
    }
  }

  window.AniilogsFilters = Object.freeze({ Bits, model, controls, shortLevels });
})();
