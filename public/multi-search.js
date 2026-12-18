// game-audit: n/a splits what is typed in a search box; no game data
// Several searches at once, in every search box of the site (the pickers' boxes too): "wind; fire" shows what matches
// "wind" and what matches "fire". Each part is matched exactly as that box matches a search on its own; a part left
// empty ("wind;") doesn't count. The full-width ； of Chinese and Japanese keyboards works too.
// The searches the API runs split the same way: src/multi-search.js (test/multi-search.test.js keeps the two alike).
(() => {
  // "wind; fire" -> ["wind", "fire"]; nothing typed, or only separators -> []
  const parts = (text) => String(text ?? "").split(/[;；]/u).map((part) => part.trim()).filter(Boolean);
  // Does it match any of the parts? Without any there is nothing to search for, so it does.
  const any = (searches, matches) => !searches.length || searches.some((part) => matches(part));

  // How people find out: a tooltip on every search box, and an empty one says it while the cursor is in it (phones have
  // no tooltips). localization.js puts both in the site's language. A box too narrow for the text keeps its own.
  const TIP = "Put ; between words to search for several things at once";
  const HINT = "Several at once: a; b";
  const HINT_WIDTH = 150;
  const boxOf = (event) => event.target?.closest?.('input[type="search"], .aniimo-picker-input');
  const own = new WeakMap();                     // box -> its own placeholder, while the hint stands in for it
  const tip = (box) => { if (!box.title) box.title = TIP; };
  document.addEventListener("pointerover", (event) => { const box = boxOf(event); if (box) tip(box); });
  document.addEventListener("focusin", (event) => {
    const box = boxOf(event);
    if (!box) return;
    tip(box);
    if (own.has(box) || box.offsetWidth < HINT_WIDTH) return;
    own.set(box, box.placeholder);
    box.placeholder = HINT;
  });
  document.addEventListener("focusout", (event) => {
    const box = boxOf(event);
    if (!box || !own.has(box)) return;
    box.placeholder = own.get(box);
    own.delete(box);
  });

  window.AniilogsSearch = Object.freeze({ parts, any });
})();
