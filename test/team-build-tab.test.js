import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// Team Builder Build tab: every choice the player makes (skills with the Ultimate underneath, level, personality,
// potential, Star Up, held item, Aniilog bonuses) in one tab, and a share card drawn on the player's device.
const read = (file) => readFileSync(new URL(`../public/explorer/${file}`, import.meta.url), "utf8");
const team = read("team-builder.js");
const card = read("build-card.js");
const html = read("index.html");

test("Build is the first and default member tab; Stats is gone and the game's suggestions are under Recommended", () => {
  assert.match(team, /\{ id: "build", label: "Build" \},\r?\n    \{ id: "skills", label: "Skills" \},\r?\n    \{ id: "recommended", label: "Recommended" \},/u);
  assert.match(team, /viewState\.memberTab : "build";/u);
  assert.doesNotMatch(team, /function renderStats\(/u);
  assert.match(team, /wrap\.append\(renderSkillPicks\(member, form, index\), renderStatTable\(member, entry\)\);/u);
  assert.match(team, /wrap\.append\(items, presets, renderPersonality\(entry\)\);/u);
});

test("the skill picks are on the Build tab, with the Ultimate in its own part underneath", () => {
  assert.match(team, /function renderSkillPicks\(member, form, index\)/u);
  assert.match(team, /el\("h3", "team-build-subheading", "Ultimate"\)/u);
  assert.match(team, /"Skills are picked on the Build tab\."/u);
});

test("the share card is drawn in the browser and copied, saved or shared: nothing is uploaded and no link is made", () => {
  assert.match(html, /<script defer src="\.\/build-card\.js\?v=[^"]+"><\/script>\s*<script defer src="\.\/team-builder\.js/u);
  assert.match(card, /window\.AniilogsBuildCard = Object\.freeze\(\{ draw, toBlob, WIDTH, HEIGHT \}\);/u);
  assert.match(card, /createImageBitmap\(await response\.blob\(\)\)/u);
  assert.match(team, /navigator\.clipboard\.write\(\[new window\.ClipboardItem\(\{ "image\/png": blob \}\)\]\)/u);
  assert.match(team, /save\.download = cardFileName\(name\);/u);
  assert.doesNotMatch(card, /shareApiUrl|apiUrl|method: "POST"/u);
});

test("the card shows the rest of the team: who they are, the skills they bring in this mode and their held item, no stats", () => {
  assert.match(team, /function cardTeammates\(index\)/u);
  assert.match(team, /memberSkills\(member, slot\)\.filter\(\(\{ slot: kind \}\) => kind !== "Ultimate"\)/u);
  assert.match(team, /team: cardTeammates\(index\),/u);
  assert.match(card, /function drawTeam\(ctx, team, images, mode\)/u);
  assert.doesNotMatch(card.slice(card.indexOf("function drawTeam"), card.indexOf("async function draw(")), /\.cp|stats/u);
});

test("the card centres the team row, tags each Core skill (Core) in gold, and says Star-Up as the game does", () => {
  assert.match(card, /const start = left \+ \(width - \(shown\.length \* tileW \+ \(shown\.length - 1\) \* 10\)\) \/ 2;/u);
  assert.match(card, /const tag = skill\.core \? \(skill\.enhanced \? " \(Core · Enhanced\)" : " \(Core\)"\) : "";/u);
  assert.match(team, /slot, core: Boolean\(skill\.core\), enhanced: Boolean\(enhanced\) \}\)\),/u);
  assert.match(card, /"STAR-UP"/u);
  assert.doesNotMatch(team + card, /Star Up/u);
});

test("Team Builder's tabs: Team Builder, Type matchups and a Guides link on top; PvE / PvP; then that group's modes", () => {
  assert.match(team, /\[\["team", "Team Builder"\], \["types", "Type matchups"\]\]/u);
  assert.match(team, /const guides = el\("a", "team-mode-button", "Guides"\);\s*guides\.href = "\/guides\/";/u);
  for (const [id, label, group] of [["standard", "Standard", "pve"], ["interlink", "Interlink", "pve"], ["holosim", "Holo-Sim", "pve"],
    ["eggheist", "Egg Heist", "pve"], ["pvpfair", "Fair \\(WIP\\)", "pvp"], ["pvpunfair", "Unfair \\(WIP\\)", "pvp"], ["eggheistpvp", "Egg Heist PvP", "pvp"]]) {
    assert.match(team, new RegExp(`\\{ id: "${id}", label: "${label}", share: "[a-z]", group: "${group}"`, "u"));
  }
  // 1v1 is PvP's first tab (its own page, duel.js)
  assert.match(team, /const DUEL_TAB = \["duel", "1v1"\];/u);
  assert.match(team, /if \(viewState\.page === DUEL_TAB\[0\]\) return "pvp";/u);
  assert.match(team, /if \(!typesPage\) controls\.append\(renderGroupSwitch\(\), renderModeSwitch\(\)\);/u);
});

