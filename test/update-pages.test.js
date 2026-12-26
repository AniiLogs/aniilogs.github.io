import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { LANGUAGES, areas, catalogue } from "../scripts/i18n.mjs";

// Every game update gets a page (public/updates/<build>/) and a note on the home page. The pages are found by their
// folders, so a new one is checked without adding it here. In December 2026 two went live in English only.
const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const builds = readdirSync(new URL("../public/updates/", import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^\d+$/u.test(entry.name)).map((entry) => entry.name)
  .sort((a, b) => Number(b) - Number(a));
const newest = builds[0];
const home = read("index.html");
const notes = home.slice(home.indexOf('<details class="patch-note"'), home.lastIndexOf("</details>", home.indexOf('id="my-profile"')) + 10);
const pageAreas = (html) => html.match(/localization\.js\?v=[^"]+"[^>]*data-i18n-areas="([^"]+)"/u)[1].split(" ");

// The texts of a piece of HTML as localization.js looks them up: a run of text and inline tags (without attributes)
// between two block tags, else each text in it.
const INLINE = new Set("a abbr b bdi br cite code dfn em i kbd mark q s small span strong sub sup time u var wbr".split(" "));
const plain = (text) => text.replaceAll("&amp;", "&").replaceAll("&nbsp;", " ").replaceAll("&lt;", "<").replaceAll("&gt;", ">")
  .replaceAll("&quot;", '"').replaceAll("&#39;", "'").replace(/\s+/gu, " ").trim();
function runs(html) {
  const found = [];
  let run = "";
  const end = () => { if (plain(run.replace(/<[^>]*>/gu, ""))) found.push(run); run = ""; };
  for (const [part, tag] of html.replace(/<!--.*?-->|<(script|style|svg)\b.*?<\/\1>/gsu, "").matchAll(/<\/?([a-z][a-z0-9]*)\b[^>]*>|[^<]+/gu)) {
    if (tag && !INLINE.has(tag)) end();
    else run += tag ? part.replace(/^(<\/?[a-z0-9]+)[^>]*>$/u, "$1>") : part;
  }
  end();
  return found;
}

// lists that compare English names or texts stay in English (data-i18n-skip on a ul or div)
const withoutSkipped = (html) => {
  let out = html;
  for (let start = out.search(/<(?:ul|div)[^>]*data-i18n-skip/u); start >= 0; start = out.search(/<(?:ul|div)[^>]*data-i18n-skip/u)) {
    const tag = out.slice(start).match(/^<(ul|div)/u)[1];
    let depth = 0;
    let end = out.length;
    for (const match of out.slice(start).matchAll(new RegExp(`<(/?)${tag}\\b[^>]*>`, "gu"))) {
      depth += match[1] ? -1 : 1;
      if (!depth) { end = start + match.index + match[0].length; break; }
    }
    out = out.slice(0, start) + out.slice(end);
  }
  return out;
};

function untranslated(html, areaNames) {
  const english = Object.assign({}, ...["common", "names", ...areaNames].map((area) => catalogue("en", area)));
  const exact = new Set(Object.values(english).map(plain));
  const has = (text) => exact.has(plain(text));
  const nothingToTranslate = (text) => !/\p{L}{2}/u.test(text);
  return runs(html).filter((run) => !has(run)
    && !run.split(/<[^>]*>/u).every((text) => !plain(text) || nothingToTranslate(plain(text)) || has(text))).map(plain);
}

test("every update page is linked from its home note and in the sitemap", () => {
  assert.ok(builds.length >= 8);
  const sitemap = read("sitemap.xml");
  for (const build of builds) {
    assert.ok(notes.includes(`<a class="patch-note-page" href="/updates/${build}/">`), `home note of ${build}`);
    assert.ok(sitemap.includes(`<loc>https://aniilogs.app/updates/${build}/</loc>`), `sitemap: ${build}`);
    assert.ok(read(`updates/${build}/index.html`).includes(`<link rel="canonical" href="https://aniilogs.app/updates/${build}/">`), build);
  }
});

test("the newest update's note is the first one, and the only one open", () => {
  const first = notes.slice(0, notes.indexOf("</details>"));
  assert.match(first, /^<details class="patch-note" open>/u);
  assert.ok(first.includes(`href="/updates/${newest}/"`), `${newest} is the newest page`);
  assert.equal([...notes.matchAll(/<details class="patch-note" open>/gu)].length, 1);
});

test("the newest update page has its own link picture", () => {
  assert.ok(existsSync(new URL(`../public/updates/${newest}/card.png`, import.meta.url)));
  assert.match(read(`updates/${newest}/index.html`), new RegExp(`og:image" content="https://aniilogs\\.app/updates/${newest}/card\\.png\\?v=`, "u"));
});

test("the text check finds what has no translation", () => {
  assert.deepEqual(untranslated("<main><h2>Aniilog</h2><p>Nobody <strong>translated</strong> this.</p><td>12.5</td></main>", []),
    ["Nobody <strong>translated</strong> this."]);
});

test("the home notes and the update pages are translated", () => {
  assert.deepEqual(untranslated(notes, ["home"]), []);
  for (const build of builds) {
    const html = read(`updates/${build}/index.html`);
    const area = `update-${build}`;
    assert.ok(pageAreas(html).includes("updates") && pageAreas(html).includes(area), `${build} loads its texts`);
    assert.ok(areas().includes(area), area);
    const english = Object.keys(catalogue("en", area));
    for (const language of LANGUAGES) {
      const texts = catalogue(language, area);
      assert.deepEqual(english.filter((id) => !texts[id]), [], `${language}/${area}.json`);
    }
    // The pages before Season 2 (4157649) have long lists of item and file names that are not texts of their own.
    if (Number(build) >= 4157649) assert.deepEqual(untranslated(withoutSkipped(html.slice(html.indexOf("<main"), html.indexOf("</main>"))), pageAreas(html)), [], build);
  }
});
