// The moving Aniimo of the AniiLogs list (public/explorer/aniilog-moving.js) in a made-up browser with a clock of its own:
// which cards move and when, what is loaded, and how many pictures are kept.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../public/explorer/aniilog-moving.js", import.meta.url), "utf8");
const KEY = "aniilogs:aniilog:moving:v1";
const plain = (value) => JSON.parse(JSON.stringify(value));

// films: form id -> number of its pictures (400 x 400 points each)
function browser({ films = {}, places = {}, calm = false, phone = false, stored = {}, decoder = true, list = true, height = 100 } = {}) {
  let now = 0;
  let lastTimer = 0;
  const timers = new Map();
  const heard = { window: {}, document: {}, media: {} };
  const hear = (who) => (name, run) => { (heard[who][name] ||= []).push(run); };
  const world = { calm, focused: true, asked: [], stopped: [], decoded: 0, decoders: 0, open: 0, broken: new Set(), slow: new Set(), images: [], held: "", waiting: [] };

  class Node {
    constructor(className = "") {
      this.names = new Set(className.split(" ").filter(Boolean));
      this.style = {};
      this.children = [];
      this.heard = {};
      this.box = { left: 0, top: 0, width: 100, height };
      this.isConnected = true;
      this.classList = { add: (name) => this.names.add(name), remove: (name) => this.names.delete(name), contains: (name) => this.names.has(name) };
    }
    set className(names) { this.names = new Set(names.split(" ")); }
    get firstElementChild() { return this.children[0]; }
    append(...nodes) { for (const node of nodes) { this.children.push(node); node.parent = this; } }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((one) => one !== this); }
    get parentElement() { return this.parent; }
    get offsetWidth() { return this.box.width; }
    get offsetHeight() { return this.box.height; }
    get offsetLeft() { return this.box.left; }
    get offsetTop() { return this.box.top; }
    setAttribute(name, value) { (this.set ||= {})[name] = value; }
    addEventListener(name, run) { (this.heard[name] ||= []).push(run); }
    say(name, event = {}) { for (const run of this.heard[name] || []) run({ pointerType: "mouse", target: this, ...event }); }
    matches(state) { return state === ":focus-visible" ? Boolean(this.focused) : Boolean(this.under); }
    getBoundingClientRect() { return { ...this.box, right: this.box.left + this.box.width, bottom: this.box.top + this.box.height }; }
    getContext() { return { clearRect() {}, drawImage: (frame) => { assert.ok(!frame.closed, "a closed picture was drawn"); this.shows = frame.at; } }; }
    decode() { world.images.push(this); return world.slow.has(this.src.match(/(\w+)\.avif$/)[1]) ? new Promise(() => {}) : Promise.resolve(); }
  }
  const cards = [];
  const picture = (at, width, tall) => {
    world.open += 1;
    return { at, displayWidth: width, displayHeight: tall, closed: false, close() { if (!this.closed) world.open -= 1; this.closed = true; } };
  };
  const window = {
    AniilogsParts: { isCalm: () => world.calm, isPhone: () => phone, zoomOf: () => 1, el: (tag, className, ...children) => { const node = new Node(className); node.append(...children.filter((one) => one instanceof Node)); return node; } },
    addEventListener: hear("window"),
  };
  const globals = {
    window, navigator: {}, devicePixelRatio: 1, Uint8Array, Image: Node, AbortController,
    performance: { now: () => now },
    matchMedia: () => ({ addEventListener: hear("media") }),
    localStorage: { getItem: (key) => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; } },
    setTimeout: (run, ms = 0, ...rest) => { timers.set(lastTimer += 1, { at: now + ms, run: () => run(...rest) }); return lastTimer; },
    clearTimeout: (id) => timers.delete(id),
    document: { hidden: false, hasFocus: () => world.focused, addEventListener: hear("document"), createElement: () => new Node(), querySelectorAll: () => cards },
    IntersectionObserver: class { constructor(tell) { world.see = (card, isIntersecting) => tell([{ target: card, isIntersecting }]); } observe() {} },
    createImageBitmap: async (image, { resizeWidth, resizeHeight }) => {
      if (world.held && image.of === world.held) await new Promise((go) => world.waiting.push(go));
      return picture(image.at, resizeWidth, resizeHeight);
    },
    fetch: async (url, { signal } = {}) => {
      world.asked.push(url);
      if (url.endsWith(".json")) return { ok: list, json: async () => ({ rate: 10, forms: Object.fromEntries(Object.keys(films).map((id) => [id, places[id] || [0, 0, 1, 1]])) }) };
      const id = url.match(/(\w+)\.avif$/)[1];
      if (world.slow.has(id)) await new Promise((_, stop) => signal.addEventListener("abort", () => { world.stopped.push(id); stop(new Error("AbortError")); }));
      return { ok: !world.broken.has(id), status: 404, arrayBuffer: async () => id };
    },
  };
  if (decoder) {
    globals.ImageDecoder = window.ImageDecoder = class {
      constructor({ data }) { world.decoders += 1; this.id = data; this.completed = Promise.resolve(); this.tracks = { selectedTrack: { frameCount: films[data] } }; }
      async decode({ frameIndex }) { if (this.closed) throw new Error("closed"); world.decoded += 1; return { image: Object.assign(picture(frameIndex, 400, 400), { of: this.id }) }; }
      close() { if (!this.closed) world.decoders -= 1; this.closed = true; }
    };
  }
  vm.runInNewContext(source, globals);
  world.page = globals.document;
  const Moving = window.AniilogsMoving;
  Moving.use({ contentUrl: (path) => path });

  const settle = () => new Promise((done) => setImmediate(done));
  async function pass(ms) {   // time goes by: timers in their order, and what they set off
    const end = now + ms;
    for (;;) {
      await settle();
      const [id, next] = [...timers].filter(([, one]) => one.at <= end).sort(([, a], [, b]) => a.at - b.at)[0] || [];
      if (!next) break;
      timers.delete(id);
      now = Math.max(now, next.at);
      next.run();
    }
    now = end;
    await settle();
  }
  function card(id, { size = true, portrait = false } = {}) {
    const node = new Node("al-card");
    const figure = new Node("al-figure");
    const still = new Node(portrait ? "al-art is-portrait" : "al-art");
    if (size) still.style.width = "100px";
    const floor = new Node("al-floor");
    floor.append(figure);
    figure.append(still);
    Object.assign(node.box, { left: -200, top: -200, width: 500, height: 700 });
    Moving.watch(node);
    Moving.of(node, figure, { form_id: id });
    cards.push(node);
    return Object.assign(node, {
      still,
      figure,
      moves: () => figure.classList.contains("is-moving"),
      canvas: () => figure.children.find((one) => one.names.has("al-moves")),
      at: () => figure.children.find((one) => one.names.has("al-moves"))?.shows,
      turnTo(form) { const other = new Node("al-figure"); floor.append(other); other.append(Object.assign(new Node("al-art"), { style: { width: "100px" } })); Moving.of(node, other, { form_id: form }); return () => other.classList.contains("is-moving"); },
    });
  }
  const tell = (who, name) => { for (const run of heard[who][name] || []) run({}); };
  const tick = (on) => { const box = Moving.box().children[0]; box.checked = on; box.say("change"); return box; };
  return { Moving, world, stored, pass, card, tell, tick, see: (...args) => world.see(...args) };
}

