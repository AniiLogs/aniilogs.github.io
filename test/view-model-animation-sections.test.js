// View Model's Animation menu in sections. A form's list holds every animation of its species (100 to 160 names), so
// the viewer names each animation's section, its name inside the section and the order of the sections; the page shows
// the list section by section under titles that open and close, with Idle above them. A viewer that names no sections
// gets the one plain list, and every other menu of the page is built as before. The page's own functions run here
// against a stand-in page.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = (await readFile(new URL("../public/explorer/app.js", import.meta.url), "utf8")).replaceAll("\r\n", "\n");
const styles = (await readFile(new URL("../public/explorer/styles.css", import.meta.url), "utf8")).replaceAll("\r\n", "\n");
function region(start, end) {
  const a = source.indexOf(start), z = source.indexOf(end, a + start.length);
  assert(a >= 0 && z > a);
  return source.slice(a, z);
}

// a page element with what the menu uses
function element(tag) {
  const node = { tag, attributes: {}, children: [], listeners: {}, hidden: false, disabled: false, textContent: "", className: "", scrolled: 0,
    setAttribute(name, value) { node.attributes[name] = String(value); },
    getAttribute(name) { return node.attributes[name] ?? null; },
    append(...kids) { node.children.push(...kids); },
    replaceChildren(...kids) { node.children = [...kids]; },
    addEventListener(type, handler) { node.listeners[type] = handler; },
    click() { node.listeners.click?.(); },
    getBoundingClientRect() { return { right: 0 }; },
    scrollIntoView() { node.scrolled += 1; },
    classList: { add(name) { if (!node.className.split(" ").includes(name)) node.className = `${node.className} ${name}`.trim(); },
      remove(name) { node.className = node.className.split(" ").filter((one) => one !== name).join(" "); },
      contains(name) { return node.className.split(" ").includes(name); } },
    // (the one selector the menu asks for: its chosen option)
    querySelector(selector) {
      assert.equal(selector, '.catalog-artwork-select-option[aria-selected="true"]');
      return all(node).find((one) => one.className.split(" ").includes("catalog-artwork-select-option") && one.attributes["aria-selected"] === "true") ?? null;
    } };
  return node;
}
const all = (node) => node.children.flatMap((kid) => [kid, ...all(kid)]);
const text = (node) => node.textContent + node.children.map(text).join("");
const hasClass = (node, name) => node.className.split(" ").includes(name);

const selectSource = region("    const createArtworkSelect = ", "\n    if (variants.length > 1) {");
const createArtworkSelect = new Function("document", "window", "makeIcon",
  `${selectSource}; return createArtworkSelect;`)({ createElement: element }, { innerWidth: 1000 }, () => element("img"));
const motionSource = region("        const sectionOrder = Array.isArray(options.motionGroups)", "        renderModelOptionMenu(\"motion\", \"Animation\", motionOptions,");
const motionOptionsOf = new Function("options", `${motionSource}; return motionOptions;`);

function build(options, value) {
  const picked = [];
  const wrapper = createArtworkSelect({ label: "Choose the 3D model's animation", options, value, onChange: (one) => picked.push(one) });
  const [button, menu] = wrapper.children;
  const sections = menu.children.filter((kid) => hasClass(kid, "catalog-artwork-select-group")).map((section) => {
    const [title, items] = section.children;
    return { section, title, items, name: section.attributes["aria-label"], count: text(title.children[1]), open: title.attributes["aria-expanded"] === "true" && !items.hidden,
      names: items.children.map(text) };
  });
  return { wrapper, button, menu, sections, picked, top: menu.children.filter((kid) => hasClass(kid, "catalog-artwork-select-option")) };
}

// what the viewer sends for a form with 30 animations in three sections (in the list's own order, by name)
const viewerMessage = () => {
  const motions = [{ value: "", label: "Idle" }];
  for (let i = 1; i <= 4; i += 1) motions.push({ value: `Attack0${i}`, label: `Attack 0${i}`, group: "Attacks" });
  for (const name of ["Alert", "Angry", "Cry", "Doubt", "Eat", "Happy", "Love", "Sleep"]) {
    for (const piece of ["", " Start", " Loop", " End"]) {
      motions.push({ value: `Behav_${name}${piece.trim()}`, label: `Behavior: ${name}${piece}`, group: "Behavior", short: `${name}${piece}` });
    }
  }
  motions.push({ value: "DashStart", label: "Dash Start", group: "Movement" }, { value: "Walk", label: "Walk", group: "Movement" });
  return { motions, motionGroups: ["Basic", "Movement", "Attacks", "Skills", "Behavior"], motion: "" };
};

