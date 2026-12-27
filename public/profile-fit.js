// game-audit: n/a (no game facts)
// The parts of a player's page close up: a short part beside a long one doesn't leave a hole under itself, the next one
// goes there. The player's order says what comes first; which column a part goes to is what ends most level.

const AniiProfileFit = (() => {
  const COLUMNS = 6;
  const ROW = 2;                 // px: a part takes as many of these thin rows as it is high
  const STRETCH = 240;           // px: up to this much, the last part of a column grows to end level with its neighbours
  const TRIED = 7;               // a longer group of parts isn't tried in every way
  const rowsOf = (height, gap) => Math.ceil((height + gap) / ROW);
  const deepest = (low, column, span) => Math.max(...low.slice(column, column + span));
  // The columns for one group (the parts between two that take the whole row): of all ways to put them, the one that
  // ends highest, then the one with the least left open; the first part stays at the left.
  // Where a part may start. One with a side of its own (`column`) keeps it, or the nearest its width has on this screen.
  const places = (span) => (span === 1 ? [0, 1, 2, 3, 4, 5] : span === 2 ? [0, 2, 4] : span === 3 ? [0, 3] : [...new Set([0, COLUMNS - span])]);
  const placesOf = ({ span, column }) => (Number.isInteger(column)
    ? [places(span).reduce((best, at) => (Math.abs(at - column) < Math.abs(best - column) ? at : best))] : places(span));
  function columnsFor(group, gap) {
    const anySide = group.every(({ column }) => !Number.isInteger(column));
    if (group.length > TRIED) {
      const low = Array(COLUMNS).fill(0);
      return group.map((part) => {
        const { span, height } = part;
        const column = placesOf(part).reduce((best, at) => (deepest(low, at, span) < deepest(low, best, span) ? at : best));
        low.fill(deepest(low, column, span) + rowsOf(height, gap), column, column + span);
        return column;
      });
    }
    let best = null;
    const attempt = (index, low, columns) => {
      if (index === group.length) {
        const end = Math.max(...low);
        const open = low.reduce((sum, here) => sum + (end - here) ** 2, 0);
        if (!best || end < best.end || (end === best.end && open < best.open)) best = { end, open, columns };
        return;
      }
      const { span, height } = group[index];
      for (const column of index || !anySide ? placesOf(group[index]) : [0]) {
        const next = [...low];
        next.fill(deepest(low, column, span) + rowsOf(height, gap), column, column + span);
        if (!best || Math.max(...next) <= best.end) attempt(index + 1, next, [...columns, column]);
      }
    };
    attempt(0, Array(COLUMNS).fill(0), []);
    return best.columns;
  }
  // parts: { span (columns), height, column (its own side, or none) } in the player's order; gap: px between two parts under each other. Each part's
  // column, first row and rows, and whether it grows to the edge under it. kept: the columns to stay with.
  function pack(parts, gap, kept = null) {
    const columns = [];
    let group = [];
    const close = () => { if (group.length) columns.push(...columnsFor(group, gap)); group = []; };
    if (!kept) for (const part of parts) {
      if (part.span < COLUMNS) group.push(part);
      else { close(); columns.push(0); }
    }
    close();
    const low = Array(COLUMNS).fill(0);                    // how far down each column is taken
    const last = Array(COLUMNS).fill(-1);                  // the part at its end
    const placed = [];
    const level = (from, span, to) => {                    // the last parts over a line at "to" grow to it
      for (const index of new Set(last.slice(from, from + span))) {
        const part = placed[index];
        const missing = part ? to - (part.top + part.rows) : 0;
        if (missing <= 0 || missing * ROW > STRETCH) continue;
        // only when nothing else is under it
        if (last.slice(part.column, part.column + part.span).some((other) => other !== index)) continue;
        part.rows += missing;
        part.grows = true;
        low.fill(to, part.column, part.column + part.span);
      }
    };
    parts.forEach(({ span, height }, index) => {
      const column = (kept || columns)[index];
      const top = deepest(low, column, span);
      level(column, span, top);
      const rows = rowsOf(height, gap);
      placed.push({ column, span, top, rows, grows: false });
      low.fill(top + rows, column, column + span);
      last.fill(index, column, column + span);
    });
    level(0, COLUMNS, Math.max(...low));
    return placed;
  }
  // Every way the page can stand with part `from` somewhere else, on a side it then keeps; the others close up around
  // it: { order (indexes of parts), columns (of the parts, in their old order), placed (in the new order) }. First how
  // it stands now (`columns`), then the nearest to that.
  function ways(parts, columns, gap, from) {
    const rest = parts.map((_, index) => index).filter((index) => index !== from);
    const seen = new Set();
    const found = [];
    const add = (at, order, placed) => {
      const looks = placed.map((part, index) => [order[index], part.column, part.top].join(":")).sort().join(" ");
      if (seen.has(looks)) return;
      seen.add(looks);
      found.push({ at, order, columns: parts.map((_, index) => placed[order.indexOf(index)].column), placed, mine: placed[at] });
    };
    add(from, parts.map((_, index) => index), pack(parts, gap, columns));
    const spots = Array.from({ length: parts.length }, (_, at) => at).sort((a, b) => Math.abs(a - from) - Math.abs(b - from));
    for (const at of spots) for (const column of places(parts[from].span)) {
      const order = [...rest.slice(0, at), from, ...rest.slice(at)];
      add(at, order, pack(order.map((index) => (index === from ? { ...parts[index], column } : parts[index])), gap));
    }
    return found;
  }
  return { COLUMNS, ROW, STRETCH, pack, ways };
})();
window.AniiProfileFit = AniiProfileFit;

