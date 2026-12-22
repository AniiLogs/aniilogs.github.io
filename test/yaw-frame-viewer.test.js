import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const explorer = await readFile(new URL("../public/explorer/app.js", import.meta.url), "utf8");
const styles = await readFile(new URL("../public/explorer/styles.css", import.meta.url), "utf8");
const validatorSource = explorer.slice(
  explorer.indexOf("function approvedYawFrames("),
  explorer.indexOf("const LEGACY_ANIILOG_EXPANDED_GROUPS_STORAGE_KEY"),
);
const approve = new Function(`${validatorSource}; return approvedPetManualVariants;`)();
const viewerSource = explorer.slice(
  explorer.indexOf("function attachYawFrameViewer("),
  explorer.indexOf("function attachPackedAniimoBackdrop("),
);

const entry = { form_id: "1002603", form_key: "rainbow", name: "Test Aniimo", form_label: "Rainbow" };
const turntable = {
  renderVerified: true,
  transparentBackground: true,
  basePath: "./assets/aniimo-turntables/1002603/sparkling-03",
  frameCount: 36,
  format: "webp",
};
const videoVariant = {
  id: "sparkling-03",
  style: 3,
  video: "./media/aniimo/petmanual/1002603/sparkling-03.mp4",
  video_layout: "rgb-alpha-vertical",
  renderSource: "client-authored-capture",
  renderVerified: true,
  representativeHash: "a".repeat(64),
  turntable,
};
const manifest = {
  schema: "aniilogs.private.petmanual-artwork-manifest.v1",
  reviewStatus: "approved",
  sourcePackage: 3535596,
  forms: { "1002603": { formId: 1002603, variants: [videoVariant] } },
};

test("normal Aniilog video preview remains visible while unopened frame output stays hidden", () => {
  assert.match(styles, /\.catalog-aniimo-video-backdrop \{[^}]*opacity: 0\.24;/u);
  assert.match(styles, /\.catalog-aniimo-turntable \{[^}]*opacity: 0;/u);
  assert.match(styles, /\.catalog-aniimo-turntable \{[^}]*grid-template-rows: minmax\(0, 1fr\);/u);
  assert.match(explorer, /if \(state\.aniilogShowcaseMode\) turntable\.start\(\);/u);
});

