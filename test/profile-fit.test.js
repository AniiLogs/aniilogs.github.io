import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../public/profile-fit.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const context = { window: {} };
vm.runInNewContext(source.split("const fitted = ")[0], context);
const { pack, ROW, STRETCH } = context.window.AniiProfileFit;
const at = (parts) => JSON.parse(JSON.stringify(pack(parts, 0)));
const end = (placed) => Math.max(...placed.map((part) => part.top + part.rows)) * ROW;

test("a short part beside a long one gets the next one under it", () => {
  const [long, short, next] = at([{ span: 3, height: 800 }, { span: 3, height: 200 }, { span: 3, height: 580 }]);
  assert.deepEqual([long.column, short.column, next.column], [0, 3, 3]);
  assert.equal(next.top * ROW, 200);
  assert.equal(next.grows, true);                          // the 20 px left under it
  assert.equal((next.top + next.rows) * ROW, 800);
});

test("the columns are what ends highest, not the first free place", () => {
  const placed = at([{ span: 3, height: 250 }, { span: 3, height: 180 }, { span: 3, height: 140 }, { span: 3, height: 430 }]);
  assert.deepEqual(placed.map((part) => part.column), [0, 0, 0, 3]);      // 570 and 430; one by one it would be 610
  assert.equal(end(placed), 570);
});

test("parts never lie over each other, and one that takes the whole row starts under all before it", () => {
  let seed = 7;
  const random = (count) => { seed = (seed * 48271) % 2147483647; return seed % count; };
  for (let round = 0; round < 60; round += 1) {
    const parts = Array.from({ length: 3 + random(9) }, () => ({ span: [2, 3, 4, 6][random(4)], height: 60 + random(900) }));
    const placed = at(parts);
    placed.forEach((part, index) => {
      assert.ok(part.column >= 0 && part.column + part.span <= 6);
      assert.ok(part.rows * ROW >= parts[index].height && part.rows * ROW <= parts[index].height + STRETCH + ROW);
      for (const other of placed.slice(0, index)) {
        const apart = other.column + other.span <= part.column || part.column + part.span <= other.column
          || other.top + other.rows <= part.top || part.top + part.rows <= other.top;
        assert.ok(apart, JSON.stringify({ parts, part, other }));
        if (part.span === 6) assert.ok(part.top >= other.top + other.rows);
      }
    });
  }
});

test("columns that are kept stay, whatever grows", () => {
  const parts = [{ span: 3, height: 250 }, { span: 3, height: 180 }, { span: 3, height: 140 }, { span: 3, height: 430 }];
  const kept = at(parts).map((part) => part.column);
  parts[0].height = 1400;
  assert.notDeepEqual(at(parts).map((part) => part.column), kept);
  assert.deepEqual(JSON.parse(JSON.stringify(pack(parts, 0, kept))).map((part) => part.column), kept);
});

test("a page with many parts in a group is placed too", () => {
  const placed = at(Array.from({ length: 16 }, (_, index) => ({ span: 3, height: 100 + index * 10 })));
  assert.equal(placed.length, 16);
  assert.ok(placed.every((part) => [0, 3].includes(part.column)));
});
