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

function checklistEntriesForCategory(category = state.checklistCategory) {
  if (!Array.isArray(state.checklistData?.entries)) return [];
  const extra = developerContentAllowed() ? developerEntries.checklist : [];
  const leftOut = luminChecklistLeftOut(state.checklistData.entries);
  const sanctums = state.checklistData.entries.some((entry) => entry?.map_id === "country-of-time")
    && !state.checklistData.entries.some((entry) => entry?.kind === "lumin_sanctum") ? LUMIN_SANCTUM_ENTRIES : [];
  return [...state.checklistData.entries, ...sanctums, ...extra].filter((entry) => (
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

function luminChecklistEntries(tabId = state.luminChecklistTab) {
  const tab = LUMIN_CHECKLIST_TABS.find((candidate) => candidate.id === tabId)
    || LUMIN_CHECKLIST_TABS[0];
  return checklistEntriesForCategory("ambers").filter((entry) => (
    entry?.kind === tab.kind && entry?.source_type === tab.sourceType
  ));
}

// The Chests checklist's tabs, like Lumin's: one per tier of modern chest, and the Ancient chests (every tier) on
// their own.
const CHEST_CHECKLIST_TABS = Object.freeze([
  { id: "basic", label: "Basic", tier: "blue" },
  { id: "exquisite", label: "Exquisite", tier: "purple" },
  { id: "magnificent", label: "Magnificent", tier: "gold" },
  { id: "ancient", label: "Ancient" },
]);

function chestChecklistEntries(tabId = state.chestChecklistTab) {
  const tab = CHEST_CHECKLIST_TABS.find((candidate) => candidate.id === tabId) || CHEST_CHECKLIST_TABS[0];
  return checklistEntriesForCategory("chests").filter((entry) => (
    tab.tier ? entry?.chest_tier === tab.tier && !isAncientChest(entry) : isAncientChest(entry)
  ));
}

// The Journey Journal's checklist tabs: its three parts, as the game's own journal has them.
const JOURNAL_CHECKLIST_TABS = Object.freeze([
  { id: "writings", label: "Writings" },
  { id: "landscapes", label: "Landscapes" },
  { id: "curio", label: "Curio" },
]);

function journalChecklistEntries(tabId = state.journalChecklistTab) {
  const tab = JOURNAL_CHECKLIST_TABS.find((candidate) => candidate.id === tabId) || JOURNAL_CHECKLIST_TABS[0];
  return checklistEntriesForCategory("journal").filter((entry) => entry?.journal_part === tab.id);
}

// A checklist category with its own row of tabs under the main ones: its tabs, which state field holds the open
// one, and the entries a tab lists.
const CHECKLIST_SUB_TABS = Object.freeze({
  ambers: { tabs: LUMIN_CHECKLIST_TABS, stateKey: "luminChecklistTab", entries: luminChecklistEntries, label: "Lumin checklist sources" },
  chests: { tabs: CHEST_CHECKLIST_TABS, stateKey: "chestChecklistTab", entries: chestChecklistEntries, label: "Chest tiers" },
  journal: { tabs: JOURNAL_CHECKLIST_TABS, stateKey: "journalChecklistTab", entries: journalChecklistEntries, label: "Journal parts" },
});

function checklistEntriesForActiveTab() {
  const subTabs = CHECKLIST_SUB_TABS[state.checklistCategory];
  return subTabs ? subTabs.entries() : checklistEntriesForCategory();
}

function checklistSpecialEntries() {
  return Array.isArray(state.checklistData?.special_entries)
    ? state.checklistData.special_entries
    : [];
}

// The rare Sparkling columns (Dazzling, Shadow) are extras: they are tracked but left out of every total.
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
  ...(state.checklistData?.categories || []).flatMap((category) => checklistEntriesForCategory(category?.id)),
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
  const useRewardQuantities = entries.some((entry) => entry?.category === "ambers");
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
    entry?.id,
    entry?.name,
    entry?.form_label,
    entry?.aniilog_number,
    entry?.source_label,
    entry?.map_label,
    entry?.research_country?.name,
    checklistAreaName(entry),
    entry?.coordinate_key,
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

function refreshLuminCompletionViews() {
  syncLuminCompletionPins();
  renderChecklist();
  renderSettings();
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

function updateChecklistCompletion(entry, completionState, checked) {
  const completionId = String(completionState?.id || "").trim();
  if (!completionId) return;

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
  // A Dazzling or Shadow Sparkling is a Sparkling, so ticking one ticks the form's Sparkling too.
  const sparklingId = checklistSparklingStateId(entry);
  if (checked && !checklistStateCounts(completionState) && sparklingId && !state.completed.has(sparklingId)) {
    setCompletion(sparklingId, true);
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

function checklistMetaText(entry) {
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
  // A map pin's row: what it is, unless the name says so already, then the map and the area. (parts set apart with
  // " · ", so each is put in the site's language on its own)
  return [
    entry?.source_label === entry?.name ? "" : entry?.source_label,
    entry?.map_label,
    checklistAreaName(entry),
  ].filter(Boolean).join(" · ");
}

// A checklist form's "take me there" link to its Aniilog page.
function appendChecklistAniimoLink(name, entry) {
  if (!/^\d+$/u.test(String(entry?.form_id || "")) || !ENABLED_WORKSPACE_VIEWS.has("aniilog")) return;
  const label = `${entry.name || "Aniimo"}${entry.form_label ? ` (${entry.form_label})` : ""}`;
  const link = window.AniilogsAniimoLink?.create(entry.form_id, label);
  if (link) name.append(link);
}

function renderChecklistRow(entry) {
  const row = document.createElement("article");
  row.className = "checklist-row";
  if (entry?.kind === "aniimo_special") row.classList.add("checklist-special-row");
  if (isLuminChecklistEntry(entry)) row.classList.add("checklist-lumin-row");
  row.dataset.checklistEntryId = entry.id;

  const iconClasses = ["checklist-icon"];
  if (entry?.kind === "aniimo_form" || entry?.kind === "aniimo_special") {
    iconClasses.push("checklist-aniimo-portrait");
  }
  if (CHEST_TIER_COLORS[entry?.chest_tier]) {
    iconClasses.push(`checklist-chest checklist-chest-${entry.chest_tier}`);
    if (isAncientChest(entry)) iconClasses.push("checklist-chest-ancient");
  }
  row.append(CHEST_TIER_COLORS[entry?.chest_tier]
    ? chestGlyph(iconClasses.join(" "), entry.icon)
    : makeIcon(iconClasses.join(" "), entry.icon));
  const content = document.createElement("div");
  content.className = "checklist-text";
  const name = document.createElement("strong");
  name.textContent = entry.name || "Unnamed entry";
  name.title = name.textContent;
  const rowBadge = developerAvailabilityBadge(entry.availability, entry.availability_note);
  if (rowBadge) name.append(" ", rowBadge);
  appendChecklistAniimoLink(name, entry);
  const meta = document.createElement("small");
  meta.textContent = checklistMetaText(entry);
  meta.title = meta.textContent;
  content.append(name, meta);
  // A chest says what it pays (its exact contents, or the game's preview when the server rolls them).
  if (entry?.kind === "treasure_chest" && entry.rewards) {
    const rewards = document.createElement("small");
    rewards.className = "checklist-chest-rewards";
    rewards.textContent = entry.reward_kind === "random" ? `Possible rewards (random): ${entry.rewards}` : entry.rewards;
    rewards.title = rewards.textContent;
    content.append(rewards);
  }
  // A Journey Journal page a quest gives: the quest's step at the pin.
  if (entry?.kind === "journal_page" && entry.quest_name) {
    const quest = document.createElement("small");
    quest.className = "checklist-chest-rewards";
    quest.textContent = entry.quest_name;
    quest.title = quest.textContent;
    content.append(quest);
  }
  row.append(content);

  const states = document.createElement("div");
  states.className = "checklist-states";
  (entry.completion_states || []).forEach((completionState) => {
    const control = document.createElement("label");
    control.className = "checklist-toggle";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = state.completed.has(completionState.id);
    input.setAttribute("aria-label", `${completionState.label} ${entry.name}`);
    input.addEventListener("change", () => {
      updateChecklistCompletion(entry, completionState, input.checked);
    });
    const label = document.createElement("span");
    label.textContent = completionState.label;
    control.append(input, label);
    states.append(control);
  });
  if (isMapPinChecklistEntry(entry) && entry?.map_id
    && luminCompletionIdForChecklistEntry(entry)) {
    const locate = document.createElement("button");
    locate.type = "button";
    locate.className = "checklist-locate";
    locate.textContent = "Locate";
    locate.addEventListener("click", () => {
      void locateChecklistLuminEntry(entry);
    });
    states.append(locate);
  }
  row.append(states);
  return row;
}

// A form state's column: the part of its id after the form (aniimo:<form>:standard -> "standard").
function checklistStateColumn(entry, completionState) {
  const prefix = `aniimo:${entry?.form_id}:`;
  const id = String(completionState?.id || "");
  return id.startsWith(prefix) ? id.slice(prefix.length) : id;
}

// The Aniimo checklist as a table: one row per form, one column per rarity (Standard, Sparkling, Sparkling
// Type I–X, then the rare Dazzling and Shadow), each column header with its own count. On narrow screens the
// columns scroll sideways under the form names.
function renderChecklistAniimoTable(visibleEntries, allEntries) {
  const columns = [];
  allEntries.forEach((entry) => (entry.completion_states || []).forEach((completionState) => {
    const key = checklistStateColumn(entry, completionState);
    if (!columns.some((column) => column.key === key)) {
      const rarity = (state.checklistData?.sparkling_rarities || []).find((candidate) => candidate.id === key);
      const label = completionState.label || key;
      const type = /^Type (\S+)$/u.exec(label);
      columns.push({
        key,
        label: type ? type[1] : label,
        caption: type ? "Type" : "",
        title: rarity ? [rarity.name, rarity.description].filter(Boolean).join(": ") : "",
      });
    }
  }));
  const section = document.createElement("section");
  section.className = "checklist-section checklist-table-scroll";
  const table = document.createElement("div");
  table.className = "checklist-table";
  // Word columns (Standard, Sparkling, Dazzling, Shadow) are wider than the Type I–X numerals.
  table.style.setProperty("--checklist-cells", columns
    .map((column) => (column.caption ? "var(--checklist-type-cell)" : "var(--checklist-cell)")).join(" "));
  table.setAttribute("role", "table");
  table.setAttribute("aria-label", "Aniimo forms by rarity");
  section.append(table);

  const header = document.createElement("div");
  header.className = "checklist-table-header";
  header.setAttribute("role", "row");
  const nameHeading = document.createElement("span");
  nameHeading.className = "checklist-table-name";
  nameHeading.setAttribute("role", "columnheader");
  nameHeading.textContent = `Aniimo · ${formatNumber(visibleEntries.length)} shown`;
  header.append(nameHeading);
  columns.forEach((column) => {
    const ids = allEntries.flatMap((entry) => (entry.completion_states || [])
      .filter((completionState) => checklistStateColumn(entry, completionState) === column.key)
      .map((completionState) => completionState.id));
    const heading = document.createElement("span");
    heading.className = "checklist-table-column";
    heading.setAttribute("role", "columnheader");
    if (column.title) heading.title = column.title;
    const caption = document.createElement("small");
    caption.className = "checklist-table-caption";
    caption.textContent = column.caption;
    const label = document.createElement("strong");
    label.textContent = column.label;
    const count = document.createElement("small");
    count.textContent = `${ids.filter((id) => state.completed.has(id)).length}/${ids.length}`;
    heading.append(caption, label, count);
    header.append(heading);
  });
  table.append(header);

  const rows = document.createElement("div");
  rows.className = "checklist-table-rows";
  rows.setAttribute("role", "rowgroup");
  visibleEntries.forEach((entry) => {
    const row = document.createElement("article");
    row.className = "checklist-row checklist-table-row";
    row.dataset.checklistEntryId = entry.id;
    row.setAttribute("role", "row");
    row.append(makeIcon("checklist-icon checklist-aniimo-portrait", entry.icon));
    const content = document.createElement("div");
    content.className = "checklist-text";
    content.setAttribute("role", "rowheader");
    const name = document.createElement("strong");
    name.textContent = entry.name || "Unnamed entry";
    name.title = name.textContent;
    const rowBadge = developerAvailabilityBadge(entry.availability, entry.availability_note);
    if (rowBadge) name.append(" ", rowBadge);
    appendChecklistAniimoLink(name, entry);
    const meta = document.createElement("small");
    meta.textContent = checklistMetaText(entry);
    meta.title = meta.textContent;
    content.append(name, meta);
    row.append(content);
    columns.forEach((column) => {
      const cell = document.createElement("span");
      cell.className = "checklist-table-cell";
      cell.setAttribute("role", "cell");
      const completionState = (entry.completion_states || [])
        .find((candidate) => checklistStateColumn(entry, candidate) === column.key);
      if (!completionState) {
        cell.classList.add("is-empty");
        cell.textContent = "–";
        cell.title = `${entry.name} has no ${`${column.caption} ${column.label}`.trim()} version`;
      } else {
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = state.completed.has(completionState.id);
        // parts set apart with " · ", so each is put in the site's language on its own (localization.js)
        input.setAttribute("aria-label", [completionState.label, entry.name, entry.form_label].filter(Boolean).join(" · "));
        input.addEventListener("change", () => {
          updateChecklistCompletion(entry, completionState, input.checked);
        });
        cell.append(input);
      }
      row.append(cell);
    });
    rows.append(row);
  });
  table.append(rows);
  // Every tick redraws the checklist, so the sideways scroll is kept for the next table.
  section.addEventListener("scroll", () => {
    state.checklistTableScroll = section.scrollLeft;
  }, { passive: true });
  return section;
}

function renderLuminGuide() {
  const guides = Array.isArray(state.checklistData?.lumin_guides)
    ? state.checklistData.lumin_guides
    : [];
  if (!guides.length) return null;

  const section = document.createElement("section");
  section.className = "lumin-guide";
  const heading = document.createElement("div");
  heading.className = "checklist-section-heading";
  const title = document.createElement("strong");
  title.textContent = "Lumin Amber guide";
  const note = document.createElement("span");
  note.textContent = "Descriptions verified from the current game build";
  heading.append(title, note);
  section.append(heading);

  const list = document.createElement("div");
  list.className = "lumin-guide-list";
  guides.forEach((guide) => {
    const card = document.createElement("article");
    card.className = "lumin-guide-card";
    const name = document.createElement("strong");
    name.textContent = guide.name || "Lumin Amber";
    const description = document.createElement("p");
    description.textContent = guide.description || "";
    card.append(name, description);
    list.append(card);
  });
  section.append(list);
  return section;
}

function checklistSparklingStateId(entry) {
  return (entry?.completion_states || [])
    .find((completionState) => String(completionState?.id || "").endsWith(":sparkling"))?.id || "";
}

// Sparkling progress per form, with the regional research bonus that each form's first Sparkling earns.
function renderChecklistSparklingSummary(entries) {
  const forms = entries.filter((entry) => entry?.kind === "aniimo_form" && checklistSparklingStateId(entry));
  if (!forms.length) return null;
  const hasSparkling = (entry) => state.completed.has(checklistSparklingStateId(entry));
  const section = document.createElement("section");
  section.className = "checklist-sparkling-summary";
  const heading = document.createElement("div");
  heading.className = "checklist-section-heading";
  const title = document.createElement("strong");
  title.textContent = "Sparkling forms";
  const count = document.createElement("span");
  count.textContent = `${forms.filter(hasSparkling).length} / ${forms.length}`;
  heading.append(title, count);
  section.append(heading);

  const bonus = state.checklistData?.sparkling_collection_bonus;
  const regionForms = bonus ? forms.filter((entry) => entry?.research_country?.id === bonus.research_country_id) : [];
  if (bonus && regionForms.length) {
    const caught = regionForms.filter(hasSparkling).length;
    const points = Number(bonus.points_per_form) || 0;
    const note = document.createElement("p");
    note.textContent = `${bonus.research_country_name || "Regional"} research: +${formatNumber(caught * points)} points from ${caught} / ${regionForms.length} forms. `
      + `The first Sparkling of each form gives +${points}, so every form of the same Aniimo counts separately.`;
    section.append(note);
  }

  const filter = document.createElement("label");
  filter.className = "checklist-toggle checklist-sparkling-filter";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = Boolean(state.checklistMissingSparkling);
  input.addEventListener("change", () => {
    state.checklistMissingSparkling = input.checked;
    renderChecklist();
  });
  const label = document.createElement("span");
  label.textContent = "Only forms missing a Sparkling";
  filter.append(input, label);
  section.append(filter);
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

  const section = document.createElement("section");
  section.className = "checklist-special-section";
  const heading = document.createElement("div");
  heading.className = "checklist-section-heading";
  const title = document.createElement("strong");
  title.textContent = "Special statistics";
  const total = document.createElement("span");
  total.textContent = `Outside ${formatNumber(checklistProgress(checklistEntriesForCategory("aniimo")).total)} total`;
  heading.append(title, total);
  const detail = document.createElement("p");
  detail.textContent = `Choose either Lunara or Helion: ${selectedStarters} / 1. Skill evolutions seen: ${seenTemporary} / ${temporaryEntries.length}.`;
  const rows = document.createElement("div");
  rows.className = "checklist-section-rows";
  visibleEntries.forEach((entry) => rows.append(renderChecklistRow(entry)));
  section.append(heading, detail, rows);
  return section;
}

// The open category's own row of tabs (Lumin's sources, the Chests tiers), in the row under the main tabs.
function renderChecklistSubTabs(subTabs) {
  els.luminChecklistTabs.textContent = "";
  els.luminChecklistTabs.setAttribute("aria-label", subTabs.label);
  const availableTabs = subTabs.tabs.filter((tab) => subTabs.entries(tab.id).length);
  if (!availableTabs.some((tab) => tab.id === state[subTabs.stateKey])) {
    state[subTabs.stateKey] = availableTabs[0]?.id || subTabs.tabs[0].id;
  }
  availableTabs.forEach((tab) => {
    const entries = subTabs.entries(tab.id);
    const progress = checklistProgress(entries);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lumin-checklist-tab";
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(state[subTabs.stateKey] === tab.id));
    button.tabIndex = state[subTabs.stateKey] === tab.id ? 0 : -1;
    button.addEventListener("click", () => {
      state[subTabs.stateKey] = tab.id;
      renderChecklist();
    });
    const label = document.createElement("span");
    label.textContent = tab.label;
    const count = document.createElement("small");
    count.textContent = `${progress.completed} / ${progress.total}`;
    button.append(label, count);
    els.luminChecklistTabs.append(button);
  });
  els.luminChecklistTabs.hidden = availableTabs.length === 0;
}

// Checklists is the hub for progress: whose progress this is, where it is kept, and the respawns ready to collect.
function renderChecklistHubStatus() {
  const kicker = els.checklistPanel.querySelector(".checklist-page-lede");
  if (!kicker) return;
  let status = els.checklistPanel.querySelector(".checklist-hub-status");
  if (!status) {
    status = document.createElement("div");
    status.className = "checklist-hub-status";
    kicker.after(status);
  }
  status.replaceChildren();
  const who = document.createElement("span");
  who.textContent = [
    ACTIVE_CHARACTER ? `Progress for UID ${ACTIVE_CHARACTER}${ACTIVE_CHARACTER_FROM_APP ? " (from the aLogs app)" : ""}` : "Progress for your account",
    state.cloudSyncAuthenticated ? "Synced with your account" : "Saved in this browser",
  ].join(" · ");
  const ready = respawnQueue().ready.length;
  const respawns = document.createElement("button");
  respawns.type = "button";
  respawns.className = "checklist-hub-respawns";
  respawns.textContent = ready ? `Respawns · ${ready} ready` : "Respawns";
  respawns.addEventListener("click", openRespawnPanel);
  status.append(who, respawns);
}

function renderChecklist() {
  els.checklistCategoryTabs.textContent = "";
  els.luminChecklistTabs.textContent = "";
  els.luminChecklistTabs.hidden = true;
  els.checklistList.textContent = "";

  els.checklistSyncNote.textContent = state.cloudSyncAuthenticated
    ? "Saved in this browser and synced to your account."
    : "Saved in this browser. Sign in to keep it on your account.";
  if (!state.checklistData) {
    els.checklistCount.textContent = state.checklistLoadError ? "Unavailable" : "Loading";
    els.checklistPanelCount.textContent = els.checklistCount.textContent;
    els.checklistProgressFill.style.width = "0%";
    const message = document.createElement("div");
    message.className = "checklist-empty";
    message.textContent = state.checklistLoadError || "Loading checklist data...";
    els.checklistList.append(message);
    return;
  }

  if (state.checklistData.review_notice) {
    const notice = document.createElement("p");
    notice.className = "checklist-review-notice";
    notice.textContent = state.checklistData.review_notice;
    els.checklistList.append(notice);
  }

  const categories = Array.isArray(state.checklistData.categories) ? state.checklistData.categories : [];
  if (!categories.some((category) => category?.id === state.checklistCategory)) {
    state.checklistCategory = categories[0]?.id || "aniimo";
  }

  categories.forEach((category) => {
    const entries = checklistEntriesForCategory(category.id);
    const progress = checklistProgress(entries);
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "checklist-category-tab checklist-main-tab";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", String(state.checklistCategory === category.id));
    tab.tabIndex = state.checklistCategory === category.id ? 0 : -1;
    tab.addEventListener("click", () => {
      state.checklistCategory = category.id;
      renderChecklist();
    });
    const label = document.createElement("span");
    label.textContent = category.label || category.id;
    const count = document.createElement("small");
    count.textContent = `${progress.completed} / ${progress.total}`;
    tab.append(label, count);
    els.checklistCategoryTabs.append(tab);
  });

  const subTabs = CHECKLIST_SUB_TABS[state.checklistCategory];
  if (subTabs) renderChecklistSubTabs(subTabs);

  const entries = checklistEntriesForActiveTab();
  const progress = checklistProgress(entries);
  els.checklistCount.textContent = `${progress.completed} / ${progress.total}`;
  const activeCategory = categories.find((category) => category?.id === state.checklistCategory);
  const activeSubTab = subTabs?.tabs.find((tab) => tab.id === state[subTabs.stateKey]) || null;
  els.checklistPanelTitle.textContent = [activeCategory?.label || state.checklistCategory, activeSubTab?.label]
    .filter(Boolean).join(" · ");
  els.checklistPanelCount.textContent = els.checklistCount.textContent;
  renderChecklistHubStatus();
  els.checklistProgressFill.style.width = `${progress.total ? (progress.completed / progress.total) * 100 : 0}%`;
  const missingSparklingOnly = state.checklistCategory === "aniimo" && state.checklistMissingSparkling;
  const visibleEntries = entries.filter(checklistEntryMatches).filter((entry) => {
    if (!missingSparklingOnly) return true;
    const sparklingId = checklistSparklingStateId(entry);
    return Boolean(sparklingId) && !state.completed.has(sparklingId);
  });
  const fragment = document.createDocumentFragment();
  let renderedSections = 0;
  if (state.checklistCategory === "ambers") {
    const guide = renderLuminGuide();
    if (guide) {
      fragment.append(guide);
      renderedSections += 1;
    }
  }
  if (state.checklistCategory === "aniimo") {
    const specialSection = renderChecklistSpecialSection();
    if (specialSection) {
      fragment.append(specialSection);
      renderedSections += 1;
    }
    const sparklingSummary = renderChecklistSparklingSummary(entries);
    if (sparklingSummary) fragment.append(sparklingSummary);
  }
  if (visibleEntries.length && state.checklistCategory === "aniimo") {
    fragment.append(renderChecklistAniimoTable(visibleEntries, entries));
    renderedSections += 1;
  } else if (visibleEntries.length) {
    const section = document.createElement("section");
    section.className = "checklist-section";
    const rows = document.createElement("div");
    rows.className = "checklist-section-rows";
    visibleEntries.forEach((entry) => rows.append(renderChecklistRow(entry)));
    section.append(rows);
    fragment.append(section);
    renderedSections += 1;
  }
  if (!renderedSections) {
    const empty = document.createElement("div");
    empty.className = "checklist-empty";
    empty.textContent = missingSparklingOnly
      ? "Every form here has a Sparkling checked"
      : state.checklistSearch.length ? "No matching checklist entries" : "No checklist entries available";
    fragment.append(empty);
  }
  els.checklistList.append(fragment);
  const tableScroll = els.checklistList.querySelector(".checklist-table-scroll");
  if (tableScroll) tableScroll.scrollLeft = state.checklistTableScroll || 0;
}
