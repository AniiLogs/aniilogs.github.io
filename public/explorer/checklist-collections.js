// The Checklists page's collections: the lists the game itself keeps beside the map's finds (badges and titles, Egg
// Heist's showcase, the Home Index, the wardrobe, avatars and cards), and the Journal pages that have no place on the
// map. A plain script beside checklist.js, whose names it uses; data/checklist_collections.json holds the lists.
// Without that file the page shows what it shows without them.

const CHECKLIST_NO_PLACE = "no-place";
const CHECKLIST_WEARER_KEY = "aniilogs.checklist.wearer";
const CHARACTER_GENDERS_KEY = "aniilogs:character-genders:v1";
// open: which groups are unfolded, kept while the page is open; pieces: what is drawn already, by id
const checklistCollections = {
  request: null, tiles: null, lists: [], byList: new Map(), pages: [], areaList: null, worlds: [], prismana: new Set(), sanctums: [], open: new Map(), pieces: new Map(), part: "", wearer: null, wearerOf: "", genders: null,
};
// A part with more than this starts with one group unfolded, a smaller one with all of them.
const CHECKLIST_FOLD_FROM = 120;

// A text of the data file: [English, the game's text id], or [English] for the site's own words.
function checklistGameText([text, uid] = []) {
  const said = uid ? window.AniipediaI18n.translateUid(uid, text) : text || "";
  // "{playerGender, select, female{Egg Empress} other{Egg Emperor}}": both, as the game picks one by the player
  return said.replace(/\{\w+, select,((?:\s*\w+\{[^{}]*\})+)\s*\}/gu, (_, choices) => (
    [...choices.matchAll(/\w+\{([^{}]*)\}/gu)].map((choice) => choice[1]).join(" / ")));
}

function checklistGameElement(tag, className, text) {
  const element = checklistElement(tag, className, checklistGameText(text));
  if (text?.[1]) element.dataset.i18nSkip = "";            // (in the site's language already)
  return element;
}

// "500× Safaris, 1× Vein Essence", from [[500, text], ...]
function checklistRewards(rewards) {
  return rewards.map(([count, text]) => `${formatNumber(count)}× ${checklistGameText(text)}`).join(", ");
}

// How a thing is earned; a number behind the text is one the game asks for and doesn't say.
function checklistHow(line) {
  const element = checklistGameElement("small", "", line);
  if (line[2]) element.textContent = `${element.textContent.replace(/[.。]\s*$/u, "")} (${formatNumber(line[2])})`;
  return element;
}

// Puts the file's rows in the shape the page's other entries have.
function readChecklistCollections(data) {
  const places = new Map();
  data.lists.forEach((list) => list.parts.forEach((part) => part.groups.forEach((group) => places.set(group.id, { list, part, group }))));
  const entry = (row, more) => ({
    ...row, kind: "collection", name: row.name[0], text: row.name, completion_states: [{ id: row.id, label: "Collected" }], ...more,
  });
  const byList = new Map(data.lists.map((list) => [list.id, []]));
  const pages = [];
  data.entries.forEach((row) => {
    const place = places.get(row.group);
    if (place) {
      byList.get(place.list.id).push(entry(row, { category: place.list.id, place }));
    } else if (row.group.startsWith("journal-")) {
      pages.push(entry(row, {
        category: "journal", kind: "journal_page", journal_part: row.group.slice("journal-".length),
        map_id: CHECKLIST_NO_PLACE, map_label: "Not on the map", source_label: row.page ? `Page ${row.page[0]} / ${row.page[1]}` : "",
      }));
    }
  });
  const areaList = data.areas ? readChecklistAreaAniimo(data.areas, entry) : null;
  if (areaList) byList.set(areaList.id, areaList.entries);
  Object.assign(checklistCollections, {
    tiles: data.tiles, lists: data.lists, byList, pages, areaList,
    worlds: data.worlds || [], prismana: new Set(data.prismana), sanctums: data.sanctum_chests || [],
  });
}

