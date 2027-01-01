// The Aniilog's own parts, used by its list (aniilog-list.js) and by an Aniimo's page (aniilog-entry.js): the game's
// icons in their colours, labels with a tooltip, a line that slides, and the Aniimo itself as a picture and as its film.
// app.js hands its helpers over once (AniilogsParts.use): contentUrl, elementLabel, gameTextNode, translate, mediaFor.
(() => {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  const PHONE = "(max-width: 820px)";
  const CALM = "(prefers-reduced-motion: reduce)";
  let api = null;

  function el(tag, className = "", ...children) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children.filter((child) => child !== null && child !== undefined && child !== ""));
    return node;
  }

  function button(className, ...children) {
    const node = el("button", className, ...children);
    node.type = "button";
    return node;
  }

  function svg(tag, attributes = {}, text = "") {
    const node = document.createElementNS(NS, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    if (text !== "") node.textContent = text;
    return node;
  }

  const matches = (query) => window.matchMedia(query).matches;
  const isPhone = () => matches(PHONE);
  const isCalm = () => matches(CALM);
  const zoomOf = (node) => node.currentCSSZoom || 1;
  // Inside aLogs the site's bar holds the tabs and stays on top of a narrow window too (app-bar.css); on the website it
  // scrolls away there. How much of the top it takes: what the phone's pages keep under the top starts below it.
  const barAbove = () => (document.documentElement.dataset.embed === "app" && document.querySelector(".app-topbar")?.offsetHeight) || 0;

  // ---- The game's icons (assets/game-icons/<name>.png) and colours: elements, Homeland abilities, combat roles.
  // Keys are the data's English names; a kind the site has no icon for yet shows its first letter instead.
  const ICONS = Object.freeze({
    fire: ["fire", "#e03d3d"], grass: ["grass", "#43a061"], water: ["water", "#1e90ff"], earth: ["earth", "#b8a278"],
    lightning: ["lightning", "#e2c10b"], ice: ["ice", "#58d0e8"], wind: ["wind", "#58c7b1"], dark: ["dark", "#7b4ca9"],
    light: ["light", "#f6a93c"], hauling: ["hauling", "#6285cc"], artisanship: ["artisanship", "#71b258"],
    play: ["play", "#e77894"], perfumery: ["perfumery", "#b579dc"], dps: ["dps", "#e76561"], break: ["break", "#ae7ee8"],
    support: ["support", "#e47fae"], healer: ["heal", "#65c889"], regen: ["regen", "#58b7d9"],
  });
  const SAME = Object.freeze({ rock: "earth", electric: "lightning", electricity: "lightning", holy: "light", shadow: "dark", heal: "healer", sup: "support" });
  function iconKey(name) {
    const key = String(name || "").trim().toLowerCase();
    return SAME[key] || key;
  }
  const iconColor = (name) => ICONS[iconKey(name)]?.[1] || "#8b979b";
  const iconUrl = (name) => (ICONS[iconKey(name)] ? api.contentUrl(`assets/game-icons/${ICONS[iconKey(name)][0]}.png`) : "");

  function icon(name) {
    const node = el("i", "aa-ico");
    node.style.setProperty("--ico", iconColor(name));
    node.setAttribute("aria-hidden", "true");
    const letter = () => {
      node.classList.add("is-letter");
      node.dataset.i18nSkip = "";
      node.textContent = String(name || "?").trim().slice(0, 1).toUpperCase();
    };
    const source = iconUrl(name);
    if (!source) { letter(); return node; }
    const image = new Image();
    image.alt = "";
    image.draggable = false;
    image.addEventListener("error", letter, { once: true });
    image.src = source;
    node.append(image);
    return node;
  }

  // The game's sign for a base stat (assets/game-icons/stat-<id>.png: a white shape, here in the text's own colour).
  function statIcon(id) {
    const node = el("i", "aa-stat");
    node.setAttribute("aria-hidden", "true");
    node.style.setProperty("--pic", `url("${api.contentUrl(`assets/game-icons/stat-${id}.png`)}")`);
    return node;
  }

  // An element or a Homeland ability with its level on the corner of its icon, as the game shows it.
  function levelIcon(name, label, level) {
    const node = el("span", "aa-lv", icon(name), el("b", "", String(level)));
    node.setAttribute("role", "img");
    node.dataset.i18nSkip = "";
    node.title = `${api.translate(label)} ${level}`;
    node.setAttribute("aria-label", node.title);
    return node;
  }

  // ---- The Aniimo cut out of its film (assets/aniimo-art/): large for its page, small for the list.
  const art = (formId, size = "large") => api.contentUrl(`assets/aniimo-art/${size}/${formId}.webp`);

  // A picture of the Aniimo; a form without one shows its round portrait in the same place.
  // (`plain`: only the portrait, for an entry the site has no pictures of.)
  function artImage(formId, portrait, { size = "large", className = "", lazy = false, plain = false } = {}) {
    const image = new Image();
    image.alt = "";
    image.draggable = false;
    image.decoding = "async";
    if (lazy) image.loading = "lazy";
    image.className = className;
    const asPortrait = () => {
      image.classList.add("is-portrait");
      image.addEventListener("error", () => image.classList.add("is-missing"), { once: true });
      if (portrait) image.src = api.contentUrl(portrait);
      else image.classList.add("is-missing");
    };
    if (plain) asPortrait();
    else {
      image.addEventListener("error", asPortrait, { once: true });
      image.src = art(formId, size);
    }
    return image;
  }

  // ---- A tooltip on the page itself, so no card cuts it off. It opens on hover, keyboard focus and a tap; on a phone
  // it is a sheet at the bottom edge (aniilog-entry.css). `delay`: for things that are pressed for something else (the
  // filters): only after resting on them, never on a press.
  let tipCount = 0;
  const openTips = new Set();
  function closeTips(target = null) {   // says whether one was open
    const were = openTips.size;
    for (const tip of [...openTips]) if (!target || (!tip.of.contains(target) && !tip.box.contains(target))) tip.close();
    return were > openTips.size;
  }
  document.addEventListener("pointerdown", (event) => closeTips(event.target), true);
  document.addEventListener("keydown", (event) => {   // Escape closes the tooltip first, and only that
    if (event.key !== "Escape" || !openTips.size) return;
    event.preventDefault();
    closeTips();
  }, true);
  document.addEventListener("scroll", (event) => {
    if (![...openTips].some((tip) => tip.box.contains(event.target))) closeTips();
  }, { capture: true, passive: true });

  function tooltip(anchor, fill, { delay = 0 } = {}) {
    const tip = { of: anchor, box: null };
    let timer = 0;
    const close = () => {
      clearTimeout(timer);
      tip.box?.remove();
      tip.box = null;
      openTips.delete(tip);
      anchor.removeAttribute("aria-describedby");
    };
    const open = () => {
      if (tip.box || !anchor.isConnected) return;
      closeTips();
      const box = tip.box = el("div", "aa-tip");
      box.id = `aniilogTip${tipCount += 1}`;
      box.setAttribute("role", "tooltip");
      fill(box);
      (anchor.closest("dialog[open]") || document.body).append(box);   // over an open sheet it has to lie in it
      anchor.setAttribute("aria-describedby", box.id);
      openTips.add(tip);
      box.addEventListener("pointerenter", () => clearTimeout(timer));   // a long one can be scrolled
      box.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse") later(); });
      if (isPhone()) return;
      const place = () => {
        if (!box.isConnected) return;
        const zoom = zoomOf(box);
        const at = anchor.getBoundingClientRect();
        const size = box.getBoundingClientRect();
        const below = at.bottom + 8;
        box.style.left = `${Math.max(10, Math.min(at.left, window.innerWidth - size.width - 10)) / zoom}px`;
        box.style.top = `${(below + size.height < window.innerHeight - 10 ? below : Math.max(10, at.top - size.height - 8)) / zoom}px`;
      };
      place();
      requestAnimationFrame(place);   // another language's words may have changed its size
    };
    tip.close = close;
    const later = () => { clearTimeout(timer); timer = setTimeout(close, 120); };
    if (delay) {
      anchor.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") { clearTimeout(timer); timer = setTimeout(open, delay); } });
      anchor.addEventListener("focus", () => { if (anchor.matches(":focus-visible")) timer = setTimeout(open, delay); });
      for (const name of ["pointerleave", "pointerdown", "blur"]) anchor.addEventListener(name, close);
      return anchor;
    }
    if (!anchor.matches("button, a, input")) anchor.tabIndex = 0;
    anchor.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") { clearTimeout(timer); open(); } });
    anchor.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse") later(); });
    anchor.addEventListener("focus", open);
    anchor.addEventListener("click", open);
    anchor.addEventListener("blur", close);
    return anchor;
  }

  // What the game says about a Homeland ability's level (its table; the same for every ability).
  const HOME_WORK = Object.freeze({ 1: 60, 2: 75, 3: 90, 4: 105 });

  function pill(name, ...text) {
    const node = el("span", "aa-pill", icon(name), el("span", "", ...text));
    node.style.setProperty("--ico", iconColor(name));
    return node;
  }

  function homelandTip(entry) {
    return (box) => {
      box.append(api.gameTextNode(el("h4"), "Home Abilities", "1186889358"));
      for (const ability of entry.homeland || []) {
        const name = api.gameTextNode(el("span"), api.homelandLabel(ability), ability.localization_uids?.name);
        box.append(pill(ability.name, name, ` ${ability.level}`));
        if (HOME_WORK[ability.level]) box.append(el("b", "", api.gameTextNode(el("span"), "Home Abilities", "1186889358"), ` ${HOME_WORK[ability.level]}`));
        if (ability.description) box.append(api.gameTextNode(el("p"), ability.description, ability.localization_uids?.description));
      }
    };
  }

  function roleTip(entry) {
    return (box) => {
      const role = api.roleExplanation(entry);
      const name = el("span", "", api.roleName(entry));
      name.dataset.i18nSkip = "";
      box.append(api.gameTextNode(el("h4"), "Combat Role", api.ROLE_UID), pill(entry.role, name));
      if (role?.text) box.append(el("p", "", role.text));
    };
  }

  // ---- One line that slides: a row of forms, or all Aniimo on top of an Aniimo's page. Where not everything fits, it
  // moves with the mouse wheel over it, by dragging, by swiping on a phone, or with the button at its end; the button
  // says how many more there are, and a small bar runs along the line.
  // slide(box, line, "y" | "x", { both, notch, items, noun }): box is the frame (it gets the buttons and the bar), line
  // the part that slides. both: a button at each end and a bar that can be pressed and dragged (for long lines); notch:
  // how many things one step of the wheel moves; items: which children count.
  function slide(box, line, axis = "y", { both = false, notch = 1, items = "", noun = "forms" } = {}) {
    const across = axis === "x";
    const position = () => (across ? line.scrollLeft : line.scrollTop);
    const view = () => (across ? line.clientWidth : line.clientHeight);
    const whole = () => (across ? line.scrollWidth : line.scrollHeight);
    const room = () => whole() - view();
    const start = (node) => (across ? node.offsetLeft - line.offsetLeft : node.offsetTop - line.offsetTop);
    const size = (node) => (across ? node.offsetWidth : node.offsetHeight);
    const things = () => (items ? [...line.querySelectorAll(items)] : [...line.children]);
    const more = button("as-more", el("b"), el("i"));
    const less = both ? button("as-more is-back as-less", el("b"), el("i")) : null;
    const thumb = el("i");
    const bar = el("span", "as-bar", thumb);
    let measured = null;   // where everything stands; read once per size, not on every scroll

    box.classList.add("as-box", `as-box--${axis}`);
    line.classList.add("as-line");
    if (both) { box.classList.add("as-both"); box.prepend(less); }
    box.append(more, bar);

    const step = () => {
      const kids = things();
      const [before, last] = [kids[kids.length - 2], kids[kids.length - 1]];
      return before && last ? start(last) - start(before) : 40;
    };
    let target = null;
    let calm = 0;
    const put = (value) => { if (across) line.scrollLeft = value; else line.scrollTop = value; };
    const glide = (value) => {
      target = Math.max(0, Math.min(room(), value));
      line.scrollTo({ [across ? "left" : "top"]: target, behavior: isCalm() ? "auto" : "smooth" });
      clearTimeout(calm);
      calm = setTimeout(() => { target = null; }, 450);
    };
    const say = (node, count, back) => {
      if (node.shown === `${count}${back}`) return;
      node.shown = `${count}${back}`;
      node.firstElementChild.textContent = `+${count}`;
      node.style.visibility = both && !count ? "hidden" : "";
      const label = noun === "forms"
        ? (back ? "Back to the first forms" : `${count} more ${count === 1 ? "form" : "forms"}`)
        : (back ? `${count} Aniimo further back` : `${count} Aniimo further on`);
      node.setAttribute("aria-label", label);
      node.title = label;
    };
    let sized = "";
    const measure = () => {
      if (!view()) return;   // out of sight: it still has the size it had
      const now = `${view()}|${whole()}|${line.childElementCount}`;
      if (now === sized) return;
      sized = now;
      const wide = box.classList.contains("slides") && across ? more.offsetWidth + (less?.offsetWidth || 0) + 8 : 0;
      const slides = whole() > view() + wide + 1;
      box.classList.toggle("slides", slides);
      measured = slides ? things().map((node) => [start(node), start(node) + size(node)]) : null;
      edges();
    };
    function edges() {
      if (!measured) return;
      const at = position();
      const seen = view();
      const after = measured.filter(([, end]) => end > at + seen + 8).length;
      const before = measured.filter(([begin]) => begin < at - 8).length;
      const back = !both && !after;
      more.classList.toggle("is-back", back);
      say(more, back ? before : after, back);
      if (less) say(less, before, true);
      box.classList.toggle("more-before", at > 2);
      box.classList.toggle("more-after", at < room() - 2);
      thumb.style[across ? "width" : "height"] = `${(seen / whole()) * 100}%`;
      thumb.style[across ? "left" : "top"] = `${(at / whole()) * 100}%`;
    }
    line.addEventListener("scroll", edges, { passive: true });
    new ResizeObserver(measure).observe(line);
    requestAnimationFrame(measure);

    const page = (sign) => glide((target ?? position()) + sign * (view() - step() * 0.6));
    more.addEventListener("click", (event) => { event.stopPropagation(); if (more.classList.contains("is-back")) glide(0); else page(1); });
    less?.addEventListener("click", (event) => { event.stopPropagation(); page(-1); });
    // The wheel: one notch, one thing (a few in a long line); a touchpad moves it as far as the fingers do. The page
    // stands still meanwhile.
    box.addEventListener("wheel", (event) => {
      if (!measured || room() <= 1 || event.ctrlKey) return;
      event.preventDefault();
      const moved = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      const delta = moved * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 300 : 1);
      if (Math.abs(delta) < 40) put(position() + delta);
      else glide((target ?? position()) + Math.sign(delta) * step() * notch);
    }, { passive: false });
    // Dragging with the mouse (fingers swipe by themselves); a drag never counts as a click on what is under it.
    let from = null;
    let dragged = false;
    line.addEventListener("dragstart", (event) => event.preventDefault());
    line.addEventListener("pointerdown", (event) => {
      dragged = false;
      if (event.pointerType !== "mouse" || event.button || !measured) return;
      from = { point: across ? event.clientX : event.clientY, at: position(), id: event.pointerId };
    });
    line.addEventListener("pointermove", (event) => {
      if (!from) return;
      if (!event.buttons) { from = null; return; }
      const moved = (across ? event.clientX : event.clientY) - from.point;
      if (!dragged) {
        if (Math.abs(moved) < 5) return;
        dragged = true;
        line.setPointerCapture(from.id);
        box.classList.add("is-dragged");
      }
      put(from.at - moved / zoomOf(line));
    });
    const end = () => { from = null; box.classList.remove("is-dragged"); };
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) line.addEventListener(name, end);
    line.addEventListener("click", (event) => {
      if (!dragged) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dragged = false;
    }, true);
    if (both) {
      const to = (event) => {
        const rect = bar.getBoundingClientRect();
        put((across ? (event.clientX - rect.left) / rect.width : (event.clientY - rect.top) / rect.height) * whole() - view() / 2);
      };
      let held = false;
      bar.addEventListener("pointerdown", (event) => {
        if (event.button) return;
        event.preventDefault();
        held = true;
        bar.setPointerCapture(event.pointerId);
        to(event);
      });
      bar.addEventListener("pointermove", (event) => { if (held) to(event); });
      for (const name of ["pointerup", "pointercancel"]) bar.addEventListener(name, () => { held = false; });
    }
    // Brings a thing into the part that is seen (middle: into its middle).
    const show = (node, middle = false) => {
      if (!node) return;
      const [at, own, seen] = [start(node), size(node), view()];
      if (middle || at < position() || at + own > position() + seen) put(Math.max(0, Math.min(room(), at - (seen - own) / 2)));
      edges();
    };
    return { show, measure };
  }

  // ---- The Aniimo's own film (the game's packed video: colour on top, transparency below) in the place of its still
  // picture. It is read with a bicubic filter, and its edge moves in by one film pixel: the film has a pale line there.
  const VERTEX = "attribute vec2 p; uniform vec4 crop; varying vec2 uv; void main() { vec2 q = (p + 1.0) * 0.5; uv = vec2(mix(crop.x, crop.z, q.x), mix(crop.w, crop.y, q.y)); gl_Position = vec4(p, 0.0, 1.0); }";
  const FRAGMENT = `precision highp float; uniform sampler2D film; uniform vec2 size; varying vec2 uv;
    vec4 weights(float x) { float a = x * x, c = a * x; return vec4(-0.5 * c + a - 0.5 * x, 1.5 * c - 2.5 * a + 1.0, -1.5 * c + 2.0 * a + 0.5 * x, 0.5 * c - 0.5 * a); }
    vec3 read(vec2 u, float down) {
      vec2 t = u * size - 0.5, f = fract(t), i = floor(t); vec4 X = weights(f.x), Y = weights(f.y); vec3 sum = vec3(0.0);
      for (int y = 0; y < 4; y++) { float wy = y == 0 ? Y.x : y == 1 ? Y.y : y == 2 ? Y.z : Y.w;
        for (int x = 0; x < 4; x++) { float wx = x == 0 ? X.x : x == 1 ? X.y : x == 2 ? X.z : X.w;
          vec2 at = clamp(i + vec2(float(x) - 0.5, float(y) - 0.5), vec2(0.5), size - 0.5) / size;
          sum += wx * wy * texture2D(film, vec2(at.x, (at.y + down) * 0.5)).rgb; } }
      return clamp(sum, 0.0, 1.0); }
    float mask(vec2 u) { u = clamp(u, 0.5 / size, 1.0 - 0.5 / size); return texture2D(film, vec2(u.x, (u.y + 1.0) * 0.5)).r; }
    void main() { if (mask(uv) < 0.008) { gl_FragColor = vec4(0.0); return; } vec2 d = 1.15 / size; float m = read(uv, 1.0).r;
      float n = min(min(mask(uv + vec2(d.x, 0.0)), mask(uv - vec2(d.x, 0.0))), min(mask(uv + vec2(0.0, d.y)), mask(uv - vec2(0.0, d.y))));
      float a = clamp((min(m, n) - 0.03) / 0.94, 0.0, 1.0); gl_FragColor = vec4(read(uv, 0.0) * a, a); }`;

  let boundsLoading = null;
  // Where each Aniimo stands in its film: { "<form id>": { size, box: [left, top, right, bottom] } } in film pixels.
  function filmBounds() {
    boundsLoading ||= fetch(api.contentUrl("./data/aniimo_art.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => payload?.forms || {})
      .catch(() => ({}));
    return boundsLoading;
  }

  function filmCanvas(video, size, crop) {
    const canvas = el("canvas", "aa-film");
    canvas.setAttribute("aria-hidden", "true");
    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform2f(gl.getUniformLocation(program, "size"), size, size);
    gl.uniform4f(gl.getUniformLocation(program, "crop"), ...crop.map((value) => value / size));
    canvas.release = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.paint = () => {
      const rect = canvas.getBoundingClientRect();
      const [wide, high] = [crop[2] - crop[0], crop[3] - crop[1]];
      const scale = Math.min(Math.max(1, (rect.width * window.devicePixelRatio) / wide), 1600 / Math.max(wide, high));
      const [width, height] = [Math.round(wide * scale), Math.round(high * scale)];
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };
    return canvas;
  }

  // Plays the film exactly over the still picture `image` (an <img> of artImage, trimmed to the Aniimo). The picture
  // stays until the first frame is drawn, and for good with reduced motion, without a film or without WebGL.
  async function playFilm(image, formId, source) {
    if (!source || isCalm()) return;
    const known = image.classList.contains("is-portrait") ? null : (await filmBounds())[String(formId)];
    if (!image.isConnected) return;
    if (!known && !image.classList.contains("is-portrait")) return;   // where it stands in the film isn't known: the picture stays
    const video = el("video");
    video.crossOrigin = "anonymous";
    video.muted = video.loop = video.autoplay = video.playsInline = true;
    video.preload = "auto";
    video.src = api.contentUrl(source);
    // Without its bounds (an entry the site has no pictures of) the film fills the room of the picture as it is.
    if (!known) await new Promise((done) => { video.onloadedmetadata = video.onerror = done; });
    const size = known?.size || video.videoWidth;
    if (!size || !image.isConnected) return;
    const box = known?.box || [0, 0, size, size];
    const crop = [0, 0, size, size];   // the whole film: in it the Aniimo moves past the outline of its picture
    const canvas = filmCanvas(video, size, crop);
    if (!canvas) return;
    const host = image.parentElement;
    // the picture is the Aniimo with 2 film pixels around it, at its own scale
    const fit = () => {
      if (!image.isConnected) return;
      const zoom = zoomOf(host);
      const outer = host.getBoundingClientRect();
      if (!known) {
        const side = Math.min(outer.width, outer.height) / zoom;
        Object.assign(canvas.style, { width: `${side}px`, height: `${side}px`, left: `${(outer.width / zoom - side) / 2}px`, top: `${outer.height / zoom - side}px` });
        return;
      }
      if (!image.naturalWidth) return;
      const rect = image.getBoundingClientRect();
      const scale = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
      const [width, height] = [image.naturalWidth * scale, image.naturalHeight * scale];
      const perPixel = height / (box[3] - box[1] + 4);
      const left = rect.left - outer.left + (rect.width - width) / 2;
      const top = rect.top - outer.top + (rect.height - height);
      canvas.style.left = `${(left + (crop[0] - box[0] + 2) * perPixel) / zoom}px`;
      canvas.style.top = `${(top + (crop[1] - box[1] + 2) * perPixel) / zoom}px`;
      canvas.style.width = `${((crop[2] - crop[0]) * perPixel) / zoom}px`;
      canvas.style.height = `${((crop[3] - crop[1]) * perPixel) / zoom}px`;
    };
    canvas.style.opacity = "0";
    image.after(canvas);
    const watch = new ResizeObserver(fit);
    watch.observe(image);
    watch.observe(host);
    image.addEventListener("load", fit);
    fit();
    const calm = window.matchMedia(CALM);
    let seen = true;
    let resting = false;
    const sight = new IntersectionObserver((rows) => { seen = rows[rows.length - 1].intersectionRatio > 0.12; }, { threshold: [0, 0.12, 0.2] });   // a strip behind the tabs is out of sight
    sight.observe(host);
    const stop = () => {
      watch.disconnect();
      sight.disconnect();
      video.pause();
      video.removeAttribute("src");
      video.load();
      canvas.release();
      canvas.remove();
      image.style.visibility = "";
    };
    const draw = () => {
      if (!canvas.isConnected || calm.matches) { stop(); return; }
      if (!seen) {   // out of sight nothing plays and nothing is drawn
        resting = true;
        video.pause();
        setTimeout(draw, 200);
        return;
      }
      if (resting) {
        resting = false;
        video.play().catch(() => {});
      }
      if (video.readyState >= 2) {
        canvas.paint();
        if (canvas.style.opacity) {
          canvas.style.opacity = "";
          image.style.visibility = "hidden";
        }
      }
      if (video.requestVideoFrameCallback && !video.paused) video.requestVideoFrameCallback(draw);
      else setTimeout(() => requestAnimationFrame(draw), video.paused ? 400 : 0);
    };
    video.addEventListener("error", stop, { once: true });
    video.addEventListener("loadeddata", draw, { once: true });
    video.play().catch(() => {});
  }

  // ---- The list's cards: one for each species and Aniilog number, so a species that stands in a region and among the
  // Seasonal Keepsakes has two. `entries` come in the list's order. A card: { key, face (the form it shows), number,
  // forms (every form of the species, the Basic Form first, Prismana last), own (the forms that count for this card
  // while filters or a search are on, so none is shown twice) }.
  const baseOf = (entry) => String(entry?.base_id || entry?.research_id || entry?.name || "");
  const formRank = (entry) => (entry.form_key === "basic" || /^basic/iu.test(entry.form_label || "") ? 0 : /^prismana/iu.test(entry.form_label || "") ? 2 : 1);
  function inFormOrder(forms) {
    return forms.map((form, index) => [formRank(form), index, form]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((row) => row[2]);
  }
  function cardsOf(entries) {
    const species = new Map();
    for (const entry of entries) {
      const base = baseOf(entry);
      if (!species.has(base)) species.set(base, []);
      species.get(base).push(entry);
    }
    const cards = new Map();
    for (const entry of entries) {
      const key = `${baseOf(entry)}|${entry.aniilog_number || (typeof entry.availability === "string" ? entry.availability : "")}`;
      if (!cards.has(key)) cards.set(key, { key, number: entry.aniilog_number || "", given: [] });
      cards.get(key).given.push(entry);
    }
    const list = [...cards.values()];
    for (const card of list) {
      const given = inFormOrder(card.given);
      card.face = given[0];
      const all = inFormOrder(species.get(baseOf(card.face)));
      card.forms = [card.face, ...all.filter((form) => form !== card.face)];
      card.own = given;
    }
    return list;
  }
  // The plain click on a link inside the page: `open` instead of loading; a new tab, a copied link stay the browser's.
  function linkTo(node, open) {
    node.draggable = false;
    node.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open();
    });
    return node;
  }

  // "Basic Form" as a form's short name: Basic.
  const formName = (entry) => String(entry?.form_label || "Basic Form").replace(/ Form$/u, "");

  window.AniilogsParts = Object.freeze({
    PHONE, use(helpers) { api = helpers; }, el, button, svg, isPhone, isCalm, zoomOf, barAbove,
    iconKey, iconColor, iconUrl, icon, levelIcon, statIcon, art, artImage, tooltip, closeTips, homelandTip, roleTip, pill, slide, playFilm, cardsOf, inFormOrder, baseOf, formName, linkTo,
  });
})();
