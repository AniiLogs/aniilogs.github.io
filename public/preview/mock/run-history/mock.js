// The clickable mock-up: one state, one render(), one click handler. Designs A to D share the runs.
{
const $ = id => document.getElementById(id);
const DESIGNS = { a: 'Logbook', b: 'Boss shelf', c: 'Journal', d: 'Side by side' };
const TEXT = { c: ['✓', 'Cleared'], n: ['✕', 'Not cleared'], u: ['?', 'Unknown'], p: ['❚❚', 'Not finished'] };
const fresh = first => ({ design: 'b', view: 'main', kind: I, group: '', open: '', who: 'Mika', on: true, off: [], earlier: true, first, next: 0, more: 0,
  runs: first ? [] : BASE.slice(), f: { kind: '', boss: '', res: '', time: '' }, back: 'main', news: '', anim: false, scroll: {} });
// the page around it (/preview/run-history/) says in the address which design to open, and is told which one is shown
const asked = () => { const k = location.hash.slice(1).toLowerCase(); return Object.hasOwn(DESIGNS, k) ? k : ''; };
const tell = () => { if (parent !== window) parent.postMessage({ mockup: 'run-history', design: S.design.toUpperCase() }, '*'); };
let S = fresh(false), whole = false, zoomed = false, timer = 0;

// ---- numbers
const time = s => s ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : '–';
const many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const group = r => r.sim ? r.b : r.b + weekOf(r.n);
const mine = () => S.runs.filter(r => r.who === S.who).sort((x, y) => y.n - x.n || (x.at < y.at ? 1 : -1));
const shown = () => mine().filter(r => !S.off.includes(r.kind) && (S.earlier || !r.earlier));
const run = id => S.runs.find(r => r.id === id);
function stat(all) { // earlier runs are left out of attempts and shares: their failures weren't always written down
  const l = all.filter(r => !r.earlier), c = l.filter(r => r.res === 'c').length, n = l.filter(r => r.res === 'n').length;
  const t = all.filter(r => r.res === 'c').map(r => r.s);
  return { a: l.length, c, n, u: l.length - c - n, share: c + n ? Math.round(100 * c / (c + n)) : 0, best: t.length ? Math.min(...t) : 0,
    dps: Math.max(0, ...all.map(r => r.dps)), old: all.length - l.length, oldc: t.length - c };
}
const groups = l => { const m = new Map(); l.forEach(r => { const g = group(r); m.has(g) ? m.get(g).push(r) : m.set(g, [r]); }); return m; };
const isBest = r => r.res === 'c' && shown().filter(x => group(x) === group(r) && x.res === 'c').every(x => x.s >= r.s);
const dayName = n => n === 0 ? 'Today' : n === -1 ? 'Yesterday' : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dateOf(n).getDay()];

