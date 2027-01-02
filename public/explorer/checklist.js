// The Checklist page (/explorer/?view=checklist), and the ids and ticks the map shares with it. A plain script beside
// app.js: both share one name space, so it is loaded before app.js and uses app.js's names only inside functions.

// Lumin entries the checklist leaves out, so each find counts once: a Themed Puzzle that gives no Amber
// (LUMIN_NO_AMBER), and an Amber linked to a puzzle entry that is itself on the checklist (the puzzle stands for both).
const LUMIN_NO_AMBER = new Set(window.ANIILOGS_LUMIN_NO_AMBER || []);
const LUMIN_SANCTUM_ENTRIES = [...(window.ANIILOGS_SANCTUM_LUMIN || []), ...(window.ANIILOGS_MORPHLING_LUMIN || [])];
let luminLeftOutCache = new WeakMap();
function luminChecklistLeftOut(entries) {
  if (luminLeftOutCache.has(entries)) return luminLeftOutCache.get(entries);
  const ids = new Set(entries.map((entry) => entry?.completion_states?.[0]?.id).filter(Boolean));
  const out = new Set(LUMIN_NO_AMBER);
  ids.forEach((id) => {
    if (!id.startsWith("amber:overworld:")) return;
    if ((LUMIN_LINKS[id] || []).some((linkedId) => ids.has(linkedId) && !LUMIN_NO_AMBER.has(linkedId))) out.add(id);
  });
  luminLeftOutCache.set(entries, out);
  return out;
}

// The kinds of find on the map, shown together by area.
const CHECKLIST_FIND_KINDS = Object.freeze(["chests", "ambers", "journal"]);

// The page's tiles: the data file's four, then the collections (checklist-collections.js).
function checklistCategories() {
  return [...(Array.isArray(state.checklistData?.categories) ? state.checklistData.categories : []), ...checklistCollections.lists];
}

function checklistEntriesForCategory(category = state.checklistCategory) {
  if (!Array.isArray(state.checklistData?.entries)) return [];
  if (checklistCollections.byList.has(category)) return checklistCollectionEntries(category);
  const extra = developerContentAllowed() ? developerEntries.checklist : [];
  const leftOut = luminChecklistLeftOut(state.checklistData.entries);
  const sanctums = state.checklistData.entries.some((entry) => entry?.map_id === "country-of-time")
    && !state.checklistData.entries.some((entry) => entry?.kind === "lumin_sanctum") ? LUMIN_SANCTUM_ENTRIES : [];
  return [...state.checklistData.entries, ...sanctums, ...(category === "journal" ? checklistCollections.pages : []),
    ...(category === "chests" ? checklistSanctumChests() : []), ...extra].filter((entry) => (
    entry?.category === category && !leftOut.has(entry?.completion_states?.[0]?.id)
  ));
}

const LUMIN_CHECKLIST_TABS = Object.freeze([
  { id: "ambers", label: "Ambers", kind: "lumin_amber", sourceType: "overworld" },
  { id: "sanctums", label: "Sanctums", kind: "lumin_sanctum", sourceType: "sanctum" },
  { id: "markings", label: "Markings", kind: "lumin_amber", sourceType: "lumin_marking" },
  { id: "boss-clears", label: "Bosses", kind: "lumin_amber", sourceType: "quest" },
  { id: "event-embers", label: "Events", kind: "lumin_amber", sourceType: "event" },
  { id: "morphlings", label: "Morphlings", kind: "lumin_morphling", sourceType: "morphling" },
]);

// The chests' groups, on this page and in the map's filter: one per tier of modern chest, and the Ancient chests
// (every tier) on their own.
const CHEST_CHECKLIST_TABS = Object.freeze([
  { id: "basic", label: "Basic", tier: "blue" },
  { id: "exquisite", label: "Exquisite", tier: "purple" },
  { id: "magnificent", label: "Magnificent", tier: "gold" },
  { id: "ancient", label: "Ancient" },
]);

const CHECKLIST_CHEST_GROUP_LABELS = Object.freeze({
  basic: "Basic chests", exquisite: "Exquisite chests", magnificent: "Magnificent chests", ancient: "Ancient chests",
});

// The Journey Journal's groups: its three parts, as the game's own journal has them.
const JOURNAL_CHECKLIST_TABS = Object.freeze([
  { id: "writings", label: "Writings" },
  { id: "landscapes", label: "Landscapes" },
  { id: "curio", label: "Curio" },
]);

// The groups each kind of find has, and which of them an entry is in.
const CHECKLIST_SUB_TABS = Object.freeze({
  ambers: { tabs: LUMIN_CHECKLIST_TABS, has: (tab, entry) => entry?.kind === tab.kind && entry?.source_type === tab.sourceType },
  chests: {
    tabs: CHEST_CHECKLIST_TABS,
    has: (tab, entry) => (tab.tier ? entry?.chest_tier === tab.tier && !isAncientChest(entry) : isAncientChest(entry)),
  },
  journal: { tabs: JOURNAL_CHECKLIST_TABS, has: (tab, entry) => entry?.journal_part === tab.id },
});

function checklistSpecialEntries() {
  return Array.isArray(state.checklistData?.special_entries)
    ? state.checklistData.special_entries
    : [];
}

// The rare Sparkling columns (Dazzling, Shadow) are extras: they are tracked but left out of every total. So is the Sparkling
// of an Aniimo with Transmog (Irisalis, Tempestra): the game's Aniilog has none for it, the look comes from Transmog alone.
function checklistStateCounts(completionState) {
  return completionState?.counts_toward_total !== false;
}

function checklistCompletionStateIds(entries) {
  const ids = new Set();
  entries.forEach((entry) => {
    (entry?.completion_states || []).filter(checklistStateCounts).forEach((completionState) => {
      const id = String(completionState?.id || "").trim();
      if (id) ids.add(id);
    });
  });
  return ids;
}

// (without a list: every category's, for the settings' "Checklist entries")
function completedChecklistCount(entries = [
  ...checklistCategories().flatMap((category) => checklistEntriesForCategory(category?.id)),
  ...checklistSpecialEntries(),
]) {
  const stateIds = checklistCompletionStateIds(entries);
  return [...stateIds].filter((id) => state.completed.has(id)).length;
}

function checklistCompletionStateQuantity(completionState) {
  const value = Number(completionState?.quantity ?? 1);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 1;
}

// The game's Lumin counter for a region stops at its cap (Breezy Plains: 200, though more can be found there); every
// find stays on the map and checklist, only the counted Lumin stop at the cap.
const LUMIN_REGION_CAPS = Object.freeze({ "country-of-time": 200 });

function checklistProgress(entries) {
  if (entries.some((entry) => entry?.category === "journal")) return checklistFindProgress(entries);
  const useRewardQuantities = entries.some((entry) => entry?.category === "ambers" || entry?.kind === "sanctum_chests");
  const seen = new Set();
  const byRegion = new Map();
  let completed = 0;
  let total = 0;
  entries.forEach((entry) => {
    if (isDeveloperOverlayEntry(entry)) return;
    const cap = useRewardQuantities && entry?.category === "ambers" ? LUMIN_REGION_CAPS[entry?.map_id] : undefined;
    (entry?.completion_states || []).filter(checklistStateCounts).forEach((completionState) => {
      const id = String(completionState?.id || "").trim();
      if (!id || seen.has(id)) return;
      seen.add(id);
      const quantity = useRewardQuantities ? checklistCompletionStateQuantity(completionState) : 1;
      const done = state.completed.has(id) ? quantity : 0;
      if (cap === undefined) {
        total += quantity;
        completed += done;
        return;
      }
      const region = byRegion.get(entry.map_id) || { cap, total: 0, completed: 0 };
      region.total += quantity;
      region.completed += done;
      byRegion.set(entry.map_id, region);
    });
  });
  byRegion.forEach((region) => {
    total += Math.min(region.total, region.cap);
    completed += Math.min(region.completed, region.cap);
  });
  return { completed, total };
}

function totalChecklistCompletions() {
  if (!state.checklistData) return state.completed.size;
  return completedChecklistCount();
}

// The area a row's pin is in. Many Lumin rows carry only the area's number (large_area_id); its name is on the other
// rows of the same area.
let checklistAreaNames = new WeakMap();
function checklistAreaName(entry) {
  if (entry?.area_name) return entry.area_name;
  const entries = state.checklistData?.entries;
  if (!entry?.large_area_id || !Array.isArray(entries)) return "";
  if (!checklistAreaNames.has(entries)) {
    checklistAreaNames.set(entries, new Map(entries.filter((row) => row?.area_name && row.large_area_id)
      .map((row) => [`${row.map_id}:${row.large_area_id}`, row.area_name])));
  }
  return checklistAreaNames.get(entries).get(`${entry.map_id}:${entry.large_area_id}`) || "";
}

function checklistEntryMatches(entry) {
  if (!state.checklistSearch.length) return true;
  return searchHits(searchText([
    entry?.name,
    entry?.text && checklistGameText(entry.text),
    entry?.form_label,
    entry?.aniilog_number,
    entry?.source_label,
    entry?.map_label,
    entry?.research_country?.name,
    checklistAreaName(entry),
    entry?.quest_name,
    entry?.rewards && [entry.rewards, checklistContents(entry.rewards)],
    entry?.classification,
    entry?.detail,
    entry?.completion_states?.filter(checklistStateCounts).map((completionState) => completionState?.label),
  ]), state.checklistSearch);
}

const LUMIN_COMPLETION_MARKER_TYPES = new Set(["lumin_amber", "lumin_marking", "teleport_sanctum", "quest_lumen_seed", "lumin_event"]);
const LUMIN_CHECKLIST_ENTRY_KINDS = new Set(["lumin_amber", "lumin_sanctum", "lumin_morphling"]);