test("all cards in sight move, and one out of sight stops", async () => {
  const { card, see, pass } = browser({ films: { a: 5, b: 5, c: 5 } });
  const [a, b, c] = ["a", "b", "c"].map((id) => card(id));
  see(a, true); see(b, true);
  await pass(1000);
  assert.deepEqual([a.moves(), b.moves(), c.moves()], [true, true, false]);
  const was = a.at();
  await pass(100);
  assert.equal(a.at(), (was + 1) % 5);
  assert.deepEqual(a.canvas().set, { "aria-hidden": "true" }, "a screen reader is not told of it");
  a.say("pointerenter");
  b.say("pointerenter");
  await pass(1000);
  assert.equal(a.moves(), true, "the pointer went over it: it goes on like the others");
  see(a, false);
  assert.equal(a.moves(), false);
});

test("without the tick only the card that is pointed at moves, and it stops where it began", async () => {
  const { card, see, pass, tick, stored } = browser({ films: { a: 5, b: 5 } });
  const [a, b] = ["a", "b"].map((id) => card(id));
  see(a, true); see(b, true);
  tick(false);
  await pass(2000);
  assert.deepEqual([a.moves(), b.moves(), stored[KEY]], [false, false, "off"]);
  a.say("pointerenter");
  await pass(300);
  assert.deepEqual([a.moves(), b.moves()], [true, false]);
  while (a.at() !== 2) await pass(100);
  a.say("pointerleave");
  const seen = [];
  while (a.moves()) { seen.push(a.at()); await pass(100); }
  assert.deepEqual(seen, [2, 3, 4, 0]);
  a.say("pointerenter");
  await pass(300);
  while (a.at() !== 2) await pass(100);
  a.say("pointerleave");
  await pass(100);
  a.say("pointerenter");   // back again before it came to its end
  await pass(1000);
  assert.equal(a.moves(), true);
  a.say("pointerleave");
  b.say("pointerenter", { pointerType: "touch" });
  b.say("pointerleave", { pointerType: "touch" });
  await pass(1000);
  assert.equal(b.moves(), true, "on a phone the one touched last goes on");
  b.isConnected = false;   // the list was left through it
  see(b, false);
  b.isConnected = true;
  see(b, true);
  await pass(1000);
  assert.equal(b.moves(), false, "back on the list nothing points at it");
});