const fitted = new Set();
// The watcher only tells of a height that differs from the last one it saw: a part drawn anew, measured short and long
// again a moment later would go unnoticed. So every fitting starts the watch afresh, and what it reports first is
// compared with the heights the parts were left with. What a part holds is watched too: in a part stretched to fill its
// place, something longer or shorter doesn't change the part itself, yet the page would now stand differently.
const fitWatch = new ResizeObserver(() => { if (!fitIsSame()) fitBlocks(); });
let fitLeft = null;                               // what the last fitting left: { width, heights: node -> px }
let fitWatched = [];
// On big screens the page is drawn larger (site-chrome.css): what is measured on the screen, in the page's own pixels.
const pageZoom = () => pageGrid.currentCSSZoom || 1;
const fitHeight = (node) => node.getBoundingClientRect().height / pageZoom();
const fitInner = (part) => [...part.children].filter((node) => getComputedStyle(node).position !== "absolute");
function fitIsSame() {
  if (fitPaused) return true;
  return Boolean(fitLeft) && Math.abs(fitLeft.width - pageGrid.clientWidth) < 1
    && [...fitted].flatMap((part) => [part, ...fitInner(part)]).every((node) => Math.abs((fitLeft.heights.get(node) ?? -1) - fitHeight(node)) < 1);
}
// Once somebody presses something in a part, the parts keep their columns: opening a run or "Show all" makes a part
// longer, and nothing may jump to the other side then. Another order or another width starts over.
const fitColumns = { key: "", kept: null, hold: false };
let fitNow = null;                                // how the parts stand: { nodes, sizes, columns, gap, column }; null: one under the other
let fitPaused = false;                            // while a part is dragged
// the parts look different now (edit mode, Preview): the columns kept so far are not theirs
function fitAfresh() { Object.assign(fitColumns, { key: "", kept: null, hold: false }); }
const fitAreas = (nodes, placed, gap) => placed.forEach(({ column, span, top, rows, grows }, index) => {
  const { style } = nodes[index];
  style.gridArea = `${top + 1} / ${column + 1} / span ${rows} / span ${span}`;
  style.minHeight = grows ? "calc(100% - var(--pp-gap))" : "";      // as high as its place, and free to grow with its text
  style.setProperty("--pp-gap", `${gap}px`);
});
for (const type of ["pointerdown", "keydown"]) pageGrid.addEventListener(type, () => { fitColumns.hold = true; }, { capture: true });
function fitBlocks() {
  if (fitPaused) return;
  fitNow = null;
  const parts = [...pageGrid.children].filter((node) => !node.matches(".pp-drop") && getComputedStyle(node).display !== "none");
  for (const node of fitted) if (!parts.includes(node)) { fitWatch.unobserve(node); fitted.delete(node); node.style.gridArea = node.style.minHeight = ""; }
  // as they are by themselves: their own width and height
  for (const node of parts) { node.style.gridArea = node.style.minHeight = ""; }
  pageGrid.classList.remove("is-fitted");
  const { columnGap, rowGap } = getComputedStyle(pageGrid);
  const across = parseFloat(columnGap) || 0;
  const gap = parseFloat(rowGap) || 0;
  const column = (pageGrid.clientWidth + across) / AniiProfileFit.COLUMNS;
  const sizes = parts.map((node) => {
    const { width } = node.getBoundingClientRect();
    return { span: Math.min(AniiProfileFit.COLUMNS, Math.max(1, Math.round((width / pageZoom() + across) / column))), height: fitHeight(node),
      column: node.dataset.column ? Number(node.dataset.column) : null };
  });
  // one under the other (a phone): the page's own order is all it takes
  if (column > 0 && sizes.some(({ span }) => span < AniiProfileFit.COLUMNS)) {
    pageGrid.classList.add("is-fitted");
    const key = parts.map((node, index) => `${node.dataset.block}:${sizes[index].span}:${sizes[index].column ?? ""}`).join(" ");
    const placed = AniiProfileFit.pack(sizes, gap, fitColumns.hold && fitColumns.key === key ? fitColumns.kept : null);
    if (fitColumns.key !== key) fitColumns.hold = false;
    Object.assign(fitColumns, { key, kept: placed.map((part) => part.column) });
    fitAreas(parts, placed, gap);
    fitNow = { nodes: parts, sizes, columns: fitColumns.kept, gap, column };
  }
  for (const node of fitWatched) fitWatch.unobserve(node);
  fitWatched = parts.flatMap((part) => [part, ...fitInner(part)]);
  fitLeft = { width: pageGrid.clientWidth, heights: new Map(fitWatched.map((node) => [node, fitHeight(node)])) };
  for (const node of parts) fitted.add(node);
  for (const node of fitWatched) fitWatch.observe(node);
  if (ownPage.edit && !ownPage.edit.peeking) window.fitTold?.();     // the small map and the arrows (profile-edit.js)
}
// what a part holds changes its height, and so does the window's width
fitWatch.observe(pageGrid);