test("the Animation menu follows the viewer's sections: Idle first, then each section in the viewer's order", () => {
  const options = motionOptionsOf(viewerMessage());
  assert.deepEqual(options[0], { value: "", label: "Idle" });
  assert.deepEqual([...new Set(options.slice(1).map((option) => option.group))], ["Movement", "Attacks", "Behavior"]);
  // inside a section the viewer's own order stays
  assert.deepEqual(options.filter((option) => option.group === "Movement").map((option) => option.value), ["DashStart", "Walk"]);
  assert.deepEqual(options.filter((option) => option.group === "Behavior").slice(0, 5).map((option) => option.listLabel), ["Alert", "Alert Start", "Alert Loop", "Alert End", "Angry"]);
  // the list shows the short name, the closed button the whole label; an entry without a short name shows its label
  assert.equal(options.find((option) => option.value === "Behav_SleepLoop").label, "Behavior: Sleep Loop");
  assert.equal(options.find((option) => option.value === "Walk").listLabel, "Walk");
  // a section the message does not list comes last
  const extra = viewerMessage();
  extra.motions.push({ value: "Mimicry_Idle", label: "Mimicry Idle", group: "Other" });
  assert.equal(motionOptionsOf(extra).at(-1).group, "Other");
});

test("a viewer that names no sections gets the one plain list", () => {
  const message = viewerMessage();
  delete message.motionGroups;
  const options = motionOptionsOf(message);
  assert.equal(options.length, message.motions.length);
  assert.deepEqual(options.map((option) => option.value), message.motions.map((motion) => motion.value));
  assert(options.every((option) => !("group" in option) && !("listLabel" in option)));
  assert.deepEqual(motionOptionsOf({}), []);
  const { menu, sections, top } = build(options, "");
  assert.equal(sections.length, 0);
  assert.equal(top.length, options.length);
  assert(!hasClass(menu, "has-groups"));
});

test("a long list in sections: titles with their counts, only the chosen animation's section open", () => {
  const options = motionOptionsOf(viewerMessage());
  const idle = build(options, "");
  assert(hasClass(idle.menu, "has-groups"));
  assert.deepEqual(idle.top.map(text), ["Idle"]);
  assert.equal(idle.top[0].attributes["aria-selected"], "true");
  assert.deepEqual(idle.sections.map((section) => [section.name, section.count, section.open]), [["Movement", "2", false], ["Attacks", "4", false], ["Behavior", "32", false]]);
  assert.equal(idle.sections[2].section.attributes.role, "group");
  assert.deepEqual(idle.sections[2].names.slice(0, 4), ["Alert", "Alert Start", "Alert Loop", "Alert End"]);
  assert.equal(text(idle.button), "Idle");

  const asleep = build(options, "Behav_SleepLoop");
  assert.deepEqual(asleep.sections.map((section) => section.open), [false, false, true]);
  assert.equal(text(asleep.button), "Behavior: Sleep Loop");
  // opening the list brings the chosen animation into view
  const chosen = asleep.sections[2].items.children.find((item) => item.attributes["aria-selected"] === "true");
  assert.equal(text(chosen), "Sleep Loop");
  asleep.button.click();
  assert.equal(asleep.menu.hidden, false);
  assert.equal(chosen.scrolled, 1);
});

test("a section's title opens and closes it; picking an animation closes the list and tells the viewer", () => {
  const options = motionOptionsOf(viewerMessage());
  const { button, menu, sections, picked, wrapper } = build(options, "");
  const behavior = sections[2];
  assert.equal(behavior.items.hidden, true);
  behavior.title.click();
  assert.equal(behavior.items.hidden, false);
  assert.equal(behavior.title.attributes["aria-expanded"], "true");
  behavior.title.click();
  assert.equal(behavior.items.hidden, true);
  assert.equal(behavior.title.attributes["aria-expanded"], "false");
  button.click();
  behavior.title.click();
  behavior.items.children.find((item) => text(item) === "Eat Loop").click();
  assert.deepEqual(picked, ["Behav_EatLoop"]);
  assert.equal(menu.hidden, true);
  assert.equal(wrapper.attributes["aria-expanded"], "false");
  assert.equal(text(button), "Behavior: Eat Loop");
});

test("a short list in sections starts with every section open", () => {
  const message = viewerMessage();
  message.motions = message.motions.filter((motion) => motion.group !== "Behavior");
  const { sections } = build(motionOptionsOf(message), "");
  assert.deepEqual(sections.map((section) => [section.name, section.open]), [["Movement", true], ["Attacks", true]]);
});

test("the other menus are built as before: no sections, each option its whole label", () => {
  const { menu, sections, top, button } = build([{ value: "a", label: "Basic Form" }, { value: "b", label: "Prismana Form" }], "b");
  assert.equal(sections.length, 0);
  assert(!hasClass(menu, "has-groups"));
  assert.deepEqual(top.map(text), ["Basic Form", "Prismana Form"]);
  assert.equal(text(button), "Prismana Form");
  button.click();
  assert.equal(top[1].scrolled, 0);
});

test("the list in sections is taller, and a section's title stays in view while the section scrolls", () => {
  assert.match(styles, /\.catalog-artwork-select-menu\.has-groups \{\s+max-height: min\(62vh, 26rem\);/u);
  assert.match(styles, /\.catalog-artwork-select-group-title \{\s+position: sticky;/u);
  assert.match(styles, /\.catalog-artwork-select-group-items\[hidden\] \{\s+display: none;/u);
  assert.match(styles, /\.catalog-artwork-select-group-title\[aria-expanded="true"\]::before \{\s+content: "▾";/u);
});
