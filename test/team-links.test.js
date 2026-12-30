// Team links (…?view=team#t=<code>) and .aniiteam files that players have shared must open for ever. These tests run the
// Team Builder's own code: what it writes for each mode, and what it makes of old, unknown and damaged ones. The codes
// are made here, apart from the page's own encoder, so a change of the format shows.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../public/explorer/${file}`, import.meta.url), "utf8");
const TEAMS = "aniilogs:team-builder:v1";

// The page's inner functions and values, handed out just before its last line; the view is not drawn.
const EXPORTS = "  window.AniilogsTeamBuilder = Object.freeze(";
const source = read("team-builder.js");
assert.equal(source.split(EXPORTS).length, 2, "the line that hands out AniilogsTeamBuilder is there once");
const pageCode = source.replace(EXPORTS, `
  renderSidebar = () => {};
  renderPanel = () => {};
  window.inside = { memory: () => ({ store, model, status }), deleteLoadout, shareTeam, exportLoadout, importLoadout,
    loadGameTeams, importGameTeam, gameTeams: () => gameTeams };
${EXPORTS}`);

const skills = (id) => [1, 2, 3].map((place) => ({ id: id * 10 + place, type: "skill", name: `Skill ${place}` }))
  .concat({ id: id * 10 + 8, type: "skill", name: "Core", core: true });
const names = { 11: "Testling", 22: "Mockling", 33: "Fakeling", 44: "Dummling", 55: "Shamling" };
const forms = Object.fromEntries(Object.entries(names).map(([id, name]) => [id, { name, skills: skills(Number(id)), traits: [] }]));
const aniilog = { entries: Object.entries(names).map(([id, name]) => ({ form_id: Number(id), name })) };

// The page as a browser with this storage opens it, at this address.
async function open({ storage = {}, hash = "", clipboard = true } = {}) {
  const location = new URL(`https://site.test/explorer/?view=team${hash}`);
  const go = (state, title, url) => { location.href = String(url); };
  const node = () => ({ append() {}, remove() {}, click() {} });
  const files = [];
  const links = [];
  const PageUrl = class extends URL {
    static createObjectURL(blob) { files.push({ blob }); return "blob:made-up"; }
    static revokeObjectURL() {}
  };
  const document = {
    body: node(),
    createElement: () => ({ ...node(), set download(name) { files.at(-1).name = name; } }),
  };
  let ids = 0;
  const window = {
    location,
    history: { state: null, replaceState: go, pushState: go },
    sessionStorage: { getItem: () => "old", setItem() {} },   // the layout from before: it needs no page around it
    localStorage: { getItem: (key) => storage[key] ?? null, setItem: (key, value) => { storage[key] = String(value); } },
    crypto: { randomUUID: () => `new-${ids += 1}` },
    addEventListener() {},
    confirm: () => true,
    prompt: (text, value) => { links.push(value); },
  };
  const navigator = { clipboard: clipboard ? { writeText: async (value) => { links.push(value); } } : undefined };
  const run = (code) => new Function("window", "document", "navigator", "fetch", "URL", code)(window, document, navigator,
    async () => ({ ok: true, json: async () => ({ buffs: {}, forms: structuredClone(forms) }) }), PageUrl);
  [read("held-item-picker.js"), read("holo-sim.js"), pageCode].forEach(run);
  const host = { sidebar: node(), panel: node(), dataUrl: "", contentUrl: String, loadAniilog: async () => aniilog };
  await window.AniilogsTeamBuilder.show(host);
  return {
    ...window.inside, window, host, files, links,
    quickActions: window.AniilogsTeamBuilder.quickActions,
    teams: () => JSON.parse(storage[TEAMS]).loadouts,
    active: () => { const store = JSON.parse(storage[TEAMS]); return store.loadouts.find((entry) => entry.id === store.activeId); },
  };
}

