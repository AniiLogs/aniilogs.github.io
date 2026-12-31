// "From a screenshot" in the Team Builder: the game's party list is read from a picture (public/explorer/party-picture.js).
// No picture of the game is in the repository, so these draw their own: made-up "heads" on made-up cards, laid out as the
// game lays out its list.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const source = await read("public/explorer/party-picture.js");
const context = { window: {} };
vm.createContext(context);
vm.runInContext(source, context);
const { core } = context.window.AniilogsPartyPicture;
const plain = (value) => JSON.parse(JSON.stringify(value));

// a repeatable noise source, so every run draws the same pictures
function random(seed) {
  let state = seed >>> 0;
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// A made-up head: soft blobs of colour in a round shape, on nothing.
const SIZE = 48;
function head(form, seed) {
  const next = random(seed);
  const blobs = Array.from({ length: 14 }, () => [next() * SIZE, next() * SIZE, 4 + next() * 8, next() * 255, next() * 255, next() * 255]);
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const sum = [90, 90, 90];
      let weight = 1;
      for (const [bx, by, size, ...colour] of blobs) {
        const w = 6 * Math.exp(-((x - bx) ** 2 + (y - by) ** 2) / size ** 2);
        weight += w;
        colour.forEach((value, c) => { sum[c] += value * w; });
      }
      const edge = Math.max(0, Math.min(1, (0.98 - Math.hypot(x - SIZE / 2, y - SIZE / 2) / (SIZE / 2)) * 10));
      data.set([sum[0] / weight, sum[1] / weight, sum[2] / weight, edge * 255], (y * SIZE + x) * 4);
    }
  }
  return { form, width: SIZE, height: SIZE, data };
}
const heads = Array.from({ length: 40 }, (_, index) => head(`form${index}`, 500 + index));