// A Sanctum (a map teleport) gives Lumin Amber on its first clear (lumin-routes.js, ANIILOGS_SANCTUM_LUMIN): every
// Breezy Plains one, and elsewhere the ones that list names (Whisperwake's Memories of the Shoals, Season 2).
const LUMIN_SANCTUM_PIN_KEYS = new Set((window.ANIILOGS_SANCTUM_LUMIN || []).map((entry) => `${entry.scene_id}:${entry.coordinate_key}`));
function isLuminSanctumSpawn(spawn) {
  return spawn?.marker_type === "teleport" && spawn?.teleport_type === "sanctum"
    && (String(spawn?.scene_id) === "3000" || LUMIN_SANCTUM_PIN_KEYS.has(`${spawn?.scene_id}:${spawn?.coordinate_key}`));
}

// A Breezy Plains Morphling's Memory (a map "misc" mark) gives one Lumin Amber on its first clear (ANIILOGS_MORPHLING_LUMIN).
function isLuminMorphlingSpawn(spawn) {
  return spawn?.item_id === "current-poi-10402" && String(spawn?.scene_id) === "3000";
}

function isLuminCompletionSpawn(spawn) {
  return Boolean(spawn) && (LUMIN_COMPLETION_MARKER_TYPES.has(spawn.marker_type) || isLuminSanctumSpawn(spawn)
    || isLuminMorphlingSpawn(spawn));
}

function isLuminChecklistEntry(entry) {
  return LUMIN_CHECKLIST_ENTRY_KINDS.has(entry?.kind);
}

// A checklist row that is a map pin (a Lumin's, a chest's, a Journey Journal page's): it can be located, and its tick
// is the pin's.
function isMapPinChecklistEntry(entry) {
  return isLuminChecklistEntry(entry) || entry?.kind === "treasure_chest" || entry?.kind === "journal_page";
}

function luminSourceTypeForSpawn(spawn) {
  if (spawn?.marker_type === "lumin_amber") return "overworld";
  if (spawn?.marker_type === "lumin_marking") return "lumin_marking";
  if (spawn?.marker_type === "teleport_sanctum" || isLuminSanctumSpawn(spawn)) return "sanctum";
  if (isLuminMorphlingSpawn(spawn)) return "morphling";
  if (spawn?.marker_type === "quest_lumen_seed") return "quest";
  if (spawn?.marker_type === "lumin_event") return "event";
  return "";
}

function luminCompletionIdForSpawn(spawn) {
  if (!isLuminCompletionSpawn(spawn)) return "";
  const explicitCompletionId = String(spawn?.completion_id || "").trim();
  if (explicitCompletionId) return explicitCompletionId;
  const sourceType = luminSourceTypeForSpawn(spawn);
  const mapId = String(spawn.map_id || "").trim();
  const sceneId = String(spawn.scene_id || "").trim();
  const coordinateKey = String(spawn.coordinate_key || "").trim();
  if (!mapId || !sceneId || !coordinateKey) return "";
  return `amber:${sourceType}:${mapId}:${sceneId}:${coordinateKey}:collected`;
}

function luminCompletionIdForChecklistEntry(entry) {
  const completionState = (entry?.completion_states || []).find((candidate) => (
    String(candidate?.id || "").endsWith(":collected")
  ));
  return String(completionState?.id || "").trim();
}

// One-time pins (Lumens, chests, pickups, teleports...) can be marked collected; Aniimo spawns, anything with a
// respawn timer and anything that is there again in every run (a Sanctum's chests and nests: repeats_each_run)
// cannot. The desktop app sets the same ids from the in-game map.
function spawnCompletionId(spawn) {
  const luminId = luminCompletionIdForSpawn(spawn);
  if (luminId || !spawn) return luminId;
  if (spawn.marker_type === "aniimo_spawn") return "";
  if (spawn.repeats_each_run === true) return "";
  if (respawnSecondsForSpawn(spawn, state.data?.itemsById?.get(spawn.item_id))) return "";
  // A floor's copy of a surface pin (a chest in Blazing Rock Cavern...) names the surface pin's id, so a mark set on
  // either one, or in the checklist, is the same mark.
  const explicitCompletionId = String(spawn.completion_id || "").trim();
  if (explicitCompletionId) return explicitCompletionId;
  const mapId = String(spawn.map_id || "").trim();
  const itemId = String(spawn.item_id || "").trim();
  const coordinateKey = String(spawn.coordinate_key || "").trim();
  return mapId && itemId && coordinateKey ? `pin:${mapId}:${itemId}:${coordinateKey}:collected` : "";
}

function spawnCollected(spawn) {
  const id = spawnCompletionId(spawn);
  return Boolean(id) && state.completed.has(id);
}

function toggleSpawnCollected(entry) {
  const id = spawnCompletionId(entry.spawn);
  if (!id) return false;
  clearLocatedSpawn();
  state.hoveredCanvasIndex = null;
  hideCanvasTooltip();
  const collected = !state.completed.has(id);
  setLinkedCompletion(id, collected);
  persistLocalTracking();
  if (collected && !state.preferences.showCollected && state.selectedSpawnIndex === entry.index) dismissSelection();
  refreshLuminCompletionViews();
  refreshVisibility();
  return true;
}

function createPinCompletionBadge() {
  const badge = document.createElement("span");
  badge.className = "pin-completion-badge";
  badge.setAttribute("aria-hidden", "true");
  badge.textContent = "\u2713";
  return badge;
}

function syncPinCompletionBadge(pin, spawn) {
  const completionId = spawnCompletionId(spawn);
  if (!completionId) return;
  const completed = state.completed.has(completionId);
  pin.classList.toggle("pin-completed", completed);
  const existingBadge = pin.querySelector(".pin-completion-badge");
  if (completed && !existingBadge) {
    pin.querySelector(".pin-body")?.append(createPinCompletionBadge());
  } else if (!completed && existingBadge) {
    existingBadge.remove();
  }
}

function syncLuminCompletionPins() {
  if (state.canvasMode) {
    scheduleCanvasRender();
    return;
  }
  els.pinLayer.querySelectorAll(".pin[data-spawn-index]").forEach((pin) => {
    const index = Number(pin.dataset.spawnIndex);
    const spawn = state.data?.spawns[index];
    if (spawnCompletionId(spawn)) syncPinCompletionBadge(pin, spawn);
  });
}

function refreshLuminCompletionViews({ settings = true } = {}) {
  syncLuminCompletionPins();
  renderChecklist();
  if (settings) renderSettings();
}

function waitForActiveMapDataset(mapId, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const deadline = window.performance.now() + timeoutMs;
    const check = () => {
      if (state.activeMapId !== mapId) {
        reject(new Error("Map changed before the marker could be located."));
        return;
      }
      if (state.mapLoadError) {
        reject(state.mapLoadError);
        return;
      }
      if (!state.loadingMapId) {
        resolve();
        return;
      }
      if (window.performance.now() >= deadline) {
        reject(new Error("Timed out while loading map markers."));
        return;
      }
      window.setTimeout(check, 40);
    };
    check();
  });
}

async function locateChecklistLuminEntry(entry) {
  const completionId = luminCompletionIdForChecklistEntry(entry);
  const mapId = String(entry?.map_id || "").trim();
  if (!completionId || !mapId || !state.data?.mapsById.has(mapId)) return;

  if (state.sidebarView === "checklist") showWorkspaceView("map");
  if (state.activeMapId !== mapId) switchMap(mapId);

  try {
    await waitForActiveMapDataset(mapId);
  } catch (error) {
    console.error("Could not locate Lumen checklist entry.", error);
    return;
  }

  // (the pin's own tick id: a boss's first-clear pin is ticked by its pin id, not a Lumin id)
  const index = state.data.spawns.findIndex((spawn) => (
    luminCompletionIdForSpawn(spawn) === completionId || spawnCompletionId(spawn) === completionId
  ));
  if (index < 0) {
    console.warn("No map marker matched the Lumen checklist entry.", entry.id);
    return;
  }

  const spawn = state.data.spawns[index];
  state.locatedSpawnIndex = index;
  refreshVisibility();
  selectSpawn(index);
  focusSpawn(spawn);
}

// A tick only aLogs makes (alogs-ticks.js): shown, never pressed.
const checklistTickedByALogs = (id) => Boolean(globalThis.AniiLogsTicks?.only(id));

// Says above a list how it gets its ticks; null where they are made by hand. mixed: some of it aLogs can't see.
function renderChecklistByALogs(entries, mixed = false) {
  const ids = entries.flatMap((entry) => (entry.completion_states || []).map(({ id }) => id));
  if (!ids.some(checklistTickedByALogs)) return null;
  const note = checklistElement("p", "checklist-by-alogs");
  note.append(checklistElement("span", "", "aLogs ticks this list for you: open My Collections in aLogs on a PC."));
  if (mixed && !ids.every(checklistTickedByALogs)) note.append(checklistElement("span", "", "What aLogs can't see yet, you can tick here."));
  const app = checklistElement("a", "", "Companion App");
  app.href = "/companion/";
  note.append(app);
  return note;
}

