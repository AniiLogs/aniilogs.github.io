// game-audit: n/a (no game facts)
// Edit profile: everything around the page while its owner arranges it. The page itself is the editor: a press picks a
// block, a drag moves it, the line between two columns moves their widths. Beside it (on a phone under it, as a sheet)
// the choices: ready-made looks, the page, every block with a switch, and the picked block.
// profile-page.js draws the page and keeps the draft (ownPage.edit); profile-blocks.js knows what a move does to it.

const AniiProfileEdit = (() => {
  // where a drag would put a block down. y, x: the pointer; rows: [{ row, top, bottom, left, right, cover, cols: [{ left, right,
  // blocks: [{ id, top, bottom }] }] }] as they stand; id: the dragged one. The answer is a place for
  // AniiProfileBlocks.put and the line that shows it, or null.
  const EDGE = 14;                 // px: this near to the line between two rows, or to a column's side, it goes there
  const SIDE = 30;
  function placeAt({ x, y }, rows, id, columnsMax = 3) {
    if (!rows.length) return null;
    const middle = (index) => (rows[index].bottom + rows[index + 1].top) / 2;
    const mine = rows.find((row) => row.cols.some((col) => col.blocks.some((block) => block.id === id)));
    const alone = (row) => row === mine && row.cols.length === 1 && row.cols[0].blocks.length === 1;
    for (let index = -1; index < rows.length; index += 1) {
      const line = index < 0 ? rows[0].top - 8 : index === rows.length - 1 ? rows[index].bottom + 8 : middle(index);
      const near = index < 0 ? y < rows[0].top + EDGE / 2 : index === rows.length - 1 ? y > line - EDGE / 2 : Math.abs(y - line) <= EDGE;
      if (!near) continue;
      if ((rows[index] && alone(rows[index])) || (rows[index + 1] && alone(rows[index + 1]))) return null;      // where it stands
      const { left, right } = rows[Math.max(0, index)];
      return { to: { between: [rows[index]?.row ?? -1, rows[index + 1]?.row ?? -1] }, line: { left, top: line, width: right - left } };
    }
    const row = rows.find((item) => y <= item.bottom + EDGE) || rows.at(-1);
    const only = mine === row && row.cols.length === columnsMax && row.cols.some((col) => col.blocks.length === 1 && col.blocks[0].id === id);
    if (row.cols.length < columnsMax || only) {
      const sides = [...row.cols.map((col) => col.left), row.cols.at(-1).right];
      const at = sides.findIndex((side, index) => (index === 0 ? x < side + SIDE : index === sides.length - 1 ? x > side - SIDE : Math.abs(x - side + 8) < SIDE / 2 + 6));
      if (at >= 0 && !alone(row)) {
        const own = row.cols.findIndex((col) => col.blocks.length === 1 && col.blocks[0].id === id);
        if (own >= 0 && (at === own || at === own + 1)) return null;
        const left = at === sides.length - 1 ? sides[at] + 8 : sides[at] - (at ? 10 : 8);
        return { to: { row: row.row, column: at }, line: { left, top: row.top, height: row.bottom - row.top } };
      }
    }
    const col = row.cols.reduce((best, next) => (Math.abs(x - (next.left + next.right) / 2) < Math.abs(x - (best.left + best.right) / 2) ? next : best));
    const others = col.blocks;
    const next = others.find((block) => y < (block.top + block.bottom) / 2);
    const at = next ? others.indexOf(next) : others.length;
    const own = others.findIndex((block) => block.id === id);
    if (own >= 0 && (at === own || at === own + 1)) return null;
    const top = next ? next.top - 8 : others.length ? others.at(-1).bottom + 8 : row.top + 12;
    return { to: { row: row.row, col: row.cols.indexOf(col), before: next?.id || "" }, line: { left: col.left, top, width: col.right - col.left } };
  }
  // Where in its column a block would stand: { align, stand, line }. A block without a card of its own (bare) goes to the
  // left, the middle or the right; one that has the column to itself also to its top, middle or bottom, where the row
  // is taller than the block. place: placeAt's answer, null over the block's own column. Null when there is nothing to choose.
  const third = (share, names) => names[share < 0.33 ? 0 : share > 0.67 ? 2 : 1];
  function spotAt({ x, y }, rows, id, place, { bare, stands = true, height = 0 }) {
    const to = place?.to;
    if (to?.column !== undefined) return null;
    if (to?.between) {
      if (!bare) return null;
      const { left, top, width } = place.line;
      const align = third((x - left) / width, ["left", "center", "right"]);
      return { align, line: { left: left + { left: 0, center: 1, right: 2 }[align] * width / 3, top, width: width / 3 } };
    }
    const row = to ? rows.find((item) => item.row === to.row) : rows.find((item) => item.cols.some((col) => col.blocks.some((block) => block.id === id)));
    const col = to ? row.cols[to.col] : row?.cols.find((item) => item.blocks.some((block) => block.id === id));
    if (!col || (!to && (y < row.top - EDGE || y > row.bottom + EDGE))) return null;
    const [ceiling, floor] = [row.top + (row.pad || 0), row.bottom - (row.pad || 0)];
    const free = stands && col.blocks.every((block) => block.id === id) && floor - ceiling - height > 24;
    if (!bare && !free) return null;
    const width = col.right - col.left;
    const align = bare ? third((x - col.left) / width, ["left", "center", "right"]) : "";
    const stand = free ? third((y - row.top) / (row.bottom - row.top), ["top", "middle", "bottom"]) : "";
    const room = floor - ceiling;
    const tall = Math.min(height, room);
    const line = { left: col.left + (bare ? { left: 0, center: 1, right: 2 }[align] * width / 3 : 0), width: bare ? width / 3 : width };
    if (free) Object.assign(line, { top: ceiling + { top: 0, middle: 0.5, bottom: 1 }[stand] * (room - tall), height: tall });
    else if (to) line.top = place.line.top;
    else { const own = col.blocks.find((block) => block.id === id); Object.assign(line, { top: own.top, height: own.bottom - own.top }); }
    return { ...(align ? { align } : {}), ...(stand ? { stand } : {}), line };
  }
  // How far the page has to scroll to bring a block into the strip that is still seen (top to bottom, in px): its middle
  // to the strip's middle, or its top to the strip's top when it is taller than that.
  function scrollFor({ top, height }, strip) {
    const room = strip.bottom - strip.top;
    if (top >= strip.top && top + height <= strip.bottom) return 0;
    return height >= room ? top - strip.top : top + height / 2 - (strip.top + room / 2);
  }
  // the usual ways to share a row
  const SPLITS = { 2: [[6, 6], [8, 4], [4, 8], [9, 3], [3, 9]], 3: [[4, 4, 4], [3, 6, 3], [6, 3, 3], [3, 3, 6]] };
  return { placeAt, spotAt, scrollFor, SPLITS };
})();
window.AniiProfileEdit = AniiProfileEdit;