// The Aniimo each area of a world counts. The game keeps a record of its own for each area, so an Aniimo caught
// elsewhere is still missing there: these ticks are apart from the form's.
function readChecklistAreaAniimo(areas, entry) {
  const forms = new Map(checklistEntriesForCategory("aniimo").map((form) => [String(form.form_id), form]));
  const known = areas.filter((area) => area.forms.every((id) => forms.has(id)));
  if (!known.length) return null;
  const parts = [...new Set(known.map((area) => area.world))].map((world) => ({
    id: `areas-${world}`,
    label: [forms.get(known.find((area) => area.world === world).forms[0]).research_country?.name || ""],
    groups: known.filter((area) => area.world === world).map((area) => ({ id: `area-${area.id}`, label: area.name, steps: area.steps, area })),
  }));
  const list = { id: "area-aniimo", label: ["Aniimo"], parts, note: "The game counts the Aniimo of each area on their own." };
  list.entries = parts.flatMap((part) => part.groups.flatMap((group) => group.area.forms.map((id) => {
    const form = forms.get(id);
    return entry({ id: `area-aniimo:${group.area.id}:${id}`, name: [form.name], how: [[form.form_label]], icon: form.icon },
      { category: "aniimo", place: { list, part, group } });
  })));
  return list;
}

// The chests inside Sanctums, one row for each Sanctum: it stands where the Sanctum's own row does.
function checklistSanctumChests() {
  const rows = new Map(checklistCollections.sanctums.length
    ? checklistEntriesForCategory("ambers").filter((entry) => entry.kind === "lumin_sanctum").map((entry) => [entry.id, entry]) : []);
  return checklistCollections.sanctums.filter(({ at }) => rows.has(at)).map((row) => {
    if (row.entry?.sanctum === rows.get(row.at)) return row.entry;
    const sanctum = rows.get(row.at);
    const { name, map_id, map_label, x, y, large_area_id, area_name, icon } = sanctum;
    row.entry = {
      id: row.id, category: "chests", kind: "sanctum_chests", sanctum, name, map_id, map_label, x, y, large_area_id, area_name, icon,
      source_label: row.chests === 1 ? "1 chest" : `${row.chests} chests`, pays: row.rewards,
      completion_states: [{ id: row.id, label: "Collected", quantity: row.chests }],
    };
    return row.entry;
  });
}

function checklistByAreaChip() {
  const chip = checklistButton("checklist-chip", "By area", () => {
    const byArea = !checklistView.byArea;
    if (byArea) checklistCollections.part = `areas-${checklistView.region}`;
    else if (checklistCollections.part.startsWith("areas-")) checklistView.region = checklistCollections.part.slice("areas-".length);
    changeChecklistView({ byArea });
  }, "chip:by-area");
  chip.setAttribute("aria-pressed", String(checklistView.byArea));
  return chip;
}

// What a world's Aniilog counts (caught forms and species, as the game does), its Prismana, and the next reward of each.
function renderChecklistWorldFacts(regionId, forms) {
  const world = checklistCollections.worlds.find((candidate) => candidate.id === regionId);
  const line = checklistElement("p", "checklist-cap checklist-facts");
  const caught = forms.filter((entry) => entry.completion_states.some(({ id }) => state.completed.has(id)));
  const species = (list) => new Set(list.map((entry) => entry.base_id)).size;
  const fact = (label, done, total, steps = []) => {
    const element = checklistFact(label, done, total);
    const next = steps.find(([count]) => count > done);
    if (next) {
      const [count, rewards] = next;
      element.append(checklistElement("small", "", count > total ? `Next reward at ${count}, more than the game has so far:` : `Next reward at ${count}:`));
      const pays = checklistElement("small", "", checklistRewards(rewards));
      pays.dataset.i18nSkip = "";
      element.append(pays);
    }
    line.append(element);
  };
  if (!checklistCollections.worlds.length) return line;
  fact("Forms", caught.length, forms.length, world?.forms);
  if (world) fact("Species", species(caught), species(forms), world.species);
  const prismana = forms.filter((entry) => checklistCollections.prismana.has(String(entry.form_id)));
  if (prismana.length) fact("Prismana", prismana.filter((entry) => caught.includes(entry)).length, prismana.length);
  return line;
}