function updateChecklistCompletion(entry, completionState, checked) {
  const completionId = String(completionState?.id || "").trim();
  if (!completionId || checklistTickedByALogs(completionId)) return;

  // Sparkling goes by the form's types, as in the game: it comes with the first one and goes with the last, and is never ticked
  // by itself. A tap on it opens them. (Irisalis and Tempestra get theirs only through Aniimo Transmog and have no types.)
  const sparklingId = checklistSparklingStateId(entry);
  const types = checklistSparklingTypes(entry).map(({ id }) => id);
  const typed = () => types.some((id) => state.completed.has(id));
  checklistView.asksType = "";
  if (types.length && completionId === sparklingId && (checked || typed())) {
    checklistView.openTypes.add(entry.id);
    checklistView.asksType = entry.id;
    renderChecklist();
    return;
  }

  if (checked && entry?.choice_group) {
    checklistSpecialEntries().forEach((candidate) => {
      if (candidate?.id === entry.id || candidate?.choice_group !== entry.choice_group) return;
      (candidate.completion_states || []).forEach((candidateState) => {
        const candidateId = String(candidateState?.id || "").trim();
        if (candidateId && state.completed.has(candidateId)) setCompletion(candidateId, false);
      });
    });
  }

  setLinkedCompletion(completionId, checked);
  // (a Journal page that lies in several places is one page: with its tick, those of the other places go too)
  if (!checked) checklistSamePageIds(entry).filter((id) => state.completed.has(id)).forEach((id) => setLinkedCompletion(id, false));
  if (checked) checklistView.kept.add(completionId);
  if (types.includes(completionId) && state.completed.has(sparklingId) !== typed()) {
    setCompletion(sparklingId, typed());
    if (typed()) checklistView.kept.add(sparklingId);
  }
  persistLocalTracking();
  // (map pins ticked here too)
  if (isMapPinChecklistEntry(entry)) {
    refreshLuminCompletionViews();
  } else {
    renderChecklist();
    renderSettings();
  }
}

// Breezy Plains rows need no region name; a later region's rows say theirs, since each region's
// Aniilog numbers start again at #001.
const CHECKLIST_FIRST_REGION_ID = "300001";

function checklistMetaText(entry, withPlace = true) {
  if (entry?.kind === "aniimo_form") {
    const region = String(entry.aniilog_number || "").startsWith("#")
      && entry.research_country?.id !== CHECKLIST_FIRST_REGION_ID
      ? entry.research_country?.name
      : "";
    return [entry.aniilog_number, entry.form_label, region].filter(Boolean).join(" - ");
  }
  if (entry?.kind === "aniimo_special") {
    const label = entry.classification === "starter_choice" ? "Starter choice" : "Temporary evolution";
    return [label, entry.detail].filter(Boolean).join(" - ");
  }
  if (entry?.source_type === "quest_reward") {
    return [entry?.source_label, entry?.quest_name].filter(Boolean).join(" - ");
  }
  // A map pin's row: what it is, unless the name says so already, then how many Lumin it gives when that is more than
  // one, and the map and the area. (parts set apart with " · ", so each is put in the site's language on its own)
  return [
    entry?.source_label === entry?.name ? "" : entry?.source_label,
    entry?.category === "ambers" && entry.reward_amount > 1 ? `×${entry.reward_amount}` : "",
    entry?.journal_pages?.length > 1 ? `${entry.journal_pages.length} pages` : "",
    ...(withPlace ? [entry?.map_label, checklistAreaName(entry)] : []),
  ].filter(Boolean).join(" · ");
}

// A checklist form's "take me there" link to its Aniilog page.
function appendChecklistAniimoLink(name, entry) {
  if (!/^\d+$/u.test(String(entry?.form_id || "")) || !ENABLED_WORKSPACE_VIEWS.has("aniilog")) return;
  const label = `${entry.name || "Aniimo"}${entry.form_label ? ` (${entry.form_label})` : ""}`;
  const link = window.AniilogsAniimoLink?.create(entry.form_id, label);
  if (link) name.append(link);
}

// ---- The page. Finds (chests, Lumin, Journal pages) are shown by area: every area's share on the world map and in a
// list, then one area with its finds numbered on its own small map. Aniimo are cards, one per form.

// kept: ids ticked since the view last changed, so a tick made under "Only what is missing" stays in sight and can be
// taken back; bulk: the last "Tick all", which "Undo" takes back. Nothing here is kept between visits.
const checklistView = {
  map: "", area: "", region: "", byArea: false, missing: { finds: true, aniimo: false, lists: false }, kept: new Set(), bulk: null,
  openTypes: new Set(), areas: null, areasRequest: null, worlds: new Map(), closeUp: null, cards: new Map(), regions: new Map(),
  areasSettled: false, asksType: "", status: null, pressed: "",
};
const CHECKLIST_OTHER_AREA = "other";
const CHECKLIST_PIN_COLORS = Object.freeze({ ambers: "#ffd36b", journal: "#f4f4e9", chests: "#e2a06a" });

// After a reset nothing that was ticked before can be undone.
function forgetChecklistTicks() {
  checklistView.bulk = null;
  checklistView.kept.clear();
  checklistView.asksType = "";
}

function changeChecklistView(changes = {}) {
  Object.assign(checklistView, changes);
  checklistView.kept.clear();
  checklistView.bulk = null;
  renderChecklist();
}

function checklistElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function checklistButton(className, text, onClick, key) {
  const button = checklistElement("button", className, text);
  button.type = "button";
  if (key) button.dataset.checklistKey = key;       // (finds the button again after a redraw, to give the focus back)
  button.addEventListener("click", () => {
    checklistView.pressed = key || "";             // (a tap on an iPhone gives a button no focus)
    onClick();
    checklistView.pressed = "";
  });
  return button;
}

function checklistSvg(tag, attributes = {}) {
  const element = document.createElementNS(SVG_NS, tag);
  Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, String(value)));
  return element;
}

// marks: the counts that bring a reward, shown as notches
function checklistBar(completed, total, marks = []) {
  const bar = checklistElement("span", "checklist-progress-bar");
  bar.setAttribute("aria-hidden", "true");
  const fill = checklistElement("span");
  fill.style.width = `${total ? (completed / total) * 100 : 0}%`;
  bar.classList.toggle("is-complete", total > 0 && completed >= total);
  bar.append(fill, ...marks.filter((mark) => mark < total).map((mark) => {
    const notch = checklistElement("i");
    notch.style.left = `${(mark / total) * 100}%`;
    return notch;
  }));
  return bar;
}

const checklistPhone = () => window.matchMedia(PHONE_CATALOG_QUERY).matches;

// The areas' borders and where a pin's x/y lies on its map's picture (data/checklist_areas.json, a small part of the
// map files). Without it the page shows the same lists, only no maps.
function loadChecklistAreas() {
  checklistView.areasRequest ||= fetch(contentUrl("./data/checklist_areas.json"))
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      checklistView.areasSettled = true;
      if (!data?.maps) return;
      checklistView.areas = data.maps;
      renderChecklist();
    })
    .catch(() => { checklistView.areasSettled = true; });
}

function checklistPlace(entry) {
  const place = checklistView.areas?.[entry?.map_id]?.place;
  if (!place || !Number.isFinite(entry?.x) || !Number.isFinite(entry?.y)) return null;
  return [place[0] * entry.x + place[1], place[2] * entry.y + place[3]];
}

// The game's Journal counts pages: one find can hold several, and one page (Heartfire) lies in several places.
const checklistPages = (entry) => (entry.journal_pages?.length ? entry.journal_pages.map(String) : [entry.id]);

// The tick ids of the finds that hold the same pages as this one, its own among them ([] when no other does).
let checklistSamePages = new WeakMap();
function checklistSamePageIds(entry) {
  const entries = state.checklistData?.entries;
  if (!entry?.journal_pages?.length || !Array.isArray(entries)) return [];
  if (!checklistSamePages.has(entries)) {
    const byPages = new Map();
    entries.filter((row) => row?.journal_pages?.length).forEach((row) => {
      const key = checklistPages(row).join();
      byPages.set(key, [...(byPages.get(key) || []), row.completion_states[0].id]);
    });
    checklistSamePages.set(entries, byPages);
  }
  const ids = checklistSamePages.get(entries).get(checklistPages(entry).join()) || [];
  return ids.length > 1 ? ids : [];
}

function checklistEntryDone(entry) {
  return state.completed.has(String(entry?.completion_states?.[0]?.id || ""))
    || checklistSamePageIds(entry).some((id) => state.completed.has(id));
}

// (an Omega's first clear gives 2 Lumin and a Sanctum holds several chests: they count so in the tile's number too)
function checklistFindProgress(entries) {
  const amount = (entry) => (entry.category === "ambers" || entry.kind === "sanctum_chests"
    ? checklistCompletionStateQuantity(entry.completion_states[0]) : 1);
  const counted = entries.filter((entry) => !isDeveloperOverlayEntry(entry));
  const sum = (list) => list.reduce((all, entry) => all + amount(entry), 0);
  const finds = counted.filter((entry) => entry.category !== "journal");
  const journal = counted.filter((entry) => entry.category === "journal");
  const pages = (list) => new Set(list.flatMap(checklistPages)).size;
  return {
    completed: sum(finds.filter(checklistEntryDone)) + pages(journal.filter(checklistEntryDone)),
    total: sum(finds) + pages(journal),
  };
}

// Every find of the open category (all of them: "finds"), and the groups an area's finds come in: a chest tier each,
// then Lumin and the Journal, or their own parts when only they are shown.
function checklistFinds(category = state.checklistCategory) {
  return (category === "finds" ? CHECKLIST_FIND_KINDS : [category]).flatMap((id) => checklistEntriesForCategory(id));
}

