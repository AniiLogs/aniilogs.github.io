import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// styles.css pads every "nav a" by 13px a side. The phone bar has to undo that, or short names wrap on the home page
// and not on the map. Both copies of the bar (site-chrome.css, explorer/styles.css) keep names on one line.
for (const file of ["site-chrome.css", "explorer/styles.css"]) {
  test(`${file}: the phone tab names stay on one line`, async () => {
    const css = await readFile(new URL(`../public/${file}`, import.meta.url), "utf8");
    const bar = css.match(/html:not\(\[data-embed="app"\]\) \.bottom-tabs \{([^}]*)\}/)[1];
    const tab = css.match(/\n {2}\.bottom-tabs a \{([^}]*)\}/)[1];
    assert.match(bar, /grid-template-columns: repeat\(5, minmax\(max-content, 1fr\)\);/);
    assert.match(tab, /padding: 0;/);
    assert.match(tab, /white-space: nowrap;/);
  });
}
