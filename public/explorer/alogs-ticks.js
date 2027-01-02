// game-audit: 4263658 2027-01-02 appearance_data (showStatus 2, makeup), pet_avatar_data; what aLogs reads: its own lists, no game data
// Which ticks of the checklist only aLogs makes: what it reads in the game by itself (Badges and titles, avatars, frames and
// cards, the Home Index, Egg Heist's showcase, the wardrobe, the Journal's pages without a place, the Aniimo with their Sparkling
// types). Such a tick can't be made or taken away by hand, on the page or through the API (src/alogs-ticks.js,
// the same rule; test/alogs-ticks.test.js keeps the two alike, the switch too). Everything that stands on the map keeps its hand ticks (amber:, pin:, sanctum-chests:), and so does what isn't named
// here: the Aniimo of each area (area-aniimo:) and the special ones (aniimo-special:).
(() => {
  const KINDS = /^(?:badge|title|avatar|frame|card|home|egg|wear|page|aniimo):/u;
  // What aLogs can't see stays tickable. Makeup (its page is never opened), by its numbers:
  const MAKEUP = /^wear:8[34]\d{4}$/u;
  // ... the pieces the game's wardrobe never shows (appearance_data, showStatus 2); four pairs that look exactly alike (of one alone
// aLogs can't say which it is); and the two Sparklings that come from Transmog:
  const UNSEEN = new Set([
    ...[711056, 712056, 714056, 715056, 721056, 722056, 725056, 811005, 811009, 813001, 815015, 816005, 816013, 816015, 816017, 816018, 816026,
      813007, 813008, 813014, 813015, 813018, 813020, 816121, 816122]
      .map((id) => `wear:${id}`),
    "aniimo:1021300:sparkling", "aniimo:1064400:sparkling",
  ]);
  globalThis.AniiLogsTicks = {
    // THE SWITCH, here and in src/alogs-ticks.js. On only together with the aLogs that reads all of these lists (0.1.56).
    on: false,
    only(id) {
      return this.on && KINDS.test(id) && !MAKEUP.test(id) && !UNSEEN.has(id);
    },
  };
})();
