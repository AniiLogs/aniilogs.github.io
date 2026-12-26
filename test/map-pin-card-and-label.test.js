// The map's pin card on a phone, the three filter buttons, and the label at a pin: each has to hold words of any
// length (13 languages) and stay where it belongs.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// (a Windows checkout has \r\n line ends)
const read = async (path) => (await readFile(new URL(path, import.meta.url), "utf8")).replace(/\r\n/gu, "\n");
const app = await read("../public/explorer/app.js");
const html = await read("../public/explorer/index.html");
const styles = await read("../public/explorer/styles.css");

// the declarations of one rule, by its exact selector
function rule(selector, source = styles) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replace(/\s+/gu, "\\s+");
  const found = new RegExp(`(?:^|\\})\\s*(?:/\\*[\\s\\S]*?\\*/\\s*)?${escaped}\\s*\\{([^}]*)\\}`, "u").exec(source);
  assert.ok(found, `styles.css has a rule for ${selector}`);
  return found[1];
}

// one @media block, from where it starts to its closing brace
function mediaBlockAt(start) {
  let depth = 0;
  for (let index = styles.indexOf("{", start); index < styles.length; index += 1) {
    if (styles[index] === "{") depth += 1;
    if (styles[index] === "}" && (depth -= 1) === 0) return styles.slice(start, index + 1);
  }
  throw new Error("an @media block is not closed");
}

// every @media block with this condition, joined
function mediaBlocks(condition) {
  const blocks = [];
  for (let at = styles.indexOf(`@media ${condition} {`); at >= 0; at = styles.indexOf(`@media ${condition} {`, at + 1)) {
    blocks.push(mediaBlockAt(at));
  }
  assert.ok(blocks.length, `styles.css has @media ${condition}`);
  return blocks.join("\n");
}

// the stylesheet without its @media blocks: what holds on every screen
function outsideMedia() {
  let rest = "";
  let at = 0;
  for (let start = styles.indexOf("@media "); start >= 0; start = styles.indexOf("@media ", at)) {
    rest += styles.slice(at, start);
    at = start + mediaBlockAt(start).length;
  }
  return rest + styles.slice(at);
}

function appFunction(name) {
  const found = new RegExp(`\\nfunction ${name}\\([^\\n]*\\) \\{\\n[\\s\\S]*?\\n\\}`, "u").exec(app);
  assert.ok(found, `app.js has ${name}`);
  return found[0];
}

function appNumber(name) {
  const found = new RegExp(`\\nconst ${name} = (\\d+);`, "u").exec(app);
  assert.ok(found, `app.js has ${name}`);
  return Number(found[1]);
}

test("All, Reset and Share are each as wide as their word, and wrap where a row cannot hold the three", () => {
  const row = rule(".map-filter-actions");
  assert.match(row, /display: flex/u);
  assert.match(row, /flex-wrap: wrap/u);
  // fixed shares of the row cut "Zurücksetzen" off and ran it into "Teilen"
  assert.doesNotMatch(row, /grid-template-columns/u);
  const buttons = rule(".map-filter-actions .toolbar button,\n.map-filter-actions .share-pins-button");
  assert.match(buttons, /flex: 1 1 auto/u);
  assert.match(buttons, /min-width: min-content/u);
  assert.match(buttons, /white-space: nowrap/u);
  assert.doesNotMatch(rule(".map-filter-actions .share-pins-button"), /min-width: 0/u);
});

