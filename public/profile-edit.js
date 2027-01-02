// game-audit: n/a (no game facts)
// Edit profile: everything around the page while its owner arranges it. The page itself is the editor, drawn as visitors get
// it: a press picks a block, a drag moves it, its edges and corners change its size. Beside it (on a phone under it, as a
// sheet) the choices: the blocks, the style, who may see it, and the picked block.
// profile-page.js draws the page and keeps the draft (ownPage.edit); profile-blocks.js knows what a move does to it.

const AniiProfileEdit = (() => {
  // How far the page has to scroll to bring a block into the strip that is still seen (top to bottom, in px): its middle
  // to the strip's middle, or its top to the strip's top when it is taller than that.
  function scrollFor({ top, height }, strip) {
    const room = strip.bottom - strip.top;
    if (top >= strip.top && top + height <= strip.bottom) return 0;
    return height >= room ? top - strip.top : top + height / 2 - (strip.top + room / 2);
  }
  // the sides a block can be pulled at
  const SIDES = ["n", "e", "s", "w", "ne", "se", "sw", "nw"];
  const gripsOf = (type) => (type === "picture" ? ["e", "w", "se", "sw"] : ["tabs", "share", "line"].includes(type) ? ["e", "w"] : SIDES);
  return { scrollFor, gripsOf };
})();
window.AniiProfileEdit = AniiProfileEdit;

const Blocks = AniiProfileBlocks;
const editPanel = pagePart("panel");
const tabBox = (id) => editPanel.querySelector(`[data-tab-box="${id}"]`);

// ---- what is still seen of the page: under the bar, over the sheet on a phone
const pageScroller = () => (getComputedStyle(document.body).position === "fixed" ? document.body : document.scrollingElement);
const choicesAreSheet = () => matchMedia("(max-width: 820px)").matches;
// The canvas is drawn larger or smaller, and on big screens the whole site is (site-chrome.css): what is measured on the
// screen, in the canvas's own pixels.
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
  let free = false;                               // Alt held down: nothing pulls the block into line
  let frame = 0;
  const scroller = pageScroller();
  const scroll = () => {
    const strip = pageStrip();
    const step = y < strip.top + 20 ? -1 : y > strip.bottom - 40 ? 1 : 0;
    if (step) { scroller.scrollBy({ top: step * 14, behavior: "instant" }); move(x, y, free); }      // the site scrolls smoothly: late for move()
    frame = requestAnimationFrame(scroll);
  };
  const moved = (next) => { if (next.pointerId !== pointer) return; [x, y] = [next.clientX, next.clientY]; free = next.altKey; move(x, y, free); };
  const done = (next) => {
    if (next.pointerId !== undefined && next.pointerId !== pointer) return;
    if (next.type === "pointerup" && (next.clientX !== x || next.clientY !== y)) move(next.clientX, next.clientY, free);
    cancelAnimationFrame(frame);
    for (const [name, listener] of listeners) window.removeEventListener(name, listener);
    end(next.type === "pointerup");
  };
  const listeners = [["pointermove", moved], ["pointerup", done], ["pointercancel", done], ["keydown", (key) => { if (key.key === "Escape") done({ type: "cancel" }); }]];
  for (const [name, listener] of listeners) window.addEventListener(name, listener);
  frame = requestAnimationFrame(scroll);
}

// ---- moving and sizing: all of it on the canvas as it is drawn (ownPage.canvas.shown), so that what the player sees is what
// is kept
const canvasNow = () => Blocks.CANVAS[ownPage.canvas.device];
const partOf = (id) => ownPage.canvas.shown.find((part) => part.items.some((item) => item.id === id));
function shownItem(id) { const part = partOf(id); return part && { part, item: part.items.find((item) => item.id === id) }; }
function onCanvas(x, y) {
  const area = pageRows.getBoundingClientRect();
  const scale = pageZoom();
  return { x: (x - area.left) / scale, y: (y - area.top) / scale };
}
// the parts under each other again, after one of them got higher or lower
function stacked(parts) {
  let top = 0;
  return parts.map((part) => {
    const next = { ...part, top };
    top += Math.max(0, ...part.items.filter((item) => item.h).map((item) => item.y + item.h + canvasNow().gap));
    return next;
  });
}
// the page with the blocks where they stand now. One whose side and width didn't change keeps the ones it had (beside an
// empty block it is drawn wider).
function pageWith(parts) {
  const { page } = ownPage.edit;
  const { device, shown } = ownPage.canvas;
  const kept = new Map(Blocks.itemsOf(page, device).map((item) => [item.id, item]));
  const drawn = new Map(shown.flatMap((part) => part.items).map((item) => [item.id, item]));
  return Blocks.keep(page, device, parts.flatMap((part) => part.items).map((item) => {
    const [was, before] = [kept.get(item.id), drawn.get(item.id)];
    return was && before && before.x === item.x && before.w === item.w ? { ...item, x: was.x, w: was.w } : item;
  }));
}
// where in their blocks the name, the quote and the status show something: id -> [from, to]
function inkNow() {
  const scale = pageZoom();
  const all = new Map();
  for (const node of pageRows.querySelectorAll(':is([data-type="name"], [data-type="quote"], [data-type="social"])[data-back="none"]')) {
    const left = node.getBoundingClientRect().left;
    const words = document.createTreeWalker(node.firstElementChild, NodeFilter.SHOW_TEXT);
    const spans = [];
    while (words.nextNode()) { const range = document.createRange(); range.selectNodeContents(words.currentNode); spans.push(...range.getClientRects()); }
    for (const part of node.querySelectorAll(".pp-status, .pp-link, .pp-title:not([hidden])")) spans.push(part.getBoundingClientRect());
    const seen = spans.filter((span) => span.width);
    if (seen.length) all.set(node.dataset.block, [Math.max(0, (Math.min(...seen.map((span) => span.left)) - left) / scale - 2), (Math.max(...seen.map((span) => span.right)) - left) / scale + 6]);
  }
  return all;
}
function drawGuides({ x, y } = {}) {
  for (const old of pageRows.querySelectorAll(".pp-guide")) old.remove();
  for (const [value, side] of [[x, "left"], [y, "top"]]) {
    if (value === undefined) continue;
    const line = element("i", `pp-guide is-${side}`);
    line.style[side] = `${value}px`;
    pageRows.append(line);
  }
}

