// game-audit: n/a (no game facts)
// Edit profile, the part around the page (public/profile-page.js draws the page itself and keeps the draft): the four
// tabs with the choices, the small map of the page, the ready-made pages, and which part has its tools showing.

const AniiProfileEdit = (() => {
  // Ready-made pages: a look, and the order and widths of the site's cards. "own" is where the player's texts and
  // Aniimo go. Nothing the player wrote, picked or hid changes, and one Undo brings the old page back.
  const READY_PAGES = {
    photos: { name: "Photos first", look: { background: "coral", color: "coral", font: "classic" },
      parts: ["photos:full", "own", "about:half", "collection:half", "trophies:full", "interlink:half", "sim:half", "eggheist:full", "history:full"] },
    records: { name: "Records first", look: { background: "night", color: "violet", font: "bold" },
      parts: ["trophies:full", "interlink:half", "sim:half", "eggheist:half", "collection:half", "history:full", "photos:full", "own", "about:full"] },
    words: { name: "About you first", look: { background: "plains", color: "gold", font: "classic" },
      parts: ["about:full", "own", "photos:full", "trophies:full", "collection:half", "eggheist:half", "interlink:half", "sim:half", "history:full"] },
    collection: { name: "Collection first", look: { background: "emblem", color: "blue", font: "calm" },
      parts: ["collection:half", "eggheist:half", "photos:full", "own", "trophies:full", "interlink:half", "sim:half", "history:full", "about:full"] },
  };
  const readyParts = (key) => READY_PAGES[key].parts.map((part) => { const [id, size = ""] = part.split(":"); return { id, size }; });
  function readyPage(page, key, isOwn) {
    if (!READY_PAGES[key]) return page;
    const { look } = READY_PAGES[key];
    const placed = readyParts(key).flatMap(({ id, size }) => (id === "own" ? page.blocks.filter(isOwn)
      : page.blocks.filter((block) => block.id === id).map((block) => ({ ...block, size }))));
    const named = new Set(placed.map((block) => block.id));
    // their own photo stays behind the page
    const background = /^photo:/u.test(page.look.background) ? page.look.background : look.background;
    return { ...page, look: { ...page.look, ...look, background }, blocks: [...placed, ...page.blocks.filter((block) => !named.has(block.id))] };
  }
  // what a new part goes in front of: right after the part that is picked, or before everything that shows
  function newPlace(page, picked, id = "") {
    const blocks = page.blocks.filter((block) => block.id !== id);
    const at = blocks.findIndex((block) => block.id === picked);
    return (at < 0 ? blocks.find((block) => !block.hidden) : blocks[at + 1])?.id || "";
  }
  return { READY_PAGES, readyParts, readyPage, newPlace };
})();
window.AniiProfileEdit = AniiProfileEdit;

// ---- the tabs: one group of choices at a time, always in reach; pressing the open one folds it away
const EDIT_TABS = [["ready", "Ready-made"], ["look", "Look"], ["parts", "Parts"], ["who", "Name and privacy"]];
function drawEditTabs() {
  const { edit } = ownPage;
  const panel = pagePart("panel");
  pagePart("tabs").replaceChildren(...EDIT_TABS.map(([id, label]) => {
    const button = element("button", "pp-tab", label);
    button.type = "button";
    button.dataset.tab = id;
    button.setAttribute("aria-expanded", String(edit.tab === id));
    button.setAttribute("aria-controls", `pp-tab-${id}`);
    button.addEventListener("click", () => { openEditTab(edit.tab === id ? "" : id); pagePart("tabs").querySelector(`[data-tab="${id}"]`).focus(); });
    return button;
  }));
  for (const box of panel.querySelectorAll("[data-tab-box]")) box.hidden = box.dataset.tabBox !== edit.tab;
  panel.dataset.open = edit.tab;
}
function openEditTab(id) {
  if (!ownPage.edit) return;
  ownPage.edit.tab = id;
  drawEditTabs();
  pagePart("panel").scrollTop = 0;
}