function checklistFindGroups(category = state.checklistCategory) {
  const parts = (id) => CHECKLIST_SUB_TABS[id].tabs.map((tab) => ({
    id: `${id}:${tab.id}`,
    label: CHECKLIST_CHEST_GROUP_LABELS[tab.id] || tab.label,
    has: (entry) => entry?.category === id && CHECKLIST_SUB_TABS[id].has(tab, entry),
  }));
  const whole = (id, label) => ({ id, label, has: (entry) => entry?.category === id });
  const sanctums = { id: "chests:sanctums", label: "Chests in Sanctums", has: (entry) => entry?.kind === "sanctum_chests" };
  if (category === "finds") return [...parts("chests"), sanctums, whole("ambers", "Lumin"), whole("journal", "Journey Journal")];
  return category === "chests" ? [...parts(category), sanctums] : parts(category);
}

function checklistAreaKey(entry) {
  return checklistAreaName(entry) ? String(entry.large_area_id || checklistAreaName(entry)) : CHECKLIST_OTHER_AREA;
}

// A map's areas with their finds, in the order a player reaches them (the area's level); finds in no area come last.
function checklistAreas(mapId, entries) {
  const known = checklistView.areas?.[mapId]?.areas || [];
  const areas = new Map();
  entries.filter((entry) => entry.map_id === mapId).forEach((entry) => {
    const id = checklistAreaKey(entry);
    if (!areas.has(id)) areas.set(id, { id, name: checklistAreaName(entry), entries: [] });
    areas.get(id).entries.push(entry);
  });
  if (areas.size === 1 && areas.has(CHECKLIST_OTHER_AREA)) areas.get(CHECKLIST_OTHER_AREA).name = checklistMapLabel(mapId, entries);
  const order = (area) => {
    if (area.id === CHECKLIST_OTHER_AREA) return Number.MAX_SAFE_INTEGER;
    const at = known.findIndex((candidate) => candidate.id === area.id);
    return at < 0 ? 1e6 : known[at].level * 100 + at;
  };
  return [...areas.values()].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name))
    .map((area) => ({ ...area, name: area.name || "Other places", ...checklistFindProgress(area.entries) }));
}

function checklistMapLabel(mapId, entries = checklistFinds("finds")) {
  return entries.find((entry) => entry.map_id === mapId)?.map_label || mapId;
}

// An area's finds with the number each has on the small map: by group, from north to south. The same whatever is
// ticked, filtered or shown.
function checklistNumberedFinds(mapId, areaId) {
  if (mapId === CHECKLIST_NO_PLACE) return new Map();
  const all = checklistFinds("finds").filter((entry) => entry.map_id === mapId && checklistAreaKey(entry) === areaId);
  const groups = checklistFindGroups("finds");
  const group = (entry) => groups.findIndex((candidate) => candidate.has(entry));
  return new Map(all.map((entry) => [entry, group(entry)])
    .sort(([a, groupA], [b, groupB]) => groupA - groupB || b.y - a.y || a.x - b.x || a.id.localeCompare(b.id))
    .map(([entry], index) => [entry.id, index + 1]));
}

function checklistFindColor(entry) {
  return CHEST_TIER_COLORS[entry?.chest_tier] || CHECKLIST_PIN_COLORS[entry?.category] || CHECKLIST_PIN_COLORS.journal;
}

// ---- The tiles and the row under them

function renderChecklistTiles(categories) {
  els.checklistCategoryTabs.replaceChildren(...categories.map((category) => {
    const { completed, total } = checklistProgress(checklistEntriesForCategory(category.id));
    const open = state.checklistCategory === category.id
      || (state.checklistCategory === "finds" && CHECKLIST_FIND_KINDS.includes(category.id));
    const tile = checklistButton("checklist-category-tab", undefined, () => {
      // (a second click on the only open kind of find opens all of them again)
      state.checklistCategory = CHECKLIST_FIND_KINDS.includes(category.id) && state.checklistCategory === category.id ? "finds" : category.id;
      changeChecklistView();
    }, `tile:${category.id}`);
    tile.setAttribute("aria-pressed", String(open));
    const count = checklistElement("small");
    count.append(checklistElement("b", "", formatNumber(completed)), ` / ${formatNumber(total)}`);
    const label = Array.isArray(category.label) ? checklistGameElement("span", "", category.label) : checklistElement("span", "", category.label || category.id);
    tile.append(label, count, checklistBar(completed, total));
    return tile;
  }));
}

function renderChecklistChips(choices, current, choose) {
  return choices.map(({ id, label }) => {
    const chip = checklistButton("checklist-chip", label, () => choose(id), `chip:${id}`);
    chip.setAttribute("aria-pressed", String(id === current));
    return chip;
  });
}

function renderChecklistMissingSwitch(kind) {
  const label = checklistElement("label", "checklist-switch");
  const input = checklistElement("input");
  input.type = "checkbox";
  input.dataset.checklistKey = "missing";
  input.checked = checklistView.missing[kind];
  input.addEventListener("change", () => changeChecklistView({ missing: { ...checklistView.missing, [kind]: input.checked } }));
  label.append(input, checklistElement("span", "", "Only what is missing"));
  return label;
}

// The row under the tiles: the choices, and "Only what is missing". On a phone the choices are one row to swipe through;
// it stays where it was, unless the chosen one would be out of sight.
function setChecklistBar(choices, kind) {
  const from = els.checklistBar.querySelector(".checklist-choices")?.scrollLeft || 0;
  const row = checklistElement("div", "checklist-choices");
  row.append(...choices);
  els.checklistBar.replaceChildren(row, renderChecklistMissingSwitch(kind));
  row.scrollLeft = from;
  const chosen = row.querySelector('[aria-pressed="true"]');
  if (!chosen || row.scrollWidth <= row.clientWidth) return;
  const [start, end] = [chosen.offsetLeft - row.offsetLeft, chosen.offsetLeft - row.offsetLeft + chosen.offsetWidth];
  if (start < row.scrollLeft || end > row.scrollLeft + row.clientWidth) row.scrollLeft = start - 40;
}

// ---- The maps

// A world's picture with its areas over it, each filled by how much of it is done. Made once per map (and once more
// for a phone, with only the shares on it, since names would be too small to read), then only recoloured.
function checklistWorldMap(mapId) {
  const map = state.data?.mapsById.get(mapId);
  const areas = checklistView.areas?.[mapId]?.areas;
  if (!areas?.length || !map?.width || !map?.height) return null;
  const phone = checklistPhone();
  const key = `${mapId}:${phone}`;
  if (checklistView.worlds.has(key)) return checklistView.worlds.get(key);
  const inside = (value) => Math.min(1, Math.max(0, value));
  const points = areas.flatMap((area) => area.points);
  const [left, right] = [Math.min, Math.max].map((pick) => inside(pick(...points.map(([x]) => x))) * map.width);
  const [top, bottom] = [Math.min, Math.max].map((pick) => inside(pick(...points.map(([, y]) => y))) * map.height);
  const unit = Math.max((right - left) / (phone ? 350 : 640), (bottom - top) / (phone ? 380 : 540));   // one pixel, about
  const svg = checklistSvg("svg", { viewBox: `${left} ${top} ${right - left} ${bottom - top}`, "aria-hidden": "true", class: "checklist-world-map" });
  svg.append(checklistSvg("image", { href: contentUrl(map.image), width: map.width, height: map.height, preserveAspectRatio: "none" }));
  const shapes = checklistSvg("g", { "stroke-width": 1.6 * unit });
  const labels = checklistSvg("g", { "font-size": (phone ? 15 : 14.5) * unit, "stroke-width": 3.4 * unit });
  const parts = new Map(areas.map((area) => {
    const shape = checklistSvg("polygon", { points: area.points.map(([x, y]) => `${x * map.width},${y * map.height}`).join(" ") });
    shape.dataset.area = area.id;
    const half = phone ? 24 * unit : (area.name.length * 4.3 + 6) * unit;
    const x = Math.min(right - half, Math.max(left + half, area.at[0] * map.width));
    const label = checklistSvg("text", { x, y: area.at[1] * map.height });
    if (!phone) {
      const name = checklistSvg("tspan", { x });
      name.textContent = area.name;
      label.append(name);
    }
    const share = checklistSvg("tspan", phone ? { x } : { x, dy: "1.2em" });
    label.append(share);
    shapes.append(shape);
    labels.append(label);
    return [area.id, { shape, share, label }];
  }));
  svg.append(shapes, labels);
  svg.addEventListener("click", (event) => {
    const area = event.target.closest?.("[data-area]")?.dataset.area;
    if (area) openChecklistArea(area);
  });
  const world = { svg, parts, shapes };
  checklistView.worlds.set(key, world);
  return world;
}

function renderChecklistWorldMap(mapId, areas) {
  const world = checklistWorldMap(mapId);
  if (!world) return null;
  world.parts.forEach(({ shape, share, label }, id) => {
    const area = areas.find((candidate) => candidate.id === id);
    [shape, label].forEach((element) => element.toggleAttribute("hidden", !area));
    if (!area) return;
    const part = area.total ? area.completed / area.total : 0;
    shape.classList.toggle("is-complete", part === 1);
    shape.classList.toggle("is-open", id === checklistView.area);
    shape.style.fill = part === 1 ? "" : `color-mix(in srgb, var(--accent) ${Math.round(12 + part * 80)}%, #24343a)`;
    share.textContent = `${Math.floor(part * 100)}%`;
    if (id === checklistView.area) world.shapes.append(shape);     // (its border over its neighbours')
  });
  const frame = checklistElement("div", "checklist-world");
  frame.append(world.svg);
  return frame;
}