function dragBlock(event, id) {
  const before = ownPage.edit.page;
  const { part, item } = shownItem(id);
  const from = onCanvas(event.clientX, event.clientY);
  const by = { x: from.x - item.x, y: from.y - part.top - item.y };
  const fixed = ["tabs", "cover"].includes(Blocks.find(before, id).type);         // always over the tabs
  const landing = element("div", "pp-landing");
  let result = null;
  let tabTimer = 0;
  let over = null;
  const ink = inkNow();
  // the tabs as they stand before anything makes room: they don't slip away from under the block
  const tabsAt = () => [...pageRows.querySelectorAll("[data-nav]:not([hidden])")].map((node) => { const { left, top, right, bottom } = node.getBoundingClientRect(); return { tab: node.dataset.nav, from: onCanvas(left, top), to: onCanvas(right, bottom) }; });
  let tabs = fixed ? [] : tabsAt();
  ownPage.canvas.held = true;
  document.body.classList.add("is-dragging-block");
  followPointer(event, {
    move(x, y, free) {
      // over a tab: it opens, and the block goes along
      const at = onCanvas(x, y);
      const tab = tabs.find(({ from: a, to: b }) => at.x > a.x && at.x < b.x && at.y > a.y && at.y < b.y)?.tab;
      if (tab !== over) {
        clearTimeout(tabTimer);
        over = tab;
        if (tab && tab !== ownPage.tab) tabTimer = setTimeout(() => {
          if (Blocks.find(ownPage.edit.page, id).on !== "all") ownPage.edit.page = Blocks.toTab(ownPage.edit.page, id, tab);
          openTab(tab);
          ownPage.canvas.held = true;
          tabs = tabsAt();
        }, 450);
      }
      const canvas = canvasNow();
      const parts = ownPage.canvas.shown;
      const node = blockNode(id);
      node.classList.add("is-dragging");
      Object.assign(node.style, { left: `${at.x - by.x}px`, top: `${at.y - by.y}px` });
      if (tab) {
        result = null;
        landing.remove();
        drawGuides();
        showPlaces(parts, id);
        return;
      }
      const top = Math.max(0, at.y - by.y);
      const bar = parts.length > 1 && parts[0].items.find((other) => other.id === "tabs");
      const target = parts.length > 1 && !fixed && top > (bar?.h ? bar.y + bar.h / 2 : parts[1].top - 1) ? parts[1] : parts[0];
      const { x: _x, y: _y, ...now } = shownItem(id).item;
      const me = { ...now, on: parts.length > 1 ? target.on : now.on, x: Math.min(canvas.width - now.w, Math.max(0, at.x - by.x)), y: Math.max(0, top - target.top) };
      const pull = free ? { x: 0, y: 0 } : Blocks.snap(me, target.items, canvas, 9);
      const put = { ...me, x: Math.min(canvas.width - me.w, Math.max(0, me.x + pull.x)), y: Math.max(0, me.y + pull.y) };
      result = stacked(parts.map((own) => {
        if (own === target) return { ...own, items: Blocks.drop(own.items, put, canvas.gap, ink) };
        return { ...own, items: Blocks.settle(own.items, (other) => (other.id === id ? 0 : other.h), canvas.gap).filter((other) => other.id !== id) };
      }));
      showPlaces(result, id);
      const own = result.find((one) => one.on === target.on);
      const there = own.items.find((other) => other.id === id);
      Object.assign(landing.style, { left: `${there.x}px`, top: `${own.top + there.y}px`, width: `${there.w}px`, height: `${there.h}px` });
      if (!landing.isConnected) pageRows.append(landing);
      drawGuides(pull.lines && { x: pull.lines.x, y: there.y === put.y && pull.lines.y !== undefined ? own.top + pull.lines.y : undefined });
    },
    end(dropped) {
      clearTimeout(tabTimer);
      document.body.classList.remove("is-dragging-block");
      const next = dropped && result && pageWith(result);
      ownPage.edit.page = before;
      if (next) commit(next, id); else drawEditing();
    },
  });
}

