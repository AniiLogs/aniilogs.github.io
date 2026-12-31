// game-audit: n/a made-up players and runs for the live page on two mock-up pages; the ids of bosses, badges and Aniimo are the game's
// The profile and the Run History page as they are live, on /preview/profile/ (design B) and /preview/site-run-history/:
// the site's own page in a frame without an origin, and in place of the server's answers these. Nothing real is asked
// for, nobody's profile is shown. explorer/in-frame.js loads this file and hands it every question to the API.
// Shapes: publicProfile() and battleHistory() in src/index.js.
window.AniiLogsSampleAnswers = (() => {
  const DAY = 86400;
  const now = Math.floor(Date.now() / 1000);
  const content = "/api/content/releases/3535596/assets/profile";
  const ID = "sampleplayer1";

  // ------------------------------------------------ the profile
  const bosses = [["80000101", "Alpha Bouldus"], ["80000107", "Omega Infergon"], ["80000103", "Alpha Luminelle"]];
  const week = (cycle, back, scores, stars) => ({
    cycle, start: now - DAY * (3 + 7 * back), end: now - DAY * (7 * back - 3), current: back === 0,
    total: scores.reduce((a, b) => a + b, 0), stars: stars.reduce((a, b) => a + b, 0), maxStars: 80,
    bosses: bosses.map(([id, name], i) => ({ id, name, score: scores[i], stars: stars[i], clearTimeS: i === 1 ? 180 : 101 + i * 17 + back * 7, outcome: i === 1 ? "time-up" : "cleared", proofId: "" })),
  });
  // (as the game counts: a star for every 1,000 points, and all of them, 20 or the Center's 40, only once the boss is down)
  const weeks = [week("5003", 0, [28190, 34420, 31250], [20, 34, 20]), week("5002", 1, [26870, 33610, 26290], [20, 33, 20]), week("5001", 2, [27950, 36940, 30980], [20, 36, 20])];
  const sum = (key) => weeks.reduce((all, item) => all + item[key], 0);
  const season = { label: "Season 2.0", season: 2, split: "5", total: sum("total"), stars: sum("stars"), weeksPlayed: weeks.length, rank: 41, players: 1830, weeks };
  const trophy = (id, label, unit, value, mode, position, players, more = {}) => ({ id, label, unit, value, mode,
    placement: { position, players, counts: "players" }, board: { mode }, context: { seasonLabel: "Season 2.0", ...more } });
  const profile = {
    profile: { displayName: "Sample Player", bio: "Egg Heist most evenings, photos the rest of the time.", isPublic: true, runsPublic: true, listedInSearch: false, publicId: ID, joinedAt: now - DAY * 70 },
    parts: ["about", "trophies", "photos", "interlink", "sim", "eggheist", "collection", "history"],
    layout: null, hiddenTrophies: [], presence: "online",
    page: { v: 2, look: { background: "plains", color: "mint", font: "classic", back: "glass", bar: "plain", corners: "round", cover: "", picture: "1021204" }, status: "Looking for a team for the Center route.", links: [], headline: "One more run, then sleep.", line: "Interlink on weekdays, pictures on Sundays",
      rows: [{ tab: "all", widths: [2, 6, 4], cover: true }, { tab: "all", widths: [12] }, { tab: "all", widths: [12] }, { tab: "overview", widths: [8, 4] }, { tab: "season", widths: [8, 4] }, { tab: "season", widths: [6, 6] }, { tab: "collection", widths: [12] }, { tab: "photos", widths: [12] }],
      blocks: [
        { id: "picture", type: "picture", row: 0, col: 0 },
        { id: "name", type: "name", row: 0, col: 1 },
        { id: "social", type: "social", row: 0, col: 1 },
        { id: "quote", type: "quote", row: 0, col: 2 },
        { id: "numbers", type: "numbers", row: 1, col: 0 },
        { id: "tabs", type: "tabs", row: 2, col: 0, align: "center" },
        { id: "aniimo-1", type: "aniimo", row: 3, col: 0, text: "With me since the first week. Still the first one I send in.", form: "1021204" },
        { id: "about", type: "about", row: 3, col: 0 },
        { id: "history", type: "history", row: 3, col: 0 },
        { id: "facts", type: "facts", row: 3, col: 1 },
        { id: "badges", type: "badges", row: 3, col: 1 },
        { id: "trophies", type: "trophies", row: 4, col: 0 },
        { id: "places", type: "places", row: 4, col: 1 },
        { id: "interlink", type: "interlink", row: 5, col: 0 },
        { id: "sim", type: "sim", row: 5, col: 1 },
        { id: "eggheist", type: "eggheist", row: 5, col: 1 },
        { id: "stats", type: "stats", row: 6, col: 0 },
        { id: "collection", type: "collection", row: 6, col: 0 },
        { id: "photos", type: "photos", row: 7, col: 0 },
        { id: "share", type: "share", hidden: true }] },
    main: { gameUid: "1", name: "Sample" },
    characters: [{ gameUid: "1", name: "Sample", level: 62, exp: 21300, expNeeded: 55000, gender: "female", server: "Aniimo-Americas" }],
    worn: { titles: ["1001", "1002"], headFrame: 38, shownBadges: [101004, 101053, 302013, 101073], gender: "female" },
    leaderboards: {
      interlinkSeason: { season: 2, total: season.total, stars: season.stars, weeks: 3, rank: 41, players: 1830 },
      interlinkParts: { current: season, previous: [{ label: "Season 1.1", season: 1, split: "4", total: 251200, stars: 196, weeksPlayed: 4, rank: 77, players: 1510 }] },
      sim_run: [{ clearTimeS: 412, floors: 10, partySize: 4, position: 12, players: 640 }],
      eggheist_season: [{ cycle: "Season 2", seasonRank: { tier: 5, name: "Egg Baron" }, score: 1337, position: 88, players: 2100, seasonProgress: { nextRankAt: 2370, lastGain: 42 } }],
    },
    trophies: [trophy("a", "Best score", "score", 36940, "interlink", 3, 900, { boss: { id: "80000107", name: "Omega Infergon" } }), trophy("b", "Fastest clear", "time", 101, "interlink", 18, 900, { boss: { id: "80000101", name: "Alpha Bouldus" } }),
      trophy("c", "Best Avg DPS", "number", 187960, "interlink", 41, 880), trophy("d", "Fastest clear", "time", 412, "sim", 12, 640, { trialName: "Fire Training" })],
    gameStats: { aniimoPoint: 206, sparklingAniimo: 77, stylePoints: 6115, prismanaAniimo: 27, seenAt: now - DAY, growth: { since: now - 30 * DAY, aniimoPoint: 12, sparklingAniimo: 9, stylePoints: 640 } },
    collection: { aniilog: { standard: 143, sparkling: 77, forms: 256, special: 2, specialTotal: 3 }, lumens: { collected: 231, total: 320 }, pins: { collected: 980 },
      lists: [["badges", 44, 126], ["titles", 12, 38], ["egg-showcase", 41, 41], ["home-index", 812, 1699], ["wardrobe", 133, 370], ["avatars", 30, 88]].map(([id, done, total]) => ({ id, done, total })) },
    photos: ["coral", "night", "plains", "emblem"].map((name, i) => ({ id: `s${i + 1}`, url: `${content}/backgrounds/${name}.webp`, takenAt: now - DAY * (i * 4 + 1), character: "Sample", aniimo: i ? [] : ["1021204"], sceneId: 0 })),
  };

  // ------------------------------------------------ the runs: the same ones every time
  const NAMES = ["Sample", "Tarn", "Oleander", "Pip", "Wisp", "Bram", "Nettle"];
  const ANIIMO = ["Celestis", "Jeburst", "Emberpup", "Stellarys", "Irisal", "Geoclaw", "Inferlupa", "Scorchhowl"];
  const KINDS = ["interlink", "interlink", "sim", "interlink", "eggheist", "interlink"];
  const localDay = (at) => { const date = new Date(at * 1000); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; };
  const seen = new Set();
  const first = (key) => !seen.has(key) && Boolean(seen.add(key));       // the newest of a week and boss is its best
  const runs = Array.from({ length: 64 }, (_, i) => {
    const mode = KINDS[i % KINDS.length];
    const playedAt = now - 1800 - i * 6.5 * 3600;
    const party = [0, 1, 2, 3].map((slot) => (slot ? NAMES[1 + ((i + slot) % 6)] : NAMES[0]));
    const dps = [61480, 48210, 33120, 21030].map((value, slot) => Math.round(value * (1 - ((i * 5 + slot * 3) % 11) / 30)));
    const run = { submissionId: `sample${String(i).padStart(4, "0")}`, credited: i % 9 === 4, mode, playedAt: Math.floor(playedAt), day: localDay(playedAt), captures: 1, check: "verified",
      hasFullScreens: [], gizmoShots: 0, buffs: [], proofPrunedAt: null, players: [], lineup: [] };
    const team = {
      partySize: 4, teamDps: dps.reduce((a, b) => a + b, 0),
      players: party.map((name, slot) => ({ name, self: !slot, profileId: null, avgDps: dps[slot], breakValue: 42000 - slot * 7000, damageTaken: 3000 + 900 * slot, heal: slot === 2 ? 18200 : 0 })),
      lineup: party.map((name, slot) => ({ slot, name, self: !slot, ai: false, aniimo: ANIIMO[(i + slot) % 8], aniimoLevel: 60, cp: 14020 - slot * 640, team: [1, 2].map((n) => ({ aniimo: ANIIMO[(i + slot + n * 2) % 8] })) })),
    };
    if (mode === "sim") return { ...run, ...team, kind: "sim_run", cycle: "3", seasonLabel: "Season 2.0", trialName: "Fire Training", difficulty: "Hard", clearTimeS: 412 + i * 3, floors: 10, cleared: true };
    if (mode === "eggheist") return { ...run, kind: "eggheist_match", cycle: "S2", rank: { tier: 5, name: "Egg Baron" }, score: 1337 - i * 4, cleared: i % 4 === 0 };
    const back = Math.min(2, Math.floor((now - playedAt) / (7 * DAY)));
    const at = i % 3, [id, name] = bosses[at], best = first(`${back} ${at}`), top = weeks[back].bosses[at];
    const outcome = best ? top.outcome : at === 1 ? "time-up" : ["cleared", "time-up", "cleared", "ended-early"][i % 4], up = outcome === "time-up";
    const stars = best || !up ? top.stars : top.stars - 1 - (i % 5);
    return { ...run, ...team, kind: "interlink_run", cycle: weeks[back].cycle, week: { cycle: weeks[back].cycle, start: weeks[back].start, end: weeks[back].end }, split: "5", boss: { id, name },
      score: best ? top.score : up ? stars * 1000 + (i * 137) % 1000 : top.score - 150 - (i * 17) % 1100, stars, clearTimeS: best ? top.clearTimeS : up ? 180 : outcome === "ended-early" ? null : top.clearTimeS + 3 + (i % 9), outcome,
      buffs: [{ name: "Joint Defense", level: 7 }], ...(best ? { best: true, newBests: ["score"] } : {}) };
  });
  const won = (run) => ["cleared", "ended-early"].includes(run.outcome) || (run.mode !== "interlink" && run.cleared);
  const count = (test) => runs.filter(test).length;
  const filters = {
    modes: ["interlink", "sim", "eggheist"].map((value) => ({ value, count: count((run) => run.mode === value) })),
    bosses: bosses.map(([id, name]) => ({ id, name, count: count((run) => run.boss?.id === id) })),
    seasons: [{ value: "5", label: "Season 2.0", count: count((run) => run.mode === "interlink") }],
    weeks: weeks.map(({ cycle, start, end }) => ({ value: cycle, start, end, count: count((run) => run.cycle === cycle) })).filter((item) => item.count),
  };
  const SORT = { played: (run) => run.playedAt, result: (run) => run.score ?? null, dps: (run) => run.teamDps ?? null, fight: (run) => run.boss?.name || run.trialName || "Egg Heist" };
  const inOrder = (sort, order) => (a, b) => {
    const [x, y] = [SORT[sort](a), SORT[sort](b)];
    if (x === null || y === null) return (x === null) - (y === null);           // runs without that number come last
    return (x < y ? -1 : x > y ? 1 : 0) * (order === "asc" ? 1 : -1) || b.playedAt - a.playedAt;
  };
  function history(params) {
    const size = Number(params.get("limit")) || 20;
    if (!params.has("page")) return { runs: runs.slice(0, size), next: null, filters };
    const words = (params.get("q") || "").toLowerCase().split(/\s+/u).filter(Boolean);
    const text = (run) => [run.boss?.name, run.trialName, run.difficulty, run.mode, run.rank?.name, run.day, ...run.players.map((player) => player.name)].join(" ").toLowerCase();
    const found = runs.filter((run) => ["mode", "split", "cycle"].every((key) => !params.has(key) || String(run[key]) === params.get(key))
      && (!params.has("boss") || run.boss?.id === params.get("boss")) && (params.get("best") !== "1" || run.best) && words.every((word) => text(run).includes(word)))
      .sort(inOrder(Object.hasOwn(SORT, params.get("sort")) ? params.get("sort") : "played", params.get("order")));
    const pages = Math.max(1, Math.ceil(found.length / size));
    const asked = found.findIndex((run) => run.submissionId === params.get("run"));
    const page = asked >= 0 ? Math.floor(asked / size) + 1 : Math.min(pages, Number(params.get("page")) || 1);
    const days = {};
    for (const run of found) {
      days[run.day] ??= { runs: 0, cleared: 0 };
      days[run.day].runs += 1;
      if (won(run)) days[run.day].cleared += 1;
    }
    return { runs: found.slice((page - 1) * size, page * size), next: null, page, pageSize: size, total: found.length, pages, days, filters,
      totals: { runs: found.length, cleared: found.filter(won).length, best: found.filter((run) => run.best).length, teamDps: found.length ? Math.max(...found.map((run) => run.teamDps || 0)) || null : null } };
  }

  // the faces of these bosses and Aniimo: this list can't be read without the site's origin (GET /api/aniimo/icons)
  const icons = {
    icons: {
      Celestis: "assets/icons/10011__UI_Icon_PlayerHead_10011__Sprite_8053425132958543335.png",
      Jeburst: "assets/icons/UI_PetHead_10693__Sprite_8015990420090483776.png",
      Emberpup: "assets/icons/10051__UI_Icon_PlayerHead_10051__Sprite_4523725359648485303.png",
      Stellarys: "assets/icons/10012__UI_Icon_PlayerHead_10012__Sprite_9066591089790376966.png",
      Irisal: "assets/icons/10212__UI_Icon_PlayerHead_10212__Sprite_4700195279104039036.png",
      Geoclaw: "assets/icons/10163__UI_Icon_PlayerHead_10163__Sprite_-8821664556969391082.png",
      Inferlupa: "assets/icons/10055__UI_Icon_PlayerHead_10055__Sprite_5793802387287275850.png",
      Scorchhowl: "assets/icons/10053__UI_Icon_PlayerHead_10053__Sprite_566702980618900472.png",
    },
    forms: {
      "1014300": "assets/icons/10143__UI_Icon_PlayerHead_10143__Sprite_-421956253778974388.png",
      "1021204": "assets/icons/1021204__UI_Icon_PlayerHead_1021204__Sprite_-1970050203044647596.png",
      "1045400": "assets/icons/10454__UI_Icon_PlayerHead_10454__Sprite_-6740535715635399073.png",
    },
  };

  // The answer to one question, or null: not found. path: after /api
  return (path, params) => {
    if (path === `/profiles/${ID}`) return profile;
    if (path === `/profiles/${ID}/history`) return history(params);
    if (path === "/aniimo/icons") return icons;
    if (path === "/profiles/search") return { players: [] };
    return null;
  };
})();
