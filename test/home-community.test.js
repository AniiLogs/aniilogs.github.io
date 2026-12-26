import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8");
const home = read("index.html");
const script = read("home-community.js");

// just enough of a page to run the script: nodes with children, text, classes and the few selectors it uses
function node(tag, attrs = {}) {
  const self = { tag, attrs, children: [], parent: null, className: "", dataset: {}, own: "",
    classList: { add: (name) => { self.className = `${self.className} ${name}`.trim(); } },
    get textContent() { return self.own + self.children.map((child) => child.textContent).join(" "); },
    set textContent(value) { self.children = []; self.own = String(value); },
    append(...items) { for (const item of items) { item.parent = self; self.children.push(item); } },
    replaceChildren(...items) { self.own = ""; self.children = []; self.append(...items); },
    remove() { if (self.parent) self.parent.children = self.parent.children.filter((child) => child !== self); self.removed = true; },
    all() { return self.children.flatMap((child) => [child, ...child.all()]); },
    querySelector(selector) {
      const [, name, , value] = selector.match(/^\[([\w-]+)(="([^"]*)")?\]$/u);
      return self.all().find((item) => name in item.attrs && (value === undefined || item.attrs[name] === value)) || null;
    } };
  return self;
}
async function run({ directory, boards, search = "", random = 0 }) {
  const section = node("section");
  for (const id of ["online", "joined", "runs", "number"]) {
    const card = node("div", { "data-community-card": id });
    card.append(node("span", { "data-community-count": "" }), node("div", { "data-community-body": "" }));
    section.append(card);
  }
  const asked = [];
  const math = Object.create(Math); math.random = () => random; math.floor = Math.floor;
  const window = { location: { search }, ANIILOGS_CONFIG: { apiUrl: "https://api.example/api" },
    AniiSite: { playerName: (text) => { const name = node("span"); name.textContent = text; return name; } } };
  vm.runInNewContext(script, { window, URLSearchParams, Number, Math: math, Date,
    document: { querySelector: () => section, createElement: (tag) => node(tag) },
    fetch: async (url) => {
      asked.push(url);
      const data = url.endsWith("/profiles/directory") ? directory : boards;
      return { ok: Boolean(data), status: data ? 200 : 500, json: async () => data };
    } });
  await new Promise((resolve) => setTimeout(resolve, 10));
  const card = (id) => section.querySelector(`[data-community-card="${id}"]`);
  return { section, asked, card, text: (id) => card(id)?.textContent.replace(/\s+/gu, " ").trim() };
}
const now = Math.floor(Date.now() / 1000);
const directory = { recent: [{ publicId: "a", name: "New One", joinedAt: now - 3600 }, { publicId: "b", name: "Old One", joinedAt: now - 30 * 86400 }],
  online: { players: [1, 2, 3, 4, 5].map((i) => ({ publicId: `p${i}`, name: `Player ${i}`, state: i === 2 ? "afk" : "online" })), others: 2 },
  counts: { online: 7, joinedThisWeek: 3 } };
const boards = { bosses: [{ id: "1", name: "Boss One", teams: 3, entries: [{ player: "Lead", profileId: "x", score: 36540, teamDps: 392879 }, { player: "Second", score: 5 }] },
  { id: "2", name: "Boss Two", teams: 0, entries: [] }], week: [{ stars: 20 }, { stars: 15 }] };

test("the row sits between the tools and the site updates, with four cards", () => {
  assert.ok(home.indexOf('class="home-tools"') < home.indexOf("data-home-community"));
  assert.ok(home.indexOf("data-home-community") < home.indexOf('class="patch-notes"'));
  assert.deepEqual([...home.matchAll(/data-community-card="(\w+)"/gu)].map((match) => match[1]), ["online", "joined", "runs", "number"]);
  assert.ok(home.indexOf("/site-sidebar.js") < home.indexOf("/home-community.js"));     // it uses AniiSite.playerName
  assert.doesNotMatch(script, /innerHTML|\.style\b/u);
});

test("online and joined: four names at most, the rest counted, and only this week's new players", async () => {
  const page = await run({ directory, boards });
  assert.match(page.text("online"), /^7 Player 1 Online Player 2 AFK Player 3 Online Player 4 Online And 3 more\.$/u);
  assert.match(page.text("joined"), /^3 New One /u);
  assert.match(page.text("joined"), /And 2 more\./u);
  assert.doesNotMatch(page.text("joined"), /Old One/u);
});

test("the best run of each boss that has one is the board's first row", async () => {
  const page = await run({ directory, boards });
  assert.match(page.text("runs"), /Boss One Lead 36,540$/u);
  assert.doesNotMatch(page.text("runs"), /Second|Boss Two/u);
});

test("the number is one the boards hold: runs, players, stars or a best run's Team DPS", async () => {
  const seen = [];
  for (const random of [0, 0.3, 0.6, 0.9]) seen.push((await run({ directory, boards, random })).text("number"));
  assert.deepEqual(seen, ["3 team runs on this week's Interlink boards", "2 players on this week's Interlink boards",
    "35 stars on this week's Interlink boards, all players together", "392,879 Team DPS of this week's best run Boss One"]);
});

test("a two-boss fight is named with both bosses", async () => {
  const pair = { ...boards, bosses: [{ ...boards.bosses[0], second: { id: "3", name: "Boss Three" } }] };
  const page = await run({ directory, boards: pair, random: 0.9 });
  assert.match(page.text("runs"), /Boss One \+ Boss Three Lead 36,540$/u);
  assert.match(page.text("number"), /Boss One \+ Boss Three$/u);
});

test("a new week without runs says so; what can't be read is left out", async () => {
  const empty = await run({ directory, boards: { bosses: [], week: [] } });
  assert.match(empty.text("runs"), /No runs sent in yet this week\.$/u);
  assert.equal(empty.card("number"), null);
  const half = await run({ directory: null, boards });
  assert.equal(half.card("online"), null);
  assert.ok(half.card("runs"));
  assert.equal((await run({ directory: null, boards: null })).section.removed, true);
});

test("not on a profile", async () => {
  for (const search of ["?view=profile", "?profile=abc"]) {
    const page = await run({ directory, boards, search });
    assert.equal(page.section.removed, true);
    assert.equal(page.asked.length, 0);
  }
});