// ---- edit mode: where a part goes
const fitIndex = (id) => (fitNow ? fitNow.nodes.findIndex((node) => node.dataset.block === id) : -1);
// what the page keeps of one of the ways: what the part goes in front of, and its side
function fitAnswer(way) {
  const id = (at) => fitNow.nodes[way.order[at]]?.dataset.block || "";
  return { before: id(way.at + 1), columns: { [id(way.at)]: way.mine.column } };
}
// the next way up or down on the same side that looks different; null: there is none; undefined: no sides here
function fitStep(id, by) {
  const from = fitIndex(id);
  if (from < 0) return undefined;
  const all = AniiProfileFit.ways(fitNow.sizes, fitNow.columns, fitNow.gap, from);
  const next = all.slice(1).filter((way) => way.columns[from] === fitNow.columns[from] && Math.sign(way.at - from) === by);
  return next.length ? fitAnswer(next[0]) : null;
}

// the small map of the page: each part on the side it has there, one row high
const fitTilePlaces = (order, columns) => AniiProfileFit.pack(order.map((index) => ({ span: fitNow.sizes[index].span, height: AniiProfileFit.ROW })), 0, order.map((index) => columns[index]));
function fitTiles(map) {
  const tiles = [...map.querySelectorAll(":scope > [data-part]")];
  const placed = fitNow && tiles.length === fitNow.nodes.length && tiles.every((tile, index) => tile.dataset.part === fitNow.nodes[index].dataset.block);
  map.classList.toggle("is-placed", Boolean(placed));
  if (placed) tileAreas(tiles, fitTilePlaces(tiles.map((_, index) => index), fitNow.columns));
}
const tileAreas = (tiles, placed) => placed.forEach(({ column, span, top }, index) => { tiles[index].style.gridArea = `${top + 1} / ${column + 1} / span 1 / span ${span}`; });