// What a group's counts bring: "7 500× Safaris, 1× Vein Essence", one after the other.
function renderChecklistSteps(steps, completed) {
  const line = checklistElement("p", "checklist-steps");
  line.dataset.i18nSkip = "";
  line.append(...steps.map(([count, rewards]) => {
    const step = checklistElement("span", completed >= count ? "is-done" : "");
    step.append(checklistElement("b", "", formatNumber(count)), ` ${checklistRewards(rewards)}`);
    return step;
  }));
  return line;
}

function loadChecklistCollections() {
  checklistCollections.request ||= fetch(contentUrl("./data/checklist_collections.json"))
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (!Array.isArray(data?.lists) || !Array.isArray(data.entries)) return;
      readChecklistCollections(data);
      renderChecklist();
      renderSettings();
    })
    .catch((error) => console.error("Could not load the collections.", error));
}

function checklistCollection(id) {
  return checklistCollections.lists.find((list) => list.id === id);
}

// Whether the shown character is female or male ("f", "m", "" when nobody knows): aLogs reads it in the game, the API
// says it with the progress (app.js, readCloudProgress). Remembered for each character, so the next visit starts right.
function characterGenders() {
  if (!checklistCollections.genders) {
    try {
      checklistCollections.genders = new Map(Object.entries(JSON.parse(localStorage.getItem(CHARACTER_GENDERS_KEY)) || {}));
    } catch {
      checklistCollections.genders = new Map();
    }
  }
  return checklistCollections.genders;
}

function checklistGender() {
  const gender = characterGenders().get(ACTIVE_CHARACTER);
  return gender === "f" || gender === "m" ? gender : "";
}

function rememberCharacterGender(uid, gender) {
  const genders = characterGenders();
  const known = { female: "f", male: "m" }[gender];
  if (!uid || genders.get(uid) === known) return;
  if (known) genders.set(uid, known);
  else genders.delete(uid);
  try {
    localStorage.setItem(CHARACTER_GENDERS_KEY, JSON.stringify(Object.fromEntries(genders)));
  } catch { /* (for this visit only) */ }
  if (uid === ACTIVE_CHARACTER) renderChecklist();
}

// Some pieces fit only a female or only a male character ("f", "m"): whose the wardrobe shows, "" for both. It is the
// shown character's own; another choice is for this visit. Without a known character the choice is kept in this browser.
function checklistWearer() {
  const gender = checklistGender();
  if (checklistCollections.wearer !== null && checklistCollections.wearerOf === ACTIVE_CHARACTER) return checklistCollections.wearer;
  if (gender) return gender;
  try {
    return localStorage.getItem(CHECKLIST_WEARER_KEY) || "";
  } catch {
    return "";
  }
}

function setChecklistWearer(wearer) {
  checklistCollections.wearer = wearer;
  checklistCollections.wearerOf = ACTIVE_CHARACTER;
  try {
    if (!checklistGender()) localStorage.setItem(CHECKLIST_WEARER_KEY, wearer);
  } catch { /* (for this visit only) */ }
  changeChecklistView();
}

// Whose name and picture a piece has that differs by it: the shown wardrobe's, with both shown the character's own.
const checklistLooksOf = () => checklistWearer() || checklistGender();

function checklistCollectionEntries(id) {
  const entries = checklistCollections.byList.get(id) || [];
  const wearer = checklistWearer();
  return wearer ? entries.filter((entry) => !entry.body || entry.body === wearer) : entries;
}

function checklistCollectionMatches(entry) {
  if (!state.checklistSearch.length) return true;
  const { list, part, group } = entry.place;
  return searchHits(searchText([entry.text, ...Object.values(entry.looks || {}).map((look) => look.name), ...(entry.how || []), ...(entry.gives || []), entry.title, list.label, part.label, group.over, group.label]
    .filter(Boolean).flatMap((text) => [text[0], checklistGameText(text)])), state.checklistSearch);
}

