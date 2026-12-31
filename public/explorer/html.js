// h`<b class="${name}">${text}</b>`: elements from markup written in our own code, with values put in safely.
//
// The markup (the template's fixed part) is read by the small parser below, never by the browser's HTML parser, and a
// value is never read as markup: in a text place it becomes text (or is the element or list of elements it is), in an
// attribute it is only that attribute's value. So a team's name or a text of the game can't become an element.
//
// Values between tags: text, a number, an element, a list of these; null, undefined, true and false are nothing.
// Values in an attribute: alone (hidden=${on}) false, null and undefined leave the attribute out and true sets it empty;
// inside a longer value they are nothing. on… attributes are refused: actions go by data-do (team-columns.js).
// White space with a line break in it is dropped, so that a template can be written over several lines; a sentence has
// to stay on one line.
(() => {
  "use strict";

  const SVG = "http://www.w3.org/2000/svg";
  const VOID = new Set(["area", "br", "col", "hr", "img", "input", "link", "source", "track", "wbr", "use", "path", "circle", "line", "polygon", "polyline", "rect"]);
  const HOLE = "\uE000"; // stands for a value while a template is read; it is in no text of ours
  const plans = new WeakMap();

  // A template's fixed part as a tree, read once: { tag, attrs: [[name, parts]], kids } | { text } | { hole: index }.
  // parts: what an attribute's value is made of, texts and { hole }.
  function read(strings) {
    const source = strings.join(HOLE);
    const root = { kids: [] };
    const open = [root];
    let at = 0;
    let holes = 0;
    const fail = (why) => { throw new Error(`Template: ${why} near "${source.slice(Math.max(0, at - 30), at + 30).replaceAll(HOLE, "${…}")}"`); };
    const parts = (text) => {
      const out = [];
      text.split(HOLE).forEach((piece, index) => {
        if (index) out.push({ hole: holes++ });
        if (piece) out.push(piece);
      });
      return out;
    };
    const entities = (text) => text.replace(/&(amp|lt|gt|quot|nbsp|shy);/gu, (_, name) => ({ amp: "&", lt: "<", gt: ">", quot: "\"", nbsp: "\u00a0", shy: "\u00ad" }[name]));
    while (at < source.length) {
      const here = open[open.length - 1];
      if (source[at] !== "<") {
        const end = source.indexOf("<", at);
        const text = source.slice(at, end < 0 ? source.length : end);
        at = end < 0 ? source.length : end;
        parts(text.replace(/\s*\n\s*/gu, "")).forEach((piece) => here.kids.push(typeof piece === "string" ? { text: entities(piece) } : piece));
        continue;
      }
      if (source[at + 1] === "/") {
        const end = source.indexOf(">", at);
        const name = source.slice(at + 2, end).trim();
        if (open.length < 2 || here.tag !== name) fail(`</${name}> closes <${here.tag || "nothing"}>`);
        open.pop();
        at = end + 1;
        continue;
      }
      const tag = /^<([a-zA-Z][\w-]*)/u.exec(source.slice(at, at + 40))?.[1];
      if (!tag) fail("no tag");
      if (/^(?:script|style|iframe|object|embed)$/iu.test(tag)) fail(`<${tag}> isn't allowed`);
      at += tag.length + 1;
      const node = { tag, attrs: [], kids: [] };
      here.kids.push(node);
      for (;;) {
        while (/\s/u.test(source[at] || "")) at += 1;
        if (at >= source.length) fail(`<${tag}> isn't finished`);
        if (source[at] === ">" || source.startsWith("/>", at)) {
          const closed = source[at] === "/";
          at += closed ? 2 : 1;
          if (!closed && !VOID.has(tag)) open.push(node);
          break;
        }
        const name = /^[^\s=/>"']+/u.exec(source.slice(at, at + 80))?.[0];
        if (!name || name.includes(HOLE)) fail("a value can't be an attribute's name");
        if (/^on/iu.test(name)) fail(`${name} isn't allowed`);
        at += name.length;
        if (source[at] !== "=") {
          node.attrs.push([name, [""]]);
          continue;
        }
        at += 1;
        const quote = source[at];
        let value;
        if (quote === "\"" || quote === "'") {
          const end = source.indexOf(quote, at + 1);
          if (end < 0) fail(`${name} isn't finished`);
          value = source.slice(at + 1, end);
          at = end + 1;
        } else {
          value = /^[^\s>]+/u.exec(source.slice(at))?.[0] || "";
          at += value.length;
        }
        node.attrs.push([name, parts(value).map((piece) => (typeof piece === "string" ? entities(piece) : piece))]);
      }
    }
    if (open.length > 1) fail(`<${open[open.length - 1].tag}> isn't closed`);
    return root;
  }

  function put(parent, value) {
    if (value === null || value === undefined || value === true || value === false || value === "") return;
    if (Array.isArray(value)) value.forEach((item) => put(parent, item));
    else if (value.nodeType) parent.append(value);
    else parent.append(document.createTextNode(String(value)));
  }

  function attribute(node, name, parts, values) {
    const alone = parts.length === 1 && typeof parts[0] === "object";
    const raw = alone ? values[parts[0].hole] : null;
    if (alone && (raw === false || raw === null || raw === undefined)) return;
    const piece = (part) => {
      if (typeof part === "string") return part;
      const value = values[part.hole];
      return value === null || value === undefined || value === false || value === true ? "" : String(value);
    };
    const text = alone && raw === true ? "" : parts.map(piece).join("");
    if ((name === "href" || name === "src") && /^\s*(?:javascript|data:text)/iu.test(text)) return;
    node.setAttribute(name, name === "class" ? text.trim().replace(/\s+/gu, " ") : text);
  }

  function build(plan, values, parent, svg) {
    for (const kid of plan.kids) {
      if (kid.text !== undefined) parent.append(document.createTextNode(kid.text));
      else if (kid.hole !== undefined) put(parent, values[kid.hole]);
      else {
        const inside = svg || kid.tag === "svg";
        const node = inside ? document.createElementNS(SVG, kid.tag) : document.createElement(kid.tag);
        for (const [name, parts] of kid.attrs) attribute(node, name, parts, values);
        build(kid, values, node, inside && kid.tag !== "foreignObject");
        parent.append(node);
      }
    }
  }

  // The element of a template with one, else a fragment with all of them.
  function h(strings, ...values) {
    let plan = plans.get(strings);
    if (!plan) plans.set(strings, plan = read(strings));
    const all = document.createDocumentFragment();
    build(plan, values, all, false);
    return all.childNodes.length === 1 && plan.kids.length === 1 && plan.kids[0].tag ? all.firstChild : all;
  }

  window.AniilogsHtml = Object.freeze({ h });
})();
