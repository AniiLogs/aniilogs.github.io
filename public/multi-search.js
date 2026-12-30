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
  // A text as it is compared; what is typed and what is searched both go through this. The game writes names with a curly
  // apostrophe ("Vanguard’s Whistle"), with hard spaces and, in Thai, with marks where a line may break inside a name:
  // a computer's keyboard types none of them, a phone's types the curly one. The Thai vowel of "water" (U+0E33) is one
  // sign on a keyboard and two in the game's names, with the tone mark after the first.
  // The tone comes first here, as it is typed: a half-typed word (consonant and tone) finds the name too.
  const plain = (text) => String(text ?? "").replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/gu, "").replace(/[\u2018\u2019\u02bc\uff07]/gu, "'").replace(/[\u00a0\u202f]/gu, " ")
    .replace(/\u0e33/gu, "\u0e4d\u0e32").replace(/\u0e4d([\u0e48-\u0e4b])/gu, "$1\u0e4d");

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

  window.AniilogsSearch = Object.freeze({ parts, any, plain });
})();
