// The week the site calls current (currentInterlinkCycle): the running week, then the next listed week as soon as the
// running one closes, so its bosses show before it opens (the owner, 17 Dec). Made-up weeks.
import assert from "node:assert/strict";
import test from "node:test";

import { currentInterlinkCycle } from "../src/index.js";

const WED = 1797451200;            // a Wednesday 20:00 UTC
const week = (id, n) => ({ id, season: 2, start: WED + n * 7 * 86400, end: WED + n * 7 * 86400 + 4 * 86400 + 12 * 3600 - 1, bosses: [] });
const LIST = [week("5001", 0), week("5002", 1), week("5003", 2)];

test("the running week is current; once it closes the next listed week is, before it opens", () => {
  assert.equal(currentInterlinkCycle(LIST, WED + 3600).id, "5001");                   // Wednesday night, running
  assert.equal(currentInterlinkCycle(LIST, LIST[0].end).id, "5001");                 // its last second
  assert.equal(currentInterlinkCycle(LIST, LIST[0].end + 1).id, "5002");             // Monday 08:00: next week's bosses
  assert.equal(currentInterlinkCycle(LIST, LIST[1].start - 60).id, "5002");          // still before it opens
  assert.equal(currentInterlinkCycle(LIST, LIST[1].start + 60).id, "5002");
});

test("no next week known: the last week stays; ahead false keeps the last that started; nothing started: the last listed", () => {
  assert.equal(currentInterlinkCycle(LIST, LIST[2].end + 86400).id, "5003");
  assert.equal(currentInterlinkCycle(LIST, LIST[0].end + 1, { ahead: false }).id, "5001");
  assert.equal(currentInterlinkCycle(LIST, WED - 86400).id, "5003");
});