const Blocks = AniiProfileBlocks;
const editPanel = pagePart("panel");
const editStudio = pagePart("studio");
const tabBox = (id) => editPanel.querySelector(`[data-tab-box="${id}"]`);

// ---- what is still seen of the page: under the bar, over the sheet on a phone
const pageScroller = () => (getComputedStyle(document.body).position === "fixed" ? document.body : document.scrollingElement);
const choicesAreSheet = () => matchMedia("(max-width: 820px)").matches;
// On big screens the page is drawn larger (site-chrome.css): what is measured on the screen, in the page's own pixels.
const pageZoom = (node = pageRows) => node.currentCSSZoom || 1;
function pageStrip() {
  const seen = window.visualViewport;
  const end = seen ? seen.offsetTop + seen.height : window.innerHeight;
  const bar = Math.max(0, pagePart("edit").getBoundingClientRect().bottom);
  return { top: bar + 40, bottom: (choicesAreSheet() ? Math.min(end, editPanel.getBoundingClientRect().top) : end) - 12 };
}
function showOnPage(node) {
  if (!node) return;
  const step = AniiProfileEdit.scrollFor(node.getBoundingClientRect(), pageStrip());
  if (step) pageScroller().scrollBy({ top: step, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
}

// ---- a drag, with a mouse, a pen or a finger, until it is let go: move(x, y), then end(dropped). Near the edges the page
// scrolls along.
function followPointer(event, { move, end }) {
  const pointer = event.pointerId;
  let [x, y] = [event.clientX, event.clientY];
  let frame = 0;
  const scroller = pageScroller();
  const scroll = () => {
    const strip = pageStrip();
    const step = y < strip.top + 20 ? -1 : y > strip.bottom - 40 ? 1 : 0;
    if (step) { scroller.scrollBy({ top: step * 14, behavior: "instant" }); move(x, y); }      // the site scrolls smoothly: late for move()
    frame = requestAnimationFrame(scroll);
  };
  const moved = (next) => { if (next.pointerId !== pointer) return; [x, y] = [next.clientX, next.clientY]; move(x, y); };
  const done = (next) => {
    if (next.pointerId !== undefined && next.pointerId !== pointer) return;
    if (next.type === "pointerup" && (next.clientX !== x || next.clientY !== y)) move(next.clientX, next.clientY);
    cancelAnimationFrame(frame);
    for (const [name, listener] of listeners) window.removeEventListener(name, listener);
    end(next.type === "pointerup");
  };
  const listeners = [["pointermove", moved], ["pointerup", done], ["pointercancel", done], ["keydown", (key) => { if (key.key === "Escape") done({ type: "cancel" }); }]];
  for (const [name, listener] of listeners) window.addEventListener(name, listener);
  frame = requestAnimationFrame(scroll);
}

// ---- moving a block
const box = (node) => { const { left, top, right, bottom } = node.getBoundingClientRect(); return { left, top, right, bottom }; };
const rowsNow = () => [...pageRows.querySelectorAll(":scope > .pp-row")].map((row) => ({ row: Number(row.dataset.row), ...box(row), pad: parseFloat(getComputedStyle(row).paddingTop) * pageZoom(),
  cols: [...row.querySelectorAll(":scope > .pp-col")].map((col) => ({ ...box(col), blocks: [...col.querySelectorAll(":scope > .pp-block")].map((node) => ({ id: node.dataset.block, ...box(node) })) })) }));
// a new row between two that are seen: on the open tab, or on every tab when both sides are
function betweenRows(page, [over, under]) {
  const tabs = page.rows.findIndex((row, index) => page.blocks.some((block) => block.row === index && block.id === "tabs" && !block.hidden));
  const at = over >= 0 ? over + 1 : Math.max(0, under);
  const all = !Blocks.hasTabs(page) || at <= tabs || (page.rows[over]?.tab === "all" && over > tabs && page.rows[under]?.tab !== ownPage.tab);
  if (all) return { at, tab: page.rows[over]?.tab !== "all" && !Blocks.hasTabs(page) ? page.rows[over]?.tab || "all" : "all" };
  return { at: over === tabs && under >= 0 && page.rows[under].tab === ownPage.tab ? under : at, tab: ownPage.tab };
}
// The block itself under the pointer: a copy of it in the page, so that it looks as it does there.
function liftBlock(id, x, y) {
  const node = blockNode(id);
  const from = node.getBoundingClientRect();
  const copy = node.cloneNode(true);
  const written = node.querySelectorAll("input, textarea");
  copy.querySelectorAll("input, textarea").forEach((field, index) => { field.value = written[index].value; });
  for (const part of [copy, ...copy.querySelectorAll("[data-part], [data-block]")]) { delete part.dataset.part; delete part.dataset.block; }
  copy.querySelector(":scope > .pp-tools")?.remove();
  copy.classList.remove("is-picked");
  const ghost = element("div", "pp-ghost");
  ghost.inert = true;
  ghost.append(copy);
  return { ghost, by: [x - from.left, Math.min(y - from.top, 60)], width: from.width, height: from.height };
}
function dragBlock(event, id) {
  const stands = !choicesAreSheet() && !ownPage.edit.phone;        // under each other there are no sides
  const bare = BARE.has(Blocks.find(ownPage.edit.page, id).type);
  const { ghost, by, width, height } = liftBlock(id, event.clientX, event.clientY);
  const line = element("div", "pp-drop");
  document.body.classList.add("is-dragging-block");
  let place = null;
  let spot = null;
  let tabTimer = 0;
  let over = null;
  const setAt = (node, { left, top, width, height: tall }) => {
    if (node.parentElement !== pageRows) pageRows.append(node);
    const area = pageRows.getBoundingClientRect();
    const scale = pageZoom();
    Object.assign(node.style, { left: `${(left - area.left) / scale}px`, top: `${(top - area.top) / scale}px`, width: width ? `${width / scale}px` : "", height: tall ? `${tall / scale}px` : "" });
  };
  followPointer(event, {
    move(x, y) {
      blockNode(id)?.classList.add("is-dragging");
      setAt(ghost, { left: x - by[0], top: y - by[1], width });
      // over a tab: it opens, to go on there
      const tab = document.elementFromPoint(x, y)?.closest?.("[data-nav]")?.dataset.nav;
      if (tab !== over) {
        clearTimeout(tabTimer);
        over = tab;
        if (tab && tab !== ownPage.tab) tabTimer = setTimeout(() => openTab(tab), 450);
      }
      const rows = rowsNow();
      place = tab ? null : AniiProfileEdit.placeAt({ x, y }, rows, id, stands ? Blocks.COLUMNS_MAX : 0);
      spot = tab ? null : AniiProfileEdit.spotAt({ x, y }, rows, id, place, { bare, stands, height });
      const show = spot?.line || place?.line;
      if (!show) { line.remove(); return; }
      line.classList.toggle("is-upright", Boolean(!spot && show.height));
      line.classList.toggle("is-spot", Boolean(spot && show.height));
      setAt(line, show);
    },
    end(dropped) {
      clearTimeout(tabTimer);
      line.remove();
      ghost.remove();
      document.body.classList.remove("is-dragging-block");
      blockNode(id)?.classList.remove("is-dragging");
      if (!dropped || (!place && !spot)) return;
      const { page } = ownPage.edit;
      const put = place ? Blocks.put(page, id, place.to.between ? betweenRows(page, place.to.between) : place.to) : page;
      const now = Blocks.find(put, id);
      const values = { stand: spot?.stand || (place ? undefined : now.stand), align: spot?.align ? (spot.align === "left" ? undefined : spot.align) : now.align };
      if (put === page && values.stand === now.stand && values.align === now.align) return;
      commit(Blocks.change(put, id, values), id);
    },
  });
}

// a press picks a block; with a mouse the whole block can be dragged, with a finger its handle (the rest scrolls)
const FIELDS = "input, textarea, select, label, .pp-photo-tools, .pp-tools button, .pp-divider, .pp-add-here";
pageRows.addEventListener("pointerdown", (event) => {
  if (!ownPage.edit || ownPage.edit.peeking || event.button) return;
  const node = event.target.closest(".pp-block");
  if (!node) return;
  const id = node.dataset.block;
  const handle = event.target.closest(".pp-handle") && !event.target.closest(".pp-photo-tools");
  if (handle) { event.preventDefault(); pickPart(id); dragBlock(event, id); return; }
  // Text to write in is a block's inside too: the mouse takes the block along, until it is being written in. Then a drag
  // marks words, and takes the block along once it has left the field.
  const field = event.target.closest(".pp-write");
  const writing = field && document.activeElement === field;
  if (!field && event.target.closest(FIELDS)) { if (!event.target.closest(".pp-tools")) pickPart(id); return; }
  if (event.pointerType !== "mouse") { if (field) pickPart(id); return; }       // the click picks it, a swipe scrolls
  const start = [event.clientX, event.clientY];
  const pull = (next) => {
    if (Math.hypot(next.clientX - start[0], next.clientY - start[1]) < 6) return;
    if (writing) {
      const { left, top, right, bottom } = field.getBoundingClientRect();
      if (next.clientX > left - 8 && next.clientX < right + 8 && next.clientY > top - 8 && next.clientY < bottom + 8) return;
    }
    stop();
    if (field) document.activeElement?.blur();
    window.getSelection()?.removeAllRanges();
    pickPart(id);
    dragBlock(next, id);
  };
  const stop = () => { window.removeEventListener("pointermove", pull); window.removeEventListener("pointerup", stop); };
  window.addEventListener("pointermove", pull);
  window.addEventListener("pointerup", stop);
});
pageRows.addEventListener("dragstart", (event) => { if (ownPage.edit && !ownPage.edit.peeking) event.preventDefault(); });
pageRows.addEventListener("click", (event) => {
  if (!ownPage.edit || ownPage.edit.peeking) return;
  if (event.target.closest("a")) event.preventDefault();             // while editing nothing leads away
  const node = event.target.closest(".pp-block");
  if (node && !event.target.closest(".pp-tools")) pickPart(node.dataset.block);
  const photo = event.target.closest(".profile-photo");
  if (photo) for (const figure of photo.parentElement.children) figure.classList.toggle("is-picked", figure === photo);
}, true);
pageRows.addEventListener("focusin", (event) => {
  const id = event.target.closest(".pp-block")?.dataset.block;
  if (id && ownPage.edit && !ownPage.edit.peeking && event.target.matches("input, textarea")) pickPart(id, false);
});
function pickPart(id, open = true) {
  const { edit } = ownPage;
  if (edit.picked === id && edit.tab === "part") return;
  edit.picked = id;
  // on a phone the sheet stays folded while they write
  if (open || !choicesAreSheet()) edit.tab = "part";
  drawEditAround();
  if (open && choicesAreSheet()) showOnPage(blockNode(id));         // the sheet may lie over it now
}

// ---- on the page while editing: the picked block's own tools, the line between columns, a place in an empty column
const toolsOf = (block) => {
  const tools = element("div", "pp-tools");
  const handle = element("span", "pp-handle", "⠿");
  handle.title = "Drag to move";
  handle.setAttribute("aria-hidden", "true");
  const { page } = ownPage.edit;
  const step = (by) => Blocks.step(page, block.id, by, ownPage.tab);
  const act = (next, tool) => {
    commit(next, block.id);
    const node = blockNode(block.id);
    node?.querySelector(`.pp-tools [data-tool="${tool}"]:not(:disabled)`)?.focus({ preventScroll: true });
    showOnPage(node);
  };
  tools.append(handle, partName(block),
    toolButton("up", "↑", "Move up", () => act(step(-1), "up"), step(-1) === page),
    toolButton("down", "↓", "Move down", () => act(step(1), "down"), step(1) === page),
    toolButton("hide", "✕", Blocks.isOwn(block) ? "Remove" : "Hide", () => hideBlock(block)));
  return tools;
};
// a hidden block goes back to where it stood
const rememberPlace = (id) => { (ownPage.edit.places ||= new Map()).set(id, Blocks.placeOf(ownPage.edit.page, id)); };
const hideBlock = (block) => { rememberPlace(block.id); ownPage.edit.tab = "parts"; ownPage.edit.picked = ""; commit(Blocks.hide(ownPage.edit.page, block.id)); };
function dressColumn(column, page, row, col, count) {
  if (!count) {
    const add = element("button", "pp-add-here", "+ Put a block here");
    add.type = "button";
    add.addEventListener("click", () => { ownPage.edit.into = { row, col }; ownPage.edit.picked = ""; openEditTab("parts"); });
    column.append(add);
  }
  if (!col) return;
  const line = element("button", "pp-divider");
  line.type = "button";
  line.title = "Drag to change the widths";
  line.setAttribute("aria-label", "Column widths");
  const set = (widths) => commit(Blocks.changeRow(ownPage.edit.page, row, { widths }));
  line.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const { widths } = ownPage.edit.page.rows[row];
    set(Blocks.split(widths, col - 1, widths[col - 1] + by));
    pageRows.querySelector(`[data-row="${row}"] [data-col="${col}"] > .pp-divider`)?.focus({ preventScroll: true });
  });
  line.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    event.preventDefault();
    event.stopPropagation();
    const node = column.parentElement;
    const { widths } = page.rows[row];
    const area = node.getBoundingClientRect();
    const start = area.left + (area.width * widths.slice(0, col - 1).reduce((sum, width) => sum + width, 0)) / Blocks.COLUMNS;
    let next = widths;
    node.classList.add("is-sizing");
    followPointer(event, {
      move(x) {
        next = Blocks.split(widths, col - 1, ((x - start) / area.width) * Blocks.COLUMNS);
        node.style.setProperty("--cols", next.map((width) => `minmax(0, ${width}fr)`).join(" "));
      },
      end(dropped) {
        node.classList.remove("is-sizing");
        if (dropped && String(next) !== String(widths)) set(next); else node.style.setProperty("--cols", widths.map((width) => `minmax(0, ${width}fr)`).join(" "));
      },
    });
  });
  column.append(line);
}
function markPicked() {
  const { page, picked } = ownPage.edit;
  for (const node of pageRows.querySelectorAll(".pp-block")) {
    const on = node.dataset.block === picked;
    node.classList.toggle("is-picked", on);
    node.querySelector(":scope > .pp-tools")?.remove();
    if (on) node.append(toolsOf(Blocks.find(page, picked)));
  }
}

