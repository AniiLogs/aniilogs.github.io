// game-audit: 1.2.4263658 2027-01-01 bossrush_buff_data effects (text_en); each Aniimo's HP at level 70 without training, from the Team Builder's data
// What an Interlink week's arena effect does for one player alone, so that runs of weeks with and without it can be compared
// (src/index.js bossField). An effect that helps everybody in a fight alike needs nothing here: that fight's records hold it.
// One entry per effect, by its name in interlink-week-buffs.js: how many times the damage a player had from it at most, by
// their own card ({ damageTaken, heal }, aniimo: their main one's name).
const HP_70 = Object.freeze({
  "Bailite": 8671, "Baleetle": 7568, "Besauce": 8514, "Blazen": 10406, "Bolty": 8277, "Bonesky": 7173, "Bouldus": 8750, "Bubbeep": 9460,
  "Budclaw": 7568, "Budsquire": 8041, "Buffby": 11509, "Bulbly": 8119, "Celestis": 7962, "Cheekie": 9065, "Chirpi": 9223, "Coinwisp": 8277,
  "Conchkid": 10878, "Coraliz": 9223, "Cornet": 9144, "Cozite": 7646, "Crocobask": 10248, "Cubbo": 8829, "Dazmand": 9460, "Dewlop": 7568,
  "Dewple": 9854, "Dewy": 7173, "Dreaple": 9460, "Eklue": 9460, "Eko": 7095, "Ekrim": 10248, "Emberpup": 6858, "Erlath": 11036, "Fahloo": 9617,
  "Fenmane": 9460, "Fennelun": 9460, "Fenrier": 8356, "Fentuft": 8277, "Flamerion": 7883, "Flameruff": 8277, "Flutternym": 8987, "Fragrancier": 8198,
  "Frostwingel": 8908, "Fulmintis": 9381, "Gachapus": 9144, "Geoclaw": 8908, "Geodeback": 9381, "Glacy": 11036, "Glameep": 10800, "Glynsera": 9065,
  "Gracewing": 10248, "Grizbo": 9775, "Helgon": 9775, "Helion": 9460, "Helmut": 6306, "Helmwhelp": 8987, "Hexxin": 10642, "Hoptail": 9065,
  "Hummin": 8987, "Hypnowl": 8435, "Hypnyto": 9696, "Ignitis": 8671, "Infergon": 9065, "Inferlupa": 9065, "Iris": 7016, "Irisal": 9460,
  "Irisalis": 8671, "Jabster": 9381, "Jaguaraun": 10248, "Jargoyle": 9460, "Jarley": 8277, "Jartillary": 9302, "Jawling": 7725, "Jeburst": 9775,
  "Jeglid": 7883, "Lavazar": 9381, "Leafy": 11036, "Lilipole": 8435, "Luminelle": 10248, "Lunara": 9460, "Magmarex": 10248, "Malangel": 8514,
  "Malevsera": 9381, "Melloblum": 9065, "Mesmerowl": 10327, "Minespine": 10248, "Nimbi": 7883, "Panpanta": 9775, "Pawney": 8671, "Pebbling": 8119,
  "Piopiota": 9617, "Pomawk": 8435, "Pomegg": 7410, "Popapus": 8671, "Popota": 8829, "Pouchwisp": 9538, "Pranky": 10169, "Prawnch": 8514,
  "Puffby": 10406, "Reefish": 8119, "Rookey": 9460, "Royalby": 9775, "Salabask": 9065, "Saws": 8041, "Scorchhowl": 9065, "Scrubbit": 10406,
  "Sheldon": 8671, "Shelly": 7489, "Sherro": 9460, "Shrubclaw": 9065, "Skippy": 7883, "Soleon": 9460, "Somniwing": 10327, "Sparkelf": 10011,
  "Sparki": 7016, "Squarrel": 5754, "Squashel": 10248, "Stashix": 10248, "Stellarys": 9065, "Streap": 9696, "Stromp": 9460, "Stroop": 8671,
  "Sugarfish": 7883, "Sugarslime": 8671, "Sugartini": 10642, "Susuta": 7962, "Tempecho": 8277, "Tempelody": 9460, "Tempestra": 10248,
  "Thornblade": 9144, "Tressix": 9617, "Tromber": 10484, "Tubster": 10090, "Tuckin": 9933, "Turbo": 9065, "Veilfloat": 9381, "Waleetle": 8671,
  "Wavwal": 10248, "Whirlbite": 8671, "Wisptis": 7646,
});
const HP_USUAL = 9000;             // an Aniimo not in the list yet
const HP_TRAINED = 1.5;            // about what runes and training add
const maxHp = (aniimo) => (HP_70[aniimo] ?? HP_USUAL) * HP_TRAINED;

export const ARENA_EFFECTS = Object.freeze({
  // "Gains 1 stack of Berserk for every 10% of Max HP lost. Each stack of Berserk increases final damage by 20% ... As HP is
  // restored, Berserk stacks decrease accordingly." Nine stacks are the most somebody alive can have.
  Berserker: ({ damageTaken, heal }, aniimo) => {
    const lost = Math.max(0, (Number(damageTaken) || 0) - (Number(heal) || 0));
    return 1 + 0.2 * Math.min(9, Math.floor((lost / maxHp(aniimo)) * 10));
  },
});
// A card's Avg DPS without what the week's effect gave its player: { avgDps, effect } (effect: its name, when it did something)
export function withoutArena(card, effect, aniimo = null) {
  const times = Object.hasOwn(ARENA_EFFECTS, effect ?? "") ? ARENA_EFFECTS[effect](card, aniimo) : 1;
  return times > 1 ? { avgDps: Math.round(card.avgDps / times), effect } : { avgDps: card.avgDps, effect: null };
}