test("the small pin card on a phone keeps the name, \"Open in ...\" and its two buttons apart", () => {
  // the old way: the whole top row lay over the card, with a fixed width kept free for it
  assert.doesNotMatch(styles, /padding-right: 228px/u);
  assert.doesNotMatch(styles, /\.is-minimized \.mobile-selection-heading \{[^}]*position: absolute/u);

  assert.match(
    rule(".mobile-selection-panel.is-minimized .mobile-selection-heading,\n.mobile-selection-panel.is-minimized .mobile-selection-actions"),
    /display: contents/u,
  );
  const name = rule(".mobile-selection-panel.is-minimized .selection");
  assert.match(name, /flex: 1 1 auto/u);
  assert.match(name, /order: 1/u);
  assert.match(name, /min-width: 0/u);
  assert.match(name, /min-height: 44px/u);
  const shortcut = rule(".mobile-selection-panel.is-minimized .selection-catalog-shortcut");
  assert.match(shortcut, /order: 2/u);
  assert.match(shortcut, /min-width: 0/u);
  assert.match(shortcut, /white-space: normal/u);

  // the two buttons: 44 wide each, 7 apart, 12 from the card's edge; the card keeps 12 + 95 + 7 free for them
  assert.match(
    rule(".mobile-selection-panel.is-minimized .mobile-selection-toggle,\n.mobile-selection-panel.is-minimized .mobile-selection-close-button"),
    /position: absolute;\s*top: 10px/u,
  );
  assert.match(rule(".mobile-selection-panel.is-minimized .mobile-selection-toggle"), /right: 63px/u);
  assert.match(rule(".mobile-selection-panel.is-minimized .mobile-selection-close-button"), /right: 12px/u);
  // the two screens that show this card: a phone held upright, and one held sideways
  for (const condition of ["(max-width: 820px)", "(min-width: 821px) and (max-height: 540px) and (pointer: coarse)"]) {
    const block = mediaBlocks(condition);
    const card = /\n  \.mobile-selection-panel\.is-minimized \{([^}]*)\}/u.exec(block)?.[1];
    assert.ok(card, `@media ${condition} lays the small card out`);
    assert.match(card, /display: flex/u);
    assert.match(card, /flex-wrap: wrap/u);
    assert.match(card, /padding: 10px 114px 10px 12px/u);
    assert.match(block, /\.mobile-selection-toggle[^{]*\{[^}]*min-width: 44px/u);
    assert.match(block, /\.mobile-selection-close-button[^{]*\{[^}]*min-width: 44px/u);
  }

  // a name that is one long word breaks in its column
  assert.match(rule(".mobile-selection-panel .selection-title"), /grid-template-columns: 36px minmax\(0, 1fr\)/u);
  assert.match(rule(".mobile-selection-panel .selection-title-copy"), /overflow-wrap: anywhere/u);
});

test("the opened pin card's top row wraps instead of pushing its buttons out of the card", () => {
  assert.match(rule(".mobile-selection-panel:not(.is-minimized) .mobile-selection-actions"), /flex-flow: row-reverse wrap/u);
  // filled from the right: close, then the toggle, then "Open in ...", which is the one that wraps
  assert.match(rule(".mobile-selection-panel:not(.is-minimized) .mobile-selection-close-button"), /order: 1/u);
  assert.match(rule(".mobile-selection-panel:not(.is-minimized) .mobile-selection-toggle"), /order: 2/u);
  assert.match(rule(".mobile-selection-panel:not(.is-minimized) .selection-catalog-shortcut"), /order: 3/u);
  assert.match(rule(".mobile-selection-panel:not(.is-minimized) .mobile-selection-heading h2"), /flex: 0 0 auto/u);
  // in the page the three still come in reading order
  assert.match(
    html,
    /class="mobile-selection-actions">\s*<button id="mobileSelectionCatalogShortcut"[\s\S]*?<button id="mobileSelectionToggle"[\s\S]*?<button id="mobileSelectionCloseButton"/u,
  );
  // On a desktop the card is display: none. No rule that holds on every screen may show it.
  assert.match(rule(".mobile-selection-panel", outsideMedia()), /display: none/u);
  assert.doesNotMatch(outsideMedia(), /\.mobile-selection-panel(?:\.is-minimized|:not\(\.is-minimized\)) \{[^}]*display:/u);
});

test("the label at a pin is in the page's language, with the name the pin's card shows", () => {
  const words = { "Azure Grass": "Azurgras", "Sea of Flowers": "Blumenmeer", "Breezy Plains": "Luftige Ebene", "At night": "Nachts" };
  const translate = (text) => words[text] || text;
  const make = (language) => new Function(
    "window", "localizedSpawnTitle", "areaDetailValue", "mapRegionForSpawn", "regionDetailValue", "availabilityLabelForSpawn",
    `${appFunction("areaShownName")}\n${appFunction("pinLabelText")}\nreturn pinLabelText;`,
  )(
    { AniipediaI18n: { translate: language === "en" ? (text) => text : translate,
      translateUid: (uid, text) => (language !== "en" && uid === "7" ? "Meer der Blumen" : text) } },
    (spawn) => (language === "en" ? spawn.display_name : translate(spawn.display_name)),
    (spawn) => spawn.large_area_name || spawn.area_name || "",
    (spawn) => spawn.map_label || "",
    () => "",
    (spawn) => spawn.availability?.label || "",
  );
  const grass = { display_name: "Azure Grass", area_name: "Sea of Flowers", x: -366.4, y: 1136.6 };
  assert.equal(make("de")(grass), "Azurgras (Blumenmeer) -366,\u00a01137");   // the two numbers never part
  assert.equal(make("en")(grass), "Azure Grass (Sea of Flowers) -366,\u00a01137");   // English reads as it always did
  // an area with the game's text id has that text, whatever else the site's words call it
  assert.equal(make("de")({ ...grass, large_area_name: "Sea of Flowers", large_area_name_uid: "7" }), "Azurgras (Meer der Blumen) -366,\u00a01137");
  // no area of its own: the map's; with a time it is there: that too
  assert.equal(make("de")({ display_name: "Azure Grass", map_label: "Breezy Plains", x: 1, y: 2, availability: { label: "At night" } }),
    "Azurgras (Luftige Ebene) 1,\u00a02 - Nachts");
  assert.equal(make("de")({ display_name: "Azure Grass", x: 1, y: 2 }), "Azurgras 1,\u00a02");

  // both places that show it use it, and the translator leaves the finished text alone
  assert.match(app, /label\.className = "pin-label";\s*label\.setAttribute\("data-i18n-skip", ""\);\s*label\.textContent = pinLabelText\(spawn\);/u);
  assert.match(app, /const text = pinLabelText\(spawn\);\s*if \(els\.pinTooltip\.textContent !== text\) els\.pinTooltip\.textContent = text;/u);
  assert.match(html, /<div id="pinTooltip" class="pin-tooltip" data-i18n-skip hidden><\/div>/u);
  assert.doesNotMatch(app, /\$\{spawn\.display_name\} \(\$\{areaLabel\}\)/u);
});

test("the label at a pin stays inside the map: it sits left of a pin whose right side would cut it off", () => {
  const maxWidth = appNumber("PIN_LABEL_MAX_WIDTH");
  const reach = appNumber("PIN_LABEL_REACH");
  assert.equal(maxWidth, 180);
  assert.match(rule(".pin-label"), /max-width: var\(--pin-label-max, 180px\)/u);
  assert.match(rule(".pin.pin-label-left .pin-label"), /left: auto;\s*right: calc\(50% \+ var\(--pin-label-offset\)\)/u);
  // the label starts at most this far from the pin's centre (the widest --pin-label-offset), plus air
  const offsets = [...styles.matchAll(/--pin-label-offset: (\d+)px/gu)].map((match) => Number(match[1]));
  assert.ok(Math.max(...offsets) + 4 <= reach, "PIN_LABEL_REACH covers the widest label offset");

  const state = { viewportWidth: 0, scale: 1, panX: 0, panY: 0 };
  const map = { width: 1000, height: 1000 };
  const { pinLabelMaxWidth, setPinScreenPosition } = new Function(
    "state", "currentMap", "pinHitSize", "PIN_LABEL_MAX_WIDTH", "PIN_LABEL_REACH",
    `${appFunction("pinLabelMaxWidth")}\n${appFunction("setPinScreenPosition")}\nreturn { pinLabelMaxWidth, setPinScreenPosition };`,
  )(state, () => map, () => 44, maxWidth, reach);
  const side = (centre) => {
    const pin = { style: {}, classList: { toggle(name, on) { assert.equal(name, "pin-label-left"); this.left = on; } } };
    setPinScreenPosition(pin, { normalized: { x: centre / map.width, y: 0.5 } });
    assert.equal(pin.style.left, `${Math.round(centre - 22)}px`);
    return pin.classList.left ? "left" : "right";
  };

  // before the map is measured: as it always was
  assert.equal(pinLabelMaxWidth(), 180);
  assert.equal(side(990), "right");

  // a desktop map 744 wide: the label is 180 wide and flips where 26 + 180 no longer fit
  state.viewportWidth = 744;
  assert.equal(pinLabelMaxWidth(), 180);
  assert.equal(side(100), "right");
  assert.equal(side(538), "right");
  assert.equal(side(539), "left");

  // a phone held upright: neither side of a pin in the middle has 180, so the label is narrower, and one side fits
  for (const width of [320, 360, 375, 412, 430, 744]) {
    state.viewportWidth = width;
    const max = pinLabelMaxWidth();
    assert.equal(max, Math.min(180, Math.floor(width / 2) - reach - 4), `${width}: how wide the label may be`);
    assert.equal(max < 180, width < 420, `${width}: narrower only where 180 fits neither side`);
    for (let centre = 0; centre <= width; centre += 1) {
      const fits = side(centre) === "right" ? centre + reach + max <= width : centre - reach - max >= 0;
      assert.ok(fits, `${width} wide, pin at ${centre}: the label is inside the map`);
    }
  }
  // the stylesheet hears of it on every move of the map, and is written only when the width changed
  assert.match(appFunction("applyTransform"), /syncPinLabelRoom\(\);/u);
  const written = [];
  const els = { pinLayer: { style: { setProperty: (name, value) => written.push(`${name}: ${value}`) } } };
  const syncPinLabelRoom = new Function(
    "state", "els", "pinLabelMaxWidth",
    `${appFunction("syncPinLabelRoom")}\nreturn syncPinLabelRoom;`,
  )(state, els, pinLabelMaxWidth);
  state.viewportWidth = 375;
  syncPinLabelRoom();
  syncPinLabelRoom();
  state.viewportWidth = 744;
  syncPinLabelRoom();
  assert.deepEqual(written, ["--pin-label-max: 157px", "--pin-label-max: 180px"]);
});

test("the map's Eggs filter has the game's word in every language", async () => {
  // The filter names are looked up by their English. "Eggs" reached the page only through the game's texts, and
  // Japanese had none: the game's two "Eggs" texts differ there by a line break ("アニモの\nタマゴ"), so the release's
  // language file left the word out. The site's own list holds it now (the game's text 1766344680 in each language).
  assert.match(app, /\{ id: "eggs", label: "Eggs" \}/u);
  const languages = ["en", "de-DE", "es-ES", "fr-FR", "id-ID", "ja", "ko", "pt-PT", "ru-RU", "th-TH", "vi-VN", "zh-CN", "zh-TW"];
  const words = {};
  for (const language of languages) {
    words[language] = JSON.parse(await read(`../public/i18n/${language}/explorer.json`))["explorer.eggs"];
    assert.ok(words[language], `${language} has a word for the Eggs filter`);
    assert.doesNotMatch(words[language], /[\s\u200b\u200c\u200d\u2060\ufeff\u00ad]{2,}|\n/u);
  }
  assert.equal(words.en, "Eggs");
  assert.equal(words.ja, "アニモのタマゴ");
  assert.equal(words.ko, "애니모 알");
  assert.equal(words["de-DE"], "Eier");
  assert.equal(languages.filter((language) => language !== "en" && words[language] === "Eggs").length, 0);
});

test("a filter tab's column is as wide as the longest tab's word, so no word is cut", () => {
  assert.match(rule(".layer-tabs"), /grid-template-columns: repeat\(auto-fit, minmax\(var\(--layer-tab-min, 88px\), 1fr\)\)/u);
  assert.equal(appNumber("LAYER_TAB_MIN_WIDTH"), 88);
  // measured once the tabs are made (their words are in the page's language by then), and when the row changes size
  assert.match(appFunction("renderItems"), /scheduleLayerTabFit\(\);\n\}$/u);
  assert.match(app, /new ResizeObserver\(scheduleLayerTabFit\)\.observe\(els\.layerTabs\);/u);
  assert.match(appFunction("scheduleLayerTabFit"), /window\.setTimeout\(/u);

  // tabs as the page has them: a word (its own width), in a box (the tab's inner width), in a tab (the column)
  const fit = (wordWidths, column, around = 21.33) => {
    const set = [];
    const labels = wordWidths.map((word) => {
      const label = { word, getBoundingClientRect: () => ({ width: column ? column - around : 0 }) };
      label.parentElement = { getBoundingClientRect: () => ({ width: column }) };
      return label;
    });
    const els = { layerTabs: {
      querySelectorAll: (selector) => { assert.equal(selector, ".layer-tab:not([hidden]) > span:first-child"); return labels; },
      style: { value: "", getPropertyValue() { return this.value; }, setProperty(name, value) { assert.equal(name, "--layer-tab-min"); this.value = value; set.push(value); } },
    } };
    const document = { createRange: () => {
      let at = null;
      return { selectNodeContents: (label) => { at = label; }, getBoundingClientRect: () => ({ width: column ? at.word : 0 }) };
    } };
    const run = new Function("els", "document", "LAYER_TAB_MIN_WIDTH", `${appFunction("fitLayerTabColumns")}\nreturn fitLayerTabColumns;`)(els, document, 88);
    run();
    run();   // a second look changes nothing
    return set;
  };
  // Japanese on a phone: "アニモのタマゴ" is 84px, its tab was 104.67px with 83.33px inside: one letter was cut
  assert.deepEqual(fit([48, 12, 24, 36, 84, 24], 104.67), ["105.33px"]);
  // Vietnamese: "Nguyên Quang" is 82.7px and fits those 83.33px: the column it asks for is under 104.67px, so three stay
  assert.deepEqual(fit([52.71, 47.99, 82.7, 39.13, 31.81, 54.77], 104.67), ["104.03px"]);
  // short words: the 88px the row always had
  assert.deepEqual(fit([30, 35, 33, 40, 28, 44], 104.67), ["88px"]);
  // not on screen (another view is open): nothing is measured, nothing set
  assert.deepEqual(fit([30, 84], 0), []);
});

test("a pin's Height is a place's height, not a body's, and the interior-maps button has its picture on every map", async () => {
  // both places on the pin card ask by id: by its English the word would be the Aniimo's (ja 身長, ru Рост)
  assert.equal([...app.matchAll(/\[mapHeightLabel\(\), formatNumber\(spawn\.height_y, 2\)/gu)].length, 2);
  const label = (locale) => new Function("window", `${appFunction("mapHeightLabel")}\nreturn mapHeightLabel();`)(
    { AniipediaI18n: { locale, t: (id) => `text of ${id}` } });
  assert.equal(label("en"), "Height");
  assert.equal(label("ja"), "text of explorer.map_height");
  for (const [language, place] of [["ja", "高度"], ["ko", "높이"], ["zh-CN", "高度"], ["zh-TW", "高度"], ["ru-RU", "Высота"], ["de-DE", "Höhe"], ["fr-FR", "Altitude"]]) {
    const words = JSON.parse(await read(`../public/i18n/${language}/explorer.json`));
    assert.equal(words["explorer.map_height"], place);
    assert.notEqual(words["explorer.map_height"], words["explorer.height"], `${language}: a body's height is another word`);
  }
  // the first id of an English text is the one it is looked up by: the Aniimo's height keeps "Height"
  const ids = Object.entries(JSON.parse(await read("../public/i18n/en/explorer.json"))).filter(([, text]) => text === "Height").map(([id]) => id);
  assert.deepEqual(ids, ["explorer.height", "explorer.map_height"]);

  assert.match(app, /get\("current-poi-10600"\)\?\.icon \|\| INTERIOR_MAPS_ICON/u);
  assert.match(app, /const INTERIOR_MAPS_ICON = "assets\/map-runtime-3528012\/UI_Icon_MarkPoint_Cave\.png";/u);
});

test("area names: whole at the picture's edge, none on another, and still while the map is dragged", () => {
  const layout = new Function(`${appFunction("layoutAreaLabels")}\nreturn layoutAreaLabels;`)();
  const area = (x, y, nameWidth = 140) => ({ x, y, nameWidth, levelWidth: 50 });
  const at = (...areas) => layout(areas, 327, 250);
  assert.deepEqual(at(area(160, 100)), [{ x: 160, y: 100, shown: true, level: true }]);          // room: where it always was
  assert.equal(at(area(26, 100))[0].x, 74);                                                     // moves in, 4 px of air
  assert.equal(at(area(320, 100))[0].x, 253);
  assert.equal(at(area(100, 100, 330))[0].x, 100);                                              // wider than the map: nothing helps
  const [large, small] = at(area(160, 100), area(180, 104));
  assert.deepEqual([large.y, large.shown], [100, true]);                                        // the larger area's name stays
  assert.deepEqual([small.y, small.shown], [117, true]);                                        // the other goes down one line
  assert.equal(large.level, false);                                                             // its level is where that name stands now
  const crowd = at(area(160, 100), area(160, 100), area(160, 100), area(160, 100));
  assert.deepEqual(crowd.map((place) => place.shown), [true, true, true, false]);               // no room near by: left out
  const between = at(area(160, 100), area(160, 87), area(160, 113), area(70, 100, 60));
  assert.deepEqual([between[3].x, between[3].y, between[3].shown], [54, 100, true]);             // no room above or below: a little aside
  // no two names meet, whatever the zoom
  const many = [area(40, 60), area(120, 62), area(200, 58), area(300, 70), area(60, 90), area(150, 95), area(250, 88), area(30, 120), area(310, 125)];
  for (let zoom = 1; zoom <= 4; zoom += 0.05) {
    const seen = layout(many.map((one) => ({ ...one, x: one.x * zoom, y: one.y * zoom })), 327 * zoom, 250 * zoom).filter((place) => place.shown);
    seen.forEach((a, i) => seen.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= 140 || Math.abs(a.y - b.y) >= 13, `zoom ${zoom}`)));
  }
  assert.match(appFunction("applyTransform"), /placeAreaLabels\(\);/u);
  assert.match(app, /addEventListener\("aniilogs:i18nready", \(\) => \{\n\s+renderAreaBorders\(\);/u);  // a language that comes late
  assert.match(appFunction("renderAreaBorders"), /translateUid\(area\.name_uid, area\.name[\s\S]*setTimeout\(renewAreaLabels, 0\)/u);
  const place = appFunction("placeAreaLabels");
  assert.doesNotMatch(place + appFunction("layoutAreaLabels"), /panX|panY|viewport/u);            // dragging the map moves no name on it
  assert.doesNotMatch(place, /getComputedTextLength|getBoundingClientRect|querySelector/u);      // and measures nothing
});

test("area names: right too when they were made while another page was shown instead of the map", () => {
  // the page's own functions, with a map that has no size (nor its names a width) while it is hidden
  const page = new Function(`
    const seen = { map: false, measured: 0, letters: 10 };
    const state = { scale: 0.1, data: {}, viewportWidth: 0, viewportHeight: 0, viewportFitFrame: 0 };
    const map = { width: 3270, height: 2500 };
    const window = { requestAnimationFrame: (draw) => { draw(); return 0; } };
    const els = { mapViewport: { getBoundingClientRect: () => (seen.map ? { width: 327, height: 250 } : { width: 0, height: 0 }) } };
    const currentMap = () => map, isCatalogView = () => !seen.map;
    const refitMapView = () => { state.viewportWidth = 327; state.viewportHeight = 250; placeAreaLabels(); };
    let areaLabels = [], areaLabelsMeasured = false, areaLabelScale = 0;
    const text = (length) => {
      const own = {};
      return { own, setAttribute: (name, value) => { own[name] = value; },
        getComputedTextLength: () => { seen.measured += 1; return seen.map ? length * seen.letters / state.scale : 0; } };
    };
    ${["layoutAreaLabels", "measureAreaLabels", "renewAreaLabels", "placeAreaLabels", "mapViewportSizeChanged", "scheduleMapViewportFit"].map(appFunction).join("\n")}
    return { seen, state, renewAreaLabels, placeAreaLabels, scheduleMapViewportFit,
      make: (...places) => { areaLabels = places.map(([x, y]) => ({ label: text(0), name: text(14), level: text(5), x, y })); renewAreaLabels(); return areaLabels.map((area) => area.label.own); } };
  `)();
  // Item Log first: the names are made, and placed anew, in a map without a size
  const [edge, second] = page.make([260, 1000], [1600, 1000]);
  page.placeAreaLabels();
  assert.deepEqual(edge, {});
  // then the map: the name at the edge moves in, whole
  page.seen.map = true;
  page.scheduleMapViewportFit();
  assert.deepEqual([Number(edge.x), Number(second.x)], [740, 1600]);
  // from there on zooming measures nothing
  const { measured } = page.seen;
  page.state.scale = 0.2;
  page.placeAreaLabels();
  assert.equal(Number(edge.x), 370);
  assert.equal(page.seen.measured, measured);

  // another language while the Checklist is shown; the map comes back at the size it had
  page.state.scale = 0.1;
  page.placeAreaLabels();
  page.seen.map = false;
  page.seen.letters = 12;
  page.renewAreaLabels();
  page.seen.map = true;
  page.scheduleMapViewportFit();
  assert.equal(Number(edge.x), 880);
});

test("a right click means the chosen pin where several lie under the pointer", () => {
  // the functions themselves, on a map with two pins 4 px apart and one far off
  const make = new Function("state", "document", "Element", "pinHitSize", "screenToImagePoint", "CANVAS_HIT_CELL_SIZE",
    `${appFunction("findCanvasHit")}\n${appFunction("pinUnderPointer")}\nreturn pinUnderPointer;`);
  const spawns = [{ id: "gold" }, { id: "blue" }, { id: "far" }];
  const at = [[100, 100], [104, 100], [300, 100]];
  class Pin {
    constructor(index) { this.dataset = { spawnIndex: String(index) }; }
    closest(selector) { return selector === ".pin" && this.dataset.spawnIndex !== "undefined" ? this : null; }
  }
  const surface = new Pin(undefined);
  const setup = (canvasMode, selectedSpawnIndex, under = []) => {
    const canvasHitGrid = new Map();
    at.forEach(([x, y], index) => {
      const cell = `${Math.floor(x / 64)}:${Math.floor(y / 64)}`;
      canvasHitGrid.set(cell, [...(canvasHitGrid.get(cell) || []), { x, y, entry: { spawn: spawns[index], index } }]);
    });
    const state = { canvasMode, canvasHitGrid, selectedSpawnIndex, scale: 1, data: { spawns } };
    const pick = make(state, { elementsFromPoint: () => under }, Pin, () => 44, (x, y) => ({ x, y }), 64);
    return (x, y, target = surface) => pick({ clientX: x, clientY: y, target })?.index ?? null;
  };

  // drawn on the canvas: the nearest, but the chosen one wherever it is within reach
  assert.equal(setup(true, null)(101, 100), 0);
  assert.equal(setup(true, 1)(101, 100), 1);
  assert.equal(setup(true, 0)(104, 100), 0);
  assert.equal(setup(true, 2)(101, 100), 0, "a chosen pin elsewhere is left alone");
  assert.equal(setup(true, 1)(200, 100), null, "no pin there, none is meant");
  // as elements: the one on top, but the chosen one if it lies under the pointer too
  const [gold, blue] = [new Pin(0), new Pin(1)];
  assert.equal(setup(false, null, [blue, gold])(101, 100, blue), 1);
  assert.equal(setup(false, 0, [blue, gold])(101, 100, blue), 0);
  assert.equal(setup(false, 2, [blue, gold])(101, 100, blue), 1);
  assert.equal(setup(false, 0, [])(200, 100), null);
});

test("every Lumin Amber's text is there in every language", async () => {
  const languages = ["en", "de-DE", "es-ES", "fr-FR", "id-ID", "ja", "ko", "pt-PT", "ru-RU", "th-TH", "vi-VN", "zh-CN", "zh-TW"];
  const areas = ["common", "explorer", "lumin"];
  const routes = await read("../public/explorer/lumin-routes.js");
  const texts = new Set();
  const table = (source, from) => source.slice(source.indexOf(from), source.indexOf("\n});", source.indexOf(from)));
  for (const rows of [table(app, "const LUMIN_AMBER_KINDS = Object.freeze({"), table(routes, "window.ANIILOGS_LUMIN_KINDS = Object.freeze({")]) {
    for (const [, kind, text] of rows.matchAll(/^ {2}"[^"]+": \["(\w+)", "([^"]+)"\],$/gmu)) {
      assert.match(app, new RegExp(`^ {2}${kind}: "`, "mu"), `a name for the kind ${kind}`);
      texts.add(text);
    }
  }
  assert.ok(texts.size > 60, `${texts.size} texts read`);
  // the game's own sentence: the page finds it in the game's text, in every language
  texts.delete("Defeat the Tressixes to open the real chest.");
  for (const language of languages) {
    const catalogues = await Promise.all(areas.map(async (area) => [
      JSON.parse(await read(`../public/i18n/en/${area}.json`)), JSON.parse(await read(`../public/i18n/${language}/${area}.json`)),
    ]));
    const patterns = catalogues.flatMap(([english, own]) => Object.entries(english).filter(([id]) => own[id]).map(([, text]) => text));
    const exact = new Set(patterns);
    const templates = patterns.filter((text) => /\{(?:name|count|seconds)\}/u.test(text) && /Amber/u.test(text))
      .map((text) => new RegExp(`^${text.replace(/[.*+?^$()|[\]\\]/gu, "\\$&").replace(/\{(\w+)\}/gu, (_, name) => (name === "name" ? "[\\p{L}]+" : "\\d+"))}$`, "u"));
    const missing = [...texts].filter((text) => !exact.has(text) && !templates.some((template) => template.test(text)));
    assert.deepEqual(missing, [], language);
  }
});
