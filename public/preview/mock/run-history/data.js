// Made-up runs. Nothing here is anybody's.
const I = 'Interlink', H = 'Holo-Battle Sim', P = 'Pathfinder Challenges';
// id: name, picture, background, stars or difficulty
const B = {
  lum: ['Alpha Luminelle', 'Luminelle', 1, 20], min: ['Alpha Minespine', 'Minespine', 6, 20], sug: ['Alpha Sugartini', 'Sugartini', 5, 40],
  bla: ['Alpha Blazen', 'Blazen', 4, 20], roo: ['Alpha Rookey', 'Rookey', 3, 20], geo: ['Alpha Geoclaw', 'Geoclaw', 2, 40],
  she: ['Alpha Sherro', 'Sherro', 7, 20], sco: ['Alpha Scorchhowl', 'Scorchhowl', 1, 20], ste: ['Alpha Stellarys', 'Stellarys', 6, 40],
  ear: ['Earth Training', '', 6, 'Hard'], dar: ['Dark Training', '', 7, 'Challenge'], ice: ['Ice Training', '', 5, 'Hard'], lig: ['Lightning Training', '', 4, 'Normal'],
};
const SIMS = ['ear', 'dar', 'ice', 'lig'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TODAY = new Date(2026, 11, 27);
const dayNo = d => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - TODAY) / 864e5); // 0 today, -1 yesterday
const dateOf = n => new Date(2026, 11, 27 + n);
const dm = n => dateOf(n).getDate() + ' ' + MON[dateOf(n).getMonth()];
// an Interlink week opens on Wednesday and closes on Monday
const weekOf = n => n - (dateOf(n).getDay() + 4) % 7;
const weekName = w => { const a = dateOf(w), b = dateOf(w + 5); return 'Week ' + (a.getMonth() === b.getMonth() ? a.getDate() : dm(w)) + '–' + dm(w + 5); };
// a small steady random row, so the page is the same every time
const rng = s => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };

// boss, December day, clock, result, seconds, DPS in k, health left in % (Sim: level reached of 8), why
const MIKA = [
  ['sug', 27, '21:42', 'c', 148, 41.2, 0], ['sug', 27, '21:36', 'n', 171, 33.5, 8, 'Ended early'], ['sug', 27, '21:31', 'n', 180, 31.9, 14, 'Time ran out'], ['lum', 27, '21:18', 'c', 96, 38.8, 0], ['lum', 27, '21:14', 'c', 104, 36.1, 0], ['ear', 27, '20:26', 'c', 1125, 0, 8], ['dar', 27, '19:50', 'p', 0, 0, 6, 'Left for later on level 6 of 8'],
  ['sug', 26, '22:58', 'c', 159, 38, 0], ['sug', 26, '22:51', 'u', 0, 29.4, 3, 'End not seen'], ['sug', 26, '22:45', 'n', 180, 30.2, 17, 'Time ran out'], ['sug', 26, '22:40', 'n', 112, 27.7, 46, 'Ended early'], ['min', 26, '22:21', 'c', 121, 34.6, 0], ['min', 26, '22:16', 'c', 133, 31.7, 0], ['min', 26, '22:10', 'n', 88, 24.1, 52, 'Ended early'], ['lum', 26, '21:55', 'c', 109, 34.9, 0],
  ['ear', 25, '20:12', 'c', 1261, 0, 8], ['ear', 25, '19:31', 'n', 0, 0, 5, 'Given up on level 5 of 8'], ['sug', 25, '18:40', 'n', 180, 24.8, 33, 'Time ran out'], ['sug', 25, '18:35', 'n', 74, 21, 68, 'Left in mid-fight'], ['lum', 25, '18:20', 'c', 127, 30.3, 0], ['lum', 25, '18:14', 'n', 180, 22.8, 6, 'Time ran out'],
  ['ice', 20, '21:05', 'c', 1390, 0, 8], ['bla', 20, '20:20', 'c', 92, 37, 0], ['bla', 20, '20:16', 'c', 99, 35.2, 0], ['roo', 20, '20:02', 'c', 87, 39.9, 0], ['geo', 20, '19:48', 'c', 151, 36.3, 0], ['geo', 20, '19:41', 'c', 163, 33.6, 0], ['geo', 20, '19:35', 'n', 180, 30, 9, 'Time ran out'],
  ['lig', 19, '17:30', 'c', 1004, 0, 8], ['roo', 19, '17:02', 'c', 103, 33.1, 0], ['bla', 19, '16:44', 'n', 180, 23.3, 12, 'Time ran out'], ['geo', 19, '16:30', 'n', 131, 22.6, 55, 'Ended early'], ['geo', 19, '16:22', 'c', 174, 31, 0],
  // two long evenings on one boss: with the ones above, 14 attempts on Sugartini (27 Dec) and 7 on Minespine (26 Dec)
  ['sug', 27, '18:31', 'n', 58, 22.9, 71, 'Left in mid-fight'], ['sug', 27, '18:36', 'n', 118, 25.3, 58, 'Ended early'], ['sug', 27, '18:42', 'n', 180, 25.9, 52, 'Time ran out'], ['sug', 27, '18:48', 'n', 143, 26.4, 55, 'Ended early'], ['sug', 27, '18:54', 'n', 180, 27.6, 43, 'Time ran out'], ['sug', 27, '19:00', 'n', 180, 28.1, 37, 'Time ran out'],
  ['sug', 27, '19:06', 'n', 180, 28.8, 34, 'Time ran out'], ['sug', 27, '19:12', 'n', 156, 28.3, 39, 'Ended early'], ['sug', 27, '19:18', 'n', 180, 29.7, 28, 'Time ran out'], ['sug', 27, '19:25', 'n', 180, 30.6, 23, 'Time ran out'], ['sug', 27, '19:31', 'n', 180, 31.2, 18, 'Time ran out'],
  ['min', 26, '21:28', 'n', 71, 19.4, 74, 'Left in mid-fight'], ['min', 26, '21:33', 'n', 180, 21.7, 63, 'Time ran out'], ['min', 26, '21:39', 'n', 124, 22.5, 66, 'Ended early'], ['min', 26, '21:46', 'n', 180, 23.6, 57, 'Time ran out'],
];
// what "A run ends" brings, one after the other
const NEXT = [
  ['sug', 27, '21:49', 'n', 180, 34.8, 5, 'Time ran out'], ['sug', 27, '21:55', 'c', 141, 43.6, 0], ['lum', 27, '22:03', 'c', 101, 37.4, 0], ['min', 27, '22:11', 'n', 96, 28.8, 41, 'Ended early'],
  ['ear', 27, '22:34', 'c', 1088, 0, 8], ['min', 27, '22:41', 'c', 117, 36.0, 0], ['sug', 27, '22:48', 'u', 0, 35.1, 4, 'End not seen'], ['lum', 27, '22:55', 'c', 91, 40.3, 0],
];
const PEOPLE = ['Tarn', 'Oleander', 'Pip', 'Wisp', 'Bram', 'Nettle'], ANIIMO = ['Celestis', 'Emberpup', 'Sherro', 'Scorchhowl', 'Stellarys', 'Rookey'];
function make(a, id, who, earlier) {
  const [b, day, at, res, s, dps, left, why = ''] = a, sim = SIMS.includes(b), n = typeof day === 'number' && day > 0 ? day - 27 : day;
  const r = { id, who, b, n, at, res, s, dps, why, earlier: !!earlier, name: B[b][0], kind: sim ? H : I, sim };
  if (sim) r.level = left; else r.hp = left;
  r.stars = sim || res === 'u' ? 0 : res === 'c' ? B[b][3] : Math.max(1, Math.round(B[b][3] * (1 - left / 100) * .85));
  r.sub = sim ? B[b][3] : weekName(weekOf(n));
  const f = rng(id.split('').reduce((x, c) => x * 31 + c.charCodeAt(0) | 0, 7) >>> 0), k = Math.floor(f() * 6);
  const share = [30 + Math.floor(f() * 9), 27, 21];
  share.push(100 - share[0] - share[1] - share[2]);
  r.team = share.map((x, i) => ({ who: i ? PEOPLE[(k + i) % 6] : who + ' (you)', a: ANIIMO[(k + i * 5) % 6], x }));
  // the first result page: a highlight under each name. The second one, Battle Data: four numbers each
  const part = 1 - (sim ? 0 : left) / 100, top = Math.round(dps * 1000 * s * part), much = v => Math.round(v * (.7 + f() * .6) * Math.max(.3, part));
  r.team.forEach((m, i) => { m.stat = ['Total Damage Dealt', 'Total BREAK Damage', 'Most Support Provided', 'Most Healing'][i]; m.brk = much(i === 1 ? 5200 : 2100); m.taken = much(8200); m.heal = i === 3 ? much(41000) : i === 2 ? much(6200) : 0; m.val = [Math.round(top * m.x / 100), m.brk, 6 + Math.floor(f() * 9), m.heal][i]; });
  r.bd = !sim && s > 0 && (id === 'm0' || id !== 'm1' && f() < .8); // was the Battle Data page read?
  r.shot = !earlier; r.shot2 = r.bd && !earlier; r.mates = true;
  r.sent = !earlier && res === 'c' && f() < .85;
  return r;
}
const BASE = [];
MIKA.forEach((a, i) => BASE.push(make(a, 'm' + i, 'Mika')));
{ // runs aLogs already had: 120, almost all of them clears, since October
  const f = rng(11), clock = () => 18 + Math.floor(f() * 5) + ':' + String(Math.floor(f() * 60)).padStart(2, '0');
  const weeks = [['she', 'sco', 'ste'], ['lum', 'bla', 'geo'], ['roo', 'she', 'sug'], ['sco', 'min', 'ste'], ['bla', 'lum', 'geo'], ['she', 'roo', 'sug'], ['min', 'sco', 'ste'], ['lum', 'bla', 'geo'], ['she', 'roo', 'sug'], ['sco', 'min', 'ste']];
  for (let i = 0; i < 120; i++) {
    const w = i % 10, open = weekOf(-18) - 7 * w, n = open + Math.floor(f() * 6), sim = i % 4 === 3, bad = f() < .12;
    const b = sim ? SIMS[Math.floor(f() * 4)] : weeks[w][Math.floor(f() * 3)];
    const s = sim ? 1420 + Math.floor(f() * 500) : (B[b][3] === 40 ? 160 : 112) + Math.floor(f() * 14) + w;
    BASE.push(make(sim ? [b, n, clock(), 'c', s, 0, 8] : bad ? [b, n, clock(), 'n', 180, 20 + f() * 8, 5 + Math.floor(f() * 30), 'Time ran out'] : [b, n, clock(), 'c', s, 24 + f() * 8, 0], 'e' + i, 'Mika', true));
  }
  const g = rng(5);
  for (let i = 0; i < 14; i++) {
    const b = ['lum', 'min', 'sug', 'ear'][i % 4], sim = b === 'ear', won = g() < .5;
    BASE.push(make([b, 27 - Math.floor(i / 5), 14 + i % 5 + ':' + (10 + i * 3), won ? 'c' : 'n', won ? (sim ? 1500 + i * 9 : 140 + i * 2) : sim ? 0 : 180, sim ? 0 : 17 + g() * 6, sim ? (won ? 8 : 4) : won ? 0 : 10 + Math.floor(g() * 40), won ? '' : sim ? 'Given up on level 4 of 8' : 'Time ran out'], 'j' + i, 'Juno'));
  }
}
// what the site has of Mika's and this PC doesn't: cleared runs with their pictures, back to October
const WEB = []; { const f = rng(31); for (let i = 0; i < 26; i++) { const b = ['sug', 'lum', 'geo', 'min', 'roo', 'bla'][i % 6], w = i < 3 ? 0 : i < 7 ? -7 : -28 - 7 * (i % 8); const r = make([b, weekOf(w) + i % (w ? 5 : 4), 16 + i % 3 + ':' + (11 + i), 'c', (B[b][3] === 40 ? 163 : 117) + i, 26 + f() * 6, 0], 'w' + i, 'Mika', true); r.shot = r.sent = r.web = true; r.shot2 = r.bd; WEB.push(r); } }
// what the folder on the backup drive holds already
const ELSE = []; { const f = rng(23); for (let i = 0; i < 38; i++) { const b = ['bla', 'geo', 'roo', 'she'][i % 4], won = f() < .6; ELSE.push(make([b, -95 - Math.floor(i / 3), 19 + i % 3 + ':' + (10 + i), won ? 'c' : 'n', won ? 118 + i : 180, 21 + f() * 6, won ? 0 : 6 + Math.floor(f() * 30), won ? '' : 'Time ran out'], 'x' + i, 'Mika')); } }
