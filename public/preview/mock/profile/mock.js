"use strict";
{
const $ = (s, n = document) => n.querySelector(s);
const start = () => ({ v: "a", p: "full", as: "visitor", tab: "over", chip: "all", all: false,
  sw: Object.fromEntries(["full", "fresh"].map((p) => [p, Object.fromEntries(SWITCHES.map(([id, , , on]) => [id, on || (p === "full" && (id === "dates" || id === "runs"))]))])), no: false });
let S = start();
const PUBLIC = true;      // the public copy (source/public.py): keeps nothing, tells the page around it which version shows
const KEY = "aniilogs-profile-mock-2";
if (!PUBLIC) try { const old = JSON.parse(localStorage.getItem(KEY)); if (old?.sw?.full && old.sw.fresh) S = { ...S, ...old }; } catch { /* starts afresh */ }
// #A, #B, #C open that version, #A-runs its Run History
const inHash = () => /^#([abc])(-runs)?$/i.exec(location.hash)?.[1].toLowerCase();
S.v = inHash() || S.v;

const SEG = {
  v: [["a", "A", "Cards"], ["b", "B", "Tabs"], ["c", "C", "Story"]],
  p: [["full", "Full", "player"], ["fresh", "New", "player"]],
  as: [["visitor", "Visitor", ""], ["me", "Me", ""]],
};
const ABOUT = {
  a: "Version A, Cards: everything on one page, like the page that is live.",
  b: "Version B, Tabs: a wide top, then one subject at a time.",
  c: "Version C, Story: what happened, newest first, like a social page.",
};
const P = () => PLAYERS[S.p], on = (id) => S.sw[S.p][id], me = () => S.as === "me";
const svg = (d, c = "") => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  lock: "M7 10V8a5 5 0 0 1 10 0v2h1v10H6V10zm2 0h6V8a3 3 0 0 0-6 0z",
  crown: "M3 19h18l2-12-6 4-5-8-5 8-6-4z",
  cup: "M7 3h10v2h4v3a4 4 0 0 1-4.3 4A5 5 0 0 1 13 14.9V18h4v3H7v-3h4v-3.100A5 5 0 0 1 7.300 12 4 4 0 0 1 3 8V5h4zm0 4H5v1a2 2 0 0 0 2 2zm10 0v3a2 2 0 0 0 2-2V7z",
  star: "M12 2l3 7 7 .6-5.300 4.800 1.700 7.300L12 17.800 5.600 21.700l1.700-7.300L2 9.600 9 9z",
  flag: "M5 2h2v1h12l-3 5 3 5H7v9H5z",
  photo: "M9 4h6l1.500 2H21v14H3V6h4.500zm3 4a5 5 0 1 0 0 10 5 5 0 0 0 0-10z",
  more: "M9 5l7 7-7 7-1.500-1.500L13 12 7.500 6.500z",
  x: "M5 6.400 6.400 5 12 10.600 17.600 5 19 6.400 13.400 12 19 17.600 17.600 19 12 13.400 6.400 19 5 17.600 10.600 12z",
};
const pic = (id, cls = "") => id.startsWith("crown") ? svg(I.crown, id) : `<img class="${cls}" loading="lazy" src="${art(id)}" alt="">`;
const bar = (pct, gold) => `<i class="bar${gold ? " gold" : ""}"><b style="width:${pct}%"></b></i>`;
const only = () => `<span class="only">${svg(I.lock)}Only you see this</span>`;
// a card: nothing for a visitor when its switch is off, a small lock for its owner
const card = (id, title, sw, body, cls = "") => !body || (!on(sw) && !me()) ? "" :
  `<section class="card ${cls}" id="${id}"><h2>${title}${on(sw) ? "" : only()}</h2><div class="in">${body}</div></section>`;

