// View Model on phones (issue 346): once an Aniimo's page has been open a moment, the viewer frame opens in its prepare
// mode (?prepare=<choice>, no look loaded); View Model then asks that frame for the look. Every later Aniimo's page asks
// the open frame to prepare that Aniimo's own shaders ({type: "prepare", choice}). The dock's own functions run here
// against a stand-in page.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = (await readFile(new URL("../public/explorer/app.js", import.meta.url), "utf8")).replaceAll("\r\n", "\n");
function region(start, end) {
  const a = source.indexOf(start), z = source.indexOf(end, a + start.length);
  assert(a >= 0 && z > a);
  return source.slice(a, z);
}
const ORIGIN = "https://viewer.example";
const dockSource = region("const VIEW_MODEL_PRELOAD_MS", "\nfunction attachViewModel(");

function page({ connection, gpu = true, desktop = false } = {}) {
  const frames = [], listeners = [];
  const element = (tag) => {
    const node = { tag, attributes: {}, dataset: {}, children: [], removed: false,
      setAttribute(name, value) { node.attributes[name] = value; },
      append(...kids) { node.children.push(...kids); }, remove() { node.removed = true; } };
    if (tag === "iframe") { node.sent = []; node.contentWindow = { postMessage: (message, origin) => node.sent.push({ message, origin }) }; frames.push(node); }
    return node;
  };
  const document = { createElement: element, body: { prepend() {} } };
  const window = { addEventListener: (type, fn) => listeners.push([type, fn]), matchMedia: () => ({ matches: desktop }) };
  const navigator = { ...(gpu ? { gpu: {} } : {}), ...(connection ? { connection } : {}) };
  const api = new Function("VIEW_MODEL_ORIGIN", "VIEW_MODEL_PATH", "document", "window", "navigator",
    `${dockSource};return { viewModelDock, viewModelDockLoad, viewModelDockPrepare, viewModelDockShow, viewModelDockMessage, viewModelPrepareAllowed, viewModelPreloadAllowed };`)(
    ORIGIN, "/v/stage4/player-3846247/frame-player.html", document, window, navigator);
  // a message from the viewer in the dock's frame
  const says = (data, frame = api.viewModelDock.frame) => api.viewModelDockMessage({ origin: ORIGIN, source: frame.contentWindow, data: { source: "aniilogs-viewer", ...data } });
  return { ...api, frames, says };
}
const query = (frame) => new URL(frame.src).searchParams;
const sent = (frame) => frame.sent.map((x) => x.message);

test("a phone's frame opens to prepare: its address names no look to load", () => {
  const p = page();
  p.viewModelDockPrepare("1005100:common");
  assert.equal(p.frames.length, 1);
  assert.equal(query(p.frames[0]).get("prepare"), "1005100:common");
  assert.equal(query(p.frames[0]).get("choice"), null);
  assert.equal(query(p.frames[0]).get("embed"), "1");
  assert.equal(new URL(p.frames[0].src).origin, ORIGIN);
  assert.equal(p.viewModelDock.choice, "");
  assert.equal(p.viewModelDock.ready, false);
});

test("the frame opens once: a later Aniimo's page asks the open viewer to prepare", () => {
  const p = page();
  p.viewModelDockPrepare("1005100:common");
  p.says({ type: "state", state: "ready" });
  p.viewModelDockPrepare("1064400:common");
  assert.equal(p.frames.length, 1);
  assert.deepEqual(sent(p.frames[0]), [{ source: "aniilogs-site", type: "pause" }, { source: "aniilogs-site", type: "prepare", choice: "1064400:common" }]);
  assert.equal(p.frames[0].sent.at(-1).origin, ORIGIN);
  // (nothing of the dock changes: no look is on its way)
  assert.equal(p.viewModelDock.choice, "");
  assert.equal(p.viewModelDock.state, "");
});

test("a viewer that is still starting is not asked: its own address has it preparing", () => {
  const p = page();
  p.viewModelDockPrepare("1005100:common");
  p.viewModelDockPrepare("1064400:common");
  assert.equal(p.frames.length, 1);
  assert.deepEqual(sent(p.frames[0]), []);
});

