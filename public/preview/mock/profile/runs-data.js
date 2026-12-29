// Made-up runs, the same every time. Boss names, weeks, trainings and the highlights' words are real.
const RUNS = {};
{
  const rng = (s) => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const NAMES = ["Tarn", "Oleander", "Pip", "Wisp", "Bram", "Nettle"], MAIN = ["Irisalis", "Tempestra", "Scrubbit", "Celestis", "Stellarys"], WITH = ["Tromber", "Somniwing", "Leafy", "Piopiota", "Tempelody", "Eklue", "Besauce", "Crocobask"];
  // season part, week, first day (days from Dec 1), left, center, right: name, stars reached at best, score at best
  const WEEKS = [
    ["2.0", "Dec 23 – 28", 23, [["Omega Stromp", 18, 28190], ["Alpha Stashix", 34, 48400], ["Alpha Sugartini", 20, 31250]]],
    ["2.0", "Dec 16 – 21", 16, [["Alpha Luminelle", 16, 24870], ["Alpha Jartillary", 34, 47620], ["Alpha Panpanta", 18, 26290]]],
    ["2.0", "Dec 9 – 14", 9, [["Alpha Rookey", 20, 30980], ["Alpha Blazen", 34, 46940], ["Omega Stromp", 18, 27950]]],
    ["1.1", "Dec 2 – 7", 2, [["Alpha Glameep", 20, 30110], ["Alpha Grizbo + Omega Jeburst", 40, 61480], ["Omega Infergon", 17, 25320]]],
    ["1.1", "Nov 25 – 30", -5, [["Alpha Tubster", 20, 29740], ["Alpha Glameep + Alpha Jabster", 36, 50160], ["Alpha Sugartini", 19, 28020]]],
  ];
  const clock = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
  const dayName = (n) => (n > 0 ? `Dec ${n}` : `Nov ${30 + n}`);
  let id = 0;
  const party = (f, me, dps, secs, broke) => {
    const k = Math.floor(f() * 6), share = [0.31 + f() * 0.12, 0.27, 0.19]; share.push(1 - share[0] - share[1] - share[2]);
    const top = Math.floor(f() * 2);
    return share.map((x, i) => { const n = Math.round(dps * x), breaks = broke ? Math.round(90000 + f() * 260000) * (i === 2 ? 4 : 1) : null;
      const taken = Math.round(3000 + f() * 9000), heal = Math.round(f() * 900);
      const high = i === top ? ["Total Damage Dealt"] : i === 2 && breaks ? ["Total BREAK Damage", breaks] : i === 3 ? ["Dealt the Last Strike"] : ["Best Strike Damage", Math.round(n * (4 + f() * 3))];
      return { name: i ? NAMES[(k + i) % 6] : me, self: !i, dps: n, pct: x * 100, total: Math.round(n * secs * (i === top ? 1 : 0.998)), exact: i === top, breaks, taken, heal, high,
        main: MAIN[(k + i * 2) % 5], cp: 3700 + Math.floor(f() * 560), with: [0, 1, 2].map((j) => WITH[(k + i * 3 + j) % 8]) }; });
  };
  const add = (list, f, me, run) => { const m = 5 + Math.floor(f() * 50); list.push({ id: `r${++id}`, at: `${run.h}:${String(m).padStart(2, "0")}`, sort: run.n * 1440 + run.h * 60 + m, date: dayName(run.n), ...run, party: party(f, me, run.dps, run.secs, run.mode !== "sim") }); };
  const make = (me, weeks, lucky) => {
    const f = rng(41), list = [];
    for (const [part, week, from, bosses] of weeks) bosses.forEach(([boss, stars, score], b) => {
      const of = b === 1 ? 40 : 20, tries = lucky ? 5 + Math.floor(f() * 3) : 1;
      for (let t = 0; t < tries; t++) {
        const last = t === tries - 1, s = last ? stars : Math.max(2, Math.round(stars * (0.45 + 0.5 * t / tries))), full = s === of;
        const early = full && f() < 0.3, secs = full ? (boss === "Alpha Rookey" ? 101 : 112 + Math.floor(f() * 50)) : 180;
        add(list, f, me, { mode: "interlink", part, week, boss, way: ["Left", "Center", "Right"][b], n: from + Math.min(5, Math.floor(t * 5 / tries) + (last ? 1 : 0)), h: 18 + (t % 4), stars: s, of,
          score: last ? score : Math.round(score * (0.5 + 0.42 * t / tries)), secs, left: full ? 180 - secs : null, end: early ? "early" : full ? "cleared" : "time", best: last, week1: true,
          dps: Math.round((lucky ? 210000 : 34000) + score * 5 * (0.5 + 0.5 * (t + 1) / tries)), check: last || f() < 0.7 ? "ok" : f() < 0.6 ? "" : "wait", mate: f() < 0.12, copies: f() < 0.25 ? 2 : 1, hidden: t === 0 && b === 2 && from === 16, news: last });
      }
    });
    const sims = lucky ? [["Earth Training", "Challenge", 27, 431, 1], ["Dark Training", "Hard", 21, 412, 1], ["Dark Training", "Hard", 20, 468, 0], ["Fire Training", "Hard", 12, 497, 1], ["Water Training", "Hard", 5, 545, 1], ["Earth Training", "Hard", -2, 612, 1]] : [["Earth Training", "Normal", 28, 1124, 1]];
    for (const [boss, step, n, secs, best] of sims) add(list, f, me, { mode: "sim", part: n > 8 ? "2.0" : "1.1", week: "", boss, step, n, h: 20, secs, floors: 10, end: "cleared", best: !!best, news: !!best, dps: Math.round((lucky ? 190000 : 26000) + f() * 40000), check: "ok", copies: 1 });
    if (lucky) for (const [n, score] of [[28, 1337], [19, 1295], [8, 1241]]) add(list, f, me, { mode: "egg", part: n > 8 ? "2.0" : "1.1", week: "", boss: "Egg Heist", step: "Egg Baron", n, h: 17, score, secs: 0, end: "", best: false, dps: 0, check: "ok", copies: 1 });
    return list.sort((a, b) => b.sort - a.sort);
  };
  RUNS.full = make("Sample", WEEKS, true);
  RUNS.fresh = make("Sample", [["2.0", "Dec 23 – 28", 23, [["Omega Stromp", 3, 4100], ["Alpha Stashix", 0, 0], ["Alpha Sugartini", 3, 4300]]]].map(([p, w, d, b]) => [p, w, d, b.filter((x) => x[1])]), false);
  RUNS.clock = clock;
}