/* ---- the parts, the same in every version */
const face = () => P().face ? `<span class="face framed">${pic(P().face)}<img class="frame" loading="lazy" src="${art(`frame`)}" alt=""></span>` : `<span class="face letter">${P().letter}</span>`;
const who = () => `<h1>${P().name}</h1><p class="here"><i></i>Online</p>${P().status ? `<p class="status">${P().status}</p>` : ""}`;
const badge = ([id, name, tier], i) => `<button class="badge t${tier}" data-do="badge" data-n="${i}" data-k="badge${i}"><img loading="lazy" src="${art(`b${id}`)}" alt=""><span><strong>${name}</strong><small>${TIERS[tier]} badge</small></span></button>`;
const seen = (sw) => on(sw) || me();
const worn = () => !seen("about") ? "" : `<div class="part"><h3>Badges${on("about") ? "" : only()}</h3><div class="badges n${P().worn.length}">${P().worn.map((i) => badge(P().badges[i], i)).join("")}</div>
  <button class="link" data-do="badges" data-k="badges">All ${P().badgeCount} of 126</button></div>`;
const facts = () => !seen("about") ? "" : `<dl class="facts">${P().facts.map(([k, v, pct]) => `<div><dt>${k}</dt><dd>${v}</dd>${pct ? bar(pct) : ""}</div>`).join("")}</dl>`;
const places = () => !seen("standing") || !P().places ? "" : `<div class="part"><h3>Places${on("standing") ? "" : only()}</h3>${P().places.map(([a, b, n, of], i) => `<button class="place" data-do="place" data-n="${i}" data-k="place${i}"><span><strong>${a}</strong><small>${b}</small></span><span class="nr"><strong>#${n}</strong><small>of ${of.toLocaleString("en-US")}</small></span></button>`).join("")}</div>`;
const numbers = (title = "In game") => !seen("collection") ? "" : `<div class="part">${title ? `<h3>${title}${on("collection") ? "" : only()}</h3>` : ""}<div class="nums">${P().numbers.map(([ic, k, v, up], i) => `<button data-do="number" data-n="${i}" data-k="num${i}">${pic(ic)}<strong>${v}</strong><small>${k}</small>${up ? `<em>${up} since ${P().since}</em>` : ""}</button>`).join("")}</div></div>`;
const share = () => `<div class="part share"><button class="btn" data-no>Copy link</button>${me() ? `<button class="btn" data-no>Edit profile</button>` : `<button class="quiet" data-no>Report this page</button>`}</div>`;

const season = () => { const s = P().season; return `<div class="big"><p><strong>${s.stars}</strong><small>of ${s.of} Interlink stars</small></p><p><strong>${s.score}</strong><small>Score, last week</small></p></div>
  ${s.weeks.map(([w, stars, score, ways], i) => `<details${i ? "" : " open"}><summary>${svg(I.more, "turn")}<span>${w}</span>${bar(stars / 0.8, stars === 80)}<b>${stars} / 80</b></summary>
    ${ways.map(([k, boss, n, of]) => `<p class="way"><span>${k}<small>${boss}</small></span>${bar(n / of * 100, n === of)}<b>${n} / ${of}</b></p>`).join("")}<p class="note">Score ${score}</p></details>`).join("")}
  ${seen("runs") ? `<div class="row two"><button class="link" data-do="partbest" data-k="partbest">Best runs of Season 2.0</button><button class="link" data-do="partall" data-k="partall">All its runs</button></div>` : ""}<p class="note">From the game's own Interlink page, so runs without aLogs count too.</p>`; };
const mile = ([d, a, b, gold]) => `<li class="${gold ? "gold" : ""}"><time>${d}</time><span><strong>${a}</strong><small>${b}</small></span></li>`;
const miles = () => { const all = P().miles, list = S.all ? all : all.slice(0, 5); return `<ol class="time">${list.map(mile).join("")}</ol>
  ${all.length > 5 ? `<button class="link" data-do="all" data-k="all">${S.all ? "Show fewer" : `Show all ${all.length}`}</button>` : ""}<p class="note">${P().play}. Days and hours from Steam.</p>`; };