// ---- the choices: one group at a time
const EDIT_TABS = [["look", "Looks"], ["page", "Page"], ["parts", "Blocks"], ["who", "Privacy"]];
function openEditTab(id) {
  if (!ownPage.edit) return;
  ownPage.edit.tab = id;
  if (id !== "part") ownPage.edit.picked = "";
  drawEditAround();
  editPanel.scrollTop = 0;
}
function drawEditTabs() {
  const { edit } = ownPage;
  pagePart("tabs").replaceChildren(...EDIT_TABS.map(([id, label]) => {
    const button = element("button", "pp-tab", label);
    button.type = "button";
    button.dataset.tab = id;
    button.setAttribute("aria-expanded", String(edit.tab === id));
    button.setAttribute("aria-controls", `pp-tab-${id}`);
    // on a phone a second press folds the sheet away
    button.addEventListener("click", () => { openEditTab(edit.tab === id && choicesAreSheet() ? "" : id); pagePart("tabs").querySelector(`[data-tab="${id}"]`).focus(); });
    return button;
  }));
  for (const item of editPanel.querySelectorAll("[data-tab-box]")) item.hidden = item.dataset.tabBox !== edit.tab;
  editPanel.dataset.open = edit.tab;
}
function lookGroup(title, ...nodes) {
  const group = element("section", "pp-edit-group");
  const row = element("div", "pp-choices");
  row.append(...nodes);
  group.append(element("h3", "", title), row);
  return group;
}
function lookChoice(label, on, className, action) {
  const button = element("button", `pp-choice ${className}`);
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-pressed", String(on));
  button.addEventListener("click", action);
  return button;
}
// a row of words to pick one from: [value, label]
function segments(title, options, value, put, tool) {
  const group = lookGroup(title, ...options.map(([key, label]) => {
    const button = lookChoice(label, key === value, "is-segment", () => put(key));
    button.textContent = label;
    button.dataset.tool = `${tool}-${key}`;
    return button;
  }));
  group.querySelector(".pp-choices").classList.add("is-segments");
  return group;
}
const colorChoices = (value, put, own = false) => [...(own ? [["", "The page's color"]] : []), ...PAGE_COLORS].map(([id, label]) => {
  const choice = lookChoice(label, value === id, id ? "is-color" : "is-color is-own", () => put(id));
  choice.dataset.color = id;
  choice.dataset.tool = `color-${id}`;
  return choice;
});
const fontChoices = (value, put, own = false) => [...(own ? [["", "Page"]] : []), ...PAGE_FONTS].map(([id, label]) => {
  const choice = lookChoice(label, value === id, "is-font", () => put(id));
  if (id) choice.dataset.font = id;
  choice.dataset.tool = `font-${id}`;
  choice.textContent = label;
  return choice;
});
const BACKS = [["solid", "Solid"], ["glass", "See-through"], ["none", "None"]];
const BARS = [["bar", "Bar"], ["plain", "Words"], ["none", "None"]];
const smallPlace = (node, id) => {
  node.dataset.background = id;
  const source = ["color", "plain"].includes(id) ? "" : contentFile(`assets/profile/backgrounds/${id}-small.webp`);
  if (source) node.style.backgroundImage = `url("${source}")`;
  return node;
};
const setPage = (values, tool) => { const { page } = ownPage.edit; commit({ ...page, look: { ...page.look, ...values } }, "", tool); };
function placeChoices(value, put, tool) {
  const photo = value.startsWith("photo:");
  const places = [...PAGE_BACKGROUNDS, ["color", "Your color"]].map(([id, label]) => {
    const choice = smallPlace(lookChoice(label, value === id, "is-place", () => put(id)), id);
    choice.dataset.tool = `${tool}-${id}`;
    return choice;
  });
  const own = lookChoice("One of your photos", photo, "is-word", () => pickPhoto((id) => put(`photo:${id}`)));
  own.textContent = "Photo";
  own.disabled = !ownPage.overview.photos?.length;
  if (own.disabled) own.title = "Photos come from the aLogs app. You have none on your profile yet.";
  return [...places, own];
}

