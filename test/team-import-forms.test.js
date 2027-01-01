// "Import from game" (team-builder.js formIdForSpecies): aLogs sends an Aniimo's name without its form, and that name
// is its Basic Form wherever the Aniilog lists it. Names and labels only; with ANIILOGS_DATA=<a folder holding
// aniilog_data.json and team_builder_data.json> the same rule runs over every Aniimo of the live data.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const team = readFileSync(new URL("../public/explorer/team-builder.js", import.meta.url), "utf8");
const source = team.match(/  function formIdForSpecies\(species\) \{\r?\n[^]*?\r?\n  \}\r?\n/u)?.[0];

// entries in Aniilog order: { form_id, name, form_label }
function finder(entries) {
  const byId = new Map(entries.map((entry) => [String(entry.form_id), entry]));
  const data = { forms: Object.fromEntries(entries.map((entry) => [entry.form_id, { name: entry.name }])) };
  const options = () => [{ value: "" }, ...entries.map((entry) => ({ value: String(entry.form_id) }))];
  return new Function("aniimoOptions", "entryForForm", "data", `${source}; return formIdForSpecies;`)(options, (id) => byId.get(String(id)) || null, data);
}
const rows = (name, ...labels) => labels.map((label) => ({ form_id: `${name}:${label}`, name, form_label: label }));

test("a name without its form is the Basic Form, wherever it stands in the list", () => {
  assert.ok(source, "formIdForSpecies is in team-builder.js");
  const find = finder([
    ...rows("Turbo", "Prismana Form", "Rainfall Form", "Basic Form", "Plateau Form"),
    ...rows("Skippy", "Snowfield Form", "Basic Form", "Flowerfield Form"),
    ...rows("Susuta", "Nighttime Form", "Basic Form"),
    ...rows("Leafy", "Basic Form", "Prismana Form"),
    ...rows("Irisalis", "Prismana Form"),
    ...rows("Plain", ""),
  ]);
  assert.equal(find("Turbo"), "Turbo:Basic Form");
  assert.equal(find(" turbo "), "Turbo:Basic Form");
  assert.equal(find("Skippy"), "Skippy:Basic Form");
  assert.equal(find("Susuta"), "Susuta:Basic Form");
  assert.equal(find("Leafy"), "Leafy:Basic Form");
  assert.equal(find("Irisalis"), "Irisalis:Prismana Form");   // it has no Basic Form
  assert.equal(find("Plain"), "Plain:");
});

test("a name with its form is that form; an unknown name or form is none", () => {
  const find = finder(rows("Turbo", "Prismana Form", "Rainfall Form", "Basic Form"));
  assert.equal(find("Turbo · Rainfall Form"), "Turbo:Rainfall Form");
  assert.equal(find("Turbo (Prismana Form)"), "Turbo:Prismana Form");
  assert.equal(find("Turbo · Snowfield Form"), "");
  assert.equal(find("Nobody"), "");
  assert.equal(find(""), "");
});

test("over the live data: every Aniimo with a Basic Form imports as it", { skip: !process.env.ANIILOGS_DATA }, () => {
  const json = (file) => JSON.parse(readFileSync(join(process.env.ANIILOGS_DATA, file), "utf8"));
  const forms = json("team_builder_data.json").forms;
  const entries = json("aniilog_data.json").entries.filter((entry) => forms[entry.form_id]);
  const find = finder(entries);
  const names = [...new Set(entries.map((entry) => entry.name))];
  assert.ok(names.length > 100);
  for (const name of names) {
    const own = entries.filter((entry) => entry.name === name);
    const want = own.find((entry) => entry.form_label === "Basic Form") || own[0];
    assert.equal(find(name), String(want.form_id), name);
    for (const entry of own) assert.equal(find(`${name} · ${entry.form_label}`), String(entry.form_id), `${name} ${entry.form_label}`);
  }
});