const ring = (pct, text) => `<span class="ring${pct >= 100 ? " full" : ""}" style="--d:${pct}%">${text}</span>`;
const lands = () => `<div class="lands">${P().lands.map(([n, lv, pct, a, of, sp, pr], i) => `<button data-do="land" data-n="${i}" data-k="land${i}">${ring(pct, lv)}<span><strong>${n}</strong><small><b>${a}</b> of ${of} forms</small><small><b>${sp}</b> Sparkling · <b>${pr}</b> Prismana</small></span></button>`).join("")}
  <button data-do="rv" data-k="rv">${ring(P().rv * 4, P().rv)}<span><strong>RV</strong><small>Level <b>${P().rv}</b> of 25</small></span></button></div>`;
const lists = () => !P().lists ? "" : `<h3>Lumin Amber and map</h3><p class="way wide"><span>Lumin Amber</span>${bar(P().amber[0] / P().amber[1] * 100)}<b>${P().amber.join(" / ")}</b></p><p class="way wide"><span>Map pins</span><i></i><b>${P().pins}</b></p>
  <h3>Ticked on the Checklists</h3><div class="lists">${P().lists.map(([n, a, of]) => { const pct = Math.floor(a / of * 100); return `<button data-no>${ring(pct, pct + "%")}<span><strong>${n}</strong><small>${a.toLocaleString("en-US")} / ${of.toLocaleString("en-US")}</small></span></button>`; }).join("")}</div>`;
const collection = () => `<h3>Aniilog and home</h3>${lands()}${lists()}<p class="note">Aniilog and RV from the game's own pages. Ticks from the map and the Checklists ${P().lists ? "count here too" : "are added here"}.</p>`;
const shot = ([id, d, text], i) => `<button class="shot" data-do="photo" data-n="${i}" data-k="photo${i}" aria-label="Open the photo of ${d}"><img loading="lazy" src="${art(id)}" alt=""><small>${d}${text ? ` · ${text}` : ""}</small></button>`;
const photos = () => P().photos ? `<div class="shots">${P().photos.map(shot).join("")}</div>` : "";
const trophies = () => P().trophies ? `<div class="cups">${P().trophies.map(([k, v, w, n, of], i) => `<button data-do="cup" data-n="${i}" data-k="cup${i}">${svg(I.cup)}<small>${k}</small><strong>${v}</strong><small>${w}</small><em class="${n < 4 ? "top" : ""}">#${n} of ${of} players</em></button>`).join("")}</div>` : "";
const best = () => `<div class="best">${P().best.map(([id, n, t]) => `<button data-no>${pic(id)}<span><strong>${n}</strong><small>${t}</small></span></button>`).join("")}</div>`;
const egg = () => !P().egg ? "" : `<div class="big three">${P().egg.map(([v, k]) => `<p><strong>${v}</strong><small>${k}</small></p>`).join("")}</div><p class="note">Season 1, from the game's Season Recap.</p>`;

const cSeason = () => card("season", "This season", "standing", season());
const cMiles = () => on("dates") ? card("miles", "Milestones", "dates", miles()) : "";
const cColl = () => card("collection", "Collection", "collection", collection(), "wide");
const cPhotos = () => card("photos", "Photos", "photos", photos(), "wide");
const cCups = () => card("trophies", "Trophies", "standing", trophies(), "wide");
const cBest = () => on("best") ? card("best", "Best Aniimo", "best", best()) : "";
const cRuns = (few) => card("runs", "Latest runs", "runs", RunPage.card({ who: S.p, me: me(), few }), "wide");
const cEgg = () => on("egg") ? card("egg", "Egg Heist, last season", "egg", egg()) : "";
// what only the owner meets: the question for the Steam days, asked once
const ask = () => me() && !on("dates") && !S.no ? `<section class="ask"><div><h2>Show your milestones?</h2><p>Steam on this PC knows the days of your firsts and how long you played. aLogs sends them only if you say yes.</p></div><div class="row"><button class="btn main" data-do="yes">Show them</button><button class="btn" data-do="no">Not now</button></div></section>` : "";
const mine = () => me() ? `<section class="mine"><p><strong>This is your page.</strong> Visitors see it with the parts you turned on.</p><button class="btn main" data-do="switches" data-k="switches">What others see</button></section>` : "";
const empty = () => `<section class="card wide"><div class="in"><p>${P().name} keeps this page to themselves.</p></div></section>`;

