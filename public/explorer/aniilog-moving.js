// The Aniimo move on the cards of the AniiLogs list: all in sight, or only the one that is pointed at (a tick box says
// which). A small moving picture (assets/aniimo-moves/<form id>.avif, made from the form's film) lies exactly over the
// still one and begins with the same moment; one that stops first plays on to that moment, so nothing ever jumps.
// Made for a whole wall of them:
// - only cards in sight move, and nothing is loaded or begun while the wall is being scrolled;
// - while nobody looks they come to rest: another window is in front (the game, say), or the page has no focus and
//   nothing has happened on it for a minute (inside aLogs it may never have had the focus);
// - all cards share one beat, so the page is drawn once per beat and not once per card;
// - a film's pictures are decoded once and kept, as long as there is room for them. What doesn't fit is decoded again every
//   time it plays, picture by picture: a little more work, no memory. Cards out of sight give their pictures up first.
// A browser without ImageDecoder shows the file as an ordinary moving picture; one that can't show it keeps the still one.
(() => {
  "use strict";

  const Parts = window.AniilogsParts;
  const PLACES = "./data/aniimo_moves.json";   // { rate, forms: { "<form id>": [left, top, width, height] } }, in parts of the still picture
  const KEY = "aniilogs:aniilog:moving:v1";    // "on": all, "off": the one pointed at; for this device: a phone and a PC can differ
  const REST = 200;                            // ms a card is in sight, and the wall at rest, before its film is asked for
  const POINT = 80;                            // the same for the one that is pointed at
  const AWAY = 3000;                           // ms in another window before they come to rest
  const IDLE = 60000;                          // ms without a movement on a page that doesn't have the focus, before the same
  const SHARPEST = 2;                          // points per CSS pixel: more isn't seen in something that moves
  const ASIDE = 20;                            // CSS pixels an Aniimo with wide wings may go to the side with more room
  const STEP = 40;                             // heights go in steps, so a card that is a little bigger can use the same pictures
  const ROOM = () => (Parts.isPhone() ? 40 : 96) * 2 ** 20;   // bytes of pictures that are kept, all films together

  let api = null;
  let picked = "";
  try { picked = localStorage.getItem(KEY) || ""; } catch { /* no storage: as nothing picked */ }
  const quiet = () => Parts.isCalm() || Boolean(navigator.connection?.saveData);   // asked for less movement, or less data
  const all = () => (picked ? picked === "on" : !quiet());
  let pointed = null;   // the card under the pointer or with the keyboard on it; on a phone the one touched last
  const may = (card) => all() || (card === pointed && !quiet());

  let places = null;
  const load = () => (places ||= fetch(api.contentUrl(PLACES)).then((answer) => (answer.ok ? answer.json() : null)).catch(() => null)
    .then((data) => ({ beat: 1000 / (data?.rate || 15), forms: data?.forms || {} })));

  // ---- The films: "<form id> <height>" -> { size, count, frames, bytes (0 for one that is decoded as it plays), users }
  const films = new Map();
  let kept = 0;
  function drop(key, film) {
    films.delete(key);
    kept -= film.bytes;
    film.gone = true;
    film.halt.abort();   // one that is still on its way would only keep the next cards' films waiting
    film.decoder?.close();
    for (const frame of Object.values(film.frames)) frame.close();
    film.frames = {};
  }
  function makeRoom(more = 0) {
    for (const [key, film] of films) if (!film.users && (!film.bytes || kept + more > ROOM())) drop(key, film);
    return kept + more <= ROOM();
  }
  function filmOf(id, points) {
    const height = Math.ceil(points / STEP) * STEP;
    const key = `${id} ${height}`;
    const known = films.get(key);
    if (known) {   // to the end of the row: the one looked at last goes last
      films.delete(key);
      films.set(key, known);
      known.users += 1;
      return known;
    }
    const film = { frames: {}, count: 0, bytes: 0, users: 1, halt: new AbortController() };
    films.set(key, film);
    film.ready = open(film, id, height);
    film.ready.catch(() => { if (films.get(key) === film) drop(key, film); });
    return film;
  }
  async function open(film, id, height) {
    const answer = await fetch(api.contentUrl(`assets/aniimo-moves/${id}.avif`), { priority: "low", signal: film.halt.signal });
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
    const data = await answer.arrayBuffer();
    if (film.gone) throw new Error("gone");
    const decoder = new ImageDecoder({ data, type: "image/avif", preferAnimation: true });
    film.decoder = decoder;
    await decoder.completed;
    const picture = async (at) => {
      const { image } = await decoder.decode({ frameIndex: at });
      if (film.gone) { image.close(); throw new Error("gone"); }
      return image;
    };
    const first = await picture(0);
    const scale = Math.min(1, height / first.displayHeight);
    const [width, tall] = film.size = [first.displayWidth, first.displayHeight].map((side) => Math.max(1, Math.round(side * scale)));
    film.count = decoder.tracks.selectedTrack.frameCount;
    const bytes = width * tall * 4 * film.count;
    if (!makeRoom(bytes)) {   // decoded as it plays: the next picture is made while this one is shown
      film.frames[0] = first;
      film.next = (at) => {
        if (film.coming === at || film.frames[at]) return;
        film.coming = at;
        picture(at).then((image) => {
          for (const frame of Object.values(film.frames)) frame.close();   // (they are on the canvas already)
          film.frames = { [at]: image };
        }).catch(() => {});
      };
      return;
    }
    film.bytes = bytes;
    kept += bytes;
    const small = async (image) => {
      const frame = await createImageBitmap(image, { resizeWidth: width, resizeHeight: tall, resizeQuality: "medium" });
      image.close();
      if (film.gone) { frame.close(); throw new Error("gone"); }
      return frame;
    };
    film.frames[0] = await small(first);
    (async () => {   // the others, while the first ones are already shown
      for (let at = 1; at < film.count; at += 1) film.frames[at] = await small(await picture(at));
      decoder.close();
      film.decoder = null;
    })().catch(() => {});
  }

  // ---- One beat for all cards
  const shows = new Map();   // card -> { card, figure, form, film, node, ink, at, last (it stops at its first moment) }
  let timer = 0;
  let touched = performance.now();   // the last movement on the page
  let away = false;                  // another window was opened over it, or clicked
  let asleep = false;                // they were put to rest
  const unseen = () => !document.hasFocus() && performance.now() - touched > (away ? AWAY : IDLE);
  function beat(length) {
    timer = 0;
    let any = false;
    const calm = unseen();
    for (const show of [...shows.values()]) {
      const { film, ink, node } = show;
      if (!ink) continue;
      if (show.at === 0 && show.last) { end(show.card); continue; }
      if (show.at === 0 && calm) { asleep = true; continue; }
      any = true;
      const at = (show.at + 1) % film.count;
      const frame = film.frames[at];
      if (frame) {
        ink.clearRect(0, 0, node.width, node.height);
        ink.drawImage(frame, 0, 0, node.width, node.height);
        show.at = at;
      }
      film.next?.((show.at + 1) % film.count);
    }
    if (any && !document.hidden) timer = setTimeout(beat, length, length);
  }
  const wake = async () => { const { beat: length } = await load(); if (!timer && !document.hidden) timer = setTimeout(beat, length, length); };
  document.addEventListener("visibilitychange", () => { if (shows.size) wake(); });
  function rouse() {
    touched = performance.now();
    if (!asleep) return;
    asleep = false;
    if (shows.size) wake();
  }
  window.addEventListener("blur", () => { away = true; touched = performance.now(); });
  window.addEventListener("focus", () => { away = false; rouse(); });
  for (const name of ["pointermove", "scroll", "keydown"]) window.addEventListener(name, rouse, { capture: true, passive: true });

  // Wings that would reach over the card's edge: the Aniimo goes a little to the side with more room, and is drawn as much
  // smaller as it still has to be. (Measured without what it was moved or scaled by a moment ago.)
  function fitIn({ card, figure }, [left, top, width]) {
    const zoom = Parts.zoomOf(card);
    const edge = card.getBoundingClientRect();
    const floor = figure.parentElement.getBoundingClientRect();
    const [wide, tall] = [figure.offsetWidth, figure.offsetHeight];
    if (!wide) return;
    const middle = (floor.left - edge.left) / zoom + figure.offsetLeft + wide / 2;
    const foot = (floor.top - edge.top) / zoom + figure.offsetTop + tall;
    const reach = [Math.max(1, (.5 - left) * wide), Math.max(1, (left + width - .5) * wide)];   // from its middle to the left and right
    const room = [middle - 5, edge.width / zoom - 5 - middle];
    const high = Math.min(1, (foot - 34) / Math.max(1, (1 - top) * tall));                      // below the card's first line
    const even = (room[1] * reach[0] - room[0] * reach[1]) / (reach[0] + reach[1]);             // so far to the right both sides fit equally well
    const go = (side, far) => Math.max(0, Math.min(reach[side] * high - room[side], far, ASIDE));
    const aside = go(0, even) - go(1, -even);
    const scale = Math.min(high, (room[0] + aside) / reach[0], (room[1] - aside) / reach[1]);
    if (aside) figure.style.translate = `${aside.toFixed(1)}px`;
    if (scale < 1) figure.style.scale = Math.max(.6, scale).toFixed(3);
  }

  async function begin(show) {
    const { figure, form } = show;
    const id = String(form.form_id);
    const place = (await load()).forms[id];
    const still = figure.firstElementChild;
    if (!still.style.width) await new Promise((there) => still.addEventListener("load", there, { once: true }));   // its size comes with it
    if (!place || show.gone || still.classList.contains("is-portrait")) return;
    let node;
    if (window.ImageDecoder) {
      const film = show.film = filmOf(id, still.offsetHeight * Parts.zoomOf(still) * place[3] * Math.min(devicePixelRatio, SHARPEST));
      await film.ready;
      if (show.gone) return;
      node = document.createElement("canvas");
      [node.width, node.height] = film.size;
      show.at = Number(Object.keys(film.frames)[0]);   // the first; one that is decoded as it plays: where it is
      const ink = node.getContext("2d");
      const draw = () => { const frame = film.frames[show.at] || Object.values(film.frames)[0]; if (frame) ink.drawImage(frame, 0, 0, node.width, node.height); };
      draw();
      node.addEventListener("contextrestored", draw);   // the graphics driver began anew and emptied it: a card at rest isn't drawn by the beat
      show.ink = ink;
    } else {
      node = show.picture = new Image();
      node.alt = "";
      node.draggable = false;
      node.src = api.contentUrl(`assets/aniimo-moves/${id}.avif`);
      await node.decode();
      if (show.gone) return;
    }
    node.className = "al-moves";
    node.setAttribute("aria-hidden", "true");   // to a screen reader it is as little as the still one: the card has its name
    [node.style.left, node.style.top, node.style.width, node.style.height] = place.map((part) => `${part * 100}%`);
    show.node = node;
    fitIn(show, place);
    figure.append(node);
    figure.classList.add("is-moving");
    if (show.ink) wake();
  }
  function end(card) {
    const show = shows.get(card);
    if (!show) return;
    clearTimeout(show.timer);
    show.gone = true;
    show.figure.classList.remove("is-moving");
    show.figure.style.scale = show.figure.style.translate = "";
    if (show.node) show.node.remove(); else if (show.picture) show.picture.src = "";   // (still on its way: no more)
    if (show.film) show.film.users -= 1;
    shows.delete(card);
    makeRoom();
  }

  let scrolled = 0;
  document.addEventListener("scroll", () => { scrolled = performance.now(); }, { capture: true, passive: true });
  function start(card) {
    const { figure, form } = card.stands || {};
    const now = shows.get(card);
    if (now && now.figure === figure && card.seen && may(card)) { now.last = false; return; }   // it moves already
    end(card);
    if (!figure || !card.seen || !may(card)) return;
    const show = { card, figure, form };
    shows.set(card, show);
    const look = () => {
      const left = scrolled + REST - performance.now();
      if (left > 0) show.timer = setTimeout(look, left);
      else begin(show).catch(() => {});   // what can't be shown stays the still picture
    };
    show.timer = setTimeout(look, card === pointed ? POINT : REST);
  }
  // It stops where it began. One that hasn't begun, or an ordinary moving picture, stops at once.
  function stop(card) {
    const show = shows.get(card);
    if (show?.ink && show.at) show.last = true; else end(card);
  }
  function point(card) {
    const was = pointed;
    if (was === card) return;
    pointed = card;
    if (was && !may(was)) stop(was);
    if (card) start(card);
  }
  let tick = null;
  // What may move has changed, by the tick or by the system's own switch for less movement: the cards in sight follow.
  function follow() {
    if (tick) tick.checked = all();
    for (const card of document.querySelectorAll(".al-card")) if (card.seen) { if (may(card)) start(card); else stop(card); }
  }
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", follow);
  const watch = new IntersectionObserver((seen) => {
    for (const { target, isIntersecting } of seen) {
      target.seen = isIntersecting;
      if (isIntersecting) { start(target); continue; }
      end(target);
      if (target === pointed && !target.isConnected) pointed = null;   // the list was left through it: nothing points at it when it comes back
    }
  }, { rootMargin: "40px" });

  window.AniilogsMoving = Object.freeze({
    use(helpers) { api = helpers; },
    watch(card) {
      watch.observe(card);
      card.addEventListener("pointerenter", () => point(card));
      card.addEventListener("pointerleave", (event) => { if (event.pointerType !== "touch" && pointed === card) point(null); });
      card.addEventListener("focusin", (event) => { if (event.target.matches(":focus-visible")) point(card); });
      card.addEventListener("focusout", () => { if (pointed === card && !card.matches(":hover")) point(null); });
    },
    of(card, figure, form) { card.stands = { figure, form }; if (card.seen) start(card); },
    // The tick box that lets all of them move.
    box() {
      const box = tick = Parts.el("input", "al-all");
      box.type = "checkbox";
      box.checked = all();
      box.setAttribute("aria-label", "Animate all");   // (a narrow window shows the box alone)
      box.addEventListener("change", () => {
        picked = box.checked ? "on" : "off";
        try { localStorage.setItem(KEY, picked); } catch { /* it holds until the page is left */ }
        follow();
      });
      const node = Parts.el("label", "al-motion", box, Parts.el("span", "", "Animate all"));
      if (!quiet()) node.title = "Every Aniimo on this page moves. Without the tick only the one you point at does.";
      load().then(({ forms }) => { node.hidden = !Object.keys(forms).length; });   // no films to be had: nothing to choose
      return node;
    },
    state: () => ({ films: films.size, kept: Math.round(kept / 2 ** 20), playing: [...films.values()].filter((film) => film.next).length, moving: [...shows.values()].filter((show) => show.node).length, resting: asleep }),
  });
})();