// A piece that looks and is called otherwise on a female and on a male character (looks.f, looks.m) is one tick: the
// name and picture of the character's gender, and both names, the picture's first, when nobody knows it.
function checklistLook(entry) {
  const look = entry.looks?.[checklistLooksOf()];
  if (look) return { names: [look.name], picture: look.icon ? look : entry };
  const names = [entry.text, entry.looks?.f?.name, entry.looks?.m?.name].filter(Boolean);
  return { names: names.filter(([name, uid], index) => names.findIndex((other) => other[0] === name && other[1] === uid) === index), picture: entry };
}

// A frame or a title's plate that moves in the game stands still here until the mouse is on its row, or a finger taps its picture (the
// rest of the row ticks it). The moving file is asked for only then; without it the still picture stays.
const CHECKLIST_MOVES_FOR = 6000;
function addChecklistMotion(piece, picture, entry) {
  const still = picture.src;
  const moving = contentUrl(`./${entry.moving}`);
  let wanted = false;
  let timer = 0;
  const stop = () => {
    wanted = false;
    clearTimeout(timer);
    picture.src = still;
  };
  const play = () => {
    clearTimeout(timer);
    if (wanted) return;
    wanted = true;
    const file = new Image();
    file.addEventListener("load", () => { if (wanted) picture.src = moving; }, { once: true });
    file.src = moving;
  };
  piece.classList.add("is-moving");
  piece.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) play();
  });
  piece.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse") stop(); });
  let finger = false;
  picture.addEventListener("pointerdown", (event) => { finger = event.pointerType !== "mouse"; });
  picture.addEventListener("click", (event) => {
    if (!finger) return;
    event.preventDefault();
    play();
    timer = setTimeout(stop, CHECKLIST_MOVES_FOR);
  });
}

// A picture: a file of the site, or a tile of the sheet with the pictures only this page needs. The plain frame
// has none in the game: an empty ring.
function checklistPicture(className, entry) {
  const sheet = checklistCollections.tiles;
  if (entry.blank) return checklistElement("span", `${className} checklist-blank is-${entry.blank}`);
  if (entry.tile === undefined || !sheet) return makeIcon(className, entry.icon);
  const picture = checklistElement("span", `${className} checklist-tile`);
  const rows = Math.ceil(sheet.count / sheet.columns);
  picture.style.backgroundImage = `url("${contentUrl(`./${sheet.image}`)}")`;
  picture.style.backgroundSize = `${sheet.columns * 100}% ${rows * 100}%`;
  picture.style.backgroundPosition = `${((entry.tile % sheet.columns) / (sheet.columns - 1)) * 100}% ${(Math.floor(entry.tile / sheet.columns) / (rows - 1)) * 100}%`;
  return picture;
}