// ---- small pieces
const act = (a, v = '') => `data-a="${a}" data-v="${v}" role="button" tabindex="0"`;
const pill = (t, a, v = '') => `<button class="pill" data-a="${a}" data-v="${v}">${t}</button>`;
const icon = (k, px = 18) => `<span class="i ${k}" style="width:${px}px;height:${px}px;font-size:${px * (k === 'p' ? .4 : .62)}px">${TEXT[k][0]}</span>`;
const result = r => `<span class="r ${r.res}">${icon(r.res)}${TEXT[r.res][1]}</span>`;
const pic = (r, px) => `<span class="head" style="width:${px}px;height:${px}px${r.sim ? `;background-image:url(${scene(B[r.b][2])})` : ''}">${r.sim ? '' : `<img src="${face(B[r.b][1])}" alt="">`}</span>`;
const tags = r => (isBest(r) ? ' <span class="best">★ Best</span>' : '') + (S.news === r.id ? ' <span class="newt">New</span>' : '');
const last = r => r.sim ? 'Level ' + r.level : r.res === 'c' ? r.stars + ' ★' : r.hp + '% left';
const sel = (id, label, opts, now) => `<select class="sel" id="${id}" aria-label="${label}">${opts.map(([v, t]) => `<option value="${v}" ${v === now ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
const who = () => sel('who', 'Character', [['Mika', 'Character: Mika'], ['Juno', 'Character: Juno']], S.who);
const top = (title, right, back) => `<div class="top"><div class="lft">${back || ''}<h1>${title}</h1></div><div class="row">${right}</div></div>`;
const shot = r => `<b>${r.res === 'c' ? time(r.s) : TEXT[r.res][1]}</b>${r.res === 'c' ? 'Cleared' : r.why}`;
function detail(r) {
  const p = r.earlier ? '<div class="shot"><span>No picture was kept<br>of earlier runs</span></div>'
    : `<div class="shot" ${act('picture', r.id)} aria-label="Result picture" style="background-image:url(${scene(B[r.b][2])})"><span>${shot(r)}</span></div>`;
  return `<div class="det">${p}<div class="team"><div class="mut sm"><span></span><span>Team</span><span class="num">${r.sim ? '' : 'Avg. DPS'}</span><span class="num">${r.sim ? '' : 'Damage'}</span></div>${r.team.map(m =>
    `<div><span class="head" style="width:20px;height:20px"><img src="${face(m.a)}" alt=""></span><span>${m.who}</span><span class="num">${r.sim ? '' : (r.dps * m.x / 100).toFixed(1) + 'k'}</span><span class="num mut">${r.sim ? '' : m.x + '%'}</span></div>`).join('')}</div>
    <div class="acts"><span class="mut sm">${r.sim ? `Level ${r.level} of 8 reached` : r.res === 'c' ? 'Rating ' + r.stars + ' ★' : r.hp + '% of the boss\'s health was left'}${r.why ? ' · ' + r.why : ''}</span>${r.earlier ? '' : pill('Picture', 'picture', r.id)}${pill('Delete', 'delete', r.id)}</div></div>`;
}
const cls = r => `ln ${S.open === r.id ? 'open' : ''} ${S.anim && S.news === r.id ? 'fresh' : ''}`;
const arrow = r => `<span class="mut">${S.open === r.id ? '▾' : '▸'}</span>`;
const row = (r, kind) => `<div class="${cls(r)} ${kind}" id="r-${r.id}" ${act('open', r.id)} aria-expanded="${S.open === r.id}"><span class="mut num l">${dm(r.n)}, ${r.at}</span><div>${result(r)}${tags(r)}${r.why ? ` <span class="mut sm why">${r.sim ? "On level " + r.level : r.why}</span>` : ''}</div><span class="num">${time(r.s)}</span><span class="num">${r.dps ? r.dps.toFixed(1) + 'k' : '–'}</span><span class="num mut">${last(r)}</span>${arrow(r)}</div>${S.open === r.id ? detail(r) : ''}`;
const nothing = (h, p, b = '') => `<div class="none"><h3>${h}</h3><p>${p}</p>${b}</div>`;
const empty = () => S.off.length === 3 ? nothing('Every kind is switched off', 'Nothing is written down. What was recorded stays on this PC and comes back with its switch.', pill('Open the options', 'view', 'options'))
  : nothing('Your runs will show up here', 'Play as usual. When a fight or a Sim run ends, aLogs writes it down by itself, cleared or not. It stays on this PC.', pill('What gets recorded', 'view', 'options'));

function chart(l, W, H) { // oldest to newest, at most the newest 14
  l = l.slice(0, 14).reverse();
  const n = l.length, base = H - 18, k = (base - 14) / 100, step = Math.min(60, (W - 64) / Math.max(1, n - 1)), sim = l[0].sim, x = i => 52 + i * step;
  let g = [0, 50, 100].map(v => `<line x1="30" x2="${W}" y1="${base - v * k}" y2="${base - v * k}" stroke="var(--line)" stroke-opacity=".5"/><text x="24" y="${base - v * k + 4}" text-anchor="end">${sim ? v * .08 : v}</text>`).join('');
  l.forEach((r, i) => {
    const v = sim ? r.level * 12.5 : 100 - r.hp, y = base - v * k, c = { c: '--accent', u: '--muted', p: '--gold', n: '--coral' }[r.res];
    g += `<g ${act('bar', r.id)} aria-label="${dm(r.n)}, ${r.at}: ${TEXT[r.res][1]}"><title>${dm(r.n)}, ${r.at}: ${TEXT[r.res][1]}, ${sim ? 'level ' + r.level : Math.round(v) + '%'}</title><rect x="${x(i) - 14}" y="0" width="28" height="${H}" fill="transparent"/><path d="M${x(i) - 9} ${base}V${y + 4}q0-4 4-4h10q4 0 4 4V${base}z" fill="var(${c})" fill-opacity="${r.res === 'u' ? .55 : 1}"/><text x="${x(i)}" y="${H - 3}" text-anchor="middle">${TEXT[r.res][0]}</text></g>`;
  });
  return `<h4>How far each attempt got</h4><p>${sim ? 'Level reached of 8' : 'Share of the boss\'s health taken off, in %'}, oldest to newest. Tap a bar.</p><svg width="${W}" height="${H}">${g}</svg>`;
}
function facts(l) {
  const o = l.filter(r => !r.earlier).reverse(), i = o.findIndex(r => r.res === 'c'), s = stat(o);
  return [['First clear', i < 0 ? (o.length ? 'Not yet' : 'Earlier run') : 'Attempt ' + (i + 1)], ['Since then', i < 0 || o[i].s === s.best ? '–' : (o[i].s - s.best < 60 ? o[i].s - s.best + ' s' : time(o[i].s - s.best)) + ' faster'],
    l[0].sim ? ['Highest level', Math.max(...l.map(r => r.level)) + ' of 8'] : ['Best team DPS', stat(l).dps.toFixed(1) + 'k']];
}
const nums = s => `<div class="nums"><div><b>${s.a || s.old}</b><small>${s.a ? 'attempts' : 'earlier runs'}</small></div><div><b>${s.a ? s.c : s.oldc}</b><small>clears</small></div>${s.a ? `<div><b>${s.share}%</b><small>cleared</small></div>` : ''}<div><b style="color:var(--gold-text)">${time(s.best)}</b><small>best time</small></div></div>`;
const subOf = r => (r.sim ? 'Holo Battle Sim · ' : 'Interlink · ') + r.sub;
const plus = s => s.a && s.old ? `<div class="hint">With ${many(s.old, 'earlier run')} below. They aren't in the attempts or the share.</div>` : '';

// ---- the list with filters: design A, and "All runs" of the others
function logbook(whole) {
  const f = S.f, base = shown().filter(r => !f.kind || r.kind === f.kind), bosses = [...new Set(base.map(r => r.name))].sort();
  const l = base.filter(r => (!f.boss || r.name === f.boss) && (!f.res || r.res === f.res) && (!f.time || (f.time === 'week' ? r.n >= weekOf(0) : r.n >= -26)));
  const s = stat(l), cut = l.slice(0, 40 + S.more * 40), days = new Map();
  cut.forEach(r => days.has(r.n) ? days.get(r.n).push(r) : days.set(r.n, [r]));
  const kinds = [['', 'All'], [I, I], [H, 'Holo Battle Sim'], [P, P]].filter(k => !S.off.includes(k[0]));
  const line = r => `<div class="${cls(r)} la" id="r-${r.id}" ${act('open', r.id)} aria-expanded="${S.open === r.id}"><span class="mut num l">${r.at}</span>${pic(r, 30)}<div><strong>${r.name}${tags(r)}</strong><small>${r.sim ? 'Holo Battle Sim' : I} · ${r.sub}${r.earlier ? ' · earlier run' : ''}</small></div><div>${result(r)}${r.why ? `<small>${r.sim ? 'On level ' + r.level + ' of 8' : r.why}</small>` : ''}</div><span class="num">${time(r.s)}</span><span class="num">${r.dps ? r.dps.toFixed(1) + 'k' : '–'}</span><span class="num mut">${last(r)}</span>${arrow(r)}</div>${S.open === r.id ? detail(r) : ''}`;
  return `<div class="tabs" style="margin:0">${kinds.map(k => `<button data-a="fkind" data-v="${k[0]}" aria-selected="${f.kind === k[0]}">${k[1]}</button>`).join('')}</div>
  ${whole ? `<div class="tiles"><div class="card"><h2>Attempts</h2><p>${s.a}</p></div><div class="card"><h2>Clears</h2><p>${s.c}</p></div><div class="card"><h2>Share of clears</h2><p>${s.c + s.n ? s.share + '%' : '–'}</p><div class="bar"><i style="flex:${s.c};background:var(--accent)"></i><i style="flex:${s.n};background:var(--coral)"></i></div></div><div class="card"><h2>Open, unknown</h2><p>${s.u}</p></div></div>` : '<div style="height:8px"></div>'}
  <div class="fil">${sel('boss', 'Boss', [['', 'Boss: all'], ...bosses.map(b => [b, b])], f.boss)}${sel('res', 'Result', [['', 'Result: all'], ...Object.entries(TEXT).map(([k, t]) => [k, t[1]])], f.res)}${sel('time', 'Time', [['', 'Time: all'], ['week', 'This week'], ['month', 'This month']], f.time)}${who()}</div>
  ${!l.length ? f.kind === P ? soon() : !shown().length ? empty() : nothing('No run fits', 'Nothing was recorded with these filters.', pill('Clear the filters', 'clear'))
    : `<div class="ln la mut sm" style="border:0;padding-bottom:0;background:none"><span></span><span></span><span></span><span>Result</span><span class="num">Time</span><span class="num">Team DPS</span><span class="num">Rating</span><span></span></div>` + [...days].map(([n, d]) =>
      `<div class="day"><span>${dayName(n)}, ${dm(n)}</span><span>${many(d.length, 'run')}, ${many(d.filter(r => r.res === 'c').length, 'clear')}</span></div><div class="list">${d.map(line).join('')}</div>`).join('') + (l.length > cut.length ? `<button class="more" data-a="more">Show ${Math.min(40, l.length - cut.length)} more of ${l.length - cut.length}</button>` : '')}`;
}
const soon = () => nothing('Not recorded yet', 'aLogs can\'t read Pathfinder Challenges yet. Once it can, every duel shows up here, won or lost.');

// ---- design B
function shelf() {
  const l = shown(), kinds = [I, H, P].filter(k => !S.off.includes(k));
  if (!kinds.length) return top('Run History', who() + pill('Options', 'view', 'options')) + empty();
  if (!kinds.includes(S.kind)) S.kind = kinds[0];
  const tile = k => { const s = stat(l.filter(r => r.kind === k)); return `<div class="kind ${S.kind === k ? 'on' : ''}" ${act('kind', k)} aria-pressed="${S.kind === k}"><span class="ring" style="background:conic-gradient(var(--accent) ${s.share}%,var(--line) 0)"><b>${s.a ? s.share + '%' : '–'}</b></span><strong>${k}</strong><small>${k === P ? 'Not recorded yet' : s.a ? many(s.c, 'clear') + ' in ' + many(s.a, 'attempt') : 'No runs yet'}</small></div>`; };
  const card = ([g, x]) => { const s = stat(x), r = x[0]; return `<div class="bc ${S.anim && x.some(r => r.id === S.news) ? 'fresh' : ''}" ${act('group', g)}><div class="art" style="background-image:url(${scene(B[r.b][2])})"></div>${r.sim ? '' : `<img src="${face(B[r.b][1])}" alt="">`}<div class="bt">${s.best ? '★ Best' : 'Not cleared yet'}<b class="num">${s.best ? time(s.best) : ''}</b></div><div class="tx"><strong>${r.name}${x.some(r => r.id === S.news) ? ' <span class="newt">New</span>' : ''}</strong><div class="cn"><span>${r.sim ? r.sub + ' · ' : ''}${many(s.a ? s.c : s.oldc, 'clear')}</span><span>${s.a ? many(s.a, 'attempt') : many(s.old, 'earlier run')}</span></div><div class="pips">${x.slice(0, 9).reverse().map(y => icon(y.res, 17)).join('')}</div></div></div>`; };
  const all = [...groups(l.filter(r => r.kind === S.kind))], secs = new Map();
  all.forEach(e => { const k = S.kind === H ? 'Your trainings' : e[1][0].sub; secs.has(k) ? secs.get(k).push(e) : secs.set(k, [e]); });
  const list = [...secs], cut = list.slice(0, 3 + S.more * 4);
  return top('Run History', who() + pill('All runs', 'all') + pill('Options', 'view', 'options')) + `<div class="kinds">${kinds.map(tile).join('')}</div>`
    + (S.kind === P ? soon() : !all.length ? empty() : cut.map(([k, e], i) => `<div class="sec"><strong>${k}</strong>${i ? '' : '<span class="mut sm">Oldest to newest attempt, left to right</span>'}</div><div class="shelf">${e.map(card).join('')}</div>`).join('')
      + (list.length > cut.length ? `<button class="more" data-a="more">Show ${many(list.length - cut.length, 'earlier week')}</button>` : ''));
}
function boss() {
  const l = shown().filter(r => group(r) === S.group);
  if (!l.length) { S.view = 'main'; return main(); }
  const r = l[0], s = stat(l), b = B[r.b];
  return top('Run History', pill('Export', 'export') + pill('Options', 'view', 'options'), pill('‹ All bosses', 'view', 'main'))
    + `<div class="hero" style="background:linear-gradient(90deg,var(--panel) 36%,transparent 80%),url(${scene(b[2])}) right center/65% auto no-repeat,var(--panel)">${r.sim ? '' : `<img src="${face(b[1])}" alt="">`}<div class="tx"><h3>${r.name}</h3><span class="mut sm">${subOf(r)}</span>${nums(s)}</div></div>
    <div class="ct two"><div>${chart(l, 440, 116)}</div><div class="fx">${facts(l).map(f => `<div>${f[0]}<b>${f[1]}</b></div>`).join('')}</div></div>
    <div class="list">${l.map(x => row(x, 'lb')).join('')}</div>${plus(s)}`;
}

// ---- design C
function journal() {
  const seg = [['', 'All'], [I, I], [H, 'Sim'], [P, 'Pathfinders']].filter(k => !S.off.includes(k[0])), k = S.f.kind;
  const l = shown().filter(r => !k || r.kind === k), s = stat(l), days = new Map(), from = -87; // 1 October is a Thursday
  l.forEach(r => days.has(r.n) ? days.get(r.n).push(r) : days.set(r.n, [r]));
  const cell = n => { const c = (days.get(n) || []).length; return `<i data-a="day" data-v="${n}" title="${dm(n)}: ${many(c, 'run')}" ${c ? `style="background:color-mix(in srgb,var(--accent) ${Math.min(95, 16 + c * 11)}%,var(--panel-2))"` : ''}></i>`; };
  const at = r => `<span class="at ${isBest(r) ? 'pb' : ''} ${S.open === r.id ? 'on' : ''} ${S.anim && S.news === r.id ? 'fresh' : ''}" id="r-${r.id}" ${act('open', r.id)}>${icon(r.res)}<span class="num">${r.res === 'c' ? time(r.s) : r.sim ? 'level ' + r.level + ' of 8' : r.hp + '% left'}</span>${isBest(r) ? '★' : ''}${S.news === r.id ? '<span class="newt">New</span>' : ''}</span>`;
  const day = ([n, d]) => `<div class="d" id="day${n}"><h3>${n ? dayName(n) : 'Tonight'}<span>${dm(n)} · ${many(d.length, 'run')} · ${d.filter(r => r.res === 'c').length} cleared${d[0].earlier ? ' · earlier runs' : ''}</span></h3>${[...groups(d).values()].map(x => `<div class="lane">${pic(x[0], 34)}<div><strong>${x[0].name}</strong><small>${x[0].sim ? 'Sim · ' + x[0].sub : I}</small></div><div class="ch">${x.slice().reverse().map(at).join('')}</div></div>`).join('')}${d.some(r => r.id === S.open) ? pop(run(S.open)) : ''}</div>`;
  const cut = [...days].slice(0, 8 + S.more * 8);
  return top('Run History', who() + pill('Options', 'view', 'options')) + `<div class="seg">${seg.map(x => `<button class="${k === x[0] ? 'on' : ''}" data-a="fkind" data-v="${x[0]}">${x[1]}</button>`).join('')}</div>`
    + (k === P ? soon() : !l.length ? empty() : `<div class="heat"><div><div class="cal"><i style="visibility:hidden"></i><i style="visibility:hidden"></i><i style="visibility:hidden"></i>${Array.from({ length: 88 }, (_, i) => cell(from + i)).join('')}</div><div class="mut sm" style="margin-top:6px">Runs per day since October. Tap a day to jump to it.</div></div><div class="big"><div><b>${s.a}</b><small>attempts</small></div><div><b>${s.c}</b><small>clears</small></div><div><b>${s.c + s.n ? s.share + '%' : '–'}</b><small>cleared</small></div></div></div>
      <div class="tl">${cut.map(day).join('')}</div>${days.size > cut.length ? '<button class="more" data-a="more">Show earlier evenings</button>' : ''}`);
}
const pop = r => `<div class="pop" id="pop"><div class="h"><strong>${r.name}, ${r.at}</strong><span class="mut x" ${act('open', r.id)} aria-label="Close">✕</span></div><div style="margin:4px 0">${result(r)}${isBest(r) ? ' <span class="best">★ your best so far</span>' : ''}</div><div class="k">${r.why ? `<span class="mut">Why</span><span>${r.sim ? 'On level ' + r.level + ' of 8' : r.why}</span>` : ''}<span class="mut">Time</span><b>${time(r.s)}</b>${r.sim ? `<span class="mut">Level</span><b>${r.level} of 8</b>` : `<span class="mut">Team DPS</span><b>${r.dps.toFixed(1)}k</b><span class="mut">${r.res === 'c' ? 'Rating' : 'Boss health'}</span><b>${last(r)}</b>`}<span class="mut">With</span><span>${r.team.slice(1).map(m => m.who).join(', ')}</span></div><div class="row">${r.earlier ? '' : pill('Picture', 'picture', r.id)}${pill('Delete', 'delete', r.id)}</div></div>`;

// ---- design D
function beside() {
  const l = shown(), head = top('Run History', who() + pill('Export', 'export') + pill('Options', 'view', 'options'));
  if (!l.length) return head + empty();
  const g = [...groups(l)], now = weekName(weekOf(0));
  if (!g.some(e => e[0] === S.group)) S.group = g[0][0];
  const it = ([k, x]) => { const s = stat(x); return `<div class="it ${k === S.group ? 'on' : ''} ${S.anim && x.some(r => r.id === S.news) ? 'fresh' : ''}" ${act('pick', k)} aria-pressed="${k === S.group}">${pic(x[0], 30)}<div><strong>${x[0].name}</strong><span class="b1"><i style="width:${s.a ? s.share : 0}%"></i></span></div><span class="mut sm num">${s.a ? s.c + '/' + s.a : s.oldc + ' ✓'}</span></div>`; };
  const part = (t, e) => e.length ? `<h2>${t}</h2>${e.map(it).join('')}` : '';
  const inter = g.filter(e => !e[1][0].sim), old = inter.filter(e => e[1][0].sub !== now), n = 3 + S.more * 6;
  const x = g.find(e => e[0] === S.group)[1], s = stat(x), f = facts(x);
  return head + `<div class="wb"><div class="side">${part('Interlink, this week', inter.filter(e => e[1][0].sub === now))}${part('Earlier weeks', old.slice(0, n))}${old.length > n ? `<button class="pill" style="margin:4px 8px" data-a="more">${old.length - n} more</button>` : ''}${part('Holo Battle Sim', g.filter(e => e[1][0].sim))}${S.off.includes(P) ? '' : '<h2>Pathfinder Challenges</h2><div class="mut sm" style="padding:2px 8px">Not recorded yet</div>'}</div>
    <div><div class="hd">${pic(x[0], 52)}<div><h3>${x[0].name}</h3><span class="mut sm">${subOf(x[0])}</span></div>${nums(s)}</div>
    <div class="ct">${chart(x, 424, 122)}</div>
    <div class="ct" style="display:flex;justify-content:space-between;padding:9px 14px">${f.map(y => `<div class="mut sm">${y[0]}<br><b style="font-size:15px;color:var(--text)">${y[1]}</b></div>`).join('')}</div>
    <div class="list">${x.map(r => row(r, 'ld')).join('')}</div>${plus(s)}</div></div>`;
}

// ---- options
const toggle = (t, d, on, a, v) => `<label class="toggle"><input type="checkbox" id="t-${a}${v ? '-' + [I, H, P].indexOf(v) : ''}" data-t="${a}" data-v="${v}" ${on ? 'checked' : ''}><span></span><div><strong>${t}</strong><small>${d}</small></div></label>`;
function options() {
  const all = S.runs.filter(r => !r.earlier), n = w => S.runs.filter(r => r.who === w).length, old = S.runs.filter(r => r.earlier).length;
  const names = ['Mika', 'Juno'].filter(n), left = k => S.runs.filter(r => r.kind === k && r.who === S.who).length;
  const say = k => S.off.includes(k) ? `Off. ${left(k) ? many(left(k), 'run') + ' of ' + S.who + ' left the tab, but not this PC. They come back with the switch.' : 'It is gone from the tab.'}` : { [I]: 'Every fight against an Interlink boss, cleared or not', [H]: 'Every run from its first level to its end', [P]: 'aLogs can\'t read these duels yet. The tab shows their place.' }[k];
  return top('Run History: options', '', pill('‹ Back', 'back')) + `
  <div class="group"><h2>What to record</h2>${[I, H, P].map(k => toggle(k, say(k), !S.off.includes(k), 'kind', k)).join('')}<p class="hint" style="margin:0">Turning one off takes it out of the tab, and new runs of it aren't written down. What is already recorded stays on this PC.</p></div>
  <div class="group"><h2>Your records</h2><p>${names.length ? names.map(w => many(n(w), 'run') + ' of ' + w).join(', ') + `. The small result pictures take ${(all.length * .064).toFixed(1)} MB.` : 'No runs yet.'} Everything is kept on this PC only and is never sent anywhere, with submissions on or off.</p><div class="row"><button data-a="folder">Open folder</button><button data-a="export">Export as CSV</button></div></div>
  <div class="group"><h2>Earlier runs</h2><p>${old ? `${many(old, 'run')} aLogs already had were taken over on 19 Dec. Unfinished attempts weren't always written down before, so they aren't in the share of clears.` : 'aLogs had no earlier runs to take over.'}</p>${toggle('Show earlier runs', S.earlier ? 'They are marked as earlier runs' : 'Hidden, not deleted', S.earlier, 'earlier', '')}</div>
  <div class="group"><h2>Delete</h2><p>A deleted run is gone for good, with its picture.</p><div class="row"><button data-a="wipe" data-v="who">Delete ${S.who}'s runs…</button><button data-a="wipe" data-v="all">Delete everything…</button></div></div>`;
}
const main = () => ({ a: () => top('Run History', pill('Export', 'export') + pill('Options', 'view', 'options')) + logbook(true), b: shelf, c: journal, d: beside })[S.design]();

function page() {
  if (!S.on) return top('Run History', '') + nothing('Run History is off', 'Nothing is written down. Your records stay on this PC.', pill('Turn it on', 'power'));
  if (S.view === 'options') return options();
  if (S.view === 'all') return top('All runs', pill('Export', 'export') + pill('Options', 'view', 'options'), pill('‹ Back', 'view', 'main')) + logbook(false);
  return S.view === 'boss' && S.design === 'b' ? boss() : main();
}
const nav = () => `<aside class="nav"><div class="brand"><img class="mark" src="/icons/alogs-icon-96.png" alt=""><span>aLogs<small class="brand-sub">Aniiloger's Companion App</small></span></div>
${[['Dashboard'], ['DPS Meter', true], ['Leaderboards', false], ['Run History', S.on], ['Sanctum Helper', true], ['AniiLogs'], ['Photos'], ['General Settings'], ['About']].map(([t, on]) => { const me = t === 'Run History'; return `<button class="${me ? 'is-active' : ''}" data-a="${me ? 'home' : 'other'}" data-v="${t}"><span>${t}</span>${on === undefined ? '' : `<span class="nav-switch" role="switch" aria-label="${t}" aria-checked="${on}" data-a="${me ? 'power' : 'other'}" data-v="${t}"></span>`}</button>`; }).join('')}
<div class="nav-foot"><div class="nav-meter"><span class="dot on"></span> <span>Meter ready</span></div></div></aside>`;

// ---- drawing
const place = () => S.design + S.view + (S.view === 'boss' ? S.group : '');
let drawn = '';
function render() {
  const win = $('win'), old = win.querySelector('main'), f = document.activeElement, key = f && win.contains(f) ? [f.id, f.dataset.a, f.dataset.v] : null;
  if (old) S.scroll[drawn] = old.scrollTop;
  win.innerHTML = nav() + `<main><section class="page">${page()}</section></main>`;
  if (place() !== drawn && zoomed) $('stage').scrollLeft = 220 * .8; // a new page starts at its left edge
  drawn = place();
  win.querySelector('main').scrollTop = S.scroll[drawn] || 0;
  const p = $('pop'), chip = p && $('r-' + S.open);
  if (chip) { p.style.left = Math.max(0, Math.min(chip.offsetLeft, p.parentNode.offsetWidth - 262)) + 'px'; p.style.top = chip.offsetTop + chip.offsetHeight + 6 + 'px'; }
  if (key) [...win.querySelectorAll('[id],[data-a]')].find(e => key[0] ? e.id === key[0] : e.dataset.a === key[1] && e.dataset.v === key[2])?.focus({ preventScroll: true });
  $('designs').innerHTML = Object.entries(DESIGNS).map(([k, t]) => `<button data-design="${k}" aria-pressed="${S.design === k}" title="${t}">${k.toUpperCase()}<span class="nm"> ${t}</span></button>`).join('');
  $('first').setAttribute('aria-pressed', S.first);
  S.anim = false;
}
function size(start) {
  const stage = $('stage'), win = $('win'), fit = Math.min(1, innerWidth / 980), phone = fit < .8;
  const z = phone && !whole ? .8 : fit;
  win.style.zoom = z;
  zoomed = phone && !whole;
  win.classList.toggle('framed', fit === 1);
  win.style.height = Math.max(420, fit === 1 ? Math.min(760, stage.clientHeight - 24) : stage.clientHeight / z) + 'px';
  $('size').hidden = !phone;
  $('size').textContent = whole ? 'Zoom in' : 'Zoom out';
  if (start) stage.scrollLeft = phone && !whole ? 220 * z : 0;
}
function say(t, label, fn) {
  $('say').innerHTML = `<span></span>${label ? ` <button class="pill" style="margin-left:8px">${label}</button>` : ''}`;
  $('say').firstChild.textContent = t;
  if (label) $('say').querySelector('button').onclick = () => { $('say').hidden = true; fn(); };
  $('say').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => $('say').hidden = true, label ? 8000 : 4000);
}
let from = null;
function ask(html, yes) {
  from = document.activeElement;
  $('over').innerHTML = `<div class="over"><div class="dlg" role="dialog" aria-modal="true" aria-label="Question">${html}</div></div>`;
  $('over').onclick = e => { const b = e.target.closest('button'); if (b || e.target.className === 'over') { close(); if (b && b.id === 'yes') yes(); } };
  $('over').querySelector('button').focus();
}
function close() { $('over').innerHTML = ''; if (from && from.isConnected) from.focus({ preventScroll: true }); }
const question = (h, p, yes, fn) => ask(`<h3>${h}</h3><p>${p}</p><div class="row"><button>Keep</button><button class="danger" id="yes">${yes}</button></div>`, fn);
function reveal(id) { const e = $(id); if (e) e.scrollIntoView({ block: 'center', inline: 'nearest' }); }
// opens a run wherever this design shows it
function show(id) {
  const r = run(id);
  if (!r) return;
  S.open = id; S.group = group(r); S.kind = r.kind; S.more = Math.max(S.more, 0); S.f = { kind: '', boss: '', res: '', time: '' };
  S.view = S.design === 'b' ? 'boss' : 'main';
  render(); reveal('r-' + id);
}

