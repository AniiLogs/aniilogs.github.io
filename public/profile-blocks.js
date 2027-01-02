// game-audit: n/a (no game facts)
// A player's page as blocks that stand anywhere on a canvas. No DOM: tested on its own.
// Kept (src/profile-page.js checks it): { v: 3, look, status, links, headline, line, phoneOwn,
//   blocks: [{ id, type, on, at: [x, y, width, height, sized], phone: [the same], hidden, ... }] }
// The canvas is always 1180 wide and is drawn larger or smaller as a whole, so a page looks the same on every screen. A
// phone has its own, 345 wide: made from the wide one, until the player changes something there (phoneOwn).
// on: "all" (on every tab, over the others) or the tab a block is on; y counts from the top of that part. Without the tabs
// the page is one part. sized: the player pulled it to this height; otherwise the height is what it was when it was kept,
// and the one it has now moves what stands under it (settle). A hidden block keeps its place, its texts and its looks.
// Every function gives a new page back and leaves the old one as it was.

const AniiProfileBlocks = (() => {
  const TABS = ["overview", "season", "collection", "photos"];
  const CANVAS = { at: { width: 1180, gap: 18, least: 90 }, phone: { width: 345, gap: 14, least: 64 } };
  const OWN = ["text", "aniimo", "photo", "line"];
  const OWN_MAX = 20;
  // every block of the site: the name in the list of blocks, its group there, and the tab it goes to by itself
  const SITE = {
    picture: ["Picture", "you", "all"], name: ["Name", "you", "all"], social: ["Status and links", "you", "all"], quote: ["Quote", "you", "all"],
    about: ["About me", "you", "overview"], facts: ["About", "you", "overview"], badges: ["Badges", "you", "overview"],
    numbers: ["Numbers", "scores", "all"], places: ["Places", "scores", "season"], trophies: ["Trophies", "scores", "season"],
    interlink: ["Holo-Battle Interlink", "scores", "season"], sim: ["Holo-Battle Sim", "scores", "season"], eggheist: ["Egg Heist", "scores", "season"],
    history: ["Latest runs", "scores", "overview"], stats: ["In game", "collection", "collection"], collection: ["Collection", "collection", "collection"],
    photos: ["Photos", "collection", "photos"], cover: ["Cover picture", "page", "all"], tabs: ["Tabs", "page", "all"], share: ["Copy link", "page", "all"],
  };
  const SITE_IDS = Object.keys(SITE);
  // about how high a block is before it was ever drawn: only its order counts, the drawing puts it right (settle)
  const ABOUT_HIGH = { picture: 174, name: 107, social: 97, quote: 56, about: 95, facts: 302, badges: 308, numbers: 76, places: 240, trophies: 600, interlink: 500, sim: 400,
    eggheist: 300, history: 568, stats: 160, collection: 500, photos: 700, tabs: 54, share: 44, cover: 260, text: 130, aniimo: 320, photo: 300, line: 10 };
  const NEW_WIDTH = { picture: 188, name: 560, social: 560, quote: 380, facts: 387, badges: 387, places: 387, tabs: 1180, numbers: 1180, cover: 1180, aniimo: 581, photo: 387, text: 581 };
  // these keep the height they were pulled to and scroll inside; every other block is never lower than what is in it
  const SCROLLS = new Set(["trophies", "interlink", "sim", "eggheist", "collection", "history", "photos"]);
  const isOwn = (block) => OWN.includes(block.type);
  const homeOf = (block) => SITE[block.type]?.[2] || "overview";
  const find = (page, id) => page.blocks.find((block) => block.id === id);
  const hasTabs = (page) => !find(page, "tabs")?.hidden;
  const without = (values) => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));

  // ---- places. An item: { id, on, x, y, w, h, sized, cover }
  const bottom = (item) => item.y + item.h;
  const inColumn = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w;       // one stands over the other
  const inLine = (a, b) => a.y < bottom(b) && b.y < bottom(a);         // beside each other
  const downwards = (a, b) => a.y - b.y || a.h - b.h || a.x - b.x;
  const onCover = (cover, item) => { const [x, y] = [item.x + item.w / 2, item.y + item.h / 2]; return x > cover.x && x < cover.x + cover.w && y >= cover.y && y <= bottom(cover); };
  const itemOf = ({ id, type, on }, [x, y, w, h, sized]) => ({ id, on, x, y, w, h, ...(sized ? { sized: true } : {}), ...(type === "cover" ? { cover: true } : {}) });
  const placeOf = ({ x, y, w, h, sized }) => [Math.round(x), Math.round(y), Math.round(x + w) - Math.round(x), Math.round(h), ...(sized ? [1] : [])];

  // Where everything stands with the heights it has now. now(item): its height, 0 when it shows nothing. What stands under
  // others keeps its distance to the lowest of them; what shows nothing gives its place to what is under it. A cover ends
  // as far under what stands on it as it did, and nothing gives way to it.
  function settle(items, now, gap) {
    const sorted = [...items].sort((a, b) => Number(Boolean(b.cover)) - Number(Boolean(a.cover)) || downwards(a, b));
    const covers = sorted.filter((item) => item.cover);
    const lying = new Map(covers.map((cover) => [cover.id, sorted.filter((item) => !item.cover && item.h && onCover(cover, item))]));
    const done = new Map();
    const endOf = (item) => {
      const here = done.get(item.id);
      if (!item.cover) return here.y + here.h;
      const on = lying.get(item.id).filter((other) => done.get(other.id)?.h);
      if (!on.length) return here.y + item.h;
      return Math.max(...on.map((other) => bottom(done.get(other.id)))) + Math.max(0, bottom(item) - Math.max(...lying.get(item.id).map(bottom)));
    };
    const order = sorted.map((item, index) => [item, index]);
    for (const [item, index] of order) {
      const over = item.cover ? [] : order.filter(([other, at]) => at < index && inColumn(other, item) && !(other.cover && (lying.get(other.id).includes(item) || other.y >= item.y || bottom(other) > item.y + 1)));
      const next = over.filter(([other, at]) => !over.some(([between, later]) => later > at && between !== other && inColumn(between, other)));
      const distance = Math.min(...next.map(([other]) => (other.h && bottom(other) <= item.y ? item.y - bottom(other) : gap)));
      const y = next.length ? Math.max(...next.map(([other]) => (done.get(other.id).h ? endOf(other) + distance : done.get(other.id).y))) : item.y;
      done.set(item.id, { ...item, y, h: item.cover ? item.h : now(item) });
    }
    for (const cover of covers) { const here = done.get(cover.id); here.h = Math.max(40, endOf(cover) - here.y); }
    return items.map((item) => done.get(item.id));
  }
  // Beside something that shows nothing the others get its room. empty: the ids that show nothing
  function widen(items, empty, gap) {
    if (!items.some((item) => empty.has(item.id))) return items;
    const next = new Map(items.map((item) => [item.id, item]));
    for (const band of bandsOf(items.filter((item) => !item.cover))) {
      const seen = band.filter((item) => !empty.has(item.id));
      if (!seen.length || seen.length === band.length || seen.some((item) => ["picture", "name"].includes(item.id))) continue;
      const [left, right] = [Math.min(...band.map((item) => item.x)), Math.max(...band.map((item) => item.x + item.w))];
      const [from, to] = [Math.min(...seen.map((item) => item.x)), Math.max(...seen.map((item) => item.x + item.w))];
      const share = (right - left + gap) / (to - from + gap);
      if (share > 1) for (const item of seen) next.set(item.id, { ...item, x: left + (item.x - from) * share, w: (item.w + gap) * share - gap });
    }
    return items.map((item) => next.get(item.id));
  }
  // the items in bands: between two of them a line goes across the page and touches nothing
  function bandsOf(items) {
    const bands = [];
    let end = -1;
    for (const item of [...items].sort(downwards)) {
      if (bands.length && item.y < end) bands.at(-1).push(item); else bands.push([item]);
      end = Math.max(end, item.y + Math.max(1, item.h));
    }
    return bands;
  }

  // A name or a quote is often shorter than its block. What lands on the empty rest doesn't push it away: the block ends
  // before it. ink: id -> [from, to], where in its width an item shows something.
  function trim(items, me, gap, ink) {
    const seen = (item) => { const at = ink.get(item.id); return at ? { x: item.x + at[0], w: at[1] - at[0] } : item; };
    let mine = { ...me };
    const next = items.map((item) => {
      if (item.id === me.id || item.cover || !item.h || !inColumn(item, mine) || !inLine(item, mine)) return item;
      const [its, my] = [seen(item), seen(mine)];
      if (its.x + its.w + gap <= my.x) {
        const end = Math.max(its.x + its.w, Math.min(item.x + item.w, my.x - gap));
        const from = Math.max(mine.x, end + gap);
        mine = { ...mine, x: from, w: mine.w + mine.x - from };
        return { ...item, w: end - item.x };
      }
      if (my.x + my.w + gap <= its.x) {
        const end = Math.max(my.x + my.w, Math.min(mine.x + mine.w, its.x - gap));
        const from = Math.max(item.x, end + gap);
        mine = { ...mine, w: end - mine.x };
        return { ...item, x: from, w: item.w + item.x - from };
      }
      return item;
    });
    return { items: next, me: mine };
  }

  // One item put down (new, moved or of another size): what it lands on goes under it, unless it lands on the lower half
  // of that: then it goes under that itself. What stood under its old place moves up.
  function drop(all, put, gap, ink = null) {
    const { items, me } = ink && !put.cover ? trim(all, put, gap, ink) : { items: all, me: put };
    const old = items.find((item) => item.id === me.id);
    if (me.cover) return old ? items.map((item) => (item === old ? { ...me } : item)) : [{ ...me }, ...items];
    const closed = old ? settle(items, (item) => (item === old ? 0 : item.h), gap) : items;
    const covers = items.filter((item) => item.cover);
    const rest = closed.filter((item) => item.id !== me.id && !item.cover && item.h > 0).sort(downwards);
    const mine = { ...me };
    const under = () => rest.filter((item) => inColumn(item, mine) && inLine(item, mine));
    for (let round = 0; round < 60; round += 1) {
      const low = under().find((item) => mine.y > item.y + item.h / 2);
      if (!low) break;
      mine.y = bottom(low) + gap;
    }
    const first = under()[0];
    if (first && first.y < mine.y) {
      const was = mine.y;
      const hit = new Set(under());
      mine.y = first.y;
      if (under().some((item) => !hit.has(item))) mine.y = was;
    }
    const down = [mine];
    for (const item of rest) {
      const next = { ...item };
      for (let hit = down.find((other) => inColumn(other, next) && inLine(other, next)); hit; hit = down.find((other) => inColumn(other, next) && inLine(other, next))) next.y = bottom(hit) + gap;
      down.push(next);
    }
    // what shows nothing goes along with what stood under it
    const empty = closed.filter((item) => item.id !== me.id && !item.cover && !item.h).map((item) => {
      const by = rest.find((other) => inColumn(other, item) && other.y >= item.y);
      return by ? { ...item, y: item.y + down.find((other) => other.id === by.id).y - by.y } : item;
    });
    const there = new Map([...down, ...empty, ...covers].map((item) => [item.id, item]));
    return [...items.filter((item) => item !== old).map((item) => there.get(item.id)), mine];
  }
  // past the next one over or under it
  function step(items, id, by, gap) {
    const me = items.find((item) => item.id === id);
    const rest = settle(items, (item) => (item === me ? 0 : item.h), gap).filter((item) => item.id !== id && !item.cover && item.h && inColumn(item, me)).sort(downwards);
    const other = by < 0 ? rest.findLast((item) => item.y < me.y) : rest.find((item) => item.y >= me.y);
    return other ? drop(items, { ...me, y: by < 0 ? other.y : bottom(other) + gap }, gap) : items;
  }
  // An item pulled wider: what stands beside it gets narrower, down to its least width; there it ends. Gives all items back
  // with the widths they have then. The heights that follow from it are for settle.
  function stretch(items, me, { gap, least }) {
    const old = items.find((item) => item.id === me.id);
    const next = { ...me };
    const beside = me.cover ? [] : items.filter((item) => item !== old && !item.cover && item.h && inLine(item, old));
    const changed = new Map();
    for (const item of beside) {
      if (item.x >= old.x + old.w - 1) {
        const space = Math.min(gap, Math.max(0, item.x - old.x - old.w));
        next.w = Math.min(next.w, item.x + item.w - Math.min(least, item.w) - space - next.x);
      } else if (item.x + item.w <= old.x + 1) {
        const space = Math.min(gap, Math.max(0, old.x - item.x - item.w));
        const from = Math.max(next.x, item.x + Math.min(least, item.w) + space);
        next.w += next.x - from;
        next.x = from;
      }
    }
    for (const item of beside) {
      const end = item.x + item.w;
      if (item.x >= old.x + old.w - 1) { const x = Math.max(item.x, next.x + next.w + Math.min(gap, Math.max(0, item.x - old.x - old.w))); if (x !== item.x) changed.set(item.id, { ...item, x, w: end - x }); }
      else if (end <= old.x + 1) { const to = Math.min(end, next.x - Math.min(gap, Math.max(0, old.x - end))); if (to !== end) changed.set(item.id, { ...item, w: to - item.x }); }
    }
    return items.map((item) => (item === old ? next : changed.get(item.id) || item));
  }
  // where a dragged edge or side likes to stop: at a column of the canvas (24 of them), its middle, or in line with another block.
  // Gives { x, y } to add, and the lines to show. edges: which sides move ("" = all, the block is dragged)
  function snap(me, items, { width, gap }, reach, edges = "") {
    const others = items.filter((item) => item.id !== me.id && item.h && !item.cover);
    const step = (width + gap) / 24;
    const columns = Array.from({ length: 24 }, (_, index) => index * step);
    const best = (tries) => tries.reduce((nearest, next) => (Math.abs(next.by) <= reach && (!nearest || Math.abs(next.by) < Math.abs(nearest.by) - 0.01) ? next : nearest), null);
    const has = (edge) => !edges || edges.includes(edge);
    const right = me.x + me.w;
    const x = best([
      ...(has("w") ? [...others.map((item) => item.x), ...others.map((item) => item.x + item.w + gap), ...columns].map((line) => ({ by: line - me.x, line })) : []),
      ...(has("e") ? [...others.map((item) => item.x + item.w), ...others.map((item) => item.x - gap), ...columns.map((line) => line + step - gap)].map((line) => ({ by: line - right, line })) : []),
      ...(edges ? [] : [{ by: width / 2 - me.x - me.w / 2, line: width / 2 }]),
    ]);
    const y = best([
      ...(has("n") ? [0, ...others.map((item) => item.y), ...others.map((item) => bottom(item) + gap)].map((line) => ({ by: line - me.y, line })) : []),
      ...(has("s") ? others.map(bottom).map((line) => ({ by: line - bottom(me), line })) : []),
    ]);
    return { x: x?.by || 0, y: y?.by || 0, lines: { x: x?.line, y: y?.line } };
  }

  // ---- the page's items. device: "at" (the wide canvas) or "phone"
  const partsOf = (page) => (hasTabs(page) ? ["all", ...TABS] : ["all"]);
  const inPart = (page, part) => (item) => !hasTabs(page) || item.on === part;
  function itemsOf(page, device) {
    const seen = page.blocks.filter((block) => !block.hidden);
    const wide = seen.map((block) => itemOf(block, block.at));
    if (device === "at") return wide;
    const made = partsOf(page).flatMap((part) => toPhone(wide.filter(inPart(page, part)), page));
    if (!page.phoneOwn) return made;
    // what came to the page since then stands after the one it follows
    let items = seen.filter((block) => block.phone).map((block) => itemOf(block, block.phone));
    for (const [index, item] of made.entries()) {
      if (find(page, item.id).phone) continue;
      const before = made.slice(0, index).findLast((other) => other.on === item.on && !other.cover);
      const over = before && items.find((other) => other.id === before.id);
      const part = items.filter(inPart(page, item.on));
      items = [...items.filter((other) => !part.includes(other)), ...drop(part, { ...item, x: 0, w: CANVAS.phone.width, y: over ? bottom(over) + CANVAS.phone.gap : 0 }, CANVAS.phone.gap)];
    }
    return items;
  }
  // The phone's canvas from the wide one: band after band, each block as wide as the phone; of blocks beside each other the widest
  // goes first. The picture stays small, with the name beside it, before all else in their band.
  function toPhone(items, page) {
    const { width, gap } = CANVAS.phone;
    const typeOf = (item) => find(page, item.id).type;
    const cover = items.find((item) => item.cover);
    const out = [];
    let y = 0;
    let onIt = null;
    const leave = () => { if (onIt) { out.push({ ...cover, x: 0, y: onIt.top, w: width, h: y - gap + 14 - onIt.top }); y += 14; onIt = null; } };
    const bands = bandsOf(items.filter((item) => !item.cover));
    if (cover && !items.some((item) => !item.cover && item.h && onCover(cover, item))) { out.push({ ...cover, x: 0, y: 0, w: width, h: Math.max(80, (cover.h * width) / cover.w) }); y = out[0].h + gap; }
    for (const band of bands) {
      const lies = Boolean(cover && band.some((item) => item.h && onCover(cover, item)));
      if (!lies) leave(); else if (!onIt) { onIt = { top: y }; y += 14; }
      const inset = onIt ? 12 : 0;
      const columns = [];
      let end = -1;
      for (const item of [...band].sort((a, b) => a.x - b.x || a.y - b.y)) {
        if (columns.length && item.x < end) columns.at(-1).push(item); else columns.push([item]);
        end = Math.max(end, item.x + item.w);
      }
      const wide = (column) => Math.max(...column.map((item) => item.x + item.w)) - Math.min(...column.map((item) => item.x));
      if (band[0].on !== "all" || !hasTabs(page)) columns.sort((a, b) => wide(b) - wide(a) || a[0].x - b[0].x);
      const picture = band.find((item) => typeOf(item) === "picture" && item.h);
      const beside = picture ? band.filter((item) => ["name", "social"].includes(typeOf(item))).sort((a, b) => typeOf(a).localeCompare(typeOf(b))) : [];
      if (beside.length) {
        out.push({ ...picture, sized: undefined, x: inset, y: y + 8, w: 104, h: 104 });
        let down = y;
        for (const item of beside) { out.push({ ...item, sized: undefined, x: inset + 118, y: down, w: width - inset * 2 - 118 }); down += item.h ? item.h + 10 : 0; }
        y = Math.max(y + 112 + gap, down - 10 + gap);
      }
      for (const item of columns.flatMap((column) => [...column].sort(downwards))) {
        if (beside.length && (beside.includes(item) || item === picture)) continue;
        const type = typeOf(item);
        const w = type === "picture" ? 132 : width - inset * 2;
        const h = item.sized && type === "photo" ? (item.h * w) / item.w : item.h;
        out.push({ ...item, sized: item.sized && (SCROLLS.has(type) || type === "photo") ? true : undefined, x: inset + (type === "picture" ? (width - inset * 2 - w) / 2 : 0), y, w, h });
        if (h) y += h + gap;
      }
    }
    leave();
    return out;
  }
  // items back into the page; what isn't among them stays as it is
  function keep(page, device, items) {
    const own = device === "phone" && !page.phoneOwn ? { ...page, phoneOwn: true, blocks: page.blocks.map((block) => { const item = itemsOf(page, "phone").find(({ id }) => id === block.id); return item ? { ...block, phone: placeOf(item) } : block; }) } : page;
    const places = new Map(items.map((item) => [item.id, item]));
    return { ...own, blocks: own.blocks.map((block) => { const item = places.get(block.id); return item ? { ...block, on: item.on, [device]: placeOf(item) } : block; }) };
  }
  const likeWide = (page) => { const { phoneOwn, ...rest } = page; return { ...rest, blocks: page.blocks.map(({ phone, ...block }) => block) }; };
  // the same change on both canvases; the phone's only when it has its own
  const onBoth = (page, change) => (page.phoneOwn ? ["at", "phone"] : ["at"]).reduce((next, device) => keep(next, device, change(itemsOf(next, device), CANVAS[device], device)), page);

  // ---- blocks come and go
  const change = (page, id, values) => ({ ...page, blocks: page.blocks.map((block) => (block.id === id ? without({ ...block, ...values }) : block)) });
  function hide(page, id) {
    const block = find(page, id);
    if (!block || block.hidden) return page;
    if (id === "tabs") return joinTabs(page);
    const part = inPart(page, block.on);
    const closed = onBoth(page, (items, { gap }) => settle(items.filter(part), (item) => (item.id === id ? 0 : item.h), gap).filter((item) => item.id !== id));
    return change(closed, id, { hidden: true });
  }
  const remove = (page, id) => { const gone = hide(page, id); return { ...gone, blocks: gone.blocks.filter((block) => block.id !== id) }; };
  // Back on the page, where it was; a new one at { on, y }, else at the end of its tab.
  function show(page, id, { on = "", y = -1 } = {}) {
    const block = find(page, id);
    if (!block?.hidden) return page;
    if (id === "tabs") return splitTabs(page);
    const { hidden, ...seen } = block;
    const part = on || seen.on || homeOf(block);
    const { width, gap } = CANVAS.at;
    const there = itemsOf(page, "at").filter(inPart(page, part));
    const w = NEW_WIDTH[block.type] || width;
    const end = there.length ? Math.max(...there.map(bottom)) + gap : 0;
    const at = seen.at || [0, y >= 0 ? y : end, w, ABOUT_HIGH[block.type] || 200];
    const next = { ...page, blocks: page.blocks.map((other) => (other === block ? { ...seen, on: part, at } : other)) };
    const placed = keep(next, "at", drop(there, itemOf({ ...block, on: part }, at), gap));
    if (!page.phoneOwn || !seen.phone) return placed;
    return keep(placed, "phone", drop(itemsOf(page, "phone").filter(inPart(page, part)), itemOf({ ...block, on: part }, seen.phone), CANVAS.phone.gap));
  }
  // a new block of the player's: { page, id }, or null when there are enough
  function add(page, type, values = {}, where = {}) {
    const own = page.blocks.filter(isOwn);
    if (own.length >= OWN_MAX) return null;
    const used = own.filter((block) => block.type === type).map((block) => Number(block.id.split("-")[1]));
    const id = `${type}-${Math.max(0, ...used) + 1}`;
    return { page: show({ ...page, blocks: [...page.blocks, { id, type, ...values, hidden: true }] }, id, where), id };
  }
  // to another tab, at its end
  function toTab(page, id, on) {
    if (!hasTabs(page) || find(page, id).on === on) return page;
    const { at, phone, ...block } = find(hide(page, id), id);
    const moved = { ...hide(page, id), blocks: hide(page, id).blocks.map((other) => (other.id === id ? { ...block, on } : other)) };
    const next = show(moved, id, { on });
    return change(next, id, { at: [at[0], find(next, id).at[1], ...at.slice(2)] });
  }
  // the tabs away: all on one long page, a tab under the other; and back: every block on its tab again
  const spread = (items, gap) => {                      // without the holes the others left
    let end = 0;
    return bandsOf(items).flatMap((band, index) => {
      const top = Math.min(...band.map((item) => item.y));
      const by = (index ? end + gap : 0) - top;
      end = Math.max(...band.map(bottom)) + by;
      return band.map((item) => ({ ...item, y: item.y + by }));
    });
  };
  function joinTabs(page) {
    const joined = onBoth(page, (items, { gap }) => {
      let top = 0;
      return ["all", ...TABS].flatMap((part) => {
        const own = items.filter((item) => item.on === part && item.id !== "tabs");
        if (!own.length) return [];
        const moved = own.map((item) => ({ ...item, y: item.y + top }));
        top = Math.max(...moved.map(bottom)) + gap;
        return moved;
      });
    });
    return change(joined, "tabs", { hidden: true });
  }
  function splitTabs(page) {
    const { gap, width } = CANVAS.at;
    const split = onBoth(page, (items, canvas) => ["all", ...TABS].flatMap((part) => { const own = items.filter((item) => item.on === part); return part === "all" ? own : spread(own, canvas.gap); }));
    const top = Math.max(0, ...split.blocks.filter((block) => !block.hidden && block.on === "all").map((block) => block.at[1] + block.at[3] + gap));
    return { ...split, blocks: split.blocks.map((block) => (block.id === "tabs" ? without({ ...block, hidden: undefined, phone: undefined, on: "all", at: [0, top, width, ABOUT_HIGH.tabs] }) : block)) };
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
  // Rows with columns ({ tab, widths, cover, tall, place, cols }) as places on the canvas: the ready-made arrangements, and
  // the pages from before.
  const ROW_HEIGHTS = { short: 308, medium: 468, tall: 708 };
  function toFree(page, { rows, hidden }) {
    const { width, gap } = CANVAS.at;
    const tabs = !hidden.some((block) => block.id === "tabs");
    const ends = new Map();
    const placed = [];
    const look = { ...page.look };
    let cover = null;
    for (const row of rows) {
      const part = tabs ? row.tab : "all";
      const top = ends.get(part) ?? 0;
      const [side, pad, between] = row.cover ? [look.cover || look.background === "plain" ? 26 : 8, 26, 10] : [0, 0, gap];
      const room = width - side * 2 + gap;
      const columns = row.cols.map((blocks) => blocks.map((block) => ({ block, h: ROW_HEIGHTS[block.height] || ABOUT_HIGH[block.type] })));
      const high = columns.map((blocks) => blocks.reduce((sum, { h }) => sum + h + between, -between));
      const inside = Math.max(0, ...high, row.cover ? { low: 0, tall: 360 }[row.tall] ?? 168 : 0);
      columns.forEach((blocks, col) => {
        const x = side + (row.widths.slice(0, col).reduce((sum, share) => sum + share, 0) * room) / 12;
        const stand = (blocks.length === 1 && blocks[0].block.stand) || (row.cover ? row.place || "bottom" : "top");
        let y = top + pad + { top: 0, middle: 0.5, bottom: 1 }[stand] * (inside - Math.max(0, high[col]));
        for (const { block: { height, stand: _, row: __, col: ___, ...block }, h } of blocks) {
          placed.push({ ...block, on: row.tab, at: placeOf({ x, y, w: (row.widths[col] * room) / 12 - gap, h, sized: Boolean(height) }) });
          y += h + between;
        }
      });
      if (row.cover) cover = [0, top, width, inside + pad * 2];
      if (row.cover || columns.some((blocks) => blocks.length)) ends.set(part, top + inside + pad * 2 + (row.cover ? 0 : gap) + (row.cover && !look.cover ? 18 : row.cover ? gap : 0));
    }
    const gone = hidden.filter((block) => block.id !== "cover").map(({ height, stand, row, col, ...block }) => ({ ...block, hidden: true }));
    if (cover && !look.cover && look.background === "plain") look.cover = "color";
    const { rows: _, ...rest } = page;
    return { ...rest, v: 3, look, blocks: [{ ...usual("cover"), on: "all", at: cover || [0, 0, width, ABOUT_HIGH.cover], ...(cover && look.cover ? {} : { hidden: true }) }, ...placed, ...gone] };
  }
  // the same blocks in another arrangement: what the player hid stays hidden, and nothing they wrote changes
  function arrange(page, key) {
    const { rows, tabs } = ARRANGEMENTS[key];
    const have = new Map(page.blocks.map(({ at, phone, on, ...block }) => [block.id, block]));
    for (const id of SITE_IDS) if (!have.has(id)) have.set(id, { ...usual(id), ...(id === "share" ? { hidden: true } : {}) });
    const { hidden: _, ...bar } = have.get("tabs");
    have.set("tabs", tabs ? bar : { ...bar, hidden: true });
    have.delete("cover");
    const own = [...have.values()].filter((block) => isOwn(block) && !block.hidden).map((block) => block.id);
    const used = new Set();
    const state = { hidden: [...have.values()].filter((block) => block.hidden), rows: rows.map(([tab, widths, cols, values = {}]) => ({ tab, widths: [...widths], ...values,
      cols: cols.map((ids) => ids.flatMap((id) => (id === "own" ? own : [id])).filter((id) => !have.get(id).hidden).map((id) => { used.add(id); return have.get(id); })) })) };
    for (const row of state.rows) if (!row.cover) for (let col = row.cols.length - 1; col >= 0; col -= 1) if (!row.cols[col].length && row.cols.length > 1) {
      const [width] = row.widths.splice(col, 1);
      row.cols.splice(col, 1);
      row.widths[Math.max(0, col - 1)] += width;
    }
    for (const block of have.values()) if (!block.hidden && !used.has(block.id)) state.rows.push({ tab: homeOf(block), widths: [12], cols: [[block]] });
    const { phoneOwn, ...rest } = page;
    return toFree(rest, state);
  }
  const LOOK = { background: "plains", color: "mint", font: "classic", back: "glass", bar: "plain", corners: "round", cover: "" };
  function start() {
    return arrange({ v: 3, look: { ...LOOK }, status: "", links: [], headline: "", line: "", blocks: [] }, "tabs");
  }

  // ---- a page from before the rows: { look, blocks: [{ id, type, size, column, height, hidden, ... }] } on four tabs. The order,
  // the parts side by side and what was hidden stay; the site's own parts stand where they stood, beside the first ones.
  const SPAN = { third: 4, half: 6, wide: 8, full: 12 };
  function fromOld(old) {
    const { tabbed, look = {}, ...rest } = old;
    const photos = old.blocks.find((block) => block.id === "photos");
    const page = { ...rest, v: 3, look: { ...LOOK, ...look, cover: photos?.cover && !photos.hidden ? `photo:${photos.cover}` : "" }, rows: [], blocks: [] };
    const bare = ({ size, column, ...block }) => block;
    const named = new Set(old.blocks.map((block) => block.id));
    const site = (...ids) => ids.map(usual);
    const all = [...old.blocks, ...site("about", "trophies", "photos", "interlink", "sim", "eggheist", "collection", "history").filter((block) => !named.has(block.id))];
    const state = { hidden: [...all.filter((block) => block.hidden).map(bare), { ...usual("share"), hidden: true }, { ...usual("cover"), hidden: true }], rows: [
      { tab: "all", widths: [2, 6, 4], cover: true, cols: [site("picture"), site("name", "social"), site("quote")] },
      { tab: "all", widths: [12], cols: [site("numbers")] }, { tab: "all", widths: [12], cols: [site("tabs")] },
    ] };
    const beside = { overview: site("facts", "badges"), season: site("places"), collection: [], photos: [] };
    for (const tab of TABS) {
      const mine = all.filter((block) => !block.hidden && homeOf(block) === tab);
      const rows = [];
      for (let index = 0; index < mine.length;) {
        const group = [mine[index]];
        let sum = SPAN[mine[index].size] || 12;
        while (mine[index + group.length] && group.length < 3 && sum + (SPAN[mine[index + group.length].size] || 12) <= 12) {
          sum += SPAN[mine[index + group.length].size] || 12;
          group.push(mine[index + group.length]);
        }
        index += group.length;
        if (group.length > 1) {
          group.sort((a, b) => (a.column ?? 0) - (b.column ?? 0));
          const widths = group.map((block) => SPAN[block.size] || 12);
          widths[widths.length - 1] += 12 - sum;
          rows.push({ tab, widths, cols: group.map((block) => [bare(block)]) });
        } else if (rows.at(-1)?.widths.length === 1) rows.at(-1).cols[0].push(bare(group[0]));
        else rows.push({ tab, widths: [12], cols: [[bare(group[0])]] });
      }
      if (tab === "collection") {
        if (rows[0]?.widths.length === 1) rows[0].cols[0].unshift(...site("stats")); else rows.unshift({ tab, widths: [12], cols: [site("stats")] });
      }
      if (beside[tab].length) {
        const wide = rows.find((row) => row.widths.length === 1);
        if (wide) { wide.widths = [8, 4]; wide.cols.push(beside[tab]); } else rows.push({ tab, widths: beside[tab].map(() => 12 / beside[tab].length), cols: beside[tab].map((block) => [block]) });
      }
      state.rows.push(...rows);
    }
    return toFree(page, state);
  }
  // a page of rows (v: 2), from the editor before this one
  function fromRows(page) {
    const blocks = page.blocks.map((block) => ({ ...block }));
    return toFree({ ...page, look: { ...LOOK, ...page.look } }, { hidden: blocks.filter((block) => block.hidden),
      rows: page.rows.map((row, index) => ({ ...row, cols: row.widths.map((_, col) => blocks.filter((block) => !block.hidden && block.row === index && block.col === col)) })) });
  }
  // the page to draw from what is saved; a block of the site that a saved page doesn't know yet waits in the list
  function pageOf(saved, old = null) {
    if (![2, 3].includes(saved?.v)) return saved || old ? fromOld(saved || old) : start();
    const page = saved.v === 2 ? fromRows(structuredClone(saved)) : structuredClone(saved);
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
  // the cover's picture, and the cover itself with it: "" takes it off the page
  function setCover(page, cover) {
    const next = { ...page, look: { ...page.look, cover } };
    return cover ? show(next, "cover") : hide(next, "cover");
  }
  function dress(page, key) {
    const { look: { cover, ...look } } = LOOKS[key];
    const own = /^(?:photo|card):/u;
    const next = { ...page, look: { ...page.look, ...look, ...(own.test(page.look.background) ? { background: page.look.background } : {}) }, blocks: page.blocks.map((block) => Object.fromEntries(Object.entries(block).filter(([name]) => !LOOKED.includes(name)))) };
    return own.test(page.look.cover || "") ? next : setCover(next, cover);
  }
  // everything as on a new page; what the player wrote and picked stays
  const startOver = (page) => {
    const blocks = page.blocks.map(({ hidden, back, bar, font, color, scale, align, pick, ...block }) => ({ ...block, ...(block.id === "share" ? { hidden: true } : {}), ...(block.id === "tabs" ? { align: "center" } : {}) }));
    return arrange({ ...page, look: { ...LOOK, ...(page.look.picture ? { picture: page.look.picture } : {}) }, blocks }, "tabs");
  };
  return { TABS, CANVAS, OWN, OWN_MAX, SITE, SITE_IDS, SCROLLS, LOOK, LOOKS, ARRANGEMENTS, isOwn, homeOf, find, hasTabs, inPart, settle, widen, drop, step, stretch, snap, onCover, itemsOf, keep, likeWide,
    change, hide, show, remove, add, toTab, arrange, start, fromOld, pageOf, setCover, dress, startOver };
})();
window.AniiProfileBlocks = AniiProfileBlocks;