test("the tick lets all of them move again, and is kept for the next visit", async () => {
  const { card, see, pass, tick, stored } = browser({ films: { a: 5, b: 5 }, stored: { [KEY]: "off" } });
  const [a, b] = ["a", "b"].map((id) => card(id));
  see(a, true); see(b, true);
  await pass(1000);
  assert.deepEqual([a.moves(), b.moves()], [false, false]);
  tick(true);
  await pass(1000);
  assert.deepEqual([a.moves(), b.moves(), stored[KEY]], [true, true, "on"]);
});

test("the keyboard moves a card like the pointer does, and another form of a card moves in the first one's place", async () => {
  const { card, see, pass } = browser({ films: { a: 5, b: 5 }, stored: { [KEY]: "off" } });
  const a = card("a");
  see(a, true);
  a.focused = true;
  a.say("focusin");
  await pass(500);
  assert.equal(a.moves(), true);
  const other = a.turnTo("b");
  await pass(500);
  assert.deepEqual([a.moves(), other()], [false, true]);
});

test("whoever asked for less movement sees none, unless they tick the box", async () => {
  const { card, see, pass, tick, Moving } = browser({ films: { a: 5 }, calm: true });
  const a = card("a");
  see(a, true);
  assert.equal(Moving.box().children[0].checked, false);
  a.say("pointerenter");
  await pass(1000);
  assert.equal(a.moves(), false);
  tick(true);
  await pass(1000);
  assert.equal(a.moves(), true);
});

test("the system's own switch for less movement counts at once, also with the page open", async () => {
  const { Moving, world, card, see, pass, tell, tick } = browser({ films: { a: 5, b: 5 } });
  const [a, b] = ["a", "b"].map((id) => card(id));
  const label = Moving.box();
  const box = label.children[0];
  assert.match(label.title, /only the one you point at does/);
  see(a, true); see(b, true);
  await pass(1000);
  assert.deepEqual([a.moves(), b.moves(), box.checked], [true, true, true]);
  while (a.at() !== 2) await pass(100);
  world.calm = true;
  tell("media", "change");
  assert.equal(box.checked, false);
  await pass(100);
  assert.deepEqual([a.at(), a.moves()], [3, true], "it plays on to its first moment");
  await pass(1000);
  assert.deepEqual([a.moves(), b.moves()], [false, false], "they stop where they began");
  assert.equal(Moving.box().title, undefined, "it doesn't promise what the system's switch forbids");
  const second = tick(true);
  await pass(1000);
  assert.deepEqual([a.moves(), b.moves()], [true, true], "ticked by hand: that counts more");
  tell("media", "change");
  await pass(1000);
  assert.deepEqual([a.moves(), second.checked], [true, true]);

  const other = browser({ films: { a: 5 }, calm: true });
  const c = other.card("a");
  const empty = other.Moving.box().children[0];
  other.see(c, true);
  await other.pass(1000);
  assert.deepEqual([c.moves(), empty.checked], [false, false]);
  other.world.calm = false;
  other.tell("media", "change");
  await other.pass(1000);
  assert.deepEqual([c.moves(), empty.checked], [true, true]);
});

