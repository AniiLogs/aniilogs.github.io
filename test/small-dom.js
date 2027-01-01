// A very small stand-in for the browser's document, for tests of the code that builds pages from templates
// (public/explorer/html.js, dom-morph.js). It holds only what they use.
const HTML = "http://www.w3.org/1999/xhtml";
export const moved = { count: 0 };   // how many nodes that were in the page already were put somewhere else

class SmallNode {
  constructor(nodeType) {
    this.nodeType = nodeType;
    this.childNodes = [];
    this.parentNode = null;
  }
  get firstChild() { return this.childNodes[0] || null; }
  get nextSibling() { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] || null; }
  get textContent() { return this.nodeType === 3 ? this.nodeValue : this.childNodes.map((node) => node.textContent).join(""); }
  remove() {
    if (!this.parentNode) return;
    this.parentNode.childNodes.splice(this.parentNode.childNodes.indexOf(this), 1);
    this.parentNode = null;
  }
  insertBefore(node, before) {
    if (node.nodeType === 11) {
      [...node.childNodes].forEach((child) => this.insertBefore(child, before));
      return node;
    }
    if (node.parentNode === this) moved.count += 1;
    node.remove();
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node);
    node.parentNode = this;
    return node;
  }
  append(...nodes) { nodes.forEach((node) => this.insertBefore(node, null)); }
  replaceWith(node) {
    this.parentNode?.insertBefore(node, this);
    this.remove();
  }
}

class SmallText extends SmallNode {
  constructor(text) {
    super(3);
    this.nodeValue = text;
  }
}

class SmallElement extends SmallNode {
  constructor(tag, namespaceURI) {
    super(1);
    this.namespaceURI = namespaceURI;
    this.tagName = namespaceURI === HTML ? tag.toUpperCase() : tag;
    this.attributes = [];
    if (this.tagName === "INPUT") Object.assign(this, { value: "", checked: false });
  }
  get type() { return this.getAttribute("type") || "text"; }
  hasAttribute(name) { return this.attributes.some((entry) => entry.name === name); }
  getAttribute(name) { return this.attributes.find((entry) => entry.name === name)?.value ?? null; }
  setAttribute(name, value) {
    const found = this.attributes.find((entry) => entry.name === name);
    if (found) found.value = String(value);
    else this.attributes.push({ name, value: String(value) });
    if (this.tagName === "INPUT" && name === "value") this.value = String(value);
    if (this.tagName === "INPUT" && name === "checked") this.checked = true;
  }
  removeAttribute(name) { this.attributes = this.attributes.filter((entry) => entry.name !== name); }
}

export const smallDocument = () => ({
  activeElement: null,
  createElement: (tag) => new SmallElement(tag, HTML),
  createElementNS: (space, tag) => new SmallElement(tag, space),
  createTextNode: (text) => new SmallText(text),
  createDocumentFragment: () => new SmallNode(11),
});

// What a node looks like, as markup, for comparing.
export function written(node) {
  if (Array.isArray(node)) return node.map(written).join("");
  if (node.nodeType === 3) return node.nodeValue.replace(/&/gu, "&amp;").replace(/</gu, "&lt;");
  const inside = node.childNodes.map(written).join("");
  if (node.nodeType === 11) return inside;
  const tag = node.tagName.toLowerCase();
  return `<${tag}${node.attributes.map(({ name, value }) => ` ${name}="${value}"`).join("")}>${inside}</${tag}>`;
}
