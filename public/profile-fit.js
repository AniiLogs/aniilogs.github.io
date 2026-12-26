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
  function columnsFor(group, gap) {
    const places = (span) => (span === 1 ? [0, 1, 2, 3, 4, 5] : span === 2 ? [0, 2, 4] : span === 3 ? [0, 3] : [...new Set([0, COLUMNS - span])]);
    if (group.length > TRIED) {
      const low = Array(COLUMNS).fill(0);
      return group.map(({ span, height }) => {
        const column = places(span).reduce((best, at) => (deepest(low, at, span) < deepest(low, best, span) ? at : best));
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
      for (const column of index ? places(span) : [0]) {
        const next = [...low];
        next.fill(deepest(low, column, span) + rowsOf(height, gap), column, column + span);
        if (!best || Math.max(...next) <= best.end) attempt(index + 1, next, [...columns, column]);
      }
    };
    attempt(0, Array(COLUMNS).fill(0), []);
    return best.columns;
  }
  // parts: { span (columns), height } in the player's order; gap: px between two parts under each other. Each part's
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
  return { COLUMNS, ROW, STRETCH, pack };
})();
window.AniiProfileFit = AniiProfileFit;

const fitted = new Set();
const fitWatch = new ResizeObserver(() => fitBlocks());
// Once somebody presses something in a part, the parts keep their columns: opening a run or "Show all" makes a part
// longer, and nothing may jump to the other side then. Another order or another width starts over.
const fitColumns = { key: "", kept: null, hold: false };
for (const type of ["pointerdown", "keydown"]) pageGrid.addEventListener(type, () => { fitColumns.hold = true; }, { capture: true });
function fitBlocks() {
  const parts = [...pageGrid.children].filter((node) => !node.matches(".pp-drop") && getComputedStyle(node).display !== "none");
  for (const node of fitted) if (!parts.includes(node)) { fitWatch.unobserve(node); fitted.delete(node); node.style.gridArea = node.style.alignSelf = ""; }
  // as they are by themselves: their own width and height
  for (const node of parts) { node.style.gridArea = node.style.alignSelf = ""; }
  pageGrid.classList.remove("is-fitted");
  const { columnGap, rowGap } = getComputedStyle(pageGrid);
  const across = parseFloat(columnGap) || 0;
  const gap = parseFloat(rowGap) || 0;
  const column = (pageGrid.clientWidth + across) / AniiProfileFit.COLUMNS;
  const sizes = parts.map((node) => {
    const box = node.getBoundingClientRect();
    return { span: Math.min(AniiProfileFit.COLUMNS, Math.max(1, Math.round((box.width + across) / column))), height: box.height };
  });
  // one under the other (a phone): the page's own order is all it takes
  if (column > 0 && sizes.some(({ span }) => span < AniiProfileFit.COLUMNS)) {
    pageGrid.classList.add("is-fitted");
    const key = parts.map((node, index) => `${node.dataset.block}:${sizes[index].span}`).join(" ");
    const placed = AniiProfileFit.pack(sizes, gap, fitColumns.hold && fitColumns.key === key ? fitColumns.kept : null);
    if (fitColumns.key !== key) fitColumns.hold = false;
    Object.assign(fitColumns, { key, kept: placed.map((part) => part.column) });
    placed.forEach(({ column: at, span, top, rows, grows }, index) => {
      const { style } = parts[index];
      style.gridArea = `${top + 1} / ${at + 1} / span ${rows} / span ${span}`;
      if (grows) style.alignSelf = "stretch";
      style.setProperty("--pp-gap", `${gap}px`);
    });
  }
  for (const node of parts) if (!fitted.has(node)) { fitted.add(node); fitWatch.observe(node); }
}
// what a part holds changes its height, and so does the window's width
fitWatch.observe(pageGrid);
