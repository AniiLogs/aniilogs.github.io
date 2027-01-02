// game-audit: 1.2.4238634 2026-12-29 puppet_data petPrototypeId and prefabResID, bossrush_guanka_data, roguelike_data, rogue_difficulty_data (Interlink boss -> Aniimo form or Sim picture)
// The pictures on a profile's cards: an Aniimo's face, an Interlink boss, a Sim training's final boss. All of them are on
// the site already: the Aniilog's icons (/api/aniimo/icons), the profile art of the content release and the boards'
// Sim art (/api/sim-art). Loaded after profile.js and shares its names (element, siteConfig, API_URL, clockTime).

const AniiProfileFaces = (() => {
  // Interlink boss -> the form it is, from the game's puppet_data (petPrototypeId), build 4238634. Most are the basic
  // form, three are Prismana ones, so the name alone doesn't say it. Omega Jeburst has a number of its own there (9069300,
  // 9069301), but Jeburst's own models (prefabResID $P_Parmon_10693, $P_Parmon_1069301), so those forms are its picture.
  const BOSS_FORMS = Object.freeze({
    80000095: "1016300", 80000096: "1028500", 80000097: "1018700", 80000098: "1005300", 80000099: "1021200",
    80000101: "1045400", 80000102: "1017400", 80000103: "1014300", 80000104: "1022200", 80000105: "1019400",
    80000106: "1050300", 80000108: "1002700", 80000109: "1019400", 80000111: "1028301", 80000112: "1058300",
    80000113: "1058300", 80000114: "1069300", 80000115: "1040300", 80000116: "1059400", 80000117: "1059403", 80000120: "1022200",
    80000121: "1040300", 80000122: "1058300", 80000123: "1069301", 80000124: "1050300", 80000125: "1067400", 80000126: "1068300",
    80000127: "1066400", 80000128: "1066400",
  });
  // Omega Infergon and Omega Tucking aren't forms of the Aniilog. The Sim ends with the same creatures, model for model: its
  // Fire Training with Infergon ($P_Monster_HelgonBoss), its harder Grass Trainings with Tuckin ($P_Monster_90207). So their
  // pictures there are these bosses' too.
  const BOSS_POSTERS = Object.freeze({ 80000100: "boss-5", 80000107: "boss-2", 80000110: "boss-2", 80000119: "boss-5" });
  // a Sim trophy's training: { cycle, trial, difficulty } -> its picture's name in the game's own table
  const trialPoster = (table, { cycle, trial, difficulty } = {}) => (table?.[cycle]?.[trial] || []).find((level) => level.difficulty === difficulty)?.poster || "";
  // a run names its training only ("Fire Training"): the one of the table's trainings that name has in it
  const trialOf = (table, { cycle, trialName }) => Object.keys(table?.[cycle] || {}).find((trial) => String(trialName || "").split(" ").includes(trial)) || "";

  // the better of two places ({ position, players }): the higher one, then the more others on that ladder; a place
  // nobody else is on comes last
  const betterPlace = (a, b) => (a.players < 2) - (b.players < 2) || a.position - b.position || b.players - a.players;
  // The trophies to put first: the best of each mode, then the next best, at most `count`. In the order of their places.
  function pickBest(trophies, count = 3) {
    const placed = trophies.filter((trophy) => trophy.placement?.position);
    const better = (a, b) => betterPlace(a.placement, b.placement);
    const ranked = [...placed].sort(better);
    const first = ["interlink", "sim", "eggheist"].map((mode) => ranked.find((trophy) => trophy.mode === mode)).filter(Boolean);
    return [...first, ...ranked.filter((trophy) => !first.includes(trophy))].slice(0, count).sort(better);
  }
  return { BOSS_FORMS, BOSS_POSTERS, trialPoster, trialOf, betterPlace, pickBest };
})();
if (typeof module !== "undefined") module.exports = AniiProfileFaces;

const faceFile = (path) => {
  const base = String(siteConfig.contentBaseUrl || "").replace(/\/+$/u, "");
  return base && path ? `${base}/${path}` : "";
};
const faceLists = new Map();
function faceList(path) {
  if (!faceLists.has(path)) faceLists.set(path, fetch(`${API_URL}${path}`).then((response) => (response.ok ? response.json() : null)).catch(() => null));
  return faceLists.get(path);
}
// tries each address in turn; when none is there the holder goes away, or gets what `instead` makes
function putPicture(holder, sources, instead = null) {
  const left = sources.filter(Boolean);
  const picture = element("img");
  picture.alt = "";
  picture.loading = "lazy";
  picture.decoding = "async";
  const next = () => { const source = left.shift(); if (source) picture.src = source; else if (instead) picture.replaceWith(instead()); else holder.remove(); };
  picture.addEventListener("error", next);
  holder.append(picture);
  next();
}

