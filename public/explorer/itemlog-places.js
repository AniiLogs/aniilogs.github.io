// "Where to find it" on an item's page: its places on the map by world, kind of place and area, from
// data/item_places.json (schema item-places-v1; this file holds no values of its own). app.js loads the
// file, mounts render() in the item's record and shows the chosen pins on the map (locateItemPlaces).
//
// The file: maps {id: name}, areas {id: name}, kinds {id: {label, layer, icon}}, pins {map: ["item_id@coordinate_key"]},
// ticks {map: {pin number: completion id}} (only where it isn't the usual one; "" = can't be marked collected) and
// items {item id: rows}. A row: map, kind, label (instead of the kind's), pins (how many), min / max (amount each),
// again ("once", seconds, "unknown", or {value: pins}), sure ("certain", ... or {value: pins}), one_of (one of so many
// things comes), hint [{text, uid}] (what the game itself says about getting it there, by its text id) and areas [[area id, [pin numbers]]]. A row without areas has location_count and opens as a map target,
// or has spots [[area id, [[x, y]]]]: places the map has no pin for, shown as dots (a shopkeeper, an Aniipod lying around).
// sold: 1 = one buys it there. uid: the label's text id. grid {map: [k, c, k, c]}: the map picture's x = k * x + c, then the same for y.
(() => {
  "use strict";

  const SCHEMA = "item-places-v1";
  // Kept while the page is open, so a record drawn again (a tick, a filter) looks as it was left.
  const view = { onlyLeft: false, open: new Set() };

  function valid(data) {
    return data?.schema === SCHEMA && Boolean(data.items) && Boolean(data.pins) && Boolean(data.kinds) && Boolean(data.maps);
  }

  function rowsFor(data, itemId) {
    const rows = valid(data) ? data.items[String(itemId)] : null;
    return Array.isArray(rows) && rows.length ? rows : null;
  }

  // The id a pin is marked collected under, as spawnCompletionId gives it on the map; "" when it can't be marked.
  function tickId(data, mapId, pinNumber) {
    const own = data.ticks?.[mapId]?.[pinNumber];
    if (own !== undefined) return own;
    const key = String(data.pins[mapId]?.[pinNumber] || "");
    const at = key.lastIndexOf("@");
    return at > 0 ? `pin:${mapId}:${key.slice(0, at)}:${key.slice(at + 1)}:collected` : "";
  }

  // The rows with their areas cut down to the pins still to collect. Pins that can't be marked always stay.
  function withLeftOnly(data, rows, collected) {
    return rows.map((row) => {
      if (!row.areas || row.hint || row.sold) return row; // a shop's stand is nothing one collects
      const areas = row.areas
        .map(([area, pins]) => [area, pins.filter((pin) => {
          const id = tickId(data, row.map, pin);
          return !id || !collected(id);
        })])
        .filter(([, pins]) => pins.length);
      return { ...row, areas, pins: areas.reduce((sum, [, pins]) => sum + pins.length, 0) };
    }).filter((row) => !row.areas || row.hint || row.sold || row.pins);
  }

  function markable(data, rows) {
    return rows.some((row) => !row.hint && !row.sold && (row.areas || []).some(([, pins]) => pins.some((pin) => tickId(data, row.map, pin))));
  }

  function pinKeys(data, row, areaId = null) {
    return (row.areas || [])
      .filter(([area]) => areaId === null || area === areaId)
      .flatMap(([, pins]) => pins.map((pin) => data.pins[row.map][pin]));
  }

  // One pin can be in two rows of a world (a boss with two rewards): counted and shown once.
  // The spots of a row, all or one area's, as the map takes them.
  function spotsOf(data, row, area) {
    const [kx, cx, ky, cy] = data.grid?.[row.map] || [];
    if (!Number.isFinite(cy)) return [];
    return (row.spots || []).filter(([id]) => area === undefined || id === area)
      .flatMap(([id, spots]) => spots.map(([x, y]) => ({
        x, y, normalized: { x: kx * x + cx, y: ky * y + cy },
        label: row.label, place: data.areas?.[id], icon: row.icon || data.kinds?.[row.kind]?.icon, // for its card on the map
      })));
  }

  function distinctPins(data, rows) {
    return new Set(rows.flatMap((row) => pinKeys(data, row).map((key) => `${row.map} ${key}`))).size
      + rows.filter((row) => !row.areas).reduce((sum, row) => sum + (Number(row.location_count) || 0), 0);
  }

  function duration(seconds, locale) {
    const [value, unit] = seconds >= 3600 && seconds % 3600 === 0 ? [seconds / 3600, "hour"]
      : seconds >= 60 && seconds % 60 === 0 ? [seconds / 60, "minute"] : [seconds, "second"];
    return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short" }).format(value);
  }

  // The short facts under a row's name, each a text of its own.
  function facts(row, i18n) {
    const number = (value) => Number(value).toLocaleString(i18n.intlLocale);
    const list = [];
    if (Number.isFinite(row.min)) {
      const amount = row.min === row.max ? number(row.min) : `${number(row.min)}–${number(row.max)}`;
      list.push(i18n.format("{range}x each", { range: amount }));
    } else if (row.kind === "alpha" || row.kind === "omega") {
      list.push(i18n.translate("Reward for the fight"));
    }
    if (row.sold) list.push(i18n.translate("Sold here"));
    (row.hint || []).forEach(({ text, uid }) => list.push(i18n.translateUid(uid, text)));
    if (row.one_of) list.push(i18n.format("one of {count} possible rewards", { count: number(row.one_of) }));
    const again = row.again && typeof row.again === "object" ? Object.keys(row.again) : [row.again];
    const times = again.map(Number).filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
    if (again.length === 1 && again[0] === "once") list.push(i18n.translate("can be collected once"));
    else if (times.length) {
      const from = duration(times[0], i18n.intlLocale);
      const to = duration(times.at(-1), i18n.intlLocale);
      list.push(from === to ? i18n.format("back after {time}", { time: from }) : i18n.format("back after {from} to {to}", { from, to }));
      if (row.again.unknown) list.push(i18n.format("time not known for {count}", { count: number(row.again.unknown) }));
    }
    if (row.sure && typeof row.sure === "object") {
      const open = Object.entries(row.sure).reduce((sum, [how, pins]) => sum + (how === "certain" ? 0 : pins), 0);
      if (open) list.push(i18n.format("not fully confirmed for {count}", { count: number(open) }));
    } else if (row.sure && row.sure !== "certain") {
      list.push(i18n.translate("not fully confirmed"));
    }
    return list;
  }

  // "1,966 places": translated with the bare number first (the plural goes by it), then written the language's way:
  // a text that already holds "1 966" or "1.966" would not be found, or read as another number.
  function placesText(count, i18n) {
    return i18n.translate(i18n.format("{count, plural, one {# place} other {# places}}", { count }))
      .replace(String(count), () => count.toLocaleString(i18n.intlLocale));
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // A text already in the reader's language: the page must not translate it once more, that mixes up the words.
  function translated(tag, className, text) {
    const node = element(tag, className, text);
    node.setAttribute("data-i18n-skip", "");
    return node;
  }

  function button(className, text, onClick) {
    const node = element("button", className, text);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  }

  /**
   * The section, or null when the file has no place for the item.
   * itemId; data: the file; i18n: AniipediaI18n; icon(className, path) -> <img>; collected(id) -> marked collected?;
   * ownIcon: the item's own picture, for a place that has none; canLocate(mapId): false for a map the site does not show, whose rows get no button;
   * onLocate({ mapId, pins, spots }): show exactly these pins and spots; onLocateTarget(target): a row without exact pins.
   */
  function render({ itemId, data, i18n, icon, collected, ownIcon = "", canLocate = () => true, onLocate, onLocateTarget }) {
    const all = rowsFor(data, itemId);
    if (!all) return null;
    const section = element("section", "catalog-section item-places");
    const places = (count) => placesText(count, i18n);

    function draw() {
      const canMark = markable(data, all);
      const rows = canMark && view.onlyLeft ? withLeftOnly(data, all, collected) : all;
      const worlds = [...new Set(rows.map((row) => row.map || row.map_id))];
      const worldName = (id) => data.maps[id] || rows.find((row) => row.map_id === id)?.map_label || id;
      section.replaceChildren(element("h3", "", "Where to find it"));

      const summary = element("p", "item-places-summary");
      const total = distinctPins(data, rows);
      summary.append(translated("span", "", places(total)));
      if (worlds.length > 1) {
        summary.append(translated("span", "", i18n.format("in {count, plural, one {# world} other {# worlds}}", { count: worlds.length })));
      }
      section.append(summary);

      if (canMark) {
        const label = element("label", "item-places-left");
        const box = element("input");
        box.type = "checkbox";
        box.checked = view.onlyLeft;
        box.addEventListener("change", () => {
          view.onlyLeft = box.checked;
          draw();
          section.querySelector(".item-places-left input")?.focus();
        });
        label.append(box, element("span", "", "Only places I have not collected yet"));
        section.append(label);
      }
      if (!rows.length) section.append(element("p", "item-places-empty", "You have collected all of them."));

      worlds.forEach((mapId) => {
        const mine = rows.filter((row) => (row.map || row.map_id) === mapId);
        const exact = [...new Set(mine.flatMap((row) => pinKeys(data, row)))];
        const world = element("div", "item-places-world");
        const head = element("div", "item-places-world-head");
        head.append(element("strong", "", worldName(mapId)), translated("span", "", places(distinctPins(data, mine))));
        const spots = mine.flatMap((row) => spotsOf(data, row));
        if (exact.length + spots.length && mine.length > 1 && canLocate(mapId)) {
          head.append(button("item-places-all", "Show all on Map", () => onLocate({ mapId, pins: exact, spots })));
        }
        world.append(head);
        if (!canLocate(mapId)) world.append(element("p", "item-places-no-map", "The site has no map of this yet."));
        mine.forEach((row) => world.append(renderRow(row, mapId)));
        section.append(world);
      });
    }

    function renderRow(row, mapId) {
      const kind = data.kinds[row.kind] || {};
      const label = (row.uid ? i18n.translateUid(row.uid, row.label) : row.label) || kind.label || "";
      const key = `${itemId} ${mapId} ${row.kind || row.map_item_id} ${label}`;
      const count = row.areas ? row.pins : Number(row.location_count) || 0;
      const line = element("div", "item-places-row");
      const picture = element("span", "item-places-icon");
      const image = kind.icon || (row.areas ? "" : ownIcon); // without pins the item itself lies there
      if (image) picture.append(icon("", image));
      const text = element("div", "item-places-text");
      text.append(element("strong", "", label));
      const about = element("p");
      // the dot belongs to the fact before it, so it never starts or fills a line of its own
      facts(row, i18n).forEach((fact, index, all) => {
        const piece = translated("span", "", fact);
        if (index < all.length - 1) piece.append(" ·");
        about.append(piece, " ");
      });
      if (about.childNodes.length) text.append(about);
      line.append(picture, text);

      const groups = row.areas || row.spots || [];
      const named = groups.filter(([area]) => data.areas?.[area]);
      const showOnMap = (area) => onLocate({ mapId, pins: pinKeys(data, row, area), spots: spotsOf(data, { ...row, label, icon: image }, area) });
      const locate = () => (groups.length ? showOnMap() : onLocateTarget(row));
      const open = canLocate(mapId) ? button("catalog-locate-button", "Locate on Map", locate) : "";
      if (named.length < 2 || !open) {
        const where = element("span", "item-places-count");
        where.append(translated("span", "", places(count)));
        if (named.length === 1 && groups.length === 1) where.append(element("small", "", data.areas[named[0][0]]));
        line.append(where, open);
        return line;
      }

      const chips = element("div", "item-places-areas");
      chips.id = `item-places-${key.replace(/[^\w-]+/gu, "-")}`;
      const toggle = button("item-places-count is-toggle", "", () => {
        if (view.open.has(key)) view.open.delete(key);
        else view.open.add(key);
        show();
      });
      toggle.append(translated("span", "", places(count)));
      toggle.setAttribute("aria-controls", chips.id);
      function show() {
        const isOpen = view.open.has(key);
        toggle.setAttribute("aria-expanded", String(isOpen));
        line.classList.toggle("is-open", isOpen);
        chips.hidden = !isOpen;
        if (!isOpen || chips.childElementCount) return;
        chips.append(element("p", "", "By area. Pick one to see only those on the map."));
        groups.forEach(([area, pins]) => {
          const chip = button("", "", () => showOnMap(area));
          chip.append(element("span", "", data.areas[area] || "Elsewhere"), element("b", "", pins.length.toLocaleString(i18n.intlLocale)));
          chips.append(chip);
        });
      }
      show();
      line.append(toggle, open, chips);
      return line;
    }

    draw();
    return section;
  }

  window.AniilogsItemPlaces = Object.freeze({ valid, rowsFor, tickId, withLeftOnly, pinKeys, spotsOf, distinctPins, facts, placesText, render });
})();