// ---- widths as small bars, on the part and in the Parts tab
const WIDTH_NAMES = { third: "A third of the row", half: "Half of the row", wide: "Two thirds of the row", full: "The whole row" };
function widthButtons(block, put) {
  const group = element("span", "pp-widths");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Width");
  for (const size of AniiProfilePage.SIZES) {
    const button = toolButton(`width-${size}`, "", WIDTH_NAMES[size], () => put({ size }, `width-${size}`));
    button.setAttribute("aria-pressed", String(block.size === size));
    button.append(element("i"));
    group.append(button);
  }
  return group;
}

// ---- the part whose tools show
const partsShown = (page) => page.blocks.filter((block) => !block.hidden && (AniiProfilePage.isOwn(block) || !sitePanel(block.id).hidden));
const pickedPart = () => {
  const shown = partsShown(ownPage.edit.page);
  return shown.find((block) => block.id === ownPage.edit.picked) || shown[0] || null;
};
function markPicked() {
  const picked = pickedPart()?.id;
  for (const panel of pageGrid.querySelectorAll(":scope > [data-block]")) panel.classList.toggle("is-picked", panel.dataset.block === picked);
}
function pickPart(id) {
  const { edit } = ownPage;
  if (!edit || edit.peeking || edit.picked === id) return;
  edit.picked = id;
  markPicked();
  drawPartsTab();
}
for (const type of ["pointerdown", "focusin"]) pageGrid.addEventListener(type, (event) => {
  if (!ownPage.edit || ownPage.edit.peeking) return;
  const id = event.target.closest?.("[data-block]")?.dataset.block;
  if (id) pickPart(id);
  const photo = event.target.closest?.(".profile-photo");
  if (photo) for (const figure of photo.parentElement.children) figure.classList.toggle("is-picked", figure === photo);
});
// pressing a photo while editing picks it; it doesn't open
pageGrid.addEventListener("click", (event) => {
  if (ownPage.edit && !ownPage.edit.peeking && event.target.closest(".profile-photo > a")) event.preventDefault();
});

// ---- the Parts tab: the page as a small map, the tools of the picked part, and what can be added
const partName = (block) => {
  const name = element("span", "", block.title || blockTitle(block));
  if (block.title) name.dataset.i18nSkip = "";
  return name;
};
function drawPartsTab() {
  const { edit } = ownPage;
  const shown = partsShown(edit.page);
  const picked = pickedPart();
  const map = pagePart("map");
  map.replaceChildren(...shown.map((block) => {
    const tile = element("div", "pp-tile");
    tile.dataset.part = block.id;
    tile.dataset.size = block.size;
    tile.classList.toggle("is-picked", block === picked);
    const drag = (event) => dragItem(event, {
      node: tile,
      grid: map,
      others: ":scope > [data-part]:not(.is-dragging)",
      scroller: pagePart("panel"),
      drop: (before) => {
        edit.picked = block.id;
        commit(AniiProfilePage.moveBlock(edit.page, block.id, { before: before?.dataset.part || "" }));
      },
    });
    const handle = element("span", "pp-handle", "⠿");
    handle.setAttribute("aria-hidden", "true");
    const name = element("button");
    name.type = "button";
    name.append(partName(block));
    name.setAttribute("aria-pressed", String(block === picked));
    name.addEventListener("click", () => {
      pickPart(block.id);
      map.querySelector(`[data-part="${block.id}"] button`)?.focus({ preventScroll: true });
      blockNode(block).scrollIntoView({ block: "center", behavior: "smooth" });
    });
    // a mouse takes the whole tile, a finger its handle: the rest of it scrolls the choices
    tile.addEventListener("pointerdown", (event) => { if (event.pointerType === "mouse" || event.target === handle) drag(event); });
    tile.append(handle, name);
    return tile;
  }));
  const tools = pagePart("part-tools");
  tools.hidden = !picked;
  if (!picked) return;
  const at = shown.indexOf(picked);
  const again = (tool) => tools.querySelector(`[data-tool="${tool}"]:not(:disabled)`)?.focus({ preventScroll: true });
  const put = (values, tool) => { edit.picked = picked.id; commit(AniiProfilePage.change(edit.page, picked.id, values)); again(tool); };
  const step = (by, tool) => {
    const skip = edit.page.blocks.filter((block) => !shown.includes(block)).map((block) => block.id);
    edit.picked = picked.id;
    commit(AniiProfilePage.moveBlock(edit.page, picked.id, { step: by, skip }));
    again(tool);
  };
  const name = element("strong");
  name.append(partName(picked));
  const row = element("div", "pp-part-row");
  row.append(
    widthButtons(picked, put),
    toolButton("up", "↑", "Move up", () => step(-1, "up"), at === 0),
    toolButton("down", "↓", "Move down", () => step(1, "down"), at === shown.length - 1),
  );
  if (AniiProfilePage.isOwn(picked)) row.append(toolButton("remove", "Remove", "Remove this part", () => commit(AniiProfilePage.removeBlock(edit.page, picked.id))));
  else {
    const height = element("select");
    height.dataset.tool = "height";
    height.setAttribute("aria-label", "Height");
    height.title = "Height";
    for (const [key, text] of Object.entries(PAGE_HEIGHT_NAMES)) {
      const option = element("option", "", text);
      option.value = key;
      option.selected = key === (picked.height || "");
      height.append(option);
    }
    height.addEventListener("change", () => put({ height: height.value }, "height"));
    row.append(height, toolButton("hide", "Hide", "Take this part off your page", () => commit(AniiProfilePage.change(edit.page, picked.id, { hidden: true }))));
  }
  tools.replaceChildren(name, row);
}

