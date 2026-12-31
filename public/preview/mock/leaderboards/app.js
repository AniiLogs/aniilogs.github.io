"use strict";
// game-audit: 1.2.4238634 2026-12-29 rogue_difficulty_data: the final boss of each Holo-Battle Sim training and difficulty
// AniiLogs Leaderboards, clickable mock-up for the public: made-up players and numbers, pictures from the site's own
// content store. Runs in a sandboxed frame: no storage, no requests of its own. Every control is a link to the next state; the state lives in the address (#...).
const DEF = { D: "b", M: "interlink", K: "boss", B: "center", L: "score", R: "teams", P: "5002", T: "1", S: "", N: "", A: "", U: "", I: "", V: "", X: "", Y: "", G: "2", W: "summary", F: "", Z: "5002", E: "", Q: "", J: "3" };
let s = { ...DEF };
const enc = (o) => { const h = enc0(o); return /^#m(-D[a-e])?$/.test(h) ? "#" + o.D.toUpperCase() : h; };      // #A to #E: a design as it opens
const enc0 = (o) => "#m" + Object.keys(DEF).filter((k) => o[k] !== DEF[k]).map((k) => "-" + k + o[k]).join("");
const dec = (h) => { const o = { ...DEF }; if (/^#[A-Ea-e]$/.test(h)) return { ...o, D: h[1].toLowerCase() }; for (const x of h.replace(/^#/, "").split("-").slice(1)) if (x[0] in DEF) o[x[0]] = x.slice(1); return o; };
const to = (p) => `href="${enc({ ...s, ...p })}"`;
const go = (p) => `${to(p)} data-push`;
const NO = 'href="#" data-no', does = (x) => `href="#" data-no="${x}"`;
const $ = (q) => document.querySelector(q);
const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const n = (x) => (x == null ? "–" : Math.round(x).toLocaleString("en-US"));
const t = (x) => (x == null ? "–" : `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, "0")}`);
const day = (x) => new Date(x * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const span = (a, z) => { const p = day(a), q = day(z); return p.split(" ")[0] === q.split(" ")[0] ? `${p} – ${q.split(" ")[1]}` : `${p} – ${q}`; };

const SVG = { score: '<path d="M7 4h10v4a5 5 0 0 1-10 0zM7 5H3a4 4 0 0 0 4 5M17 5h4a4 4 0 0 1-4 5M12 13v4M8 20h8M10 17h4"/>', star: '<path d="m12 3 2.7 5.800 6.300.700-4.700 4.300 1.300 6.200L12 16.800 6.400 20l1.300-6.200L3 9.500l6.300-.700z" fill="currentColor"/>', clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>', team: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2 20c0-4 3-6 6-6s6 2 6 6M14 14c4-1 8 1 8 6"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 4-7 8-7s8 2 8 7"/>', more: '<path d="M4 7h16M7 12h10M10 17h4"/>', cube: '<path d="m12 3 8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>', egg: '<path d="M12 3c4 0 7 6 7 10a7 7 0 0 1-14 0c0-4 3-10 7-10z"/>', link2: '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="m9 11 6-4M9 13l6 4"/>', flag: '<path d="M5 21V4M5 5h13l-3 4 3 4H5"/>', cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>', map: '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>', book: '<path d="M5 4h14v16H7a2 2 0 0 1-2-2z"/>', bars: '<path d="M4 7h16M4 12h16M4 17h16"/>', check: '<path d="m5 12 5 5 9-10"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.500v.1"/>', share: '<path d="M12 15V4M8 8l4-4 4 4M5 13v7h14v-7"/>', left: '<path d="m15 5-7 7 7 7"/>', right: '<path d="m9 5 7 7-7 7"/>', brush: '<path d="M4 20c4 0 5-2 5-4l9-11 2 2-10 10c-1 0-2 3-6 3z"/>' };
const i = (k, c = "") => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${SVG[k]}</svg>`;
const role = (k) => `<img class="ri" src="${STORE}/game-icons/${{ Output: "dps", Tank: "break", Treatment: "heal" }[k]}.png" alt="">`;
const bare = (b) => String(b || "").replace(/^(Alpha|Omega) /, "");
const STORE = "https://aniilogs-api.pages.dev/api/content/releases/3535596/assets";
const art = (m, small) => `${STORE}/aniimo-art/${small ? "small" : "large"}/${D.art[m]}.webp`;
const LAD = [["score", i("score"), "Score"], ["stars", i("star"), "Stars"], ["clear", i("clock"), "Fastest"], ["team", i("team"), "Team DPS"], ["dps", role("Output"), "Avg DPS"], ["brk", role("Tank"), "BREAK"], ["hl", role("Treatment"), "Healing"]];
const SEAT = { dps: "d", brk: "brk", hl: "hl" };
const ladName = (l) => LAD.find((x) => x[0] === l)[2];
const SLOTS = ["left", "center", "right"], SLOT = { left: "Left", center: "Center", right: "Right" };
const WEEKS = D.weeks.map((w) => w.id).filter((x) => D.per[x]).sort(), W = Object.fromEntries(D.weeks.map((w) => [w.id, w]));
const RANGES = { split4: ["split-4", "Season 1, Split 2", "Oct 29 – Dec 7", "season1"], split5: ["split-5", "Season 2, Split 1", "Dec 10 – now", "season2"], season1: ["season-1", "Season 1", "Sep 23 – Dec 7", "split4"], season2: ["season-2", "Season 2", "Dec 10 – now", "split5"], all: ["all", "All seasons", "every week", ""] };
const kindOf = (p) => (p === "all" ? "all" : p.startsWith("split") ? "split" : p.startsWith("season") ? "season" : "week");
const seasonOf = (p) => (kindOf(p) === "week" ? String(W[p].s) : p === "split4" || p === "season1" ? "1" : "2");
const RUN = Object.fromEntries(D.runs.map((r) => [r.id, r]));
// a few sample runs with AI teammates, so that the team size filter has something to show
for (const r of D.runs) { r.z.forEach((z) => { z.gap = z.d == null; z.d ??= 0; }); const ai = r.b2 ? 0 : r.id % 29 === 7 ? 3 : r.id % 13 === 5 ? 2 : r.id % 11 === 3 ? 1 : 0; r.z.sort((a, b) => 0); let left = ai; for (const z of [...r.z].sort((a, b) => a.d - b.d)) if (left > 0) { left--; Object.assign(z, { ai: 1, n: "AI teammate", c: 0, h: null, hl: null, brk: null, tk: null, t: [], cp: null }); } r.np = r.z.filter((z) => !z.ai).length; }
// a few players whose supports weren't read: they stay with their main Aniimo alone
for (const r of D.runs) for (const [k, z] of r.z.entries()) if ((r.id * 4 + k) % 23 === 9) z.t = [];
// ---- Holo-Battle Sim: three trainings a season, five difficulties each ----
const EL = { Fire: "#ff7a4d", Ice: "#7fd6ff", Lightning: "#ffd84d", Earth: "#c99a5b", Dark: "#a988ff", Grass: "#7fd977", Water: "#5a9bff" };
const SIMS = { 3: ["Season 2", ["Ice", "Fire", "Lightning"]], 2: ["Season 1, Split 2", ["Earth", "Dark", "Lightning"]], 1: ["Season 1, Split 1", ["Grass", "Water", "Fire"]] };
const DIF = ["Easy", "Normal", "Hard", "Challenge", "Trial"], difs = (j) => (j === "1" ? DIF.slice(0, 4) : DIF);
// The final boss of a training goes with the difficulty (the game's table rogue_difficulty_data): one for Easy and Normal, one for Hard and up,
// in front of the training's own scenery. FIN: backdrop, first boss, second boss. BOSS: name, width, height, how large it is drawn (so that thin and bulky
// figures look alike), where it stands (100 = on the ground, 50 = floats), and the square around its head for the small round places (middle x, y, side).
const FIN = { Grass: [3, 6, 5], Water: [2, 3, 4], Fire: [1, 1, 2], Earth: [4, 8, 7], Lightning: [5, 10, 9], Dark: [6, 11, 12], Ice: [7, 14, 13] };
const BOSS = { 1: ["Scorchhowl", 811, 900, 1, 100, 490, 190, 420], 2: ["Infergon", 900, 656, 1, 50, 527, 216, 380], 3: ["Panpanta", 707, 900, .82, 100, 424, 200, 440], 4: ["Sherro", 825, 900, .84, 100, 540, 380, 560], 5: ["Tuckin", 542, 900, 1, 100, 320, 260, 500], 6: ["Irisal", 647, 900, 1, 100, 397, 200, 420], 7: ["Bouldus", 900, 671, .93, 50, 481, 338, 600], 8: ["Minespine", 900, 622, .92, 100, 690, 360, 460], 9: ["Blazen", 614, 900, 1, 100, 334, 170, 360], 10: ["Luminelle", 569, 900, 1, 100, 320, 260, 520], 11: ["Stellarys", 756, 900, .97, 100, 420, 220, 520], 12: ["Rookey", 896, 900, .87, 100, 520, 250, 440], 13: ["Jabster", 900, 786, .81, 100, 450, 393, 880], 14: ["Geoclaw", 900, 560, .9, 50, 595, 239, 480] };
const finOf = (e, d) => { const [bg, a, b] = FIN[e], k = d === "Easy" || d === "Normal" ? a : b, x = BOSS[k]; return { k, bg, name: x[0], x }; };
const simName = (j, e, d) => (j !== "1" ? `${e} Training` : d === "Challenge" ? `Crucible of ${e}` : `Training of ${e}`);
{ // more made-up runs, the same ones on every visit, so that no board is empty
  let x = 2912; const rnd = () => ((x = (x * 48271) % 2147483647) / 2147483647), one = (L) => L[Math.floor(rnd() * L.length)];
  const N = [...new Set(D.sim.map((q) => q.n).concat(D.season["2|"].map((q) => q[0])))].slice(0, 16), pets = [...new Set(D.sim.flatMap((q) => q.team.map((m) => m[0])))], first = { Easy: 95, Normal: 160, Hard: 215, Challenge: 260, Trial: 320 }, at = { 3: 1797000000, 2: 1794000000, 1: 1787000000 };
  const kept = D.sim.filter((q) => q.d === "Trial" || q.d === "Challenge"); D.sim = kept;
  for (const j of ["3", "2", "1"]) for (const e of SIMS[j][1]) for (const d of difs(j)) {
    const here = D.sim.filter((q) => q.s === j && q.q === e && q.d === d), have = new Set(here.map((q) => q.n)); let time = Math.max(first[d], ...here.map((q) => q.t));
    for (const n of [...N].sort(() => rnd() - .5)) { if (have.size >= 9) break; if (have.has(n)) continue; have.add(n); time += 6 + Math.floor(rnd() * 38); const T = [...pets].sort(() => rnd() - .5).slice(0, 5), g = D.sim[Math.floor(rnd() * kept.length)];
      D.sim.push({ n, c: 1, t: time, q: e, d, s: j, st: one(["Energy", "Surge", "Defense", "Vitality", "Ironclad", "Valor", "Wealth"]), core: g.core, team: T.map((m, k) => [m, k ? 0 : 1]), mvp: { damage: 45 + Math.floor(rnd() * 45) }, g: g.g, at: at[j] + Math.floor(rnd() * 1100000) }); }
  }
}
// ---- Egg Heist per Aniimo (an idea): made-up matches got out with an Aniimo as the main one
const EGG = (() => { let x = 77; const rnd = () => ((x = (x * 48271) % 2147483647) / 2147483647), N = [...new Set(D.egg.map((q) => q.n))]; return Object.fromEntries(["S2", "S1"].map((k) => [k, ["Irisalis", "Tempestra", "Glacy", "Somniwing", "Scrubbit", "Leafy", "Infergon", "Tromber", "Lunara", "Dewple"].map((m, a) => { const P = [...N].sort(() => rnd() - .5).slice(0, 4 + Math.floor(rnd() * 5)).map((n) => { const all = 4 + Math.floor(rnd() * (46 - a * 3)), out = Math.max(1, Math.round(all * (.45 + rnd() * .5))); return { n, all, out, loot: 40000 + Math.floor(rnd() * 900000) }; }).sort((p, q) => q.out - p.out || q.out / q.all - p.out / p.all); return { m, P, all: P.reduce((v, p) => v + p.all, 0), out: P.reduce((v, p) => v + p.out, 0) }; }).sort((p, q) => q.out - p.out)])); })();
let WIDE = innerWidth, NARROW = false, PH = false, LIST = false;

// ---- the runs of a boss, on a ladder ----
const SIM = () => s.M === "sim";
const simDif = () => { const L = difs(s.J); return L.includes(s.Y) ? s.Y : L.at(-1); };
function simRows(slot) {
  const e = SIMS[s.J][1][SLOTS.indexOf(slot)], d = simDif(), L = D.sim.filter((x) => x.s === s.J && x.q === e && x.d === d).sort((a, b) => a.t - b.t), seen = new Set();
  return L.filter((x) => !seen.has(x.n) && seen.add(x.n)).map((x, k, A) => ({ sim: x, id: "s" + D.sim.indexOf(x), v: x.t, key: x.n, z: x, rank: k + 1, gap: x.t - A[0].t }));
}
function rows(slot, o = {}) {
  if (SIM()) return simRows(slot);
  const l = o.l || s.L, players = (o.r || s.R) === "players", per = D.per[RANGES[s.P]?.[0] || s.P] || {};
  const key = RANGES[s.P] && slot === "center" && s.T === "2" ? "center-2" : slot;
  const out = [];
  for (const id of per[key] || []) {
    const r = RUN[id];
    if (s.S && r.sv.toLowerCase() !== s.S) continue;
    if (s.N && r.np !== +s.N) continue;
    if (!s.U && !r.z.some((z) => z.c)) continue;
    if (l === "clear" && !r.k) continue;
    const f = SEAT[l];
    const seats = r.z.filter((z) => !z.ai && (s.U || z.c || !players));
    if (players) for (const z of seats) out.push({ r, z, key: z.n, v: f ? (z.gap && f === "d" ? null : z[f]) : base(r, l) });
    else { const z = f ? [...seats].sort((a, b) => (b[f] || 0) - (a[f] || 0))[0] : null; out.push({ r, z, key: r.z.map((q) => q.n).sort().join("|"), v: f ? z?.[f] : base(r, l) }); }
  }
  const dir = l === "clear" ? 1 : -1;
  out.sort((a, b) => dir * ((a.v || 0) - (b.v || 0)) || b.r.sc - a.r.sc);
  const seen = new Set(), best = out.filter((e) => e.v != null && !seen.has(e.key) && seen.add(e.key));
  best.forEach((e, k) => (e.rank = k && best[k - 1].v === e.v && (l !== "stars" || best[k - 1].r.sc === e.r.sc) ? best[k - 1].rank : k + 1));
  return best;
}
const base = (r, l) => ({ score: r.sc, stars: r.st, clear: r.t, team: r.td })[l];
const show = (l, v) => (l === "clear" ? t(v) : n(v));
function boss(slot) {
  if (SIM()) { const e = SIMS[s.J][1][SLOTS.indexOf(slot)]; return { name: simName(s.J, e, simDif()), el: e, arts: [e], slot, fin: finOf(e, simDif()) }; }
  if (RANGES[s.P]) { const two = slot === "center" && s.T === "2", e = rows(slot, { r: "teams" })[0]; const nm = e ? (two && e.r.b2) || e.r.b : ""; return { name: `${SLOT[slot]} bosses`, arts: nm ? nm.split(" + ").map(bare) : ["Stashix"], slot, range: 1, two, top: e }; }
  const w = W[s.P], two = D.runs.find((r) => r.w === s.P && r.s === slot && r.b2)?.b2, name = two || w.b[SLOTS.indexOf(slot)];
  return { name, arts: name.split(" + ").map(bare), slot, fx: D.fx[`${s.P}|${slot}`] || [], cap: slot === "center" ? 40 : 20 };
}
const when = () => (SIM() ? `${SIMS[s.J][0]} · ${simDif()}` : RANGES[s.P] ? RANGES[s.P][1] : span(W[s.P].a, W[s.P].z));
const sideWord = () => (SIM() ? "training" : "boss");
const noun = (k) => (SIM() || s.R === "players" ? (k === 1 ? "player" : "players") : k === 1 ? "team" : "teams");

// ---- small parts ----
const face = (z) => (z.ai ? `<span class="face seat"><img src="${STORE}/ui/position/ai.png" alt="AI teammate"></span>` : `<span class="face" title="${esc(z.n)}: ${esc(z.m)}"><img src="${art(z.m, 1)}" alt="${esc(z.m)}" loading="lazy"></span>`);
// in a team's row only the main Aniimo is drawn; pointing at it (or a screen reader on the row) tells the player's other three
const four = (z) => `${esc(z.m)}${z.t?.length ? `, with ${z.t.map(esc).join(", ")}` : ""}`;
const main1 = (z) => (z.ai ? face(z) : `<span class="face"><img src="${art(z.m, 1)}" alt="${four(z)}" loading="lazy"></span>`);
const elPic = (e) => `${STORE}/game-icons/${e.toLowerCase()}.png`;
// a training's final boss: the whole figure, or its head for a small round place. A picture that doesn't load gives way to the element's sign (see "error" below)
const SIMART = "https://aniilogs-api.pages.dev/api/sim-art", posterUrl = (k) => `${SIMART}/boss/boss-${k}.webp`, lost = new Set();
const sign = (e) => `<img class="es" src="${elPic(e)}" alt="">`;
const poster = ({ k, name, x }, e) => (lost.has(posterUrl(k)) ? `<img src="${elPic(e)}" alt="">` : `<img class="fin" src="${posterUrl(k)}" alt="Final boss: ${name}" title="Final boss: ${name}" data-el="${e}" style="--k:${x[3]};--y:${x[4]}%">`);
const headPic = ({ k, x }, e) => (lost.has(posterUrl(k)) ? `<img src="${elPic(e)}" alt="">` : `<img class="hd" src="${posterUrl(k)}" alt="" data-el="${e}" style="width:${(x[1] / x[7]) * 100}%;left:${50 - (x[5] / x[7]) * 100}%;top:${50 - (x[6] / x[7]) * 100}%">`);
const mini = (b) => (b.el ? poster(b.fin, b.el) : `<img src="${art(b.arts[0], 1)}" alt="">`);
const scn = (b) => (b.fin ? `style="--bd:url(${SIMART}/backdrop/bg-${b.fin.bg}.webp)"` : "");      // the training's scenery, behind whatever has the class "scn"
const sc = (b) => (b.fin ? "scn" : "");
const title = (b) => (b.el ? sign(b.el) : "") + esc(b.name);
const finLine = (b) => (b.fin ? `<span class="fl">Final boss: <b>${b.fin.name}</b></span>` : "");
const small = (b, w) => (b.el ? `${simDif()} · ${b.fin.name}` : w);
const sup = (z) => (z.ai || !z.t?.length ? '<span class="s4"></span>' : `<span class="s4">${z.t.map((m) => `<span class="face" title="${esc(m)}"><img src="${art(m, 1)}" alt="${esc(m)}" loading="lazy"></span>`).join("")}</span>`);
// a player's place in a team: the main Aniimo and the name under it; the other three are in the run
const seat4 = (z, big) => `<span class="q4" ${z.ai ? "" : `title="${esc(z.n)}: ${four(z)}"`}><span class="m4">${big ? (z.ai ? `<img class="sm" src="${STORE}/ui/position/ai.png" alt="AI teammate">` : `<img src="${art(z.m)}" alt="${four(z)}" loading="lazy">`) : main1(z)}</span>${nm(z)}</span>`;
const t4 = (r, big) => `<span class="t4 ${big ? "big" : ""}">${r.z.map((z) => seat4(z, big)).join("")}</span>`;
const setup = (x) => [x.st && `${x.st} style`, x.core].filter(Boolean).map(esc).join(" · ") || "setup not read";
// who made a run: its team, one player with their four, or a Sim run's player with everything they had
const crewOf = (e) => (e.sim ? `<span class="who t5">${heads(e.sim.team, 1)}<span class="names">${nm(e.sim)}<small>${setup(e.sim)}</small></span></span>`
  : s.R === "players" ? `<span class="who t1"><span class="own">${face(e.z)}${sup(e.z)}</span><span class="names">${nm(e.z)}<small>${esc(e.z.m)}</small>${where(e.r)}</span></span>`
    : `<span class="who">${t4(e.r)}${e.z ? `<small class="by">${ladName(s.L)} by ${esc(e.z.n)}</small>` : ""}${where(e.r)}</span>`);
const tm = (e) => (e.sim || s.R === "players" ? "" : "tm");
const vid = (e) => ({ V: String(e.sim ? e.id : e.r.id) });
const brief = (e) => (e.sim || e.z ? esc(e.z.n) : ((L) => `${esc((L.find((z) => z.c) || L[0]).n)}${L.length > 1 ? ` +${L.length - 1}` : ""}`)(e.r.z.filter((z) => !z.ai)));
// a boss's first three in a few words, to keep it in sight while another one is open
const top3 = (k) => { const L = rows(k).slice(0, 3); return `<span class="t3">${L.length ? L.map((e) => `<span>${rk(e.rank)}<b>${show(SIM() ? "clear" : s.L, e.v)}</b><em>${brief(e)}</em></span>`).join("") : "<em>no runs yet</em>"}</span>`; };
const faces = (r) => `<span class="faces">${r.z.map(face).join("")}</span>`;
const nm = (z) => (z.ai ? `<span class="nm un">AI</span>` : `<span class="nm ${z.c ? "" : "un"}">${esc(z.n)}${z.c ? '<i class="ck" title="Linked player">✓</i>' : ""}</span>`);
const names = (r) => `<span class="names">${r.z.map(nm).join("")}</span>`;
const stars = (x) => `<span class="st">${i("star")}${x}</span>`;
const end = (r) => (r.k ? `<b class="kill">${t(r.t)}</b>` : `<b class="late">Timed out</b>`);
const rk = (k) => `<span class="rk r${k}">${k}</span>`;
const fxs = (b) => (b.fx?.length ? `<div class="fxs">${b.fx.map(([k, a], x) => `<a class="fx" title="What it does" ${go({ F: `x${b.slot}${x}` })}><img src="${STORE}/ui/bossrush/${D.fxart[a.replace(/[^A-Za-z]/g, "")]}.webp" alt="">${esc(a)}${i("info")}</a>`).join("")}</div>` : "");
const pics = (b, c = "") => b.el ? `<span class="pic simb ${lost.has(posterUrl(b.fin.k)) ? "emb" : ""} ${c}">${poster(b.fin, b.el)}</span>` : `<span class="pic ${b.arts.length > 1 ? "duo" : ""} ${c}">${b.arts.map((a) => `<img src="${art(a)}" alt="${esc(a)}">`).join("")}</span>`;
const seg = (items, cur, key, label, extra) => `<span class="seg" role="group" aria-label="${label}">${items.map(([v, h]) => `<a class="${v === cur ? "on" : ""}" ${v === cur ? 'aria-current="true"' : ""} ${to({ [key]: v, ...(extra ? extra(v) : {}) })}>${h}</a>`).join("")}</span>`;
const g = (l, x) => `<span class="g">${l ? `<small>${l}</small>` : ""}${x}</span>`;
const twoSeg = () => (!SIM() && RANGES[s.P] ? `<span class="two">${seg([["1", "1 boss"], ["2", "2 bosses"]], s.T, "T", "Center: one boss or two")}</span>` : "");
const where = (r) => (RANGES[s.P] || s.K !== "boss" ? `<small class="whr">${esc(r.b2 || r.b)} · ${span(W[r.w]?.a || r.at, W[r.w]?.z || r.at)}</small>` : "");
const sub = (e, l) => `<span class="sub">${l !== "score" ? `<span>${n(e.r.sc)}</span>` : ""}${l !== "stars" ? stars(e.r.st) : ""}${l !== "clear" ? end(e.r) : ""}</span>`;
const fig = (e, l = s.L) => e.sim ? `<span class="fig"><b class="sc">${t(e.v)}</b><span class="sub">${e.gap ? `<span>+${t(e.gap)}</span>` : '<b class="kill">record</b>'}<span>${day(e.sim.at)}</span></span></span>` : `<span class="fig"><b class="sc">${l === "stars" ? stars(e.v) : show(l, e.v)}</b>${sub(e, l)}</span>`;
const row = (e) => `<a class="row ${tm(e)}" ${go(vid(e))}>${rk(e.rank)}${crewOf(e)}${fig(e)}</a>`;
const list = (L, c = "") => `<div class="list ${c}">${L.map(row).join("")}</div>`;
function empty(slot) {
  if (s.P === "5003") return `<div class="empty"><b>No runs yet</b><p>The first run on ${esc(boss(slot).name)} takes first place.</p><a class="btn" ${to({ P: "5002", Z: "5002" })}>See last week</a></div>`;
  if (s.T === "2" && slot === "center" && seasonOf(s.P) === "2" && s.P !== "all") return `<div class="empty"><b>No two-boss week yet</b><p>Season 2 had one center boss every week so far.</p><a class="btn" ${to({ T: "1" })}>Show 1 boss</a></div>`;
  return `<div class="empty"><b>Nothing fits these filters</b><p>${s.U ? "" : "Only runs with a linked player are shown."}</p><a class="btn" ${to({ S: "", N: "", U: s.U || (s.S || s.N ? "" : "1") })}>${s.S || s.N ? "Clear the filters" : "Show unlinked players too"}</a></div>`;
}
const HEADS = [["dps", "Avg DPS"], ["brk", "BREAK"], ["hl", "Healing"]], TAIL = [["score", "Score"], ["stars", "Stars"], ["clear", "Time"], ["team", "Team DPS"]];
const icoOf = (l) => LAD.find((x) => x[0] === l)[1];
const th = ([l, h]) => `<th class="n ${s.L === l ? "on" : ""}" ${s.L === l ? `aria-sort="${l === "clear" ? "ascending" : "descending"}"` : ""}><a ${to({ L: l })}>${icoOf(l)}${h}${s.L === l ? " ▾" : ""}</a></th>`;
function table(L) {
  if (SIM()) return LIST ? list(L) : `<table class="tb"><thead><tr><th>#</th><th>Player</th><th>Team, the MVP in gold</th><th>Style</th><th>Core</th><th class="n on">${i("clock")} Time</th><th class="n">Behind</th><th>Date</th></tr></thead>${L.map((e) => `<tbody class="p${e.rank}" data-open="${e.id}"><tr><td>${rk(e.rank)}</td><td class="pl">${nm(e.sim)}</td><td>${heads(e.sim.team, 1)}</td><td>${esc(e.sim.st || "–")}</td><td>${esc(e.sim.core || "–")}</td><td class="n big hot">${t(e.v)}</td><td class="n">${e.gap ? `+${t(e.gap)}` : '<b class="kill">record</b>'}</td><td><small>${day(e.sim.at)}</small></td></tr></tbody>`).join("")}</table>`;
  if (LIST || (WIDE < (s.D === "e" ? 1780 : 1440))) return list(L);      // design E has less room beside its rail
  const cell = (z, l) => `<td class="n ${s.L === l ? "hot" : ""}">${z.ai ? "–" : n(z[SEAT[l]])}</td>`;
  const tail = (r, k) => `<td rowspan="${k}" class="n big ${s.L === "score" ? "hot" : ""}">${n(r.sc)}</td><td rowspan="${k}" class="n">${stars(r.st)}</td><td rowspan="${k}" class="n">${end(r)}</td><td rowspan="${k}" class="n">${n(r.td)}</td><td rowspan="${k}">${where(r) || `<small>${day(r.at)}</small>`}</td><td rowspan="${k}"><a class="btn sm" ${go({ V: String(r.id) })}>View run</a></td>`;
  const body = L.map((e) => (s.R === "players"
    ? `<tbody class="p${e.rank}" data-open="${e.r.id}"><tr><td>${rk(e.rank)}</td><td class="pl">${face(e.z)}${nm(e.z)}<small>${esc(e.z.m)}</small></td><td>${sup(e.z)}</td>${HEADS.map(([l]) => cell(e.z, l)).join("")}${tail(e.r, 1)}</tr></tbody>`
    : `<tbody class="tm p${e.rank}" data-open="${e.r.id}">${e.r.z.map((z, k) => `<tr>${k ? "" : `<td rowspan="4">${rk(e.rank)}</td>`}<td class="pl" ${z.ai ? "" : `title="${esc(z.n)}: ${four(z)}"`}>${main1(z)}${nm(z)}<small>${z.ai ? "" : esc(z.m)}</small></td>${HEADS.map(([l]) => cell(z, l)).join("")}${k ? "" : tail(e.r, 4)}</tr>`).join("")}</tbody>`)).join("");
  return `<table class="tb"><thead><tr><th>#</th><th>${s.R === "players" ? "Player" : "Team"}</th>${s.R === "players" ? "<th>With</th>" : ""}${HEADS.map(th).join("")}${TAIL.map(th).join("")}<th>${RANGES[s.P] ? "Boss" : "Submitted"}</th><th></th></tr></thead>${body}</table>`;
}
const viewAll = (slot, L) => `<a class="va" ${go({ A: "1", B: slot })}>View all ${L.length} ${noun(L.length)} ${i("right")}</a>`;

// ---- header, tabs and filters ----
const MODES = [["interlink", "link2", "Interlink"], ["sim", "cube", "Holo-Battle Sim"], ["egg", "egg", "Egg Heist"], ["npc", "flag", "Pathfinder Challenges"]];
const modes = () => `<nav class="modes" aria-label="Game mode">${MODES.map(([k, a, b]) => `<a class="${s.M === k ? "on" : ""} ${k === "npc" ? "new" : ""}" ${to({ M: k, X: "", Y: "", A: "", I: "", Q: "", E: "" })}>${i(a)}<span>${b}</span>${k === "npc" ? "<em>idea</em>" : ""}</a>`).join("")}</nav>`;
const kinds = () => (s.M !== "interlink" ? "" : `<nav class="kinds" aria-label="Board">${[["boss", "Per Boss"], ["total", "Week Total"], ["season", "Season Ladder"], ["aniimo", "Per Aniimo"]].map(([k, b]) => `<a class="${s.K === k ? "on" : ""}" ${to({ K: k, A: "", I: "", Q: "" })}>${b}</a>`).join("")}</nav>`);
function setPeriod(k) {
  if (k === "week") return { P: s.Z, T: "1" };
  if (k === "all") return { P: "all" };
  return { P: k + (k === "split" ? (seasonOf(s.P) === "1" ? "4" : "5") : seasonOf(s.P)) };
}
const period = () => `<span class="seg per" role="group" aria-label="Period">${[["week", "Week"], ["split", "Split"], ["season", "Season"], ["all", "All"]].map(([k, b]) => `<a class="${kindOf(s.P) === k ? "on" : ""}" ${kindOf(s.P) === k ? 'aria-current="true"' : ""} ${to(kindOf(s.P) === k ? {} : setPeriod(k))}>${b}</a>`).join("")}</span>`;
function stepper() {
  const k = kindOf(s.P), L = k === "week" ? WEEKS : k === "split" ? ["split4", "split5"] : k === "season" ? ["season1", "season2"] : ["all"], x = L.indexOf(s.P);
  const b = (d, ic, word) => { const p = L[x + d]; return p ? `<a class="stp" aria-label="${word}" ${to({ P: p, ...(k === "week" ? { Z: p } : {}) })}>${i(ic)}</a>` : `<span class="stp dim" aria-hidden="true">${i(ic)}</span>`; };
  const note = k === "week" ? (s.P === "5003" ? "this week" : s.P === "5002" ? "last week" : `Season ${W[s.P].s}`) : RANGES[s.P][2];
  return `<span class="week">${k === "all" ? "" : b(-1, "left", "Earlier")}<span class="wk">${i("cal")}<b>${when()}</b><small>${note}</small></span>${k === "all" ? "" : b(1, "right", "Later")}</span>`;
}
const server = () => seg([["", "All"], ["americas", "Americas"], ["europe", "Europe"], ["apac", "Apac"]], s.S, "S", "Server");
const party = () => seg([["", "Any"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]], s.N, "N", "Team size");
const who = () => seg([["teams", i("team") + "Teams"], ["players", i("user") + "Players"]], s.R, "R", "Rows");
const unl = () => `<a class="tog ${s.U ? "on" : ""}" role="switch" aria-checked="${!!s.U}" ${to({ U: s.U ? "" : "1" })}><i></i>Unlinked too</a>`;
const ladder = (only) => SIM() ? "" : `<div class="lad" data-keep="lad" role="group" aria-label="Ladder">${LAD.filter((x) => !only || only.includes(x[0])).map(([k, a, b]) => `<a class="${(only && !only.includes(s.L) ? "score" : s.L) === k ? "on" : ""} ${k === "dps" ? "sep" : ""}" ${s.L === k ? 'aria-current="true"' : ""} ${to({ L: k })}>${a}<span>${b}</span></a>`).join("")}</div>`;
const nf = () => [s.S, s.N, s.U].filter(Boolean).length;
const simBar = () => `<div class="fb wrap">${g("Season", seg(["3", "2", "1"].map((j) => [j, SIMS[j][0]]), s.J, "J", "Season"))}${g("Difficulty", seg(difs(s.J).map((d) => [d, d]), simDif(), "Y", "Difficulty"))}</div>`;
const filters = (o = {}) => SIM() ? simBar() : (PH
  ? `<div class="fb pf">${period()}<div class="l2">${stepper()}<a class="btn ${nf() ? "set" : ""}" ${go({ F: "1" })}>${i("more")}Filters${nf() ? ` · ${nf()}` : ""}</a></div>${o.noRows ? "" : who()}</div>`
  : `<div class="fb">${g("", period() + stepper())}${o.noRows ? "" : g("", who())}${o.two && RANGES[s.P] ? g("Center", twoSeg()) : ""}${g("Server", server())}${g("Team size", party())}${g("", unl())}</div>`);
const head = () => `<div class="bar"><h1>Leaderboards</h1>${modes()}${s.M === "interlink" ? '<span class="vr"></span>' : ""}${kinds()}</div>`;
const crumb = () => `<div class="crumb"><a class="btn" ${go({ A: "" })} data-back>${i("left")}All three ${SIM() ? "trainings" : "bosses"}</a>${SLOTS.map((k) => { const b = boss(k); return `<a class="pick ${k} ${k === s.B ? "on" : ""}" ${to({ B: k })}><span class="face">${b.el ? headPic(b.fin, b.el) : mini(b)}</span><span>${b.range ? SLOT[k] : esc(b.name)}</span></a>`; }).join("")}</div>`;
const ghost = (b) => b.el ? "" : `<div class="ghost" aria-hidden="true">${esc(b.arts[0])}</div>`;
const capOf = (b, L) => `<span class="cap">${b.range || b.el ? "" : `Up to ${stars(b.cap)} · `}${L.length} ${noun(L.length)}</span>`;

// ---- "View all", the same in every design ----
function allView() {
  const b = boss(s.B), L = rows(s.B);
  return filters() + crumb() + `<div class="slim ${s.B} ${sc(b)}" ${scn(b)}>${ghost(b)}${pics(b)}<div><small>${b.el ? "" : `${SLOT[s.B]} boss · `}${when()}</small><h2>${title(b)}</h2>${finLine(b)}${fxs(b)}</div>${capOf(b, L)}${s.B === "center" ? twoSeg() : ""}</div>${ladder()}` + (L.length ? table(L) : empty(s.B));
}
const V_ = {
  a() {
    const one = (k) => { const b = boss(k), L = rows(k); return `<section class="${k}"><div class="stage ${k} ${sc(b)}" ${scn(b)}>${ghost(b)}${pics(b)}<div class="sl"><small>${b.el ? simDif() : SLOT[k]}</small><h2>${title(b)}</h2>${finLine(b)}${fxs(b)}${k === "center" ? twoSeg() : ""}</div>${capOf(b, L)}</div>${L.length ? list(L.slice(0, 5)) + viewAll(k, L) : empty(k)}</section>`; };
    const pick = PH ? `<div class="pics">${SLOTS.map((k) => { const b = boss(k); return `<a class="${k} ${s.B === k ? "on" : ""} ${sc(b)}" ${scn(b)} ${s.B === k ? 'aria-current="true"' : ""} ${to({ B: k })}>${mini(b)}<span>${b.el ? sign(b.el) + b.el : SLOT[k]}</span></a>`; }).join("")}</div>` : "";
    return filters() + ladder() + pick + `<div class="cols">${(PH ? [s.B] : SLOTS).map(one).join("")}</div>`;
  },
  b() {
    const b = boss(s.B), L = rows(s.B);
    const tabs = `<div class="btabs" role="group" aria-label="${SIM() ? "Training" : "Boss"}">${SLOTS.map((k) => { const x = boss(k), on = k === s.B; return `<a class="${k} ${on ? "on" : ""} ${sc(x)}" ${scn(x)} ${on ? 'aria-current="true"' : ""} ${to({ B: k })}>${pics(x)}<span class="bt"><small>${small(x, SLOT[k])}</small><b>${title(x)}</b></span>${on ? `<span class="t3 now">Shown below</span>` : top3(k)}</a>`; }).join("")}</div>`;
    const pc = (e) => `<a class="pk ${tm(e)} r${e.rank}" ${go(vid(e))}>${rk(e.rank)}${crewOf(e)}${fig(e)}</a>`;
    const hero = `<div class="hero ${s.B} ${sc(b)}" ${scn(b)}>${ghost(b)}<div class="hl"><small>${b.el ? "" : `${SLOT[s.B]} boss · `}${when()}</small><h2>${title(b)}</h2>${finLine(b)}${fxs(b)}${s.B === "center" ? twoSeg() : ""}${capOf(b, L)}</div>${pics(b, "ha")}<div class="pod">${L.length ? L.slice(0, 3).map(pc).join("") : empty(s.B)}</div></div>`;
    const rest = L.slice(3, 9);
    return filters() + tabs + hero + ladder() + (L.length ? (rest.length ? table(rest) : "") + viewAll(s.B, L) : "");
  },
  c() {
    const card = (e) => `<a class="rc r${e.rank}" ${go(vid(e))}>${rk(e.rank)}${e.sim ? `<span class="line">${e.sim.team.map(([m, mvp]) => `<img class="${mvp ? "best" : ""}" src="${art(m)}" alt="${esc(m)}" title="${esc(m)}${mvp ? ", MVP" : ""}" loading="lazy">`).join("")}</span><span class="names">${nm(e.sim)}<small>${setup(e.sim)}</small></span>` : s.R === "players" ? `<span class="line four4"><img src="${art(e.z.m)}" alt="${esc(e.z.m)}" loading="lazy">${sup(e.z)}</span><span class="names">${nm(e.z)}<small>${esc(e.z.m)}</small></span>` : t4(e.r, 1)}${e.sim ? "" : where(e.r)}${fig(e)}</a>`;
    return filters() + ladder() + SLOTS.map((k) => { const b = boss(k), L = rows(k); return `<section class="lane ${k}"><div class="lb ${sc(b)}" ${scn(b)}>${ghost(b)}${pics(b)}<div class="lt"><small>${b.el ? simDif() : SLOT[k]}</small><h2>${title(b)}</h2>${finLine(b)}${fxs(b)}${k === "center" ? twoSeg() : ""}${L.length ? viewAll(k, L) : ""}</div></div><div class="tw">${L.length ? `<div class="track" data-keep="t${k}">${L.slice(0, 10).map(card).join("")}<a class="rc more" ${go({ A: "1", B: k })}>View all ${L.length} ${i("right")}</a></div><button class="sl-b p" data-slide="-1" aria-label="Back">${i("left")}</button><button class="sl-b x" data-slide="1" aria-label="More">${i("right")}</button>` : empty(k)}</div></section>`; }).join("");
  },
  d() { return filters({ noRows: 1, two: 1 }) + ladder() + grid(false); },
  e() {
    const b = boss(s.B), L = rows(s.B), T = L.slice(0, 3);
    const pil = (e) => (e ? `<a class="pil r${L.indexOf(e) + 1}" ${go(vid(e))}><span class="crew">${e.sim ? e.sim.team.map(([m, mvp]) => `<img class="${mvp ? "best" : ""}" src="${art(m)}" alt="${esc(m)}">`).join("") : (s.R === "players" ? [e.z] : e.r.z).map((z) => (z.ai ? `<img class="sm" src="${STORE}/ui/position/ai.png" alt="AI">` : `<img src="${art(z.m)}" alt="${s.R === "players" ? esc(z.m) : four(z)}" title="${s.R === "players" ? esc(z.m) : `${esc(z.n)}: ${four(z)}`}">`)).join("")}</span><span class="step">${e.sim ? "" : s.R === "players" ? sup(e.z) : `<span class="t4 low">${e.r.z.map((z) => `<span class="q4" ${z.ai ? "" : `title="${esc(z.n)}: ${four(z)}"`}>${nm(z)}</span>`).join("")}</span>`}${rk(e.rank)}<b class="sc">${show(e.sim ? "clear" : s.L, e.v)}</b>${e.sim ? `<span class="sub">${e.gap ? `<span>+${t(e.gap)}</span>` : '<b class="kill">record</b>'}<span>${day(e.sim.at)}</span></span><span class="names">${nm(e.sim)}</span><small>${setup(e.sim)}</small>` : `${sub(e, s.L)}${s.R === "players" ? `<span class="names">${nm(e.z)}</span>` : ""}${where(e.r)}`}</span></a>` : "<span></span>");
    return (SIM() ? filters() : "") + `${b.el ? `<div class="pst ${s.B} scn" ${scn(b)}>${pics(b)}` : ""}<div class="eh ${s.B}"><div><small>${b.el ? when() : `${SLOT[s.B]} boss`}</small><h2>${title(b)}</h2>${finLine(b)}${fxs(b)}</div>${s.B === "center" ? twoSeg() : ""}${PH || b.el ? "" : period() + stepper()}</div>${ladder()}` + (L.length ? `<div class="podium ${s.B}">${b.el ? "" : `<img class="bg" src="${art(b.arts[0])}" alt="">`}${(PH || NARROW ? T : [T[1], T[0], T[2]]).map(pil).join("")}</div>${b.el ? "</div>" : ""}${list(L.slice(3, 10), "rest")}${viewAll(s.B, L)}` : (b.el ? "</div>" : "") + empty(s.B));
  },
};
// ---- the sheet: players down, the three bosses across. A tap on a column's head sorts by it; the Week Total has the sum as its last column ----
function grid(total) {
  const l = SIM() ? "clear" : total ? (s.L === "stars" ? "stars" : "score") : s.L, dir = l === "clear" ? 1 : -1, P = {}, none = dir > 0 ? 1e12 : -1;
  SLOTS.forEach((k, x) => rows(k, { r: "players", l }).forEach((e) => { const p = (P[e.key] ||= { z: e.z, c: [] }); p.c[x] = e; }));
  const L = Object.values(P); if (!L.length) return empty(s.B);
  const col = total ? (s.Q === "" ? -1 : +s.Q) : s.Q === "" ? 1 : +s.Q, val = (p) => (col < 0 ? p.sum : p.c[col]?.v) ?? none;
  for (const p of L) p.sum = p.c.reduce((a, e) => a + (e?.v || 0), 0);
  L.sort((a, b) => dir * (val(a) - val(b)) || b.sum - a.sum); L.forEach((p, k) => (p.rk = k && val(L[k - 1]) === val(p) ? L[k - 1].rk : k + 1));
  const top = L.filter((p) => val(p) !== none).slice(0, 20), best = [0, 1, 2].map((x) => (dir > 0 ? Math.min : Math.max)(...L.map((p) => p.c[x]?.v ?? none)));
  const B = SLOTS.map(boss), srt = (x) => `${to({ Q: x })} aria-pressed="${String(col) === x || (x === "" && col < 0)}"`, dn = (x) => (col === x ? '<i class="dn1">▾</i>' : "");
  const lead = (T) => T.find((m) => m[1]) || T[0], pic1 = (e) => (e.sim ? `<span class="face ${lead(e.sim.team)[1] ? "mvp" : ""}" title="${lead(e.sim.team)[1] ? "MVP: " : ""}${esc(lead(e.sim.team)[0])}"><img src="${art(lead(e.sim.team)[0], 1)}" alt="${esc(lead(e.sim.team)[0])}"></span>`: face(e.z)), more = SLOTS.map((k, x) => { const n0 = rows(k).length, who = esc(B[x].el || SLOT[k]); return n0 ? `<a class="btn" aria-label="${who}: all ${n0} ${noun(n0)}" ${go({ A: "1", B: k, K: "boss" })}><span>${who}<span class="nph">:</span></span><span>all ${n0}<span class="nph"> ${noun(n0)}</span></span>${i("right")}</a>` : ""; }).join("");
  // a Sim run: its MVP in the ring, the up to four others small, as on Interlink
  const own = (e) => { const T = e.sim?.team, m = T && Math.max(0, T.findIndex((q) => q[1])); return `<span class="own">${pic1(e)}${T ? sup({ t: T.filter((q, k) => k !== m).map((q) => q[0]) }) : sup(e.z)}</span>`; };
  const hint = `<p class="hint">Tap ${SIM() ? "a training" : total ? "a boss or the total" : "a boss"} to sort by it, a number to open its run.${total ? ` Several weeks together: <a class="lk" ${to({ K: "season", Q: "" })}>Season Ladder</a>` : ""}</p>`;
  if (PH) return `${hint}<div class="dh ${total ? "" : "three"}">${B.map((b, x) => `<a class="${b.slot} ${col === x ? "on" : ""} ${sc(b)}" ${scn(b)} ${srt(String(x))}>${mini(b)}<span>${b.el ? sign(b.el) + b.el : SLOT[b.slot]}${col === x ? " ▾" : ""}</span></a>`).join("")}${total ? `<a class="tt ${col < 0 ? "on" : ""}" ${srt("")}>Total${col < 0 ? " ▾" : ""}</a>` : ""}</div><div class="dl">${top.map((p) => `<div class="dr"><div class="dn">${rk(p.rk)}${nm(p.z)}${total ? `<b>${show(l, p.sum)}</b>` : ""}</div><div class="dc">${SLOTS.map((k, x) => { const e = p.c[x]; return e ? `<a class="${k} ${col === x ? "by1" : ""}" ${go(vid(e))}>${own(e)}<b class="${e.v === best[x] ? "top" : ""}">${show(l, e.v)}</b></a>` : `<span class="${k} none">–</span>`; }).join("")}</div></div>`).join("")}</div><div class="more3">${more}</div>`;
  return `${hint}<table class="mx ${total ? "sum" : ""}"><thead><tr><th class="mt">Player</th>${B.map((b, x) => `<th class="${b.slot} ${col === x ? "by1" : ""} ${sc(b)}" ${scn(b)} ${col === x ? `aria-sort="${dir > 0 ? "ascending" : "descending"}"` : ""}><a ${srt(String(x))}>${pics(b)}<span><small>${b.el ? simDif() : SLOT[b.slot]}</small><b>${title(b)}</b>${finLine(b)}</span>${dn(x)}</a></th>`).join("")}${total ? `<th class="tot ${col < 0 ? "by1" : ""}" ${col < 0 ? 'aria-sort="descending"' : ""}><a ${srt("")}><b>Total</b>${dn(-1)}</a></th>` : ""}</tr></thead><tbody>${top.map((p) => `<tr><td>${rk(p.rk)}${nm(p.z)}</td>${SLOTS.map((k, x) => { const e = p.c[x]; return `<td class="${k} ${col === x ? "by1" : ""}">${e ? `<a class="cell" ${go(vid(e))}>${own(e)}<b class="sc ${e.v === best[x] ? "top" : ""}">${show(l, e.v)}</b></a>` : '<span class="none">–</span>'}</td>`; }).join("")}${total ? `<td class="tot ${col < 0 ? "by1" : ""}">${show(l, p.sum)}</td>` : ""}</tr>`).join("")}</tbody></table><div class="more3">${more}</div>`;
}
// ---- Week Total: each player's best on the three bosses of a week, and the sum ----
function totalView() {
  const p = s.P; s.P = RANGES[p] ? s.Z : p;
  try { return (PH ? `<div class="fb pf"><div class="l2">${stepper()}<a class="btn ${nf() ? "set" : ""}" ${go({ F: "1" })}>${i("more")}Filters${nf() ? ` · ${nf()}` : ""}</a></div></div>` : `<div class="fb">${g("", stepper())}${g("Server", server())}${g("", unl())}</div>`) + ladder(["score", "stars"]) + grid(true); } finally { s.P = p; }
}
const railE = () => `<aside class="rail">${modes()}<hr>${kinds()}${SIM() || (s.M === "interlink" && s.K === "boss") ? `<hr><div class="rb">${SLOTS.map((k) => { const x = boss(k); return `<a class="${k} ${k === s.B ? "on" : ""} ${sc(x)}" ${scn(x)} ${k === s.B ? 'aria-current="true"' : ""} ${to({ B: k })}>${pics(x)}<span class="bt"><small>${small(x, SLOT[k])}</small><b>${title(x)}</b></span>${top3(k)}</a>`; }).join("")}</div>${PH || SIM() ? "" : `<hr>${g("Show", who())}${g("Server", server())}${g("Team size", party())}${unl()}`}` : ""}</aside>`;

// ---- Season Ladder ----
function seasonView() {
  const side = s.Q === "" ? "" : s.Q === "center" && s.T === "2" ? "center-2" : s.Q, pts = s.X === "points", G = s.G === "all" && pts ? "2" : s.G, L = (pts ? D.points : D.season)[`${G}|${side}`] || [];
  const bar = `<div class="fb wrap">${g("Season", seg([["2", "Season 2"], ["1", "Season 1"], ...(pts ? [] : [["all", "All"]])], G, "G", "Season"))}${g("Bosses", seg([["", "All"], ["left", "Left"], ["center", "Center"], ["right", "Right"]], s.Q, "Q", "Bosses") + (s.Q === "center" ? `<span class="two">${seg([["1", "1 boss"], ["2", "2 bosses"]], s.T, "T", "One boss or two")}</span>` : ""))}${g("Rank by", seg([["", i("score") + "Total score"], ["points", i("star") + "AniiPoints"]], s.X, "X", "Rank by"))}</div>`;
  const max = Math.max(...L.map((x) => x[1]));
  const line = (x, k) => { const open = s.E === x[0], rn = open ? D.runs.filter((r) => (G === "all" || String(W[r.w]?.s) === G) && (!s.Q || r.s === s.Q) && r.z.some((z) => z.n === x[0])).sort((a, b) => b.sc - a.sc).slice(0, 5) : [];
    return `<div class="sr ${open ? "open" : ""}"><a class="srow" aria-expanded="${open}" ${to({ E: open ? "" : x[0] })}>${rk(k + 1)}<span class="sn">${nm({ n: x[0], c: 1 })}<small>${pts ? `${x[3]} ${x[3] === 1 ? "fight" : "fights"} counted` : `${x[3]} ${x[3] === 1 ? "boss" : "bosses"} in ${x[4]} ${x[4] === 1 ? "week" : "weeks"} · best week ${n(x[5])}`}</small></span>${pts ? `<span class="faces">${x[4].map((m) => `<span class="face" title="${esc(m[0])}: ${n(m[1])}"><img src="${art(m[0], 1)}" alt="${esc(m[0])}"></span>`).join("")}</span>` : `<span class="ss">${stars(x[2])}</span>`}<b class="sc">${pts ? x[1].toLocaleString("en-US") : n(x[1])}</b><i class="mtr" style="width:${(x[1] / max) * 100}%"></i></a>${open ? `<div class="srx"><small>Best runs</small>${rn.length ? rn.map((r) => `<a class="mini" ${go({ V: String(r.id) })}>${faces(r)}<span><b>${esc(r.b2 || r.b)}</b><small>${span(W[r.w]?.a || r.at, W[r.w]?.z || r.at)}</small></span><b class="sc">${n(r.sc)}</b>${i("right")}</a>`).join("") : "<p>No sample runs here.</p>"}</div>` : ""}</div>`; };
  return bar + (L.length ? `<div class="list slist">${L.map(line).join("")}</div>` : `<div class="empty"><b>No two-boss week yet</b><p>Season 2 had one center boss every week so far.</p><a class="btn" ${to({ T: "1" })}>Show 1 boss</a></div>`);
}
// ---- Per Aniimo ----
// every Aniimo ranked: the first three on a podium, the rest a list below; a phone has the list alone
const ranks = (L, of) => { const top = PH ? [] : L.slice(0, 3);
  return (top.length ? `<div class="ag top3">${top.map((x, k) => { const o = of(x); return `<a class="ac r${k + 1}" ${go({ I: x.m })}>${rk(k + 1)}<img src="${art(x.m)}" alt=""><b>${esc(x.m)}</b><span class="sc">${o.v}</span><small>${o.a}</small><small>${o.b}</small></a>`; }).join("")}</div>` : "")
    + `<div class="list">${L.slice(top.length).map((x, k) => { const o = of(x); return `<a class="row" ${go({ I: x.m })}>${rk(k + top.length + 1)}<span class="who mline"><img src="${art(x.m, 1)}" alt=""><span><b>${esc(x.m)}</b><small>${o.a}</small></span></span><span class="fig"><b class="sc">${o.v}</b><small>${o.b}</small></span></a>`; }).join("")}</div>`; };
function aniimoView() {
  const per = D.per[RANGES[s.P]?.[0] || s.P] || {}, sides = s.Q ? [s.Q, ...(s.Q === "center" ? ["center-2"] : [])] : ["left", "center", "center-2", "right"], A = {};
  for (const k of sides) for (const id of per[k] || []) { const r = RUN[id]; for (const z of r.z) if (!z.ai && !z.gap && (s.U || z.c) && (!s.S || r.sv.toLowerCase() === s.S)) { const a = (A[z.m] ||= {}); if (!a[z.n] || a[z.n].v < z.d) a[z.n] = { v: z.d, z, r }; } }
  const bar = `<div class="fb ${PH ? "pf" : ""}">${PH ? period() + `<div class="l2">${stepper()}<a class="btn ${nf() ? "set" : ""}" ${go({ F: "1" })}>${i("more")}Filters${nf() ? ` · ${nf()}` : ""}</a></div>` : g("", period() + stepper())}${g(PH ? "" : "Bosses", seg([["", "All"], ["left", "Left"], ["center", "Center"], ["right", "Right"]], s.Q, "Q", "Bosses"))}${PH ? "" : g("Server", server()) + g("", unl())}</div>`;
  const cards = Object.entries(A).map(([m, a]) => ({ m, L: Object.values(a).sort((x, y) => y.v - x.v) })).sort((x, y) => y.L[0].v - x.L[0].v);
  if (!cards.length) return bar + empty(s.Q || "center");
  if (!s.I) return bar + ranks(cards, (c) => ({ v: n(c.L[0].v), a: `Avg DPS · ${esc(c.L[0].z.n)}`, b: `${c.L.length} ${c.L.length === 1 ? "player" : "players"}` }));
  const c = cards.find((x) => x.m === s.I) || { m: s.I, L: [] };
  return bar + `<div class="slim center an"><a class="btn" ${go({ I: "" })} data-back>${i("left")}All Aniimo</a><span class="pic"><img src="${art(c.m)}" alt=""></span><div><small>Avg DPS as main Aniimo</small><h2>${esc(c.m)}</h2></div><span class="cap">${c.L.length} players</span></div>` + (c.L.length ? `<div class="list">${c.L.map((e, k) => `<a class="row" ${go({ V: String(e.r.id) })}>${rk(k + 1)}<span class="who"><span class="names">${nm(e.z)}</span><span class="wt"><small>With</small>${e.z.t.map((m) => `<span class="face xs" title="${esc(m)}"><img src="${art(m, 1)}" alt="${esc(m)}"></span>`).join("")}</span><small class="whr">${esc(e.r.b2 || e.r.b)} · ${span(W[e.r.w]?.a || e.r.at, W[e.r.w]?.z || e.r.at)}</small></span><span class="fig"><b class="sc">${n(e.v)}</b><span class="sub"><span>${Math.round((e.v / e.r.td) * 100)}% of the team</span>${end(e.r)}</span></span></a>`).join("")}</div>` : `<div class="empty"><b>No ${esc(c.m)} here</b><p>Nobody used it as main in this period.</p></div>`);
}
// ---- Holo-Battle Sim ----
const heads = (L, mvp) => `<span class="faces">${L.map((m) => { const [a, b] = Array.isArray(m) ? m : [m]; return `<span class="face ${b && mvp ? "mvp" : ""}" title="${esc(a)}${b && mvp ? ", MVP" : ""}"><img src="${art(a, 1)}" alt="${esc(a)}"></span>`; }).join("")}</span>`;
// ---- Egg Heist ----
function eggAniimo(G) {
  const L = EGG[G], c = L.find((x) => x.m === s.I), pct = (x) => `${Math.round((x.out / x.all) * 100)}%`, note = `<div class="soon"><em>sample</em><span>The safe extractions with an Aniimo as the main one, and the share of matches got out. All numbers here are made up; design A has the real ones.</span></div>`;
  if (!c) return note + ranks(L, (x) => ({ v: x.out, a: `${x.out} of ${x.all} matches · ${pct(x)}`, b: "safe extractions" }));
  return note + `<div class="slim center an"><a class="btn" ${go({ I: "" })} data-back>${i("left")}All Aniimo</a><span class="pic"><img src="${art(c.m)}" alt=""></span><div><small>Safe extractions as main Aniimo</small><h2>${esc(c.m)}</h2></div><span class="cap">${c.out} of ${c.all} matches got out</span></div><div class="list">${c.P.map((p, k) => `<a class="row" ${go({ V: `a${G}x${L.indexOf(c)}x${k}` })}>${rk(k + 1)}<span class="who"><span class="names">${nm({ n: p.n, c: 1 })}</span><span class="shr"><i style="width:${pct(p)}"></i></span></span><span class="fig"><b class="sc">${p.out}</b><span class="sub"><span>${pct(p)} of ${p.all}</span></span></span></a>`).join("")}</div>`;
}
function eggView() {
  const m = s.X === "match", G = s.Y === "S1" ? "S1" : "S2";
  const L = m ? D.match.filter((x) => x.s === G).sort((a, b) => b.sc - a.sc) : D.egg.filter((x) => x.s === G).sort((a, b) => (b.tier - a.tier) || (b.st || 0) - (a.st || 0) || (b.sc || 0) - (a.sc || 0));
  return `<div class="fb wrap">${g("Board", seg([["", i("score") + "Season rank"], ["match", i("egg") + "Best match"], ["aniimo", "Per Aniimo"]], s.X === "aniimo" ? "aniimo" : m ? "match" : "", "X", "Board", () => ({ I: "" })))}${g("Season", seg([["S2", "Season 2"], ["S1", "Season 1"]], G, "Y", "Season"))}</div>${s.X === "aniimo" ? eggAniimo(G) : `<div class="list">${L.map((x, k) => `<a class="row" ${go({ V: (m ? "m" : "e") + (m ? D.match : D.egg).indexOf(x) })}>${rk(k + 1)}<span class="who"><span class="names">${nm({ n: x.n, c: 1 })}</span><small>${m ? `${esc(x.d)} · ${x.ok ? "Extracted" : "Failed"}` : esc(x.rk)}</small></span><span class="fig"><b class="sc">${m ? n(x.sc) : x.tier === 7 && x.st ? stars(x.st) : n(x.sc)}</b><span class="sub">${m ? `<span>${n(x.df)} defeats</span>${x.t ? `<b class="kill">${t(x.t)}</b>` : ""}` : `<span>${x.tier === 7 && x.st ? "Emperor stars" : "rank points"}</span>`}</span></span></a>`).join("")}</div>`}`;
}
// ---- Pathfinder Challenges ----
function npcView() {
  const note = `<div class="soon"><em>idea</em><span>This board isn't built yet. The nine opponents and their teams are from the game; players and times are made up.</span></div>`, x = D.npc.find((q) => q.n === s.X);
  if (!x) return note + `<div class="lead"><h2>Elite Pathfinder Rematch</h2><p>Time attack: alone, five minutes, the fastest win counts.</p></div><div class="ng">${D.npc.map((q) => { const b = q.r[0]; return `<a class="nc ${q.l === 75 ? "hard" : ""}" ${go({ X: q.n })}><span class="nt"><b>${q.n}</b><span class="lv">Lv ${q.l}</span></span><small>${q.p}${q.fx ? ` · ${q.fx}` : ""}</small><span class="line">${q.team.map((m) => (m ? `<img src="${art(m)}" alt="${m}" loading="lazy">` : "")).join("")}</span><span class="nb">${i("clock")}<b class="kill">${t(b[1])}</b>${esc(b[0])}<small>${q.r.length} players</small></span></a>`; }).join("")}</div>`;
  const k = D.npc.indexOf(x), o = (d) => D.npc[(k + d + 9) % 9];
  return note + `<div class="slim center an np"><a class="btn" ${go({ X: "" })} data-back>${i("left")}All nine</a><span class="line">${x.team.map((m) => (m ? `<img src="${art(m)}" alt="${m}">` : "")).join("")}</span><div><small>Level ${x.l} · ${x.p}</small><h2>${x.n}</h2>${x.fx ? `<span class="cap">Field effect: ${x.fx}</span>` : ""}</div><span class="nav2"><a class="stp" aria-label="${o(-1).n}" ${to({ X: o(-1).n })}>${i("left")}</a><a class="stp" aria-label="${o(1).n}" ${to({ X: o(1).n })}>${i("right")}</a></span></div><div class="list">${x.r.map((q, j) => `<a class="row" ${go({ V: `n${k}x${j}` })}>${rk(j + 1)}<span class="who">${heads(q[2])}<span class="names">${nm({ n: q[0], c: 1 })}</span></span><span class="fig"><b class="sc">${t(q[1])}</b><span class="sub"><span>${t(300 - q[1])} left</span><span>${day(q[3])}</span></span></span></a>`).join("")}</div>`;
}

// ---- the run viewer ----
// the one row at the end of every window: Report left, the small line between, Share right, so the two are never beside each other
const foot = (note = "", w = "run") => `<div class="ft"><a class="btn" ${NO}>${i("flag")}Report</a><small>${note}</small><a class="btn share" ${does(`The link to this ${w} would be copied`)}>${i("share")}Share ${w}</a></div>`;
const madeUp = (x) => `Made-up ${x}${PH ? ",<br>not built yet" : ": this board isn't built yet."}`; // two short lines on the phone
const dl = (L) => `<dl class="facts">${L.filter((x) => x && x[1]).map(([a, b]) => `<div${a === "Gizmos" ? ' class="wd"' : ""}><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>`;
function runView(r) {
  const left = r.k ? 180 - r.t : 0, tab = s.W, Z = r.z, sumD = Z.reduce((a, z) => a + (z.d || 0), 0), tot = (z) => z.x || Math.round((z.d * r.t) / 1000) * 1000, w = W[r.w];
  const names2 = (r.b2 || r.b).split(" + ").map(bare);
  const hl = (z) => { if (!z.h) return ""; const inRow = { "Total Damage Dealt": 1, "Total BREAK Damage": 1, "Most Healing": 1 }[z.h[0]]; return `<small class="hi">${esc(z.h[0])}${z.h[1] && !inRow ? ` · ${n(z.h[1])}` : ""}</small>`; };
  const shot = {
    summary: `<div class="shot"><img class="bg" src="${art(names2[0])}" alt=""><div class="res"><small>${r.k ? "Challenge complete" : "Time's up"}</small><b>${n(r.sc)}</b><span>${stars(r.st)} ${r.k ? t(r.t) : "3:00"}</span></div><div class="four">${Z.map((z) => `<div>${z.ai ? `<img class="sm" src="${STORE}/ui/position/ai.png" alt="">` : `<img src="${art(z.m)}" alt="">`}<b>${z.ai ? "AI" : esc(z.n)}</b><small>${z.h ? esc(z.h[0]) : ""}</small></div>`).join("")}</div></div>`,
    battle: `<div class="shot bd">${[["Damage", (z) => tot(z), 1], ["BREAK", (z) => z.brk], ["Damage taken", (z) => z.tk], ["Healing", (z) => z.hl]].map(([h, f]) => { const mx = Math.max(1, ...Z.map((z) => (z.ai ? 0 : f(z) || 0))); return `<div><small>${h}</small>${Z.map((z) => `<span><em>${z.ai ? "AI" : esc(z.n)}</em><u><i style="width:${z.ai ? 0 : ((f(z) || 0) / mx) * 100}%"></i></u><b>${z.ai ? "–" : n(f(z))}</b></span>`).join("")}</div>`; }).join("")}</div>`,
    party: `<div class="shot pt">${Z.map((z) => `<div><b>${z.ai ? "AI teammate" : esc(z.n)}</b><span class="line">${z.ai ? `<img class="sm" src="${STORE}/ui/position/ai.png" alt="">` : [z.m, ...z.t].map((m, k) => `<img class="${k ? "lil" : ""}" src="${art(m, k)}" alt="${esc(m)}" title="${esc(m)}">`).join("")}</span><small>${z.ai ? "" : `${esc(z.m)}${z.cp ? ` · ${n(z.cp)} CP` : ""}`}</small></div>`).join("")}</div>`,
    comments: `<div class="shot cm"><p><b>${esc(Z.find((z) => !z.ai).n)}</b>Swapped to the second Aniimo right before the BREAK, that saved about ten seconds.</p><p><b>Fenpop</b>How do you keep the buff up that long?</p><div class="cw"><a class="btn" ${NO}>Write a comment</a><small>Sample comments</small></div></div>`,
  }[tab];
  const tr = Z.map((z) => `<div class="vr1 ${z.ai ? "isai" : ""}"><div class="vp">${face(z)}<span>${z.ai ? "<b>AI teammate</b>" : nm(z)}${hl(z)}</span></div>${z.ai ? "" : `<div class="vm"><small>Main</small><b>${esc(z.m)}</b><em>Lv 70${z.cp ? ` · ${n(z.cp)} CP` : ""}</em></div><div class="vw"><small>With</small><span class="faces">${z.t.map((m) => `<span class="face xs" title="${esc(m)}"><img src="${art(m, 1)}" alt="${esc(m)}"></span>`).join("")}</span></div>`}<div class="vd"><small>Avg DPS</small><b>${z.gap ? "–" : n(z.d)}</b>${z.gap ? "" : `<em>${Math.round((z.d / sumD) * 100)}%</em>`}<u><i style="width:${(z.d / Math.max(1, ...Z.map((q) => q.d || 0))) * 100}%"></i></u></div><div><small>Total damage</small><b>${z.gap && !z.x ? "–" : `${z.x ? "" : "≈ "}${n(tot(z))}`}</b></div>${z.ai ? "" : `<div><small>BREAK</small><b>${n(z.brk)}</b></div><div><small>Damage taken</small><b>${n(z.tk)}</b></div><div><small>Healing</small><b>${n(z.hl)}</b></div>`}</div>`).join("");
  return `<div class="dh1 ${r.s}"><span class="pic"><img src="${art(names2[0])}" alt=""></span><div><small>Interlink · ${w ? span(w.a, w.z) : day(r.at)}</small><h2>${esc(r.b2 || r.b)}</h2><p>Lv 60 · ${stars(r.st)} · <b class="gold">${n(r.sc)}</b> · ${r.k ? `<b class="kill">${r.t} s</b> · ${left} s left` : '<b class="late">time ran out</b>'}</p></div></div>
  <nav class="vt" aria-label="Pictures">${[["summary", "Summary"], ["battle", "Battle Data"], ["party", "Party"], ["comments", "Comments"]].map(([k, b]) => `<a class="${tab === k ? "on" : ""}" ${to({ W: k })}>${b}</a>`).join("")}</nav>${shot}${tab === "comments" ? "" : `<p class="cap2">Drawn here; on the site this is the player's own picture of the game.</p>`}
  <h3>Team</h3><div class="vtb">${tr}</div>
  <h3>The fight</h3>${dl([["Team avg DPS", n(r.td)], ["Time left", r.k ? `${left} s` : "none"], ["Buffs", r.bf?.length ? r.bf.map((b) => `<span class="chip">${esc(b)}</span>`).join("") : ""], ["Breaks", (r.br || []).map(([a, b]) => `${a ? `${esc(a)}: ` : ""}<b>${b}</b>`).join(" · ")]])}
  ${r.bt ? `<div class="bts">${r.bt.map(([a, sec, dmg]) => `<div><img src="${art(bare(a), 1)}" alt=""><span><b>${esc(a)}</b><small>≈ ${sec} s · ≈ ${n(dmg)} damage</small></span></div>`).join("")}</div>` : ""}
  ${r.sk ? `<h3>Skill uses <small>${esc(r.sk[0])}</small></h3><div class="sk">${r.sk.slice(1).map(([a, b]) => `<span><span class="face xs"><img src="${art(a, 1)}" alt=""></span>${esc(a)} <b>${b}×</b></span>`).join("")}</div>` : ""}
  ${foot(`Verified${PH ? "<br>" : " · "}submitted ${day(r.at)}`)}`;
}
function detail(v) {
  if (/^\d+$/.test(v)) return RUN[v] ? runView(RUN[v]) : "<p>This run isn't in the mock-up.</p>";
  if (/^aS\dx/.test(v)) { const [G, a, b] = v.slice(1).split("x"), q = EGG[G]?.[a], p = q?.P[b]; if (p) return `<div class="dh1 center"><span class="pic"><img src="${art(q.m)}" alt=""></span><div><small>Egg Heist per Aniimo · idea</small><h2>${esc(p.n)} with ${esc(q.m)}</h2><p><b class="gold">${p.out}</b> safe extractions</p></div></div>` + dl([["Matches", n(p.all)], ["Got out", `${Math.round((p.out / p.all) * 100)}%`], ["Best loot", n(p.loot)], ["Season", G]]) + foot(madeUp("numbers"), "rank"); }
  const c = v[0], x = c === "n" ? null : (c === "s" ? D.sim : c === "m" ? D.match : D.egg)[+v.slice(1)];
  const hd = (a, b, p, m) => `<div class="dh1 center">${m ? `<span class="pic"><img src="${art(m)}" alt=""></span>` : ""}<div><small>${a}</small><h2>${esc(b)}</h2><p>${p}</p></div></div>`;
  const pt = (L) => `<div class="shot pt">${L.map((m) => `<div><span class="line"><img src="${art(m[0])}" alt=""></span><b>${esc(m[0])}</b><small>${m[1] ? "MVP" : ""}</small></div>`).join("")}</div>`;
  if (c === "n") { const [a, b] = v.slice(1).split("x").map(Number), q = D.npc[a], e = q.r[b]; return hd("Pathfinder Challenges · sample", `${e[0]} against ${q.n}`, `<b class="kill">${t(e[1])}</b> · ${t(300 - e[1])} left on the clock`, e[2][0]) + pt(e[2].map((m) => [m])) + dl([["Opponent", `${q.n}, level ${q.l}`], ["Their team", q.team.filter(Boolean).join(", ")], ["Place", q.p], ["Field effect", q.fx], ["Date", day(e[3])]]) + foot(madeUp("run")); }
  if (c === "s") { const b = { el: x.q, fin: finOf(x.q, x.d), name: simName(x.s, x.q, x.d) }; return `<div class="sh scn" style="--c:${EL[x.q]};${scn(b).slice(7)}>${pics(b)}<div class="dh1"><div><small>Holo-Battle Sim · ${SIMS[x.s][0]} · ${x.d}</small><h2>${title(b)}</h2>${finLine(b)}<p>${esc(x.n)} · <b class="kill">${t(x.t)}</b></p></div></div></div>` + (x.team.length ? pt(x.team) : "") + dl([["Style", x.st], ["Core", x.core], ["Transformation", x.tr], ["Gizmos", x.g.map(([a, b]) => `<span class="chip">${esc(a)} ${b || ""}</span>`).join("")], ["MVP's share", x.mvp ? `${x.mvp.damage ?? "–"}% damage` : ""], ["Date", day(x.at)]]) + foot(); }
  if (c === "m") return hd("Egg Heist · best match", x.n, `<b class="gold">${n(x.sc)}</b> loot`) + dl([["Difficulty", x.d], ["Outcome", x.ok ? "Extracted" : "Failed"], ["Time", x.t ? t(x.t) : ""], ["Total defeats", n(x.df)], ["Season", x.s], ["Date", day(x.at)]]) + foot();
  return hd("Egg Heist · season rank", x.n, esc(x.rk)) + dl([["Rank points", x.tier === 7 ? "MAX" : n(x.sc)], ["Emperor stars", x.st ? n(x.st) : ""], ["Season", x.s], ["Updated", day(x.at)]]) + foot("", "rank");
}
const effect = (f) => { const k = SLOTS.find((q) => f.slice(1).startsWith(q)), x = k && boss(k).fx?.[+f.slice(1 + k.length)]; return x ? `<h2>${esc(x[1])}</h2><p class="fxt"><img src="${STORE}/ui/bossrush/${D.fxart[x[1].replace(/[^A-Za-z]/g, "")]}.webp" alt=""><span><small>${x[0] === "effect" ? "Effect" : "Arena mechanic"} · ${esc(boss(k).name)}</small>${esc(x[2] || "Its text isn't in this mock-up.")}</span></p><div class="sbtn"><a class="btn go" data-close href="#">Close</a></div>` : ""; };
const sheet = () => s.F[0] === "x" ? effect(s.F) : `<h2>Filters</h2>${s.K === "boss" ? g("Show", who()) : ""}${g("Server", server())}${s.K === "boss" ? g("Team size", party()) : ""}${g("Players without a site account", unl())}<div class="sbtn">${nf() ? `<a class="btn" ${to({ S: "", N: "", U: "" })}>Clear</a>` : ""}<a class="btn go" data-close href="#">Show the board</a></div>`;

// ---- the design switch ----
const DES = [["a", "Three stages", "three boards side by side"], ["b", "Main stage", "one boss large, the best three on it"], ["c", "Lanes", "runs as cards you slide"], ["d", "Score sheet", "players down, bosses across"], ["e", "Podium", "boards in a side bar, the top three on steps"]];
let swOpen = false;
const sw = () => parent !== window ? "" : `<button class="swb" aria-expanded="${swOpen}" aria-label="Choose a design">${i("brush")}<b>${s.D.toUpperCase()}</b></button>${swOpen ? `<div class="swp"><b>Design</b>${DES.map(([k, a, b]) => `<a class="${s.D === k ? "on" : ""}" ${to({ D: k, F: "", V: "" })}><b>${k.toUpperCase()}</b><span>${a}<small>${b}</small></span></a>`).join("")}<small>The designs differ on Interlink, Per Boss. Players and scores are made up.</small></div>` : ""}`;

// ---- drawing and moving ----
const toastEl = $("#toast"), pos = new Map();
let from = ""; // the link that opened the window: the keyboard goes back to it when the window closes
function body() {
  if (SIM()) return s.A ? allView() : V_[s.D](); if (s.M === "egg") return eggView(); if (s.M === "npc") return npcView();
  if (s.K === "total") return totalView(); if (s.K === "season") return seasonView(); if (s.K === "aniimo") return aniimoView();
  return s.A ? allView() : V_[s.D]();
}
function draw() {
  WIDE = innerWidth; PH = WIDE < 760; LIST = WIDE < 1240; NARROW = s.D === "e" && WIDE < 1240;
  document.body.className = `v-${s.D} ${SIM() || (s.M === "interlink" && s.K === "boss") ? "" : "thin"} ${SIM() ? "sim" : ""} ${s.A ? "all" : ""} ${PH ? "ph" : ""} ${LIST ? "lst" : ""}`;
  if (SIM()) SIMS[s.J][1].forEach((e, k) => document.body.style.setProperty(`--c${k}`, EL[e]));
  if (SIM()) for (const e of SIMS[s.J][1]) for (const k of FIN[e].slice(1)) ahead(posterUrl(k));
  const keep = {}; document.querySelectorAll("[data-keep]").forEach((e) => (keep[e.dataset.keep] = e.scrollLeft));
  let f = document.activeElement?.getAttribute?.("href");
  const E = s.D === "e";
  $("#app").innerHTML = `<p class="mockbar"><b>Mock-up</b> Players, teams and scores are made up.</p>` + `<div class="page">${E ? `${PH ? '<div class="bar"><h1>Leaderboards</h1></div>' : ""}<div class="split">${railE()}<main>${s.M === "interlink" && s.K === "boss" && PH && !s.A ? filters() : ""}${body()}</main></div>` : head() + `<main>${body()}</main>`}<p class="foot">Mock-up: nothing here is a real rank.</p></div>`;
  document.querySelectorAll("[data-keep]").forEach((e) => (e.scrollLeft = keep[e.dataset.keep] || 0));
  document.querySelectorAll(".lad").forEach((e) => { const o = e.querySelector(".on"); if (o && (o.offsetLeft + o.offsetWidth > e.scrollLeft + e.clientWidth || o.offsetLeft < e.scrollLeft)) e.scrollLeft = o.offsetLeft - 40; });
  document.querySelectorAll(".track").forEach((e) => { const f = () => { const b = e.parentNode.querySelectorAll(".sl-b"); b[0].classList.toggle("off", e.scrollLeft < 8); b[1].classList.toggle("off", e.scrollLeft + e.clientWidth > e.scrollWidth - 8); }; e.addEventListener("scroll", f, { passive: true }); f(); });
  $("#switch").innerHTML = sw();
  const d = $("#dlg"), html = s.V ? detail(s.V) : s.F ? sheet() : "", st = d.scrollTop;
  document.body.append(toastEl);
  if (html) { d.className = s.V ? "run" : "flt"; d.innerHTML = `<button class="cls" data-close aria-label="Close">${i("x")}</button><span class="mk">Mock-up</span><div class="din">${html}</div>`; if (!d.open) { from = f; d.showModal(); d.scrollTop = 0; } else d.scrollTop = st; } else if (d.open) { d.close(); f = from; }
  document.documentElement.style.overflow = html ? "hidden" : "";
  if (f && f !== "#") { const e = [...document.querySelectorAll("a[href]")].find((a) => a.getAttribute("href") === f); e?.focus({ preventScroll: true }); }
}
// both bosses of each training are fetched with the board, so another difficulty shows its boss at once
const got = {}; function ahead(u) { if (!got[u]) (got[u] = new Image()).src = u; }
// a boss that doesn't load: the element's sign takes its place; when that is missing too, nothing is drawn instead of a broken picture
document.addEventListener("error", (ev) => { const e = ev.target; if (e.tagName !== "IMG") return; if (!e.dataset.el) { if (e.closest(".simb,.es,.sim .pick,.sim .pics,.sim .dh")) e.style.visibility = "hidden"; return; }
  lost.add(e.src); const el = e.dataset.el; delete e.dataset.el; e.removeAttribute("style"); e.removeAttribute("title"); e.className = ""; e.alt = ""; e.src = elPic(el); e.closest(".simb")?.classList.add("emb"); }, true);
const same = (a, b) => a.A === b.A && a.M === b.M && a.K === b.K && a.I === b.I && (a.M !== "npc" || a.X === b.X);
function apply(h, push) {
  const o = dec(h), old = s; pos.set(enc({ ...s, V: "", F: "" }), scrollY);
  try { push ? history.pushState({ n: (history.state?.n || 0) + 1 }, "", h) : history.replaceState(history.state, "", h); } catch { try { location.hash = h; } catch { /* the state still changes, only the address stays */ } }
  s = o; draw(); tell(); if (!same(old, s)) scrollTo(0, 0);
}
function back(fallback) { if (history.state?.n > 0) history.back(); else apply(enc({ ...s, ...fallback }), false); }
function sync() { const h = location.hash; if (h === enc(s)) return; const old = s; s = dec(h); draw(); tell(); if (!same(old, s)) scrollTo(0, pos.get(enc({ ...s, V: "", F: "" })) || 0); }
addEventListener("popstate", sync); addEventListener("hashchange", sync);
let tt; const toast = (x, at) => { const e = toastEl, ft = at?.closest(".ft"); ($("#dlg").open ? $("#dlg") : document.body).append(e); e.textContent = x; e.style.bottom = ft ? `${innerHeight - ft.getBoundingClientRect().top + 8}px` : ""; e.className = "on"; clearTimeout(tt); tt = setTimeout(() => (e.className = ""), 2200); };
document.addEventListener("click", (ev) => {
  const a = ev.target.closest("a,button,[data-open]"), d = $("#dlg");
  if (swOpen && !ev.target.closest("#switch")) { swOpen = false; $("#switch").innerHTML = sw(); }
  if (ev.target === d) return back({ V: "", F: "" });
  if (!a) return;
  if (a.dataset.open) return apply(enc({ ...s, V: a.dataset.open }), true);
  if (a.classList.contains("swb")) { swOpen = !swOpen; $("#switch").innerHTML = sw(); return; }
  if (a.dataset.slide) { const tr = a.parentNode.querySelector(".track"); tr.scrollBy({ left: a.dataset.slide * tr.clientWidth * 0.8, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); return; }
  if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
  ev.preventDefault();
  if ("no" in a.dataset) return toast(a.dataset.no || "Not in this mock-up", a);
  if ("close" in a.dataset) return back({ V: "", F: "" });
  if ("back" in a.dataset) return back(dec(a.getAttribute("href")));
  const h = a.getAttribute("href"); if (h) { if (a.closest("#switch")) swOpen = false; apply(h, "push" in a.dataset); if (a.closest("#switch")) scrollTo(0, 0); }
});
$("#dlg").addEventListener("cancel", (e) => { e.preventDefault(); back({ V: "", F: "" }); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && swOpen) { swOpen = false; $("#switch").innerHTML = sw(); } });
// the page around the frame hears which design is open
let told = ""; function tell() { if (told !== s.D) { told = s.D; if (parent !== window) parent.postMessage({ mockup: "leaderboards", design: s.D.toUpperCase() }, "*"); } }
let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (innerWidth !== WIDE) draw(); }, 120); });
if (/^#(m(-|$)|[A-Ea-e]$)/.test(location.hash)) s = dec(location.hash);
draw(); tell();
