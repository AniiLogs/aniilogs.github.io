// game-audit: 4263658 2027-01-02 appearance_data (showStatus 2, makeup), pet_avatar_data; what aLogs reads: its own lists, no game data
// Which ticks of the checklist only aLogs makes, for the API: see public/explorer/alogs-ticks.js, the same rule for the page.
// test/alogs-ticks.test.js keeps the two alike.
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
export const ALOGS_TICKS = {
  // THE SWITCH. On only together with the aLogs that reads all of these lists (0.1.56).
  on: false,
  only(id) {
    return this.on && KINDS.test(id) && !MAKEUP.test(id) && !UNSEEN.has(id);
  },
};