/* ---- the three versions */
const cards = (...list) => { const got = list.join(""); return got ? `<div class="grid">${got}</div>` : me() ? "" : empty(); };
const versionA = () => `<div class="cols"><aside class="side"><div class="cover">${face()}</div><div class="names">${who()}</div>${worn()}${share()}</aside>${[facts(), places(), numbers()].join("") && `<aside class="side more">${facts()}${places()}${numbers()}</aside>`}
  <main>${mine()}${ask()}${cards(cCups(), cSeason(), cMiles(), cEgg(), cBest(), cRuns(), cColl(), cPhotos())}</main></div>`;

const keys = () => [on("about") && ["Level", P().facts[1][1]], on("standing") && ["Interlink stars", P().season.stars], on("collection") && ["Sparkling", P().numbers[1][2]], on("about") && ["Badges", P().badgeCount]].filter(Boolean);
const top = () => `<header class="top"><div class="art"></div><div class="who">${face()}<div>${who()}</div></div>${keys().length ? `<ul class="keys">${keys().map(([k, v]) => `<li><strong>${v}</strong><small>${k}</small></li>`).join("")}</ul>` : ""}</header>`;
const TABS = () => [
  ["over", "Overview", [worn() && `<section class="card"><div class="in flush">${worn()}</div></section>`, cMiles(), facts() && `<section class="card"><h2>About${on("about") ? "" : only()}</h2><div class="in">${facts()}</div></section>`, cBest(), cRuns(3)].join("")],
  ["season", "Season", [cSeason(), places() && `<section class="card"><div class="in flush">${places()}</div></section>`, cCups(), cEgg(), cRuns()].join("")],
  ["coll", "Collection", [numbers() && `<section class="card wide"><div class="in flush nums6">${numbers()}</div></section>`, cColl()].join("")],
  ["photos", "Photos", cPhotos()],
].filter((t) => t[2]);
const versionB = () => { const tabs = TABS(), now = tabs.find((t) => t[0] === S.tab) || tabs[0];
  return `<div class="one">${top()}${mine()}${ask()}${tabs.length ? `<div class="tabs" role="tablist" aria-label="Profile">${tabs.map(([id, n]) => `<button role="tab" id="tab-${id}" aria-controls="panel" aria-selected="${id === now[0]}" tabindex="${id === now[0] ? 0 : -1}" data-do="tab" data-n="${id}" data-k="tab-${id}">${n}</button>`).join("")}</div>
  <main id="panel" role="tabpanel" aria-labelledby="tab-${now[0]}"><div class="grid">${now[2]}</div></main>` : `<main>${me() ? "" : empty()}</main>`}<div class="foot">${share()}</div></div>`; };

