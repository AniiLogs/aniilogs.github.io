"use strict";
// Run History: a list by day, tabs per mode, totals and filters above it, and a run that opens in place.
// mock.js draws it and hands over the clicks: RunPage.card(), .page(), .DO, .change(), .input().
const RunPage = (() => {
  const MODES = { interlink: "Holo-Battle Interlink", sim: "Holo-Battle Sim", egg: "Egg Heist" };
  const SORTS = { played: ["Played", -1], mode: ["Mode", 1], fight: ["Fight", 1], result: ["Result", -1], party: ["Party", -1] };
  const first = () => ({ mode: "", boss: "", week: "", part: "", best: false, q: "", sort: "played", dir: -1, page: 1, size: 20, open: "", more: false });
  let R = first(), who = "full", me = false, shared = true;
  const num = (n) => Math.round(n).toLocaleString("en-US"), many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const icon = (d, c = "") => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const D = { ok: "M9.5 17.5 4 12l1.7-1.7 3.8 3.8L18.3 5.3 20 7z", no: "M5 6.4 6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12z", time: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm1 4v4.6l3.4 2-1 1.7L11 12.7V7z", more: "M9 5l7 7-7 7-1.5-1.5L13 12 7.5 6.5z", star: "M12 2l3 7 7 .6-5.3 4.8 1.7 7.3L12 17.8 5.6 21.7l1.7-7.3L2 9.6 9 9z" };
  const END = { cleared: ["ok", "Cleared"], early: ["ok", "Cleared"], time: ["time", "Time up"], "": ["star", "Finished"] };
  const boss = (r) => r.boss.split(" + ").map((b) => b.replace(/^(Alpha|Omega) /, "").toLowerCase());
  // The heads as the boards use them: all square and cut out. (art.js has some on a white disc, some taller than wide.)
  const head = (name) => `/api/sim-art/head/${/(\d{5})_/.exec(art(`i-${name.toLowerCase()}`))?.[1]}.webp`;
  // A picture in its round place. One that doesn't load leaves the place as it is, or the sign behind it.
  const lost = new Set([""]), crop = (w, h, x, y, part) => { const k = 100 / part; return `width:${(k * 100).toFixed(1)}%;height:${(k * 100 * h / w).toFixed(1)}%;left:${(50 - x * k).toFixed(1)}%;top:${(50 - y * k * h / w).toFixed(1)}%`; };
  const round = (src, cls = "", sign = "", style = "") => `<span class="rd ${cls}">${lost.has(src) ? "" : `<img loading="lazy" draggable="false" src="${src}" alt=""${style && ` style="${style}"`}>`}${sign}</span>`;
  document.addEventListener("error", (e) => { const src = e.target.getAttribute?.("src"); if (src && e.target.closest(".rd")) { lost.add(src); e.target.remove(); } }, true);
  // the heads that are small in their picture, nearer: middle x, y and width, in %
  const NEAR = { stellarys: [50, 52, 76], celestis: [55, 58, 82], panpanta: [50, 60, 80], tubster: [50, 58, 78], stromp: [55, 58, 82], jeburst: [57, 50, 88], scrubbit: [54, 60, 86], irisalis: [55, 42, 76] };
  const face = (name, cls) => { const n = NEAR[name.toLowerCase()]; return round(head(name), cls, "", n && crop(1, 1, ...n)); };
  // A training's final boss: the first one on Easy and Normal, the second one on Hard, Challenge and Trial (the game's own
  // table). Whole figures in very different shapes, so each has its part of the picture: middle x, y and width, in %.
  const FINAL = { Grass: [6, 5], Water: [3, 4], Fire: [1, 2], Earth: [8, 7], Lightning: [10, 9], Dark: [11, 12], Ice: [14, 13] };
  const POSTER = { 1: [811, 900, 58, 28, 62], 2: [900, 660, 56, 42, 50], 3: [707, 900, 54, 27, 82], 4: [825, 900, 60, 42, 78], 5: [542, 900, 52, 30, 100], 6: [647, 900, 62, 26, 72], 7: [900, 671, 51, 47, 66], 8: [900, 622, 70, 48, 62], 9: [614, 900, 48, 26, 76], 10: [569, 900, 50, 28, 96], 11: [756, 900, 47, 30, 74], 12: [896, 900, 47, 42, 66], 13: [900, 786, 60, 36, 62], 14: [900, 560, 62, 47, 60] };
  const trainer = (r) => { const n = FINAL[r.boss.split(" ")[0]]?.[/^(Easy|Normal)$/.test(r.step) ? 0 : 1]; if (!n) return ["", ""];
    return [`/api/sim-art/boss/boss-${n}.webp`, crop(...POSTER[n])]; };
  const pic = (r) => { if (r.mode === "interlink") { const b = boss(r); return b.length > 1 ? `<span class="rpic two">${b.map((n) => face(n)).join("")}</span>` : face(b[0], "rpic"); }
    if (r.mode === "egg") return round(art("egg"), "rpic egg"); const [src, style] = trainer(r); return round(src, "rpic sim", icon(D.time), style); };
  const under = (r) => r.mode === "interlink" ? `Interlink · <span class="nb">${r.week}</span>` : r.mode === "sim" ? `Sim · ${r.step}` : r.step;
  const value = (r) => r.mode === "interlink" ? `${num(r.score)} pts` : r.mode === "sim" ? `${r.floors} floors` : `${num(r.score)} pts`;
  const result = (r) => { const [i, t] = END[r.end]; return `<span class="res ${i}">${icon(D[i])}${t}</span>`; };
  const mine = () => RUNS[who].filter((r) => me || !r.hidden);
  // each boss's best of each week, as the season total counts them; a training's fastest clear
  const shown = () => {
    const asked = R.q.toLowerCase().split(";").map((q) => q.split(/\s+/).filter(Boolean)).filter((q) => q.length);      // several searches, with ;
    const list = mine().filter((r) => (!R.mode || r.mode === R.mode) && (!R.boss || r.boss === R.boss) && (!R.week || r.week === R.week) && (!R.part || r.part === R.part) && (!R.best || r.best)
      && (!asked.length || asked.some((words) => words.every((w) => `${r.boss} ${r.step || ""} ${MODES[r.mode]} ${r.date} ${r.week} ${r.party.map((p) => p.name).join(" ")}`.toLowerCase().includes(w)))));
    const by = { played: (r) => r.sort, mode: (r) => MODES[r.mode], fight: (r) => r.boss, result: (r) => r.score || 0, party: (r) => r.dps }[R.sort];
    return [...list].sort((a, b) => { const x = by(a), y = by(b); return (x < y ? -1 : x > y ? 1 : 0) * R.dir || b.sort - a.sort; });
  };

  /* ---- an opened run: both result pages, then the party */
  const chips = (r) => [r.check === "ok" && ["good", "Verified"], r.check === "wait" && ["", "Pending"], r.news && ["gold", "New best"], r.end === "early" && ["", "Ended early"], r.mate && ["", "Teammate's capture"], r.copies > 1 && ["", `Captured by ${r.copies} players`], r.hidden && ["", "Hidden: only you see it"]].filter(Boolean).map(([c, t]) => `<span class="chip ${c}">${t}</span>`).join("");
  const highlight = (p) => p.high[1] && p.high[0] !== "Total BREAK Damage" ? `${p.high[0]} ${num(p.high[1])}` : p.high[0];
  const screen = (r, kind) => {
    if (kind === "result") return `<span class="screen"><b class="ban">${r.end === "cleared" || r.end === "early" ? "New Best Record" : "Challenge ended"}</b><span class="s3">${r.mode === "interlink" ? `<i><b>${r.stars} ★</b>Challenge Rating</i><i><b>${r.score}</b>Challenge Score</i><i><b>${r.secs}s</b>Challenge Completion Time</i>` : r.mode === "sim" ? `<i><b>${r.floors}</b>Floors</i><i><b>${RUNS.clock(r.secs)}</b>Battle Time</i>` : `<i><b>${r.score}</b>Rank points</i>`}</span>${r.mode === "interlink" ? `<span class="s4">${r.party.map((p, i) => `<i><b>${i + 1}P ${p.name}</b>${highlight(p)}</i>`).join("")}</span>` : ""}</span>`;
    if (kind === "battle") return `<span class="screen"><b class="ban">Battle Data</b><span class="sd">${r.party.map((p, i) => `<i><b>${i + 1}P ${p.name}</b><span>${num(p.dps)}</span><span>${p.breaks == null ? "" : num(p.breaks)}</span><span>${num(p.taken)}</span><span>${num(p.heal)}</span></i>`).join("")}</span></span>`;
    return `<span class="screen"><b class="ban">Party</b><span class="s4">${r.party.map((p) => `<i>${face(p.main)}<b>${p.name}</b>CP ${num(p.cp)}</i>`).join("")}</span></span>`;
  };
  const shots = (r) => r.mode === "egg" ? [["result", "Result"]] : [["result", "Result"], ["battle", "Battle Data"], ["party", "Party"]];
  const fact = (v, t, c = "") => `<p class="${c}"><strong>${v}</strong><small>${t}</small></p>`;
  const results = (r) => r.mode === "interlink" ? fact(`${r.stars} <span>of ${r.of} ★</span>`, "Challenge Rating") + fact(num(r.score), "Challenge Score") + fact(RUNS.clock(r.secs), r.left ? `Completion Time, ${r.left} s left` : "Completion Time")
    : r.mode === "sim" ? fact(RUNS.clock(r.secs), "Battle Time") + fact(r.floors, "Floors") + fact(r.step, "Difficulty") : fact(num(r.score), "Rank points") + fact(r.step, "Rank");
  const line = (p) => { const cell = (l, v, c = "") => `<span class="f ${c}" data-l="${l}">${v}</span>`; return `<li><span class="pl"><strong>${p.name}${p.self ? "<em>captured it</em>" : ""}</strong><small>${highlight(p)}</small></span>
    <span class="ma">${face(p.main)}<span><b>${p.main}</b><small>Lv ${who === "fresh" ? 14 : 60} · CP ${num(p.cp)}</small></span></span><span class="wi">${p.with.join(", ")}</span>
    ${cell("Avg DPS", `<b>${num(p.dps)}</b> <small>${p.pct.toFixed(1)}%</small>`)}${cell("Total Damage", `${p.exact ? "" : "≈ "}${num(p.total)}`)}${cell("BREAK", p.breaks == null ? "–" : num(p.breaks))}${cell("Damage Taken", num(p.taken))}${cell("Healing", num(p.heal))}</li>`; };
  const extra = (r) => { const two = boss(r).length > 1 ? r.boss.split(" + ").map((b, i) => `<p><b>${b}</b> ≈ ${Math.round(r.secs * (i ? 0.42 : 0.58))} s · ≈ ${num(r.dps * r.secs * (i ? 0.44 : 0.56))} damage</p>`).join("") : "";
    const by = r.party.find((p) => p.self); return `<div class="ex"><p><b>Team avg DPS</b> ${num(r.dps)}</p>${r.mode === "interlink" ? "<p><b>Buffs</b> Joint Defense Lv 7 · Coordinated Offensive · Elemental Concerto</p><p><b>Breaks</b> 4</p>" : ""}${two}${r.mode === "interlink" ? `<p><b>Skill uses</b> ${by.name}: ${by.with.map((w, i) => `${w} ${4 + (i * 3) % 5}`).join(" · ")} · ${by.main} 3</p>` : ""}</div>`; };
  const detail = (r) => `<div class="det" id="d-${r.id}">${chips(r) ? `<p class="chipsr">${chips(r)}</p>` : ""}
    <h3>Result</h3><div class="big b3">${results(r)}</div>
    ${r.mode === "egg" ? `<h3>Party</h3><p class="note">${r.party.map((p) => p.name).join(", ")}. Egg Heist's end screen shows no player's numbers.</p>` : `<h3>Battle Data</h3><div class="bd"><p class="hd"><span>Player</span><span>Main Aniimo</span><span>With</span><span>Avg DPS</span><span>Total Damage</span><span>BREAK</span><span>Damage Taken</span><span>Healing</span></p><ul>${r.party.map(line).join("")}</ul></div>${extra(r)}`}
    <h3>Pictures</h3><div class="pics">${shots(r).map(([k, t], i) => `<button data-do="runshot" data-n="${r.id}|${i}" data-k="shot-${r.id}-${i}">${screen(r, k)}<small>${t}</small></button>`).join("")}</div>
    <div class="row"><button class="btn" data-no>Copy link</button><button class="btn" data-no>Comments</button></div></div>`;

  const row = (r, card) => { const open = !card && R.open === r.id; return `<li class="${open ? "open" : ""}"><button class="run" data-do="${card ? "runfrom" : "run"}" data-n="${r.id}" data-k="run-${r.id}" ${card ? "" : `aria-expanded="${open}" aria-controls="d-${r.id}"`}>
    <time>${card || R.sort !== "played" ? r.date : ""}<span>${r.at}</span></time>${pic(r)}<span class="fi"><strong>${r.boss}</strong><small>${under(r)}</small></span><span class="pt" title="${r.party.map((p) => p.name).join(", ")}">${r.party.map((p) => face(p.main)).join("")}</span>${result(r)}
    <span class="va"><b>${value(r)}</b>${r.stars != null ? `<small>${r.stars} ★</small>` : ""}</span><span class="se">${r.secs ? RUNS.clock(r.secs) : ""}</span><span class="dp">${r.dps ? num(r.dps) : ""}</span>${r.best ? `<em class="mark">${icon(D.star)}Best</em>` : ""}${icon(D.more, "turn")}</button>${open ? detail(r) : ""}</li>`; };

  /* ---- the page */
  const pick = (id, label, now, list) => `<label><span>${label}</span><select id="rf-${id}" data-rf="${id}">${list.map(([v, t]) => `<option value="${v}"${String(v) === String(now) ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;
  const count = (key, all) => { const m = new Map(); for (const r of all) if (r[key]) m.set(r[key], (m.get(r[key]) || 0) + 1); return [...m]; };
  const list = () => {
    const all = shown(), pages = Math.max(1, Math.ceil(all.length / R.size)); R.page = Math.min(R.page, pages);
    const from = (R.page - 1) * R.size, cut = all.slice(from, from + R.size);
    if (!all.length) return `<div class="none"><h3>No runs match</h3><p>Nothing was sent that fits these filters.</p><button class="btn main" data-do="runclear" data-k="runclear">Clear the filters</button></div>`;
    const head = (k, t, c = "") => `<button class="${c}" data-do="runsort" data-n="${k}" data-k="rs-${k}">${t}${R.sort === k ? `<i>${R.dir < 0 ? "▾" : "▴"}</i>` : ""}</button>`;
    let day = ""; const blocks = [];
    for (const r of cut) { if (R.sort === "played" ? r.date !== day : !blocks.length) { day = r.date; const of = all.filter((x) => x.date === day); blocks.push([R.sort === "played" ? `<h2 class="day"><span>${day}</span><small>${many(of.length, "run")}, ${of.filter((x) => /cleared|early/.test(x.end)).length} cleared</small></h2>` : "", []]); } blocks.at(-1)[1].push(row(r)); }
    const go = (n, t, off, on) => `<button data-do="runpage" data-n="${n}" data-k="rp-${t}" ${off ? "disabled" : ""} ${on ? 'aria-current="page"' : ""}>${t}</button>`;
    const nums = [...new Set([1, R.page - 1, R.page, R.page + 1, pages])].filter((n) => n > 0 && n <= pages);
    return `<p class="sum">${from + 1}–${from + cut.length} of ${many(all.length, "run")}</p><div class="hdr">${head("played", "Played")}${head("fight", "Fight", "wide2")}<span class="party">Party</span><span>Ended</span>${head("result", "Result", "end")}<span class="end">Time</span>${head("party", "Team DPS", "end")}</div>
      ${blocks.map(([h, rows]) => `${h}<ul class="runs">${rows.join("")}</ul>`).join("")}
      ${pages > 1 ? `<nav class="pager" aria-label="Pages">${go(R.page - 1, "Previous", R.page < 2)}${nums.map((n, i) => `${i && n - nums[i - 1] > 1 ? "<span>…</span>" : ""}${go(n, n, false, n === R.page)}`).join("")}${go(R.page + 1, "Next", R.page >= pages)}</nav>` : ""}`;
  };
  const tiles = () => { const all = shown(), top = (k) => Math.max(0, ...all.map((r) => (r.mode === "sim" && k === "score" ? 0 : r[k] || 0)));
    return fact(all.length, all.length === 1 ? "Run" : "Runs") + fact(all.filter((r) => /cleared|early/.test(r.end)).length, "Cleared") + fact(all.filter((r) => r.best).length, "Best runs") + fact(top("dps") ? num(top("dps")) : "–", "Best team DPS"); };
  const page = (o) => {
    who = o.who; me = o.me; shared = o.shared;
    const back = `<button class="link back" data-do="profile" data-k="back">${icon(D.more, "flip")}${o.name}</button>`;
    if (!shared && !me) return `<div class="one"><section class="card rh"><h1 class="rt">Run History</h1><div class="none"><h3>${o.name} keeps their runs private</h3><p>Runs are private until a player shares them.</p>${back}</div></section></div>`;
    const all = mine(), modes = ["interlink", "sim", "egg"].filter((k) => all.some((r) => r.mode === k)), some = [R.boss, R.week, R.part, R.best, R.q].filter(Boolean).length;
    return `<div class="one"><section class="card rh">${back}<h1 class="rt">Run History</h1>
      <p class="note">${me ? `${shared ? "Public: visitors to your profile see this too." : "Private: only you see this."} Only runs aLogs sent to AniiLogs; your full record stays on your PC.` : "The runs aLogs sent for this player, also from teammates' apps."}</p>
      <div class="rtabs" role="group" aria-label="Mode">${[["", "All"], ...modes.map((k) => [k, k === "interlink" ? "Interlink" : k === "sim" ? "Sim" : "Egg Heist"])].map(([k, t]) => `<button aria-pressed="${R.mode === k}" data-do="runmode" data-n="${k}" data-k="rm-${k}">${t}</button>`).join("")}</div>
      <div class="big b4" id="rtiles">${tiles()}</div>
      ${R.best || R.part ? `<p class="scope"><strong>${R.best ? "Best runs" : "Runs"}${R.part ? ` of Season ${R.part}` : ""}</strong>${R.best ? " (each boss's best of each week, as the season total counts them)" : ""} · <button class="link" data-do="runall" data-k="runall">Show all runs</button></p>` : ""}
      <div class="fil"><label class="q"><span>Search, several with ;</span><input type="search" id="rf-q" value="${R.q.replace(/[&"<]/g, "")}" placeholder="Boss, teammate, date" autocomplete="off" maxlength="200"></label>
        <button class="btn fb" data-do="runmore" data-k="runmore" aria-expanded="${R.more}">Filters${some ? ` (${some})` : ""}</button>
        <div class="fm${R.more ? " show" : ""}">${pick("part", "Season", R.part, [["", "All seasons"], ...count("part", all).map(([v, n]) => [v, `Season ${v} (${n})`])])}${pick("week", "Week", R.week, [["", "All weeks"], ...count("week", all).map(([v, n]) => [v, `${v} (${n})`])])}${pick("boss", "Boss", R.boss, [["", "All bosses"], ...count("boss", all).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([v, n]) => [v, `${v} (${n})`])])}
        ${pick("sort", "Sort by", `${R.sort}|${R.dir}`, Object.entries(SORTS).flatMap(([k, [t, d]]) => [d, -d].map((x) => [`${k}|${x}`, k === "played" ? (x < 0 ? "Newest first" : "Oldest first") : `${{ party: "Team DPS" }[k] || t}, ${k === "mode" || k === "fight" ? (x > 0 ? "A to Z" : "Z to A") : x < 0 ? "highest first" : "lowest first"}`])))}${pick("size", "Per page", R.size, [20, 30, 50].map((n) => [n, n]))}
        <label class="ck"><input type="checkbox" id="rf-best" data-rf="best" ${R.best ? "checked" : ""}><span>Best runs only</span></label></div></div>
      <div id="rlist">${list()}</div></section></div>`;
  };
  const card = (o) => { who = o.who; me = o.me; const all = mine(); return `<ul class="runs">${all.slice(0, o.few || 5).map((r) => row(r, true)).join("")}</ul><button class="btn full" data-do="runs" data-k="runs">Run History, all ${all.length} runs</button>`; };
  const set = (o) => { R = { ...first(), size: R.size, ...o }; };
  const fresh = () => { const l = document.getElementById("rlist"); if (l) { l.innerHTML = list(); document.getElementById("rtiles").innerHTML = tiles(); } };
  const DO = {
    run: (n) => { R.open = R.open === n ? "" : n; return "keep"; }, runmode: (n) => { R.mode = n; R.boss = R.week = ""; R.page = 1; },
    runsort: (n) => { R.dir = R.sort === n ? -R.dir : SORTS[n][1]; R.sort = n; R.page = 1; }, runpage: (n) => { R.page = +n; R.open = ""; return "list"; },
    runclear: () => set({ mode: R.mode }), runall: () => { R.best = false; R.part = ""; R.page = 1; }, runmore: () => { R.more = !R.more; },
  };
  const change = (id, el) => { if (id === "best") R.best = el.checked; else if (id === "sort") { [R.sort, R.dir] = el.value.split("|"); R.dir = +R.dir; } else R[id] = id === "size" ? +el.value : el.value; if (id === "part") R.week = ""; R.page = 1; };
  const viewer = (n) => { const [id, i] = n.split("|"), r = RUNS[who].find((x) => x.id === id), all = shots(r); return { title: `${r.boss} · ${all[+i][1]}`, body: `${screen(r, all[+i][0])}${all.length < 2 ? "" : `<div class="row"><button class="btn" data-do="runshot" data-n="${id}|${(+i + all.length - 1) % all.length}" id="ph-prev">Previous</button><span>${+i + 1} of ${all.length}</span><button class="btn" data-do="runshot" data-n="${id}|${(+i + 1) % all.length}" id="ph-next">Next</button></div>`}<p class="note pad">Drawn for this mock-up. On the site this is the picture aLogs sent.</p>` }; };
  return { page, card, set, DO, change, search: (v) => { R.q = v.slice(0, 200); R.page = 1; fresh(); }, viewer, openRun: (id) => set({ open: id, size: R.size, page: 1 }), pageOf: (id, w) => { who = w; const at = shown().findIndex((r) => r.id === id); R.page = Math.floor(Math.max(0, at) / R.size) + 1; } };
})();