// an edge or a corner pulled: what stands beside the block makes room, what stands under it moves
function resized(id, edge, { x: dx, y: dy }, free) {
  const canvas = canvasNow();
  const { part, item } = shownItem(id);
  const { type } = Blocks.find(ownPage.edit.page, id);
  const me = { ...item };
  const least = type === "picture" ? 70 : canvas.least;
  if (edge.includes("e")) me.w = Math.min(canvas.width - me.x, Math.max(least, me.w + dx));
  if (edge.includes("w")) { const by = Math.min(me.w - least, Math.max(-me.x, dx)); me.x += by; me.w -= by; }
  const tall = /[ns]/u.test(edge) && type !== "picture";
  if (tall && edge.includes("s")) me.h = Math.max(30, me.h + dy);
  if (tall && edge.includes("n")) {
    const over = part.items.filter((other) => other.id !== id && !other.cover && other.h && other.y < item.y && other.x < item.x + item.w && item.x < other.x + other.w);
    const ceiling = item.cover ? 0 : Math.max(0, ...over.map((other) => other.y + other.h + Math.min(canvas.gap, Math.max(0, item.y - other.y - other.h))));
    const by = Math.min(me.h - 30, Math.max(ceiling - me.y, dy));
    me.y += by;
    me.h -= by;
  }
  const pull = free ? { x: 0, y: 0, lines: {} } : Blocks.snap(me, part.items, canvas, 9, tall ? edge : edge.replace(/[ns]/gu, ""));
  if (edge.includes("e")) me.w = Math.min(canvas.width - me.x, me.w + pull.x);
  if (edge.includes("w")) { me.x += pull.x; me.w -= pull.x; }
  if (tall && edge.includes("s")) me.h += pull.y;
  if (tall && edge.includes("n") && pull.y > 0) { me.y += pull.y; me.h -= pull.y; }
  if (tall && !item.cover) me.sized = true;
  if (item.cover) {
    // it covers more or less; what is under it goes along, what stands on it stays
    const on = part.items.filter((other) => !other.cover && other.h && Blocks.onCover(item, other));
    me.h = Math.max(60, me.h, ...on.map((other) => other.y + other.h + 10 - me.y));
    const by = me.y + me.h - item.y - item.h;
    const items = part.items.map((other) => (other === item ? me : !on.includes(other) && other.y >= item.y + item.h - 1 ? { ...other, y: other.y + by } : other));
    return { parts: stacked(ownPage.canvas.shown.map((own) => (own === part ? { ...own, items } : own))), lines: {} };
  }
  const items = Blocks.stretch(part.items, me, canvas);
  const { nodes } = ownPage.canvas;
  for (const other of part.items) if (nodes.has(other.id) && !other.cover) sizeBlock(nodes.get(other.id), items.find((one) => one.id === other.id));
  const high = (one) => nodes.get(one.id)?.offsetHeight || 0;
  // pulled at its top it ends where it ended
  const start = items.map((one) => (one.id !== id ? one : tall && edge.includes("n") ? { ...one, y: item.y + item.h - high(one), h: high(one) } : { ...one, h: item.h }));
  const settled = Blocks.settle(start, high, canvas.gap);
  return { parts: stacked(ownPage.canvas.shown.map((own) => (own === part ? { ...own, items: settled } : own))), lines: { x: pull.lines.x, y: pull.lines.y === undefined ? undefined : part.top + pull.lines.y } };
}
function pullEdge(event, id, edge) {
  const from = onCanvas(event.clientX, event.clientY);
  let result = null;
  ownPage.canvas.held = true;
  document.body.classList.add("is-sizing-block");
  document.body.dataset.edge = edge;
  followPointer(event, {
    move(x, y, free) {
      const at = onCanvas(x, y);
      result = resized(id, edge, { x: at.x - from.x, y: at.y - from.y }, free);
      showPlaces(result.parts);
      drawGuides(result.lines);
    },
    end(dropped) {
      document.body.classList.remove("is-sizing-block");
      if (dropped && result) commit(pageWith(result.parts), id); else drawEditing();
    },
  });
}
// one place up or down, past the next block
function stepBlock(id, by) {
  const { part } = shownItem(id);
  const items = Blocks.step(part.items, id, by, canvasNow().gap);
  if (items === part.items) return;
  commit(pageWith(ownPage.canvas.shown.map((own) => (own === part ? { ...own, items } : own))), id);
  showOnPage(blockNode(id));
}
// the arrow keys: to the side a little, up and down past the next one; with Shift its size
function nudge(id, key, size) {
  const [dx, dy] = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[key];
  const found = shownItem(id);
  if (!found) return;
  if (size) {
    const edge = dx ? "e" : "s";
    if (!AniiProfileEdit.gripsOf(Blocks.find(ownPage.edit.page, id).type).includes(edge)) return;
    const { parts } = resized(id, edge, { x: dx, y: dy }, true);
    commit(pageWith(parts), id);
  } else if (dy) stepBlock(id, Math.sign(dy));
  else {
    const { gap, width } = canvasNow();
    const x = Math.min(width - found.item.w, Math.max(0, found.item.x + dx));
    if (x === found.item.x) return;
    commit(pageWith(ownPage.canvas.shown.map((own) => (own === found.part ? { ...own, items: Blocks.drop(own.items, { ...found.item, x }, gap, inkNow()) } : own))), id);
  }
}