// ---- Looks: ready-made ones, how the blocks stand, and back to the start
function drawLooksTab() {
  const { page } = ownPage.edit;
  const looks = Object.entries(Blocks.LOOKS).map(([key, { name, look }]) => {
    const card = element("button", "pp-ready");
    card.type = "button";
    card.dataset.tool = `look-${key}`;
    const small = smallPlace(element("span", "pp-ready-page"), look.background);
    Object.assign(small.dataset, { color: look.color, font: look.font, back: look.back, bar: look.bar, corners: look.corners });
    small.setAttribute("aria-hidden", "true");
    small.append(element("b", "", "Aa"), element("i"), element("i"));
    card.append(small, element("span", "", name));
    card.addEventListener("click", () => commit(Blocks.dress(page, key), "", `look-${key}`));
    return card;
  });
  const ways = Object.entries(Blocks.ARRANGEMENTS).map(([key, { name, rows }]) => {
    const card = element("button", "pp-ready");
    card.type = "button";
    card.dataset.tool = `way-${key}`;
    const small = element("span", "pp-ready-page is-way");
    small.setAttribute("aria-hidden", "true");
    small.append(...rows.slice(0, 5).map(([, widths, cols, values]) => {
      const row = element("span", values?.cover ? "is-cover" : "");
      row.style.gridTemplateColumns = widths.map((width) => `${width}fr`).join(" ");
      row.append(...cols.map((ids) => { const col = element("i"); col.style.setProperty("--tall", Math.min(4, ids.length)); return col; }));
      return row;
    }));
    card.append(small, element("span", "", name));
    card.addEventListener("click", () => { commit(Blocks.arrange(page, key), "", `way-${key}`); pageScroller().scrollTo({ top: 0, behavior: "instant" }); });
    return card;
  });
  const over = element("button", "profile-tool-button", "Start over");
  over.type = "button";
  over.dataset.tool = "over";
  over.addEventListener("click", () => commit(Blocks.startOver(page), "", "over"));
  const group = (title, cards) => { const made = lookGroup(title, ...cards); made.querySelector(".pp-choices").classList.add("is-cards"); return made; };
  tabBox("look").replaceChildren(group("Looks", looks), group("Where things stand", ways), over,
    element("p", "pp-tab-note", "Your texts, photos and picture stay. Undo brings the old page back."));
}

