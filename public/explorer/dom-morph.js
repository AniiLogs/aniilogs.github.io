// AniilogsMorph.morph(old, fresh): makes an element that is on the page look like a freshly built one and keeps every
// node it can. So a page can be written as "this is how it looks now" and drawn anew at any time, and what the player
// has under the finger stays the same node: the focus, a list's scroll place, a drag, a loaded picture, an animation.
//
//   data-key="…"    only the node with the same key is the same thing (an Aniimo's picture, a card in a list)
//   data-whole      made elsewhere, with its own listeners: never mixed with another one, always the new node
//   data-own="…"    names of attributes the page's scripts set on this node themselves: left alone (spaces between)
//   data-same="…"   says all there is to say about the node: the same text, the same node, nothing to look at (long lists)
(() => {
  "use strict";

  const ELEMENT = 1;
  const keyOf = (node) => (node.nodeType === ELEMENT ? node.getAttribute("data-key") : null);

  // Can the old node become the new one?
  function same(old, fresh) {
    if (old.nodeType !== fresh.nodeType) return false;
    if (old.nodeType !== ELEMENT) return true;
    return old.tagName === fresh.tagName && old.namespaceURI === fresh.namespaceURI && keyOf(old) === keyOf(fresh)
      && !fresh.hasAttribute("data-whole") && !old.hasAttribute("data-whole");
  }

  function attributes(old, fresh) {
    const own = (old.getAttribute("data-own") || "").split(" ");
    for (const { name } of [...old.attributes]) if (!fresh.hasAttribute(name) && !own.includes(name)) old.removeAttribute(name);
    for (const { name, value } of [...fresh.attributes]) if (old.getAttribute(name) !== value && !own.includes(name)) old.setAttribute(name, value);
    if (old.tagName !== "INPUT") return;
    // What is typed or moved is no attribute. A field written with a value shows that value, but not under the hands of
    // somebody who is typing in it.
    const typing = old === document.activeElement && ["text", "search", "number"].includes(old.type);
    if (fresh.hasAttribute("value") && !typing && old.value !== fresh.value) old.value = fresh.value;
    if (old.checked !== fresh.checked) old.checked = fresh.checked;
  }

  function children(old, fresh) {
    const before = [...old.childNodes];
    const keyed = new Map();
    const plain = [];
    for (const node of before) {
      const key = keyOf(node);
      if (key === null) plain.push(node);
      else keyed.set(key, node);
    }
    // Which old node becomes which new one: by key, or the next one in line of the same kind.
    let next = 0;
    const pairs = [...fresh.childNodes].map((wanted) => {
      const key = keyOf(wanted);
      if (key !== null) {
        const found = keyed.get(key);
        if (!found || !same(found, wanted)) return [wanted, null];
        keyed.delete(key);
        return [wanted, found];
      }
      for (let index = next; index < plain.length; index += 1) {
        if (!same(plain[index], wanted)) continue;
        next = index + 1;
        return [wanted, plain[index]];
      }
      return [wanted, null];
    });
    // Those nobody needs go first, so that nothing has to be moved only because of them (a moved node loses its focus).
    const kept = new Set(pairs.map(([, found]) => found));
    for (const node of before) if (!kept.has(node)) node.remove();
    let place = old.firstChild;
    for (const [wanted, found] of pairs) {
      if (found && found === place) place = place.nextSibling;
      else old.insertBefore(found || wanted, place);
      if (found) become(found, wanted);
    }
  }

  function become(old, fresh) {
    if (old.nodeType === ELEMENT) {
      if (fresh.hasAttribute("data-same") && old.getAttribute("data-same") === fresh.getAttribute("data-same")) return;
      attributes(old, fresh);
      children(old, fresh);
    } else if (old.nodeValue !== fresh.nodeValue) old.nodeValue = fresh.nodeValue;
  }

  // Gives back the node that is on the page afterwards.
  function morph(old, fresh) {
    if (same(old, fresh)) {
      become(old, fresh);
      return old;
    }
    old.replaceWith(fresh);
    return fresh;
  }

  window.AniilogsMorph = Object.freeze({ morph });
})();