test("wide wings: the Aniimo goes to the side with more room, and is drawn smaller only for what still doesn't fit", async () => {
  // a card of 200 x 250, the still picture of 100 x 100 stands 30 from its left edge: 75 to go from its middle to the left, 115 to the right
  const places = { some: [-.4, 0, 1.3, 1], wide: [-.5, 0, 2, 1], even: [-.5, 0, 2.3, 1], right: [0, 0, 1.8, 1], high: [0, -1, 1, 2], both: [-.5, -1, 2, 2], fits: [-.2, 0, 1.4, 1], huge: [-3, 0, 4, 1] };
  const { card, see, pass } = browser({ films: Object.fromEntries(Object.keys(places).map((id) => [id, 5])), places });
  const seen = {};
  for (const id of Object.keys(places)) {
    const one = card(id);
    Object.assign(one.box, { left: 0, top: 0, width: 200, height: 250 });
    Object.assign(one.figure.parent.box, { left: 0, top: 0, width: 160, height: 200 });
    Object.assign(one.figure.box, { left: 30, top: 90 });
    see(one, true);
    await pass(400);
    assert.equal(one.moves(), true, id);
    seen[id] = [one.figure.style.translate || "", one.figure.style.scale || ""];
    see(one, false);
    assert.deepEqual([one.figure.style.translate || "", one.figure.style.scale || ""], ["", ""], `${id}: the still picture stands where it stood`);
  }
  assert.deepEqual(seen, {
    some: ["15.0px", ""],          // 90 to the left: 15 aside are enough
    wide: ["20.0px", "0.950"],     // 100 to both sides: 95 after a step of 20
    even: ["7.6px", "0.826"],      // 100 and 130: further aside the other wing would be cut
    right: ["-15.0px", ""],        // 130 to the right: 15 aside are enough, and the left has them
    high: ["", "0.780"],           // 200 high, 156 below the card's first line
    both: ["3.0px", "0.780"],      // so much smaller it only needs 78 to the left
    fits: ["", ""],
    huge: ["20.0px", "0.600"],     // never further aside, and never smaller than this
  });
});

test("nothing is loaded or begun while the wall is scrolled", async () => {
  const { card, see, pass, tell, world } = browser({ films: { a: 5 } });
  const a = card("a");
  see(a, true);
  for (let i = 0; i < 10; i += 1) { tell("document", "scroll"); await pass(100); }
  assert.equal(world.asked.filter((url) => url.endsWith(".avif")).length, 0);
  await pass(300);
  assert.equal(a.moves(), true);
});

test("a film still on its way is stopped when its card is gone, and asked for anew when it comes back", async () => {
  const { card, see, pass, world, Moving } = browser({ films: { a: 5 } });
  const a = card("a");
  world.slow.add("a");
  see(a, true);
  await pass(500);
  assert.deepEqual([world.stopped, Moving.state().films], [[], 1]);
  see(a, false);
  await pass(10);
  assert.deepEqual([world.stopped, Moving.state().films, world.decoders], [["a"], 0, 0]);
  world.slow.clear();
  see(a, true);
  await pass(500);
  assert.equal(a.moves(), true);
  const old = browser({ films: { a: 5 }, decoder: false });   // the same where the film is an ordinary picture
  const b = old.card("a");
  old.world.slow.add("a");
  old.see(b, true);
  await old.pass(500);
  assert.match(old.world.images[0].src, /a\.avif$/u);
  old.see(b, false);
  assert.equal(old.world.images[0].src, "");
});

test("a card whose canvas was emptied by the graphics driver is drawn again, also at rest", async () => {
  const { card, see, pass, world, tell } = browser({ films: { a: 5 } });
  const a = card("a");
  see(a, true);
  await pass(500);
  world.focused = false;
  tell("window", "blur");
  await pass(5000);
  assert.equal(a.at(), 0);
  a.canvas().shows = "nothing";
  a.canvas().say("contextrestored");
  assert.equal(a.at(), 0);
});

test("on a page that isn't shown nothing is drawn, and it goes on when it is shown again", async () => {
  const { card, see, pass, world, tell } = browser({ films: { a: 5 } });
  const a = card("a");
  see(a, true);
  await pass(500);
  world.page.hidden = true;
  await pass(200);
  const was = a.at();
  await pass(330);
  assert.equal(a.at(), was);
  world.page.hidden = false;
  tell("document", "visibilitychange");
  await pass(130);
  assert.equal(a.at(), (was + 1) % 5);
});

test("a picture that is ready only after its film was given up is let go", async () => {
  const ids = Array.from({ length: 6 }, (_, i) => `f${i}`);   // 18 MB each: five fit
  const { card, see, pass, world, Moving } = browser({ films: Object.fromEntries(ids.map((id) => [id, 30])), height: 400 });
  const [first, ...others] = ids.map((id) => card(id));
  world.held = "f0";
  see(first, true);
  await pass(500);
  assert.equal(world.waiting.length, 1);
  see(first, false);
  for (const one of others) see(one, true);
  await pass(4000);
  assert.deepEqual([Moving.state().films, Moving.state().playing, world.decoders], [5, 0, 0]);
  world.waiting[0]();
  await pass(100);
  assert.equal(world.open, 5 * 30);
});