const encode = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value), "utf8").toString("base64url");
const decode = (link) => JSON.parse(Buffer.from(new URL(link).hash.replace(/^#t=/u, ""), "base64url").toString("utf8"));
const teamFile = (value) => { const text = typeof value === "string" ? value : JSON.stringify(value); return { size: Buffer.byteLength(text), text: async () => text }; };
const none = () => ({ formId: "", activeSkills: ["", ""] });
const five = (...members) => [...members, ...Array.from({ length: 5 - members.length }, none)];
const model = (mode, members, more = {}) => ({ mode, mainFirst: true, activeSlot: 0, members: five(...members), scenario: {}, sim: null, ...more });
const stored = (...loadouts) => ({ [TEAMS]: JSON.stringify({ version: 1, activeId: loadouts[0].id, loadouts }) });

const rows = [["11", "111", "112"], ["22", "223", ""], ["33", "", "331"], ["44", "", ""], ["55", "551", "552"]];
const picked = rows.map(([formId, ...activeSkills]) => ({ formId, activeSkills }));
const sim = { gizmos: { 301: 2, 302: 1 }, talents: { 401: 3 }, timed: true };
// mode, its letter in links, the places a link holds, what else is in it
const MODES = [["standard", "s", 4, {}], ["interlink", "c", 4, {}], ["holosim", "h", 5, { g: sim }], ["eggheist", "e", 4, { v: 2 }],
  ["pvpfair", "f", 4, {}], ["pvpunfair", "u", 4, {}], ["eggheistpvp", "x", 4, { v: 2 }]];

test("a link of every mode holds its letter, the Aniimo and their two skills, and opens as the same team elsewhere", async () => {
  for (const [mode, letter, places, more] of MODES) {
    const built = picked.map((member) => ({ ...member, level: 40, heldItem: null, starUp: { stage: 2, level: 1 } }));
    const page = await open({ storage: stored({ id: "a", name: "Mine", model: model(mode, built, { sim, activeSlot: 2 }) }) });
    await page.shareTeam();
    assert.equal(page.memory().status, "Team link copied.");
    const [link] = page.links;
    assert.match(link, /^https:\/\/site\.test\/explorer\/\?view=team(?:&tab=team)?#t=[\w-]+$/u);
    assert.deepEqual(decode(link), { m: letter, t: rows.slice(0, places), ...more }, mode);

    const other = await open({ hash: new URL(link).hash });
    // Level, item and Star-Up aren't in a link; Gizmos and Sim talents only are in a Holo-Sim one.
    assert.deepEqual(other.active().model, model(mode, picked.slice(0, places), { sim: mode === "holosim" ? sim : null }), mode);
    assert.deepEqual(other.teams().map(({ name }) => name), ["Team 1", "Shared team"], "it opens beside the teams already there");
    assert.equal(other.memory().status, "Opened the shared team as Shared team.");
    assert.equal(other.window.location.hash, "", "the code leaves the address, so a reload doesn't open it again");
  }
});

test("a file of every mode: the same content with a name, and it comes back as the same team", async () => {
  for (const [mode, letter, places, more] of MODES) {
    const page = await open({ storage: stored({ id: "a", name: "My best / team", model: model(mode, picked, { sim }) }) });
    page.exportLoadout();
    assert.equal(page.files[0].name, "My-best-team.aniiteam");
    const text = await page.files[0].blob.text();
    assert.deepEqual(JSON.parse(text), { format: "aniilogs-team-loadout", version: 1, name: "My best / team", team: { m: letter, t: rows.slice(0, places), ...more } }, mode);

    await page.importLoadout(teamFile(text));
    assert.equal(page.active().name, "My best / team 2");
    assert.deepEqual(page.active().model, model(mode, picked.slice(0, places), { sim: mode === "holosim" ? sim : null }), mode);
    assert.equal(page.memory().status, "Imported My best / team 2.");
  }
});

test("one code written out: it opens, and the page writes the same letters again", async () => {
  // {"m":"s","t":[["11","111","112"],["22","",""],["","",""],["","",""]]}
  const hash = "#t=eyJtIjoicyIsInQiOltbIjExIiwiMTExIiwiMTEyIl0sWyIyMiIsIiIsIiJdLFsiIiwiIiwiIl0sWyIiLCIiLCIiXV19";
  const page = await open({ hash });
  assert.deepEqual(page.active().model, model("standard", [picked[0], { formId: "22", activeSkills: ["", ""] }]));
  await page.shareTeam();
  assert.equal(new URL(page.links[0]).hash, hash);
});

test("Egg Heist links and files without v 2 have the main Aniimo in slot 2: it moves to slot 1, once", async () => {
  for (const [letter, mode] of [["e", "eggheist"], ["x", "eggheistpvp"]]) {
    const old = { m: letter, t: rows.slice(0, 4) };
    // Looks like a small fault: it opens on slot 2, a support, because the open slot changes places too.
    const moved = model(mode, [picked[1], picked[0], picked[2], picked[3]], { activeSlot: 1 });
    const page = await open({ hash: `#t=${encode(old)}` });
    assert.deepEqual(page.active().model, moved);
    await page.importLoadout(teamFile({ format: "aniilogs-team-loadout", version: 1, name: "Old file", team: old }));
    assert.deepEqual(page.active().model, moved);
    await page.shareTeam();
    assert.equal(decode(page.links[0]).v, 2);
    assert.deepEqual((await open({ hash: new URL(page.links[0]).hash })).active().model, { ...moved, activeSlot: 0 });
  }
  // Every other mode keeps its order without a v.
  assert.deepEqual((await open({ hash: `#t=${encode({ m: "c", t: rows.slice(0, 4) })}` })).active().model, model("interlink", picked.slice(0, 4)));
});

test("unknown forms, skills, modes and fields: the rest of the team opens", async () => {
  const opened = async (payload) => (await open({ hash: `#t=${encode(payload)}` })).active().model;
  assert.deepEqual(await opened({ m: "s", t: [["99", "991", "992"], rows[1]] }), model("standard", [none(), picked[1]]), "no such form: an empty slot");
  assert.deepEqual(await opened({ m: "s", t: [["11", "118", "111"], ["22", "222", "222"], ["33", "111", 331]] }), model("standard", [
    { formId: "11", activeSkills: ["", "111"], corePlace: 0 },   // the Core skill is no pick; the place it stood at is kept
    { formId: "22", activeSkills: ["222", ""] }, { formId: "33", activeSkills: ["", "331"] }]));
  assert.deepEqual(await opened({ m: "z", t: rows.slice(0, 1) }), model("standard", picked.slice(0, 1)), "an unknown mode is Standard");
  assert.deepEqual(await opened({ t: [[11], null, "11", {}, ["22"]] }), model("standard", [{ formId: "11", activeSkills: ["", ""] }, none(), none(), none(), { formId: "22", activeSkills: ["", ""] }]));
  assert.deepEqual(await opened({ m: "h", t: [...rows, rows[0]], g: null }), model("holosim", picked), "five places at most");
  assert.deepEqual(await opened({ m: "s", t: [] }), model("standard", []));
  // A later version may add fields: today's page opens the team without them.
  assert.deepEqual(await opened({ m: "s", v: 3, t: [["11", "111", "112", { level: 70 }]], b: [1] }), model("standard", [picked[0]]));
  assert.deepEqual((await opened({ m: "h", t: [], g: { gizmos: { 301: 0, x: 2, 302: "3", 303: 100 }, talents: [1], timed: "yes" } })).sim, { gizmos: { 302: 3 }, talents: {}, timed: false });
});

test("damaged links open nothing, say so, and leave the saved teams alone", async () => {
  const good = encode({ m: "s", t: rows });
  const mine = { id: "a", name: "Mine", createdAt: "2026-10-01T08:00:00.000Z", updatedAt: "2026-10-01T08:00:00.000Z", model: model("interlink", picked) };
  for (const code of [good.slice(0, 20), good.slice(4), "%%%", "a", encode("{"), encode("null"), encode("7"), encode("[]"), encode({ m: "s" }), encode({ m: "s", t: "11" })]) {
    const page = await open({ storage: stored(mine), hash: `#t=${code}` });
    assert.deepEqual(page.teams().map((entry) => ({ ...entry, updatedAt: mine.updatedAt })), [mine], code);
    // Looks like a fault: a damaged code shows the browser's own English words ("Unexpected token …"), not the page's.
    assert.notEqual(page.memory().status, "", code);
    assert.equal(page.window.location.hash, "");
  }
  assert.equal((await open({ hash: `#t=${encode("null")}` })).memory().status, "This team link or file is not valid.");
  const plain = await open({ hash: "#t=" });
  assert.deepEqual([plain.teams().length, plain.memory().status], [1, ""]);
});

test("files that aren't one team are refused and nothing changes", async () => {
  const page = await open();
  const before = page.teams();
  const file = (more) => ({ format: "aniilogs-team-loadout", version: 1, name: "File", team: { m: "s", t: rows.slice(0, 4) }, ...more });
  const refused = async (value, message) => {
    await page.importLoadout(teamFile(value));
    assert.match(page.memory().status, message);
    assert.deepEqual(page.teams(), before);
  };
  await refused(file({ format: "other" }), /^That file is not an AniiLogs team file\.$/u);
  await refused(file({ version: 2 }), /^That file is not an AniiLogs team file\.$/u);
  await refused("null", /^That file is not an AniiLogs team file\.$/u);
  await refused("{\"format\":", /./u);
  await refused("", /./u);
  await refused(file({ team: undefined }), /^This team link or file is not valid\.$/u);
  // A file holds one team today: several, in either shape, are refused rather than opened in part.
  await refused(file({ team: undefined, teams: [file().team, file().team] }), /^This team link or file is not valid\.$/u);
  await refused(file({ team: [file().team, file().team] }), /^This team link or file is not valid\.$/u);
  await refused([file(), file()], /^That file is not an AniiLogs team file\.$/u);
  await page.importLoadout({ size: 256 * 1024 + 1, text: async () => JSON.stringify(file()) });
  assert.equal(page.memory().status, "That file is too large to be a team file.");
  await page.importLoadout(undefined);   // the file window was closed
  assert.deepEqual(page.teams(), before);
});

test("names from files are plain text: spaces joined, 80 characters, numbered when taken; every letter survives", async () => {
  const page = await open();
  const named = async (name) => {
    await page.importLoadout(teamFile({ format: "aniilogs-team-loadout", version: 1, name, team: { m: "s", t: [] } }));
    return page.active().name;
  };
  assert.equal(await named("  Größe \n チーム  "), "Größe チーム");
  page.exportLoadout();
  assert.equal(JSON.parse(await page.files[0].blob.text()).name, "Größe チーム");
  assert.equal(page.files[0].name, "Gr-e.aniiteam");
  assert.equal(await named("größe チーム"), "größe チーム 2");
  assert.equal(await named("<b>Team</b>"), "<b>Team</b>");
  assert.equal(await named(""), "Imported team");
  assert.equal(await named(undefined), "Imported team 2");
  assert.equal((await named("x".repeat(200))).length, 80);
});

test("with 50 teams there, a link or a file opens nothing and says why; after a delete it works", async () => {
  const fifty = Array.from({ length: 50 }, (_, index) => ({ id: `t${index}`, name: `Team ${index}`, model: model("standard", [picked[0]]) }));
  const storage = stored(...fifty);
  const code = encode({ m: "c", t: rows.slice(0, 4) });
  const page = await open({ storage, hash: `#t=${code}` });
  assert.equal(page.memory().status, "You can save up to 50 teams in this browser.");
  assert.deepEqual(page.teams().map(({ id }) => id), fifty.map(({ id }) => id));
  assert.equal(page.active().id, "t0");
  // Looks like a fault: the code leaves the address although the team wasn't opened, so a reload can't try again.
  assert.equal(page.window.location.hash, "");
  const file = teamFile({ format: "aniilogs-team-loadout", version: 1, name: "File", team: { m: "c", t: rows.slice(0, 4) } });
  await page.importLoadout(file);
  assert.equal(page.memory().status, "You can save up to 50 teams in this browser.");
  assert.equal(page.teams().length, 50);
  page.deleteLoadout();
  await page.importLoadout(file);
  assert.deepEqual([page.teams().length, page.active().name, page.active().model.mode], [50, "File", "interlink"]);
});

test("copying a link: the phone's button does the same, and without a clipboard the link is shown to copy", async () => {
  const page = await open();
  const action = page.quickActions().find(({ id }) => id === "link");
  assert.equal(await action.run(), "Team link copied.");
  assert.deepEqual(decode(page.links[0]), { m: "s", t: Array.from({ length: 4 }, () => ["", "", ""]) });
  const old = await open({ clipboard: false });
  await old.shareTeam();
  assert.equal(old.memory().status, "Team link ready to copy.");
  assert.deepEqual(decode(old.links[0]), decode(page.links[0]));
});

test("Import from game: a Sim team opens as a new Holo-Sim team; an empty or unknown Aniimo leaves its slot empty", async () => {
  const page = await open();
  page.host.simTeams = async () => [{ gameUid: "1", trial: "Test Trial", level: 3, aniimo: ["Testling", null, "Nobody", "Mockling", "Shamling"] }];
  await page.loadGameTeams();
  page.importGameTeam(page.gameTeams()[0]);
  const only = (formId) => ({ formId, activeSkills: ["", ""] });
  assert.equal(page.active().name, "Test Trial · Level 3");
  assert.deepEqual(page.active().model, model("holosim", [only("11"), none(), none(), only("22"), only("55")]));
  assert.match(page.memory().status, /Slots left empty: 1\..*Not in the Team Builder: Nobody\./u);
  page.host.simTeams = async () => { throw new Error("Sign in first."); };
  await page.loadGameTeams();
  assert.equal(page.memory().status, "Sign in first.");
  assert.equal(page.teams().length, 2);
});
