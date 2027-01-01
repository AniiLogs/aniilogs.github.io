// GET /api/progress/journal: which ticks of the checklist stand for which pages of the game's Journey Journal. aLogs reads the pages
// in the game and ticks these.
import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.js";

const pin = (id, pages, more = {}) => ({ category: "journal", journal_pages: pages, completion_states: [{ id, label: "Collected" }], ...more });
const files = {
  "checklist_data.json": {
    entries: [
      pin("pin:astra:journal_curio:A:collected", [103002]), pin("pin:x:journal_writings:B:collected", [100201, 100202]),
      pin("pin:x:journal_curio:C:collected", [113500]), pin("pin:x:journal_curio:D:collected", [113500]),
      { category: "chests", completion_states: [{ id: "pin:x:chest:E:collected" }] }, pin("pin:x:journal_curio:F:collected", [1], { counts_toward_total: false }),
    ],
  },
  "checklist_collections.json": { entries: [{ id: "page:112101", group: "journal-writings", name: ["Ending 1"] }, { id: "badge:1", name: ["A badge"] }] },
};
const env = (has = files) => ({
  CONTENT_RELEASE_ENABLED: "true",
  CONTENT: {
    head: async (key) => (has[key.split("/").pop()] ? { etag: "one" } : null),
    get: async (key) => (has[key.split("/").pop()] ? { body: JSON.stringify(has[key.split("/").pop()]) } : null),
  },
});
const ask = (from) => worker.fetch(new Request("https://api.aniilogs.example/api/progress/journal"), from);

test("every tick of the Journal with its pages, the same for everyone, and nothing else", async () => {
  const answer = await ask(env());
  assert.equal(answer.status, 200);
  assert.deepEqual(await answer.json(), {
    ticks: [
      { id: "pin:astra:journal_curio:A:collected", pages: [103002] },
      { id: "pin:x:journal_writings:B:collected", pages: [100201, 100202] },
      { id: "pin:x:journal_curio:C:collected", pages: [113500] },
      { id: "pin:x:journal_curio:D:collected", pages: [113500] },
      { id: "page:112101", pages: [112101] },
    ],
  });
});

test("without the checklist's files it says so, and never an empty list", async () => {
  for (const missing of Object.keys(files)) {
    const answer = await ask(env({ ...files, [missing]: undefined }));
    assert.equal(answer.status, 503, missing);
    assert.equal((await answer.json()).ticks, undefined);
  }
});