test("desktop artwork rotation stays centered beside the visible Aniimo index", () => {
  assert.match(styles, /@media \(min-width: 821px\) and \(pointer: fine\) \{\s*body\.aniilog-artwork-mode \.app-shell:not\(\.is-sidebar-collapsed\) .catalog-aniimo-turntable \{\s*\/\*[^*]*\*\/\s*left: clamp\(280px, 21vw, 360px\);\s*right: 0;\s*width: auto;/u);
  assert.doesNotMatch(styles, /100vw - 360px/u);
  // the Show sidebar tab sits above the map/Aniilog panel (z-index 200), so a collapsed list can always come back
  assert.match(styles, /\.app-shell\.is-sidebar-collapsed \.sidebar-restore-button:not\(\[hidden\]\) \{\s*display: inline-grid;\s*z-index: 221;/u);
});

test("a 3D model stands right of the list, below the top bar with its menus and above the phone tabs", () => {
  // the frame and the page's own host share one measured box; the host's panel is zoomed on big screens
  assert.match(styles, /\.catalog-model-dock \{\s*position: fixed;\s*inset: var\(--model-top, 0px\) 0 var\(--model-bottom, 0px\) var\(--model-left, 0px\);/u);
  assert.match(styles, /\.is-model-view > \.catalog-model-viewer \{\s*position: fixed;\s*\/\*[^*]*\*\/\s*inset: calc\(var\(--model-top, 0px\) \/ var\(--ui-scale, 1\)\) 0 calc\(var\(--model-bottom, 0px\) \/ var\(--ui-scale, 1\)\) calc\(var\(--model-left, 0px\) \/ var\(--ui-scale, 1\)\);/u);

  const source = explorer.slice(explorer.indexOf("const viewModelPlace = "), explorer.indexOf("function viewModelSend("));
  let scale = "1", outfits = false;
  const set = {}, state = { aniilogModelMode: false }, bar = { offsetHeight: 60, querySelector: () => (outfits ? {} : null) };
  const place = new Function("document", "els", "state", "getComputedStyle", "window", `${source}; return placeViewModel;`)(
    { documentElement: { style: { setProperty: (name, value) => { set[name] = value; } } }, getElementById: () => ({ offsetHeight: 57 }) },
    { mapPanel: { getBoundingClientRect: () => ({ left: 336 }) }, catalogPanel: { querySelector: () => bar } },
    state, () => ({ getPropertyValue: () => scale }), {});
  // loaded ahead, no bar on the page yet: a usual bar's height
  place();
  assert.deepEqual(set, { "--model-left": "336px", "--model-bottom": "57px", "--model-top": "80px" });
  // a form with the outfit menus: a taller bar
  state.aniilogModelMode = outfits = true;
  bar.offsetHeight = 127;
  place();
  assert.equal(set["--model-top"], "127px");
  // on a big screen the bar's panel is zoomed
  scale = "1.3";
  outfits = false;
  bar.offsetHeight = 79;
  place();
  assert.equal(set["--model-top"], "103px");
  // back on the page, the next model loaded ahead takes the height the last bar of its kind had
  state.aniilogModelMode = false;
  scale = "1";
  bar.offsetHeight = 60;
  place();
  assert.equal(set["--model-top"], "79px");
  outfits = true;
  place();
  assert.equal(set["--model-top"], "127px");

  // measured once the bar has its menus, and before the model starts at that size
  const mode = explorer.slice(explorer.indexOf("function setAniilogModelMode(enabled) {"), explorer.indexOf("function removeMobileCatalogStickyIdentity() {"));
  const [menus, measured, started] = ['modelControls?.classList.toggle("is-visible", on);', "watchViewModelPlace(on);", "viewer?.start();"].map((text) => mode.indexOf(text));
  assert.ok(menus > 0 && menus < measured && measured < started);
});

test("only package-matched, approved transparent frame outputs reach the viewer", () => {
  const approved = approve(manifest, entry, 3535596);
  assert.deepEqual(approved[0].turntable, {
    basePath: turntable.basePath,
    frameCount: 36,
    format: "webp",
  });
  assert.deepEqual(approve({ ...manifest, reviewStatus: "staged-unapproved" }, entry, 3535596), []);
  assert.deepEqual(approve(manifest, entry, 3535597), []);
  assert.deepEqual(approve({ ...manifest, sourcePackage: undefined }, entry, undefined), []);

  for (const invalid of [
    { renderVerified: false },
    { transparentBackground: false },
    { basePath: "https://example.com/frames" },
    { basePath: "./assets/aniimo-turntables/1017300/diagnostic" },
    { frameCount: 0 },
  ]) {
    const candidate = {
      ...manifest,
      forms: {
        "1002603": {
          formId: 1002603,
          variants: [{ ...videoVariant, turntable: { ...turntable, ...invalid } }],
        },
      },
    };
    const [appearance] = approve(candidate, entry, 3535596);
    assert.equal(appearance.turntable, null);
    assert.equal(appearance.video, videoVariant.video, "the approved MP4 stays available");
  }
});

test("reviewed frame-only output is accepted without inventing a rarity video", () => {
  const frameOnly = {
    ...videoVariant,
    video: "",
    video_layout: "",
    renderSource: "client-authored-capture",
  };
  const candidate = {
    ...manifest,
    forms: { "1002603": { formId: 1002603, variants: [frameOnly] } },
  };
  const [appearance] = approve(candidate, entry, 3535596);
  assert.equal(appearance.video, "");
  assert.deepEqual(appearance.turntable, {
    basePath: turntable.basePath,
    frameCount: turntable.frameCount,
    format: turntable.format,
  });
  assert.deepEqual(approve({
    ...candidate,
    forms: { "1002603": { formId: 1002603, variants: [{ ...frameOnly, renderSource: "browser-reconstruction" }] } },
  }, entry, 3535596), []);
  assert.deepEqual(approve({
    ...candidate,
    forms: { "1002603": { formId: 1002603, variants: [{ ...frameOnly, renderSource: "offline-game-render" }] } },
  }, entry, 3535596), []);
});

function viewerFixture() {
  const requests = [];
  const fallbacks = [];
  class FakeElement {
    constructor() {
      this.children = [];
      this.attributes = new Map();
      this.listeners = new Map();
      this.isConnected = true;
      this.clientWidth = 360;
      const classes = new Set();
      this.classList = {
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        contains: (name) => classes.has(name),
      };
    }

    append(...children) {
      for (const child of children) child.parent = this;
      this.children.push(...children);
    }

    setAttribute(name, value) { this.attributes.set(name, value); }
    getAttribute(name) { return this.attributes.get(name); }
    addEventListener(name, listener) { this.listeners.set(name, listener); }
    dispatch(name, event) { this.listeners.get(name)?.(event); }
    focus() { this.focused = true; }
    setPointerCapture(id) { this.pointerCapture = id; }
    hasPointerCapture(id) { return this.pointerCapture === id; }
    releasePointerCapture() { this.pointerCapture = null; }
    remove() { this.isConnected = false; }
  }
  class FakeImage {
    set src(url) { this.url = url; requests.push(this); }
    get src() { return this.url; }
  }
  const document = { createElement: () => new FakeElement() };
  const contentUrl = (path) => `https://aniilogs-api.pages.dev/api/content/releases/3535596/${path.slice(2)}`;
  const attach = new Function(
    "document", "Image", "contentUrl", "attachPackedAniimoBackdrop",
    `${viewerSource}; return attachYawFrameViewer;`,
  )(document, FakeImage, contentUrl, (...args) => fallbacks.push(args));
  return { attach, requests, fallbacks, FakeElement };
}

test("yaw viewer loads frames on demand and supports touch and keyboard rotation", async () => {
  const { attach, requests, FakeElement } = viewerFixture();
  const record = new FakeElement();
  record.classList.add("is-showcase");
  const appearance = { ...videoVariant, turntable: {
    basePath: turntable.basePath,
    frameCount: turntable.frameCount,
    format: turntable.format,
  } };
  assert.equal(attach(record, entry, appearance), true);
  const viewer = record.children[0];
  assert.equal(viewer.getAttribute("role"), "slider");
  assert.equal(requests.length, 0, "artwork stays unloaded until Show Artwork is opened");
  viewer.start();
  assert.equal(requests.length, 1, "the first frame loads without downloading the sequence");
  assert.match(requests[0].url, /aniilogs-api\.pages\.dev\/api\/content\/releases\/3535596\/assets\/aniimo-turntables\/1002603\/sparkling-03\/frame-000\.webp$/u);

  requests[0].onload();
  await new Promise(setImmediate);
  assert.deepEqual(requests.map((image) => image.url.match(/frame-(\d{3})/u)[1]), ["000", "001", "035"]);

  let prevented = false;
  viewer.dispatch("keydown", { key: "ArrowRight", preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(viewer.getAttribute("aria-valuenow"), "1");
  requests[1].onload();
  await new Promise(setImmediate);
  assert.match(viewer.children[0].src, /frame-001\.webp$/u);

  viewer.dispatch("pointerdown", {
    pointerId: 7, pointerType: "touch", button: 0, clientX: 100, preventDefault() {},
  });
  const requestsBeforeDrag = requests.length;
  viewer.dispatch("pointermove", { pointerId: 7, clientX: 120 });
  assert.equal(viewer.getAttribute("aria-valuenow"), "3");
  assert.equal(requests.length, requestsBeforeDrag, "rapid drag updates are coalesced");
  viewer.dispatch("pointerup", { pointerId: 7 });
  assert.equal(viewer.pointerCapture, null);
});

test("cached drag views appear immediately while nearby prefetch stays bounded", async () => {
  const { attach, requests, FakeElement } = viewerFixture();
  const record = new FakeElement();
  record.classList.add("is-showcase");
  attach(record, entry, { ...videoVariant, turntable });
  const viewer = record.children[0];
  viewer.start();
  requests[0].onload();
  await new Promise(setImmediate);
  assert.deepEqual(requests.map((frame) => frame.url.match(/frame-(\d{3})/u)[1]), ["000", "001", "035"]);

  requests[1].onload();
  await new Promise(setImmediate);
  assert.equal(requests.length, 4, "the next nearby frame starts after a prefetch slot opens");
  viewer.dispatch("pointerdown", {
    pointerId: 9, pointerType: "touch", button: 0, clientX: 100, preventDefault() {},
  });
  viewer.dispatch("pointermove", { pointerId: 9, clientX: 110 });
  await new Promise(setImmediate);
  assert.match(viewer.children[0].src, /frame-001\.webp$/u, "a cached frame does not wait for the drag timer");
  assert.equal(requests.length, 4, "drag prefetch waits for an available background slot");

  requests[2].onload();
  await new Promise(setImmediate);
  assert.match(requests[4].url, /frame-003\.webp$/u, "the next request follows drag direction");
  viewer.dispatch("pointerup", { pointerId: 9 });
});

test("cold drag retargets queued downloads toward the new view", async () => {
  const { attach, requests, FakeElement } = viewerFixture();
  const record = new FakeElement();
  record.classList.add("is-showcase");
  attach(record, entry, { ...videoVariant, turntable });
  const viewer = record.children[0];
  viewer.start();
  requests[0].onload();
  await new Promise(setImmediate);
  viewer.dispatch("pointerdown", {
    pointerId: 10, pointerType: "touch", button: 0, clientX: 100, preventDefault() {},
  });
  viewer.dispatch("pointermove", { pointerId: 10, clientX: 130 });
  assert.equal(viewer.getAttribute("aria-valuenow"), "3");
  assert.equal(requests.length, 3, "a cold drag does not launch unbounded requests");
  requests[1].onload();
  await new Promise(setImmediate);
  assert.match(requests[3].url, /frame-004\.webp$/u, "the free prefetch slot follows the new drag position");
  viewer.dispatch("pointerup", { pointerId: 10 });
});

test("a missing reviewed frame restores the approved MP4", async () => {
  const { attach, requests, fallbacks, FakeElement } = viewerFixture();
  const record = new FakeElement();
  const appearance = { ...videoVariant, turntable: {
    basePath: turntable.basePath,
    frameCount: turntable.frameCount,
    format: turntable.format,
  } };
  attach(record, entry, appearance);
  record.children[0].start();
  requests[0].onerror();
  await new Promise(setImmediate);
  assert.equal(fallbacks.length, 1);
  assert.equal(fallbacks[0][1].showcase_media.turntable, null);
  assert.equal(fallbacks[0][1].showcase_media.video, videoVariant.video);
});

test("a missing frame-only appearance shows an error instead of a wrong rarity video", async () => {
  const { attach, requests, fallbacks, FakeElement } = viewerFixture();
  const record = new FakeElement();
  const appearance = { ...videoVariant, video: "", turntable: {
    basePath: turntable.basePath,
    frameCount: turntable.frameCount,
    format: turntable.format,
  } };
  attach(record, entry, appearance);
  const viewer = record.children[0];
  viewer.start();
  requests[0].onerror();
  await new Promise(setImmediate);
  assert.equal(fallbacks.length, 0);
  assert.equal(viewer.getAttribute("role"), "status");
  assert.match(viewer.children[1].textContent, /could not load/u);
});
