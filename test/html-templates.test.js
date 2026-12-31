import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { moved, smallDocument, written } from "./small-dom.js";

// The two helpers the Team Builder's columns are drawn with: h`…` (html.js) and AniilogsMorph (dom-morph.js).
const document = smallDocument();
const context = vm.createContext({ window: {}, document });
for (const file of ["html.js", "dom-morph.js"]) vm.runInContext(await readFile(new URL(`../public/explorer/${file}`, import.meta.url), "utf8"), context);
const { h } = context.window.AniilogsHtml;
const { morph } = context.window.AniilogsMorph;
const page = (node) => {
  const body = document.createElement("body");
  body.append(node);
  return body;
};

test("a value is text or one attribute, never markup", () => {
  const name = '<img src=x onerror=alert(1)> & "Team"';
  const node = h`<p title="${name}" class="a ${"b"}">${name}</p>`;
  assert.equal(node.childNodes.length, 1);
  assert.equal(node.firstChild.nodeType, 3);
  assert.equal(node.textContent, name);
  assert.equal(node.getAttribute("title"), name);
  assert.deepEqual(node.attributes.map((entry) => entry.name), ["title", "class"]);
});

test("what the template itself says: tags, entities, attributes without a value, empty tags", () => {
  assert.equal(written(h`<div hidden><input type="text"/><br><b>a&nbsp;&lt;b&gt; &amp;</b></div>`), '<div hidden=""><input type="text"></input><br></br><b>a\u00a0&lt;b> &amp;</b></div>');
  assert.equal(h`<svg viewBox="0 0 4 4"><path d="M0 0v4"/></svg>`.firstChild.namespaceURI, "http://www.w3.org/2000/svg");
  assert.equal(h`<svg><foreignObject><b>x</b></foreignObject></svg>`.firstChild.firstChild.tagName, "B");
});

test("lists, elements, numbers and nothing as values", () => {
  assert.equal(written(h`<ul>${[1, 2].map((n) => h`<li>${n}</li>`)}${null}${undefined}${false}${true}${""}${0}</ul>`), "<ul><li>1</li><li>2</li>0</ul>");
  assert.equal(written(h`<i>1</i>${"a"}<i>2</i>`), "<i>1</i>a<i>2</i>", "several at the top: a fragment");
  assert.equal(h`<i>1</i>`.nodeType, 1);
});

test("an attribute that is one value: false and null leave it out, true sets it empty", () => {
  const node = h`<button hidden="${false}" disabled="${true}" title="${null}" aria-pressed="${String(false)}" class="  a ${false}  ${"b"} ">x</button>`;
  assert.deepEqual(node.attributes.map(({ name, value }) => `${name}=${value}`), ["disabled=", "aria-pressed=false", "class=a b"]);
});

test("white space with a line break goes, a space inside a sentence stays", () => {
  assert.equal(written(h`<p>
    <b>One</b> two ${"three"}
    <i>four</i>
  </p>`), "<p><b>One</b> two three<i>four</i></p>");
});