const CARD = [219, 224, 234];
const CHOSEN = [233, 238, 250];
const GAP = [242, 245, 255];
function canvas(width, height, colour) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let at = 0; at < data.length; at += 4) data.set([...colour, 255], at);
  return { width, height, data };
}
function fill(image, left, top, wide, high, colour) {
  for (let y = Math.max(0, Math.round(top)); y < Math.min(image.height, Math.round(top + high)); y += 1) {
    for (let x = Math.max(0, Math.round(left)); x < Math.min(image.width, Math.round(left + wide)); x += 1) image.data.set(colour, (y * image.width + x) * 4);
  }
}
// One card of the list: its name (a few dark strokes) and four heads in hexagons, each a little off, with some noise.
function card(image, left, top, wide, forms, { colour = CARD, noise = random(9) } = {}) {
  fill(image, left, top, wide, wide * core.CARD.high, colour);
  fill(image, left + wide * 0.17, top + wide * 0.04, wide * 0.2, wide * 0.04, [70, 70, 90]);
  forms.forEach((form, slot) => {
    const art = heads.find((entry) => entry.form === form);
    const cx = left + wide * (core.CARD.first + core.CARD.step * slot);
    const cy = top + wide * core.CARD.middle;
    const [halfWide, halfHigh] = [wide * core.CARD.halfWide, wide * core.CARD.halfHigh];
    const side = halfWide * 2 * (1.58 + noise() * 0.04);
    const [offX, offY] = [(noise() - 0.5) * halfWide * 0.08, (noise() - 0.5) * halfWide * 0.08];
    for (let y = Math.floor(cy - halfHigh); y <= cy + halfHigh; y += 1) {
      for (let x = Math.floor(cx - halfWide); x <= cx + halfWide; x += 1) {
        const [u, v] = [Math.abs((x + 0.5 - cx) / halfWide), Math.abs((y + 0.5 - cy) / halfHigh)];
        if (u > 1 || v + u * 0.5 > 1 || x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
        const ground = [232, 216, 240];
        const ax = Math.floor(((x + 0.5 - cx - offX) / side + 0.5) * SIZE);
        const ay = Math.floor(((y + 0.5 - cy - offY) / side + 0.5) * SIZE);
        const at = (ay * SIZE + ax) * 4;
        const solid = art ? art.data[at + 3] / 255 : 0;
        const shown = ground.map((value, c) => (art ? art.data[at + c] : 0) * solid + value * (1 - solid) + (noise() - 0.5) * 12);
        image.data.set(shown, (y * image.width + x) * 4);
      }
    }
  });
}
const partiesOf = (image) => core.cards(image).whole.map((place) => [0, 1, 2, 3].map((slot) => core.place(core.portrait(image, place, slot), heads)));

test("the cards of the list are found, at any size, and who is on them", () => {
  for (const wide of [240, 361, 700]) {
    const step = wide * 0.486;
    const image = canvas(Math.round(wide * 1.3), Math.round(step * 3.4), GAP);
    const lists = [["form3", "form7", "form1", "form30"], ["form12", "form7", "form25", "form39"], ["form0", "form18", "form7", "form22"]];
    lists.forEach((forms, row) => card(image, wide * 0.12, step * 0.1 + step * row, wide, forms, { colour: row === 1 ? CHOSEN : CARD }));
    const found = partiesOf(image);
    assert.deepEqual(plain(found.map((places) => places.map(({ form }) => form))), lists, `${wide} px`);
    assert.ok(found.flat().every(({ sure }) => sure), `${wide} px: every one is certain`);
  }
});

test("a card that is cut off is left out and said, another screen gives nothing", () => {
  const image = canvas(460, 420, GAP);
  card(image, 40, -90, 361, ["form1", "form2", "form3", "form4"]);
  card(image, 40, 90, 361, ["form5", "form6", "form8", "form9"]);
  card(image, 40, 340, 361, ["form10", "form11", "form12", "form13"]);
  const { whole, cut } = core.cards(image);
  assert.equal(whole.length, 1);
  assert.equal(cut, 2);
  assert.deepEqual(plain(partiesOf(image)[0].map(({ form }) => form)), ["form5", "form6", "form8", "form9"]);
  const other = canvas(600, 400, [30, 34, 40]);
  fill(other, 100, 100, 300, 60, CARD);
  assert.equal(core.cards(other).whole.length, 0);
});

test("a picture whose colours were changed is read too", () => {
  const image = canvas(460, 400, GAP);
  card(image, 40, 20, 361, ["form1", "form2", "form3", "form4"]);
  card(image, 40, 200, 361, ["form5", "form6", "form8", "form9"], { colour: CHOSEN });
  for (let at = 0; at < image.data.length; at += 4) image.data.set([image.data[at] * 0.82, image.data[at + 1] * 0.8, image.data[at + 2] * 0.7], at);
  assert.deepEqual(plain(partiesOf(image).map((places) => places.map(({ form }) => form))), [["form1", "form2", "form3", "form4"], ["form5", "form6", "form8", "form9"]]);
});

test("nobody is named where the portrait shows none of them, and a card without anybody is no party", () => {
  const image = canvas(460, 200, GAP);
  card(image, 40, 20, 361, ["form1", "nobody", "form3", "form4"]);
  const [places] = partiesOf(image);
  assert.deepEqual(plain(places.map(({ form, sure }) => [form, sure])), [["form1", true], ["", false], ["form3", true], ["form4", true]]);
  assert.equal(core.isParty(places), true);
  assert.equal(core.isParty([places[1]]), false);
});

test("the heads come as one public file, and the screenshot is sent nowhere", async () => {
  const [server, sheet, page] = await Promise.all([read("src/index.js"), read("public/explorer/team-teams.js"), read("public/explorer/index.html")]);
  assert.match(server, /"party_forms\.json"/u);
  assert.ok(page.indexOf("./party-picture.js?v=") > 0 && page.indexOf("./party-picture.js?v=") < page.indexOf("./team-teams.js?v="));
  // the only requests the reader makes are the two for the heads; what the sheet does with a picture is reading it
  assert.equal(source.match(/fetch\(/gu).length, 1);
  assert.doesNotMatch(source, /XMLHttpRequest|sendBeacon|WebSocket|method:|localStorage/u);
  assert.match(sheet, /AniilogsPartyPicture\.read\(file, T\(\)\.host\.contentUrl\)/u);
  assert.doesNotMatch(sheet, /fetch\(/u);
});