// One thing to collect: a tap anywhere on it ticks it. One whose tick hasn't changed is used again (a part can hold
// hundreds).
function checklistPiece(entry) {
  const done = checklistEntryDone(entry);
  const wearer = checklistLooksOf();
  const kept = checklistCollections.pieces.get(entry.id);
  if (kept?.done === done && (kept.wearer === wearer || !entry.looks)) return kept.piece;
  const piece = checklistElement("label", "checklist-piece");
  piece.dataset.checklistEntryId = entry.id;
  piece.classList.toggle("is-done", done);
  if (entry.quality) piece.dataset.quality = entry.quality;
  const look = checklistLook(entry);
  if (entry.shape) piece.classList.add(`is-${entry.shape}`);    // "card", "plate": pictures that are wider than high
  if (entry.icon || entry.tile !== undefined || entry.blank) {
    const picture = checklistPicture("checklist-icon", look.picture);
    // (one that isn't there leaves its place to the name, like an entry the game has no picture for)
    picture.addEventListener("error", () => picture.remove(), { once: true });
    piece.append(picture);
    if (entry.moving && picture.src) addChecklistMotion(piece, picture, entry);
  }
  const text = checklistElement("span", "checklist-text");
  const name = checklistGameElement("strong", "", look.names[0]);
  if (look.names[1]) name.textContent = [...new Set(look.names.map(checklistGameText))].join(" / ");
  text.append(name, ...(entry.how || []).map(checklistHow));
  if (entry.title) {
    const title = checklistElement("small", "checklist-piece-title");
    title.append(checklistElement("span", "", "Title:"), " ", checklistGameElement("b", "", entry.title));
    text.append(title);
  }
  if (entry.gives) {
    const gives = checklistElement("small", "checklist-piece-gives");
    gives.append(checklistElement("span", "", "Gives:"), ...entry.gives.flatMap((line) => [" ", checklistGameElement("span", "", line)]));
    text.append(gives);
  }
  if (entry.points) text.append(checklistElement("small", "", `+${entry.points}`));
  const input = checklistElement("input");
  input.type = "checkbox";
  input.checked = done;
  input.dataset.checklistKey = `find:${entry.id}`;
  input.disabled = checklistTickedByALogs(entry.id);
  piece.classList.toggle("is-by-alogs", input.disabled);
  input.addEventListener("change", () => updateChecklistCompletion(entry, entry.completion_states[0], input.checked));
  piece.append(text, input);
  checklistCollections.pieces.set(entry.id, { done, wearer, piece });
  return piece;
}

// A group: its name, how much of it is there, "Tick all", and its pieces. One that can be folded has all but the pieces
// in sight when it is folded.
function renderChecklistPieceGroup(group, entries, shown, foldable) {
  const { completed, total } = checklistFindProgress(entries);
  const open = !foldable || checklistCollections.open.get(group.id) === true;
  const section = checklistElement("section", `checklist-group${open ? " is-open" : ""}`);
  const heading = checklistElement("div", "checklist-group-heading");
  const name = [checklistGameElement("h3", "", group.label), checklistElement("small", "", `${formatNumber(completed)} / ${formatNumber(total)}`)];
  if (foldable) {
    const fold = checklistButton("checklist-fold", undefined, () => {
      checklistCollections.open.set(group.id, !open);
      renderChecklist();
    }, `fold:${group.id}`);
    fold.setAttribute("aria-expanded", String(open));
    fold.append(...name, checklistBar(completed, total, group.steps?.map(([count]) => count)));
    heading.append(fold);
  } else {
    heading.append(...name);
  }
  const bulk = checklistView.bulk?.id === group.id;
  if (completed < total && entries.some((entry) => checklistTickedByALogs(entry.id))) {
    // (nothing to press: aLogs ticks them)
  } else if (completed < total || bulk) {
    heading.append(checklistButton("checklist-group-action", bulk ? "Undo" : "Tick all",
      () => tickChecklistGroup(group.id, entries, bulk), `group:${group.id}`));
  } else {
    heading.append(checklistElement("small", "checklist-group-complete", "Complete"));
  }
  section.append(heading);
  if (open && group.steps) section.append(renderChecklistSteps(group.steps, completed));
  if (open && shown.length) {
    const pieces = checklistElement("div", `checklist-pieces${shown.some((entry) => entry.how) ? " has-words" : ""}`);
    pieces.append(...shown.map(checklistPiece));
    section.append(pieces);
  }
  return section;
}