// ---- the ready-made pages, each drawn small
function drawReadyTab() {
  const { edit } = ownPage;
  pagePart("ready").replaceChildren(...Object.entries(AniiProfileEdit.READY_PAGES).map(([key, { name, look }]) => {
    const card = element("button", "pp-ready");
    card.type = "button";
    const small = element("span", "pp-ready-page");
    small.setAttribute("aria-hidden", "true");
    const source = contentFile(`assets/profile/backgrounds/${look.background}-small.webp`);
    if (source) small.style.backgroundImage = `url("${source}")`;
    for (const { id, size } of AniiProfileEdit.readyParts(key)) {
      if (id === "own") continue;
      const part = element("i");
      part.dataset.size = size;
      part.dataset.kind = id;
      small.append(part);
    }
    small.dataset.color = look.color;
    card.append(small, element("span", "", name));
    card.addEventListener("click", () => {
      edit.picked = "";
      commit(AniiProfileEdit.readyPage(edit.page, key, AniiProfilePage.isOwn));
    });
    return card;
  }));
}

// everything around the page, after each change of it
function drawEditAround() {
  const editing = Boolean(ownPage.edit) && !ownPage.edit.peeking;
  pagePart("picture-change").hidden = !editing;
  if (!editing) return;
  drawEditTabs();
  drawReadyTab();
  drawPartsTab();
  markPicked();
}
const changePicture = () => pickAniimo((form) => {
  const { page } = ownPage.edit;
  commit({ ...page, look: { ...page.look, picture: form } });
});
pagePart("picture-change").addEventListener("click", changePicture);
pagePart("picture").addEventListener("click", () => { if (ownPage.edit && !ownPage.edit.peeking) changePicture(); });

// ---- Ctrl+Z and Ctrl+Y (Shift+Ctrl+Z), outside the fields: those have their own
document.addEventListener("keydown", (event) => {
  if (!ownPage.edit || ownPage.edit.peeking || event.altKey || !(event.ctrlKey || event.metaKey)) return;
  if (event.target.closest?.("input, textarea, select, dialog")) return;
  const key = event.key.toLowerCase();
  const back = key === "z" && !event.shiftKey;
  if (!back && key !== "y" && key !== "z") return;
  event.preventDefault();
  pagePart(back ? "undo" : "redo").click();
});
