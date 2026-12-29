"use strict";
// AniiLogs Leaderboards, clickable mock-up for the public: made-up players and numbers, pictures from the site's own
// content store. Runs in a sandboxed frame: no storage, no requests of its own. Every control is a link to the next state; the state lives in the address (#...).
const DEF = { D: "b", M: "interlink", K: "boss", B: "center", L: "score", R: "teams", P: "5002", T: "1", S: "", N: "", A: "", U: "", I: "", V: "", X: "", Y: "", G: "2", W: "summary", F: "", Z: "5002", E: "", Q: "" };
let s = { ...DEF };
const enc = (o) => { const h = enc0(o); return /^#m(-D[a-e])?$/.test(h) ? "#" + o.D.toUpperCase() : h; };      // #A to #E: a design as it opens
const enc0 = (o) => "#m" + Object.keys(DEF).filter((k) => o[k] !== DEF[k]).map((k) => "-" + k + o[k]).join("");
const dec = (h) => { const o = { ...DEF }; if (/^#[A-Ea-e]$/.test(h)) return { ...o, D: h[1].toLowerCase() }; for (const x of h.replace(/^#/, "").split("-").slice(1)) if (x[0] in DEF) o[x[0]] = x.slice(1); return o; };
const to = (p) => `href="${enc({ ...s, ...p })}"`;
const go = (p) => `${to(p)} data-push`;
const NO = 'href="#" data-no';
const $ = (q) => document.querySelector(q);
const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const n = (x) => (x == null ? "–" : Math.round(x).toLocaleString("en-US"));
const t = (x) => (x == null ? "–" : `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, "0")}`);
const day = (x) => new Date(x * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const span = (a, z) => { const p = day(a), q = day(z); return p.split(" ")[0] === q.split(" ")[0] ? `${p} – ${q.split(" ")[1]}` : `${p} – ${q}`; };

const SVG = { score: '<path d="M7 4h10v4a5 5 0 0 1-10 0zM7 5H3a4 4 0 0 0 4 5M17 5h4a4 4 0 0 1-4 5M12 13v4M8 20h8M10 17h4"/>', star: '<path d="m12 3 2.7 5.800 6.300.700-4.700 4.300 1.300 6.200L12 16.800 6.400 20l1.300-6.200L3 9.500l6.300-.700z" fill="currentColor"/>', clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>', team: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2 20c0-4 3-6 6-6s6 2 6 6M14 14c4-1 8 1 8 6"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 4-7 8-7s8 2 8 7"/>', more: '<path d="M4 7h16M7 12h10M10 17h4"/>', cube: '<path d="m12 3 8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>', egg: '<path d="M12 3c4 0 7 6 7 10a7 7 0 0 1-14 0c0-4 3-10 7-10z"/>', link2: '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="m9 11 6-4M9 13l6 4"/>', flag: '<path d="M5 21V4M5 5h13l-3 4 3 4H5"/>', cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>', map: '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>', book: '<path d="M5 4h14v16H7a2 2 0 0 1-2-2z"/>', bars: '<path d="M4 7h16M4 12h16M4 17h16"/>', check: '<path d="m5 12 5 5 9-10"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>', left: '<path d="m15 5-7 7 7 7"/>', right: '<path d="m9 5 7 7-7 7"/>', brush: '<path d="M4 20c4 0 5-2 5-4l9-11 2 2-10 10c-1 0-2 3-6 3z"/>' };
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
let WIDE = innerWidth, PH = false, LIST = false;

// ---- the runs of a boss, on a ladder ----
function rows(slot, o = {}) {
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
  if (RANGES[s.P]) { const two = slot === "center" && s.T === "2", e = rows(slot, { r: "teams" })[0]; const nm = e ? (two && e.r.b2) || e.r.b : ""; return { name: `${SLOT[slot]} bosses`, arts: nm ? nm.split(" + ").map(bare) : ["Stashix"], slot, range: 1, two, top: e }; }
  const w = W[s.P], two = D.runs.find((r) => r.w === s.P && r.s === slot && r.b2)?.b2, name = two || w.b[SLOTS.indexOf(slot)];
  return { name, arts: name.split(" + ").map(bare), slot, fx: D.fx[`${s.P}|${slot}`] || [], cap: slot === "center" ? 40 : 20 };
}
const when = () => (RANGES[s.P] ? RANGES[s.P][1] : span(W[s.P].a, W[s.P].z));
const noun = (k) => (s.R === "players" ? (k === 1 ? "player" : "players") : k === 1 ? "team" : "teams");

// ---- small parts ----
const face = (z) => (z.ai ? `<span class="face seat"><img src="${STORE}/ui/position/ai.png" alt="AI teammate"></span>` : `<span class="face" title="${esc(z.n)}: ${esc(z.m)}"><img src="${art(z.m, 1)}" alt="${esc(z.m)}" loading="lazy"></span>`);
const faces = (r) => `<span class="faces">${r.z.map(face).join("")}</span>`;
const nm = (z) => (z.ai ? `<span class="nm un">AI</span>` : `<span class="nm ${z.c ? "" : "un"}">${esc(z.n)}${z.c ? '<i class="ck" title="Linked player">✓</i>' : ""}</span>`);
const names = (r) => `<span class="names">${r.z.map(nm).join("")}</span>`;
const stars = (x) => `<span class="st">${i("star")}${x}</span>`;
const end = (r) => (r.k ? `<b class="kill">${t(r.t)}</b>` : `<b class="late">Timed out</b>`);
const rk = (k) => `<span class="rk r${k}">${k}</span>`;
const fxs = (b) => (b.fx?.length ? `<div class="fxs">${b.fx.map(([k, a, d]) => `<span class="fx" title="${esc(d)}"><img src="${STORE}/ui/bossrush/${D.fxart[a.replace(/[^A-Za-z]/g, "")]}.webp" alt="">${esc(a)}</span>`).join("")}</div>` : "");
const pics = (b, c = "") => `<span class="pic ${b.arts.length > 1 ? "duo" : ""} ${c}">${b.arts.map((a) => `<img src="${art(a)}" alt="${esc(a)}">`).join("")}</span>`;
const seg = (items, cur, key, label, extra) => `<span class="seg" role="group" aria-label="${label}">${items.map(([v, h]) => `<a class="${v === cur ? "on" : ""}" ${v === cur ? 'aria-current="true"' : ""} ${to({ [key]: v, ...(extra ? extra(v) : {}) })}>${h}</a>`).join("")}</span>`;
const g = (l, x) => `<span class="g">${l ? `<small>${l}</small>` : ""}${x}</span>`;
const twoSeg = () => (RANGES[s.P] ? `<span class="two">${seg([["1", "1 boss"], ["2", "2 bosses"]], s.T, "T", "Center: one boss or two")}</span>` : "");
const where = (r) => (RANGES[s.P] || s.K !== "boss" ? `<small class="whr">${esc(r.b2 || r.b)} · ${span(W[r.w]?.a || r.at, W[r.w]?.z || r.at)}</small>` : "");
const sub = (e, l) => `<span class="sub">${l !== "score" ? `<span>${n(e.r.sc)}</span>` : ""}${l !== "stars" ? stars(e.r.st) : ""}${l !== "clear" ? end(e.r) : ""}</span>`;
const fig = (e, l = s.L) => `<span class="fig"><b class="sc">${l === "stars" ? stars(e.v) : show(l, e.v)}</b>${sub(e, l)}</span>`;
const row = (e) => (s.R === "players"
  ? `<a class="row" ${go({ V: String(e.r.id) })}>${rk(e.rank)}<span class="who solo">${face(e.z)}<span>${nm(e.z)}<small>${esc(e.z.m)}</small>${where(e.r)}</span></span>${fig(e)}</a>`
  : `<a class="row" ${go({ V: String(e.r.id) })}>${rk(e.rank)}<span class="who">${faces(e.r)}${names(e.r)}${e.z ? `<small class="by">${ladName(s.L)} by ${esc(e.z.n)}</small>` : ""}${where(e.r)}</span>${fig(e)}</a>`);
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
  if (LIST || (WIDE < (s.D === "e" ? 1700 : 1340))) return list(L);      // design E has less room beside its rail
  const cell = (z, l) => `<td class="n ${s.L === l ? "hot" : ""}">${z.ai ? "–" : n(z[SEAT[l]])}</td>`;
  const tail = (r, k) => `<td rowspan="${k}" class="n big ${s.L === "score" ? "hot" : ""}">${n(r.sc)}</td><td rowspan="${k}" class="n">${stars(r.st)}</td><td rowspan="${k}" class="n">${end(r)}</td><td rowspan="${k}" class="n">${n(r.td)}</td><td rowspan="${k}">${where(r) || `<small>${day(r.at)}</small>`}</td><td rowspan="${k}"><a class="btn sm" ${go({ V: String(r.id) })}>View run</a></td>`;
  const body = L.map((e) => (s.R === "players"
    ? `<tbody class="p${e.rank}" data-open="${e.r.id}"><tr><td>${rk(e.rank)}</td><td class="pl">${face(e.z)}${nm(e.z)}<small>${esc(e.z.m)}</small></td>${HEADS.map(([l]) => cell(e.z, l)).join("")}${tail(e.r, 1)}</tr></tbody>`
    : `<tbody class="p${e.rank}" data-open="${e.r.id}">${e.r.z.map((z, k) => `<tr>${k ? "" : `<td rowspan="4">${rk(e.rank)}</td>`}<td class="pl">${face(z)}${nm(z)}<small>${z.ai ? "" : esc(z.m)}</small></td>${HEADS.map(([l]) => cell(z, l)).join("")}${k ? "" : tail(e.r, 4)}</tr>`).join("")}</tbody>`)).join("");
  return `<table class="tb"><thead><tr><th>#</th><th>${s.R === "players" ? "Player" : "Team"}</th>${HEADS.map(th).join("")}${TAIL.map(th).join("")}<th>${RANGES[s.P] ? "Boss" : "Submitted"}</th><th></th></tr></thead>${body}</table>`;
}
const viewAll = (slot, L) => `<a class="va" ${go({ A: "1", B: slot })}>View all ${L.length} ${noun(L.length)} ${i("right")}</a>`;

// ---- header, tabs and filters ----
const MODES = [["interlink", "link2", "Interlink"], ["sim", "cube", "Holo-Battle Sim"], ["egg", "egg", "Egg Heist"], ["npc", "flag", "Pathfinder Challenges"]];
const modes = () => `<nav class="modes" aria-label="Game mode">${MODES.map(([k, a, b]) => `<a class="${s.M === k ? "on" : ""} ${k === "npc" ? "new" : ""}" ${to({ M: k, X: "", Y: "", A: "", I: "", Q: "" })}>${i(a)}<span>${b}</span>${k === "npc" ? "<em>idea</em>" : ""}</a>`).join("")}</nav>`;
const kinds = () => (s.M !== "interlink" ? "" : `<nav class="kinds" aria-label="Board">${[["boss", "Per Boss"], ["season", "Season Ladder"], ["aniimo", "Per Aniimo"]].map(([k, b]) => `<a class="${s.K === k ? "on" : ""}" ${to({ K: k, A: "", I: "", Q: "" })}>${b}</a>`).join("")}</nav>`);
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
const ladder = () => `<div class="lad" data-keep="lad" role="group" aria-label="Ladder">${LAD.map(([k, a, b]) => `<a class="${s.L === k ? "on" : ""} ${k === "dps" ? "sep" : ""}" ${s.L === k ? 'aria-current="true"' : ""} ${to({ L: k })}>${a}<span>${b}</span></a>`).join("")}</div>`;
const nf = () => [s.S, s.N, s.U].filter(Boolean).length;
const filters = (o = {}) => (PH
  ? `<div class="fb pf">${period()}<div class="l2">${stepper()}<a class="btn ${nf() ? "set" : ""}" ${go({ F: "1" })}>${i("more")}Filters${nf() ? ` · ${nf()}` : ""}</a></div>${o.noRows ? "" : who()}</div>`
  : `<div class="fb">${g("", period() + stepper())}${o.noRows ? "" : g("", who())}${g("Server", server())}${g("Team size", party())}${g("", unl())}</div>`);
const head = () => `<div class="bar"><h1>Leaderboards</h1>${modes()}${s.M === "interlink" ? '<span class="vr"></span>' : ""}${kinds()}</div>`;
const crumb = () => `<div class="crumb"><a class="btn" ${go({ A: "" })} data-back>${i("left")}All three bosses</a>${SLOTS.map((k) => { const b = boss(k); return `<a class="pick ${k} ${k === s.B ? "on" : ""}" ${to({ B: k })}><span class="face"><img src="${art(b.arts[0], 1)}" alt=""></span><span>${b.range ? SLOT[k] : esc(b.name)}</span></a>`; }).join("")}</div>`;
const ghost = (b) => `<div class="ghost" aria-hidden="true">${esc(b.arts[0])}</div>`;
const capOf = (b, L) => `<span class="cap">${b.range ? "" : `Up to ${stars(b.cap)} · `}${L.length} ${noun(L.length)}</span>`;

// ---- "View all", the same in every design ----
function allView() {
  const b = boss(s.B), L = rows(s.B);
  return filters() + crumb() + `<div class="slim ${s.B}">${ghost(b)}${pics(b)}<div><small>${SLOT[s.B]} boss · ${when()}</small><h2>${esc(b.name)}</h2>${fxs(b)}</div>${capOf(b, L)}${s.B === "center" ? twoSeg() : ""}</div>${ladder()}` + (L.length ? table(L) : empty(s.B));
}
const V_ = {
  a() {
    const one = (k) => { const b = boss(k), L = rows(k); return `<section class="${k}"><div class="stage ${k}">${ghost(b)}${pics(b)}<div class="sl"><small>${SLOT[k]}</small><h2>${esc(b.name)}</h2>${fxs(b)}${k === "center" ? twoSeg() : ""}</div>${capOf(b, L)}</div>${L.length ? list(L.slice(0, 5)) + viewAll(k, L) : empty(k)}</section>`; };
    const pick = PH ? `<div class="pics">${SLOTS.map((k) => `<a class="${k} ${s.B === k ? "on" : ""}" ${to({ B: k })}><img src="${art(boss(k).arts[0], 1)}" alt=""><span>${SLOT[k]}</span></a>`).join("")}</div>` : "";
    return filters() + ladder() + pick + `<div class="cols">${(PH ? [s.B] : SLOTS).map(one).join("")}</div>`;
  },
  b() {
    const b = boss(s.B), L = rows(s.B);
    const tabs = `<div class="btabs" role="group" aria-label="Boss">${SLOTS.map((k) => { const x = boss(k), e = rows(k)[0]; return `<a class="${k} ${k === s.B ? "on" : ""}" ${k === s.B ? 'aria-current="true"' : ""} ${to({ B: k })}>${pics(x)}<span class="bt"><small>${SLOT[k]}</small><b>${esc(x.name)}</b>${e ? `<span class="best">${icoOf(s.L)}${show(s.L, e.v)}<em>${e.z ? esc(e.z.n) : e.r.z.filter((z) => !z.ai).map((z) => esc(z.n)).join(", ")}</em></span>` : '<span class="best">no runs yet</span>'}</span></a>`; }).join("")}</div>`;
    const pc = (e) => `<a class="pc r${e.rank}" ${go({ V: String(e.r.id) })}>${rk(e.rank)}${s.R === "players" ? `<span class="faces">${face(e.z)}</span><span class="names">${nm(e.z)}<small>${esc(e.z.m)}</small>${where(e.r)}</span>` : `${faces(e.r)}<span class="names">${e.r.z.map(nm).join("")}${e.z ? `<small class="by">${ladName(s.L)} by ${esc(e.z.n)}</small>` : ""}${where(e.r)}</span>`}${fig(e)}</a>`;
    const eff = b.fx?.find((x) => x[0] === "effect");
    const hero = `<div class="hero ${s.B}">${ghost(b)}<div class="hl"><small>${SLOT[s.B]} boss · ${when()}</small><h2>${esc(b.name)}</h2>${fxs(b)}${b.range ? `<p>The best run of every ${s.R === "players" ? "player" : "team"}, over ${esc(RANGES[s.P][1])}.</p>` : eff ? `<p>${esc(eff[2])}</p>` : ""}${s.B === "center" ? twoSeg() : ""}${capOf(b, L)}</div>${pics(b, "ha")}<div class="pod">${L.length ? L.slice(0, 3).map(pc).join("") : empty(s.B)}</div></div>`;
    const rest = LIST ? L.slice(3, 10) : L.slice(0, 8);
    return filters() + tabs + hero + ladder() + (L.length ? table(rest) + viewAll(s.B, L) : "");
  },
  c() {
    const card = (e) => `<a class="rc r${e.rank}" ${go({ V: String(e.r.id) })}>${rk(e.rank)}<span class="line">${(s.R === "players" ? [e.z] : e.r.z).map((z) => (z.ai ? `<img class="sm" src="${STORE}/ui/position/ai.png" alt="AI">` : `<img src="${art(z.m)}" alt="${esc(z.m)}" loading="lazy">`)).join("")}</span>${s.R === "players" ? `<span class="names">${nm(e.z)}<small>${esc(e.z.m)}</small></span>` : names(e.r)}${where(e.r)}${fig(e)}</a>`;
    return filters() + ladder() + SLOTS.map((k) => { const b = boss(k), L = rows(k); return `<section class="lane ${k}"><div class="lb">${ghost(b)}${pics(b)}<div class="lt"><small>${SLOT[k]}</small><h2>${esc(b.name)}</h2>${fxs(b)}${k === "center" ? twoSeg() : ""}${L.length ? viewAll(k, L) : ""}</div></div><div class="tw">${L.length ? `<div class="track" data-keep="t${k}">${L.slice(0, 10).map(card).join("")}<a class="rc more" ${go({ A: "1", B: k })}>View all ${L.length} ${i("right")}</a></div><button class="sl-b p" data-slide="-1" aria-label="Back">${i("left")}</button><button class="sl-b x" data-slide="1" aria-label="More">${i("right")}</button>` : empty(k)}</div></section>`; }).join("");
  },
  d() {
    const P = {}, sum = ["score", "stars"].includes(s.L), dir = s.L === "clear" ? 1 : -1;
    SLOTS.forEach((k, x) => rows(k, { r: "players" }).forEach((e) => { const p = (P[e.key] ||= { z: e.z, c: [] }); p.c[x] = e; }));
    const L = Object.values(P); for (const p of L) { const v = p.c.filter(Boolean).map((e) => e.v); p.sum = sum ? v.reduce((a, b) => a + b, 0) : dir > 0 ? Math.min(...v) : Math.max(...v); }
    const col = s.Q === "" ? -1 : +s.Q, val = (p) => (col < 0 ? p.sum : p.c[col]?.v), miss = dir > 0 ? 1e12 : -1;
    L.sort((a, b) => dir * ((val(a) ?? miss) - (val(b) ?? miss)) || b.sum - a.sum); L.forEach((p, k) => (p.rk = k && val(L[k - 1]) === val(p) ? L[k - 1].rk : k + 1));
    const best = [0, 1, 2].map((k) => (dir > 0 ? Math.min : Math.max)(...L.map((p) => p.c[k]?.v ?? miss)));
    const tot = sum ? (kindOf(s.P) === "week" ? "Week total" : "Total") : "Best", top = L.slice(0, 20), srt = (k) => to({ Q: k });
    if (!L.length) return filters({ noRows: 1 }) + ladder() + empty(s.B);
    if (PH) return filters({ noRows: 1 }) + ladder() + `<div class="dh">${SLOTS.map((k, x) => `<a class="${k} ${col === x ? "on" : ""}" ${srt(String(x))}><img src="${art(boss(k).arts[0], 1)}" alt=""><span>${SLOT[k]}${col === x ? " ▾" : ""}</span></a>`).join("")}<a class="tt ${col < 0 ? "on" : ""}" ${srt("")}>${tot}${col < 0 ? " ▾" : ""}</a></div><p class="hint">Tap a boss to sort by it, a number to open its run.</p>${RANGES[s.P] ? `<div class="hint">Center: ${twoSeg()}</div>` : ""}<div class="dl">${top.map((p) => `<div class="dr"><div class="dn">${rk(p.rk)}${nm(p.z)}<b>${show(s.L, p.sum)}</b></div><div class="dc">${SLOTS.map((k, x) => { const e = p.c[x]; return e ? `<a class="${k}" ${go({ V: String(e.r.id) })}>${face(e.z)}<b class="${e.v === best[x] ? "top" : ""}">${show(s.L, e.v)}</b></a>` : `<span class="${k}">–</span>`; }).join("")}</div></div>`).join("")}</div>${SLOTS.map((k) => viewAll(k, rows(k)).replace("View all", `${SLOT[k]}: all`)).join("")}`;
    return filters({ noRows: 1 }) + ladder() + `<table class="mx"><thead><tr><th class="mt"><span>Players</span></th>${SLOTS.map((k, x) => { const b = boss(k), R = rows(k); return `<th class="${k}" ${col === x ? 'aria-sort="descending"' : ""}>${pics(b)}<div><small>${SLOT[k]}</small><h2>${esc(b.name)}</h2>${WIDE > 1400 ? fxs(b) : ""}${k === "center" ? twoSeg() : ""}<a class="btn sm ${col === x ? "set" : ""}" ${srt(String(x))}>Sort by this${col === x ? " ▾" : ""}</a>${viewAll(k, R)}</div></th>`; }).join("")}<th class="tot"><a class="btn sm ${col < 0 ? "set" : ""}" ${srt("")}>${tot}${col < 0 ? " ▾" : ""}</a></th></tr></thead><tbody>${top.map((p) => `<tr><td>${rk(p.rk)}${nm(p.z)}</td>${SLOTS.map((k, x) => { const e = p.c[x]; return `<td class="${k}">${e ? `<a class="cell" ${go({ V: String(e.r.id) })}>${WIDE > 1400 ? faces(e.r) : face(e.z)}<span><b class="sc ${e.v === best[x] ? "top" : ""}">${show(s.L, e.v)}</b>${sub(e, s.L)}</span><i class="mtr" style="width:${dir > 0 ? (best[x] / e.v) * 100 : (e.v / best[x]) * 100}%"></i></a>` : '<span class="none">not fought</span>'}</td>`; }).join("")}<td class="tot"><b>${show(s.L, p.sum)}</b></td></tr>`).join("")}</tbody></table>`;
  },
  e() {
    const b = boss(s.B), L = rows(s.B), T = L.slice(0, 3);
    const pil = (e) => (e ? `<a class="pil r${e.rank}" ${go({ V: String(e.r.id) })}><span class="crew">${(s.R === "players" ? [e.z] : e.r.z).map((z) => (z.ai ? `<img class="sm" src="${STORE}/ui/position/ai.png" alt="AI">` : `<img src="${art(z.m)}" alt="${esc(z.m)}">`)).join("")}</span><span class="step">${rk(e.rank)}<b class="sc">${show(s.L, e.v)}</b>${sub(e, s.L)}${s.R === "players" ? `<span class="names">${nm(e.z)}</span>` : names(e.r)}${where(e.r)}</span></a>` : "<span></span>");
    return `<div class="eh ${s.B}"><div><small>${SLOT[s.B]} boss</small><h2>${esc(b.name)}</h2>${fxs(b)}</div>${s.B === "center" ? twoSeg() : ""}${PH ? "" : period() + stepper()}</div>${ladder()}` + (L.length ? `<div class="podium ${s.B}"><img class="bg" src="${art(b.arts[0])}" alt="">${(PH ? T : [T[1], T[0], T[2]]).map(pil).join("")}</div>${list(L.slice(3, 10), "rest")}${viewAll(s.B, L)}` : empty(s.B));
  },
};
const railE = () => `<aside class="rail">${modes()}<hr>${kinds()}${s.M === "interlink" && s.K === "boss" ? `<hr><div class="rb">${SLOTS.map((k) => { const x = boss(k); return `<a class="${k} ${k === s.B ? "on" : ""}" ${to({ B: k })}>${pics(x)}<span><small>${SLOT[k]}</small><b>${esc(x.name)}</b></span></a>`; }).join("")}</div>${PH ? "" : `<hr>${g("Show", who())}${g("Server", server())}${g("Team size", party())}${unl()}`}` : ""}</aside>`;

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
function aniimoView() {
  const per = D.per[RANGES[s.P]?.[0] || s.P] || {}, sides = s.Q ? [s.Q, ...(s.Q === "center" ? ["center-2"] : [])] : ["left", "center", "center-2", "right"], A = {};
  for (const k of sides) for (const id of per[k] || []) { const r = RUN[id]; for (const z of r.z) if (!z.ai && !z.gap && (s.U || z.c) && (!s.S || r.sv.toLowerCase() === s.S)) { const a = (A[z.m] ||= {}); if (!a[z.n] || a[z.n].v < z.d) a[z.n] = { v: z.d, z, r }; } }
  const bar = `<div class="fb ${PH ? "pf" : ""}">${PH ? period() + `<div class="l2">${stepper()}<a class="btn ${nf() ? "set" : ""}" ${go({ F: "1" })}>${i("more")}Filters${nf() ? ` · ${nf()}` : ""}</a></div>` : g("", period() + stepper())}${g(PH ? "" : "Bosses", seg([["", "All"], ["left", "Left"], ["center", "Center"], ["right", "Right"]], s.Q, "Q", "Bosses"))}${PH ? "" : g("Server", server()) + g("", unl())}</div>`;
  const cards = Object.entries(A).map(([m, a]) => ({ m, L: Object.values(a).sort((x, y) => y.v - x.v) })).sort((x, y) => y.L[0].v - x.L[0].v);
  if (!cards.length) return bar + empty(s.Q || "center");
  if (!s.I) return bar + `<div class="ag">${cards.map((c, k) => `<a class="ac r${k + 1}" ${go({ I: c.m })}>${rk(k + 1)}<img src="${art(c.m)}" alt="" loading="lazy"><b>${esc(c.m)}</b><span class="sc">${n(c.L[0].v)}</span><small>Avg DPS · ${esc(c.L[0].z.n)}</small><small>${c.L.length} ${c.L.length === 1 ? "player" : "players"}</small></a>`).join("")}</div>`;
  const c = cards.find((x) => x.m === s.I) || { m: s.I, L: [] };
  return bar + `<div class="slim center an"><a class="btn" ${go({ I: "" })} data-back>${i("left")}All Aniimo</a><span class="pic"><img src="${art(c.m)}" alt=""></span><div><small>Avg DPS as main Aniimo</small><h2>${esc(c.m)}</h2></div><span class="cap">${c.L.length} players</span></div>` + (c.L.length ? `<div class="list">${c.L.map((e, k) => `<a class="row" ${go({ V: String(e.r.id) })}>${rk(k + 1)}<span class="who"><span class="names">${nm(e.z)}</span><span class="wt"><small>With</small>${e.z.t.map((m) => `<span class="face xs" title="${esc(m)}"><img src="${art(m, 1)}" alt="${esc(m)}"></span>`).join("")}</span><small class="whr">${esc(e.r.b2 || e.r.b)} · ${span(W[e.r.w]?.a || e.r.at, W[e.r.w]?.z || e.r.at)}</small></span><span class="fig"><b class="sc">${n(e.v)}</b><span class="sub"><span>${Math.round((e.v / e.r.td) * 100)}% of the team</span>${end(e.r)}</span></span></a>`).join("")}</div>` : `<div class="empty"><b>No ${esc(c.m)} here</b><p>Nobody used it as main in this period.</p></div>`);
}
// ---- Holo-Battle Sim ----
const EL = { Fire: "#ff7a4d", Ice: "#7fd6ff", Lightning: "#ffd84d", Earth: "#c99a5b", Dark: "#a988ff" }, elm = (e) => `<i class="el" style="--e:${EL[e]}"></i>`;
const heads = (L, mvp) => `<span class="faces">${L.map((m) => { const [a, b] = Array.isArray(m) ? m : [m]; return `<span class="face ${b && mvp ? "mvp" : ""}" title="${esc(a)}${b && mvp ? ", MVP" : ""}"><img src="${art(a, 1)}" alt="${esc(a)}"></span>`; }).join("")}</span>`;
function simView() {
  const G = s.G === "1" || s.G === "2" ? "3" : s.G === "all" ? "2" : s.G, S = D.sim.filter((x) => x.s === G), els = [...new Set(S.map((x) => x.q))], X = els.includes(s.X) ? s.X : els[0], dif = ["Trial", "Challenge", "Hard", "Normal", "Easy"].filter((d) => S.some((x) => x.q === X && x.d === d)), Y = dif.includes(s.Y) ? s.Y : dif[0];
  const L = S.filter((x) => x.q === X && x.d === Y).sort((a, b) => a.t - b.t), best = L[0]?.t;
  return `<div class="fb wrap">${g("Season", `<span class="seg"><a class="${G === "3" ? "on" : ""}" ${to({ G: "2" })}>Season 3</a><a class="${G === "2" ? "on" : ""}" ${to({ G: "all" })}>Season 2</a></span>`)}${g("Difficulty", seg(dif.map((d) => [d, d]), Y, "Y", "Difficulty"))}</div><div class="els">${els.map((e) => `<a class="${e === X ? "on" : ""}" style="--e:${EL[e]}" ${to({ X: e })}>${elm(e)}<b>${e} Training</b><small>${S.filter((x) => x.q === e).length} runs</small></a>`).join("")}</div><div class="list">${L.map((x, k) => `<a class="row" ${go({ V: "s" + D.sim.indexOf(x) })}>${rk(k + 1)}<span class="who">${heads(x.team, 1)}<span class="names">${nm(x)}</span><small>${[x.st && `${x.st} style`, x.core].filter(Boolean).map(esc).join(" · ") || "setup not read"}</small></span><span class="fig"><b class="sc">${t(x.t)}</b><span class="sub">${k ? `<span>+${t(x.t - best)}</span>` : '<b class="kill">record</b>'}<span>${day(x.at)}</span></span></span></a>`).join("")}</div>`;
}
// ---- Egg Heist ----
function eggView() {
  const m = s.X === "match", G = s.Y === "S1" ? "S1" : "S2";
  const L = m ? D.match.filter((x) => x.s === G).sort((a, b) => b.sc - a.sc) : D.egg.filter((x) => x.s === G).sort((a, b) => (b.tier - a.tier) || (b.st || 0) - (a.st || 0) || (b.sc || 0) - (a.sc || 0));
  return `<div class="fb wrap">${g("Board", seg([["", i("score") + "Season rank"], ["match", i("egg") + "Best match"]], m ? "match" : "", "X", "Board"))}${g("Season", seg([["S2", "Season 2"], ["S1", "Season 1"]], G, "Y", "Season"))}</div><div class="list">${L.map((x, k) => `<a class="row" ${go({ V: (m ? "m" : "e") + (m ? D.match : D.egg).indexOf(x) })}>${rk(k + 1)}<span class="who"><span class="names">${nm({ n: x.n, c: 1 })}</span><small>${m ? `${esc(x.d)} · ${x.ok ? "Extracted" : "Failed"}` : esc(x.rk)}</small></span><span class="fig"><b class="sc">${m ? n(x.sc) : x.tier === 7 && x.st ? stars(x.st) : n(x.sc)}</b><span class="sub">${m ? `<span>${n(x.df)} defeats</span>${x.t ? `<b class="kill">${t(x.t)}</b>` : ""}` : `<span>${x.tier === 7 && x.st ? "Emperor stars" : "rank points"}</span>`}</span></span></a>`).join("")}</div>`;
}
// ---- Pathfinder Challenges ----
function npcView() {
  const note = `<div class="soon"><em>idea</em><span>This board isn't built yet. The nine opponents and their teams are from the game; players and times are made up.</span></div>`, x = D.npc.find((q) => q.n === s.X);
  if (!x) return note + `<div class="lead"><h2>Elite Pathfinder Rematch</h2><p>Time attack: alone, five minutes, the fastest win counts.</p></div><div class="ng">${D.npc.map((q) => { const b = q.r[0]; return `<a class="nc ${q.l === 75 ? "hard" : ""}" ${go({ X: q.n })}><span class="nt"><b>${q.n}</b><span class="lv">Lv ${q.l}</span></span><small>${q.p}${q.fx ? ` · ${q.fx}` : ""}</small><span class="line">${q.team.map((m) => (m ? `<img src="${art(m)}" alt="${m}" loading="lazy">` : "")).join("")}</span><span class="nb">${i("clock")}<b class="kill">${t(b[1])}</b>${esc(b[0])}<small>${q.r.length} players</small></span></a>`; }).join("")}</div>`;
  const k = D.npc.indexOf(x), o = (d) => D.npc[(k + d + 9) % 9];
  return note + `<div class="slim center an np"><a class="btn" ${go({ X: "" })} data-back>${i("left")}All nine</a><span class="line">${x.team.map((m) => (m ? `<img src="${art(m)}" alt="${m}">` : "")).join("")}</span><div><small>Level ${x.l} · ${x.p}</small><h2>${x.n}</h2>${x.fx ? `<span class="cap">Field effect: ${x.fx}</span>` : ""}</div><span class="nav2"><a class="stp" aria-label="${o(-1).n}" ${to({ X: o(-1).n })}>${i("left")}</a><a class="stp" aria-label="${o(1).n}" ${to({ X: o(1).n })}>${i("right")}</a></span></div><div class="list">${x.r.map((q, j) => `<a class="row" ${go({ V: `n${k}x${j}` })}>${rk(j + 1)}<span class="who">${heads(q[2])}<span class="names">${nm({ n: q[0], c: 1 })}</span></span><span class="fig"><b class="sc">${t(q[1])}</b><span class="sub"><span>${t(300 - q[1])} left</span><span>${day(q[3])}</span></span></span></a>`).join("")}</div>`;
}

// ---- the run viewer ----
const dl = (L) => `<dl class="facts">${L.filter((x) => x && x[1]).map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>`;
function runView(r) {
  const left = r.k ? 180 - r.t : 0, tab = s.W, Z = r.z, sumD = Z.reduce((a, z) => a + (z.d || 0), 0), tot = (z) => z.x || Math.round((z.d * r.t) / 1000) * 1000, w = W[r.w];
  const names2 = (r.b2 || r.b).split(" + ").map(bare);
  const hl = (z) => { if (!z.h) return ""; const inRow = { "Total Damage Dealt": 1, "Total BREAK Damage": 1, "Most Healing": 1 }[z.h[0]]; return `<small class="hi">${esc(z.h[0])}${z.h[1] && !inRow ? ` · ${n(z.h[1])}` : ""}</small>`; };
  const shot = {
    summary: `<div class="shot"><img class="bg" src="${art(names2[0])}" alt=""><div class="res"><small>${r.k ? "Challenge complete" : "Time's up"}</small><b>${n(r.sc)}</b><span>${stars(r.st)} ${r.k ? t(r.t) : "3:00"}</span></div><div class="four">${Z.map((z) => `<div>${z.ai ? `<img class="sm" src="${STORE}/ui/position/ai.png" alt="">` : `<img src="${art(z.m)}" alt="">`}<b>${z.ai ? "AI" : esc(z.n)}</b><small>${z.h ? esc(z.h[0]) : ""}</small></div>`).join("")}</div></div>`,
    battle: `<div class="shot bd">${[["Damage", (z) => tot(z), 1], ["BREAK", (z) => z.brk], ["Damage taken", (z) => z.tk], ["Healing", (z) => z.hl]].map(([h, f]) => { const mx = Math.max(1, ...Z.map((z) => (z.ai ? 0 : f(z) || 0))); return `<div><small>${h}</small>${Z.map((z) => `<span><em>${z.ai ? "AI" : esc(z.n)}</em><u><i style="width:${z.ai ? 0 : ((f(z) || 0) / mx) * 100}%"></i></u><b>${z.ai ? "–" : n(f(z))}</b></span>`).join("")}</div>`; }).join("")}</div>`,
    party: `<div class="shot pt">${Z.map((z) => `<div><b>${z.ai ? "AI teammate" : esc(z.n)}</b><span class="line">${z.ai ? `<img class="sm" src="${STORE}/ui/position/ai.png" alt="">` : [z.m, ...z.t].map((m, k) => `<img class="${k ? "lil" : ""}" src="${art(m, k)}" alt="${esc(m)}" title="${esc(m)}">`).join("")}</span><small>${z.ai ? "" : `${esc(z.m)}${z.cp ? ` · ${n(z.cp)} CP` : ""}`}</small></div>`).join("")}</div>`,
    comments: `<div class="shot cm"><p><b>${esc(Z.find((z) => !z.ai).n)}</b>Swapped to the second Aniimo right before the BREAK, that saved about ten seconds.</p><p><b>Fenpop</b>How do you keep the buff up that long?</p><a class="btn" ${NO}>Write a comment</a></div>`,
  }[tab];
  const tr = Z.map((z) => `<div class="vr1 ${z.ai ? "isai" : ""}"><div class="vp">${face(z)}<span>${z.ai ? "<b>AI teammate</b>" : nm(z)}${hl(z)}</span></div>${z.ai ? "" : `<div class="vm"><small>Main</small><b>${esc(z.m)}</b><em>Lv 70${z.cp ? ` · ${n(z.cp)} CP` : ""}</em></div><div class="vw"><small>With</small><span class="faces">${z.t.map((m) => `<span class="face xs" title="${esc(m)}"><img src="${art(m, 1)}" alt="${esc(m)}"></span>`).join("")}</span></div>`}<div class="vd"><small>Avg DPS</small><b>${z.gap ? "–" : n(z.d)}</b>${z.gap ? "" : `<em>${Math.round((z.d / sumD) * 100)}%</em>`}<u><i style="width:${(z.d / Math.max(1, ...Z.map((q) => q.d || 0))) * 100}%"></i></u></div><div><small>Total damage</small><b>${z.gap && !z.x ? "–" : `${z.x ? "" : "≈ "}${n(tot(z))}`}</b></div>${z.ai ? "" : `<div><small>BREAK</small><b>${n(z.brk)}</b></div><div><small>Damage taken</small><b>${n(z.tk)}</b></div><div><small>Healing</small><b>${n(z.hl)}</b></div>`}</div>`).join("");
  return `<div class="dh1 ${r.s}"><span class="pic"><img src="${art(names2[0])}" alt=""></span><div><small>Interlink · ${w ? span(w.a, w.z) : day(r.at)}</small><h2>${esc(r.b2 || r.b)}</h2><p>Lv 60 · ${stars(r.st)} · <b class="gold">${n(r.sc)}</b> · ${r.k ? `<b class="kill">${r.t} s</b> · ${left} s left` : '<b class="late">time ran out</b>'}</p></div></div>
  <nav class="vt" aria-label="Pictures">${[["summary", "Summary"], ["battle", "Battle Data"], ["party", "Party"], ["comments", "Comments"]].map(([k, b]) => `<a class="${tab === k ? "on" : ""}" ${to({ W: k })}>${b}</a>`).join("")}</nav>${shot}<p class="cap2">${tab === "comments" ? "Sample comments" : "Drawn here; on the site this is the player's own picture of the game."}</p>
  <h3>Team</h3><div class="vtb">${tr}</div>
  <h3>The fight</h3>${dl([["Team avg DPS", n(r.td)], ["Time left", r.k ? `${left} s` : "none"], ["Buffs", r.bf?.length ? r.bf.map((b) => `<span class="chip">${esc(b)}</span>`).join("") : ""], ["Breaks", (r.br || []).map(([a, b]) => `${a ? `${esc(a)}: ` : ""}<b>${b}</b>`).join(" · ")]])}
  ${r.bt ? `<div class="bts">${r.bt.map(([a, sec, dmg]) => `<div><img src="${art(bare(a), 1)}" alt=""><span><b>${esc(a)}</b><small>≈ ${sec} s · ≈ ${n(dmg)} damage</small></span></div>`).join("")}</div>` : ""}
  ${r.sk ? `<h3>Skill uses <small>${esc(r.sk[0])}</small></h3><div class="sk">${r.sk.slice(1).map(([a, b]) => `<span><span class="face xs"><img src="${art(a, 1)}" alt=""></span>${esc(a)} <b>${b}×</b></span>`).join("")}</div>` : ""}
  <p class="cap2">Verified · submitted ${day(r.at)} · <a ${NO}>Copy link</a> · <a ${NO}>Report</a></p>`;
}
function detail(v) {
  if (/^\d+$/.test(v)) return RUN[v] ? runView(RUN[v]) : "<p>This run isn't in the mock-up.</p>";
  const c = v[0], x = c === "n" ? null : (c === "s" ? D.sim : c === "m" ? D.match : D.egg)[+v.slice(1)];
  const hd = (a, b, p, m) => `<div class="dh1 center">${m ? `<span class="pic"><img src="${art(m)}" alt=""></span>` : ""}<div><small>${a}</small><h2>${esc(b)}</h2><p>${p}</p></div></div>`;
  const pt = (L) => `<div class="shot pt">${L.map((m) => `<div><span class="line"><img src="${art(m[0])}" alt=""></span><b>${esc(m[0])}</b><small>${m[1] ? "MVP" : ""}</small></div>`).join("")}</div>`;
  if (c === "n") { const [a, b] = v.slice(1).split("x").map(Number), q = D.npc[a], e = q.r[b]; return hd("Pathfinder Challenges · sample", `${e[0]} against ${q.n}`, `<b class="kill">${t(e[1])}</b> · ${t(300 - e[1])} left on the clock`, e[2][0]) + pt(e[2].map((m) => [m])) + dl([["Opponent", `${q.n}, level ${q.l}`], ["Their team", q.team.filter(Boolean).join(", ")], ["Place", q.p], ["Field effect", q.fx], ["Date", day(e[3])]]) + `<p class="cap2">Made-up run: this board isn't built yet.</p>`; }
  if (c === "s") return hd(`Holo-Battle Sim · Season ${x.s}`, `${x.q} Training, ${x.d}`, `${esc(x.n)} · <b class="kill">${t(x.t)}</b>`, x.team[0]?.[0]) + (x.team.length ? pt(x.team) : "") + dl([["Style", x.st], ["Core", x.core], ["Transformation", x.tr], ["Gizmos", x.g.map(([a, b]) => `<span class="chip">${esc(a)} ${b || ""}</span>`).join("")], ["MVP's share", x.mvp ? `${x.mvp.damage ?? "–"}% damage` : ""], ["Date", day(x.at)]]);
  if (c === "m") return hd("Egg Heist · best match", x.n, `<b class="gold">${n(x.sc)}</b> loot`) + dl([["Difficulty", x.d], ["Outcome", x.ok ? "Extracted" : "Failed"], ["Time", x.t ? t(x.t) : ""], ["Total defeats", n(x.df)], ["Season", x.s], ["Date", day(x.at)]]);
  return hd("Egg Heist · season rank", x.n, esc(x.rk)) + dl([["Rank points", x.tier === 7 ? "MAX" : n(x.sc)], ["Emperor stars", x.st ? n(x.st) : ""], ["Season", x.s], ["Updated", day(x.at)]]);
}
const sheet = () => `<h2>Filters</h2>${s.K === "boss" ? g("Show", who()) : ""}${g("Server", server())}${s.K === "boss" ? g("Team size", party()) : ""}${g("Players without a site account", unl())}<div class="sbtn">${nf() ? `<a class="btn" ${to({ S: "", N: "", U: "" })}>Clear</a>` : ""}<a class="btn go" data-close href="#">Show the board</a></div>`;

// ---- the design switch ----
const DES = [["a", "Three stages", "three boards side by side"], ["b", "Main stage", "one boss large, the best three on it"], ["c", "Lanes", "runs as cards you slide"], ["d", "Score sheet", "players down, bosses across"], ["e", "Podium", "boards in a side bar, the top three on steps"]];
let swOpen = false;
const sw = () => parent !== window ? "" : `<button class="swb" aria-expanded="${swOpen}" aria-label="Choose a design">${i("brush")}<b>${s.D.toUpperCase()}</b></button>${swOpen ? `<div class="swp"><b>Design</b>${DES.map(([k, a, b]) => `<a class="${s.D === k ? "on" : ""}" ${to({ D: k, F: "", V: "" })}><b>${k.toUpperCase()}</b><span>${a}<small>${b}</small></span></a>`).join("")}<small>The designs differ on Interlink, Per Boss. Players and scores are made up.</small></div>` : ""}`;

// ---- drawing and moving ----
const toastEl = $("#toast"), pos = new Map();
function body() {
  if (s.M === "sim") return simView(); if (s.M === "egg") return eggView(); if (s.M === "npc") return npcView();
  if (s.K === "season") return seasonView(); if (s.K === "aniimo") return aniimoView();
  return s.A ? allView() : V_[s.D]();
}
function draw() {
  WIDE = innerWidth; PH = WIDE < 760; LIST = WIDE < 1240;
  document.body.className = `v-${s.D} ${s.M !== "interlink" || s.K !== "boss" ? "thin" : ""} ${s.A ? "all" : ""} ${PH ? "ph" : ""} ${LIST ? "lst" : ""}`;
  const keep = {}; document.querySelectorAll("[data-keep]").forEach((e) => (keep[e.dataset.keep] = e.scrollLeft));
  const f = document.activeElement?.getAttribute?.("href");
  const E = s.D === "e";
  $("#app").innerHTML = `<p class="mockbar"><b>Mock-up</b> Players, teams and scores are made up.</p>` + `<div class="page">${E ? `${PH ? '<div class="bar"><h1>Leaderboards</h1></div>' : ""}<div class="split">${railE()}<main>${s.M === "interlink" && s.K === "boss" && PH && !s.A ? filters() : ""}${body()}</main></div>` : head() + `<main>${body()}</main>`}<p class="foot">Mock-up: nothing here is a real rank.</p></div>`;
  document.querySelectorAll("[data-keep]").forEach((e) => (e.scrollLeft = keep[e.dataset.keep] || 0));
  document.querySelectorAll(".lad").forEach((e) => { const o = e.querySelector(".on"); if (o && (o.offsetLeft + o.offsetWidth > e.scrollLeft + e.clientWidth || o.offsetLeft < e.scrollLeft)) e.scrollLeft = o.offsetLeft - 40; });
  document.querySelectorAll(".track").forEach((e) => { const f = () => { const b = e.parentNode.querySelectorAll(".sl-b"); b[0].classList.toggle("off", e.scrollLeft < 8); b[1].classList.toggle("off", e.scrollLeft + e.clientWidth > e.scrollWidth - 8); }; e.addEventListener("scroll", f, { passive: true }); f(); });
  $("#switch").innerHTML = sw();
  const d = $("#dlg"), html = s.V ? detail(s.V) : s.F ? sheet() : "", st = d.scrollTop;
  document.body.append(toastEl);
  if (html) { d.className = s.V ? "run" : "flt"; d.innerHTML = `<button class="cls" data-close aria-label="Close">${i("x")}</button><span class="mk">Mock-up</span><div class="din">${html}</div>`; if (!d.open) { d.showModal(); d.scrollTop = 0; } else d.scrollTop = st; } else if (d.open) d.close();
  document.documentElement.style.overflow = html ? "hidden" : "";
  if (f && f !== "#") { const e = [...document.querySelectorAll("a[href]")].find((a) => a.getAttribute("href") === f); e?.focus({ preventScroll: true }); }
}
const same = (a, b) => a.A === b.A && a.M === b.M && a.K === b.K && a.I === b.I && (a.M !== "npc" || a.X === b.X);
function apply(h, push) {
  const o = dec(h), old = s; pos.set(enc({ ...s, V: "", F: "" }), scrollY);
  try { push ? history.pushState({ n: (history.state?.n || 0) + 1 }, "", h) : history.replaceState(history.state, "", h); } catch { try { location.hash = h; } catch { /* the state still changes, only the address stays */ } }
  s = o; draw(); tell(); if (!same(old, s)) scrollTo(0, 0);
}
function back(fallback) { if (history.state?.n > 0) history.back(); else apply(enc({ ...s, ...fallback }), false); }
function sync() { const h = location.hash; if (h === enc(s)) return; const old = s; s = dec(h); draw(); tell(); if (!same(old, s)) scrollTo(0, pos.get(enc({ ...s, V: "", F: "" })) || 0); }
addEventListener("popstate", sync); addEventListener("hashchange", sync);
let tt; const toast = (x) => { const e = toastEl; ($("#dlg").open ? $("#dlg") : document.body).append(e); e.textContent = x; e.className = "on"; clearTimeout(tt); tt = setTimeout(() => (e.className = ""), 2200); };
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
  if ("no" in a.dataset) return toast("Not in this mock-up");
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