// more: chips that stand behind the list's parts
function renderChecklistCollectionPage(list, more = []) {
  const all = checklistCollectionEntries(list.id);
  const searching = state.checklistSearch.length > 0;
  const inPart = (part) => all.filter((entry) => entry.place.part === part);
  const part = list.parts.find((candidate) => candidate.id === checklistCollections.part) || list.parts[0];
  const bar = list.parts.length < 2 ? [] : list.parts.map((candidate) => {
    const { completed, total } = checklistFindProgress(inPart(candidate));
    const chip = checklistButton("checklist-chip checklist-part", undefined, () => {
      checklistCollections.part = candidate.id;
      changeChecklistView();
    }, `chip:${candidate.id}`);
    chip.setAttribute("aria-pressed", String(!searching && candidate === part));
    chip.append(checklistGameElement("span", "", candidate.label), checklistElement("small", "", `${formatNumber(completed)} / ${formatNumber(total)}`));
    return chip;
  });
  if ((checklistCollections.byList.get(list.id) || []).some((entry) => entry.body)) {
    const wearer = checklistElement("div", "checklist-wearer");
    wearer.setAttribute("role", "group");
    // (people: not the words the page has for an Aniimo's sex)
    const body = (text, id) => (window.AniipediaI18n.locale === "en" ? text : window.AniipediaI18n.t(id));
    wearer.append(...renderChecklistChips([{ id: "", label: "All" }, { id: "f", label: body("Female", "explorer.outfit_female") },
      { id: "m", label: body("Male", "explorer.outfit_male") }],
      checklistWearer(), setChecklistWearer));
    bar.push(wearer);
  }
  setChecklistBar([...bar, ...more], "lists");

  const isShown = (entry) => (!checklistView.missing.lists || !checklistEntryDone(entry) || checklistView.kept.has(entry.id))
    && checklistCollectionMatches(entry);
  const groups = (searching ? list.parts : [part]).flatMap((candidate) => {
    const entries = inPart(candidate);
    return candidate.groups.map((group) => ({ group, entries: entries.filter((entry) => entry.place.group === group) }));
  }).filter(({ entries }) => entries.length).map((row) => ({ ...row, shown: row.entries.filter(isShown) }));
  const foldable = !searching && groups.length > 1;
  const long = groups.reduce((sum, { entries }) => sum + entries.length, 0) > CHECKLIST_FOLD_FROM;
  // (said once: a group stays as it is when the one before it is finished)
  const first = groups.find(({ entries }) => !entries.every(checklistEntryDone)) || groups[0];
  if (!groups.some(({ group }) => checklistCollections.open.has(group.id))) {
    groups.forEach((row) => checklistCollections.open.set(row.group.id, !long || row === first));
  }

  const byALogs = searching ? null : renderChecklistByALogs(inPart(part), true);
  const out = byALogs ? [byALogs] : [];
  // (a part that is one group of the same name needs no second heading)
  if (!searching && !(groups.length === 1 && groups[0].group.label[0] === part.label[0])) {
    const { completed, total } = checklistFindProgress(inPart(part));
    const heading = checklistElement("div", "checklist-area-heading");
    const count = checklistElement("span", "checklist-area-count");
    count.append(checklistElement("b", "", formatNumber(completed)), ` / ${formatNumber(total)}`);
    heading.append(checklistGameElement("h2", "", part.label), count);
    if (groups.length > 2) {
      const every = groups.every(({ group }) => checklistCollections.open.get(group.id));
      heading.append(checklistButton("checklist-chip", every ? "Close all" : "Open all", () => {
        groups.forEach(({ group }) => checklistCollections.open.set(group.id, !every));
        renderChecklist();
      }, "fold:all"));
    }
    out.push(heading);
    if (list.note) out.push(checklistElement("p", "checklist-cap", list.note));
    if (list.points) {
      const points = (entries) => formatNumber(entries.reduce((sum, entry) => sum + (entry.points || 0), 0));
      const line = checklistElement("p", "checklist-cap");
      line.append(checklistGameElement("span", "", list.points), ` ${points(all.filter(checklistEntryDone))} / ${points(all)}`);
      out.push(line);
    }
  }
  const sections = checklistElement("div", "checklist-piece-groups");
  let over = "";
  groups.filter(({ shown }) => !searching || shown.length).forEach(({ group, entries, shown }) => {
    if (group.over && group.over[0] !== over) {
      over = group.over[0];
      sections.append(checklistGameElement("h3", "checklist-over", group.over));
    }
    sections.append(renderChecklistPieceGroup(group, entries, shown, foldable));
  });
  if (searching && !sections.childNodes.length) return [];
  return [...out, sections];
}
