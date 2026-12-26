import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";

const explorer = await readFile(new URL("../public/explorer/checklist.js", import.meta.url), "utf8")
  + await readFile(new URL("../public/explorer/app.js", import.meta.url), "utf8");
const explorerHtml = await readFile(new URL("../public/explorer/index.html", import.meta.url), "utf8");
const explorerStyles = await readFile(new URL("../public/explorer/styles.css", import.meta.url), "utf8");
const teamBuilder = await readFile(new URL("../public/explorer/team-builder.js", import.meta.url), "utf8");
const landingApp = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
const landingHtml = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const landingStyles = await readFile(new URL("../public/styles.css", import.meta.url), "utf8");
const themeShell = await readFile(new URL("../public/theme-shell.js", import.meta.url), "utf8");
const localContentServer = await readFile(new URL("../scripts/serve-private-content.mjs", import.meta.url), "utf8");
const worker = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("private Aniimo renderer code is not in the public site", () => {
  assert.equal(existsSync(new URL("../public/explorer/model-showcase.js", import.meta.url)), false);
  assert.doesNotMatch(explorer, /model-showcase|attachModelShowcase/u);
});

test("procedural and withheld maps stay out of the public map navigator", () => {
  assert.match(explorer, /HIDDEN_MAP_IDS = new Set\(\["egg-heist", "egg-heist-team"\]\)/u);
  assert.match(explorer, /!String\(map\.id \|\| ""\)\.startsWith\("procedural-"\)/u);
  assert.match(explorer, /map\.visibility !== "withheld"/u);
  assert.match(explorer, /data\.maps : \[data\.map\]\)\.filter\(mapIsListed\);/u);
  assert.match(explorer, /filter\(\(map\) => !map\.parent_map_id && !map\.layer\)/u);
  assert.match(explorerHtml, /Withheld until current-build numbering is verified/u);
  assert.doesNotMatch(explorer, /current atlas views/u);
});

test("a Sanctum layout is listed only once its entry says it was reviewed", () => {
  const source = /function mapIsListed\(map\) \{[\s\S]*?\n\}/u.exec(explorer)?.[0];
  assert.ok(source, "mapIsListed is in the explorer");
  const mapIsListed = new Function(`const HIDDEN_MAP_IDS = new Set(["egg-heist", "egg-heist-team"]); ${source}; return mapIsListed;`)();
  assert.equal(mapIsListed({ id: "country-of-time" }), true);
  assert.equal(mapIsListed({ id: "country-of-time", visibility: "withheld" }), false);
  // the bare pictures of an old build stay out, whatever else their entries say
  assert.equal(mapIsListed({ id: "procedural-20053" }), false);
  assert.equal(mapIsListed({ id: "procedural-20053", counts: { spawns: 12 } }), false);
  assert.equal(mapIsListed({ id: "procedural-20071", visibility: "reviewed", scene_ids: ["20071"] }), true);
  assert.equal(mapIsListed({ id: "procedural-20071", visibility: "withheld" }), false);
  // "reviewed" opens Sanctum layouts only: the Egg Heist island maps stay out by id and by scene
  assert.equal(mapIsListed({ id: "egg-heist", visibility: "reviewed" }), false);
  assert.equal(mapIsListed({ id: "egg-heist-team", visibility: "reviewed" }), false);
  assert.equal(mapIsListed({ id: "another-id", visibility: "reviewed", scene_ids: [3005] }), false);
  assert.equal(mapIsListed(null), false);
  assert.equal(mapIsListed(undefined), false);
});

