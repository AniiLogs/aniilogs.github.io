import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

// The deploy puts the worker's modules into one file (scripts/build-pages-api.mjs), which only works for modules that
// import nothing and export by name. That build runs after merging; this says it on the pull request.
test("the worker's modules can be put into one file: no imports, only named exports", () => {
  const src = new URL("../src/", import.meta.url);
  const used = [...readFileSync(new URL("index.js", src), "utf8").matchAll(/^import \{[^}]+\} from "\.\/([a-z0-9-]+\.js)";\r?$/gmu)].map((match) => match[1]);
  assert.ok(used.length > 5);
  for (const file of used) {
    assert.ok(readdirSync(src).includes(file), file);
    assert.doesNotMatch(readFileSync(new URL(file, src), "utf8"), /^\s*(import|export \{|export \*|export default)/mu, `src/${file}`);
  }
});