// a round face: an Aniimo by its icon's path, or an Interlink boss by its id. Decoration: the name stands beside it.
function aniimoFace(path) {
  const face = element("span", "pp-face");
  face.setAttribute("aria-hidden", "true");
  putPicture(face, [faceFile(path)]);
  return face;
}
// An Aniimo in full, as the game's research book shows it. A drawing the game replaced has a new name here: browsers keep
// the old one for a year.
const REDRAWN = { 1061300: "-2" };
const portraitPath = (form) => `assets/profile/aniimo/${form}${REDRAWN[form] || ""}.webp`;
const posterFile = (poster) => poster && `${API_URL}/sim-art/boss/${encodeURIComponent(poster)}.webp`;
function bossFace(bossId) {
  const form = AniiProfileFaces.BOSS_FORMS[bossId];
  const poster = AniiProfileFaces.BOSS_POSTERS[bossId];
  if (!form && !poster) return null;
  const face = element("span", `pp-face${poster ? " is-poster" : ""}`);
  face.setAttribute("aria-hidden", "true");
  if (poster) { putPicture(face, [posterFile(poster)]); return face; }
  void faceList("/aniimo/icons").then((icons) => putPicture(face, [faceFile(icons?.forms?.[form])]));
  return face;
}

// The face in front of a run: its boss, its training's final boss or its rank's badge; else the mark of its mode.
function runFace(run) {
  const face = element("span", `pp-face is-run is-${run.mode}`);
  face.setAttribute("aria-hidden", "true");
  const mark = () => { face.classList.add("is-mark"); return trophyIcon({ interlink: "score", sim: "time" }[run.mode] || "rank"); };
  const form = AniiProfileFaces.BOSS_FORMS[run.boss?.id];
  const bossPoster = AniiProfileFaces.BOSS_POSTERS[run.boss?.id];
  if (form) void faceList("/aniimo/icons").then((icons) => putPicture(face, [faceFile(icons?.forms?.[form])], mark));
  else if (bossPoster) { face.classList.add("is-poster"); putPicture(face, [posterFile(bossPoster)], mark); }
  else if (run.mode === "sim" && run.trialName) {
    void faceList("/sim-art/index/trial-art.json").then((table) => {
      const poster = AniiProfileFaces.trialPoster(table, { cycle: run.cycle, trial: AniiProfileFaces.trialOf(table, run), difficulty: run.difficulty });
      face.classList.toggle("is-poster", Boolean(poster));
      putPicture(face, [posterFile(poster)], mark);
    });
  } else if (run.rank?.tier >= 1 && run.rank.tier <= 7) {
    face.classList.add("is-badge");
    putPicture(face, [faceFile(`assets/eggheist/rank-${run.rank.tier}-small.png`)], mark);
  } else face.append(mark());
  return face;
}

// a trophy's big picture: the boss, the training's final boss or the rank's badge; for the others its mark, large
function trophyArt(trophy) {
  const art = element("span", "trophy-art");
  art.setAttribute("aria-hidden", "true");
  const mark = () => { art.classList.add("is-mark"); return trophyIcon(trophy.unit); };
  const form = AniiProfileFaces.BOSS_FORMS[trophy.context?.boss?.id];
  if (form) {
    void faceList("/aniimo/icons").then((icons) => putPicture(art, [faceFile(portraitPath(form)), faceFile(`assets/aniimo-art/large/${form}.webp`), faceFile(icons?.forms?.[form])], mark));      // newer ones have no portrait
  } else if (AniiProfileFaces.BOSS_POSTERS[trophy.context?.boss?.id]) {
    putPicture(art, [posterFile(AniiProfileFaces.BOSS_POSTERS[trophy.context.boss.id])], mark);
  } else if (trophy.mode === "sim" && trophy.context?.trial) {
    void faceList("/sim-art/index/trial-art.json").then((table) => {
      const poster = AniiProfileFaces.trialPoster(table, { cycle: trophy.context.season, trial: trophy.context.trial, difficulty: trophy.context.difficulty });
      putPicture(art, [posterFile(poster)], mark);
    });
  } else if (trophy.unit === "rank" && trophy.rank?.tier >= 1 && trophy.rank.tier <= 7) {
    art.classList.add("is-badge");
    putPicture(art, [faceFile(`assets/eggheist/rank-${trophy.rank.tier}-small.png`)], mark);
  } else art.append(mark());
  return art;
}

// "Show all 16" under a long list: one press brings out what is past `count`
function foldButton(list, count, label) {
  const button = element("button", "profile-tool-button pp-unfold", label);
  button.type = "button";
  [...list.children].forEach((item, index) => { if (index >= count) item.dataset.folded = ""; });
  button.addEventListener("click", () => {
    const first = list.querySelector("[data-folded]");
    for (const item of list.children) delete item.dataset.folded;
    button.remove();
    first?.querySelector("a, button")?.focus({ preventScroll: true });
  });
  return button;
}