// Numbers that would cover each other are moved apart; a line then leads to the real place.
function spreadChecklistPins(pins, gap) {
  for (let round = 0; round < 60; round += 1) {
    let moved = false;
    for (let i = 0; i < pins.length; i += 1) {
      for (let j = i + 1; j < pins.length; j += 1) {
        let dx = pins[j].x - pins[i].x;
        let dy = pins[j].y - pins[i].y;
        const distance = Math.hypot(dx, dy);
        if (distance >= gap) continue;
        if (distance < gap * 0.01) { dx = Math.cos(i + j); dy = Math.sin(i + j); }
        const push = (gap - distance) / 2 / Math.hypot(dx, dy);
        pins[i].x -= dx * push;
        pins[i].y -= dy * push;
        pins[j].x += dx * push;
        pins[j].y += dy * push;
        moved = true;
      }
    }
    if (!moved) return;
  }
}

// One area close up: a dot for each find that is done, its number for each that is missing.
function renderChecklistAreaMap(mapId, areaId, entries, numbers) {
  const map = state.data?.mapsById.get(mapId);
  const all = checklistFinds("finds").filter((entry) => entry.map_id === mapId && checklistAreaKey(entry) === areaId);
  const places = all.map(checklistPlace).filter(Boolean).map(([x, y]) => [x * map.width, y * map.height]);
  if (!map?.width || !places.length) return null;
  const size = checklistPhone() ? 340 : 440;
  const key = `${mapId}:${areaId}:${size}`;
  if (checklistView.closeUp?.key !== key) {
    const [xs, ys] = [places.map(([x]) => x), places.map(([, y]) => y)];
    const spanY = Math.max(...ys) - Math.min(...ys);
    const width = Math.max(Math.max(...xs) - Math.min(...xs), spanY / 1.4, 160) * 1.14;
    const height = Math.max(spanY * 1.14, width * 0.75);
    const left = (Math.max(...xs) + Math.min(...xs) - width) / 2;
    const top = (Math.max(...ys) + Math.min(...ys) - height) / 2;
    const svg = checklistSvg("svg", { viewBox: `${left} ${top} ${width} ${height}`, "aria-hidden": "true", class: "checklist-area-map" });
    svg.append(checklistSvg("image", { href: contentUrl(map.image), width: map.width, height: map.height, preserveAspectRatio: "none" }));
    const border = checklistView.areas?.[mapId]?.areas.find((area) => area.id === areaId);
    if (border) {
      svg.append(checklistSvg("path", {
        class: "checklist-area-shade", "fill-rule": "evenodd",
        d: `M${left} ${top}h${width}v${height}h${-width}z M${border.points.map(([x, y]) => `${x * map.width} ${y * map.height}`).join("L")}z`,
      }));
    }
    const layer = checklistSvg("g");
    svg.append(layer);
    svg.addEventListener("click", (event) => {
      const id = event.target.closest?.("[data-find]")?.dataset.find;
      const row = id && els.checklistList.querySelector(`[data-checklist-entry-id="${CSS.escape(id)}"]`);
      if (!row) return;
      row.scrollIntoView({ behavior: "smooth", block: "center" });
      markChecklistFind(id, true);
    });
    checklistView.closeUp = { key, svg, layer, unit: width / size };
  }
  const { svg, layer, unit } = checklistView.closeUp;
  const pins = entries.filter(checklistPlace).map((entry) => {
    const [x, y] = checklistPlace(entry);
    return { entry, done: checklistEntryDone(entry), x: x * map.width, y: y * map.height, atX: x * map.width, atY: y * map.height };
  });
  const missing = pins.filter((pin) => !pin.done);
  spreadChecklistPins(missing, 21 * unit);
  const dots = pins.filter((pin) => pin.done).map((pin) => checklistSvg("circle", {
    class: "checklist-map-dot", cx: pin.x, cy: pin.y, r: 4 * unit, "stroke-width": 1.4 * unit,
  }));
  const lines = missing.filter((pin) => Math.hypot(pin.x - pin.atX, pin.y - pin.atY) > 4 * unit).map((pin) => checklistSvg("path", {
    class: "checklist-map-line", d: `M${pin.x} ${pin.y}L${pin.atX} ${pin.atY}`, "stroke-width": 1.8 * unit,
  }));
  const marks = missing.map((pin) => {
    const mark = checklistSvg("g", { class: "checklist-map-pin" });
    mark.dataset.find = pin.entry.id;
    const text = String(numbers.get(pin.entry.id) || "");
    const number = checklistSvg("text", { x: pin.x, y: pin.y + 4 * unit, "font-size": (text.length > 2 ? 10 : 11.5) * unit });
    number.textContent = text;
    mark.append(checklistSvg("circle", { cx: pin.x, cy: pin.y, r: 10.5 * unit, "stroke-width": 1.8 * unit, fill: checklistFindColor(pin.entry) }), number);
    return mark;
  });
  layer.replaceChildren(...dots, ...lines, ...marks);
  const frame = checklistElement("div", "checklist-area-frame");
  frame.append(svg);
  return frame;
}

function markChecklistFind(id, flash = false) {
  els.checklistList.querySelectorAll(".is-marked").forEach((element) => element.classList.remove("is-marked"));
  if (!id) return;
  const pin = els.checklistList.querySelector(`[data-find="${CSS.escape(id)}"]`);
  pin?.classList.add("is-marked");
  pin?.parentNode.append(pin);                                       // (over the others)
  if (flash) els.checklistList.querySelector(`[data-checklist-entry-id="${CSS.escape(id)}"]`)?.classList.add("is-marked");
}

function openChecklistArea(id) {
  changeChecklistView({ area: id });
  if (checklistPhone()) els.checklistList.querySelector(".checklist-area")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

// The map itself, over this area, with the kinds of find the area still has switched on.
async function openChecklistAreaOnMap(mapId, entries) {
  showWorkspaceView("map");
  if (state.activeMapId !== mapId) switchMap(mapId);
  try {
    await waitForActiveMapDataset(mapId);
  } catch (error) {
    console.error("Could not open the area on the map.", error);
    return;
  }
  const missing = entries.filter((entry) => !checklistEntryDone(entry));
  const ids = new Set((missing.length ? missing : entries).map((entry) => (entry.sanctum || entry).completion_states[0].id));
  const spawns = state.data.spawns.filter((spawn) => ids.has(spawnCompletionId(spawn)));
  if (!spawns.length) return;
  clearLocatedSpawn();
  // (words left in the map's search box would hide the pins)
  els.searchInput.value = "";
  state.search = [];
  new Set(spawns.map((spawn) => spawn.item_id)).forEach((itemId) => setItemSelection(itemId, true));
  renderItems();
  refreshVisibility();
  fitMapToSpawns(spawns);
}

// ---- One find, and the groups of an area's finds

// "3,000× Credits, 4× Growth Bud" (or, where one of several chests appears, "Basic chest contains: ...; Exquisite chest
// contains: ..."): put in the site's language item by item, as a list with one name that is the same in both languages
// would stay English.
function checklistContents(line) {
  const { translate } = window.AniipediaI18n;
  return line.split("; ").map((part) => {
    const [, chest = "", items] = /^(?:(.+?) contains: )?(.+)$/u.exec(part);
    return `${chest ? `${translate(chest)}: ` : ""}${items.split(", ")
      .map((item) => translate(item).replace(/\d+(?:,\d{3})+/u, (number) => formatNumber(number.replaceAll(",", "")))).join(", ")}`;
  }).join(" · ");
}

function renderChecklistFind(entry, { number = 0, withPlace = false } = {}) {
  const completionState = entry.completion_states[0];
  const done = checklistEntryDone(entry);
  const row = checklistElement("article", "checklist-find");
  row.classList.toggle("is-done", done);
  row.dataset.checklistEntryId = entry.id;

  const control = checklistElement("label", "checklist-find-control");
  if (number) {
    const badge = checklistElement("span", "checklist-find-number", String(number));
    badge.style.setProperty("--find-color", checklistFindColor(entry));
    control.append(badge);
  }
  const chest = CHEST_TIER_COLORS[entry?.chest_tier];
  const iconClasses = ["checklist-icon"];
  if (chest) iconClasses.push(`checklist-chest checklist-chest-${entry.chest_tier}`);
  if (isAncientChest(entry)) iconClasses.push("checklist-chest-ancient");
  control.append(chest ? chestGlyph(iconClasses.join(" "), entry.icon) : checklistPicture(iconClasses.join(" "), entry));

  const text = checklistElement("span", "checklist-text");
  // A chest says what it pays (its exact contents, or the game's preview when the server rolls them); its name only
  // where the group's heading doesn't say it already.
  const pays = entry?.kind === "treasure_chest" && entry.rewards
    ? (entry.reward_kind === "random" ? `Possible rewards (random): ${entry.rewards}` : checklistContents(entry.rewards))
    : entry?.kind === "sanctum_chests" ? checklistRewards(entry.pays) : "";
  if (!pays || withPlace || !/^(?:Basic|Exquisite|Magnificent) chest$/u.test(entry.name)) {
    const name = entry.text ? checklistGameElement("strong", "", entry.text) : checklistElement("strong", "", entry.name || "Unnamed entry");
    const rowBadge = developerAvailabilityBadge(entry.availability, entry.availability_note);
    if (rowBadge) name.append(" ", rowBadge);
    text.append(name);
  }
  const detail = checklistMetaText(entry, withPlace);
  if (detail) text.append(checklistElement("small", "", detail));
  // A Journey Journal page a quest gives: the quest's step at the pin.
  [pays, entry?.kind === "journal_page" ? entry.quest_name : ""].filter(Boolean).forEach((line) => {
    text.append(checklistElement("small", "checklist-find-more", line));
  });
  const input = checklistElement("input");
  input.type = "checkbox";
  input.checked = done;
  input.dataset.checklistKey = `find:${entry.id}`;
  // (each part by itself: a name with a colon in it isn't translated inside a longer text)
  input.setAttribute("aria-label", [completionState.label, entry.name].map((text) => text && window.AniipediaI18n.translate(text))
    .concat(number ? `#${number}` : "").filter(Boolean).join(" · "));
  input.disabled = checklistTickedByALogs(completionState.id);
  input.addEventListener("change", () => updateChecklistCompletion(entry, completionState, input.checked));
  control.append(text, input);
  row.append(control);

  const pin = entry.sanctum || entry;                        // (chests in a Sanctum: the Sanctum's pin)
  if (isMapPinChecklistEntry(pin) && pin?.map_id
    && luminCompletionIdForChecklistEntry(pin)) {
    const locate = checklistButton("checklist-locate", undefined, () => void locateChecklistLuminEntry(pin), `locate:${entry.id}`);
    locate.title = "Locate on Map";
    locate.setAttribute("aria-label", "Locate on Map");
    const icon = checklistSvg("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" });
    icon.append(checklistSvg("path", { d: "M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" }), checklistSvg("circle", { cx: 12, cy: 9.5, r: 2.6 }));
    locate.append(icon);
    row.append(locate);
  }
  row.addEventListener("pointerenter", () => markChecklistFind(entry.id));
  row.addEventListener("pointerleave", () => markChecklistFind(""));
  return row;
}