// A drag on the page, or on the map: the parts stand right away as they will after letting go. The way is the one whose
// place for the part is nearest to where the pointer has it: first the side, then the height. It depends on the pointer
// only, not on what has moved meanwhile, so nothing jumps back and forth.
function fitPlan(id, event, map = null) {
  const from = fitIndex(id);
  if (from < 0 || (map && !map.classList.contains("is-placed"))) return null;
  const { sizes, columns, gap, nodes } = fitNow;
  const grid = map || pageGrid;
  const shown = map ? [...map.querySelectorAll(":scope > [data-part]")] : nodes;
  const all = AniiProfileFit.ways(sizes, columns, gap, from).map((way) => ({ ...way, tiles: map && fitTilePlaces(way.order, way.columns) }));
  const zoom = pageZoom();
  const inner = () => { const box = grid.getBoundingClientRect(); const style = getComputedStyle(grid); return { left: box.left + (grid.clientLeft + parseFloat(style.paddingLeft)) * zoom, top: box.top + (grid.clientTop + parseFloat(style.paddingTop)) * zoom, style }; };
  const { style } = inner();
  const across = map ? (map.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) + parseFloat(style.columnGap)) / AniiProfileFit.COLUMNS : fitNow.column;
  const down = map ? parseFloat(style.gridAutoRows) + parseFloat(style.rowGap) : AniiProfileFit.ROW;
  const spot = (way) => { const mine = map ? way.tiles[way.at] : way.mine; return { x: mine.column * across, y: mine.top * down }; };
  const start = shown[from].getBoundingClientRect();
  const held = { x: event.clientX - start.left, y: event.clientY - start.top };
  let now = all[0];
  fitPaused = true;
  const draw = (way) => {
    if (way === now) return;
    now = way;
    const before = new Map(shown.map((node) => [node, node.getBoundingClientRect()]));
    const moved = way.order.map((index) => shown[index]);
    if (map) tileAreas(moved, way.tiles); else fitAreas(moved, way.placed, gap);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const [node, was] of before) {
      const is = node.getBoundingClientRect();
      if (was.left !== is.left || was.top !== is.top) node.animate([{ transform: `translate(${(was.left - is.left) / zoom}px, ${(was.top - is.top) / zoom}px)` }, { transform: "none" }], { duration: 130, easing: "ease-out" });
    }
  };
  return {
    show(x, y) {
      const { left, top } = inner();
      const at = { x: (x - held.x - left) / zoom, y: (y - held.y - top) / zoom };
      const side = Math.min(...all.map((way) => Math.abs(spot(way).x - at.x)));
      const near = all.filter((way) => Math.abs(spot(way).x - at.x) < side + 1);
      draw(near.reduce((best, way) => (Math.abs(spot(way).y - at.y) < Math.abs(spot(best).y - at.y) ? way : best)));
      return now === all[0] ? undefined : fitAnswer(now);
    },
    end(dropped) {
      if (!dropped) draw(all[0]);
      fitPaused = false;
      if (!dropped) fitBlocks();
    },
  };
}