// ---- Page: background, cover, colour, letters, and what every block stands on
function drawPageTab() {
  const { page } = ownPage.edit;
  const { look } = page;
  const plain = lookChoice("No background", look.background === "plain", "is-word", () => setPage({ background: "plain" }, "back-plain"));
  plain.textContent = "Plain";
  const coverRow = page.rows.findIndex((row) => row.cover);
  const cover = coverRow < 0 ? [] : [lookGroup("Cover", (() => {
    const none = lookChoice("No picture: the background shows", !look.cover, "is-word", () => setPage({ cover: "" }, "cover-"));
    none.textContent = "None";
    none.dataset.tool = "cover-";
    return none;
  })(), ...placeChoices(look.cover, (id) => setPage({ cover: id }, `cover-${id}`), "cover")), ...coverSize(page, coverRow)];
  const picture = element("button", "profile-tool-button", look.picture ? "Pick another Aniimo" : "Pick an Aniimo");
  picture.type = "button";
  picture.addEventListener("click", changePicture);
  const noPicture = element("button", "profile-tool-button", "None");
  noPicture.type = "button";
  noPicture.disabled = !look.picture;
  noPicture.addEventListener("click", () => { const { picture: gone, ...rest } = look; commit({ ...page, look: rest }); });
  tabBox("page").replaceChildren(
    lookGroup("Background", ...placeChoices(look.background, (id) => setPage({ background: id }, `back-${id}`), "back"), plain), ...cover,
    lookGroup("Color", ...colorChoices(look.color, (color) => setPage({ color }, `color-${color}`))),
    lookGroup("Letters", ...fontChoices(look.font, (font) => setPage({ font }, `font-${font}`))),
    segments("Behind the blocks", BACKS, look.back, (back) => setPage({ back }, `behind-${back}`), "behind"),
    segments("Title bars", BARS, look.bar, (bar) => setPage({ bar }, `bar-${bar}`), "bar"),
    segments("Corners", [["round", "Round"], ["square", "Square"]], look.corners, (corners) => setPage({ corners }, `corners-${corners}`), "corners"),
    lookGroup("Picture", picture, noPicture), frameChoice(look),
    segments("Players online, under your page", [["", "Show"], ["none", "Hide"]], look.side || "", (side) => setLook({ side }, `side-${side}`), "side"));
}
// a choice that is left out where nothing is picked
const setLook = (values, tool, id = "") => {
  const { page } = ownPage.edit;
  commit({ ...page, look: Object.fromEntries(Object.entries({ ...page.look, ...values }).filter(([key, value]) => value || !(key in values))) }, id, tool);
};
// the frame around the picture is the one worn in the game (profile-worn.js); here it can only be left out
const frameChoice = (look, id = "") => segments("Frame around the picture", [["", "As in the game"], ["none", "None"]], look.frame || "", (frame) => setLook({ frame }, `frame-${frame}`, id), "frame");
const setRow = (index, values, tool, id = "") => commit(Blocks.changeRow(ownPage.edit.page, index, values), id, tool);
const coverSize = (page, index, id = "") => [
  segments("Height of the cover", [["low", "Low"], ["", "Medium"], ["tall", "Tall"]], page.rows[index].tall || "", (tall) => setRow(index, { tall: tall || undefined }, `tall-${tall}`, id), "tall"),
  segments("On the cover", [["top", "Top"], ["middle", "Middle"], ["", "Bottom"]], page.rows[index].place || "", (place) => setRow(index, { place: place || undefined }, `place-${place}`, id), "place"),
];