test("templates that could run something are refused", () => {
  assert.throws(() => h`<b onclick="x()">a</b>`, /onclick isn't allowed/u);
  assert.throws(() => h`<script>a</script>`, /<script> isn't allowed/u);
  assert.throws(() => h`<iframe src="/x"></iframe>`, /isn't allowed/u);
  assert.throws(() => h`<b ${"title"}="a">a</b>`, /a value can't be an attribute's name/u);
  assert.throws(() => h`<b>a`, /isn't closed/u);
  assert.throws(() => h`<b><i>a</b></i>`, /closes/u);
  assert.equal(h`<a href="${"javascript:alert(1)"}">a</a>`.hasAttribute("href"), false);
  assert.equal(h`<a href="${"/guides/"}">a</a>`.getAttribute("href"), "/guides/");
});

test("morph: the page looks like the new one and its nodes are the old ones", () => {
  const draw = (team) => h`<div class="${team.className}"><h2 title="${team.title}">${team.name}</h2><ul>${team.rows.map((row) => h`<li>${row}</li>`)}</ul></div>`;
  const body = page(draw({ className: "a", title: "x", name: "One", rows: ["1", "2", "3"] }));
  const [root] = body.childNodes;
  const [heading, list] = root.childNodes;
  const [first] = list.childNodes;
  assert.equal(morph(root, draw({ className: "b", title: null, name: "Two", rows: ["1", "9"] })), root);
  assert.equal(written(body), '<body><div class="b"><h2>Two</h2><ul><li>1</li><li>9</li></ul></div></body>');
  assert.equal(root.childNodes[0], heading);
  assert.equal(list.childNodes[0], first);
  assert.equal(morph(root, h`<p>else</p>`), body.firstChild, "another kind of element takes its place");
  assert.equal(written(body), "<body><p>else</p></body>");
});

test("morph: nodes with a key stay what they are, and none is moved without need", () => {
  const draw = (keys) => h`<div>${keys.map((key) => h`<img data-key="${key}" alt="${key}"/>`)}<p>end</p></div>`;
  const body = page(draw(["a", "b", "c", "d"]));
  const [root] = body.childNodes;
  const [a, b, c, d, end] = root.childNodes;
  moved.count = 0;
  morph(root, draw(["b", "x", "d"]));                       // a and c go, x comes in between
  assert.deepEqual([root.childNodes[0], root.childNodes[2], root.childNodes[3]], [b, d, end]);
  assert.equal(moved.count, 0, "a moved node loses its focus and starts its picture anew");
  morph(root, draw(["d", "b"]));
  assert.deepEqual(root.childNodes, [d, b, end]);
  assert.equal(moved.count, 1);
  assert.equal([a, c].some((node) => node.parentNode), false);
});

test("morph: attributes a script set itself, and pieces made elsewhere", () => {
  const draw = (whole) => h`<div><img data-own="class src" class="fresh" src="small.webp" alt="${whole}"/><section data-whole>${whole}</section></div>`;
  const body = page(draw("one"));
  const [image, piece] = body.firstChild.childNodes;
  image.setAttribute("class", "is-loaded");
  image.setAttribute("src", "large.webp");
  morph(body.firstChild, draw("two"));
  assert.equal(body.firstChild.childNodes[0], image);
  assert.deepEqual(["class", "src", "alt"].map((name) => image.getAttribute(name)), ["is-loaded", "large.webp", "two"]);
  assert.notEqual(body.firstChild.childNodes[1], piece, "its listeners belong to the old one");
});

test("morph: what says that it is the same as before is left as it is", () => {
  const draw = (rows) => h`<ul>${rows.map(([key, same, text]) => h`<li data-key="${key}" data-same="${same}">${text}</li>`)}</ul>`;
  const body = page(draw([["a", "a1", "one"], ["b", "b1", "two"]]));
  morph(body.firstChild, draw([["b", "b2", "TWO"], ["a", "a1", "not looked at"]]));
  assert.equal(written(body.firstChild), '<ul><li data-key="b" data-same="b2">TWO</li><li data-key="a" data-same="a1">one</li></ul>');
});

test("morph: a field shows the new value, but not while somebody is typing in it", () => {
  const draw = (level, on) => h`<div><input type="number" value="${level}"/><input type="checkbox" checked="${on}"/></div>`;
  const body = page(draw(70, false));
  const [number, box] = body.firstChild.childNodes;
  number.value = "6";                                        // typed
  document.activeElement = number;
  morph(body.firstChild, draw(6, true));
  number.value = "65";
  morph(body.firstChild, draw(6, true));
  assert.equal(number.value, "65");
  assert.equal(box.checked, true);
  document.activeElement = null;
  morph(body.firstChild, draw(65, false));
  assert.equal(number.value, "65");
  morph(body.firstChild, draw(12, false));
  assert.equal(number.value, "12");
  assert.equal(box.checked, false);
});
