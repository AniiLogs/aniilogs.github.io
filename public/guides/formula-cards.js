// game-audit: n/a draws a guide's formula cards; the formulas themselves come with the guide
// The formula cards of a guide section (section.formulas, guide-page.js): a name, what it is for, the maths in plain
// lines, its inputs, graphs, a table of examples, and the code to open. A card: { ids, name, use, math: [line], where:
// [[name, value]], charts: [{ x, xs: [number], series: [{ name, ys: [number] }] }], table, note, basis, fixed, changed, used: [where the game
// uses it], server: "why it has none", code }. renderSkills draws a searchable list of skills (skill rows below).
(() => {
  "use strict";
  const SVG = "http://www.w3.org/2000/svg";
  const W = 400;
  const H = 190;
  const PAD = Object.freeze({ left: 52, right: 14, top: 10, bottom: 26 });

  function el(tag, className = "", text = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== "") node.textContent = text;
    return node;
  }
  function svg(tag, attributes = {}) {
    const node = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    return node;
  }
  function number(value) {
    const size = Math.abs(value);
    return value.toLocaleString("en-US", { maximumFractionDigits: size >= 100 ? 0 : size >= 10 ? 1 : size >= 1 ? 2 : 3 });
  }

  // Round steps that cover low..high with about four lines
  function ticks(low, high) {
    const span = high - low || Math.abs(high) || 1;
    const rough = span / 4;
    const power = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * power).find((k) => k >= rough);
    const out = [];
    for (let at = Math.ceil(low / step - 1e-9) * step; at <= high + step * 1e-6; at += step) out.push(Math.abs(at) < step * 1e-6 ? 0 : at);
    return out;
  }

  function chart(data, title) {
    const box = el("figure", "formula-chart");
    const ys = data.series.flatMap((line) => line.ys);
    let low = Math.min(0, ...ys);
    let high = Math.max(0, ...ys);
    if (low === high) high = low + 1;
    const marks = ticks(low, high);
    high = Math.max(high, marks.at(-1));
    const [x0, x1] = [data.xs[0], data.xs.at(-1)];
    const px = (x) => PAD.left + (W - PAD.left - PAD.right) * ((x - x0) / (x1 - x0 || 1));
    const py = (y) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - (y - low) / (high - low));
    const plot = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${title}: ${data.series.map((line) => line.name).join(", ")} by ${data.x}` });
    for (const y of marks) {
      plot.append(svg("line", { class: y === 0 ? "formula-axis" : "formula-grid", x1: PAD.left, x2: W - PAD.right, y1: py(y), y2: py(y) }));
      const label = svg("text", { class: "formula-tick", x: PAD.left - 7, y: py(y) + 4, "text-anchor": "end" });
      label.textContent = number(y);
      plot.append(label);
    }
    for (const x of ticks(x0, x1)) {
      const label = svg("text", { class: "formula-tick", x: px(x), y: H - 8, "text-anchor": px(x) > W - 30 ? "end" : "middle" });
      label.textContent = number(x);
      plot.append(label);
    }
    data.series.forEach((line, i) => {
      plot.append(svg("path", { class: `formula-line is-${i + 1}`, d: line.ys.map((y, k) => `${k ? "L" : "M"}${px(data.xs[k]).toFixed(1)} ${py(y).toFixed(1)}`).join("") }));
    });
    // the values at the pointer (or finger), and the line there
    const at = svg("line", { class: "formula-at", y1: PAD.top, y2: H - PAD.bottom, visibility: "hidden" });
    plot.append(at);
    const read = el("p", "formula-read");
    const legend = () => {
      read.replaceChildren(el("span", "formula-x", data.x), ...data.series.map((line, i) => named(i, line.name)));
    };
    const named = (i, text) => {
      const item = el("span", "formula-key", text);
      item.prepend(el("i", `is-${i + 1}`));
      return item;
    };
    const show = (event) => {
      const rect = plot.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * W;
      let k = 0;
      data.xs.forEach((value, i) => { if (Math.abs(px(value) - x) < Math.abs(px(data.xs[k]) - x)) k = i; });
      at.setAttribute("x1", px(data.xs[k]));
      at.setAttribute("x2", px(data.xs[k]));
      at.setAttribute("visibility", "visible");
      read.replaceChildren(el("span", "formula-x", `${data.x}: ${number(data.xs[k])}`), ...data.series.map((line, i) => named(i, `${line.name}: ${number(line.ys[k])}`)));
    };
    plot.addEventListener("pointermove", show);
    plot.addEventListener("pointerdown", show);
    plot.addEventListener("pointerleave", () => { at.setAttribute("visibility", "hidden"); legend(); });
    legend();
    box.append(plot, read);
    return box;
  }

  // card: above; tools: { renderTable, basisBadge } from guide-page.js
  function render(card, tools) {
    const node = el("article", "formula-card");
    const head = el("header", "formula-head");
    head.append(el("h3", "", card.name));
    if (card.basis) head.append(tools.basisBadge(card.basis));
    if (card.ids.length) head.append(el("span", "formula-ids", card.ids.length > 6 ? `${card.ids[0]} to ${card.ids.at(-1)}` : card.ids.join(", ")));
    node.append(head);
    if (card.changed) node.append(el("p", "formula-changed", card.changed));
    if (card.use) node.append(el("p", "", card.use));
    const math = el("div", "formula-math");
    card.math.forEach((line) => math.append(el("div", /^\s/u.test(line) ? "is-more" : "", line.trim())));
    node.append(math);
    if (card.where?.length) {
      const list = el("dl", "formula-where");
      card.where.forEach(([name, value]) => list.append(el("dt", "", name), el("dd", "", value)));
      node.append(list);
    }
    if (card.charts?.length) {
      const charts = el("div", "formula-charts");
      card.charts.forEach((data) => charts.append(chart(data, card.name)));
      node.append(charts);
    } else if (card.fixed) node.append(el("p", "formula-fixed", "Always the same, whatever goes in: nothing to draw."));
    if (card.table?.rows?.length) {
      const table = el("details", "formula-more");
      table.append(el("summary", "", "Numbers"), tools.renderTable(card.table));
      node.append(table);
    }
    if (card.note) node.append(el("p", "guide-note", card.note));
    if (card.used?.length) node.append(el("p", "formula-used", `Used by ${card.used.join(" · ")}`));
    if (card.server) node.append(el("p", "formula-used", card.server));
    const code = el("details", "formula-more");
    const source = el("pre", "formula-code");
    source.append(el("code", "", card.code || ""));
    code.append(el("summary", "", "The game's code"), source);
    node.append(code);
    return node;
  }

  // Skills: { groups: [{ id, title, note, rows: [{ n: name, w: [Aniimo], d: the game's text, r: "team" | "party", l: lines }] }] };
  // a line: [who, what, seconds, when, graph]
  const range = (to, steps = 24) => Array.from({ length: steps + 1 }, (_, i) => (to * i) / steps);
  const SHARES = { hp: ["Max HP", 30000], dmg: ["Damage dealt", 10000], loss: ["Missing HP", 30000], cur: ["Current HP", 30000], def: ["DEF", 1000] };
  const DEF = 300;
  function skillCharts(lines) {
    const found = new Map();                                   // one graph for each kind of input, up to 4 lines each
    const put = (key, x, xs, name, ys) => {
      let n = 0;
      while (found.get(`${key}${n}`)?.series.length >= 4) n += 1;
      const data = found.get(`${key}${n}`) || { x, xs, series: [] };
      if (data.series.some((line) => line.name === name)) return;
      data.series.push({ name, ys });
      found.set(`${key}${n}`, data);
    };
    const longest = Math.max(0, ...lines.filter((line) => line[4]?.k === "boost").map((line) => line[2]));
    for (const [, what, seconds, when, g] of lines) {
      if (!g) continue;
      const name = when ? `${what} (${when})` : what;
      if (g.k === "hit") {
        const xs = range(2000);
        put("hit", `ATK, against ${DEF} DEF`, xs, g.r ? `${name}, a power of 10` : name, xs.map((atk) => Math.max(atk - DEF, atk / 10) * g.m));
      } else if (g.k === "boost" && seconds > 0) {
        const xs = range(longest * 1.25, 80);
        put(`boost${g.p}`, "Seconds since it was used", xs, name, xs.map((s) => (s <= seconds ? g.v : 0)));
      } else if (g.k === "share") {
        const [x, to] = SHARES[g.s] || SHARES.hp;
        const xs = range(to);
        put(`share${g.s}`, x, xs, name, xs.map((value) => value * g.m));
      } else if (g.k === "curve") put(`curve${g.x}${g.p}`, g.x, g.xs, name, g.ys);
    }
    return [...found.values()];
  }

  const REACH = { team: "Teammates too", party: "Own Aniimo only" };
  function skillRow(row) {
    const node = el("details", "skill-formula");
    const head = el("summary");
    head.append(el("strong", "", row.n), el("span", "skill-who", (row.w || []).join(", ")));
    if (row.r) head.append(el("span", `skill-reach is-${row.r}`, REACH[row.r]));
    head.append(el("span", "skill-short", [...new Set(row.l.map((line) => line[1]))].slice(0, 2).join(" · ")));
    node.append(head);
    node.addEventListener("toggle", () => {
      if (!node.open || node.childElementCount > 1) return;
      if (row.d) node.append(el("p", "skill-text", row.d));
      const list = el("ul", "skill-lines");
      for (const [who, what, seconds, when] of row.l) {
        const item = el("li");
        item.append(el("strong", "", what), document.createTextNode([` to ${who}`, seconds > 0 ? `for ${number(seconds)} s` : "", when].filter(Boolean).join(", ")));
        list.append(item);
      }
      node.append(list);
      const charts = el("div", "formula-charts");
      skillCharts(row.l).forEach((data) => charts.append(chart(data, row.n)));
      if (charts.childElementCount) node.append(charts);
    });
    return node;
  }

  const SHOWN = 40;
  function renderSkills(data) {
    const box = el("div", "skill-list");
    const bar = el("div", "skill-bar");
    const pick = el("select");
    pick.setAttribute("aria-label", "Kind");
    data.groups.forEach((group) => {
      const option = el("option", "", `${group.title} (${group.rows.length})`);
      option.value = group.id;
      pick.append(option);
    });
    const search = el("input");
    Object.assign(search, { type: "search", placeholder: "Skill, Aniimo or effect" });
    search.setAttribute("aria-label", "Search skills, Aniimo or effects");
    bar.append(pick, search);
    const note = el("p", "skill-note");
    const rows = el("div");
    const more = el("button", "skill-more", "Show more");
    more.type = "button";
    let found = [];
    let shown = 0;
    const next = () => {
      rows.append(...found.slice(shown, shown + SHOWN).map(skillRow));
      shown += SHOWN;
      more.hidden = shown >= found.length;
    };
    const draw = () => {
      const group = data.groups.find((one) => one.id === pick.value);
      const words = search.value.toLowerCase().split(/\s+/u).filter(Boolean);
      const text = (row) => `${row.n} ${(row.w || []).join(" ")} ${row.l.map((line) => line[1]).join(" ")}`.toLowerCase();
      found = words.length ? group.rows.filter((row) => words.every((word) => text(row).includes(word))) : group.rows;
      note.textContent = found.length ? group.note : "Nothing found here. Try another kind above.";
      rows.replaceChildren();
      shown = 0;
      next();
    };
    pick.addEventListener("change", draw);
    search.addEventListener("input", draw);
    more.addEventListener("click", next);
    draw();
    box.append(bar, note, rows, more);
    return box;
  }

  window.AniilogsFormulaCards = Object.freeze({ render, renderSkills });
})();