// Ticks every find of a group that is missing, or takes the last such tick back.
function tickChecklistGroup(id, entries, undo = false) {
  if (undo) {
    checklistView.bulk?.ids.forEach((completionId) => setLinkedCompletion(completionId, false));
    checklistView.bulk = null;
  } else {
    const pages = new Set();                                 // (a page that lies in several places needs one tick)
    const ids = entries.filter((entry) => {
      if (checklistTickedByALogs(entry.completion_states[0].id)) return false;
      const others = checklistSamePageIds(entry);
      if (checklistEntryDone(entry) || others.some((id) => pages.has(id))) return false;
      others.forEach((id) => pages.add(id));
      return true;
    }).map((entry) => entry.completion_states[0].id);
    ids.forEach((completionId) => {
      setLinkedCompletion(completionId, true);
      checklistView.kept.add(completionId);
    });
    checklistView.bulk = { id, ids };
  }
  persistLocalTracking();
  refreshLuminCompletionViews();
}

function checklistFindShown(entry) {
  return !checklistView.missing.finds || !checklistEntryDone(entry) || checklistView.kept.has(entry.completion_states[0].id);
}

function renderChecklistFindGroup(group, entries, numbers) {
  const { completed, total } = checklistFindProgress(entries);
  const section = checklistElement("section", "checklist-group");
  const heading = checklistElement("div", "checklist-group-heading");
  heading.append(checklistElement("h3", "", group.label), checklistElement("small", "", `${completed} / ${total}`));
  const bulk = checklistView.bulk?.id === group.id;
  if (completed < total && entries.some((entry) => checklistTickedByALogs(entry.completion_states[0].id))) {
    // (nothing to press: aLogs ticks them)
  } else if (completed < total || bulk) {
    heading.append(checklistButton("checklist-group-action", bulk ? "Undo" : "Tick all",
      () => tickChecklistGroup(group.id, entries, bulk), `group:${group.id}`));
  } else {
    heading.append(checklistElement("small", "checklist-group-complete", "Complete"));
  }
  section.append(heading);
  const shown = entries.filter(checklistFindShown).sort((a, b) => (numbers.get(a.id) || 0) - (numbers.get(b.id) || 0));
  if (shown.length) {
    const rows = checklistElement("div", "checklist-finds");
    rows.append(...shown.map((entry) => renderChecklistFind(entry, { number: numbers.get(entry.id) })));
    section.append(rows);
  }
  return section;
}

function renderChecklistFindsPage() {
  loadChecklistAreas();
  const finds = checklistFinds();
  const maps = [...new Set(finds.map((entry) => entry.map_id))];
  if (!maps.includes(checklistView.map)) checklistView.map = maps[0] || "";
  const mapId = checklistView.map;
  const bar = renderChecklistChips(maps.map((id) => ({ id, label: checklistMapLabel(id, finds) })), mapId,
    (id) => changeChecklistView({ map: id, area: "" }));
  if (state.checklistCategory !== "finds") {
    bar.push(checklistButton("checklist-chip checklist-chip-all", "Show all finds", () => {
      state.checklistCategory = "finds";
      changeChecklistView();
    }, "chip:all"));
  }
  setChecklistBar(bar, "finds");

  const list = [];
  if (state.checklistSearch.length) {
    const matching = finds.filter(checklistEntryMatches).filter(checklistFindShown);
    maps.forEach((id) => checklistAreas(id, matching).forEach((area) => {
      const section = checklistElement("section", "checklist-group");
      const heading = checklistElement("div", "checklist-group-heading");
      heading.append(checklistElement("h3", "", [...new Set([checklistMapLabel(id, finds), area.name])].join(" · ")),
        checklistElement("small", "", formatNumber(area.entries.length)));
      const rows = checklistElement("div", "checklist-finds");
      rows.append(...area.entries.map((entry) => renderChecklistFind(entry, { withPlace: true })));
      section.append(heading, rows);
      list.push(section);
    }));
    return list;
  }

  const areas = checklistAreas(mapId, finds);
  if (!areas.length) return list;
  let area = areas.find((candidate) => candidate.id === checklistView.area);
  if (!area) {
    area = areas.find((candidate) => candidate.completed < candidate.total) || areas[0];
    // (kept only once the areas' levels are there: before, they stand by name, and the first is not where a player starts)
    if (checklistView.areasSettled) checklistView.area = area.id;
  }
  if (areas.length > 1) {
    const overview = checklistElement("div", "checklist-overview");
    const world = renderChecklistWorldMap(mapId, areas);
    const names = checklistElement("div", "checklist-areas");
    names.setAttribute("role", "group");
    names.setAttribute("aria-label", "Areas");
    names.append(...areas.map((candidate) => {
      const button = checklistButton("checklist-area-button", undefined, () => openChecklistArea(candidate.id), `area:${candidate.id}`);
      button.setAttribute("aria-pressed", String(candidate.id === area.id));
      button.append(checklistElement("strong", "", candidate.name), checklistElement("small", "", `${candidate.completed} / ${candidate.total}`),
        checklistBar(candidate.completed, candidate.total));
      return button;
    }));
    if (world) overview.append(world);
    else overview.classList.add("has-no-map");
    overview.append(names);
    list.push(overview);
  }
  const byALogs = renderChecklistByALogs(area.entries);
  if (byALogs) list.push(byALogs);
  const all = areas.reduce((sum, candidate) => sum + candidate.total, 0);
  if (state.checklistCategory === "ambers" && LUMIN_GOALS[mapId]) {
    list.push(renderChecklistLuminGoals(LUMIN_GOALS[mapId], areas.reduce((sum, candidate) => sum + candidate.completed, 0), all));
  }

  if (state.checklistCategory === "journal") list.push(renderChecklistJournalParts(finds));

  const numbers = checklistNumberedFinds(mapId, area.id);
  const open = checklistElement("section", "checklist-area");
  const heading = checklistElement("div", "checklist-area-heading");
  const count = checklistElement("span", "checklist-area-count");
  count.append(checklistElement("b", "", String(area.completed)), ` / ${area.total}`);
  heading.append(checklistElement("h2", "", area.name), count);
  open.append(heading);
  const columns = checklistElement("div", "checklist-area-columns");
  const closeUp = renderChecklistAreaMap(mapId, area.id, area.entries, numbers);
  if (closeUp) {
    const side = checklistElement("div", "checklist-area-side");
    const foot = checklistElement("div", "checklist-area-foot");
    foot.append(checklistElement("small", "", "A number is still missing, a dot is done."),
      checklistButton("checklist-chip", "Open on the map", () => void openChecklistAreaOnMap(mapId, area.entries), "open-map"));
    side.append(closeUp, foot);
    columns.append(side);
  }
  const groups = checklistElement("div", "checklist-groups");
  checklistFindGroups().forEach((group) => {
    const entries = area.entries.filter(group.has);
    if (entries.length) groups.append(renderChecklistFindGroup(group, entries, numbers));
  });
  columns.append(groups);
  open.append(columns);
  list.push(open);
  const guide = state.checklistCategory === "ambers" ? renderLuminGuide() : null;
  if (guide) list.push(guide);
  return list;
}

// What a world's Lumin are for: the Branch's levels and the gold badge, by the game's names (its text ids), and how many can be found.
const LUMIN_GOALS = Object.freeze({
  "country-of-time": [[["Breezy Plains Branch", "1930054698"], 150], [["Breezy Sentinel", "1888220400"], 200]],
  "whisperwake-isles": [[["Whisperwake Isles Branch", "1238346477"], 100], [["Tide-Song Herald", "2089714099"], 100]],
});

function renderChecklistLuminGoals([branch, badge], collected, all) {
  const line = checklistElement("p", "checklist-cap checklist-facts");
  const goal = ([name, amount], kind) => {
    const fact = checklistFact("", Math.min(collected, amount), amount);
    fact.firstChild.replaceWith(...(kind ? [checklistElement("span", "", kind), " "] : []), checklistGameElement("span", "", name));
    return fact;
  };
  line.append(goal(branch), goal(badge, "Badge:"), checklistElement("span", "checklist-fact", `${formatNumber(all)} can be found.`));
  return line;
}