test("both Egg Heist modes work like Interlink with the main Aniimo in slot 2; every Aniimo's trait is on the card", () => {
  assert.match(team, /id: "eggheist", label: "Egg Heist", share: "e", group: "pve", main: 1 \}/u);
  assert.match(team, /id: "eggheistpvp", label: "Egg Heist PvP", share: "x", group: "pvp", main: 1 \}/u);
  assert.match(team, /return main !== null && index !== main;/u);
  assert.match(team, /index === main \? "Main Aniimo" : `Support \$\{index < main \? index \+ 1 : index\}`/u);
  assert.match(team, /traits: cardTraits\(form\),/u);
  assert.match(card, /\(mate\.traits \|\| \[\]\)\.forEach\(\(trait\) => \{/u);
});

test("the Core skill has its own slot: never an active pick, always listed; the card puts Core left, actives stacked, Ultimate right", () => {
  assert.match(team, /const skills = skillsOf\(form, "skill"\)\.filter\(\(skill\) => !skill\.core\);/u);
  assert.match(team, /skillsOf\(form, "skill"\)\.filter\(\(skill\) => !skill\.core\)\.map\(\(skill\) => String\(skill\.id\)\)/u);
  assert.match(team, /if \(core\) rows\.push\(coreRow\(core\)\);/u);
  assert.match(card, /tall\(core, rx, "No Core skill"/u);
  assert.match(card, /const y = 280 \+ row \* 71;/u);
  assert.match(card, /tall\(ultimate, mx \+ cellW \+ 10, "No Ultimate"/u);
});

test("a filled slot has a Remove button (sidebar and overview); when the team is full, Add to team becomes Replace with a list of the team", () => {
  assert.match(team, /const remove = button\("Remove", "team-slot-remove"/u);
  assert.match(team, /function removeFromTeam\(index\)/u);
  assert.match(team, /const holder = el\("div", "team-overview-slot"\);/u);
  assert.match(team, /menu\.append\(el\("summary", "team-loadout-action team-partners-add", "Replace"\)\);/u);
  assert.match(team, /const option = button\("", "team-replace-option", \(\) => addToTeam\(formId, index\)\);/u);
  assert.match(team, /card\.append\(copy, renderAddControl\(formId\)\);/u);
  assert.doesNotMatch(team, /label: "Replace…"/u);
});

test("in Interlink and both Egg Heist modes the share card is always about the main Aniimo, whichever slot is open", () => {
  assert.match(team, /const index = main \?\? selectedIndex;/u);
  assert.match(team, /const member = main === null \? selectedMember : model\.members\[main\];/u);
  assert.match(team, /make\.disabled = !window\.AniilogsBuildCard \|\| !formFor\(target\.member\);/u);
});

test("the Core skill says whether it is enhanced (the game's word): a toggle beside it, and on the card", () => {
  assert.match(team, /function coreEnhanced\(member, skill\)/u);
  assert.match(team, /slot: coreEnhanced\(member, skill\) \? "Core skill · Enhanced" : "Core skill"/u);
  assert.match(team, /function renderCoreEnhanced\(member, core\)/u);
  assert.match(team, /coreToggle: false,/u);
  assert.match(card, /skill\.enhanced \? " \(Core · Enhanced\)" : " \(Core\)"/u);
});

test("Generate Team Card sits next to Copy team link; on phones the floating button is a quick-actions menu with both", () => {
  const app = read("app.js");
  assert.match(team, /window\.AniilogsTeamBuilder = Object\.freeze\(\{ show, applyAddress, quickActions \}\);/u);
  assert.match(team, /\{ id: "link", label: "Copy team link"/u);
  assert.match(team, /\{ id: "card", label: "Generate Team Card"/u);
  assert.match(team, /shareRow\.append\(button\("Copy team link", "team-share-button", shareTeam\), renderCardButton\(\)\);/u);
  assert.match(app, /if \(state\.sidebarView !== "team" \|\| !window\.matchMedia\(PHONE_CATALOG_QUERY\)\.matches\) return \[\];/u);
  assert.match(app, /item\("Back to team", icons\.top/u);
  assert.match(app, /const contents = Boolean\(input\) && !input\.matches\("input"\);/u);
});

test("Buffs a skill adds one instead of the other (instead_of) sit together with \"or, instead:\" between them, in every language", () => {
  const source = team.match(/  const isAlternative = [^\n]+\n[^]*?\n  function alternativeGroups\(links\) \{\r?\n[^]*?\n  \}\r?\n/u)?.[0];
  assert.ok(source, "isAlternative and alternativeGroups are in team-builder.js");
  const alternativeGroups = new Function(`${source}; return alternativeGroups;`)();
  // Rookey's third Guardbreak Smash press: Stun 10072 in its defence stance, else Stunned 2102712; another buff between them.
  const links = [{ id: 10072, on: "enemy", instead_of: [2102712] }, { id: 777, on: "self" }, { id: 2102712, on: "enemy", instead_of: [10072] }];
  assert.deepEqual(alternativeGroups(links).map((group) => group.map((link) => link.id)), [[10072, 2102712], [777]]);
  assert.deepEqual(alternativeGroups([{ id: 1, on: "self" }, { id: 2, on: "self" }]).map((group) => group.length), [1, 1]);
  assert.match(team, /if \(index\) buffs\.append\(el\("li", "team-buff-or", "or, instead:"\)\);/u);
  for (const language of ["en", "de-DE", "es-ES", "fr-FR", "id-ID", "zh-CN", "zh-TW", "ja", "ko", "pt-PT", "ru-RU", "th-TH", "vi-VN"]) {
    const texts = JSON.parse(readFileSync(new URL(`../public/i18n/${language}/team.json`, import.meta.url), "utf8"));
    assert.ok(texts["team.or_instead"], `${language} has team.or_instead`);
  }
});

test("A skill's line shows what the game's skill panel shows, in its words and its spacing: formats, Ultimate Cost, Break, and no Might or Break for attack_type 0", () => {
  const source = team.match(/  function gameText\(id, english, values\) \{\r?\n[^]*?\r?\n  const valueWithUnit = [^\n]+\n/u)?.[0];
  const numbers = team.match(/  function panelNumbers\(skill\) \{\r?\n[^]*?\r?\n  \}\r?\n/u)?.[0];
  const meta = team.match(/  function skillMeta\(skill\) \{\r?\n[^]*?\r?\n  \}\r?\n/u)?.[0];
  assert.ok(source && numbers && meta, "gameText, gameUnits, valueWithUnit, panelNumbers and skillMeta are in team-builder.js");
  // a stand-in for the page's el(): each element keeps its text, its data attributes and what is appended to it
  const el = (tag, className = "", text = "") => {
    const node = { tag, text, children: [], dataset: {} };
    node.append = (...items) => node.children.push(...items);
    return node;
  };
  const window = {};
  const skillMeta = new Function("el", "formatNumber", "window", `${source}${numbers}${meta}; return skillMeta;`)(el, String, window);
  const texts = (line) => line && line.children.map((child) => (typeof child === "string" ? child : `<${child.tag}${"i18nSkip" in child.dataset ? " skip" : ""}>${child.text}`)).join("");
  // English (no catalogue): the game's English words, "100 %" and "8 s" with a space, no space inside a format ("18/s")
  assert.equal(texts(skillMeta({ might: 166, ep_cost: 0, sp_cost: 100, break_percent: 100, cooldown: 8, attack_type: 1, tags: ["Pound"] })),
    "<span skip>Might 166 · <span skip>Ultimate Cost 100 · <span skip>Break 100 % · <span skip>Cooldown 8 s · <span>Pound");
  assert.equal(texts(skillMeta({ might: 45, might_text: "45/45/50", ep_cost: 15, cost_text: "15/15/15", break_percent: 100, cooldown: 1, attack_type: 1 })),
    "<span skip>Might 45/45/50 · <span skip>EP Cost 15/15/15 · <span skip>Break 100 % · <span skip>Cooldown 1 s");
  assert.equal(texts(skillMeta({ might: 18, might_text: "18/{SECOND}", ep_cost: 10, cost_text: "10/{PETSKILL_POWER_UNIT}", attack_type: 2 })),
    "<span skip>Might 18/s · <span skip>EP Cost 10/Segment");
  // attack_type 0: cost and cooldown only; null: no numbers; a file from before these fields: Might, EP cost and cooldown
  assert.equal(texts(skillMeta({ might: 55, ep_cost: 20, break_percent: 150, cooldown: 1, attack_type: 0, tags: [] })), "<span skip>EP Cost 20 · <span skip>Cooldown 1 s");
  assert.equal(texts(skillMeta({ might: 10, ep_cost: 10, break_percent: 100, cooldown: 1, attack_type: null, tags: ["Pound"] })), "<span>Pound");
  assert.equal(texts(skillMeta({ might: 45, ep_cost: 15, cooldown: 1, tags: [] })), "<span skip>Might 45 · <span skip>EP Cost 15 · <span skip>Cooldown 1 s");
  // another language: its words from the catalogue, and its own value-unit rule (Chinese: none)
  const zh = { "team.panel_might": "威力", "explorer.ultimate_cost": "消耗终结值", "team.panel_ep_cost": "耗能", "team.panel_break": "击破",
    "team.panel_cd": "冷却", "team.panel_value_unit": "{value}{unit}", "team.unit_second": "秒", "team.unit_segment": "段" };
  window.AniipediaI18n = { t: (id, values = {}) => (zh[id] ? zh[id].replace(/\{(\w+)\}/gu, (_, name) => values[name]) : id) };
  assert.equal(texts(skillMeta({ might: 18, might_text: "18/{SECOND}", ep_cost: 0, sp_cost: 100, break_percent: 150, cooldown: 8, attack_type: 1 })),
    "<span skip>威力 18/秒 · <span skip>消耗终结值 100 · <span skip>击破 150% · <span skip>冷却 8秒");
  // Thai: a zero-width space between a number and its unit; Russian: its seconds word keeps its leading space (" сек.")
  window.AniipediaI18n = { t: (id, values = {}) => ({ "team.panel_value_unit": "{value}\u200b{unit}", "team.unit_second": "วิ." })[id]?.replace(/\{(\w+)\}/gu, (_, name) => values[name]) ?? id };
  assert.equal(texts(skillMeta({ might: 30, ep_cost: 10, break_percent: 100, cooldown: 0.3, attack_type: 1 })),
    "<span skip>Might 30 · <span skip>EP Cost 10 · <span skip>Break 100\u200b% · <span skip>Cooldown 0.3\u200bวิ.");
  const ru = JSON.parse(readFileSync(new URL("../public/i18n/ru-RU/team.json", import.meta.url), "utf8"));
  assert.equal(ru["team.unit_second"], " сек.");
  window.AniipediaI18n = { t: (id, values = {}) => (ru[id] ? ru[id].replace(/\{(\w+)\}/gu, (_, name) => values[name]) : id) };
  assert.equal(texts(skillMeta({ might: 30, ep_cost: 10, break_percent: 100, cooldown: 0.3, attack_type: 1 })),
    `<span skip>${ru["team.panel_might"]} 30 · <span skip>${ru["team.panel_ep_cost"]} 10 · <span skip>${ru["team.panel_break"]} 100 % · <span skip>${ru["team.panel_cd"]} 0.3  сек.`);
  delete window.AniipediaI18n;
  // English: "0.3 s"
  assert.equal(texts(skillMeta({ cooldown: 0.3, attack_type: 0 })), "<span skip>Cooldown 0.3 s");
  // the Enhanced version's changes use the same numbers (panelNumbers), not a "${n}s" of their own
  assert.match(team, /const before = new Map\(panelNumbers\(base\)/u);
  assert.doesNotMatch(team, /\["Cooldown", "cooldown", "s"\]/u);
  // every language has the game's words and its value-unit rule
  for (const language of ["en", "de-DE", "es-ES", "fr-FR", "id-ID", "zh-CN", "zh-TW", "ja", "ko", "pt-PT", "ru-RU", "th-TH", "vi-VN"]) {
    const catalogue = JSON.parse(readFileSync(new URL(`../public/i18n/${language}/team.json`, import.meta.url), "utf8"));
    for (const id of ["team.panel_might", "team.panel_ep_cost", "team.panel_break", "team.panel_cd", "team.unit_second", "team.unit_segment"]) assert.ok(catalogue[id], `${language} has ${id}`);
    assert.match(catalogue["team.panel_value_unit"], /^\{value\}(?: |​|)\{unit\}$/u, `${language} joins a value and its unit the game's way`);
  }
  const english = JSON.parse(readFileSync(new URL("../public/i18n/en/explorer.json", import.meta.url), "utf8"));
  assert.equal(english["explorer.ultimate_cost"], "Ultimate Cost");
});
