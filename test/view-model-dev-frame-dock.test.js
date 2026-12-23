// View Model and Developer Mode models: a released model is drawn in the dock's one frame, a model from the Developer
// Mode overlay in a frame of its own inside the page. Opening a Developer Mode model right after a released one left the
// dock on screen - two models at once, the new one over the old (the page of the earlier Aniimo is replaced, its host is
// never stopped). The dock's model now leaves the screen and stops drawing when a Developer Mode model starts. The
// dock's own functions run here against a stand-in page.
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
// (the page has other viewers with a start and a stop of their own: only View Model's)
const attachSource = region("\nfunction attachViewModel(", "\n// ---- View Model links");
function part(start, end) {
  const a = attachSource.indexOf(start), z = attachSource.indexOf(end, a + start.length);
  assert(a >= 0 && z > a);
  return attachSource.slice(a, z);
}

function page() {
  const frames = [];
  const element = (tag) => {
    const node = { tag, attributes: {}, dataset: {}, children: [], removed: false,
      setAttribute(name, value) { node.attributes[name] = value; },
      append(...kids) { node.children.push(...kids); }, remove() { node.removed = true; } };
    if (tag === "iframe") { node.sent = []; node.contentWindow = { postMessage: (message, origin) => node.sent.push({ message, origin }) }; frames.push(node); }
    return node;
  };
  const document = { createElement: element, body: { prepend() {} } };
  const window = { addEventListener() {}, matchMedia: () => ({ matches: true }) };
  const api = new Function("VIEW_MODEL_ORIGIN", "VIEW_MODEL_PATH", "document", "window", "navigator",
    `${dockSource};return { viewModelDock, viewModelDockShow, viewModelDockMessage, releaseViewModelDock };`)(
    ORIGIN, "/v/stage4/player-3846247/frame-player.html", document, window, { gpu: {} });
  const says = (data) => api.viewModelDockMessage({ origin: ORIGIN, source: api.viewModelDock.frame.contentWindow, data: { source: "aniilogs-viewer", ...data } });
  return { ...api, frames, says };
}
const sent = (frame) => frame.sent.map((x) => x.message);

test("the dock's model leaves the screen and stops drawing; its frame and its look stay", () => {
  const p = page();
  p.viewModelDockShow("1005100:common");
  p.says({ type: "state", state: "ready" });
  // (a released model's page holds the dock and shows it)
  p.viewModelDock.host = { onViewerMessage() {} };
  p.viewModelDock.el.dataset.on = "1";
  p.says({ type: "state", state: "shown", choice: "1005100:common" });
  const before = p.frames[0].sent.length;
  p.releaseViewModelDock();
  assert.equal(p.viewModelDock.host, null);
  assert.equal("on" in p.viewModelDock.el.dataset, false);
  assert.deepEqual(sent(p.frames[0]).slice(before), [{ source: "aniilogs-site", type: "pause" }]);
  assert.equal(p.frames[0].sent.at(-1).origin, ORIGIN);
  // (the frame is not thrown away: the next released model switches inside it)
  assert.equal(p.frames.length, 1);
  assert.equal(p.frames[0].removed, false);
  assert.equal(p.viewModelDock.choice, "1005100:common");
  assert.equal(p.viewModelDock.state, "shown");
});

test("with no dock yet there is nothing to release", () => {
  const p = page();
  p.releaseViewModelDock();
  assert.equal(p.frames.length, 0);
  assert.equal(p.viewModelDock.el, null);
});

test("a Developer Mode model's start releases the dock before it makes its own frame", () => {
  const start = part("  host.start = (", "  host.stop = (");
  const released = start.indexOf("    if (!devModel) {"), back = start.indexOf("      return;\n    }", released);
  const release = start.indexOf("    releaseViewModelDock();"), own = start.indexOf('    frame = document.createElement("iframe");');
  assert(released >= 0 && back > released, "the released branch returns before the Developer Mode part");
  assert(release > back, "the release is in the Developer Mode part, not in the released one");
  assert(own > release, "and comes before the model's own frame");
  assert.equal(start.split("releaseViewModelDock();").length, 2, "once");
});

test("a released model's page releases the dock only while it holds it", () => {
  const stop = part("  host.stop = (", "  host.control = (");
  assert.match(stop, /if \(viewModelDock\.host === host\) releaseViewModelDock\(\);/u);
});