// The Journal's three parts with their pages everywhere, as the game's own Journal counts them.
function renderChecklistJournalParts(finds) {
  const line = checklistElement("p", "checklist-cap checklist-facts");
  line.append(...JOURNAL_CHECKLIST_TABS.map((tab) => {
    const { completed, total } = checklistFindProgress(finds.filter((entry) => CHECKLIST_SUB_TABS.journal.has(tab, entry)));
    return checklistFact(tab.label, completed, total);
  }));
  return line;
}

function checklistFact(label, completed, total) {
  const fact = checklistElement("span", "checklist-fact");
  fact.append(checklistElement("span", "", label), checklistElement("b", "", `${formatNumber(completed)} / ${formatNumber(total)}`));
  return fact;
}

// ---- The Aniimo as cards

// A form state's part of its id after the form (aniimo:<form>:standard -> "standard").
function checklistStateColumn(entry, completionState) {
  const prefix = `aniimo:${entry?.form_id}:`;
  const id = String(completionState?.id || "");
  return id.startsWith(prefix) ? id.slice(prefix.length) : id;
}

function renderChecklistTick(entry, completionState, className, text) {
  const done = state.completed.has(completionState.id);
  const button = checklistButton(className, text, () => updateChecklistCompletion(entry, completionState, !done), `state:${completionState.id}`);
  button.setAttribute("aria-pressed", String(done));
  button.disabled = checklistTickedByALogs(completionState.id);
  // parts set apart with " · ", so each is put in the site's language on its own (localization.js)
  button.setAttribute("aria-label", [completionState.label, entry.name, entry.form_label].filter(Boolean).join(" · "));
  return button;
}

// One form: its picture (grey until it is caught), Standard and Sparkling, and folded under them the ten Sparkling
// types and the rare Dazzling and Shadow.
function renderChecklistCard(entry) {
  const states = (entry.completion_states || []).map((completionState) => ({ key: checklistStateColumn(entry, completionState), completionState }));
  const done = (key) => states.some((candidate) => candidate.key === key && state.completed.has(candidate.completionState.id));
  const card = checklistElement("article", "checklist-card");
  card.dataset.checklistEntryId = entry.id;
  card.classList.add(done("sparkling") ? "is-sparkling" : done("standard") ? "is-caught" : "is-missing");
  card.append(makeIcon("checklist-icon checklist-aniimo-portrait", entry.icon));
  const text = checklistElement("div", "checklist-card-text");
  const name = checklistElement("strong", "", entry.name || "Unnamed entry");
  const badge = developerAvailabilityBadge(entry.availability, entry.availability_note);
  if (badge) name.append(" ", badge);
  appendChecklistAniimoLink(name, entry);
  text.append(name, checklistElement("small", "", [entry.aniilog_number, entry.form_label].filter(Boolean).join(" · ")));
  card.append(text);

  const main = checklistElement("div", "checklist-card-states");
  states.filter(({ completionState }) => checklistStateCounts(completionState)).forEach(({ key, completionState }) => {
    main.append(renderChecklistTick(entry, completionState, `checklist-pill is-${key}`, completionState.label));
  });
  card.append(main);

  const uncounted = states.filter(({ completionState }) => !checklistStateCounts(completionState));
  const transmog = uncounted.find(({ key }) => key === "sparkling");
  if (transmog) {
    main.append(renderChecklistTick(entry, transmog.completionState, "checklist-pill is-sparkling is-extra", transmog.completionState.label));
    const note = checklistElement("small", "checklist-card-note");
    note.append(checklistElement("span", "", "Only through Aniimo Transmog"), checklistElement("span", "", "Not in the total"));
    card.append(note);
  }
  const extras = uncounted.filter((extra) => extra !== transmog);
  if (!extras.length) return card;
  const types = extras.map((extra) => ({ ...extra, type: /^Type (\S+)$/u.exec(extra.completionState.label || "")?.[1] || "" }));
  const numbered = types.filter(({ type }) => type);
  const open = checklistView.openTypes.has(entry.id);
  const toggle = checklistButton("checklist-types-toggle", undefined, () => {
    if (open) checklistView.openTypes.delete(entry.id);
    else checklistView.openTypes.add(entry.id);
    renderChecklist();
  }, `types:${entry.id}`);
  toggle.setAttribute("aria-expanded", String(open));
  if (!open) {
    const dots = checklistElement("span", "checklist-type-dots");
    dots.setAttribute("aria-hidden", "true");
    dots.append(...types.map(({ completionState, type }) => {
      const dot = checklistElement("i", type ? "" : "is-rare");
      dot.classList.toggle("is-on", state.completed.has(completionState.id));
      return dot;
    }));
    toggle.append(dots);
  }
  toggle.append(checklistElement("small", "",
    `Types ${numbered.filter(({ completionState }) => state.completed.has(completionState.id)).length} / ${numbered.length}`));
  card.append(toggle);
  if (open) {
    if (checklistView.asksType === entry.id) {
      const note = checklistElement("small", "checklist-card-note", "Tick the types you have. Sparkling is ticked with them.");
      note.setAttribute("role", "status");
      card.append(note);
    }
    const chips = checklistElement("div", "checklist-card-types");
    types.forEach(({ key, completionState, type }) => {
      const chip = renderChecklistTick(entry, completionState, `checklist-type${type ? "" : " is-rare"}`, type ? undefined : completionState.label);
      if (type) {
        const numeral = checklistElement("span", "", type);
        numeral.dataset.i18nSkip = "";
        chip.append(numeral);
      }
      const rarity = (state.checklistData?.sparkling_rarities || []).find((candidate) => candidate.id === key);
      if (rarity) chip.title = [rarity.name, rarity.description].filter(Boolean).join(": ");
      chips.append(chip);
    });
    card.append(chips);
  }
  return card;
}

// (a card whose ticks haven't changed is used again: the pictures stay, and a tick stays quick with 200 cards)
function checklistCard(entry) {
  const ticks = [checklistView.openTypes.has(entry.id), checklistView.asksType === entry.id, ...entry.completion_states.map(({ id }) => state.completed.has(id))].join();
  const kept = checklistView.cards.get(entry.id);
  if (kept?.ticks === ticks) return kept.card;
  const card = renderChecklistCard(entry);
  checklistView.cards.set(entry.id, { ticks, card });
  return card;
}

function renderChecklistAniimoPage() {
  if (checklistView.byArea && checklistCollections.areaList) {
    const page = renderChecklistCollectionPage(checklistCollections.areaList, [checklistByAreaChip()]);
    if (page.length) return page;                            // (a search that no area answers goes on over all forms)
  }
  const entries = checklistEntriesForCategory("aniimo");
  const regions = [...new Map(entries.map((entry) => [String(entry.research_country?.id || ""), entry.research_country?.name || ""]))]
    .map(([id, label]) => ({ id, label: label || "Other places" }));
  if (!regions.some((region) => region.id === checklistView.region)) checklistView.region = regions[0]?.id || "";
  const searching = state.checklistSearch.length > 0;
  setChecklistBar([...renderChecklistChips(regions, searching ? "" : checklistView.region, (id) => changeChecklistView({ region: id })),
    ...(checklistCollections.areaList ? [checklistByAreaChip()] : [])], "aniimo");
  const byALogs = renderChecklistByALogs(entries);
  const list = byALogs ? [byALogs] : [];
  regions.filter((region) => searching || region.id === checklistView.region).forEach((region) => {
    const forms = entries.filter((entry) => String(entry.research_country?.id || "") === region.id);
    const shown = forms.filter(checklistEntryMatches).filter((entry) => {
      const ids = (entry.completion_states || []).filter(checklistStateCounts).map((completionState) => completionState.id);
      return !checklistView.missing.aniimo || ids.some((id) => !state.completed.has(id) || checklistView.kept.has(id));
    });
    if (searching && !shown.length) return;
    const { completed, total } = checklistProgress(forms);
    if (!checklistView.regions.has(region.id)) {
      checklistView.regions.set(region.id, { section: checklistElement("section", "checklist-group"), cards: checklistElement("div", "checklist-cards") });
    }
    const { section, cards } = checklistView.regions.get(region.id);
    const heading = checklistElement("div", "checklist-area-heading");
    const count = checklistElement("span", "checklist-area-count");
    count.append(checklistElement("b", "", formatNumber(completed)), ` / ${formatNumber(total)}`);
    heading.append(checklistElement("h2", "", region.label), count);
    setChecklistChildren(cards, shown.map(checklistCard));
    setChecklistChildren(section, [heading, ...(searching ? [] : [renderChecklistWorldFacts(region.id, forms)]), shown.length ? cards : checklistElement("p", "checklist-empty", "Nothing is missing here")]);
    list.push(section);
  });
  const special = renderChecklistSpecialSection();
  if (special) list.push(special);
  const sparkling = searching ? null : renderChecklistSparklingSummary(entries, checklistView.region);
  if (sparkling) list.push(sparkling);
  return list;
}

// Lunara, Helion and their evolutions: a row each, outside every total.
function renderChecklistSpecialRow(entry) {
  const row = checklistElement("article", "checklist-row checklist-special-row");
  row.dataset.checklistEntryId = entry.id;
  row.append(makeIcon("checklist-icon checklist-aniimo-portrait", entry.icon));
  const content = checklistElement("div", "checklist-text");
  const name = checklistElement("strong", "", entry.name || "Unnamed entry");
  appendChecklistAniimoLink(name, entry);
  content.append(name, checklistElement("small", "", checklistMetaText(entry)));
  const states = checklistElement("div", "checklist-states");
  (entry.completion_states || []).forEach((completionState) => {
    states.append(renderChecklistTick(entry, completionState, "checklist-pill", completionState.label));
  });
  row.append(content, states);
  return row;
}