// ---- Blocks: every one with a switch, and new ones
const BLOCK_GROUPS = [["you", "About you"], ["scores", "Scores"], ["collection", "Collection"], ["page", "Page"]];
const whereNew = () => ({ tab: ownPage.tab });
function bringBack(page, id) {
  const { edit } = ownPage;
  const { into } = edit;
  edit.into = null;
  const row = into && page.rows[into.row];
  return row && into.col < row.widths.length ? Blocks.put(page, id, { ...into, before: "" })
    : edit.places?.has(id) ? Blocks.back(page, id, edit.places.get(id)) : Blocks.show(page, id, whereNew());
}
function drawPartsTab() {
  const { page } = ownPage.edit;
  const add = [["text", "Text"], ["aniimo", "Aniimo"], ["photo", "Photo"], ["line", "Line"]].map(([type, label]) => {
    const button = element("button", "profile-tool-button pp-add", label);
    button.type = "button";
    button.disabled = page.blocks.filter(Blocks.isOwn).length >= Blocks.OWN_MAX || (type === "photo" && !ownPage.overview.photos?.length);
    button.addEventListener("click", () => addOwnBlock(type));
    return button;
  });
  const item = (block) => {
    const row = element("label", "pp-switch");
    const on = element("input");
    on.type = "checkbox";
    on.checked = !block.hidden;
    on.dataset.tool = `show-${block.id}`;
    on.addEventListener("change", () => {
      if (!block.hidden) rememberPlace(block.id);
      const next = block.hidden ? bringBack(page, block.id) : Blocks.hide(page, block.id);
      commit(next, "", `show-${block.id}`);
      const node = blockNode(block.id);
      if (!node && !Blocks.find(ownPage.edit.page, block.id)?.hidden) openTab(ownPage.edit.page.rows[Blocks.find(ownPage.edit.page, block.id).row].tab);
      showOnPage(blockNode(block.id));
    });
    row.append(on, partName(block));
    return row;
  };
  const own = page.blocks.filter(Blocks.isOwn);
  const groups = BLOCK_GROUPS.map(([key, title]) => [title, Blocks.SITE_IDS.filter((id) => Blocks.SITE[id][1] === key).map((id) => Blocks.find(page, id)).filter(Boolean)]);
  tabBox("parts").replaceChildren(
    ...(ownPage.edit.into ? [element("p", "pp-tab-note is-now", "Pick what goes into the empty column.")] : []),
    lookGroup("New", ...add),
    ...[...(own.length ? [["Yours", own]] : []), ...groups].map(([title, blocks]) => {
      const group = lookGroup(title, ...blocks.map(item));
      group.querySelector(".pp-choices").classList.add("is-switches");
      return group;
    }),
    element("p", "pp-tab-note", "Hiding a block only takes it off your page. Who may see your scores, photos and runs is under Privacy."));
}
function addOwnBlock(type) {
  const add = (values) => {
    const { edit } = ownPage;
    const { into } = edit;
    const made = Blocks.add(edit.page, type, values, whereNew());
    if (!made) return;
    edit.into = null;
    edit.tab = "part";
    commit(into ? Blocks.put(made.page, made.id, { ...into, before: "" }) : made.page, made.id);
    const node = blockNode(made.id);
    showOnPage(node);
    if (type === "text") node?.querySelector("textarea")?.focus({ preventScroll: true });
  };
  if (type === "aniimo") pickAniimo((form) => add({ form }));
  else if (type === "photo") pickPhoto((photo) => add({ photo }));
  else add({});
}

