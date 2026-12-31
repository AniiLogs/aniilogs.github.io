// game-audit: n/a (no game facts)
// A player's page as rows of one to three columns with blocks in them. No DOM: tested on its own.
// Kept (src/profile-page.js checks it): { v: 2, look, status, links, headline, line,
//   rows: [{ tab, widths: [of twelve], cover, tall, place }], blocks: [{ id, type, row, col, hidden, ... }] }
// tab: "all" (on every tab) or the tab a row is on. The blocks of a column stand in the order of the list. A hidden block
// has no place; it keeps its texts and looks. Every function gives a new page back and leaves the old one as it was.

const AniiProfileBlocks = (() => {
  const TABS = ["overview", "season", "collection", "photos"];
  const COLUMNS = 12;
  const NARROWEST = 2;
  const COLUMNS_MAX = 3;
  const ROWS_MAX = 40;
  const OWN = ["text", "aniimo", "photo", "line"];
  const OWN_MAX = 20;
  // every block of the site: the name in the list of blocks, its group there, and the tab it goes to by itself
  const SITE = {
    picture: ["Picture", "you", "all"], name: ["Name", "you", "all"], social: ["Status and links", "you", "all"], quote: ["Quote", "you", "all"],
    about: ["About me", "you", "overview"], facts: ["About", "you", "overview"], badges: ["Badges", "you", "overview"],
    numbers: ["Numbers", "scores", "all"], places: ["Places", "scores", "season"], trophies: ["Trophies", "scores", "season"],
    interlink: ["Holo-Battle Interlink", "scores", "season"], sim: ["Holo-Battle Sim", "scores", "season"], eggheist: ["Egg Heist", "scores", "season"],
    history: ["Latest runs", "scores", "overview"], stats: ["In game", "collection", "collection"], collection: ["Collection", "collection", "collection"],
    photos: ["Photos", "collection", "photos"], tabs: ["Tabs", "page", "all"], share: ["Copy link", "page", "all"],
  };
  const SITE_IDS = Object.keys(SITE);
  const isOwn = (block) => OWN.includes(block.type);
  const homeOf = (block) => SITE[block.type]?.[2] || "overview";
  const EQUAL = { 1: [12], 2: [6, 6], 3: [4, 4, 4] };

  // ---- the page opened: its rows with the blocks in their columns, and the hidden ones; closed again it is the list
  function open(page) {
    const rows = page.rows.map((row) => ({ ...row, widths: [...row.widths], cols: row.widths.map(() => []) }));
    const hidden = [];
    for (const { row, col, ...block } of page.blocks) {
      if (block.hidden) hidden.push(block);
      else rows[row].cols[col].push(block);
    }
    return { rows, hidden };
  }
  function close(page, { rows, hidden }) {
    const kept = rows.filter((row) => row.cover || row.cols.some((col) => col.length) || row.empty);
    return { ...page,
      rows: kept.map(({ cols, empty, ...row }) => row),
      blocks: [...kept.flatMap(({ cols }, row) => cols.flatMap((blocks, col) => blocks.map((block) => ({ ...block, row, col })))), ...hidden] };
  }
  // an empty column goes, and its neighbour gets its room
  function dropColumn(row, col) {
    if (row.cols.length < 2) return;
    const [width] = row.widths.splice(col, 1);
    row.cols.splice(col, 1);
    row.widths[Math.max(0, col - 1)] += width;
  }
  function take(state, id) {
    const at = state.hidden.findIndex((block) => block.id === id);
    if (at >= 0) { const [{ hidden, ...block }] = state.hidden.splice(at, 1); return { block }; }
    for (const row of state.rows) for (const [col, blocks] of row.cols.entries()) {
      const place = blocks.findIndex((block) => block.id === id);
      if (place >= 0) return { block: blocks.splice(place, 1)[0], row, col, next: blocks[place]?.id || "" };
    }
    return null;
  }
  const find = (page, id) => page.blocks.find((block) => block.id === id);

  // ---- where a block goes. to: { row, col, before } in a column in front of a block ("" = last); { row, column } as a new
  // column of that row, at that place; { at, tab } as a new row in front of the row `at`
  function put(page, id, to) {
    const state = open(page);
    const moved = find(page, id);
    if (!moved || to.before === id) return page;
    const row = state.rows[to.row];
    if (to.at === undefined && !row) return page;
    if (to.column !== undefined && row.cols.length >= COLUMNS_MAX && !(moved.row === to.row && row.cols[moved.col].length === 1)) return page;
    if (to.at !== undefined && state.rows.length >= ROWS_MAX) return page;
    const from = take(state, id);
    if (to.at !== undefined) state.rows.splice(to.at, 0, { tab: to.tab, widths: [COLUMNS], cols: [[from.block]] });
    else if (to.column !== undefined) {
      row.cols.splice(to.column, 0, [from.block]);
      row.widths = row.widths.length < COLUMNS_MAX ? [...EQUAL[row.widths.length + 1]] : [...row.widths, 0];
      if (from.row === row && to.column <= from.col) from.col += 1;
    } else {
      const blocks = row.cols[to.col];
      const at = to.before ? blocks.findIndex((block) => block.id === to.before) : blocks.length;
      blocks.splice(at < 0 ? blocks.length : at, 0, from.block);
    }
    if (from.row && !from.row.cover && !from.row.cols[from.col].length) {
      const before = from.row.widths.length;
      dropColumn(from.row, from.col);
      if (before > COLUMNS_MAX) from.row.widths = [...EQUAL[COLUMNS_MAX]];
    }
    return close(page, state);
  }
  // the rows on a tab, by their numbers; without the tabs, all of them
  const hasTabs = (page) => !find(page, "tabs")?.hidden;
  const rowsOn = (page, tab) => page.rows.map((row, index) => index).filter((index) => !hasTabs(page) || ["all", tab].includes(page.rows[index].tab));
  // the end of a tab: after its last row, else under the row the tabs are in, before what stands on every tab below
  function endOf(page, tab) {
    const last = page.rows.findLastIndex((row) => row.tab === tab);
    if (last >= 0) return last + 1;
    if (tab === "all") return page.rows.length;
    const earlier = page.rows.findLastIndex((row) => TABS.includes(row.tab) && TABS.indexOf(row.tab) < TABS.indexOf(tab));
    return (earlier >= 0 ? earlier : find(page, "tabs")?.row ?? page.rows.length - 1) + 1;
  }
  const toTab = (page, id, tab) => put(page, id, { at: endOf(page, tab), tab });
  function hide(page, id) {
    const state = open(page);
    const from = take(state, id);
    if (!from?.row) return page;
    if (!from.row.cover && !from.row.cols[from.col].length) dropColumn(from.row, from.col);
    if (!isOwn(from.block) || from.block.text || from.block.form || from.block.photo) state.hidden.push({ ...from.block, hidden: true });
    return close(page, state);
  }
  // back on the page: under the picked block, or at the end of its own tab. tab: the open one
  function show(page, id, { after = "", tab = "overview" } = {}) {
    const block = find(page, id);
    if (!block?.hidden) return page;
    const near = after && find(page, after);
    if (id === "tabs") {
      const first = page.rows.findIndex((row) => row.tab !== "all");
      return put(page, id, { at: first < 0 ? page.rows.length : first, tab: "all" });
    }
    if (near && !near.hidden && near.id !== "tabs") {
      const next = page.blocks.find((other) => other.row === near.row && other.col === near.col && page.blocks.indexOf(other) > page.blocks.indexOf(near) && !other.hidden);
      return put(page, id, { row: near.row, col: near.col, before: next?.id || "" });
    }
    return toTab(page, id, isOwn(block) ? tab : homeOf(block));
  }
  // where a block stands, told by its neighbours; and back to there after it was hidden, as far as they are still there
  function placeOf(page, id) {
    const block = find(page, id);
    const cols = open(page).rows.map((row) => row.cols.map((blocks) => blocks.map((item) => item.id)));
    const column = cols[block.row][block.col];
    const at = column.indexOf(id);
    return { prev: column[at - 1], next: column[at + 1], col: block.col, widths: page.rows[block.row].widths, tab: page.rows[block.row].tab,
      beside: cols[block.row].flat().filter((other) => other !== id), over: (cols[block.row - 1] || []).flat(), under: (cols[block.row + 1] || []).flat() };
  }
  function back(page, id, was) {
    const seen = (other) => { const block = other && find(page, other); return block && !block.hidden ? block : null; };
    const first = (ids) => ids.map(seen).find(Boolean);
    if (!find(page, id)?.hidden || !was || id === "tabs") return show(page, id);
    const next = seen(was.next);
    if (next) return put(page, id, { row: next.row, col: next.col, before: next.id });
    const prev = seen(was.prev);
    if (prev) return show(page, id, { after: prev.id });
    const beside = first(was.beside);
    if (beside && page.rows[beside.row].cover) return put(page, id, { row: beside.row, col: Math.min(was.col, page.rows[beside.row].widths.length - 1), before: "" });
    if (beside && page.rows[beside.row].widths.length === was.widths.length - 1) {
      const made = put(page, id, { row: beside.row, column: was.col });
      return changeRow(made, find(made, id).row, { widths: [...was.widths] });
    }
    const under = first(was.under);
    const over = first(was.over);
    if (page.rows.length < ROWS_MAX && (under || over)) return put(page, id, { at: under ? under.row : over.row + 1, tab: was.tab });
    return show(page, id);
  }
  function remove(page, id) {
    const gone = hide(page, id);
    return { ...gone, blocks: gone.blocks.filter((block) => block.id !== id) };
  }
  // a new block of the player's: { page, id }, or null when there are enough
  function add(page, type, values = {}, where = {}) {
    const own = page.blocks.filter(isOwn);
    if (own.length >= OWN_MAX) return null;
    const used = own.filter((block) => block.type === type).map((block) => Number(block.id.split("-")[1]));
    const id = `${type}-${Math.max(0, ...used) + 1}`;
    return { page: show({ ...page, blocks: [...page.blocks, { id, type, ...values, hidden: true }] }, id, where), id };
  }
  const change = (page, id, values) => ({ ...page, blocks: page.blocks.map((block) => {
    if (block.id !== id) return block;
    return Object.fromEntries(Object.entries({ ...block, ...values }).filter(([, value]) => value !== undefined));
  }) });
  const alone = (page, { id, row, col }) => !page.blocks.some((block) => block.id !== id && !block.hidden && block.row === row && block.col === col);
  const changeRow = (page, index, values) => ({ ...page, rows: page.rows.map((row, at) => (at === index
    ? Object.fromEntries(Object.entries({ ...row, ...values }).filter(([, value]) => value !== undefined)) : row)) });

  // ---- a row's columns: fewer put the last ones together, more are empty until something is put there
  function setColumns(page, index, count) {
    const state = open(page);
    const row = state.rows[index];
    if (!row || row.cols.length === count) return page;
    if (count < row.cols.length) row.cols = [...row.cols.slice(0, count - 1), row.cols.slice(count - 1).flat()];
    else while (row.cols.length < count) row.cols.push([]);
    row.widths = [...EQUAL[count]];
    return close(page, state);
  }
  // the line between two columns (at: the left one's number) moved to `left` twelfths for it
  function split(widths, at, left) {
    const both = widths[at] + widths[at + 1];
    const mine = Math.min(both - NARROWEST, Math.max(NARROWEST, Math.round(left)));
    return widths.map((width, index) => (index === at ? mine : index === at + 1 ? both - mine : width));
  }
  // a row up or down, past the next one that is seen on this tab
  function moveRow(page, index, by, tab) {
    const seen = rowsOn(page, tab);
    const to = seen[seen.indexOf(index) + by];
    if (to === undefined || page.rows[index].cover || page.rows[to].cover) return page;
    const state = open(page);
    const [row] = state.rows.splice(index, 1);
    state.rows.splice(to, 0, row);
    return close(page, state);
  }
  // a block up or down: in its column, else into the row over or under it, on the same side
  function step(page, id, by, tab) {
    const block = find(page, id);
    if (!block || block.hidden) return page;
    const column = page.blocks.filter((other) => !other.hidden && other.row === block.row && other.col === block.col);
    const at = column.indexOf(block);
    if (column[at + by]) return put(page, id, { row: block.row, col: block.col, before: by < 0 ? column[at - 1].id : column[at + 2]?.id || "" });
    const seen = rowsOn(page, tab);
    const next = seen[seen.indexOf(block.row) + by];
    if (next === undefined) return page;
    const alone = column.length === 1 && page.rows[block.row].widths.length === 1 && !page.rows[block.row].cover;
    const other = page.blocks.filter((item) => !item.hidden && item.row === next);
    // two whole rows change places; a row with columns takes the block in, on the side it was
    if (alone && page.rows[next].widths.length === 1 && !page.rows[next].cover) return moveRow(page, block.row, by, tab);
    const col = Math.min(block.col, page.rows[next].widths.length - 1);
    const there = other.filter((item) => item.col === col);
    return put(page, id, { row: next, col, before: by > 0 ? there[0]?.id || "" : "" });
  }
  // the order on a phone, where everything stands under each other: a row's widest column first, on the cover as they are
  const phoneOrder = (row) => row.widths.map((width, index) => index).sort((a, b) => (row.cover ? 0 : row.widths[b] - row.widths[a]) || a - b);
  // the columns that show something, and how wide they are when the others are gone. filled: col -> true; an empty column
  // the player left open stays (there is nothing to be gone).
  function widthsLeft(widths, gone) {
    const left = widths.filter((_, col) => !gone.has(col));
    const sum = left.reduce((all, width) => all + width, 0);
    return left.map((width) => (width / sum) * COLUMNS);
  }

  // ---- ready-made arrangements. A row: [tab, widths, a list of ids per column, values]; "own" is where the player's own
  // blocks go.
  const cover = (...cols) => ["all", [2, 6, 4], cols.length ? cols : [["picture"], ["name", "social"], ["quote"]], { cover: true }];
  const ARRANGEMENTS = {
    tabs: { name: "With tabs", tabs: true, rows: [cover(), ["all", [12], [["numbers"]]], ["all", [12], [["tabs"]]],
      ["overview", [8, 4], [["own", "about", "history"], ["facts", "badges"]]],
      ["season", [8, 4], [["trophies"], ["places"]]], ["season", [6, 6], [["interlink"], ["sim", "eggheist"]]],
      ["collection", [12], [["stats", "collection"]]], ["photos", [12], [["photos"]]]] },
    long: { name: "One long page", tabs: false, rows: [cover(), ["all", [12], [["numbers"]]],
      ["overview", [8, 4], [["own", "about", "history"], ["facts", "badges", "places"]]], ["photos", [12], [["photos"]]], ["season", [12], [["trophies"]]],
      ["season", [6, 6], [["interlink"], ["sim", "eggheist"]]], ["collection", [12], [["stats", "collection"]]]] },
    side: { name: "Like 2005", tabs: false, rows: [
      ["overview", [4, 8], [["name", "picture", "social", "facts", "badges", "places"], ["quote", "about", "own", "numbers", "photos", "trophies"]]],
      ["season", [6, 6], [["interlink", "history"], ["sim", "eggheist", "stats", "collection"]]]] },
    three: { name: "Three columns", tabs: false, rows: [cover(),
      ["overview", [3, 6, 3], [["facts", "badges"], ["own", "about", "photos", "history"], ["numbers", "places", "stats"]]],
      ["season", [12], [["trophies"]]], ["season", [4, 4, 4], [["interlink"], ["sim", "eggheist"], ["collection"]]]] },
    photos: { name: "Photos first", tabs: false, rows: [cover(), ["photos", [12], [["photos"]]],
      ["overview", [8, 4], [["own", "about", "trophies", "history"], ["numbers", "facts", "badges", "places"]]],
      ["season", [4, 4, 4], [["interlink"], ["sim"], ["eggheist"]]], ["collection", [12], [["stats", "collection"]]]] },
  };
  const usual = (id) => ({ id, type: id, ...(id === "tabs" ? { align: "center" } : {}) });
  // the same blocks in another arrangement: what the player hid stays hidden, and nothing they wrote changes
  function arrange(page, key) {
    const { rows, tabs } = ARRANGEMENTS[key];
    const have = new Map(page.blocks.map(({ row, col, ...block }) => [block.id, block]));
    for (const id of SITE_IDS) if (!have.has(id)) have.set(id, { ...usual(id), ...(id === "share" ? { hidden: true } : {}) });
    const { hidden: _, ...bar } = have.get("tabs");
    have.set("tabs", tabs ? bar : { ...bar, hidden: true });
    const own = [...have.values()].filter((block) => isOwn(block) && !block.hidden).map((block) => block.id);
    const used = new Set();
    const state = { hidden: [...have.values()].filter((block) => block.hidden), rows: rows.map(([tab, widths, cols, values = {}]) => ({ tab, widths: [...widths], ...values,
      cols: cols.map((ids) => ids.flatMap((id) => (id === "own" ? own : [id])).filter((id) => !have.get(id).hidden).map((id) => { used.add(id); return have.get(id); })) })) };
    for (const row of state.rows) if (!row.cover) for (let col = row.cols.length - 1; col >= 0; col -= 1) if (!row.cols[col].length) dropColumn(row, col);
    const left = [...have.values()].filter((block) => !block.hidden && !used.has(block.id));
    let next = close({ ...page, v: 2 }, state);
    for (const block of left) next = toTab({ ...next, blocks: [...next.blocks, { ...block, hidden: true }] }, block.id, homeOf(block));
    return next;
  }
  const LOOK = { background: "plains", color: "mint", font: "classic", back: "glass", bar: "plain", corners: "round", cover: "" };
  function start() {
    return arrange({ v: 2, look: { ...LOOK }, status: "", links: [], headline: "", line: "", rows: [], blocks: [] }, "tabs");
  }

  // ---- a page from before the rows: { look, blocks: [{ id, type, size, column, height, hidden, ... }] } on four tabs. The order,
  // the parts side by side and what was hidden stay; the site's own parts stand where they stood, beside the first ones.
  const SPAN = { third: 4, half: 6, wide: 8, full: 12 };
  function fromOld(old) {
    const { tabbed, look = {}, ...rest } = old;
    const photos = old.blocks.find((block) => block.id === "photos");
    const page = { ...rest, v: 2, look: { ...LOOK, ...look, cover: photos?.cover && !photos.hidden ? `photo:${photos.cover}` : "" }, rows: [], blocks: [] };
    const bare = ({ size, column, ...block }) => block;
    const named = new Set(old.blocks.map((block) => block.id));
    const site = (...ids) => ids.map(usual);
    const all = [...old.blocks, ...site("about", "trophies", "photos", "interlink", "sim", "eggheist", "collection", "history").filter((block) => !named.has(block.id))];
    const state = { hidden: [...all.filter((block) => block.hidden).map(bare), { ...usual("share"), hidden: true }], rows: [
      { tab: "all", widths: [2, 6, 4], cover: true, cols: [site("picture"), site("name", "social"), site("quote")] },
      { tab: "all", widths: [12], cols: [site("numbers")] }, { tab: "all", widths: [12], cols: [site("tabs")] },
    ] };
    const beside = { overview: site("facts", "badges"), season: site("places"), collection: [], photos: [] };
    for (const tab of TABS) {
      const mine = all.filter((block) => !block.hidden && homeOf(block) === tab);
      const rows = [];
      for (let index = 0; index < mine.length;) {
        const group = [mine[index]];
        let sum = SPAN[mine[index].size] || COLUMNS;
        while (mine[index + group.length] && group.length < COLUMNS_MAX && sum + (SPAN[mine[index + group.length].size] || COLUMNS) <= COLUMNS) {
          sum += SPAN[mine[index + group.length].size] || COLUMNS;
          group.push(mine[index + group.length]);
        }
        index += group.length;
        if (group.length > 1) {
          group.sort((a, b) => (a.column ?? 0) - (b.column ?? 0));
          const widths = group.map((block) => SPAN[block.size] || COLUMNS);
          widths[widths.length - 1] += COLUMNS - sum;
          rows.push({ tab, widths, cols: group.map((block) => [bare(block)]) });
        } else if (rows.at(-1)?.widths.length === 1) rows.at(-1).cols[0].push(bare(group[0]));
        else rows.push({ tab, widths: [COLUMNS], cols: [[bare(group[0])]] });
      }
      if (tab === "collection") {
        if (rows[0]?.widths.length === 1) rows[0].cols[0].unshift(...site("stats")); else rows.unshift({ tab, widths: [COLUMNS], cols: [site("stats")] });
      }
      if (beside[tab].length) {
        const wide = rows.find((row) => row.widths.length === 1);
        if (wide) { wide.widths = [8, 4]; wide.cols.push(beside[tab]); } else rows.push({ tab, widths: beside[tab].map(() => COLUMNS / beside[tab].length), cols: beside[tab].map((block) => [block]) });
      }
      state.rows.push(...rows);
    }
    return close(page, state);
  }
  // the page to draw from what is saved; a block of the site that a saved page doesn't know yet waits in the list
  function pageOf(saved, old = null) {
    if (saved?.v !== 2) return saved || old ? fromOld(saved || old) : start();
    const page = structuredClone(saved);
    const named = new Set(page.blocks.map((block) => block.id));
    page.look = { ...LOOK, ...page.look };
    page.blocks.push(...SITE_IDS.filter((id) => !named.has(id)).map((id) => ({ ...usual(id), hidden: true })));
    return page;
  }

  // ---- ready-made looks: the colours, the letters and what the blocks stand on. A block's own of these goes with it.
  const LOOKS = {
    clear: { name: "Meadow", look: { background: "plains", color: "mint", font: "classic", back: "glass", bar: "plain", corners: "round", cover: "" } },
    night: { name: "Night", look: { background: "night", color: "violet", font: "bold", back: "glass", bar: "plain", corners: "round", cover: "" } },
    sunset: { name: "Sunset", look: { background: "coral", color: "coral", font: "calm", back: "solid", bar: "plain", corners: "round", cover: "" } },
    myspace: { name: "2005", look: { background: "emblem", color: "pink", font: "type", back: "solid", bar: "bar", corners: "square", cover: "" } },
    scrapbook: { name: "Scrapbook", look: { background: "coral", color: "gold", font: "hand", back: "solid", bar: "bar", corners: "round", cover: "plains" } },
    poster: { name: "Poster", look: { background: "color", color: "blue", font: "wide", back: "glass", bar: "none", corners: "square", cover: "night" } },
    open: { name: "Open air", look: { background: "night", color: "gold", font: "classic", back: "none", bar: "plain", corners: "round", cover: "" } },
    quiet: { name: "Quiet", look: { background: "plain", color: "green", font: "calm", back: "none", bar: "plain", corners: "round", cover: "plains" } },
  };
  const LOOKED = ["back", "bar", "font", "color"];
  function dress(page, key) {
    const { look } = LOOKS[key];
    const own = /^photo:/u;
    const kept = { background: own.test(page.look.background) ? page.look.background : look.background, cover: own.test(page.look.cover || "") ? page.look.cover : look.cover };
    return { ...page, look: { ...page.look, ...look, ...kept }, blocks: page.blocks.map((block) => Object.fromEntries(Object.entries(block).filter(([name]) => !LOOKED.includes(name)))) };
  }
  // everything as on a new page; what the player wrote and picked stays
  const startOver = (page) => {
    const blocks = page.blocks.map(({ hidden, back, bar, font, color, scale, align, height, pick, ...block }) => ({ ...block, ...(block.id === "share" ? { hidden: true } : {}), ...(block.id === "tabs" ? { align: "center" } : {}) }));
    return arrange({ ...page, look: { ...LOOK, ...(page.look.picture ? { picture: page.look.picture } : {}) }, blocks }, "tabs");
  };
  return { TABS, COLUMNS, NARROWEST, COLUMNS_MAX, ROWS_MAX, OWN, OWN_MAX, SITE, SITE_IDS, LOOK, LOOKS, ARRANGEMENTS, isOwn, homeOf, find, open, put, hasTabs, rowsOn, endOf, toTab, hide, show, placeOf, back, remove, add,
    change, alone, changeRow, setColumns, split, moveRow, step, phoneOrder, widthsLeft, arrange, start, fromOld, pageOf, dress, startOver };
})();
window.AniiProfileBlocks = AniiProfileBlocks;