test("the look the dock holds is not prepared again; another Aniimo's page is, also after a model was open", () => {
  const p = page();
  p.viewModelDockPrepare("1005100:common");
  p.says({ type: "state", state: "ready" });
  p.viewModelDockShow("1005100:common");
  const before = p.frames[0].sent.length;
  p.viewModelDockPrepare("1005100:common");
  assert.equal(p.frames[0].sent.length, before);
  p.viewModelDockPrepare("1064400:common");
  assert.deepEqual(sent(p.frames[0]).at(-1), { source: "aniilogs-site", type: "prepare", choice: "1064400:common" });
  assert.equal(p.viewModelDock.choice, "1005100:common");   // (the dock still holds the look it showed)
  assert.equal(p.frames.length, 1);
});

test("View Model asks the prepared frame for the look", () => {
  const p = page();
  p.viewModelDockPrepare("1005100:common");
  p.says({ type: "state", state: "ready" });
  p.says({ type: "state", state: "prepared" });
  assert.equal(p.viewModelDock.state, "");   // (nothing is shown: "prepared" is no state of a look)
  p.viewModelDockShow("1005100:common");
  assert.equal(p.frames.length, 1);
  assert.deepEqual(sent(p.frames[0]).at(-1), { source: "aniilogs-site", type: "show", choice: "1005100:common" });
  assert.equal(p.frames[0].sent.at(-1).origin, ORIGIN);
  assert.equal(p.viewModelDock.choice, "1005100:common");
  assert.equal(p.viewModelDock.state, "loading");
  assert.equal(p.viewModelDock.switched, true);
});

test("View Model before the frame is ready opens a frame of its own, as without preparing", () => {
  const p = page();
  p.viewModelDockPrepare("1005100:common");
  p.viewModelDockShow("1005100:common");
  assert.equal(p.frames.length, 2);
  assert.equal(p.frames[0].removed, true);
  assert.equal(query(p.frames[1]).get("choice"), "1005100:common");
  assert.equal(query(p.frames[1]).get("prepare"), null);
  assert.equal(p.viewModelDock.frame, p.frames[1]);
});

test("a viewer that fails while it only prepares is not asked for a look", () => {
  const p = page();
  p.viewModelDockPrepare("1005100:common");
  p.says({ type: "state", state: "ready" });
  p.says({ type: "state", state: "failed", choice: null, message: "load error" });
  p.viewModelDockShow("1005100:common");
  assert.equal(p.frames.length, 2);
  assert.equal(query(p.frames[1]).get("choice"), "1005100:common");
});

test("a look the prepared viewer cannot show starts in a new frame", () => {
  const p = page();
  p.viewModelDockPrepare("1005100:common");
  p.says({ type: "state", state: "ready" });
  p.viewModelDockShow("1005100:style-01");
  p.says({ type: "state", state: "failed", choice: "1005100:style-01", message: "this look is not available" });
  assert.equal(p.frames.length, 2);
  assert.equal(query(p.frames[1]).get("choice"), "1005100:style-01");
});

test("no preparing with Save-Data, on a 2g connection, or without WebGPU", () => {
  assert.equal(page().viewModelPrepareAllowed(), true);
  assert.equal(page({ connection: { effectiveType: "4g" } }).viewModelPrepareAllowed(), true);
  assert.equal(page({ connection: { saveData: true } }).viewModelPrepareAllowed(), false);
  assert.equal(page({ connection: { effectiveType: "2g" } }).viewModelPrepareAllowed(), false);
  assert.equal(page({ connection: { effectiveType: "slow-2g" } }).viewModelPrepareAllowed(), false);
  assert.equal(page({ gpu: false }).viewModelPrepareAllowed(), false);
});

test("an Aniimo's page prepares only where it does not load the model ahead", () => {
  const attach = region("\nfunction attachViewModel(", "\n// ---- View Model links");
  // desktop: the whole model, as before; everywhere else the prepare mode, after the same wait
  assert.match(attach, /if \(!devModel && !state\.aniilogModelMode && viewModelPreloadAllowed\(\)\) \{[\s\S]*?viewModelDockShow\([\s\S]*?\} else if \(!devModel && !state\.aniilogModelMode && viewModelPrepareAllowed\(\)\) \{[\s\S]*?viewModelDockPrepare\(`\$\{formId\}:\$\{viewModelAppearanceFor\(entry, appearances\)\}`\);\s*\}, VIEW_MODEL_PRELOAD_MS\);/u);
  // not while a model is open, and not for a page that is gone
  assert.match(attach, /if \(!record\.isConnected \|\| viewModelDock\.host \|\| state\.aniilogModelMode\) return;\s*placeViewModel\(\);\s*viewModelDockPrepare\(/u);
});