// ---- the picked block
// a text without a title goes by its first words
const partName = (block) => {
  const own = block.title || (block.type === "text" ? firstWords(block.text) : "");
  const name = element("span", "pp-part-name", own || (block.id === "facts" ? "Level and server" : blockTitle(block)));      // "About" beside "About me" says too little
  if (own) name.dataset.i18nSkip = "";
  return name;
};
function firstWords(text, most = 24) {
  const line = String(text || "").replace(/\s+/gu, " ").trim();
  const letters = [...line];
  return letters.length <= most ? line : `${letters.slice(0, most).join("").trim()}…`;
}
function drawPartTab() {
  const { page, picked } = ownPage.edit;
  const block = Blocks.find(page, picked);
  if (!block || block.hidden) { tabBox("part").replaceChildren(); return; }
  const put = (name, tool) => (value) => commit(Blocks.change(page, block.id, { [name]: value || undefined }), block.id, `${tool}-${value}`);
  const { look } = page;
  const bare = BARE.has(block.type);
  const row = page.rows[block.row];
  const head = element("div", "pp-part-head");
  const hide = element("button", "profile-tool-button", Blocks.isOwn(block) ? "Remove" : "Hide");
  hide.type = "button";
  hide.addEventListener("click", () => hideBlock(block));
  const done = element("button", "profile-tool-button", "Done");
  done.type = "button";
  done.addEventListener("click", () => openEditTab(choicesAreSheet() ? "" : "look"));
  const name = element("strong");
  name.append(partName(block));
  head.append(name, hide, done);
  const groups = [];
  if (block.type === "numbers") {
    const has = AniiProfileTabs.keyNumbers(overviewSeen(), AniiProfileTabs.NUMBERS.map(([key]) => key));
    const on = new Set(block.pick || has.slice(0, 4).map(([key]) => key));
    const group = lookGroup("Numbers", ...has.map(([key, label]) => {
      const item = element("label", "pp-switch");
      const box = element("input");
      box.type = "checkbox";
      box.checked = on.has(key);
      box.dataset.tool = `number-${key}`;
      box.addEventListener("change", () => {
        if (box.checked) on.add(key); else on.delete(key);
        commit(Blocks.change(page, block.id, { pick: [...on] }), block.id, `number-${key}`);
      });
      item.append(box, element("span", "", label));
      return item;
    }));
    group.querySelector(".pp-choices").classList.add("is-switches");
    groups.push(group);
  }
  if (block.type === "picture") {
    const pick = element("button", "profile-tool-button", "Pick an Aniimo");
    pick.type = "button";
    pick.addEventListener("click", changePicture);
    groups.push(lookGroup("Picture", pick), frameChoice(look, block.id));
  }
  if (block.type !== "line") {
    groups.push(segments("Behind it", BACKS, block.back || (bare ? "none" : look.back), put("back", "behind"), "behind"));
    if (!bare && block.type !== "numbers") groups.push(segments("Title", BARS, block.bar || look.bar, put("bar", "bar"), "bar"));
    groups.push(segments("Size", [["s", "S"], ["", "M"], ["l", "L"], ["xl", "XL"]], block.scale || "", put("scale", "scale"), "scale"),
      segments("Align", [["left", "Left"], ["center", "Middle"], ["right", "Right"]], block.align || "left", put("align", "align"), "align"));
    if (Blocks.alone(page, block) && (row.cover || row.widths.length > 1)) {
      groups.push(segments("Up or down", [["top", "Top"], ["middle", "Middle"], ["bottom", "Bottom"]], block.stand || (row.cover ? row.place || "bottom" : "top"), put("stand", "stand"), "stand"));
    }
    if (!["picture", "tabs", "share"].includes(block.type)) groups.push(lookGroup("Letters", ...fontChoices(block.font || "", put("font", "font"), true)));
  }
  groups.push(lookGroup("Color", ...colorChoices(block.color || "", put("color", "color"), true)));
  if (["trophies", "interlink", "sim", "eggheist", "history", "collection", "photos", "about"].includes(block.type)) {
    groups.push(segments("Height", [["", "All"], ["short", "Short"], ["medium", "Medium"], ["tall", "Tall"]], block.height || "", put("height", "height"), "height"));
  }
  // where it is: its tab and its row's columns
  if (block.type !== "tabs" && !row.cover && Blocks.hasTabs(page)) {
    groups.push(segments("Shows on", [["all", "Every tab"], ["overview", "Overview"], ["season", "Season"], ["collection", "Collection"], ["photos", "Photos"]], row.tab,
      (tab) => { if (tab !== row.tab) commit(Blocks.toTab(page, block.id, tab), block.id, `tab-${tab}`); }, "tab"));
  }
  groups.push(segments("Columns of this row", [["1", "1"], ["2", "2"], ["3", "3"]], String(row.widths.length), (count) => commit(Blocks.setColumns(page, block.row, Number(count)), block.id, `columns-${count}`), "columns"));
  if (row.widths.length > 1) {
    const widths = lookGroup("Widths", ...AniiProfileEdit.SPLITS[row.widths.length].map((split) => {
      const button = lookChoice(split.map((width) => `${width}/12`).join(" · "), String(split) === String(row.widths), "is-split", () => setRow(block.row, { widths: split }, `split-${split.join("-")}`, block.id));
      button.dataset.tool = `split-${split.join("-")}`;
      button.style.gridTemplateColumns = split.map((width) => `${width}fr`).join(" ");
      button.append(...split.map(() => element("i")));
      return button;
    }));
    groups.push(widths);
  }
  if (row.cover) groups.push(...coverSize(page, block.row, block.id));
  const looked = ["back", "bar", "scale", "align", "font", "color", "height"].filter((key) => block[key]);
  if (looked.length) {
    const reset = element("button", "profile-tool-button", "Like the rest of the page");
    reset.type = "button";
    reset.addEventListener("click", () => commit(Blocks.change(page, block.id, Object.fromEntries(looked.map((key) => [key, undefined]))), block.id));
    groups.push(reset);
  }
  tabBox("part").replaceChildren(head, ...groups);
}

