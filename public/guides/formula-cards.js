// game-audit: n/a draws a guide's formula cards; the formulas themselves come with the guide
// The formula cards of a guide section (section.formulas, guide-page.js): a name, what it is for, the maths in plain
// lines, its inputs, graphs, a table of examples, and the code to open. A card: { ids, name, use, math: [line], where:
// [[name, value]], charts: [{ x, xs: [number], series: [{ name, ys: [number] }], mark: { x, text } }], table, note, basis, fixed, changed, used: [where the game
// uses it], server: "why it has none", code }.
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
    return value.toLocaleString(window.AniipediaI18n?.intlLocale, { maximumFractionDigits: size >= 100 ? 0 : size >= 10 ? 1 : size >= 1 ? 2 : 3 });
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
    if (data.mark) {                                           // a point worth knowing, e.g. where a boost stops growing
      const x = px(data.mark.x);
      plot.append(svg("line", { class: "formula-mark", x1: x, x2: x, y1: PAD.top, y2: H - PAD.bottom }));
      const label = svg("text", { class: "formula-mark-text", x: x - 6, y: high > 0 ? H - PAD.bottom - 8 : PAD.top + 18, "text-anchor": "end" });
      label.textContent = data.mark.text;
      plot.append(label);
    }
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
    if (card.code) {                                           // Developer Mode only: the public guide has no code
      const code = el("details", "formula-more");
      const source = el("pre", "formula-code");
      source.append(el("code", "", card.code));
      code.append(el("summary", "", "The game's code"), source);
      node.append(code);
    }
    return node;
  }

  window.AniilogsFormulaCards = Object.freeze({ render, chart });
})();
