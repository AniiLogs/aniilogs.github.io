import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { addCard, bumpTag, goneIds, goneIssueText, guideFolders, listedIds, newIssueText, pageFacts, releasePin, unreported } from "../scripts/sarg-guides.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const source = await read("../public/guides/linked-guides.js");

test("the ids already on the Guides page are found", () => {
  const ids = listedIds(source);
  assert.ok(ids.has("badges") && ids.has("friendship"));
  assert.equal(ids.has("sargeeva"), false);
});

test("only guide folders count: not assets, files or odd names", () => {
  const entries = [
    { type: "dir", name: "assets" },
    { type: "dir", name: "resonance-fantasia" },
    { type: "dir", name: ".github" },
    { type: "file", name: "index.html" },
    { type: "dir", name: "badges" },
  ];
  assert.deepEqual(guideFolders(entries), ["badges", "resonance-fantasia"]);
});

test("a page's title and description are read, a trailing Guide dropped", () => {
  const html = `<head><title>Resonance Fantasia Guide</title>
    <meta name="description" content="Aniimo&#39;s event: dates &amp; rewards."></head>`;
  assert.deepEqual(pageFacts(html), { title: "Resonance Fantasia", description: "Aniimo's event: dates & rewards." });
  assert.deepEqual(pageFacts("<title>Egg Heist Loot Tables</title>"), { title: "Egg Heist Loot Tables", description: "" });
});

test("a drafted card joins the list and the list still loads", () => {
  const next = addCard(source, { id: "new-one", title: "New \"One\"", summary: "Something new." });
  const window = {};
  vm.runInNewContext(next, { window });
  const { guides } = window.AniilogsLinkedGuides;
  const added = guides.at(-1);
  assert.equal(guides.length, listedIds(source).size + 1);
  assert.deepEqual({ ...added }, {
    by: "sargeeva",
    host: "sargeeva.github.io",
    id: "new-one",
    title: "New \"One\"",
    url: "https://sargeeva.github.io/aniimo-guides/new-one/",
    summary: "Something new.",
  });
  assert.ok(listedIds(next).has("new-one"));
});

test("the page's linked-guides.js tag moves to the next patch version", () => {
  const html = '<script src="/guides/linked-guides.js?v=0.1.9" defer></script>';
  assert.equal(bumpTag(html), '<script src="/guides/linked-guides.js?v=0.1.10" defer></script>');
  assert.throws(() => bumpTag("<p>no script</p>"));
});

test("a card is gone only when its folder is and its page answers not found", async () => {
  const asked = [];
  const statuses = { "left-out": 404, "closed": 410, "down-today": 503, "still-served": 200 };
  const gone = await goneIds(new Set(["badges", ...Object.keys(statuses)]), ["badges", "events"], async (id) => {
    asked.push(id);
    return statuses[id];
  });
  assert.deepEqual(gone, ["left-out", "closed"]);
  assert.equal(asked.includes("badges"), false);
});

test("the issues' texts name every guide", () => {
  const added = [{ id: "events", title: "Event Calendar", summary: "Every event's \"dates\".", url: "https://sargeeva.github.io/aniimo-guides/events/" }];
  const text = newIssueText(added, "bot/sarg-guides-events", "https://example.test/compare");
  assert.match(text, /`Event Calendar`: https:\/\/sargeeva\.github\.io\/aniimo-guides\/events\//u);
  assert.match(text, /Every event's "dates"\./u);
  assert.match(text, /`bot\/sarg-guides-events`: https:\/\/example\.test\/compare/u);
  const odd = newIssueText([{ ...added[0], title: "By @someone", summary: "Ask `@someone` or [here](https://example.test)." }], "b", "c");
  assert.match(odd, /`By @someone`/u);
  assert.match(odd, /`Ask '@someone' or \[here\]\(https:\/\/example\.test\)\.`/u);
  assert.match(goneIssueText([{ id: "old-one", url: "https://sargeeva.github.io/aniimo-guides/old-one/" }]), /- old-one: https:/u);
});

test("a guide an issue named already isn't reported again, whatever it was named with", () => {
  const guides = [{ id: "events" }, { id: "badges" }, { id: "events-two" }];
  const start = "New guides from sargeeva: ";
  const issues = [{ title: `${start}events resonance` }, { title: "badges look wrong" }, { title: "Guides gone from sargeeva's site: badges" }];
  assert.deepEqual(unreported(guides, issues, start).map((guide) => guide.id), ["badges", "events-two"]);
  assert.deepEqual(unreported(guides, [], start), guides);
});

// The texts come from the script: a sentence inside `node -e '...'` ended the shell's quote at its first apostrophe, and
// the issue of 10 Dec was never opened.
test("the workflow runs no inline JavaScript and reports a find by its issue, not its branch", async () => {
  const workflow = await read("../.github/workflows/sarg-guides.yml");
  assert.doesNotMatch(workflow, /node -e/u);
  assert.match(workflow, /--issue-new/u);
  assert.match(workflow, /--issue-gone/u);
  assert.equal((workflow.match(/--unreported/gu) || []).length, 2);
  // a list that fails to load stops the run: at the head of a pipe its failure would read as "nothing reported yet"
  assert.match(workflow, /^ +gh issue list [^|\n]*> "\$RUNNER_TEMP\/issues\.json"$/mu);
});

// A Windows checkout writes public/_headers (no extension, so not counted as text) with CRLF; the pin is made on Linux.
const crlfHeaders = (await read("../public/_headers")).includes("\r");

test("the release pin is worked out the way the release check reads it", { skip: crlfHeaders && "public/_headers has Windows line endings here" }, async () => {
  const pin = JSON.parse(await read("../release-review.json"));
  assert.deepEqual(releasePin(), {
    publicFileCount: pin.publicFileCount,
    publicTotalBytes: pin.publicTotalBytes,
    publicTreeSha256: pin.publicTreeSha256,
  });
});