const MONTHS = ["Sep", "Oct", "Nov", "Dec"], LONG = { Sep: "September", Oct: "October", Nov: "November", Dec: "December" };
const when = (d) => MONTHS.indexOf(d.slice(0, 3)) * 40 + parseInt(d.slice(4), 10);
const feed = () => {
  const list = [];
  if (seen("standing")) {
    (P().trophies || []).forEach(([k, v, w, n, of, d], i) => list.push(["records", d, "cup", `${k}: ${v}`, `#${n} of ${of} players · ${w}`, `data-do="cup" data-n="${i}"`, "standing", n < 4]));
    P().season.weeks.forEach(([w, stars, score], i) => list.push(["records", "Dec " + [28, 21, 14][i], "star", `${stars} of 80 stars this Interlink week`, `${w} · score ${score}`, `data-do="week" data-n="${i}"`, "standing"]));
  }
  if (on("dates")) P().miles.forEach(([d, a, b, gold]) => list.push(["firsts", d, "flag", a, b, "", "dates", gold]));
  if (seen("photos")) (P().photos || []).forEach((x, i) => list.push(["photos", x[1], "photo", x[2] || "A photo", "", `data-do="photo" data-n="${i}"`, "photos", 0, x[0]]));
  return list.sort((a, b) => when(b[1]) - when(a[1]));
};
const versionC = () => {
  const all = feed(), kinds = [["all", "All"], ["firsts", "Milestones"], ["records", "Records"], ["photos", "Photos"]].filter(([k]) => k === "all" || all.some((x) => x[0] === k));
  const chip = kinds.some(([k]) => k === S.chip) ? S.chip : "all", list = all.filter((x) => chip === "all" || x[0] === chip), show = S.all ? list : list.slice(0, 9);
  let month = "";
  const rows = show.map(([, d, ic, a, b, act, sw, gold, img], i) => { const m = d.slice(0, 3), head = m === month ? "" : `<h2 class="month">${LONG[month = m]}</h2>`; const tag = act ? "button" : "div";
    return `${head}<${tag} class="post${gold ? " gold" : ""}" ${act} data-k="post${i}"><span class="dot">${svg(I[ic])}</span><span class="say"><time>${d}${on(sw) ? "" : " · only you see this"}</time><strong>${a}</strong>${b ? `<small>${b}</small>` : ""}${img ? `<img loading="lazy" src="${art(img)}" alt="">` : ""}</span></${tag}>`; }).join("");
  const about = [worn(), facts(), places()].join("");
  return `<div class="one">${top()}${mine()}${ask()}<div class="story"><main>${kinds.length > 2 ? `<div class="chips" role="group" aria-label="Show">${kinds.map(([k, n]) => `<button aria-pressed="${k === chip}" data-do="chip" data-n="${k}" data-k="chip-${k}">${n}</button>`).join("")}${seen("runs") ? `<button class="go" data-do="runs" data-k="runs-top">Run History ${svg(I.more)}</button>` : ""}</div>` : ""}
    <div class="feed">${rows || (me() ? "" : empty())}</div>${list.length > 9 ? `<button class="btn full" data-do="all" data-k="all">${S.all ? "Show fewer" : `Show ${list.length - 9} more`}</button>` : ""}</main>
    <aside class="side">${about || ""}${numbers("Last 30 days")}${share()}</aside><div class="under">${cards2()}</div></div></div>`;
};
const cards2 = () => { const got = [cRuns(), cColl(), cBest(), cEgg()].join(""); return got ? `<div class="grid">${got}</div>` : ""; };

/* ---- the Run History page has its own address, so Back works */
const onRuns = () => /^#([abc]-runs|run-history)$/i.test(location.hash);
// a new version takes the place of the old one in the address: Back leaves the page, not the version
const toVersion = () => { if (!PUBLIC) { if (location.hash) location.hash = S.v.toUpperCase(); return; } const u = new URL(location.href); u.hash = S.v.toUpperCase(); location.replace(u.href); };
let told = "";
const tell = () => { const design = S.v.toUpperCase(); if (PUBLIC && design !== told && parent !== window) parent.postMessage({ mockup: "profile", design }, "*"); told = design; };
let spot0 = 0;
const toRuns = () => { spot0 = scrollY; if (sheet.open) sheet.close(); location.hash = `${S.v.toUpperCase()}-runs`; };
addEventListener("hashchange", () => { const v = inHash(); if (v && v !== S.v) { S.v = v; S.all = false; S.chip = "all"; if (sheet.open) sheet.close(); spot0 = 0; } draw(); scrollTo(0, onRuns() ? 0 : spot0); });