// a press picks a block; with a mouse the whole block can be dragged, with a finger its handle (the rest scrolls)
const FIELDS = "input, textarea, select, label, .pp-photo-tools, .pp-tools button";
pageRows.addEventListener("pointerdown", (event) => {
  if (!ownPage.edit || ownPage.edit.peeking || event.button) return;
  const node = event.target.closest(".pp-block");
  if (!node) return;
  const id = node.dataset.block;
  const grip = event.target.closest(".pp-grip");
  if (grip) { event.preventDefault(); pullEdge(event, id, grip.dataset.edge); return; }
  if (event.target.closest(".pp-handle") && !event.target.closest(".pp-photo-tools")) { event.preventDefault(); dragBlock(event, id); return; }
  if (event.target.closest(FIELDS) || event.pointerType !== "mouse") return;       // the click picks it, a swipe scrolls
  const start = [event.clientX, event.clientY];
  const pull = (next) => {
    if (Math.hypot(next.clientX - start[0], next.clientY - start[1]) < 5) return;
    stop();
    window.getSelection()?.removeAllRanges();
    pickPart(id);
    dragBlock(event, id);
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
  if (node && !event.target.closest(".pp-tools, .pp-grip")) pickPart(node.dataset.block);
  const photo = event.target.closest(".profile-photo");
  if (photo) for (const figure of photo.parentElement.children) figure.classList.toggle("is-picked", figure === photo);
}, true);
// a press beside every block lets go
pageFrame.addEventListener("click", (event) => { if (ownPage.edit?.picked && !ownPage.edit.peeking && !event.target.closest(".pp-block")) openEditTab(choicesAreSheet() ? "" : "parts"); });

// an empty block of the site shows only while it is picked: the page is drawn anew when one is picked or let go
const showsOnlyPicked = (id) => { const block = id && Blocks.find(ownPage.edit.page, id); return Boolean(block && !block.hidden && !Blocks.isOwn(block) && !blockFilled(block)); };
function setPicked(id) {
  const { edit } = ownPage;
  const was = edit.picked;
  if (was === id) return;
  const chose = edit.choosing && edit.choosing !== id;
  if (chose) stopChoosing();
  edit.picked = id;
  if (chose || showsOnlyPicked(was) || showsOnlyPicked(id)) drawPage();
}
function pickPart(id) {
  const { edit } = ownPage;
  if (edit.picked === id && edit.tab === "part") return;
  setPicked(id);
  edit.tab = "part";
  drawEditAround();
  editPanel.scrollTop = 0;
  if (choicesAreSheet()) showOnPage(blockNode(id));                 // the sheet may lie over it now
}
const redrawPage = () => { drawPage(); markPicked(); };

// ---- on the page while editing: the picked block's own tools and what to pull it by
function toolsOf(block) {
  const tools = element("div", "pp-tools");
  const handle = element("span", "pp-handle", "⠿");
  handle.title = "Drag to move";
  handle.setAttribute("aria-hidden", "true");
  tools.append(handle, partName(block),
    toolButton("up", "↑", "Move up", () => stepBlock(block.id, -1)),
    toolButton("down", "↓", "Move down", () => stepBlock(block.id, 1)),
    toolButton("hide", "✕", Blocks.isOwn(block) ? "Remove" : "Hide", () => hideBlock(block)));
  return tools;
}
const gripOf = (edge) => { const grip = element("i", `pp-grip is-${edge}`); grip.dataset.edge = edge; grip.setAttribute("aria-hidden", "true"); return grip; };
function hideBlock(block) {
  setPicked("");
  ownPage.edit.tab = "parts";
  commit(Blocks.isOwn(block) ? Blocks.remove(ownPage.edit.page, block.id) : Blocks.hide(ownPage.edit.page, block.id));
}
function markPicked() {
  const { page, picked } = ownPage.edit;
  for (const node of pageRows.querySelectorAll(".pp-block")) {
    const on = node.dataset.block === picked;
    node.classList.toggle("is-picked", on);
    for (const old of node.querySelectorAll(":scope > :is(.pp-tools, .pp-grip)")) old.remove();
    if (!on) continue;
    const block = Blocks.find(page, picked);
    node.classList.toggle("is-high", parseFloat(node.style.top) < 40);
    node.classList.toggle("is-low", parseFloat(node.style.left) < 200);
    node.append(toolsOf(block), ...AniiProfileEdit.gripsOf(block.type).map(gripOf));
  }
}

// ---- the choices: one group at a time
const EDIT_TABS = [["parts", "Blocks"], ["look", "Style"], ["who", "Privacy"]];
function openEditTab(id) {
  if (!ownPage.edit) return;
  ownPage.edit.tab = id;
  if (id !== "part") setPicked("");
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

const panelButton = (label, action, tool = "") => {
  const button = element("button", "profile-tool-button", label);
  button.type = "button";
  if (tool) button.dataset.tool = tool;
  button.addEventListener("click", action);
  return button;
};
// what few need, folded; it stays open while they are at it
function more(key, ...groups) {
  const box = element("details", "pp-more");
  const { opened } = ownPage.edit;
  box.open = Boolean(opened?.has(key));
  box.addEventListener("toggle", () => { const all = (ownPage.edit.opened ||= new Set()); if (box.open) all.add(key); else all.delete(key); });
  box.append(element("summary", "", "More options"), ...groups);
  return box;
}

// ---- Style: ready-made looks, then background, colour and letters; how the blocks look and stand
// a choice that is left out where nothing is picked
const setLook = (values, tool, id = "") => {
  const { page } = ownPage.edit;
  commit({ ...page, look: Object.fromEntries(Object.entries({ ...page.look, ...values }).filter(([key, value]) => value || key === "cover" || !(key in values))) }, id, tool);
};
function drawLooksTab() {
  const { page } = ownPage.edit;
  const { look } = page;
  const looks = Object.entries(Blocks.LOOKS).map(([key, { name, look: ready }]) => {
    const card = element("button", "pp-ready");
    card.type = "button";
    card.dataset.tool = `look-${key}`;
    const small = smallPlace(element("span", "pp-ready-page"), ready.background);
    Object.assign(small.dataset, { color: ready.color, font: ready.font, back: ready.back, bar: ready.bar, corners: ready.corners });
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
  const group = (title, cards) => { const made = lookGroup(title, ...cards); made.querySelector(".pp-choices").classList.add("is-cards"); return made; };
  const plain = lookChoice("No background", look.background === "plain", "is-word", () => setPage({ background: "plain" }, "back-plain"));
  plain.textContent = "Plain";
  tabBox("look").replaceChildren(group("Looks", looks),
    lookGroup("Background", ...placeChoices(look.background, (id) => setPage({ background: id }, `back-${id}`), "back"), plain),
    lookGroup("Color", ...colorChoices(look.color, (color) => setPage({ color }, `color-${color}`))),
    lookGroup("Letters", ...fontChoices(look.font, (font) => setPage({ font }, `font-${font}`))),
    more("look", segments("Background of the blocks", BACKS, look.back, (back) => setPage({ back }, `behind-${back}`), "behind"),
      segments("Titles of the blocks", BARS, look.bar, (bar) => setPage({ bar }, `bar-${bar}`), "bar"),
      segments("Corners", [["round", "Round"], ["square", "Square"]], look.corners, (corners) => setPage({ corners }, `corners-${corners}`), "corners")),
    group("Start from a layout", ways), panelButton("Start over", () => commit(Blocks.startOver(page), "", "over"), "over"),
    element("p", "pp-tab-note", "Your texts, photos and picture stay. Undo brings the old page back."));
}

// ---- Blocks: new ones, and every one of the page with a switch; its name opens what can be changed about it
const BLOCK_GROUPS = [["you", "About you"], ["scores", "Scores"], ["collection", "Collection"], ["page", "Page"]];
// a new one stands where the player is looking
function whereNew() {
  const { shown } = ownPage.canvas;
  const strip = pageStrip();
  const { y } = onCanvas(0, (strip.top + strip.bottom) / 3);
  const part = shown.at(-1);
  return ownPage.canvas.device === "at" ? { on: Blocks.hasTabs(ownPage.edit.page) ? ownPage.tab : "overview", y: Math.max(0, y - part.top) } : { on: ownPage.tab };
}
function drawPartsTab() {
  const { page, phone } = ownPage.edit;
  const add = [["text", "Text"], ["photo", "Photo"], ["aniimo", "Aniimo"], ["line", "Line"]].map(([type, label]) => {
    const button = panelButton(label, () => addOwnBlock(type));
    button.classList.add("pp-add");
    button.disabled = page.blocks.filter(Blocks.isOwn).length >= Blocks.OWN_MAX || (type === "photo" && !ownPage.overview.photos?.length);
    return button;
  });
  const item = (block) => {
    const row = element("div", "pp-switch");
    const open = element("button", "pp-switch-name");
    open.type = "button";
    open.disabled = Boolean(block.hidden);
    open.append(partName(block));
    if (!block.hidden && !blockFilled(block)) open.append(element("small", "", "Nothing to show yet"));
    open.addEventListener("click", () => { seeBlock(block.id); pickPart(block.id); showOnPage(blockNode(block.id)); });
    const on = element("input");
    on.type = "checkbox";
    on.checked = !block.hidden;
    on.dataset.tool = `show-${block.id}`;
    on.setAttribute("aria-label", block.title || blockTitle(block));
    on.addEventListener("change", () => {
      const next = block.id === "cover" ? Blocks.setCover(page, block.hidden ? page.look.cover || "plains" : "") : block.hidden ? Blocks.show(page, block.id) : Blocks.hide(page, block.id);
      commit(next, "", `show-${block.id}`);
      if (block.hidden) { seeBlock(block.id); showOnPage(blockNode(block.id)); }
    });
    row.append(open, on);
    return row;
  };
  const own = page.blocks.filter(Blocks.isOwn);
  const groups = BLOCK_GROUPS.map(([key, title]) => [title, Blocks.SITE_IDS.filter((id) => Blocks.SITE[id][1] === key).map((id) => Blocks.find(page, id)).filter(Boolean)]);
  const note = element("div", "pp-phone-note");
  if (page.phoneOwn) note.append(element("p", "", "The phone has its own layout. What you move on the computer doesn't change it."), panelButton("Follow the computer layout again", () => commit(Blocks.likeWide(page), "", "like"), "like"));
  else note.append(element("p", "", "The phone follows the computer layout by itself. Move or resize something here and it gets its own."));
  tabBox("parts").replaceChildren(...(phone || choicesAreSheet() ? [note] : []),
    lookGroup("Add", ...add),
    ...[...(own.length ? [["Yours", own]] : []), ...groups].map(([title, blocks]) => {
      const group = lookGroup(title, ...blocks.map(item));
      group.querySelector(".pp-choices").classList.add("is-switches");
      return group;
    }),
    element("p", "pp-tab-note", "Hiding a block only takes it off your page. Who may see your scores, photos and runs is under Privacy."));
}
// the tab a block is on opens
function seeBlock(id) {
  const block = Blocks.find(ownPage.edit.page, id);
  if (block && !block.hidden && block.on !== "all" && Blocks.hasTabs(ownPage.edit.page) && block.on !== ownPage.tab) openTab(block.on);
}
function addOwnBlock(type) {
  const add = (values) => {
    const { edit } = ownPage;
    const made = Blocks.add(edit.page, type, values, whereNew());
    if (!made) return;
    edit.tab = "part";
    commit(made.page, made.id);
    showOnPage(blockNode(made.id));
    if (type === "text") tabBox("part").querySelector("textarea")?.focus({ preventScroll: true });
  };
  if (type === "aniimo") pickAniimo((form) => add({ form }));
  else if (type === "photo") pickPhoto((photo) => add({ photo }));
  else add({});
}

// ---- the picked block: what is in it, then how it looks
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
// a field for something on the page: the page shows it while it is typed
function panelField(title, options) {
  const { put } = options;
  const group = element("label", "pp-field");
  group.append(element("span", "", title), writingField({ label: title, ...options, put: (text) => { put(text); redrawPage(); } }));
  return group;
}
function linkRow(text, index) {
  const row = element("li", "pp-link-row");
  const mark = element("span", "pp-link-mark");
  const note = element("small");
  const show = (value) => {
    const link = AniiProfilePage.linkOf(value);
    mark.replaceChildren(...(link ? [linkIcon(link.site)] : []));
    note.textContent = link || !value.trim() ? "" : "Only Discord, YouTube, Twitch, X and Steam links work here.";
  };
  const field = writingField({ value: text, max: 300, label: "Link", placeholder: "youtube.com/@name", className: "is-link", put: (value) => {
    const { page } = ownPage.edit;
    ownPage.edit.page = { ...page, links: page.links.map((link, at) => (at === index ? value : link)) };
    show(value);
    redrawPage();
  } });
  field.inputMode = "url";
  field.dataset.i18nSkip = "";
  const remove = toolButton("unlink", "✕", "Remove this link", () => { const { page } = ownPage.edit; commit({ ...page, links: page.links.filter((link, at) => at !== index) }, "social"); });
  remove.className = "profile-tool-button";
  show(text);
  row.append(mark, field, remove, note);
  return row;
}
function linkFields(page) {
  const list = element("ul", "pp-link-rows");
  list.append(...(page.links || []).map(linkRow));
  const add = panelButton("Link", () => {
    const { page: now } = ownPage.edit;               // with what was typed since this was drawn
    commit({ ...now, links: [...(now.links || []), ""] }, "social");
    tabBox("part").querySelector("li:last-child input")?.focus();
  });
  add.classList.add("pp-add");
  add.title = "Discord, YouTube, Twitch, X or Steam";
  add.disabled = (page.links || []).length >= AniiProfilePage.LINKS_MAX;
  const group = lookGroup("Links", list, add);
  group.querySelector(".pp-choices").classList.add("is-links");
  return group;
}
const say = (name) => (text) => { ownPage.edit.page = { ...ownPage.edit.page, [name]: text }; };
const wearPicture = (picture) => { const { page } = ownPage.edit; commit({ ...page, look: { ...page.look, picture } }, "picture"); };
// choosing the trophies, or ordering the photos, on the page itself: then the block shows its switches
function choose(id) {
  ownPage.edit.choosing = id;
  if (id === "trophies") chooseTrophies(true);       // profile.js
  drawEditing();
  showOnPage(blockNode(id));
}
function stopChoosing() {
  const { edit } = ownPage;
  if (edit.choosing === "trophies" && trophyCard.draft) { trophyCard.hidden = trophyCard.draft; chooseTrophies(false); }
  edit.choosing = "";
}
const chooseButton = (id, label) => { const on = ownPage.edit.choosing === id; const button = panelButton(on ? "Done" : label, () => { if (on) { stopChoosing(); drawEditing(); } else choose(id); }, "choose"); button.classList.toggle("is-primary", on); return button; };
// what the block says or shows
function contentOf(block, page) {
  const mine = (name) => (text) => { putBlock(block.id, { [name]: text }); };
  const { look } = page;
  switch (block.type) {
    case "quote": return [panelField("Quote", { value: page.headline, max: 80, placeholder: "Write a headline", wraps: true, put: say("headline") }),
      panelField("Line under the headline", { value: page.line, max: 120, placeholder: "One line about you", wraps: true, put: say("line") })];
    case "social": return [panelField("Status", { value: page.status || "", max: 80, placeholder: "What are you up to?", wraps: true, put: say("status") }), linkFields(page)];
    case "about": return [panelField("About me", { value: ownPage.edit.bio, max: 500, lines: true, placeholder: "A little about your Aniimo adventure…", put: (text) => { ownPage.edit.bio = text; } })];
    case "text": return [panelField("Text", { value: block.text || "", max: 1000, lines: true, placeholder: "Write something", put: mine("text") })];
    case "aniimo": return [panelButton(block.form ? "Pick another" : "Pick an Aniimo", () => pickAniimo((form) => commit(Blocks.change(ownPage.edit.page, block.id, { form }), block.id))),
      panelField("Why this Aniimo", { value: block.text || "", max: 300, lines: true, placeholder: "Say why", put: mine("text") })];
    case "photo": {
      const pick = panelButton(block.photo ? "Pick another photo" : "Pick a photo", () => pickPhoto((photo) => commit(Blocks.change(ownPage.edit.page, block.id, { photo }), block.id)));
      pick.disabled = !ownPage.overview.photos?.length;
      return [pick, panelField("Caption", { value: block.text || "", max: 120, placeholder: "Write a caption", put: mine("text") })];
    }
    case "picture": {
      const none = panelButton("None", () => { const { picture, ...rest } = look; commit({ ...page, look: rest }, "picture"); });
      none.disabled = !look.picture;
      // the one worn in the game stays around it until another is picked, or none
      const worn = ownPage.overview.worn?.headFrame;
      const frame = (to, tool) => setLook({ frame: to }, tool, "picture");
      const bare = panelButton("None", () => frame("none", "frame-none"), "frame-none");
      bare.disabled = look.frame === "none" || !(look.frame || worn);
      const game = worn && look.frame ? [panelButton("As in the game", () => frame("", "frame-game"), "frame-game")] : [];
      const pick = panelButton(Number(look.frame) ? "Pick another frame" : "Pick a frame", () => pickFrame(look.frame, (id) => frame(id, "frame-pick")), "frame-pick");
      return [lookGroup("Picture", panelButton(/^\d/u.test(look.picture || "") ? "Pick another Aniimo" : "Pick an Aniimo", () => pickAniimo(wearPicture)),
        panelButton("Pick an avatar", () => pickAvatar(look.picture, wearPicture), "avatar-pick"), none),
        lookGroup("Frame around the picture", pick, ...game, bare)];
    }
    case "cover": {
      const put = (cover) => commit(Blocks.setCover(page, cover), "cover", `cover-${cover}`);
      const card = lookChoice("Profile card", look.cover.startsWith("card:"), "is-word", () => pickCard(look.cover, put));
      card.textContent = "Profile card";
      card.dataset.tool = "cover-card";
      return [lookGroup("Picture", ...placeChoices(look.cover, put, "cover"), card)];
    }
    case "name": return [panelButton("Name and who can see your page", () => openEditTab("who"))];
    case "trophies": return trophyCard.owner ? [chooseButton("trophies", "Choose which trophies show")] : [];
    case "photos": return ownPage.overview.photos?.length ? [chooseButton("photos", "Order and captions")] : [];
    case "numbers": {
      const has = AniiProfileTabs.keyNumbers(overviewSeen(), AniiProfileTabs.NUMBERS.map(([key]) => key));
      const on = new Set(block.pick || has.slice(0, 4).map(([key]) => key));
      const group = lookGroup("Numbers", ...has.map(([key, label]) => {
        const row = element("label", "pp-switch");
        const box = element("input");
        box.type = "checkbox";
        box.checked = on.has(key);
        box.dataset.tool = `number-${key}`;
        box.addEventListener("change", () => {
          if (box.checked) on.add(key); else on.delete(key);
          commit(Blocks.change(page, block.id, { pick: [...on] }), block.id, `number-${key}`);
        });
        row.append(element("span", "", label), box);
        return row;
      }));
      group.querySelector(".pp-choices").classList.add("is-switches");
      return [group];
    }
    default: return [];
  }
}
const SCALES = ["s", "", "l", "xl"];
function drawPartTab() {
  const { page, picked } = ownPage.edit;
  const block = Blocks.find(page, picked);
  if (!block || block.hidden) { tabBox("part").replaceChildren(); return; }
  const put = (name, tool) => (value) => commit(Blocks.change(page, block.id, { [name]: value || undefined }), block.id, `${tool}-${value}`);
  const { look } = page;
  const bare = BARE.has(block.type);
  const head = element("div", "pp-part-head");
  const name = element("strong");
  name.append(partName(block));
  head.append(name, panelButton(Blocks.isOwn(block) ? "Remove" : "Hide", () => hideBlock(block)), panelButton("Done", () => openEditTab(choicesAreSheet() ? "" : "parts")));
  const groups = [head, ...contentOf(block, page)];
  if (!bare && block.type !== "numbers") groups.push(panelField("Title", { value: block.title || "", max: 40, placeholder: Blocks.isOwn(block) ? "" : blockTitle(block), put: (title) => { putBlock(block.id, { title }); } }));
  const item = shownItem(block.id)?.item;
  if (item?.sized) groups.push(panelButton("Fit the height to what's inside", () => commit(Blocks.keep(page, ownPage.canvas.device, [{ ...Blocks.itemsOf(page, ownPage.canvas.device).find((one) => one.id === block.id), sized: undefined }]), block.id), "fit"));
  if (!["line", "cover", "picture"].includes(block.type)) {
    const at = SCALES.indexOf(block.scale || "");
    const size = (by, label, sign) => { const button = toolButton(`scale${by}`, sign, label, () => commit(Blocks.change(page, block.id, { scale: SCALES[at + by] || undefined }), block.id, `scale${by}`), SCALES[at + by] === undefined); button.className = "profile-tool-button pp-letters"; return button; };
    groups.push(lookGroup("Size of the letters", size(-1, "Smaller", "A−"), size(1, "Larger", "A+")));
  }
  const rare = [];
  if (!["line", "cover"].includes(block.type)) {
    (block.type === "picture" ? rare : groups).push(segments("Background", BACKS, block.back || (bare ? "none" : look.back), put("back", "behind"), "behind"));
    if (block.type !== "picture") groups.push(segments("Align", [["left", "Left"], ["center", "Middle"], ["right", "Right"]], block.align || "left", (value) => put("align", "align")(value === "left" ? "" : value), "align"));
    if (!["picture", "tabs", "share"].includes(block.type)) rare.push(lookGroup("Letters", ...fontChoices(block.font || "", put("font", "font"), true)));
    if (!bare && block.type !== "numbers") rare.push(segments("Title", BARS, block.bar || look.bar, put("bar", "bar"), "bar"));
  }
  if (block.type !== "cover") rare.unshift(lookGroup("Color", ...colorChoices(block.color || "", put("color", "color"), true)));
  if (!["tabs", "cover"].includes(block.type) && Blocks.hasTabs(page)) {
    rare.push(segments("Shows on", [["all", "Every tab"], ["overview", "Overview"], ["season", "Season"], ["collection", "Collection"], ["photos", "Photos"]], block.on,
      (on) => { if (on !== block.on) commit(Blocks.toTab(page, block.id, on), block.id, `tab-${on}`); }, "tab"));
  }
  const looked = ["back", "bar", "scale", "align", "font", "color"].filter((key) => block[key]);
  if (looked.length) rare.push(panelButton("Like the rest of the page", () => commit(Blocks.change(page, block.id, Object.fromEntries(looked.map((key) => [key, undefined]))), block.id)));
  if (rare.length) groups.push(more("part", ...rare));
  tabBox("part").replaceChildren(...groups);
  for (const field of tabBox("part").querySelectorAll("textarea")) growField(field);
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
  const phone = Boolean(edit?.phone);
  pagePart("studio").classList.toggle("as-phone", phone && !choicesAreSheet());
  pagePart("phone").setAttribute("aria-pressed", String(phone));
  pagePart("wide").setAttribute("aria-pressed", String(!phone));
  if (!editing) return;
  const picked = edit.picked && Blocks.find(edit.page, edit.picked);
  if (edit.tab === "part" && (!picked || picked.hidden)) Object.assign(edit, { tab: "parts", picked: "" });
  const top = editPanel.scrollTop;
  drawEditTabs();
  ({ look: drawLooksTab, parts: drawPartsTab, part: drawPartTab, who: drawCharacter })[edit.tab]?.();
  editPanel.scrollTop = top;
  markPicked();
}
// the two layouts: the computer's and the phone's
function showLayout(phone) {
  const { edit } = ownPage;
  if (!edit || edit.phone === phone) return;
  edit.phone = phone;
  if (!edit.peeking && !edit.picked) edit.tab = "parts";
  drawEditing();
}
pagePart("phone").addEventListener("click", () => showLayout(true));
pagePart("wide").addEventListener("click", () => showLayout(false));
pagePart("copy").addEventListener("click", () => {
  if (!ownPage.edit) void copyLink(profileOverview.querySelector("[data-profile-share-url]"), profileOverview.querySelector("[data-profile-share-note]"));      // profile.js
});

// ---- Ctrl+Z and Ctrl+Y (Shift+Ctrl+Z), outside the fields: those have their own. Escape lets go of the block, the arrow
// keys move it.
document.addEventListener("keydown", (event) => {
  if (!ownPage.edit || ownPage.edit.peeking || event.altKey || ownPage.canvas?.held || event.target.closest?.("input:not([type=checkbox]), textarea, select, dialog")) return;
  const { picked } = ownPage.edit;
  if (event.key === "Escape" && picked) { openEditTab("parts"); return; }
  if (picked && /^Arrow/u.test(event.key) && !event.ctrlKey && !event.metaKey && !event.target.closest?.(".pp-panel, [role=tablist]")) { event.preventDefault(); nudge(picked, event.key, event.shiftKey); return; }
  if (!(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  const back = key === "z" && !event.shiftKey;
  if (!back && key !== "y" && key !== "z") return;
  event.preventDefault();
  pagePart(back ? "undo" : "redo").click();
});