function drawCharacter() {
  const characters = (ownPage.overview.characters || []).filter((character) => character.gameUid);
  if (characters.length < 2) { pagePart("character").replaceChildren(); return; }
  const select = element("select", "pp-main-character");
  select.setAttribute("aria-label", "Main character");
  for (const character of characters) {
    const option = playerText("option", "", character.name || `UID ${character.gameUid}`);
    option.value = character.gameUid;
    option.selected = character.gameUid === ownPage.edit.main;
    select.append(option);
  }
  select.addEventListener("change", () => { ownPage.edit.main = select.value; });
  pagePart("character").replaceChildren(lookGroup("Main character", select));
}

// everything around the page, after each change of it
function drawEditAround() {
  const { edit } = ownPage;
  const editing = Boolean(edit) && !edit.peeking;
  editPanel.hidden = !editing;
  pagePart("picture-change").hidden = !editing;
  const phone = Boolean(edit?.phone);
  editStudio.classList.toggle("as-phone", phone);
  pagePart("phone").setAttribute("aria-pressed", String(phone));
  pagePart("phone").textContent = phone ? "Computer" : "Phone";
  if (!editing) return;
  if (edit.tab === "part" && (!edit.picked || Blocks.find(edit.page, edit.picked)?.hidden !== undefined || !Blocks.find(edit.page, edit.picked))) Object.assign(edit, { tab: "parts", picked: "" });
  if (edit.tab !== "parts") edit.into = null;
  const top = editPanel.scrollTop;
  drawEditTabs();
  ({ look: drawLooksTab, page: drawPageTab, parts: drawPartsTab, part: drawPartTab, who: drawCharacter })[edit.tab]?.();
  editPanel.scrollTop = top;
  markPicked();
}
const changePicture = () => pickAniimo((form) => setPage({ picture: form }));
pagePart("picture-change").addEventListener("click", changePicture);
// the page as it stands on a phone, or on a computer again
pagePart("phone").addEventListener("click", () => { ownPage.edit.phone = !ownPage.edit.phone; drawEditing(); });
pagePart("copy").addEventListener("click", () => {
  if (!ownPage.edit) void copyLink(profileOverview.querySelector("[data-profile-share-url]"), profileOverview.querySelector("[data-profile-share-note]"));      // profile.js
});

// ---- Ctrl+Z and Ctrl+Y (Shift+Ctrl+Z), outside the fields: those have their own. Escape lets go of the block.
document.addEventListener("keydown", (event) => {
  if (!ownPage.edit || ownPage.edit.peeking || event.altKey || event.target.closest?.("input:not([type=checkbox]), textarea, select, dialog")) return;
  if (event.key === "Escape" && ownPage.edit.picked) { openEditTab("look"); return; }
  if (!(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  const back = key === "z" && !event.shiftKey;
  if (!back && key !== "y" && key !== "z") return;
  event.preventDefault();
  pagePart(back ? "undo" : "redo").click();
});