test("the map list is the worlds and one Sanctums choice, with the open map's own list under them", () => {
  assert.match(explorer, /select\.addEventListener\("change", \(\) => openMapChoice\(select\.value\)\);/u);
  assert.match(explorer, /if \(select && select\.dataset\.listFor !== mapListKey\(\)\) fillMapSelect\(select\);/u);
  assert.match(explorer, /if \(isSanctumMap\(currentMap\(\)\)\) state\.lastSanctumMapId = state\.activeMapId;/u);
  const source = (name) => {
    const found = new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`, "u").exec(explorer)?.[0];
    assert.ok(found, `${name} is in the explorer`);
    return found;
  };
  // the page's own functions, run on a stand-in for the page: elements that only keep what is put in them
  const element = (tag) => ({
    tagName: tag.toUpperCase(), children: [], dataset: {},
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
  });
  const world = (id, label, group = "Current regions") => ({ id, label, group });
  const maps = [
    world("country-of-time", "Breezy Plains"), world("whisperwake-isles", "Whisperwake Isles"), world("astra", "Astra"),
    { id: "cave", label: "Cave", parent_map_id: "country-of-time", group: "Interiors" },
    { id: "cave-2", label: "Cave 2", parent_map_id: "country-of-time", group: "Interiors", availability: "awaiting_current_asset" },
    { id: "roof", label: "Roof", layer: { level: 2 }, group: "Interiors" },
    { id: "procedural-20071", label: "Crystal Cavern · 71", group: "Operation: Egg Heist", visibility: "reviewed" },
    { id: "procedural-20072", label: "Crystal Cavern · 72", group: "Operation: Egg Heist", visibility: "reviewed" },
  ];
  const page = (list, activeMapId, lastSanctumMapId = "") => {
    const state = { activeMapId, lastSanctumMapId, data: { maps: list, mapsById: new Map(list.map((map) => [map.id, map])) } };
    const opened = [];
    const made = new Function("document", "state", "currentMap", "switchMap", "updateMapTabs", `
      const SANCTUMS_CHOICE = "@sanctums";
      ${source("isSanctumMap")}; ${source("sanctumChoiceTarget")}; ${source("mapListKey")}; ${source("openMapChoice")}; ${source("fillMapSelect")};
      return { fillMapSelect, openMapChoice, mapListKey };`)(
      { createElement: element }, state, () => state.data.mapsById.get(state.activeMapId), (id) => opened.push(id), () => opened.push("list only"));
    const select = element("select");
    made.fillMapSelect(select);
    return { ...made, select, opened, state };
  };
  const shape = (select) => select.children.map((node) => (node.tagName === "OPTGROUP"
    ? `[${node.label}: ${node.children.map((option) => option.textContent).join(", ")}]` : node.textContent));

  // a world is open: the four choices, then that world's areas (not the one still awaiting its picture, not a floor)
  const plains = page(maps, "country-of-time");
  assert.deepEqual(shape(plains.select), ["Breezy Plains", "Whisperwake Isles", "Astra", "Sanctums", "[Breezy Plains areas (1): Cave]"]);
  assert.equal(plains.select.children[3].value, "@sanctums");
  assert.match(plains.select.children[3].dataset.search, /Crystal Cavern · 71 Crystal Cavern · 72/u);
  assert.equal(plains.select.dataset.listFor, "country-of-time");
  // one of its areas is open: the same list, so it is not filled again
  assert.equal(page(maps, "cave").select.dataset.listFor, "country-of-time");
  // a world with no areas: the four choices alone
  assert.deepEqual(shape(page(maps, "whisperwake-isles").select), ["Breezy Plains", "Whisperwake Isles", "Astra", "Sanctums"]);
  // a Sanctum layout is open: the four choices, then every layout
  const cavern = page(maps, "procedural-20072");
  assert.deepEqual(shape(cavern.select), ["Breezy Plains", "Whisperwake Isles", "Astra", "Sanctums", "[Sanctums (2): Crystal Cavern · 71, Crystal Cavern · 72]"]);
  assert.equal(cavern.select.dataset.listFor, "@sanctums");
  // "Sanctums" opens the layout last looked at, else the first; any other choice opens itself
  plains.openMapChoice("@sanctums");
  plains.openMapChoice("astra");
  assert.deepEqual(plains.opened, ["procedural-20071", "astra"]);
  const back = page(maps, "astra", "procedural-20072");
  back.openMapChoice("@sanctums");
  assert.deepEqual(back.opened, ["procedural-20072"]);
  // no reviewed Sanctum layout in the data: no such choice
  const none = page(maps.filter((map) => !map.id.startsWith("procedural-")), "astra");
  assert.deepEqual(shape(none.select), ["Breezy Plains", "Whisperwake Isles", "Astra"]);
  none.openMapChoice("@sanctums");
  assert.deepEqual(none.opened, ["list only"]);
  // worlds of more than one kind keep their headings
  const kinds = page([...maps, world("elsewhere", "Elsewhere", "Other maps")], "astra");
  assert.deepEqual(shape(kinds.select), ["[Current regions (3): Breezy Plains, Whisperwake Isles, Astra]", "[Other maps (1): Elsewhere]", "Sanctums"]);
});

test("a pin that is there again in every run cannot be marked collected", () => {
  const source = /function spawnCompletionId\(spawn\) \{[\s\S]*?\n\}/u.exec(explorer)?.[0];
  assert.ok(source, "spawnCompletionId is in the explorer");
  const spawnCompletionId = new Function(`
    const state = { data: null };
    const luminCompletionIdForSpawn = () => "";
    const respawnSecondsForSpawn = (spawn) => Number(spawn?.respawn_seconds) || 0;
    ${source}; return spawnCompletionId;`)();
  const chest = { map_id: "procedural-20071", item_id: "current-poi-1013", coordinate_key: "CURRENT_250_13_N27_81", marker_type: "misc" };
  assert.equal(spawnCompletionId(chest), "pin:procedural-20071:current-poi-1013:CURRENT_250_13_N27_81:collected");
  assert.equal(spawnCompletionId({ ...chest, repeats_each_run: true }), "");
  // not even with an id of its own, and only the value true says so
  assert.equal(spawnCompletionId({ ...chest, repeats_each_run: true, completion_id: "pin:a:b:c:collected" }), "");
  assert.equal(spawnCompletionId({ ...chest, repeats_each_run: "no" }), "pin:procedural-20071:current-poi-1013:CURRENT_250_13_N27_81:collected");
  // the kinds that could not be marked before still cannot
  assert.equal(spawnCompletionId({ ...chest, marker_type: "aniimo_spawn" }), "");
  assert.equal(spawnCompletionId({ ...chest, respawn_seconds: 600 }), "");
  assert.equal(spawnCompletionId(null), "");
});

test("current section overlays and cave entrances expose interior navigation", () => {
  assert.match(explorerHtml, /id="mapSectionShortcutLayer"/u);
  assert.match(explorerHtml, /id="mapOverlayBackButton"/u);
  assert.match(explorer, /function openMapOverlay\(mapId\)/u);
  assert.match(explorer, /map\?\.parent_map_id/u);
  assert.match(explorer, /switchMap\(parentMapId\)/u);
  assert.match(explorerStyles, /\.map-surface\.has-map-overlay \.map-viewport/u);
  assert.match(explorer, /Array\.isArray\(map\?\.map_sections\)/u);
  assert.match(explorer, /link\.style\.clipPath = `polygon/u);
  assert.match(explorer, /label\.textContent = section\.label/u);
  assert.match(explorer, /map\.parent_map_id === activeParentId/u);
  assert.match(explorer, /areas\.label = `\$\{parent\.label\} areas \(\$\{childMaps\.length\}\)`/u);
  assert.match(explorer, /closest\("\.map-section-link"\)\) return;/u);
  assert.match(explorer, /spawn\.hover_icon \|\| item\.hover_icon/u);
  assert.match(explorerStyles, /\.pin:hover \.pin-icon-selected/u);
  assert.match(explorerStyles, /\.pin\.pin-underground \{[\s\S]*--pin-size: 22px/u);
  assert.match(explorer, /const sections = Array\.isArray\(map\?\.map_sections\)/u);
  assert.match(explorer, /Number\(crop\.left\) - Number\(sourceCrop\.left\)/u);
  assert.match(explorer, /image: target\.image/u);
  assert.match(explorer, /\{ id: "all", label: "All current interiors" \}/u);
  assert.match(explorer, /const visible = showAll \|\| planElement\.dataset\.planId === selectedMode\?\.id/u);
  assert.doesNotMatch(explorer, /assets\/maps\/underground/u);
  assert.match(explorerStyles, /\.map-section-link \{[\s\S]*?background: transparent;/u);
  assert.match(explorerStyles, /\.map-underground-layer \{[\s\S]*?background: transparent;/u);
});

test("cave navigation uses the current in-game marker art rather than legacy custom arrows", () => {
  assert.match(explorer, /itemsById\?\.get\("current-poi-10600"\)\?\.icon/);
  assert.match(explorer, /map-section-label/);
  assert.match(explorer, /renderMapSections\(\);\s*updateUndergroundMapLayerVisibility\(\);\s*applyPendingSharedPinSelection/);
  assert.doesNotMatch(explorer, /map-layer-underground-(?:off|on)\.png/);
  assert.match(explorerStyles, /\.map-section-label\.is-visible\s*\{/);
});

test("Aniilog forms remain nested under one expandable species row", () => {
  assert.match(explorer, /function getAniilogGroupKey\(entry\)/u);
  assert.match(explorer, /entry\?\.family_id/u);
  assert.match(explorer, /function renderAniilogGroupedIndex\(entries, selectedId\)/u);
  assert.match(explorer, /const baseEntry = groupEntries\.find\(isAniilogBasicForm\) \|\| groupEntries\[0\]/u);
  assert.match(explorer, /className = "catalog-form-children"/u);
  assert.match(explorer, /toggle\.setAttribute\("aria-expanded", String\(expanded\)\)/u);
  assert.match(explorer, /persistAniilogExpandedGroups\(expandedGroups\)/u);
});

test("gameplay traits and Pet Manual objectives use separate catalog sections", () => {
  assert.match(explorer, /catalogAbilitySearchTerms\(entry\?\.traits\)/);
  assert.match(explorer, /catalogAbilitySearchTerms\(entry\?\.aniilog_research\)/);
  assert.match(explorer, /renderCatalogAbilitySection\("Traits", entry\.traits/);
  assert.match(explorer, /renderCatalogAbilitySection\(\s*"Aniilog Research",\s*entry\.aniilog_research/s);
  assert.ok(
    explorer.lastIndexOf('"Aniilog Research"')
      > explorer.indexOf('record.append(lowerGrid)'),
    "Aniilog Research should render after the desktop lower detail grid",
  );
});

test("mixed current Aniimo art families share one circular portrait treatment", () => {
  assert.match(explorer, /catalog-aniimo-portrait--full-body/);
  assert.match(explorerStyles, /\.catalog-aniimo-portrait\s*\{[^}]*border-radius:\s*50%/s);
  assert.match(explorerStyles, /\.catalog-aniimo-portrait--full-body\s*\{[^}]*padding:\s*3px/s);
  assert.match(explorerStyles, /\.item-row\.aniimo-row \.item-icon,[\s\S]*?border-radius:\s*50%/s);
});

test("Prismana markers expose their Nurture trigger separately from their type", () => {
  assert.match(explorer, /spawn\.spawn_mechanism \? \["Trigger", spawn\.spawn_mechanism\] : null/u);
});

test("packed PetManual videos use their lower grayscale plane as transparency", () => {
  assert.match(explorer, /ANIILOG_MEDIA_URL = contentUrl\("\.\/data\/aniilog_media\.json"\)/u);
  assert.match(explorer, /mediaByForm\.size !== payload\.entries\.length/u);
  assert.match(explorer, /function attachPackedAniimoBackdrop\(record, entry\)/u);
  assert.match(explorer, /video\.crossOrigin = "anonymous"/u);
  assert.match(explorer, /vec3 color = texture2D\(u_video, vec2\(v_uv\.x, 0\.5 \+ v_uv\.y \* 0\.5\)\)\.rgb/u);
  assert.match(explorer, /vec3 mask = texture2D\(u_video, vec2\(v_uv\.x, v_uv\.y \* 0\.5\)\)\.rgb/u);
  assert.match(explorer, /gl_FragColor = vec4\(color \* alpha, alpha\)/u);
  assert.match(explorerStyles, /\.catalog-aniimo-video-source\s*\{\s*display: none/u);
  assert.match(explorerStyles, /\.catalog-aniimo-video-backdrop\s*\{[\s\S]*?position: fixed/u);
});

test("Aniimo without verified wild locations do not offer Locate on Map", () => {
  assert.match(explorer, /if \(Array\.isArray\(entry\.map_ids\) && entry\.map_ids\.length\)/u);
  assert.doesNotMatch(explorer, /locate\.disabled = !Array\.isArray\(entry\.map_ids\)/u);
});

test("named and custom themes share one site-wide preference", () => {
  assert.match(landingHtml, /data-site-theme-select/u);
  assert.match(explorerHtml, /data-site-theme-select/u);
  // the picker sits in the header's menus (account menu; signed out, the gear's menu on the other pages)
  assert.match(landingHtml, /<label class="menu-theme-picker">\s*<span>Theme<\/span>/u);
  assert.match(explorerHtml, /<label class="menu-theme-picker">\s*<span>Theme<\/span>/u);
  assert.match(landingHtml, /theme-shell\.js/u);
  assert.match(explorerHtml, /theme-shell\.js/u);
  assert.match(themeShell, /aniilogs:explorer:preferences:v1/u);
  assert.match(themeShell, /label: "AniiLogs Night"/u);
  assert.match(themeShell, /label: "AniiLogs Meadow"/u);
  assert.match(themeShell, /label: "Emberpup"/u);
  assert.match(themeShell, /label: "Pawney"/u);
  assert.match(themeShell, /theme === "custom"/u);
  assert.match(themeShell, /aniilogs:themechange/u);
  assert.match(landingStyles, /:root\[data-color-mode="light"\]/u);
  assert.match(explorer, /window\.AniiLogsTheme\?\.syncControls\(id\)/u);
  assert.doesNotMatch(explorer, /\{ id: "themes", label: "Themes" \}/u);
  assert.doesNotMatch(landingApp, /COLOR_MODE_STORAGE_KEY/u);
});

test("public Aniimo artwork keeps a shipped video fallback while unverified runtimes are gated", () => {
  const body = explorer.slice(explorer.indexOf("function attachPackedAniimoBackdrop("), explorer.indexOf("function renderEvolutionSection("));
  assert.match(body, /entry\.showcase_media\?\.renderVerified === true/u);
  assert.doesNotMatch(body, /model-showcase|attachModelShowcase|game-authored-mask-runtime/u);
  assert.match(body, /showcaseMedia\.video/u);
  assert.match(explorer, /reviewStatus !== "approved"/u);
  assert.match(explorer, /renderVerified === true/u);
  assert.match(explorer, /video_layout === "rgb-alpha-vertical"/u);
  assert.match(explorer, /petmanual-artwork-manifest\.remote\.json/u);
  assert.match(explorer, /aniilogAppearanceSelection/u);
  assert.match(explorer, /entry\.showcase_variants = \[[\s\S]*shippedCommon,[\s\S]*videoVariants\.filter\(\(variant\) => variant\.id !== "common"\)/u);
  assert.doesNotMatch(explorer, /entry\.showcase_variants = Array\.isArray\(mediaEntry\.showcase_variants\)/u);
});

test("Pet Manual artwork manifest validation fails closed", () => {
  const body = explorer.slice(
    explorer.indexOf("function approvedYawFrames("),
    explorer.indexOf("const LEGACY_ANIILOG_EXPANDED_GROUPS_STORAGE_KEY"),
  );
  const approve = new Function(`${body}; return approvedPetManualVariants;`)();
  const entry = { form_id: "1002603", form_key: "rainbow" };
  const variant = {
    id: "sparkling-03",
    style: 3,
    label: "Sparkling Type III",
    video: "./media/aniimo/petmanual/1002603/sparkling-03.mp4",
    video_layout: "rgb-alpha-vertical",
    renderSource: "client-authored-capture",
    renderVerified: true,
    representativeHash: "a".repeat(64),
  };
  const manifest = {
    schema: "aniilogs.private.petmanual-artwork-manifest.v1",
    sourcePackage: 3544783,
    reviewStatus: "approved",
    forms: { "1002603": { formId: 1002603, variants: [variant] } },
  };
  assert.equal(approve(manifest, entry, 3544783).length, 1);
  assert.deepEqual(approve(manifest, { ...entry, form_key: "basic" }, 3544783), []);
  assert.deepEqual(approve({ ...manifest, reviewStatus: "staged-unapproved" }, entry, 3544783), []);
  assert.deepEqual(approve({ ...manifest, sourcePackage: 3535596 }, entry, 3544783), []);
  assert.deepEqual(approve({
    ...manifest,
    forms: { "1002603": { formId: 1002603, variants: [{ ...variant, video: "../leak.mp4" }] } },
  }, entry, 3544783), []);
  assert.deepEqual(approve({
    ...manifest,
    forms: { "1002603": { formId: 1, variants: [variant] } },
  }, entry, 3544783), []);
  assert.deepEqual(approve({
    ...manifest,
    forms: { "1002603": { formId: 1002603, variants: [{ ...variant, renderSource: "browser-reconstruction" }] } },
  }, entry, 3544783), []);
  assert.deepEqual(approve({
    ...manifest,
    forms: { "1002603": { formId: 1002603, variants: [{ ...variant, representativeHash: "not-a-capture-hash" }] } },
  }, entry, 3544783), []);
  assert.deepEqual(approve({
    ...manifest,
    forms: { "1002603": { formId: 1002603, variants: [{ ...variant, style: 13 }] } },
  }, entry, 3544783), []);
});

test("mobile artwork mode takes over the viewport and hides the Aniimo index", () => {
  assert.match(explorerStyles, /@media \(max-width: 760px\) \{[\s\S]*body\.aniilog-artwork-mode \.catalog-workspace \{[\s\S]*position: fixed;[\s\S]*inset: 0;[\s\S]*body\.aniilog-artwork-mode \.catalog-sidebar-content \{[\s\S]*display: none !important;/u);
  assert.match(explorerStyles, /body\.aniilog-artwork-mode \.catalog-panel \{[\s\S]*position: fixed;[\s\S]*width: 100vw;[\s\S]*height: 100dvh;/u);
  assert.match(explorerStyles, /@media \(max-width: 760px\) \{[\s\S]*body\.aniilog-artwork-mode #sidebar,[\s\S]*display: none !important;[\s\S]*body\.aniilog-artwork-mode \.map-panel,[\s\S]*width: 100vw;[\s\S]*body\.aniilog-artwork-mode \.catalog-panel \.catalog-aniilog-record\.is-showcase > \.catalog-identity \{[\s\S]*left: 0\.75rem;/u);
});

test("Aniimo rarity metadata stays in Cloudflare while reviewed videos remain gated", () => {
  assert.doesNotMatch(explorer, /ANIIMO_RARITY_STYLES/u);
  assert.match(explorer, /rarity-manifest\.remote\.json/u);
  assert.match(explorer, /const rarityRows = rarityManifest\?\.rarity_ui_order/u);
  assert.match(explorer, /new Set\(rarityRows\.map\(\(row\) => row\.id\)\)\.size !== rarityRows\.length/u);
  assert.match(explorer, /petmanual-artwork-manifest\.remote\.json/u);
  assert.match(explorer, /approvedPetManualVariants/u);
  assert.doesNotMatch(explorer, /approvedMaskRuntimeVariants|import\("\.\/model-showcase\.js"\)/u);
  assert.match(explorer, /aniilogAppearanceSelection: REQUESTED_ANIIMO_FORM_ID && REQUESTED_ANIIMO_RARITY/u);
  assert.match(explorer, /entry\.showcase_variants = \[[\s\S]*shippedCommon,[\s\S]*videoVariants\.filter/u);
  assert.match(worker, /connect-src 'self' blob:/u);
  assert.match(worker, /img-src 'self' data: blob:/u);
  assert.match(worker, /script-src 'self' https:\/\/aniilogs-api\.pages\.dev/u);
  assert.doesNotMatch(explorer, /paletteColor\(float value\)/u);
  assert.doesNotMatch(explorer, /u_paletteEnabled|u_gameShinyEnabled|u_channelRemapEnabled/u);
  assert.doesNotMatch(explorer, /client_rarity_manifest/u);
  assert.doesNotMatch(explorer, /ShinyEffect_Color\d+[^\n]*\.asset/u);
});

test("core skills swap in place with a reduced-motion safe comparison", () => {
  assert.match(explorer, /const swapVariant = async \(\) =>/u);
  assert.match(explorer, /prefers-reduced-motion: reduce/u);
  assert.match(explorer, /copy\.animate\(/u);
  assert.match(explorer, /showUpgrade = !showUpgrade;\s*renderVariant\(\)/u);
  assert.match(explorer, /catalog-skill-variant-note/u);
  assert.match(explorer, /Effect changed/u);
  assert.match(explorerStyles, /\.catalog-trait-icon-fallback/u);
});

test("the shared shell uses the selected accent, and the sidebar's title is the page's", () => {
  assert.match(landingStyles, /:root:not\(\[data-color-mode="light"\]\) nav a:hover,[\s\S]*?rgba\(var\(--accent-rgb\), 0\.13\)/u);
  assert.match(explorerHtml, /<h1 id="sidebarTitle">Interactive Map<\/h1>/u);
  assert.match(explorer, /els\.sidebarTitle\.textContent = \{ aniilog: "AniiLogs", itemlog: "Item-Logs", team: "Team Builder" \}/u);
  assert.doesNotMatch(explorerHtml, /AniiLogs Pathfinder/u);
  assert.doesNotMatch(landingHtml, /Aniimo explorers|tools every explorer|Explorer profiles/iu);
});

test("the shared shell keeps primary navigation visible and transitions fluidly", () => {
  assert.match(explorerHtml, /class="app-topbar"/u);
  assert.match(explorerHtml, /id="topNavMap"/u);
  assert.match(explorerHtml, /id="topNavItemlog"/u);
  assert.match(explorerStyles, /view-transition-name: aniilogs-topbar/u);
  assert.match(explorerStyles, /@view-transition\s*\{\s*navigation: auto/u);
  assert.match(landingStyles, /view-transition-name: aniilogs-topbar/u);
  assert.match(landingStyles, /\.site-header nav\s*\{[^}]*display: flex/u);
  assert.doesNotMatch(landingStyles, /@media \(max-width: 720px\)[\s\S]*?\bnav\s*\{\s*display: none/u);
  assert.match(landingStyles, /@media \(max-width: 820px\)/u);
  assert.match(explorerHtml, /class="app-topbar-brand-mark"/u);
  assert.match(explorerStyles, /\.app-topbar-context\s*\{\s*display: none/u);
  assert.match(landingStyles, /\.site-header\s*\{[\s\S]*?grid-template-columns: 1fr auto 1fr/u);
  assert.match(explorerStyles, /\.app-topbar\s*\{[\s\S]*?grid-template-columns: 1fr auto 1fr/u);
  assert.match(landingStyles, /\.site-header\s*\{[^}]*background: rgba\(var\(--panel-rgb\), 0\.97\)/u);
  assert.doesNotMatch(landingStyles, /\.site-header\s*\{[^}]*background: rgba\(18, 29, 33/u);
});

test("checklist Aniimo portraits are circular and current-build Lumin guides render when supplied", () => {
  assert.match(explorer, /checklist-aniimo-portrait/u);
  assert.match(explorerStyles, /\.checklist-aniimo-portrait\s*\{[^}]*border-radius:\s*50%/su);
  assert.match(explorer, /function renderLuminGuide\(\)/u);
  assert.match(explorer, /state\.checklistData\?\.lumin_guides/u);
});

test("listed regions without a verified surface remain selectable and explain their status", () => {
  assert.doesNotMatch(explorer, /option\.disabled = map\.availability === "awaiting_current_asset"/u);
  assert.match(explorer, /map-world--unavailable/u);
  assert.match(explorer, /the current game build does not include a verified map image yet/u);
  assert.match(explorerStyles, /\.map-world--unavailable::before/u);
});

test("the page background stays viewport-fixed while mobile content scrolls", () => {
  assert.match(explorerStyles, /body::before\s*\{[\s\S]*?position: fixed;[\s\S]*?inset: 0;/u);
  assert.match(explorerStyles, /body\s*\{[\s\S]*?isolation: isolate;[\s\S]*?background: var\(--background\);/u);
  assert.match(explorerStyles, /\.map-panel\.catalog-active\s*\{[\s\S]*?contain: none;/u);
  assert.match(explorerStyles, /\.catalog-aniimo-video-backdrop\s*\{[\s\S]*?position: fixed;[\s\S]*?object-position: center;/u);
});

test("logs are top-level sections while the Map sidebar contains only map tools", () => {
  assert.match(landingHtml, /href="\/explorer\/\?view=aniilog"[^>]*>Aniilog</u);
  assert.match(explorerHtml, /id="topNavAniilog"[^>]*>Aniilog</u);
  assert.match(explorerHtml, /id="topNavItemlog"/u);
  assert.match(explorerHtml, /id="topNavTeam"[^>]*>Team Builder</u);
  assert.match(explorerHtml, /id="aniilogWorkspaceTab"[^>]*hidden/u);
  assert.match(explorerHtml, /id="itemlogWorkspaceTab"[^>]*hidden/u);
  assert.match(explorer, /els\.workspaceTabs\.hidden = isFullPanelView\(\)/u);
  assert.match(explorer, /state\.sidebarView === "itemlog"\) els\.topNavItemlog/u);
  assert.match(explorer, /state\.sidebarView === "team"\) els\.topNavTeam/u);
});

test("the checklist is its own top-level section with unchanged completion ids", () => {
  assert.match(landingHtml, /href="\/explorer\/\?view=checklist"[^>]*>Checklists</u);
  assert.match(explorerHtml, /id="topNavChecklist" href="\/explorer\/\?view=checklist"[^>]*>Checklists</u);
  assert.doesNotMatch(explorerHtml, /id="checklistWorkspaceTab"/u);
  assert.match(explorerHtml, /<section id="checklistPanel"[\s\S]*?<div id="checklistList"/u);
  assert.match(explorer, /view === "team" \|\| view === "checklist"/u);
  assert.match(explorer, /els\.checklistPanel\.hidden = state\.sidebarView !== "checklist"/u);
  assert.match(explorer, /state\.sidebarView === "checklist"\) els\.topNavChecklist/u);
  assert.match(explorer, /els\.topNavChecklist\?\.addEventListener\("click", \(event\) => openWorkspaceFromNavigation\(event, "checklist"\)\)/u);
  // Locate leaves the checklist page for the map; progress keys stay the same so saved progress carries over.
  assert.match(explorer, /if \(state\.sidebarView === "checklist"\) showWorkspaceView\("map"\);/u);
  assert.match(explorer, /return `amber:\$\{sourceType\}:\$\{mapId\}:\$\{sceneId\}:\$\{coordinateKey\}:collected`;/u);
  assert.match(explorerStyles, /\.checklist-panel \.checklist-section-rows \{[^}]*grid-template-columns: repeat\(auto-fill/u);
});

test("Aniimo checklist cards have a tick per rarity, and the rare ones stay out of every total", () => {
  // One card per form; Types I-X, Dazzling and Shadow (counts_toward_total false) are tracked but never counted.
  assert.match(explorer, /setChecklistChildren\(cards, shown\.map\(checklistCard\)\);/u);
  assert.match(explorer, /const extras = states\.filter\(\(\{ completionState \}\) => !checklistStateCounts\(completionState\)\);/u);
  assert.match(explorer, /function checklistStateCounts\(completionState\) \{\s*return completionState\?\.counts_toward_total !== false;/u);
  assert.match(explorer, /\(entry\?\.completion_states \|\| \[\]\)\.filter\(checklistStateCounts\)\.forEach\(\(completionState\) => \{\s*const id = String\(completionState\?\.id \|\| ""\)\.trim\(\);\s*if \(!id \|\| seen\.has\(id\)\) return;/u);
  // A rare Sparkling is a Sparkling: ticking one ticks the form's Sparkling too.
  assert.match(explorer, /if \(checked && !checklistStateCounts\(completionState\) && sparklingId && !state\.completed\.has\(sparklingId\)\) \{\s*setCompletion\(sparklingId, true\);/u);
  // One box narrows the list: the one above it.
  assert.doesNotMatch(explorerHtml + explorer, /checklistSearchInput/u);
  assert.match(explorerHtml, /<input id="checklistFilterInput" class="search" type="search"[^>]*>\s*<\/div>\s*<\/div>\s*<div id="checklistList"/u);
  assert.match(explorer, /els\.checklistFilterInput\.addEventListener\("input"/u);
});

test("Team Builder mounts the skill and synergy builder from reviewed release data", () => {
  assert.match(explorer, /ENABLED_WORKSPACE_VIEWS = new Set\(\["map", "tracking", "checklist", "itemlog", "team"\]\)/u);
  assert.match(explorer, /TEAM_BUILDER_DATA_URL = SITE_CONFIG\.teamBuilderDataUrl \|\| contentUrl\("\.\/data\/team_builder_data\.json"\)/u);
  assert.match(explorer, /window\.AniilogsTeamBuilder\?\.show\(\{/u);
  assert.match(explorerHtml, /<script defer src="\.\/team-builder\.js\?v=[^"]+"><\/script>\s*<script defer src="\.\/app\.js/u);
  assert.match(explorerHtml, /id="topNavTeam"[^>]*>Team Builder<\/a>/u);
  assert.match(teamBuilder, /const TEAM_SIZE = 4;/u);
  assert.match(teamBuilder, /const MAX_ACTIVE_SKILLS = 2;/u);
  assert.match(teamBuilder, /How this skill works/u);
  assert.match(teamBuilder, /function synergyEffects\(\)/u);
  // Type matchups use the game's own multipliers; two defending elements multiply, as the combat code does.
  assert.match(teamBuilder, /const STRONG = 1\.6;/u);
  assert.match(teamBuilder, /const WEAK = 0\.625;/u);
  assert.match(teamBuilder, /\["types", "Type matchups"\]/u);
  assert.match(teamBuilder, /function formsWithTypes\(types\)/u);
  assert.doesNotMatch(teamBuilder, /2×|½×/u);
  assert.match(explorerHtml, /styles\.css\?v=0.21.90-build-width/u);
  assert.match(teamBuilder, /matchups\.groups\(matchups\.row\(data\.elements, types, mode\)\)/u);
  // Recommended partners strip, Skills | Build | Stats member tabs; stats use duel.js's grownStat on the
  // Aniilog's stat_growth, and unreleased partners or items only come from the Developer Mode overlay.
  assert.match(teamBuilder, /section\.append\(heading, renderPartners\(\), grid\);/u);
  assert.match(teamBuilder, /\{ id: "build", label: "Build" \}/u);
  assert.match(teamBuilder, /window\.AniilogsDuel\?\.grownStat/u);
  assert.match(teamBuilder, /window\.loadDeveloperOverlay\("team-builder"\)/u);
  assert.match(explorerStyles, /\.team-panel \{\s*container: team-panel \/ inline-size;/u);
  // Damage model and Try-Hard Guide data load before the 1v1 and Team Builder scripts that use them.
  assert.match(explorerHtml, /damage-model\.js\?v=[^"]+"><\/script>\s*<script defer src="\.\/damage-guide\.js\?v=[^"]+"><\/script>\s*<script defer src="\.\/aniimo-picker\.js\?v=[^"]+"><\/script>\s*<script defer src="\.\/held-item-picker\.js\?v=[^"]+"><\/script>\s*<script defer src="\.\/potential-editor\.js\?v=[^"]+"><\/script>\s*<script defer src="\.\/duel\.js/u);
  // Aniimo dropdowns get type-to-filter: the picker wraps the select, which still drives the change.
  assert.match(teamBuilder, /window\.AniilogsPicker\?\.enhance\(select, \{ placeholder: "Name, element, skill, trait or effect"/u);
  // Team setups: Standard, Interlink (allies bring Core skills) and Holo-Sim (4 + a reserve);
  // Ultimates come with the Aniimo rather than being picked.
  assert.match(teamBuilder, /id: "interlink", label: "Interlink"/u);
  assert.match(teamBuilder, /id: "holosim", label: "Holo-Sim"/u);
  assert.match(teamBuilder, /const MEMBER_SLOTS = 5;/u);
  assert.match(teamBuilder, /if \(value === "coop"\) return "interlink";/u);
  assert.doesNotMatch(teamBuilder, /ultimateSkill|Choose an Ultimate/u);
  // Synergy covers the whole battle roster, not just the selected slot.
  assert.match(teamBuilder, /function renderTeamPage\(\)/u);
  // The Core skill is the switch-skill and is always available, so it is never picked.
  assert.match(teamBuilder, /function coreSkill\(form\)/u);
  // Effects show the buff conditions they need; the upgraded Core skill shows only what changed.
  assert.match(teamBuilder, /function conditionText\(requires\)/u);
  assert.match(teamBuilder, /function renderUpgrade\(base, upgrade\)/u);
  assert.match(teamBuilder, /Everything not listed here is the same as the normal version\./u);
  assert.doesNotMatch(teamBuilder, /switchSkill|Switch-skill \(Core\)/u);
  assert.doesNotMatch(teamBuilder, /index === focus|Selected Aniimo's own buffs/u);
  assert.doesNotMatch(teamBuilder, /\/data\/|localhost|127\.0\.0\.1/u);
});

test("the desktop sidebar handle stays narrow and unobtrusive", () => {
  assert.match(explorerStyles, /\.sidebar-collapse-button\s*\{[\s\S]*?width: 26px/u);
  assert.match(explorerStyles, /\.sidebar-collapse-button\s*\{[\s\S]*?min-height: 56px/u);
  assert.match(explorerStyles, /\.sidebar-restore-button\s*\{[\s\S]*?width: 26px/u);
  assert.doesNotMatch(explorerStyles, /\.sidebar-collapse-button\s*\{[\s\S]*?font-size: 34px/u);
});

test("the top-right Discord control becomes an accessible account menu", () => {
  for (const html of [landingHtml, explorerHtml]) {
    assert.match(html, /data-account-menu/u);
    assert.match(html, /data-discord-icon/u);
    assert.match(html, />My Profile</u);
    assert.match(html, />Settings</u);
    assert.match(html, /aria-label="Sign in with Discord"/u);
  }
  assert.match(themeShell, /menu\.addEventListener\("pointerenter", openForPointer\)/u);
  assert.match(themeShell, /menu\.addEventListener\("focusin", cancelClose\)/u);
  assert.match(themeShell, /event\.key !== "Escape"/u);
  assert.match(landingHtml, /data-account-sign-in/u);
  assert.match(landingApp, /accountMenu\.hidden = true/u);
  assert.match(landingApp, /accountMenu\.hidden = false/u);
  assert.match(landingApp, /const label = link\.querySelector\("span"\)/u);
  assert.doesNotMatch(landingApp, /link\.textContent = link\.classList\.contains/u);
  assert.match(explorer, /function configureTopbarAccount\(account = null\)/u);
  assert.match(explorer, /popover\.insertBefore\(els\.settingsButton, els\.topbarLogoutButton\)/u);
  assert.match(explorer, /actions\.insertBefore\(els\.settingsButton, els\.topbarSignInLink\)/u);
  assert.match(explorer, /REQUESTED_SETTINGS_OPEN/u);
  assert.match(landingStyles, /\.account-menu-popover/u);
  assert.match(explorerStyles, /\.account-menu-popover/u);
  assert.match(landingStyles, /\.account-menu-trigger\s*\{[^}]*min-height: 36px/u);
  assert.match(landingStyles, /\.account-menu-trigger\s*\{[^}]*font-size: 12px/u);
  assert.match(landingStyles, /\.discord-icon\s*\{ width: 19px; height: 19px/u);
  assert.match(explorerStyles, /\[hidden\]\s*\{\s*display: none !important;/u);
});

test("developer diagnostics and role controls are server-entitlement gated", () => {
  assert.match(explorerHtml, /id="mapMeta" class="database-meta" hidden/u);
  assert.match(explorerHtml, /id="cloudSyncLink"[^>]*hidden/u);
  assert.match(explorerHtml, /id="topbarDeveloperButton"[^>]*hidden/u);
  assert.match(explorer, /state\.developerModeAvailable && state\.preferences\.developerMode/u);
  assert.match(explorer, /if \(state\.developerModeAvailable\) options\.push/u);
  assert.match(explorer, /if \(!state\.canGrantRoles\) return/u);
  assert.match(explorer, /\/admin\/developers\//u);
});

test("in-progress model QA opens only through active developer mode and a one-use POST handoff", () => {
  assert.match(explorer, /if \(!developerModeEnabled\(\) \|\| !state\.cloudSyncAuthenticated\) return;/u);
  assert.match(explorer, /apiFetch\("\/dev-preview\/ticket", \{ method: "POST" \}\)/u);
  assert.match(explorer, /previewButton\.hidden = !developerModeEnabled\(\)/u);
  // The Aniilog record's model button is public View Model, not developer QA.
  assert.doesNotMatch(explorer, /"Work-in-progress viewer"/u);
  assert.match(explorer, /form\.method = "POST";[\s\S]*input\.name = "ticket";[\s\S]*form\.submit\(\)/u);
  assert.doesNotMatch(explorer, /[?&]ticket=/u);
  assert.match(explorerStyles, /body\.aniilog-artwork-mode \.developer-preview-button \{\s*display: none;/u);
});

test("owner can choose signed-in Discord accounts for developer access", () => {
  assert.match(explorer, /if \(!state\.canGrantRoles\) return;\s*const accessCard/u);
  assert.doesNotMatch(explorer, /fastViewerCard|Fast desktop viewer/u);
  assert.match(explorer, /apiFetch\("\/admin\/developers"\)/u);
  assert.match(explorer, /payload\.accounts/u);
  assert.match(explorer, /Search signed-in accounts/u);
  assert.match(explorer, /account\.discordGlobalName,\s*account\.discordUsername,\s*account\.discordId/u);
  // The owner is protected; only the owner changes administrators; administrators manage testers, developers and players.
  assert.ok(explorer.includes('if (account.role === "owner") return [];'));
  assert.ok(explorer.includes('if (account.role === "administrator" && !state.canGrantAdministrator) return [];'));
  assert.ok(explorer.includes('...(state.canGrantAdministrator ? ["administrator"] : [])'));
  assert.ok(explorer.includes('updateDeveloperAccess(account, nextRole === "player" ? null : nextRole)'));
  assert.doesNotMatch(explorer, /Enter an exact Discord user ID/u);
  assert.match(explorerStyles, /\.developer-account-list\s*\{[^}]*overflow-y: auto;/u);
});

test("light and dark themes avoid whole-control opacity and dark-only text colors", () => {
  assert.match(landingStyles, /:root\[data-color-mode="light"\] \.site-header/u);
  assert.match(landingStyles, /:root:not\(\[data-color-mode="light"\]\) \.primary-button/u);
  assert.doesNotMatch(explorerStyles, /\.workspace-tab:disabled\s*\{[^}]*opacity:/u);
  assert.doesNotMatch(
    explorerStyles,
    /\.item-row:not\(\.enabled\):not\(\.partially-enabled\)\s*\{\s*opacity:\s*0\.45/u,
  );
  assert.match(explorerStyles, /\.checklist-category-tab\s*\{[\s\S]*?rgba\(var\(--background-rgb\), 0\.82\)/u);
  assert.match(explorerStyles, /\.catalog-description\s*\{[\s\S]*?color-mix\(in srgb, var\(--muted\)/u);
  assert.match(explorerStyles, /\.catalog-index-row--tiered \.catalog-index-copy small\s*\{[\s\S]*?var\(--text\)/u);
});

test("the shared shell uses the compact typography scale from the approved map UI", () => {
  assert.match(explorerStyles, /Inter, ui-sans-serif, system-ui/u);
  assert.doesNotMatch(explorerStyles, /ui-rounded/u);
  assert.match(explorerStyles, /\.brand h1\s*\{[\s\S]*?font-size: 18px/u);
  assert.match(explorerStyles, /\.map-select\s*\{[\s\S]*?font-size: 12px/u);
  assert.match(explorerStyles, /\.catalog-heading h1\s*\{[\s\S]*?clamp\(20px, 2\.2vw, 26px\)/u);
  assert.match(explorerStyles, /\.catalog-identity h2\s*\{[\s\S]*?font-size: 19px/u);
  assert.match(explorerStyles, /\.catalog-description\s*\{[\s\S]*?font-size: 13px/u);
  assert.match(landingStyles, /Inter, ui-sans-serif, system-ui/u);
  assert.doesNotMatch(landingStyles, /ui-rounded/u);
  assert.doesNotMatch(landingStyles, /7\.4rem/u);
  assert.doesNotMatch(landingStyles, /4\.5rem/u);
  for (const styles of [landingStyles, explorerStyles]) {
    assert.match(styles, /\.theme-picker-label\s*\{[^}]*align-items: center/u);
    assert.match(styles, /\.theme-picker-label\s*\{[^}]*flex-direction: column/u);
    assert.match(styles, /\.theme-picker\s*\{[^}]*width: 7rem/u);
    assert.match(styles, /\.theme-picker\s*\{[^}]*min-height: 24px/u);
    assert.match(styles, /\.theme-picker\s*\{[^}]*text-align: center/u);
    assert.match(styles, /\.theme-picker\s*\{[^}]*text-align-last: center/u);
    assert.match(styles, /\.account-sign-in\s*\{[^}]*width: 36px/u);
  }
  assert.match(landingStyles, /clamp\(2\.5rem, 5vw, 4\.4rem\)/u);
});

test("map and filter controls remain compact as the map inventory grows", () => {
  assert.match(explorerHtml, /id="mapTabs"[^>]*aria-label="Map selection"/u);
  assert.match(explorerHtml, /class="panel item-panel"[\s\S]*?for="searchInput"[\s\S]*?id="layerTabs"/u);
  assert.match(explorer, /document\.createElement\("select"\)/u);
  assert.match(explorer, /document\.createElement\("optgroup"\)/u);
  assert.match(explorer, /select\.addEventListener\("change"/u);
  assert.match(explorerStyles, /\.map-select\s*\{[\s\S]*?height: 34px/u);
  assert.match(explorerStyles, /\.map-filter-actions\s*\{[^}]*display: flex;[^}]*flex-wrap: wrap;/u);
  assert.match(explorerHtml, /class="share-pins-icon"/u);
  assert.doesNotMatch(explorer, /Share current pins/u);
});

test("Travel flattens redundant portal rows and never drops unclassified destinations", () => {
  assert.match(explorer, /\{ id: "bloom_branch", label: "Bloom Branches" \}/u);
  assert.match(explorer, /\{ id: "rv_park", label: "RV Parks" \}/u);
  assert.match(explorer, /\{ id: "transporter", label: "Transporters" \}/u);
  assert.match(explorer, /\{ id: "vein_rift", label: "Vein Rifts" \}/u);
  assert.match(explorer, /const FLAT_TELEPORT_GROUPS = new Set\(\[/u);
  assert.match(explorer, /"vein_abundance",\s*\n\]\);/u);
  assert.match(explorer, /flattenSingleItem: FLAT_TELEPORT_GROUPS\.has\(id\)/u);
  assert.match(explorer, /if \(flattenSingleItem && items\.length === 1\)/u);
  assert.match(explorer, /ungrouped\.forEach\(\(item\) => appendMapItemWithChildren\(section, item\)\)/u);
  assert.doesNotMatch(explorer, /label: "Other Travel"/u);
});

test("map hover keeps the normal icon unless a selected-state replacement exists", () => {
  assert.match(explorerStyles, /\.pin:has\(\.pin-icon-selected\):hover \.pin-icon:not\(\.pin-icon-selected\)/u);
  assert.doesNotMatch(explorerStyles, /(?:^|\n)\.pin:hover \.pin-icon:not\(\.pin-icon-selected\)/u);
});

test("only species-specific Aniimo map portraits receive the circular frame", () => {
  assert.match(explorer, /spawn\.marker_type === "aniimo_spawn" && spawn\.aniimo_id \? "pin-specific-aniimo"/u);
  assert.match(explorerStyles, /\.pin\.pin-specific-aniimo \.pin-icon/u);
  assert.doesNotMatch(explorerStyles, /\.pin\.pin-aniimo-spawn \.pin-icon\s*\{/u);
});

test("special Aniimo badges are unframed and anchored at the portrait top right", () => {
  assert.match(explorer, /function specialBadgeSource\(subject, fallback = null\)/u);
  assert.match(explorer, /function iconWithSpecialBadge\(icon, subject, fallback = null, className = ""\)/u);
  assert.match(explorer, /"item-icon-badge-frame"/u);
  assert.match(explorer, /makeIcon\("aniimo-special-badge", specialBadgeSource\(spawn, item\)\)/u);
  assert.match(explorer, /context\.drawImage\(specialBadge, x \+ size \/ 2 - 15, y - size \/ 2 - 3, 18, 18\)/u);
  assert.match(explorer, /"selection-icon-badge-frame"/u);
  assert.match(explorerStyles, /\.aniimo-special-badge\s*\{[^}]*top: -3px;[^}]*right: -3px;[^}]*border-radius: 0;[^}]*background: transparent;/su);
  assert.match(explorerStyles, /\.item-icon-badge-frame > \.aniimo-special-badge,[\s\S]*?\.selection-icon-badge-frame > \.aniimo-special-badge/u);
  assert.doesNotMatch(explorerStyles, /\.aniimo-special-badge\s*\{[^}]*border-radius:\s*(?:50%|999)/su);
});

test("map selections surface the reviewed short marker descriptions", () => {
  assert.match(explorer, /const described = spawn\.description \? spawn : item;\r?\n\s+const descriptionText = String\(described\.description \|\| luminMetadata\?\.guide \|\| ""\)\.trim\(\)/u);
  assert.match(explorer, /description\.className = "selection-description"/u);
  assert.match(explorer, /detail\.append\(title, description, \.\.\.\(guide\.textContent \? \[guide\] : \[\]\), grid\)/u);
  assert.match(explorerStyles, /\.selection-description\s*\{[^}]*font-size: 12px;/su);
});

test("the map organizes Lumin sources and counts the Blessed Aniimo spots from the game data", () => {
  assert.match(explorer, /function renderLuminMapSources\(section, layerItems\)/u);
  assert.match(explorer, /renderLuminMapSources\(section, layerItems\)/u);
  assert.match(explorer, /label: "Field boss first clears"/u);
  assert.match(explorer, /spawn\.special_type === "Alpha"/u);
  assert.match(explorer, /"blessed-aniimo", "description"/u);
  assert.match(explorer, /\.filter\(\(\[amberKind\]\) => amberKind === "blessing"\)\.length;/u);
  assert.match(explorer, /const LUMIN_AMBER_KINDS = Object\.freeze\(\{/u);
  assert.match(explorer, /LUMIN_AMBER_KINDS\[String\(spawn\.source_record_id \|\| ""\)\]/u);
  assert.match(explorer, /"91399363": \["blend_in", "Twine as Prawnch/u);
  assert.match(explorer, /"91130755": \["collection", "Start the timed run at its marker and collect 12 Lumin energy within 100 s/u);
  assert.doesNotMatch(explorer, /does not identify whether this Amber is ordinary, guarded, or ecosystem-based/u);
  assert.match(explorerStyles, /\.map-lumin-source\s*\{/u);
});

test("the live UI loads only the package-pinned reviewed private content route", async () => {
  const explorerConfig = await readFile(new URL("../public/explorer/app-config.js", import.meta.url), "utf8");
  assert.match(explorerConfig, /contentAvailable: true/u);
  assert.match(explorerConfig, /const contentBaseUrl = isLocalPreview/u);
  assert.match(explorerConfig, /contentPackageVersion: 3535596/u);
  assert.match(explorerConfig, /contentRevision = "20261224-build4238634-r111"/u);
  assert.match(explorerConfig, /aniilogs-api\.pages\.dev\/api\/content\/releases\/3535596/u);
  assert.match(explorerHtml, /id="contentUnavailable"[^>]*hidden/u);
  assert.doesNotMatch(explorerHtml, /src="https:\/\/aniilogs-api\.pages\.dev\/api\/content/u);
  assert.match(explorer, /if \(!CONTENT_AVAILABLE\)/u);
  assert.match(explorer, /Awaiting reviewed snapshot/u);
  assert.match(explorer, /`Game build \$\{GAME_BUILD\}`/u);
  assert.doesNotMatch(explorer, /v0\.9\.4-private-content/u);
  assert.match(explorerStyles, /\.content-unavailable\[hidden\]\s*\{\s*display: none/u);
});

test("desktop map selections open beside the selected marker and remain draggable", () => {
  assert.match(explorer, /mapSelectionPlacement: "floating"/u);
  assert.match(explorer, /function positionDesktopSelectionAtAnchor\(anchor\)/u);
  assert.match(explorer, /selectSpawn\(canvasCandidate\.index, \{ clientX: event\.clientX, clientY: event\.clientY \}\)/u);
  assert.match(explorer, /setDesktopSelectionAnchor\(Number\(anchor\?\.clientX\), Number\(anchor\?\.clientY\)\)/u);
  assert.match(explorer, /desktopSelectionHeading\.addEventListener\("pointerdown", startDesktopSelectionDrag\)/u);
  assert.match(explorerStyles, /#desktopSelectionPanel\.is-floating-placement \.panel-heading\s*\{[^}]*cursor: grab;/su);
});

test("internal test items are available only to entitled developer mode", () => {
  assert.match(explorer, /const DEVELOPER_ONLY_ITEM_NAME_PATTERNS/u);
  assert.match(explorer, /Test Furniture No/u);
  assert.match(explorer, /Avatar Frame Test/u);
  assert.match(explorer, /Test Held Item/u);
  assert.match(explorer, /Test Invitation Letter/u);
  assert.match(explorer, /View All Items/u);
  // Unreleased / test items come from the Developer Mode overlay, never from the public file.
  assert.match(explorer, /return itemlogEntriesWithDeveloperOverlay\(entries\);/u);
  assert.match(explorer, /if \(!developerContentAllowed\(\)\) return entries\.filter\(\(entry\) => !isTestNamedItemlogEntry\(entry\)\);/u);
  assert.match(explorer, /loadDeveloperOverlay\("itemlog"\)/u);
  assert.doesNotMatch(explorer, /client_visibility\?\.status === "developer-only"/u);
  assert.match(explorer, /function developerModeEnabled\(\) \{\s*return Boolean\(state\.developerModeAvailable && state\.preferences\.developerMode\);/su);
  assert.match(explorer, /if \(state\.sidebarView === "itemlog"\) renderCatalogPreview\(\);/u);
});

test("item records show current-client source and unlock references without claiming availability", async () => {
  const worker = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(worker, /Object\.assign\(entry, patch\.item_audit\[entry\.item_id\]\)/u);
  assert.match(explorer, /function renderItemLogClientReferences\(entry\)/u);
  assert.match(explorer, /References in the current client files; a listed route does not confirm/u);
  assert.match(explorer, /No direct source or unlock reference was found/u);
  assert.match(explorer, /source\.source_id/u);
  assert.match(explorer, /unlock\.source_table/u);
  assert.match(explorer, /Same-name definitions/u);
});

test("game rich text is rendered with safe DOM nodes", () => {
  assert.match(explorer, /function appendGameRichText\(element, value\)/u);
  assert.match(explorer, /const tokenPattern = \/<style=/u);
  assert.ok(explorer.includes('<link="[^"]*">'));
  assert.match(explorer, /document\.createTextNode/u);
  assert.match(explorer, /appendGameRichText\(description, displayed\.description\)/u);
  assert.match(explorer, /appendGameRichText\(description, entry\.description\)/u);
  assert.match(explorerStyles, /\.game-rich-text--hint-bgl/u);
});

test("current-build RV progression is applied and rendered on item details", async () => {
  const worker = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(worker, /patch\.item_rv_details/u);
  assert.match(worker, /entry\.rv_details = patch\.item_rv_details\[entry\.item_id\]/u);
  assert.match(explorer, /function renderRvProgression\(details\)/u);
  assert.match(explorer, /createCatalogSection\("RV progression"\)/u);
  assert.match(explorer, /renderRvProgression\(entry\.rv_details\)/u);
  assert.match(explorer, /label\.textContent = "Required materials"/u);
  assert.match(explorer, /ingredients\.forEach\(\(ingredient\) => list\.append\(renderItemlogReference\(ingredient\)\)\)/u);
  assert.match(explorerStyles, /\.catalog-rv-upgrade-grid/u);
  assert.match(explorerStyles, /\.catalog-rv-production-card/u);
});

test("current-build Held Item effects and underline markup are rendered safely", async () => {
  const worker = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(worker, /patch\.item_held_details/u);
  assert.match(explorer, /function renderHeldItemDetails\(details\)/u);
  assert.match(explorer, /createCatalogSection\("Held Item stats & effects"\)/u);
  assert.match(explorer, /Advanced effect · Tier/u);
  // Advanced effects unlock by the held item's level now (no Rune Energy since launch).
  assert.match(explorer, /Number\(tier\.unlock_level \?\? tier\.rune_energy_required\)/u);
  assert.match(explorer, /badgeLabel\.textContent = "Held item level"/u);
  assert.match(explorer, /document\.createElement\(match\[2\] === "b"/u);
  assert.match(explorerStyles, /\.catalog-held-item-effect-card/u);
});

test("beta items (the July playtest runes) are archived and shown only with Settings > Show beta items", () => {
  assert.match(explorer, /showBetaItems: false,/u);
  assert.match(explorer, /showBetaItems: Boolean\(preferences\?\.showBetaItems\)/u);
  assert.match(explorer, /showBetaItems: Boolean\(preferredPreferences\.showBetaItems\)/u);
  assert.match(explorer, /betaTitle\.textContent = "Show beta items"/u);
  assert.match(explorer, /betaDetail\.textContent = "Items and systems from the July playtest that aren't in the live game, like runes"/u);
  // Off: every beta entry (the archive, the July category, 554xxx ids) stays out of the list, counts and links.
  assert.match(explorer, /entries: shown \? \[\.\.\.entries, \.\.\.archived\] : entries\.filter\(\(entry\) => !isBetaItemlogEntry\(entry\)\)/u);
  assert.match(explorer, /const entries = visibleItemlogEntries\(\);\s*return itemlogEntriesWithDeveloperOverlay\(entries\);/u);
  assert.match(explorer, /return visibleItemlogEntries\(\)\.find\(/u);
  assert.match(explorer, /const BETA_ITEMLOG_CATEGORIES = new Set\(\["Carried Item - Rune"\]\);/u);
  assert.match(explorer, /if \(betaItemsShown\(\)\) appendCategoryOption\(quickCategories, "Carried Item - Rune"/u);
  // On: labelled, and held items show their July rune slots under the current unlock info.
  assert.match(explorer, /const BETA_ITEM_LABEL = "Beta \(July playtest\)";/u);
  assert.match(explorer, /if \(isBetaItemlogEntry\(entry\)\) name\.append\(" ", makeBetaItemBadge\(\)\);/u);
  assert.match(explorer, /renderCarriedItemRuneLayout\(betaRuneSocketLayout\(entry\), betaRuneReference\(\)\)/u);
  assert.match(explorerStyles, /\.catalog-beta-badge \{/u);
});

test("item filters retain useful quality and enriched-data facets", () => {
  assert.match(explorer, /id: "has-held-stats", label: "Equippable Held Items"/u);
  assert.match(explorer, /id: "has-rv-details", label: "Has RV requirements"/u);
  assert.match(explorer, /id: `quality:\$\{quality\}`/u);
  assert.match(explorer, /selectedSource === "has-held-stats"/u);
  assert.match(explorer, /selectedSource\.startsWith\("quality:"\)/u);
  assert.match(explorer, /Maximum enhancement/u);
  assert.match(explorer, /Base attributes at maximum/u);
});

test("Astra POIs use current map-marker art inside the in-game marker frame", () => {
  assert.match(explorer, /function isAstraMarkPointIcon\(source\)/u);
  assert.match(explorer, /pin\.classList\.add\("pin-astra-markpoint"\)/u);
  assert.match(explorer, /context\.roundRect\(x - size \/ 2, y - size \/ 2, size, size, radius\)/u);
  assert.match(explorerStyles, /\.pin-astra-markpoint \.pin-body/u);
});

test("all current Aniimo client languages are available across the site", async () => {
  const localization = await readFile(new URL("../public/explorer/localization.js", import.meta.url), "utf8");
  const landing = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const privacy = await readFile(new URL("../public/privacy.html", import.meta.url), "utf8");
  for (const locale of ["en", "de-DE", "es-ES", "fr-FR", "id-ID", "ja", "ko", "pt-PT", "ru-RU", "th-TH", "vi-VN", "zh-CN", "zh-TW"]) {
    assert.ok(localization.includes(`${locale}:`) || localization.includes(`"${locale}"`));
  }
  assert.match(localization, /const AUTO_START = document\.currentScript\?\.dataset\.autoStart === "true"/u);
  assert.match(landing, /localization\.js[^>]+data-auto-start="true"/u);
  assert.match(privacy, /localization\.js[^>]+data-auto-start="true"/u);
});

test("the flag-only header language control shares the Settings preference", async () => {
  const localization = await readFile(new URL("../public/explorer/localization.js", import.meta.url), "utf8");
  const landing = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  for (const html of [landing, explorerHtml]) {
    assert.match(html, /class="language-picker" data-site-language-select/u);
    assert.match(html, /<option value="en">🇺🇸<\/option>/u);
    assert.match(html, /<option value="zh-TW">🇹🇼<\/option>/u);
    assert.doesNotMatch(html, /class="language-picker-label"/u);
  }
  assert.match(localization, /function setPreferredLocale\(locale, \{ reload = true \} = \{\}\)/u);
  assert.match(localization, /language: normalized/u);
  assert.match(localization, /querySelectorAll\("\[data-site-language-select\]"\)/u);
  assert.match(explorer, /languageSelect\.dataset\.siteLanguageSelect = ""/u);
  assert.match(explorer, /AniipediaI18n\.setPreferredLocale\(languageSelect\.value, \{ reload: false \}\)/u);
  assert.match(explorerStyles, /\.language-picker\s*\{[^}]*width: 38px;[^}]*appearance: none;/su);
});

test("the compact theme selector leaves room for full theme names", async () => {
  const landingStyles = await readFile(new URL("../public/styles.css", import.meta.url), "utf8");
  assert.match(explorerStyles, /\.theme-picker\s*\{[^}]*width: 7rem;[^}]*max-width: 7rem;/su);
  assert.match(explorerStyles, /\.app-topbar-actions \.theme-picker\s*\{[^}]*width: 6\.75rem;/su);
  assert.match(landingStyles, /\.theme-picker\s*\{[^}]*width: 7rem;[^}]*max-width: 7rem;/su);
});

test("the local private-content bridge is scoped and contains no machine-specific path", () => {
  assert.match(localContentServer, /http:\/\/127\.0\.0\.1:8787/u);
  assert.match(localContentServer, /access-control-allow-origin/u);
  assert.match(localContentServer, /no-store/u);
  assert.doesNotMatch(localContentServer, /[A-Z]:\\Users\\/u);
});

test("collectable tracking remains usable without verified respawn timing", () => {
  assert.match(explorer, /return Boolean\(spawn && item && spawn\.marker_type === "collect_item"\)/u);
  assert.doesNotMatch(explorer, /if \(!id \|\| !itemId \|\| !mapId \|\| !respawnSeconds\) return null/u);
  assert.match(explorer, /"Save to Tracking"/u);
  assert.match(explorer, /"Respawn timing unavailable"/u);
  assert.match(explorer, /"Choose an item on the map"/u);
});

test("signed-in settings present cloud progress instead of browser-storage controls", () => {
  assert.match(explorer, /if \(!state\.cloudSyncAuthenticated\) \{[\s\S]*?name\.textContent = "This browser"/u);
  assert.match(explorer, /if \(state\.cloudSyncAuthenticated\) cloudAccount\.append\(cloudIdentity, stats\)/u);
  assert.match(explorer, /if \(!state\.cloudSyncAuthenticated\) appendSettingsStorageError\(settingsPanel\)/u);
  assert.match(explorer, /tracking and checklist progress sync across devices/u);
});

test("the shown game build is separate from the R2 release id", async () => {
  const config = await readFile(new URL("../public/explorer/app-config.js", import.meta.url), "utf8");
  // The R2 release and the live viewer's approved package stay on 3535596.
  assert.match(config, /contentPackageVersion: 3535596,/u);
  assert.match(config, /releases\/3535596"/u);
  assert.match(config, /gameBuild: 4238634,/u);
  assert.match(explorer, /const GAME_BUILD = String\(SITE_CONFIG\.gameBuild \|\| CONTENT_PACKAGE_VERSION \|\| ""\)\.trim\(\);/u);
  assert.match(explorer, /\? `Game build \$\{GAME_BUILD\}`/u);
  assert.match(explorer, /sourcePackage !== CONTENT_PACKAGE_VERSION/u);
});

test("the Roles list knows testers, warns before Developer Mode is taken away, and stays searchable as it grows", () => {
  // a tester is a role of its own in the list (not shown as a player and offered "Make tester" again)
  assert.match(explorer, /DEVELOPER_ROLE_RANK = Object\.freeze\(\{ player: 0, tester: 1, developer: 2, administrator: 3, owner: 4 \}\)/u);
  // one role menu per account; demoting a developer or administrator to tester or player asks first
  assert.match(explorer, /function developerRoleChoices\(account\)/u);
  assert.match(explorer, /DEVELOPER_MODE_ROLES\.has\(account\.role\) && !DEVELOPER_MODE_ROLES\.has\(nextRole\)\s*&& !window\.confirm\(/u);
  // role chips with counts, search, and "Show more" instead of one long column
  assert.match(explorer, /function renderDeveloperRoleFilters\(container, rows\)/u);
  assert.match(explorer, /Show more \(/u);
  assert.ok(explorerStyles.includes('.developer-role-filters .developer-role-chip[aria-pressed="true"]'));
});

test("Show collected is on by default, and an old saved off from the previous default turns on once", () => {
  assert.match(explorer, /showCollected: true,\s*showCollectedVersion: 2,/u);
  assert.match(explorer, /return Number\(preferences\?\.showCollectedVersion\) >= 2 \? Boolean\(preferences\.showCollected\) : true;/u);
  assert.match(explorer, /!\(Number\(preferences\?\.showCollectedVersion\) >= 2\)/u);
});

test("Lumin puzzles draw their route from the game data when selected", async () => {
  const routes = await readFile(new URL("../public/explorer/lumin-routes.js", import.meta.url), "utf8");
  assert.match(routes, /window\.ANIILOGS_LUMIN_ROUTES = Object\.freeze\(\{/u);
  assert.match(routes, /"CURRENT_N1031_59_293_58": \{"kind":"collection","points":\[/u);
  assert.match(explorer, /function renderLuminRoute\(\)/u);
  assert.match(explorer, /luminRouteFor\(spawn\) \? \["Route", luminRouteSummary\(luminRouteFor\(spawn\)\)\] : null/u);
  assert.match(explorerHtml, /<svg id="mapRouteLayer" class="map-route-layer"/u);
  assert.match(explorerStyles, /\.map-route-line\s*\{[^}]*stroke-dasharray/su);
});

test("a Lumin puzzle and its Amber are marked collected together", async () => {
  const routes = await readFile(new URL("../public/explorer/lumin-routes.js", import.meta.url), "utf8");
  assert.match(routes, /window\.ANIILOGS_LUMIN_LINKS = Object\.freeze\(\{/u);
  assert.match(explorer, /function setLinkedCompletion\(id, completed\) \{\s*setCompletion\(id, completed\);\s*\(LUMIN_LINKS\[id\] \|\| \[\]\)\.forEach/u);
  assert.match(explorer, /setLinkedCompletion\(id, collected\);/u);
  assert.match(explorer, /setLinkedCompletion\(completionId, checked\);/u);
});

test("Lumin Ambers say what they wait for: time of day, weather, tide, questline, hidden trigger", async () => {
  const routes = await readFile(new URL("../public/explorer/lumin-routes.js", import.meta.url), "utf8");
  assert.match(routes, /window\.ANIILOGS_LUMIN_GATES = Object\.freeze\(\{/u);
  assert.match(routes, /"CURRENT_N101_16_683_34": \[\["tide", "Low tide, Night 20:00–06:00 \(in-game clock\)"\]\]/u);
  assert.match(explorer, /function luminGateRows\(spawn\)/u);
  assert.match(explorer, /\.\.\.gateRows,/u);
});

test("Breezy Plains Lumin Ambers get the same kind and how-to as Whisperwake's", async () => {
  const routes = await readFile(new URL("../public/explorer/lumin-routes.js", import.meta.url), "utf8");
  assert.match(routes, /window\.ANIILOGS_LUMIN_KINDS = Object\.freeze\(\{/u);
  assert.match(explorer, /\|\| LUMIN_AMBER_KINDS_BY_KEY\[String\(spawn\.coordinate_key \|\| ""\)\]/u);
  assert.match(explorer, /runaway: "Runaway Amber",/u);
});