function renderLuminGuide() {
  const guides = Array.isArray(state.checklistData?.lumin_guides)
    ? state.checklistData.lumin_guides
    : [];
  if (!guides.length) return null;

  const section = checklistElement("section", "lumin-guide");
  const heading = checklistElement("div", "checklist-section-heading");
  heading.append(checklistElement("strong", "", "Lumin Amber guide"),
    checklistElement("span", "", "Descriptions verified from the current game build"));
  const list = checklistElement("div", "lumin-guide-list");
  guides.forEach((guide) => {
    const card = checklistElement("article", "lumin-guide-card");
    card.append(checklistElement("strong", "", guide.name || "Lumin Amber"), checklistElement("p", "", guide.description || ""));
    list.append(card);
  });
  section.append(heading, list);
  return section;
}

// A form's Sparkling types: I to X, Dazzling and Shadow.
function checklistSparklingTypes(entry) {
  return (entry?.completion_states || []).filter((completionState) => /:(?:type\d+|dazzling|shadow)$/u.test(String(completionState?.id || "")));
}

function checklistSparklingStateId(entry) {
  return (entry?.completion_states || [])
    .find((completionState) => String(completionState?.id || "").endsWith(":sparkling"))?.id || "";
}

// Sparkling progress per form, with the regional research bonus that each form's first Sparkling earns (the open world's).
// Only the forms whose Sparkling counts, as in the game's Aniilog.
function renderChecklistSparklingSummary(entries, regionId) {
  const forms = entries.filter((entry) => entry?.kind === "aniimo_form" && checklistCompletionStateIds([entry]).has(checklistSparklingStateId(entry)));
  if (!forms.length) return null;
  const hasSparkling = (entry) => state.completed.has(checklistSparklingStateId(entry));
  const section = checklistElement("section", "checklist-sparkling-summary");
  const heading = checklistElement("div", "checklist-section-heading");
  heading.append(checklistElement("strong", "", "Sparkling forms"),
    checklistElement("span", "", `${forms.filter(hasSparkling).length} / ${forms.length}`));
  section.append(heading);

  const world = checklistCollections.worlds.find((candidate) => candidate.id === regionId);
  const bonus = checklistCollections.worlds.length
    ? world && { research_country_id: world.id, points_per_form: world.sparkling,
      research_country_name: forms.find((entry) => entry.research_country?.id === world.id)?.research_country.name }
    : state.checklistData?.sparkling_collection_bonus;
  const regionForms = bonus ? forms.filter((entry) => entry?.research_country?.id === bonus.research_country_id) : [];
  if (bonus && regionForms.length) {
    const caught = regionForms.filter(hasSparkling).length;
    const points = Number(bonus.points_per_form) || 0;
    const note = document.createElement("p");
    // two texts: each has its translation, whatever the numbers
    note.append(checklistElement("span", "", `${bonus.research_country_name || "Regional"} research: +${formatNumber(caught * points)} points from ${caught} / ${regionForms.length} forms.`), " ",
      checklistElement("span", "", `The first Sparkling of each form gives +${points}, so every form of the same Aniimo counts separately.`));
    section.append(note);
  }
  return section;
}

function renderChecklistSpecialSection() {
  const visibleEntries = checklistSpecialEntries().filter(checklistEntryMatches);
  if (!visibleEntries.length) return null;

  const allSpecialEntries = checklistSpecialEntries();
  const starterEntries = allSpecialEntries.filter((entry) => entry.classification === "starter_choice");
  const temporaryEntries = allSpecialEntries.filter((entry) => entry.classification === "temporary_evolution");
  const selectedStarters = completedChecklistCount(starterEntries);
  const seenTemporary = completedChecklistCount(temporaryEntries);

  const section = checklistElement("section", "checklist-special-section");
  const heading = checklistElement("div", "checklist-section-heading");
  heading.append(checklistElement("strong", "", "Special statistics"),
    checklistElement("span", "", `Outside ${formatNumber(checklistProgress(checklistEntriesForCategory("aniimo")).total)} total`));
  const detail = document.createElement("p");
  detail.textContent = `Choose either Lunara or Helion: ${selectedStarters} / 1. Skill evolutions seen: ${seenTemporary} / ${temporaryEntries.length}.`;
  const rows = checklistElement("div", "checklist-section-rows");
  rows.append(...visibleEntries.map(renderChecklistSpecialRow));
  section.append(heading, detail, rows);
  return section;
}

// Checklists is the hub for progress: whose progress this is, where it is kept, and the respawns ready to collect.
// The bell asks every second (updateRespawnBell); only what reads differently is written.
function renderChecklistHubStatus() {
  const who = [
    ACTIVE_CHARACTER ? characterProgressText() : "",
    state.cloudSyncAuthenticated ? cloudSyncStatus() : "Saved in this browser. Sign in to keep it on your account.",
  ].filter(Boolean).join(" · ");
  const ready = respawnQueue().ready.length;
  const respawns = ready ? `Respawns · ${ready} ready` : "Respawns";
  const [oldWho, oldRespawns] = checklistView.status || [];
  if (who === oldWho && respawns === oldRespawns) return;
  checklistView.status = [who, respawns];
  const [text, button] = els.checklistHubStatus.children;
  if (button) {
    if (who !== oldWho) text.textContent = who;
    if (respawns !== oldRespawns) button.textContent = respawns;
    return;
  }
  els.checklistHubStatus.replaceChildren(checklistElement("span", "", who),
    checklistButton("checklist-hub-respawns", respawns, openRespawnPanel, "respawns"));
}

// Like replaceChildren, but what is there already stays where it is: a card taken out for a moment loses the height the
// browser remembers for it, and the page would move under the reader.
function setChecklistChildren(parent, children) {
  const wanted = new Set(children);
  [...parent.childNodes].forEach((child) => { if (!wanted.has(child)) child.remove(); });
  children.forEach((child, index) => {
    if (parent.childNodes[index] !== child) parent.insertBefore(child, parent.childNodes[index] || null);
  });
}

function checklistKeyed(key) {
  return els.checklistPanel.querySelector(`[data-checklist-key="${CSS.escape(key)}"]`);
}

// While a redraw exchanges parts, the page can be short for a moment, and the browser moves it up. What was clicked stays
// where it was on the screen; without it, the page stays as far down as it was.
function holdChecklistPlace(key) {
  // (on a phone the whole page scrolls, not the panel)
  const scroller = getComputedStyle(els.checklistPanel).overflowY === "visible" ? document.scrollingElement : els.checklistPanel;
  const from = scroller.scrollTop;
  const top = key ? checklistKeyed(key)?.getBoundingClientRect().top : undefined;
  return () => {
    if (scroller.scrollTop !== from) scroller.scrollTop = from;
    const now = key && top !== undefined ? checklistKeyed(key)?.getBoundingClientRect().top : undefined;
    // (on a large screen the panel is zoomed: a step on the screen is a smaller one in it)
    if (now !== undefined && now !== top) scroller.scrollTop += (now - top) / (scroller.currentCSSZoom || 1);
  };
}

// A search that shows nothing here: what it means is ticked already (and hidden), or it is on another list.
function renderChecklistNotFound(categories) {
  const here = state.checklistCategory === "finds" ? CHECKLIST_FIND_KINDS : [state.checklistCategory];
  const found = (id) => checklistEntriesForCategory(id).filter(checklistCollection(id) ? checklistCollectionMatches : checklistEntryMatches).length;
  const elsewhere = categories.map(({ id, label }) => ({ id, label, count: here.includes(id) ? 0 : found(id) })).filter(({ count }) => count);
  const buttons = checklistElement("div", "checklist-elsewhere");
  buttons.append(...elsewhere.map(({ id, label, count }) => checklistButton("checklist-chip",
    `${Array.isArray(label) ? checklistGameText(label) : label} · ${formatNumber(count)}`, () => {
    state.checklistCategory = id;
    changeChecklistView();
  }, `elsewhere:${id}`)));
  return [checklistElement("div", "checklist-empty",
    here.some(found) ? "Everything found here is already ticked" : "No matching checklist entries"), ...(elsewhere.length ? [buttons] : [])];
}

function renderChecklist() {
  if (!state.checklistData) {
    els.checklistCategoryTabs.replaceChildren();
    els.checklistBar.replaceChildren();
    els.checklistList.replaceChildren(checklistElement("div", "checklist-empty", state.checklistLoadError || "Loading checklist data..."));
    return;
  }
  // (a page nobody looks at is drawn when it opens; a tick on the map would otherwise redraw it each time)
  if (state.sidebarView !== "checklist") return;
  const focused = els.checklistPanel.contains(document.activeElement) ? document.activeElement.dataset.checklistKey : "";
  const keepPlace = holdChecklistPlace(focused || checklistView.pressed);

  loadChecklistCollections();
  const categories = checklistCategories();
  if (state.checklistCategory !== "finds" && !categories.some((category) => category?.id === state.checklistCategory)) {
    state.checklistCategory = "finds";
  }
  renderChecklistHubStatus();
  renderChecklistTiles(categories);
  const collection = checklistCollection(state.checklistCategory);
  const list = collection ? renderChecklistCollectionPage(collection)
    : state.checklistCategory === "aniimo" ? renderChecklistAniimoPage() : renderChecklistFindsPage();
  if (!list.length) {
    list.push(...(state.checklistSearch.length ? renderChecklistNotFound(categories)
      : [checklistElement("div", "checklist-empty", "No checklist entries available")]));
  }
  if (state.checklistData.review_notice) list.unshift(checklistElement("p", "checklist-review-notice", state.checklistData.review_notice));
  setChecklistChildren(els.checklistList, list);
  if (focused) checklistKeyed(focused)?.focus({ preventScroll: true });
  keepPlace();
}