/* ---- drawing */
const site = (inner) => `<div class="bar1"><a href="#" data-no class="logo"><img loading="lazy" src="${art(`logo`)}" alt=""><b>AniiLogs</b></a><nav>${["Map", "Aniilog", "Checklists", "Team Builder", "Guides", "Leaderboards", "Profiles"].map((n) => `<button data-no class="${n === "Profiles" ? "now" : ""}">${n}</button>`).join("")}</nav><button class="btn" data-no>${me() ? "Signed in" : "Sign in"}</button></div>
  <p class="about"><strong>Mock-up, made-up players.</strong> ${onRuns() ? "Run History has one layout, the same in all three profile designs." : ABOUT[S.v]}</p><div class="page v-${S.v}">${inner}</div>`;
function draw() {
  const key = document.activeElement?.dataset?.k;
  for (const box of document.querySelectorAll("[data-seg]")) {
    const id = box.dataset.seg;
    box.hidden = PUBLIC && id === "v" && parent !== window;    // the page around the frame has the versions
    box.innerHTML = SEG[id].map(([v, n, more]) => `<button aria-pressed="${S[id] === v}" data-set="${id}" data-v="${v}" data-k="seg-${id}-${v}">${n}${more ? `<span> ${more}</span>` : ""}</button>`).join("");
  }
  $("#app").innerHTML = site(onRuns() ? RunPage.page({ who: S.p, me: me(), shared: on("runs"), name: P().name }) : { a: versionA, b: versionB, c: versionC }[S.v]());
  for (const grid of document.querySelectorAll(".grid")) { const half = [...grid.children].filter((c) => !c.matches(".wide")); if (half.length % 2) half.at(-1).classList.add("wide"); }      // no half-empty row
  if (key && !$("#sheet").open) $(`[data-k="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  tell();
  if (!PUBLIC) try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* not kept */ }
}

let gone;
function toast(text) { const t = $("#toast"); ($("#sheet").open ? $("#sheet") : document.body).append(t); t.textContent = text; t.classList.add("show"); clearTimeout(gone); gone = setTimeout(() => t.classList.remove("show"), 2200); }

/* ---- the sheet: from below on a phone, in the middle on a PC */
const sheet = $("#sheet"); let back = null;
function open(title, body, cls = "") {
  if (!sheet.open) back = document.activeElement?.dataset?.k;
  $("#toast").classList.remove("show"); document.body.append($("#toast"));
  sheet.className = cls;
  sheet.innerHTML = `<header><h2 id="sheet-title">${title}</h2><button class="close" data-do="close" aria-label="Close">${svg(I.x)}</button></header><div class="body">${body}</div>`;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
sheet.addEventListener("close", () => { document.body.append($("#toast")); if (back) $(`[data-k="${CSS.escape(back)}"]`)?.focus({ preventScroll: true }); });
sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
let tier = 0;
const badgeList = () => { const list = P().badges.map((b, i) => [b, i]).filter(([b]) => !tier || b[2] === tier);
  return `<p class="note">${P().badgeCount} of 126 earned. Of a badge with several steps, the highest is shown.</p><div class="chips">${["All", ...TIERS.slice(1)].map((n, i) => !i || P().badges.some((b) => b[2] === i) ? `<button aria-pressed="${tier === i}" data-do="tier" data-n="${i}">${n}</button>` : "").reverse().sort((a, b) => b.includes(">All<") - a.includes(">All<")).join("")}</div><div class="wallb">${list.map(([b, i]) => badge(b, i)).join("")}</div>`; };
const NUM = { "aniimo-point": "How many Aniimo this character caught.", "sparkling-aniimo": "Sparkling Aniimo caught.", "style-points": "Points for clothes and looks.", "prismana-aniimo": "Prismana Aniimo caught.", "crown-gold": "New: read from the same Profile screen as the other numbers.", "crown-silver": "New: read from the same Profile screen as the other numbers." };
const switches = () => { const line = ([id, n, t, , kind]) => `<label class="sw"><span><strong>${n}${kind === "idea" ? ` <em>Only an idea</em>` : ""}</strong><small>${t}</small></span><input type="checkbox" role="switch" id="sw-${id}" data-sw="${id}" ${on(id) ? "checked" : ""}></label>`;
  return `<h3>As today</h3>${SWITCHES.filter((s) => !s[4]).map(line).join("")}<h3>New, off until you turn it on</h3><p class="note">While one is off, aLogs doesn't even send it.${S.p === "full" ? " In this mock-up the full player starts with milestones and runs on, the new one with both off." : ""}</p>${SWITCHES.filter((s) => s[4]).map(line).join("")}
  <h3>Never sent</h3><p class="note">Signature, home and RV names, camp number, visitors, friends, season pass and spending.</p><div class="row"><button class="btn main" data-do="look">See it as a visitor</button><button class="btn" data-do="reset">Put the switches back</button></div>`; };
const photo = (i) => { const all = P().photos, [id, d, t] = all[i]; open(`${d}${t ? ` · ${t}` : ""}`, `<img loading="lazy" src="${art(id)}" alt=""><div class="row"><button class="btn" data-do="photo" data-n="${(i + all.length - 1) % all.length}" id="ph-prev">Previous</button><span>${i + 1} of ${all.length}</span><button class="btn" data-do="photo" data-n="${(i + 1) % all.length}" id="ph-next">Next</button></div><p class="note pad">A stand-in picture. On the site this is a photo aLogs sent from the game.</p>`, "photo"); };
const spot = (n, of) => `<div class="spot"><i style="left:${Math.min(97, n / of * 100)}%"></i></div><p class="ends"><span>First</span><span>Last of ${of.toLocaleString("en-US")}</span></p>`;
const board = `<button class="btn main full" data-no>Open the leaderboard</button>`;

const DO = {
  runs: () => { RunPage.set({}); toRuns(); }, profile: () => { location.hash = S.v.toUpperCase(); },
  runfrom: (n) => { RunPage.openRun(n); toRuns(); setTimeout(() => $(`[data-k="run-${n}"]`)?.scrollIntoView({ block: "center" }), 60); },
  partbest: () => { RunPage.set({ mode: "interlink", part: "2.0", best: true }); toRuns(); }, partall: () => { RunPage.set({ mode: "interlink", part: "2.0" }); toRuns(); },
  runshot: (n) => { const was = document.activeElement?.id, v = RunPage.viewer(n); open(v.title, v.body, "photo"); if (was?.startsWith("ph-")) $("#" + was)?.focus(); },
  close: () => sheet.close(),
  tab: (n) => { S.tab = n; draw(); }, chip: (n) => { S.chip = n; S.all = false; draw(); }, all: () => { S.all = !S.all; draw(); },
  yes: () => { S.sw[S.p].dates = true; draw(); toast("Milestones are on. Visitors see them too."); },
  no: () => { S.no = true; draw(); toast("Not asked again. It stays under What others see."); },
  switches: () => open("What others see", switches(), "sws"),
  look: () => { S.as = "visitor"; sheet.close(); draw(); scrollTo(0, 0); toast("This is what a visitor sees."); },
  reset: () => { const f = start(); S.sw[S.p] = f.sw[S.p]; S.no = false; draw(); open("What others see", switches(), "sws"); toast("The switches are back as at first."); },
  badges: () => { tier = 0; open("Badges", badgeList(), "wide"); },
  tier: (n) => { tier = +n; open("Badges", badgeList(), "wide"); $(`[data-do="tier"][data-n="${n}"]`, sheet)?.focus(); },
  badge: (n) => { const [id, name, t] = P().badges[n]; open(name, `<div class="hero t${t}"><img loading="lazy" src="${art(`b${id}`)}" alt=""></div><dl class="facts">${row("Step", TIERS[t])}${on("dates") ? row("Earned", P().days[n]) : ""}</dl>${on("dates") ? "" : `<p class="note">The day it was earned shows only with "Milestones and playtime" on.</p>`}`); },
  number: (n) => { const [ic, k, v, up] = P().numbers[n]; open(k, `<div class="hero">${pic(ic)}<strong>${v}</strong></div><dl class="facts">${row(`Since ${P().since}`, up || "no change")}</dl><p class="note">${NUM[ic]}</p>`); },
  place: (n) => { const [a, b, nr, of] = P().places[n]; open(a, `<div class="hero"><strong>#${nr}</strong><small>of ${of.toLocaleString("en-US")} players</small></div>${spot(nr, of)}<p class="note">${b}</p>${board}`); },
  cup: (n) => { const [k, v, w, nr, of, d] = P().trophies[n]; open(k, `<div class="hero"><strong>${v}</strong><small>${w}</small></div>${spot(nr, of)}<dl class="facts">${row("Place", `#${nr} of ${of}`)}${row("Day", d)}</dl>${board}`); },
  week: (n) => { const [w, stars, score, ways] = P().season.weeks[n]; open(w, `<div class="big"><p><strong>${stars}</strong><small>of 80 stars</small></p><p><strong>${score}</strong><small>Score</small></p></div>${ways.map(([k, boss, a, of]) => `<p class="way"><span>${k}<small>${boss}</small></span>${bar(a / of * 100, a === of)}<b>${a} / ${of}</b></p>`).join("")}`); },
  land: (n) => { const [k, lv, , a, of, sp, pr] = P().lands[n]; open(k, `<dl class="facts">${row("Aniilog level", lv)}<div><dt>Forms caught</dt><dd>${a} / ${of}</dd>${bar(a / of * 100)}</div><div><dt>Sparkling</dt><dd>${sp}</dd></div><div><dt>Prismana</dt><dd>${pr}</dd></div></dl><p class="note">From the game's Select Aniilog page.</p>`); },
  rv: () => open("RV", `<dl class="facts"><div><dt>Level</dt><dd>${P().rv} / 25</dd>${bar(P().rv * 4)}</div></dl><p class="note">Only the level. The RV's name, camp number and visitors are never sent.</p>`),
  photo: (n) => { const was = document.activeElement?.id; photo(+n); if (was) $("#" + was)?.focus(); },
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("button,a"); if (!b) return;
  if (b.hasAttribute("data-no")) { e.preventDefault(); toast("Not in this mock-up"); }
  else if (b.dataset.set) { const same = S[b.dataset.set] === b.dataset.v; S[b.dataset.set] = b.dataset.v; if (!same) { S.all = false; if (b.dataset.set !== "as") S.chip = "all"; if (b.dataset.set === "p") RunPage.set({}); if (b.dataset.set === "v") { spot0 = 0; toVersion(); } } draw(); if (!same && b.dataset.set !== "as") scrollTo(0, 0); }
  else if (RunPage.DO[b.dataset.do]) { const how = RunPage.DO[b.dataset.do](b.dataset.n); draw(); if (how === "list") $("#rlist").scrollIntoView(); }
  else if (b.dataset.do) DO[b.dataset.do](b.dataset.n);
});
document.addEventListener("input", (e) => { if (e.target.id === "rf-q") RunPage.search(e.target.value); });
document.addEventListener("change", (e) => { const rf = e.target.dataset.rf; if (rf) { RunPage.change(rf, e.target); draw(); $("#rf-" + rf)?.focus({ preventScroll: true }); return; }
  const id = e.target.dataset.sw; if (!id) return; S.sw[S.p][id] = e.target.checked; draw();
  const name = SWITCHES.find((s) => s[0] === id)[1], none = (id === "photos" && !P().photos) || (id === "egg" && !P().egg);
  toast(none ? "This player has none yet" : `${name}: ${on(id) ? "visitors see it" : "hidden from visitors"}`); });
document.addEventListener("keydown", (e) => {
  if (sheet.open && sheet.classList.contains("photo") && /^Arrow(Left|Right)$/.test(e.key)) $(e.key === "ArrowLeft" ? "#ph-prev" : "#ph-next").click();
  if (e.target.role === "tab" && /^Arrow(Left|Right)$/.test(e.key)) { const all = [...document.querySelectorAll("[role=tab]")], next = all[(all.indexOf(e.target) + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length]; next.click(); $(`#${next.id}`).focus(); }
});
draw();
}