// ---- what a tap does
const DO = {
  other: v => say(v + ' is not in this mock-up.'),
  home: () => { S.view = 'main'; render(); },
  power: () => { S.on = !S.on; render(); },
  view: v => { if (v === 'options') S.back = S.view; if (v === 'main' && S.view === 'boss') S.open = ''; S.view = v; render(); },
  back: () => { S.view = S.back === 'options' ? 'main' : S.back; render(); },
  all: () => { S.view = 'all'; S.open = ''; S.more = 0; S.scroll[place()] = 0; render(); },
  kind: v => { S.kind = v; S.more = 0; render(); },
  fkind: v => { S.f.kind = v; S.f.boss = ''; S.open = ''; render(); },
  clear: () => { S.f = { kind: '', boss: '', res: '', time: '' }; render(); },
  more: () => { S.more++; render(); },
  group: v => { S.group = v; S.view = 'boss'; S.open = ''; S.scroll[place()] = 0; render(); },
  pick: v => { S.group = v; S.open = ''; render(); },
  open: v => { S.open = S.open === v ? '' : v; render(); if (S.open) { const e = $('pop') || $('r-' + v).nextElementSibling; const x = $('stage').scrollLeft; e?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (!$('pop')) $('stage').scrollLeft = x; } },
  bar: v => { S.open = v; render(); reveal('r-' + v); },
  day: v => {
    const n = +v, days = [...new Set(shown().filter(r => !S.f.kind || r.kind === S.f.kind).map(r => r.n))], i = days.indexOf(n);
    if (i < 0) return say('No runs on ' + dm(n) + '.');
    while (8 + S.more * 8 <= i) S.more++;
    render(); $('day' + n).scrollIntoView({ block: 'start', inline: 'nearest' });
  },
  picture: v => { const r = run(v); ask(`<h3>${r.name}, ${dm(r.n)} ${r.at}</h3><div class="shot" style="background-image:url(${scene(B[r.b][2])})"><span>${shot(r)}</span></div><p>Here aLogs shows its small copy of the game's result screen. This one is only drawn.</p><div class="row"><button>Close</button></div>`); },
  delete: v => { const r = run(v); question('Delete this run?', `${r.name}, ${dm(r.n)} at ${r.at}: ${TEXT[r.res][1].toLowerCase()}${r.s ? ' after ' + time(r.s) : ''}. ${r.earlier ? 'It' : 'Its picture goes with it, and it'} is gone for good.`, 'Delete the run', () => { S.runs = S.runs.filter(x => x !== r); S.open = ''; render(); say('The run is deleted. The numbers no longer count it.'); }); },
  wipe: v => { const l = S.runs.filter(r => v === 'all' || r.who === S.who); if (!l.length) return say('There are no runs to delete.'); question(v === 'all' ? 'Delete everything?' : `Delete ${S.who}'s runs?`, `${many(l.length, 'run')}${v === 'all' ? ' of every character' : ''} and their pictures are gone for good. New runs are still written down.`, 'Delete ' + many(l.length, 'run'), () => { S.runs = S.runs.filter(r => !l.includes(r)); S.open = ''; render(); say(many(l.length, 'run') + ' deleted. "Start over" above brings the made-up ones back.'); }); },
  folder: () => say('aLogs would open the folder with the records. Not in this mock-up.'),
  export: () => {
    const l = S.view === 'boss' && S.design === 'b' ? shown().filter(r => group(r) === S.group) : shown();
    if (!l.length) return say('There are no runs to export yet.');
    const line = r => [`2026-${dateOf(r.n).getMonth() + 1}-${String(dateOf(r.n).getDate()).padStart(2, '0')} ${r.at}`, r.kind, r.name, r.sub.replace('–', '-'), TEXT[r.res][1], r.s || '', r.dps ? r.dps * 1000 : ''].join(',');
    ask(`<h3>Export as CSV</h3><p>aLogs would ask where to save it and write ${many(l.length, 'run')} of ${S.who} into one table, for Excel or Google Sheets. It starts like this:</p><pre>${['began,kind,boss,week or difficulty,result,time_s,team_dps, …', ...l.slice(0, 4).map(line)].join('\n')}</pre><p>In this mock-up nothing is saved.</p><div class="row"><button>Close</button></div>`);
  },
};
function pickDesign(k) { S.design = k; S.view = 'main'; S.open = ''; S.more = 0; S.f.kind = ''; S.scroll = {}; drawn = ''; render(); tell();
  if (asked() !== k) location.replace('#' + k.toUpperCase()); } // the page beside it can then ask for any design again