test("pictures are kept only as far as there is room, and given up when their cards are gone", async () => {
  const ids = Array.from({ length: 12 }, (_, i) => `f${i}`);   // 400 x 400 points x 4 bytes x 30 pictures = 18 MB each
  const { card, see, pass, world, Moving } = browser({ films: Object.fromEntries(ids.map((id) => [id, 30])), height: 400 });
  const cards = ids.map((id) => card(id));
  for (const one of cards) see(one, true);
  await pass(4000);
  const { kept, playing, moving } = Moving.state();
  assert.equal(moving, 12);
  assert.ok(kept <= 96, `${kept} MB are kept`);
  assert.equal(playing, 7, "five fit, seven are decoded as they play");
  assert.ok(world.open <= 5 * 30 + 7 * 3, `${world.open} pictures are open`);
  const seen = new Set();
  for (let i = 0; i < 40; i += 1) { seen.add(cards[11].at()); await pass(100); }
  assert.equal(seen.size, 30, "one that is decoded as it plays shows all its pictures");
  const twin = card("f11");
  see(twin, true);
  await pass(1000);
  for (let i = 0; i < 5; i += 1) { assert.equal(twin.at(), cards[11].at(), "two cards with the same form show the same moment"); await pass(100); }
  const work = world.decoded;
  await pass(1000);
  assert.ok(world.decoded - work <= 7 * 11, `${world.decoded - work} pictures were made in ten beats: one for each film and beat is enough`);
  see(cards[11], false);
  const alone = twin.at();
  await pass(300);
  assert.equal(twin.at(), (alone + 3) % 30, "one of the two is gone, the other goes on");
  for (const one of [...cards, twin]) see(one, false);
  await pass(200);
  assert.deepEqual([world.open, world.decoders], [5 * 30, 0], "those decoded as they play are let go at once");
  const next = card("f11");
  see(next, true);
  await pass(4000);
  assert.ok(Moving.state().kept <= 96);
  assert.deepEqual([next.moves(), Moving.state().playing, world.decoders], [true, 0, 0], "one that found no room before gets it from those whose cards are gone");
});

test("they rest while another window is in front, and on a page nobody touches", async () => {
  const { card, see, pass, tell, world } = browser({ films: { a: 5 } });
  const a = card("a");
  see(a, true);
  await pass(1000);
  world.focused = false;
  tell("window", "blur");
  await pass(4000);
  assert.equal(a.at(), 0);
  await pass(1000);
  assert.equal(a.at(), 0, "they rest at their first moment");
  tell("window", "pointermove");
  await pass(300);
  assert.notEqual(a.at(), 0);
  await pass(4000);
  assert.equal(a.at(), 0, "and again, three seconds after the last movement");
  world.focused = true;
  tell("window", "focus");
  await pass(120_050);
  const was = a.at();
  await pass(100);
  assert.notEqual(a.at(), was, "with the focus they never rest");
  world.focused = false;   // never had it: no blur is heard
  tell("window", "pointermove");
  await pass(50_000);
  const still = a.at();
  await pass(100);
  assert.notEqual(a.at(), still);
  await pass(12_000);
  assert.equal(a.at(), 0);
});

test("what has no film, or one that can't be had, stays the still picture", async () => {
  const { card, see, pass, world, Moving } = browser({ films: { a: 5, b: 5 } });
  world.broken.add("a");
  const [a, none, portrait] = [card("a"), card("zz"), card("b", { portrait: true })];
  for (const one of [a, none, portrait]) see(one, true);
  await pass(1500);
  assert.deepEqual([a, none, portrait].map((one) => one.moves()), [false, false, false]);
  assert.deepEqual(plain(Moving.state()), { films: 0, kept: 0, playing: 0, moving: 0, resting: false });
  const late = card("b", { size: false });
  see(late, true);
  await pass(1000);
  assert.equal(late.moves(), false, "the still picture isn't there yet");
  late.still.style.width = "100px";
  late.still.say("load");
  await pass(500);
  assert.equal(late.moves(), true);
});

test("a browser that can't take a film apart shows it as a picture; without the list of films there is no box", async () => {
  const old = browser({ films: { a: 5 }, decoder: false });
  const a = old.card("a");
  old.see(a, true);
  await old.pass(1000);
  assert.equal(a.moves(), true);
  assert.equal(old.world.decoded, 0);
  const box = old.Moving.box();
  await old.pass(10);
  assert.ok(!box.hidden);
  const without = browser({ films: { a: 5 }, list: false });
  const hidden = without.Moving.box();
  await without.pass(10);
  assert.equal(hidden.hidden, true);
});