addEventListener('hashchange', () => { const k = asked(); if (k && k !== S.design) pickDesign(k); });
document.addEventListener('click', e => {
  const d = e.target.closest('[data-design]'), t = e.target.closest('[data-a]');
  if (d) pickDesign(d.dataset.design);
  else if (t) DO[t.dataset.a](t.dataset.v);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('over').innerHTML) return close();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.a && e.target.tagName !== 'BUTTON') { e.preventDefault(); DO[e.target.dataset.a](e.target.dataset.v); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.t === 'kind') S.off = t.checked ? S.off.filter(k => k !== t.dataset.v) : [...S.off, t.dataset.v];
  else if (t.dataset.t === 'earlier') S.earlier = t.checked;
  else if (t.id === 'who') { S.who = t.value; S.open = ''; S.f.boss = ''; }
  else if (['boss', 'res', 'time'].includes(t.id)) { S.f[t.id] = t.value; S.open = ''; S.more = 0; }
  else return;
  if (S.off.includes(S.f.kind)) S.f.kind = '';
  render();
});
$('ends').onclick = () => {
  if (!S.on) return say('A fight ended. Run History is off, so nothing was written down.');
  const a = NEXT[S.next];
  if (!a) return say('That was the last made-up run. "Start over" brings them back.');
  S.next++;
  const r = make(a, 'n' + S.next, S.who);
  if (S.off.includes(r.kind)) return say(`${r.kind === I ? 'An Interlink fight' : 'A Sim run'} ended. ${r.kind} is off, so nothing was written down.`);
  S.runs.push(r); S.news = r.id; S.anim = true;
  render();
  say(`Written down: ${r.name}, ${TEXT[r.res][1].toLowerCase()}${r.res === 'c' ? ' in ' + time(r.s) : ''}.`, 'Show it', () => show(r.id));
};
const reset = first => { const d = S.design; S = fresh(first); S.design = d; drawn = ''; render(); };
$('first').onclick = () => { reset(!S.first); say(S.first ? 'The first day: nothing recorded yet. Tap "A run ends".' : 'Back to the filled history.'); };
$('again').onclick = () => { reset(false); say('Everything is back as it was.'); };
$('size').onclick = () => { whole = !whole; size(true); };
let wide = innerWidth;
addEventListener('resize', () => { size(innerWidth !== wide); wide = innerWidth; });
S.design = asked() || S.design;
render(); size(true); tell();
}
