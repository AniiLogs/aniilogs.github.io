// The clickable mock-up: one state, one render(), one click handler. Designs A to D share the runs.
{
const $ = id => document.getElementById(id);
const DESIGNS = { a: 'Logbook', b: 'Boss shelf', c: 'Journal', d: 'Side by side' };
const TEXT = { c: ['✓', 'Cleared'], n: ['✕', 'Not cleared'], u: ['?', 'Unknown'], p: ['❚❚', 'Not finished'] };
const HOME = 'C:\\Users\\Mika\\AppData\\Local\\aLogs\\history';
const fresh = first => ({ design: 'a', view: 'main', kind: I, group: '', open: '', who: 'Mika', keep: true, dir: HOME, gone: false, late: 0, parts: { shot: true, shot2: true, mates: true }, off: [], earlier: true, first, next: 0, more: 0,
  runs: first ? [] : BASE.map(r => ({ ...r })), f: { kind: '', boss: '', res: '', time: '' }, back: 'main', tight: false, news: '', anim: false, scroll: {}, kept: {}, lane: {}, cal: false, turned: false, days: 0, range: 'all', from: '', to: '' });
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
const pic = (r, px) => `<span class="head" style="width:${px}px;height:${px}px${r.sim ? `;background-image:url(${ART.back(B[r.b][2])})` : ''}">${r.sim ? '' : `<img src="${ART.head(B[r.b][1])}" alt="">`}</span>`;
const best = r => isBest(r) ? ' <span class="best">★ Best</span>' : '', newt = r => S.news === r.id ? ' <span class="newt">New</span>' : '', tags = r => best(r) + newt(r);
const sent = r => r.sent ? ` <span class="sent" ${act('site', r.id)} title="Also on the leaderboards. Opens it on the site" aria-label="Open it on the site">↗</span>` : '';
const last = r => r.sim ? 'Level ' + r.level : r.res === 'c' ? r.stars + ' ★' : r.hp + '% left';
const sel = (id, label, opts, now) => `<select class="sel" id="${id}" aria-label="${label}">${opts.map(([v, t]) => `<option value="${v}" ${v === now ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
const who = () => sel('who', 'Character', [['Mika', 'Character: Mika'], ['Juno', 'Character: Juno']], S.who);
const top = (title, right, back) => `<div class="top"><div class="lft">${back || ''}<h1>${title}</h1></div><div class="row">${right}</div></div>${S.view === 'options' ? '' : notice()}`;
const shot = r => `<b>${r.res === 'c' ? time(r.s) : TEXT[r.res][1]}</b>${r.res === 'c' ? 'Cleared' : r.why}`;
const n0 = v => String(v).replace(/\B(?=(\d{3})+$)/g, ',');
const cards = r => `<div class="bdc">${r.team.map((m, i) => `<div><b>${i && !r.mates ? '–' : m.who.replace(' (you)', '')}</b>${n0(Math.round(r.dps * m.x * 10))}<small>${n0(m.brk)}<br>${n0(m.taken)}<br>${n0(m.heal)}</small></div>`).join('')}</div>`;
function detail(r) {
  const back = `style="background-image:url(${ART.back(B[r.b][2])})"`, none = t => `<div class="shot no"><span>${t}</span></div>`;
  const one = r.shot ? `<div class="shot" ${act('picture', r.id)} aria-label="Result picture" ${back}><span>${shot(r)}</span></div>` : none('No picture was kept');
  const two = r.sim ? '' : r.shot2 ? `<div class="shot" ${act('picture2', r.id)} aria-label="Battle Data picture" ${back}>${cards(r)}</div>` : none(r.bd ? 'No Battle Data picture was kept' : 'Battle Data: not seen');
  const team = r.mates ? r.team : r.team.slice(0, 1), num = (v, c = '') => `<span class="num ${c}">${v}</span>`;
  const head = r.sim ? '' : '<span>Highlight</span>' + ['Avg. DPS', 'BREAK', 'Taken', 'Healing'].map(t => num(t)).join('');
  const named = S.design === 'a'; // design A as it is in aLogs: the Aniimo by its name, no picture
  const cells = m => r.sim ? '' : `<span class="hl">${n0(m.val)}<small>${m.stat}</small></span>` + (r.bd ? num(n0(Math.round(r.dps * m.x * 10))) + num(n0(m.brk)) + num(n0(m.taken)) + num(n0(m.heal)) : '<span class="ns">not seen</span>');
  return `<div class="det"><div class="shots">${one}${two}</div><div class="team ${r.sim ? 'sim' : ''} ${named ? 'named' : ''}"><div class="mut sm">${named ? '' : '<span></span>'}<span>Team</span>${head}</div>${team.map(m =>
    `<div>${named ? '' : `<span class="head" style="width:20px;height:20px"><img src="${ART.head(m.a)}" alt=""></span>`}<span class="nme">${m.who}${named ? `<small>${m.a}</small>` : ''}</span>${cells(m)}</div>`).join('')}${r.mates ? '' : '<p class="mut sm">Team mates aren\'t kept with this run.</p>'}${r.sim || r.bd ? '' : '<p class="mut sm">The Battle Data page wasn\'t opened, or aLogs couldn\'t read it.</p>'}</div>
    <div class="acts"><span class="mut sm">${r.sim ? `Level ${r.level} of 8 reached` : r.res === 'c' ? 'Rating ' + r.stars + ' ★' : r.hp + '% of the boss\'s health was left'}${r.why ? ' · ' + r.why : ''}</span>${r.sent ? pill('Open on the site ↗', 'site', r.id) : ''}${pill('Delete', 'delete', r.id)}</div></div>`;
}
const cls = r => `ln ${S.open === r.id ? 'open' : ''} ${S.anim && S.news === r.id ? 'fresh' : ''}`;
const arrow = r => `<span class="mut">${S.open === r.id ? '▾' : '▸'}</span>`;
const row = (r, kind) => `<div class="${cls(r)} ${kind}" id="r-${r.id}" ${act('open', r.id)} aria-expanded="${S.open === r.id}"><span class="mut num l">${dm(r.n)}, ${r.at}</span><div>${result(r)}${tags(r)}${sent(r)}${r.why ? ` <span class="mut sm why">${r.sim ? "On level " + r.level : r.why}</span>` : ''}</div><span class="num">${time(r.s)}</span><span class="num">${r.dps ? r.dps.toFixed(1) + 'k' : '–'}</span><span class="num mut">${last(r)}</span>${arrow(r)}</div>${S.open === r.id ? detail(r) : ''}`;
const nothing = (h, p, b = '') => `<div class="none"><h3>${h}</h3><p>${p}</p>${b}</div>`;
const notice = () => (S.keep ? '' : `<div class="noti"><span>New runs aren't kept on this PC. What was kept before is still here.</span><span class="row">${pill('Keep runs on this PC', 'power')}${pill('Your Run History on the site ↗', 'mysite')}</span></div>`)
  + (S.gone ? `<div class="noti"><span>${S.dir} can't be reached. New runs go to a place on this PC and join the rest when it is back${S.late ? ': ' + many(S.late, 'run') + ' so far' : ''}.</span><span class="row">${pill('Try again', 'back2')}</span></div>` : '');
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
const subOf = r => (r.sim ? 'Holo-Battle Sim · ' : 'Interlink · ') + r.sub;
const plus = s => s.a && s.old ? `<div class="hint">With ${many(s.old, 'earlier run')} below. They aren't in the attempts or the share.</div>` : '';

// ---- the list with filters: design A, and "All runs" of the others
const inLine = s => `<div class="line1">${[[s.a, 'attempts'], [s.c, 'clears'], [s.c + s.n ? s.share + '%' : '–', 'cleared'], [s.u, 'unknown']].map(([v, t]) => `<span><b>${v}</b> ${t}</span>`).join('')}</div>`;
const ofBoss = l => `<div class="hd one">${pic(l[0], 46)}<div><h3>${l[0].name}</h3><span class="mut sm">${l[0].sim ? 'Holo-Battle Sim' : new Set(l.map(r => r.sub)).size > 1 ? 'Interlink · every week' : subOf(l[0])}</span></div>${nums(stat(l))}</div>
  <div class="ct two"><div>${chart(l.some(r => !r.earlier) ? l.filter(r => !r.earlier) : l, 440, 104)}</div><div class="fx">${facts(l).map(x => `<div>${x[0]}<b>${x[1]}</b></div>`).join('')}</div></div>`;
function logbook(whole) {
  const f = S.f, base = shown().filter(r => !f.kind || r.kind === f.kind), bosses = [...new Set(base.map(r => r.name))].sort();
  const tries = base.filter(r => (!f.boss || r.name === f.boss) && (!f.time || (f.time === 'week' ? r.n >= weekOf(0) : r.n >= -26))), l = tries.filter(r => !f.res || r.res === f.res);
  const s = stat(l), cut = l.slice(0, 40 + S.more * 40), days = new Map();
  cut.forEach(r => days.has(r.n) ? days.get(r.n).push(r) : days.set(r.n, [r]));
  const kinds = [['', 'All'], [I, I], [H, 'Holo-Battle Sim'], [P, P]].filter(k => !S.off.includes(k[0])), plus = n => n ? `<small>+ ${n} earlier</small>` : '';
  const line = r => `<div class="${cls(r)} la ${whole && S.tight ? 'tt' : ''}" id="r-${r.id}" ${act('open', r.id)} aria-expanded="${S.open === r.id}"><span class="mut num l">${r.at}</span>${pic(r, 30)}<div><strong>${r.name}${whole && S.tight ? best(r).replace('★ Best', '★') : best(r)}${sent(r)}${newt(r)}</strong><small>${whole && S.tight ? (r.sim ? r.sub : '') + (r.earlier ? ' earlier run' : '') : `${r.sim ? 'Holo-Battle Sim' : I} · ${r.sub}${r.earlier ? ' · earlier run' : ''}`}</small></div><div>${result(r)}${r.why ? `<small>${r.sim ? 'On level ' + r.level + ' of 8' : r.why}</small>` : ''}</div><span class="num">${time(r.s)}</span><span class="num">${r.dps ? r.dps.toFixed(1) + 'k' : '–'}</span><span class="num mut">${last(r)}</span>${arrow(r)}</div>${S.open === r.id ? detail(r) : ''}`;
  return `<div class="tabs" style="margin:0">${kinds.map(k => `<button data-a="fkind" data-v="${k[0]}" aria-selected="${f.kind === k[0]}">${k[1]}</button>`).join('')}</div>
  ${whole && f.boss && tries.length ? ofBoss(tries) : whole && S.tight ? inLine(s) : whole ? `<div class="tiles"><div class="card"><h2>Attempts</h2><p>${s.a}</p>${plus(s.old)}</div><div class="card"><h2>Clears</h2><p>${s.c}</p>${plus(s.oldc)}</div><div class="card"><h2>Share of clears</h2><p>${s.c + s.n ? s.share + '%' : '–'}</p><div class="bar"><i style="flex:${s.c};background:var(--accent)"></i><i style="flex:${s.n};background:var(--coral)"></i></div></div><div class="card"><h2>Open, unknown</h2><p>${s.u}</p></div></div>` : '<div style="height:8px"></div>'}
  <div class="fil">${sel('boss', 'Boss', [['', 'Boss: all'], ...bosses.map(b => [b, b])], f.boss)}${sel('res', 'Result', [['', 'Result: all'], ...Object.entries(TEXT).map(([k, t]) => [k, t[1]])], f.res)}${sel('time', 'Time', [['', 'Time: all'], ['week', 'This week'], ['month', 'This month']], f.time)}${who()}${whole ? `<span class="seg dense" role="group" aria-label="List">${[['', 'Normal'], ['1', 'Compact']].map(([v, t]) => `<button data-a="tight" data-v="${v}" class="${S.tight === !!v ? 'on' : ''}" aria-pressed="${S.tight === !!v}">${t}</button>`).join('')}</span>` : ''}</div>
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
  const card = ([g, x]) => { const s = stat(x), r = x[0]; return `<div class="bc ${S.anim && x.some(r => r.id === S.news) ? 'fresh' : ''}" ${act('group', g)}><div class="art" style="background-image:url(${ART.back(B[r.b][2])})"></div>${r.sim ? '' : `<img src="${ART.body(B[r.b][1])}" alt="">`}<div class="bt">${s.best ? '★ Best' : 'Not cleared yet'}<b class="num">${s.best ? time(s.best) : ''}</b></div><div class="tx"><strong>${r.name}${x.some(r => r.id === S.news) ? ' <span class="newt">New</span>' : ''}</strong><div class="cn"><span>${r.sim ? r.sub + ' · ' : ''}${many(s.a ? s.c : s.oldc, 'clear')}</span><span>${s.a ? many(s.a, 'attempt') : many(s.old, 'earlier run')}</span></div><div class="pips">${x.slice(0, 9).reverse().map(y => icon(y.res, 17)).join('')}</div></div></div>`; };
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
    + `<div class="hero" style="background:linear-gradient(90deg,var(--panel) 36%,transparent 80%),url(${ART.back(b[2])}) right center/65% auto no-repeat,var(--panel)">${r.sim ? '' : `<img src="${ART.body(b[1])}" alt="">`}<div class="tx"><h3>${r.name}</h3><span class="mut sm">${subOf(r)}</span>${nums(s)}</div></div>
    <div class="ct two"><div>${chart(l, 440, 116)}</div><div class="fx">${facts(l).map(f => `<div>${f[0]}<b>${f[1]}</b></div>`).join('')}</div></div>
    <div class="list">${l.map(x => row(x, 'lb')).join('')}</div>${plus(s)}`;
}

// ---- design C
function journal() {
  const seg = [['', 'All'], [I, I], [H, 'Sim'], [P, 'Pathfinders']].filter(k => !S.off.includes(k[0])), k = S.f.kind;
  const l = shown().filter(r => !k || r.kind === k), s = stat(l), days = new Map(), from = -87, newest = l.length ? l[0].n : 0; // 1 October is a Thursday
  l.forEach(r => days.has(r.n) ? days.get(r.n).push(r) : days.set(r.n, [r]));
  const cell = n => { const c = (days.get(n) || []).length, d = dateOf(n).getDate(), t = `${dm(n)}: ${many(c, 'run')}`; return c ? `<i data-a="day" data-v="${n}" role="button" tabindex="${n === newest ? 0 : -1}" title="${t}" aria-label="${t}" class="${c > 3 ? 'much' : ''}" style="background:color-mix(in srgb,var(--accent) ${Math.min(95, c > 3 ? 45 + c * 5 : 8 + c * 9)}%,var(--panel-2))">${d}</i>` : `<i title="${t}">${d}</i>`; };
  // the months over the columns, the weekdays beside the rows
  const months = [9, 10, 11].map(m => { const a = Math.round((new Date(2026, m, 1) - TODAY) / 864e5) - from + 3; return `<span style="grid-column:${Math.floor(a / 7) + (a % 7 > 3 ? 2 : 1)}">${MON[m]}</span>`; }).join('');
  const go = (s, t) => `<button class="go go-${s}" data-a="lane" data-v="${s}" tabindex="-1" disabled><span>${t}</span></button>`; // on the line itself, so a finger can start there too
  const at = (r, i, all) => `<span class="at ${isBest(r) ? 'pb' : ''} ${S.open === r.id ? 'on' : ''} ${S.anim && S.news === r.id ? 'fresh' : ''}" id="r-${r.id}" ${act('open', r.id).replace('tabindex="0"', `tabindex="${(all.some(x => x.id === S.open) ? r.id === S.open : i === all.length - 1) ? 0 : -1}"`)} aria-expanded="${S.open === r.id}" aria-label="${r.at}, ${TEXT[r.res][1]}, ${r.res === 'c' ? time(r.s) : r.sim ? 'level ' + r.level + ' of 8' : r.hp + '% left'}">${icon(r.res)}<span class="num">${r.res === 'c' ? time(r.s) : r.sim ? 'level ' + r.level + ' of 8' : r.hp + '% left'}</span>${isBest(r) ? '★' : ''}${S.news === r.id ? '<span class="newt">New</span>' : ''}</span>`;
  const day = ([n, d]) => `<div class="d" id="day${n}"><h3>${n ? dayName(n) : 'Tonight'}<span>${dm(n)} · ${many(d.length, 'run')} · ${d.filter(r => r.res === 'c').length} cleared${d[0].earlier ? ' · earlier runs' : ''}</span></h3>${[...groups(d).values()].map(x => `<div class="lane">${pic(x[0], 34)}<div><strong>${x[0].name}</strong><small>${x[0].sim ? 'Sim · ' + x[0].sub : I}</small></div><div class="line"><div class="ch" data-lane="${laneKey(x[0])}" role="toolbar" aria-label="${x[0].name}: ${many(x.length, 'attempt')}, oldest first"><div class="in">${go('l', '‹<b></b>')}${x.slice().reverse().map(at).join('')}${go('r', '<b></b>›')}</div></div></div></div>`).join('')}${d.some(r => r.id === S.open) ? pop(run(S.open)) : ''}</div>`;
  const cut = [...days].slice(0, 8 + S.more * 8);
  return top('Run History', who() + pill('Options', 'view', 'options')) + `<div class="slim"><div class="seg">${seg.map(x => `<button class="${k === x[0] ? 'on' : ''}" data-a="fkind" data-v="${x[0]}" aria-pressed="${k === x[0]}">${x[1]}</button>`).join('')}</div>${k === P || !l.length ? '' : `<span class="tot"><span><b>${s.a}</b> ${s.a === 1 ? 'attempt' : 'attempts'}</span><span><b>${s.c}</b> ${s.c === 1 ? 'clear' : 'clears'}</span><span${s.u ? ` title="${s.u === 1 ? 'One run with an unknown end is' : s.u + ' runs with an unknown end are'} left out"` : ''}><b>${s.c + s.n ? s.share + '%' : '–'}</b> cleared</span></span><button class="pill calb" data-a="cal" aria-expanded="${S.cal}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 1h1.5v2h5V1H12v2h2v11H2V3h2zM3.5 6.5v6h9v-6z" fill="currentColor"/></svg>Calendar<span aria-hidden="true">${S.cal ? '▴' : '▾'}</span></button>`}</div>`
    + (k === P ? soon() : !l.length ? empty() : `${S.cal ? `<div class="heat"><div class="mon">${months}</div><div class="wd"><span>Mon</span><span>Wed</span><span>Fri</span></div><div class="cal" role="group" aria-label="Days with runs">${'<i class="gap"></i>'.repeat(3)}${Array.from({ length: 88 }, (_, i) => cell(from + i)).join('')}</div><div class="mut sm">Runs per day since October, brighter with more runs. Tap a day to jump to it.</div></div>` : ''}
      <div class="tl">${cut.map(day).join('')}</div>${days.size > cut.length ? '<button class="more" data-a="more">Show earlier evenings</button>' : ''}`);
}
const pop = r => `<div class="pop" id="pop"><div class="h"><strong>${r.name}, ${r.at}</strong><span class="mut x" ${act('open', r.id)} aria-label="Close">✕</span></div><div style="margin:4px 0">${result(r)}${isBest(r) ? ' <span class="best">★ your best so far</span>' : ''}${sent(r)}</div><div class="k">${r.why ? `<span class="mut">Why</span><span>${r.sim ? 'On level ' + r.level + ' of 8' : r.why}</span>` : ''}<span class="mut">Time</span><b>${time(r.s)}</b>${r.sim ? `<span class="mut">Level</span><b>${r.level} of 8</b>` : `<span class="mut">Team DPS</span><b>${r.dps.toFixed(1)}k</b><span class="mut">${r.res === 'c' ? 'Rating' : 'Boss health'}</span><b>${last(r)}</b>`}<span class="mut">With</span><span>${r.mates ? r.team.slice(1).map(m => m.who).join(', ') : 'team mates aren\'t kept'}</span></div><div class="row">${r.shot ? pill('Result', 'picture', r.id) : ''}${r.shot2 ? pill('Battle Data', 'picture2', r.id) : ''}${pill('Delete', 'delete', r.id)}</div>${r.sim || r.bd ? '' : '<div class="mut sm" style="margin-top:6px">Battle Data: not seen</div>'}</div>`;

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
  return head + `<div class="wb"><div class="side">${part('Interlink, this week', inter.filter(e => e[1][0].sub === now))}${part('Earlier weeks', old.slice(0, n))}${old.length > n ? `<button class="pill" style="margin:4px 8px" data-a="more">${old.length - n} more</button>` : ''}${part('Holo-Battle Sim', g.filter(e => e[1][0].sim))}${S.off.includes(P) ? '' : '<h2>Pathfinder Challenges</h2><div class="mut sm" style="padding:2px 8px">Not recorded yet</div>'}</div>
    <div><div class="hd">${pic(x[0], 52)}<div><h3>${x[0].name}</h3><span class="mut sm">${subOf(x[0])}</span></div>${nums(s)}</div>
    <div class="ct">${chart(x, 424, 122)}</div>
    <div class="ct" style="display:flex;justify-content:space-between;padding:9px 14px">${f.map(y => `<div class="mut sm">${y[0]}<br><b style="font-size:15px;color:var(--text)">${y[1]}</b></div>`).join('')}</div>
    <div class="list">${x.map(r => row(r, 'ld')).join('')}</div>${plus(s)}</div></div>`;
}

// ---- how Run History looks: the four designs, each as a small drawing
const LOOKS = { a: 'A list with filters', b: 'A card for each boss', c: 'Evening by evening', d: 'Bosses left, one open' };
const bits = (n, c) => `<i class="${c}"></i>`.repeat(n);
const MINI = {
  a: `<b class="t">${bits(4, 'box')}</b>${`<b class="ro"><i class="o"></i><i class="w"></i><i class="ok"></i></b><b class="ro"><i class="o"></i><i class="w"></i><i class="no"></i></b>`.repeat(2)}`,
  b: `<b class="g">${`<b class="ca"><i class="fig"></i><b><i class="ok"></i><i class="no"></i><i class="ok"></i></b></b>`.repeat(6)}</b>`,
  c: [5, 3, 4].map(n => `<b class="ev"><i class="o"></i><b>${bits(n - 1, 'no')}<i class="ok"></i></b></b>`).join(''),
  d: `<b class="le">${bits(5, 'w')}</b><b class="ri"><b class="ba">${[30, 55, 45, 80, 100].map(h => `<i class="${h === 100 ? 'ok' : 'no'}" style="height:${h}%"></i>`).join('')}</b>${bits(2, 'w')}</b>`,
};
const looks = () => `<div class="group"><h2 id="look-h">How Run History looks</h2><div class="looks" role="radiogroup" aria-labelledby="look-h" aria-describedby="look-p">${Object.entries(DESIGNS).map(([k, t]) =>
  `<label class="look"><input type="radio" name="look" id="look-${k}" data-look="${k}" ${S.design === k ? 'checked' : ''}><span class="mini m-${k}" aria-hidden="true">${MINI[k]}</span><span class="nm2"><strong>${t}</strong>${k === 'a' ? '<em>Default</em>' : ''}</span><small>${LOOKS[k]}</small></label>`).join('')}</div><p class="hint" id="look-p" style="margin:0">All four show the same runs. You can change it at any time.</p></div>`;

// ---- options
const toggle = (t, d, on, a, v) => `<label class="toggle"><input type="checkbox" id="t-${a}${v ? '-' + [I, H, P].indexOf(v) : ''}" data-t="${a}" data-v="${v}" ${on ? 'checked' : ''}><span></span><div><strong>${t}</strong><small>${d}</small></div></label>`;
const MB = { shot: .062, shot2: .071, mates: .0006, run: .0011 };
const size = v => v >= 1 ? v.toFixed(1) + ' MB' : v ? Math.max(1, Math.round(v * 1024)) + ' KB' : 'nothing yet';
const weigh = (l, k) => l.reduce((n, r) => n + (k ? (k === 'run' || r[k] ? MB[k] : 0) : Object.keys(MB).reduce((s, x) => s + (x === 'run' || r[x] ? MB[x] : 0), 0)), 0);
const PARTS = [['shot', 'Result pictures', 'The result screen at the end of a run'], ['shot2', 'Battle Data pictures', 'Interlink\'s second page. Its numbers are always kept'], ['mates', 'Team mates', 'Their names, Aniimo and numbers. Off: only your own line']];
const FOLDERS = [{ dir: HOME, say: 'Where aLogs keeps it by itself' }, { dir: 'D:\\Games\\aLogs runs', say: 'An empty folder on a second drive' }, { dir: 'E:\\Backup\\Run History', say: 'Holds a history already: 38 runs' }];
// ---- your own runs from the site: which ones, how many are missing, one button. They come in as earlier runs
const SEASON2 = dayNo(new Date(2026, 11, 10));
const RANGES = [['all', 'All of them'], ['season', 'Since Season 2'], ['30', 'Last 30 days'], ['7', 'Last 7 days'], ['dates', 'Pick dates']];
const dayOf = v => { const d = new Date(v + 'T00:00'); return v && !isNaN(d) ? dayNo(d) : null; };
function onSite() { // what the site has from the time chosen, and what of it this PC doesn't have
  const a = dayOf(S.from), b = dayOf(S.to), dates = S.range === 'dates';
  if (dates && a === null && b === null) return { no: 'Pick at least one day.' };
  if (dates && a !== null && b !== null && a > b) return { no: '“From” is after “To”.' };
  const within = r => S.range === 'all' || (dates ? (a === null || r.n >= a) && (b === null || r.n <= b) : (S.range === 'season' ? r.n >= SEASON2 : r.n > -S.range));
  const here = S.runs.filter(r => r.who === S.who && r.sent && within(r)), get = S.who === 'Mika' ? WEB.filter(r => within(r) && !run(r.id)) : [];
  return { all: here.length + get.length, get };
}
const pictures = l => l.reduce((n, r) => n + r.shot + r.shot2, 0);
function siteLine() {
  const { no, all, get } = onSite(), whole = S.range === 'all';
  return no || [whole ? `The site has ${all} of your runs.` : '', get.length ? `${many(get.length, 'run')} ${get.length === 1 ? 'isn\'t' : 'aren\'t'} on this PC yet. ${pictures(get)} pictures can be added.` : whole ? 'Everything it has is on this PC.' : all ? 'Everything from this time is on this PC.' : 'The site has none of your runs from this time.'].filter(Boolean).join(' ');
}
const siteBox = () => `<div class="fold web"><strong>Your runs on AniiLogs</strong><div class="tabs" role="group" aria-label="Which runs">${RANGES.map(([k, t]) => `<button data-a="range" data-v="${k}" aria-pressed="${S.range === k}" aria-selected="${S.range === k}">${t}</button>`).join('')}</div>
  ${S.range === 'dates' ? `<div class="days"><label>From <input type="date" id="from" value="${S.from}"></label><label>To <input type="date" id="to" value="${S.to}"></label></div>` : ''}<div class="end"><small role="status">${siteLine()}</small><button data-a="get" ${onSite().no || S.range !== 'all' && !onSite().get.length ? 'disabled' : ''}>Get them</button></div></div>`;
function getThem() {
  const { get } = onSite(), all = pictures(get), end = () => { close(); S.runs = [...S.runs, ...get.map(r => ({ ...r }))]; render(); say(`${many(get.length, 'run')} added. ${all} pictures added.`); };
  if (!get.length) return say('Everything it has is on this PC.');
  let p = 0;
  ask(`<h3>Getting your runs from AniiLogs</h3><p id="step">0 of ${all} pictures</p><div class="bar"><i id="pg" style="flex:0;background:var(--accent)"></i><i id="pr" style="flex:100;background:var(--line)"></i></div><p style="margin-top:12px">You can use aLogs meanwhile. Stop any time: what has arrived stays.</p><div class="row"><button>Stop</button></div>`);
  const id = setInterval(() => { const g = $('pg'); if (!g) { clearInterval(id); return say('Stopped.'); } p += 4; g.style.flex = p; $('pr').style.flex = 100 - p; $('step').textContent = `${Math.round(all * p / 100)} of ${all} pictures`; if (p >= 100) { clearInterval(id); end(); } }, 60);
}
// how long runs are kept: "Always", or days. Runs older than that are named before anything is deleted
function keepFor(n) {
  const old = S.runs.filter(r => r.n < -n), set = () => { S.days = n; S.runs = S.runs.filter(r => !old.includes(r)); if (!run(S.open)) S.open = ''; render(); };
  if (!n || (!old.length && S.days && n >= S.days)) { S.days = n; return render(); }
  render(); // (until the answer the list shows what holds)
  ask(`<h3>Keep runs for ${n} days only?</h3><p>${old.length ? `Runs older than that: ${old.length}. They are deleted for good now, with their pictures, and from now on every run once it is that old. Your runs on the site stay there.` : 'Older ones are deleted for good by themselves, with their pictures. Your runs on the site stay there.'}</p><div class="row"><button>Cancel</button><button class="danger" id="yes">${old.length ? 'Delete for good' : n + ' days'}</button></div>`, set);
}

function options() {
  const l = S.runs, old = l.filter(r => r.earlier).length, web = l.filter(r => r.web).length;
  const kind = k => { const x = l.filter(r => r.kind === k); return k === P ? 'aLogs can\'t read these duels yet. The tab shows their place.' : S.off.includes(k) ? `Off. ${many(x.length, 'run')} left the tab, but not this PC. They come back with the switch.` : { [I]: 'Every fight against an Interlink boss, cleared or not', [H]: 'Every run from its first level to its end' }[k] + ' · ' + size(weigh(x)); };
  return top('Run History: options', '', pill('‹ Back', 'back')) + looks() + `
  <div class="group"><h2>On this PC</h2>${toggle('Keep runs on this PC', S.keep ? 'Every attempt and clear, with the leaderboards on or off. Nothing kept here is ever sent.' : 'New runs aren\'t kept here. The leaderboards have their own switch.', S.keep, 'keep', '')}
    <div class="fold"><div><strong>${S.dir}</strong><small>${S.gone ? 'Can\'t be reached now. New runs wait in a place on this PC.' : l.length ? `${many(l.length, 'run')}, ${size(weigh(l))} with all pictures` : 'No runs yet'}</small></div><button data-a="folder">Open folder</button><button data-a="move">Change…</button></div></div>
  <div class="group"><h2>What is kept</h2><h3>Kinds of runs</h3>${[I, H, P].map(k => toggle(k, kind(k), !S.off.includes(k), 'kind', k)).join('')}<h3>Of each run</h3>${PARTS.map(([k, t, d]) => toggle(t, d + ' · ' + size(weigh(l, k)), S.parts[k], 'part', k)).join('')}<p class="hint" style="margin:0">A run's own result always stays: when, which boss, how it ended, its time and your numbers · ${size(weigh(l, 'run'))}</p></div>
  <div class="group"><h2>Earlier runs</h2>${old ? `<p>${many(old, 'earlier run')} ${old === 1 ? 'was' : 'were'} added. Unfinished attempts weren't always written down before, so earlier runs aren't in the attempts or the share of clears.${web ? ` ${web} of them came from AniiLogs.` : ''}</p>` : ''}${siteBox()}${toggle('Show earlier runs', S.earlier ? 'They are marked as earlier runs' : 'Hidden, not deleted', S.earlier, 'earlier', '')}</div>
  <div class="group"><h2>Delete</h2><p>A deleted run is gone for good, with its picture.</p>
    <div class="fold"><div><strong>How long runs are kept</strong><small>Older ones are deleted for good by themselves, with their pictures. Your runs on the site stay there.</small></div>${sel('days', 'How long runs are kept', [['0', 'Always'], ...[7, 14, 30, 60, 90, 180, 365].map(n => [String(n), n + ' days'])], String(S.days))}</div>
    <div class="row"><button data-a="wipe" data-v="who">Delete ${S.who}'s runs…</button><button data-a="wipe" data-v="all">Delete everything…</button></div></div>`;
}
// a part switched off: what is kept of it already is a question of its own
function dropPart(k) {
  const l = S.runs.filter(r => r[k]), t = PARTS.find(p => p[0] === k)[1];
  if (!l.length) return;
  ask(`<h3>${t}: off for new runs</h3><p>${many(l.length, 'run')} already ${l.length === 1 ? 'has' : 'have'} them, ${size(weigh(l, k))}. Remove those too? That can't be undone. The runs themselves stay.</p><div class="row"><button>Keep them</button><button class="danger" id="yes">Remove them</button></div>`, () => { l.forEach(r => r[k] = false); render(); say('Removed from ' + many(l.length, 'run') + '.'); });
}
function picked(f) {
  const n = S.runs.length, w = size(weigh(S.runs)), there = f.dir.startsWith('E:');
  const go = move => {
    const old = S.dir, had = S.runs, add = there && !had.some(r => r.id[0] === 'x') ? ELSE.map(r => ({ ...r })) : [];
    const end = () => { S.dir = f.dir; S.gone = false; S.late = 0; S.kept[old] = move ? [] : had; S.runs = [...(S.kept[f.dir] || []), ...(move ? had : []), ...add]; S.open = ''; close(); render(); say(move ? `Moved, compared, and only then removed from the old folder. ${add.length ? many(add.length, 'run') + ' that were there stayed.' : ''}` : 'Runs are kept there from now on. The old folder is as it was: choose it again to see its runs.'); };
    if (!move || !n) return end();
    let p = 0;
    ask(`<h3>Moving ${many(n, 'run')}</h3><p id="step">Copying…</p><div class="bar"><i id="pg" style="flex:0;background:var(--accent)"></i><i id="pr" style="flex:100;background:var(--line)"></i></div><p style="margin-top:12px">The old folder stays whole until everything is compared. Stop any time: nothing is lost, and you can try again.</p><div class="row"><button>Stop</button></div>`);
    const id = setInterval(() => { const g = $('pg'); if (!g) { clearInterval(id); return say('Stopped. Everything is still in ' + old + '.'); } p += 4; g.style.flex = p; $('pr').style.flex = 100 - p; $('step').textContent = p < 60 ? 'Copying…' : p < 95 ? 'Comparing…' : 'Removing the old copy…'; if (p >= 100) { clearInterval(id); end(); } }, 90);
  };
  if (S.gone) return ask(`<h3>${S.dir} can't be reached</h3><p>Its runs can't be moved now. They stay there, and you can choose that folder again when it is back. New runs are kept in ${f.dir}.</p><div class="row"><button>Cancel</button><button class="danger" id="yes">Use the new folder</button></div>`, () => go(false));
  if (!n) return go(false);
  ask(`<h3>Move your runs too?</h3><p>${many(n, 'run')}, ${w}, to <b>${f.dir}</b>.${there ? ' That folder holds a history already. It is read, nothing in it is overwritten, and both show up together.' : ''}</p><div class="row"><button>Cancel</button><button data-go="leave">Leave them</button><button class="danger" id="yes">Move them</button></div>`, () => go(true));
  $('over').querySelector('[data-go]').onclick = e => { e.stopPropagation(); close(); go(false); };
}
const main = () => ({ a: () => top('Run History', pill('Export', 'export') + pill('Options', 'view', 'options')) + logbook(true), b: shelf, c: journal, d: beside })[S.design]();

function page() {
  if (S.view === 'options') return options();
  if (S.view === 'all') return top('All runs', pill('Export', 'export') + pill('Options', 'view', 'options'), pill('‹ Back', 'view', 'main')) + logbook(false);
  return S.view === 'boss' && S.design === 'b' ? boss() : main();
}
const nav = () => `<aside class="nav"><div class="brand"><img class="mark" src="alogs-mark.png" alt=""><span>aLogs<small class="brand-sub">Aniiloger's Companion App</small></span></div>
${[['Dashboard'], ['DPS Meter', true], ['Leaderboards', true], ['Run History'], ['Sanctum Helper', true], ['AniiLogs'], ['Photos'], ['General Settings'], ['About']].map(([t, on]) => { const me = t === 'Run History'; return `<button class="${me ? 'is-active' : ''}" data-a="${me ? 'home' : 'other'}" data-v="${t}"><span>${t}</span>${on === undefined ? '' : `<span class="nav-switch" role="switch" aria-label="${t}" aria-checked="${on}" data-a="other" data-v="${t}"></span>`}</button>`; }).join('')}
<div class="nav-foot"><div class="nav-meter"><span class="dot on"></span> <span>Meter ready</span></div></div></aside>`;

// ---- the attempts of one evening on one boss (design C): one line that scrolls. A finger and Shift + wheel do it by
// themselves; the mouse drags, the arrows go on by what is in sight. It starts at the newest one, on the right.
const laneKey = r => S.who + r.n + group(r), calm = matchMedia('(prefers-reduced-motion: reduce)');
const EDGE = 58; // what an arrow and its fade cover
let glide = null, drag = null, dragged = false;
const lanes = () => [...$('win').querySelectorAll('.ch')], chips = ch => [...ch.querySelectorAll('.at')];
const far = ch => Math.max(0, ch.scrollWidth - ch.clientWidth);
const scale = e => e.getBoundingClientRect().width / e.offsetWidth || 1; // the window can be zoomed out
function tidy(ch) { // the arrows: only where there is more, with how many
  const at = ch.scrollLeft, end = far(ch), line = ch.parentNode, l = at > 2, r = at < end - 2, seen = at + ch.clientWidth;
  line.classList.toggle('long', end > 2);
  const count = (side, on, n) => { const b = line.querySelector('.' + side); b.disabled = !on; if (!on) return; b.querySelector('b').textContent = n; b.setAttribute('aria-label', many(n, side === 'go-l' ? 'earlier attempt' : 'later attempt')); };
  const mid = c => c.offsetLeft + c.offsetWidth / 2;
  count('go-l', l, Math.max(1, chips(ch).filter(c => mid(c) < at + (l ? EDGE - 12 : 0)).length));
  count('go-r', r, Math.max(1, chips(ch).filter(c => mid(c) > seen - (r ? EDGE - 12 : 0)).length));
  if (ch.querySelector('.on')) popAt();
}
const keepPlace = (ch, x) => { if (x >= far(ch) - 2) delete S.lane[ch.dataset.lane]; else S.lane[ch.dataset.lane] = x; };
// Whole pixels for the line and what is on it, and its end from beyond it: with a part of a pixel left over, the browser
// holds the right end for not quite reached, and a finger's next swipe there is lost.
const END = 1e6;
function sharp(all) {
  const z = +$('win').style.zoom || 1, w = e => e.getBoundingClientRect().width;
  all.forEach(ch => ch.style.width = ch.firstChild.style.width = '');
  all.filter(ch => far(ch) > 2).map(ch => [ch, w(ch), w(ch.firstChild)]).forEach(([ch, a, b]) => { ch.style.width = Math.floor(a) / z + 'px'; ch.firstChild.style.width = Math.ceil(b) / z + 'px'; });
}
const placeLanes = () => { stopGlide(); sharp(lanes()); lanes().forEach(ch => { ch.scrollLeft = S.lane[ch.dataset.lane] ?? END; tidy(ch); }); };
function stopGlide() { if (glide) cancelAnimationFrame(glide.id); glide = null; }
function laneTo(ch, x, now) {
  stopGlide();
  const to = Math.max(0, Math.min(far(ch), x)), last = to < far(ch) ? to : END, a = ch.scrollLeft, t0 = performance.now(), ms = Math.min(420, 200 + Math.abs(to - a) * .4);
  keepPlace(ch, to);
  if (now || calm.matches || Math.abs(to - a) < 1) { ch.scrollLeft = last; return tidy(ch); }
  const step = t => { const k = Math.min(1, Math.max(0, t - t0) / ms); ch.scrollLeft = k < 1 ? a + (to - a) * (1 - (1 - k) ** 3) : last; tidy(ch); if (k < 1 && ch.isConnected) glide.id = requestAnimationFrame(step); else glide = null; };
  glide = { ch, to, id: requestAnimationFrame(step) };
}
function lanePage(ch, dir) { // the first one that isn't fully in sight becomes the first one at the other side
  const at = glide?.ch === ch ? glide.to : ch.scrollLeft, w = ch.clientWidth, all = chips(ch);
  const c = dir > 0 ? all.find(c => c.offsetLeft + c.offsetWidth > at + w - EDGE) : all.filter(c => c.offsetLeft < at + EDGE).at(-1);
  laneTo(ch, !c ? (dir > 0 ? far(ch) : 0) : dir > 0 ? c.offsetLeft - EDGE : c.offsetLeft + c.offsetWidth + EDGE - w);
}
function laneShow(c, now) { // only as far as needed
  const ch = c?.closest('.ch');
  if (!ch) return;
  const at = glide?.ch === ch ? glide.to : ch.scrollLeft, a = c.offsetLeft - EDGE, b = c.offsetLeft + c.offsetWidth + EDGE - ch.clientWidth;
  if (a < at && at > 0) laneTo(ch, a, now); else if (b > at) laneTo(ch, b, now);
}
function popAt() { // the open attempt's card stands under it, and stays over its line when it is scrolled
  const p = $('pop'), c = p && $('r-' + S.open), ch = c?.closest('.ch');
  if (!ch) return;
  const d = p.parentNode.getBoundingClientRect(), r = c.getBoundingClientRect(), line = ch.getBoundingClientRect(), z = scale(p.parentNode);
  const x = Math.max(line.left, Math.min(r.left, line.right - r.width));
  p.style.left = Math.max(0, Math.min((x - d.left) / z, p.parentNode.offsetWidth - 262)) + 'px'; p.style.top = (r.bottom - d.top) / z + 6 + 'px';
}
function laneInput(win) {
  win.addEventListener('scroll', e => { const ch = e.target; if (!ch.classList?.contains('ch')) return; if (glide?.ch !== ch) keepPlace(ch, ch.scrollLeft); tidy(ch); }, true);
  win.addEventListener('wheel', e => { // Shift + wheel, where the browser doesn't turn it into sideways by itself
    const ch = e.target.closest('.ch');
    if (!ch) return;
    if (glide?.ch === ch) stopGlide();
    if (!e.shiftKey || e.deltaX || !e.deltaY) return;
    const x = ch.scrollLeft + (e.deltaMode ? e.deltaY * 33 : e.deltaY);
    if (e.deltaY < 0 ? ch.scrollLeft > 0 : ch.scrollLeft < far(ch) - 1) { e.preventDefault(); ch.scrollLeft = x; }
  }, { passive: false });
  win.addEventListener('pointerdown', e => {
    dragged = false;
    const ch = e.target.closest('.ch');
    if (!ch) return;
    if (glide?.ch === ch && !e.target.closest('.go')) { dragged = e.pointerType === 'mouse' && glide.free; stopGlide(); keepPlace(ch, ch.scrollLeft); } // a press that catches the moving line opens nothing
    if (e.pointerType === 'touch' && glide?.ch !== ch && far(ch) > 2 && ch.scrollLeft > far(ch) - 3) ch.scrollLeft = END; // a finger that stopped a hair before the end
    if (e.pointerType === 'mouse' && e.button === 0 && far(ch) > 2) drag = { ch, id: e.pointerId, x: e.clientX, at: ch.scrollLeft, z: scale(ch), on: false, last: [[e.timeStamp, e.clientX]] };
  });
  win.addEventListener('pointermove', e => { // from 5 px on it is a drag
    if (!drag || e.pointerId !== drag.id) return;
    if (!(e.buttons & 1) || !drag.ch.isConnected) return drop();
    if (!drag.on && Math.abs(e.clientX - drag.x) < 5) return;
    if (!drag.on) { drag.on = dragged = true; drag.x += 5 * Math.sign(e.clientX - drag.x); drag.ch.setPointerCapture(drag.id); drag.ch.parentNode.classList.add('drag'); }
    drag.ch.scrollLeft = drag.at - (e.clientX - drag.x) / drag.z;
    drag.last = [...drag.last.filter(l => e.timeStamp - l[0] < 90), [e.timeStamp, e.clientX]];
  });
  const drop = e => {
    const d = drag; drag = null;
    if (!d?.on) return;
    d.ch.parentNode.classList.remove('drag');
    const [t, x] = d.last[0], ms = e ? e.timeStamp - t : 0, v = ms > 8 && e.timeStamp - d.last.at(-1)[0] < 60 ? (x - e.clientX) / d.z / ms : 0; // let go while moving: it rolls out
    if (!d.ch.isConnected || calm.matches || Math.abs(v) < .15) return;
    laneTo(d.ch, d.ch.scrollLeft + Math.max(-900, Math.min(900, v * 190)));
    if (glide) glide.free = true;
  };
  win.addEventListener('pointerup', e => { drop(e); setTimeout(() => dragged = false); }); win.addEventListener('pointercancel', drop); // the click comes before the timer; without one, the next click counts
  win.addEventListener('click', e => { if (dragged) { dragged = false; e.stopPropagation(); e.preventDefault(); } }, true); // a drag never opens an attempt
  win.addEventListener('dragstart', e => { if (e.target.closest?.('.ch')) e.preventDefault(); });
  // the keyboard: one stop per line, the arrow keys go along it
  win.addEventListener('focusin', e => { if (!e.target.classList.contains('at')) return; chips(e.target.closest('.ch')).forEach(c => c.tabIndex = c === e.target ? 0 : -1); if (e.target.matches(':focus-visible')) laneShow(e.target); });
  win.addEventListener('keydown', e => {
    const c = e.target, all = c.classList.contains('at') ? chips(c.closest('.ch')) : c.matches('.cal [tabindex]') ? [...win.querySelectorAll('.cal [tabindex]')] : [], i = all.indexOf(c);
    if (i < 0 || e.ctrlKey || e.altKey || e.metaKey) return;
    const cal = c.closest('.cal'), week = by => { const l = all.map(x => +x.dataset.v), n = +c.dataset.v + by; return by < 0 ? l.findLastIndex(v => v <= n) : (l.findIndex(v => v >= n) + l.length + 1) % (l.length + 1); }; // in the calendar a week is a column
    const to = { ArrowLeft: cal ? week(-7) : i - 1, ArrowRight: cal ? week(7) : i + 1, ArrowUp: cal ? i - 1 : undefined, ArrowDown: cal ? i + 1 : undefined, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = all[Math.max(0, Math.min(all.length - 1, to))];
    all.forEach(x => x.tabIndex = x === next ? 0 : -1);
    next.focus({ preventScroll: true }); next.scrollIntoView({ block: 'nearest', inline: 'nearest' }); laneShow(next);
  });
}

// ---- drawing
const place = () => S.view === 'options' ? 'options' : S.design + S.view + (S.view === 'boss' ? S.group : '');
let drawn = '';
function render() {
  const win = $('win'), old = win.querySelector('main'), f = document.activeElement, key = f && win.contains(f) ? [f.id, f.dataset.a, f.dataset.v] : null;
  if (old) S.scroll[drawn] = old.scrollTop;
  win.innerHTML = nav() + `<main><section class="page">${page()}</section></main>`;
  if (place() !== drawn && zoomed) $('stage').scrollLeft = 220 * .8; // a new page starts at its left edge
  drawn = place();
  win.querySelector('main').scrollTop = S.scroll[drawn] || 0;
  placeLanes();
  if (key) [...win.querySelectorAll('[id],[data-a]')].find(e => key[0] ? e.id === key[0] : e.dataset.a === key[1] && e.dataset.v === key[2])?.focus({ preventScroll: true });
  $('designs').innerHTML = parent !== window ? '' : Object.entries(DESIGNS).map(([k, t]) => `<button data-design="${k}" aria-pressed="${S.design === k}" title="${t}${k === 'a' ? ': the pick so far' : ''}">${k.toUpperCase()}<span class="nm"> ${t}</span>${k === 'a' ? '<span class="pk">★ pick</span>' : ''}</button>`).join('');
  $('first').setAttribute('aria-pressed', S.first);
  $('gone').textContent = S.gone ? 'Folder back' : 'Folder gone';
  $('gone').setAttribute('aria-pressed', S.gone);
  S.anim = false;
}
function fitWindow(start) {
  const stage = $('stage'), win = $('win'), fit = Math.min(1, innerWidth / 980), phone = fit < .8;
  const z = phone && !whole ? .8 : fit;
  win.style.zoom = z;
  zoomed = phone && !whole;
  win.classList.toggle('framed', fit === 1);
  win.style.height = Math.max(420, fit === 1 ? Math.min(760, stage.clientHeight - 24) : stage.clientHeight / z) + 'px';
  $('size').hidden = !phone;
  $('size').textContent = whole ? 'Zoom in' : 'Zoom out';
  if (start) stage.scrollLeft = phone && !whole ? 220 * z : 0;
  placeLanes();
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
  $('over').onclick = e => { const b = e.target.closest('button'); if (b?.dataset.pick) return; if (b || e.target.className === 'over') { close(); if (b && b.id === 'yes') yes(); } };
  $('over').querySelector('button').focus();
}
function close() { $('over').innerHTML = ''; if (from && from.isConnected) from.focus({ preventScroll: true }); }
const question = (h, p, yes, fn) => ask(`<h3>${h}</h3><p>${p}</p><div class="row"><button>Keep</button><button class="danger" id="yes">${yes}</button></div>`, fn);
function reveal(id) { const e = $(id); if (e) e.scrollIntoView({ block: 'center', inline: 'nearest' }); }
// opens a run wherever this design shows it
function show(id) {
  const r = run(id);
  if (!r) return;
  S.open = id; S.who = r.who; S.group = group(r); S.kind = r.kind; S.more = Math.max(S.more, 0); S.f = { kind: '', boss: '', res: '', time: '' };
  S.view = S.design === 'b' ? 'boss' : 'main';
  // far down the list: as many "more" as it needs
  const l = shown(), at = l.indexOf(r), [n, of] = S.design === 'a' ? [40, at] : S.design === 'c' ? [8, new Set(l.slice(0, at + 1).map(x => x.n)).size - 1] : [Infinity, 0];
  while (n + S.more * n <= of) S.more++;
  render(); laneShow($('r-' + id), true); reveal('r-' + id);
}

// ---- what a tap does
const DO = {
  other: v => say(v + ' is not in this mock-up.'),
  home: () => { if (S.view === 'options' && S.turned) return DO.back(); S.view = 'main'; render(); },
  power: () => { S.keep = !S.keep; render(); say(S.keep ? 'New runs are kept on this PC again.' : 'New runs are no longer kept on this PC. Sending to the leaderboards goes on as it was.'); },
  site: v => say('aLogs would open this run on aniilogs.app. Not in this mock-up.'),
  mysite: () => say('aLogs would open your Run History on aniilogs.app. Not in this mock-up.'),
  move: () => ask(`<h3>Where should runs be kept?</h3><p>Here Windows shows its folder picker. In this mock-up, take one of these:</p><div class="picks">${FOLDERS.filter(f => f.dir !== S.dir).map((f, i) => `<button data-pick="${f.dir}"><b>${f.dir}</b><small>${f.say}</small></button>`).join('')}</div><div class="row"><button>Cancel</button></div>`),
  back2: () => { if (S.gone) return say(S.dir + ' still can\'t be reached. "Folder back" at the top brings it back.'); },
  view: v => { if (v === 'options') S.back = S.view; if (v === 'main' && S.view === 'boss') S.open = ''; S.view = v; render(); },
  back: () => { // after a change of the look, an opened run opens again where the new one shows it
    S.view = S.back === 'options' ? 'main' : S.back;
    const r = S.turned && run(S.open), seen = r && shown().includes(r);
    if (S.turned && !seen) S.open = '';
    S.turned = false;
    if (seen) show(r.id); else render();
  },
  all: () => { S.view = 'all'; S.open = ''; S.more = 0; S.scroll[place()] = 0; render(); },
  kind: v => { S.kind = v; S.more = 0; render(); },
  fkind: v => { S.f.kind = v; S.f.boss = ''; S.open = ''; render(); },
  tight: v => { S.tight = !!v; render(); },
  clear: () => { S.f = { kind: '', boss: '', res: '', time: '' }; render(); },
  more: () => { S.more++; render(); },
  group: v => { S.group = v; S.view = 'boss'; S.open = ''; S.scroll[place()] = 0; render(); },
  pick: v => { S.group = v; S.open = ''; render(); },
  cal: () => { S.cal = !S.cal; render(); },
  lane: (v, b) => lanePage(b.closest('.ch'), v === 'l' ? -1 : 1),
  open: v => { S.open = S.open === v ? '' : v; render(); if (S.open) { laneShow($('r-' + v)); const e = $('pop') || $('r-' + v).nextElementSibling; const x = $('stage').scrollLeft; e?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (!$('pop')) $('stage').scrollLeft = x; } },
  bar: v => { S.open = v; render(); reveal('r-' + v); },
  day: v => {
    const n = +v, days = [...new Set(shown().filter(r => !S.f.kind || r.kind === S.f.kind).map(r => r.n))], i = days.indexOf(n);
    if (i < 0) return say('No runs on ' + dm(n) + '.');
    while (8 + S.more * 8 <= i) S.more++;
    render(); $('day' + n).scrollIntoView({ block: 'start', inline: 'nearest' });
  },
  picture: v => { const r = run(v); ask(`<h3>${r.name}, ${dm(r.n)} ${r.at}</h3><div class="shot" style="background-image:url(${ART.back(B[r.b][2])})"><span>${shot(r)}</span></div><p>Here aLogs shows its copy of the game's result screen. This one is only drawn.</p><div class="row"><button>Close</button></div>`); },
  picture2: v => { const r = run(v); ask(`<h3>Battle Data: ${r.name}, ${dm(r.n)} ${r.at}</h3><div class="shot" style="background-image:url(${ART.back(B[r.b][2])})">${cards(r)}</div><p>Here aLogs shows its copy of the game's second result page. This one is only drawn.</p><div class="row"><button>Close</button></div>`); },
  delete: v => { const r = run(v); question('Delete this run?', `${r.name}, ${dm(r.n)} at ${r.at}: ${TEXT[r.res][1].toLowerCase()}${r.s ? ' after ' + time(r.s) : ''}. ${r.shot || r.shot2 ? 'Its pictures go with it, and it' : 'It'} is gone for good.`, 'Delete the run', () => { S.runs = S.runs.filter(x => x !== r); S.open = ''; render(); say('The run is deleted. The numbers no longer count it.'); }); },
  wipe: v => { const l = S.runs.filter(r => v === 'all' || r.who === S.who); if (!l.length) return say('There are no runs to delete.'); question(v === 'all' ? 'Delete everything?' : `Delete ${S.who}'s runs?`, `${many(l.length, 'run')}${v === 'all' ? ' of every character' : ''} and their pictures are gone for good. New runs are still written down.`, 'Delete ' + many(l.length, 'run'), () => { S.runs = S.runs.filter(r => !l.includes(r)); S.open = ''; render(); say(many(l.length, 'run') + ' deleted. "Start over" above brings the made-up ones back.'); }); },
  range: v => { S.range = v; render(); },
  get: () => getThem(),
  folder: () => say(S.gone ? S.dir + ' can\'t be reached.' : 'aLogs would open the folder. Not in this mock-up.'),
  export: () => {
    const l = S.view === 'boss' && S.design === 'b' ? shown().filter(r => group(r) === S.group) : shown();
    if (!l.length) return say('There are no runs to export yet.');
    const line = r => [`2026-${dateOf(r.n).getMonth() + 1}-${String(dateOf(r.n).getDate()).padStart(2, '0')} ${r.at}`, r.kind, r.name, r.sub.replace('–', '-'), TEXT[r.res][1], r.s || '', r.dps ? r.dps * 1000 : ''].join(',');
    ask(`<h3>Export as CSV</h3><p>aLogs would ask where to save it and write ${many(l.length, 'run')} of ${S.who} into one table, for Excel or Google Sheets. It starts like this:</p><pre>${['began,kind,boss,week or difficulty,result,time_s,team_dps, …', ...l.slice(0, 4).map(line)].join('\n')}</pre><p>In this mock-up nothing is saved.</p><div class="row"><button>Close</button></div>`);
  },
};
const tell = () => { try { parent.postMessage({ mockup: 'run-history', design: S.design.toUpperCase() }, '*'); } catch { /* shown alone */ } };
const settle = () => { if (location.hash !== '#' + S.design.toUpperCase()) try { location.replace('#' + S.design.toUpperCase()); } catch { /* a frame without an address */ } };
// from the row of designs: that design's first page. In Options it stays there, and what is open waits for "Back"
function choose(d, inOptions) {
  if (d === S.design) return;
  S.design = d; S.more = 0; S.f.kind = ''; S.scroll = {};
  if (inOptions) { S.turned = true; S.back = 'main'; } else { S.view = 'main'; S.open = ''; S.cal = S.turned = false; drawn = ''; }
  render(); tell(); settle();
}
const named = () => { const d = location.hash.slice(1).toLowerCase(); return DESIGNS[d] ? d : ''; };
addEventListener('hashchange', () => { if (named()) choose(named()); });
document.addEventListener('click', e => {
  const d = e.target.closest('[data-design]'), t = e.target.closest('[data-a]'), p = e.target.closest('[data-pick]');
  if (p) return picked(FOLDERS.find(f => f.dir === p.dataset.pick));
  if (d) choose(d.dataset.design);
  else if (t) DO[t.dataset.a](t.dataset.v, t);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('over').innerHTML) return close();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.a && e.target.tagName !== 'BUTTON') { e.preventDefault(); DO[e.target.dataset.a](e.target.dataset.v, e.target); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.look) return choose(t.dataset.look, true);
  if (t.dataset.t === 'kind') S.off = t.checked ? S.off.filter(k => k !== t.dataset.v) : [...S.off, t.dataset.v];
  else if (t.dataset.t === 'earlier') S.earlier = t.checked;
  else if (t.dataset.t === 'keep') return DO.power();
  else if (t.dataset.t === 'part') { const k = t.dataset.v; S.parts[k] = t.checked; render(); if (!t.checked) dropPart(k); return; }
  else if (t.id === 'days') return keepFor(+t.value);
  else if (t.id === 'from' || t.id === 'to') S[t.id] = t.value;
  else if (t.id === 'who') { S.who = t.value; S.open = ''; S.f.boss = ''; }
  else if (['boss', 'res', 'time'].includes(t.id)) { S.f[t.id] = t.value; S.open = ''; S.more = 0; }
  else return;
  if (S.off.includes(S.f.kind)) S.f.kind = '';
  render();
});
$('ends').onclick = () => {
  if (!S.keep) return say('A run ended. It isn\'t kept on this PC: "Keep runs on this PC" is off.');
  const a = NEXT[S.next];
  if (!a) return say('That was the last made-up run. "Start over" brings them back.');
  S.next++;
  const r = make(a, 'n' + S.next, S.who);
  if (S.off.includes(r.kind)) return say(`${r.kind === I ? 'An Interlink fight' : 'A Sim run'} ended. ${r.kind} is off, so nothing was written down.`);
  const page2 = r.bd || r.kind === I; // its second page is opened a moment later
  Object.assign(r, { bd: false, shot: S.parts.shot, shot2: false, mates: S.parts.mates });
  if (S.gone) S.late++;
  S.runs.push(r); S.news = r.id; S.anim = true; delete S.lane[laneKey(r)];
  render();
  say(`${S.gone ? 'Kept on this PC for now' : 'Written down'}: ${r.name}, ${TEXT[r.res][1].toLowerCase()}${r.res === 'c' ? ' in ' + time(r.s) : ''}.`, 'Show it', () => show(r.id));
  if (page2 && r.res !== 'u') setTimeout(() => { if (!S.runs.includes(r)) return; r.bd = true; r.shot2 = S.parts.shot2; if ($('over').innerHTML) return; render(); say('Its Battle Data page came in and was added.', 'Show it', () => show(r.id)); }, 5000);
};
const reset = first => { const d = S.design; S = fresh(first); S.design = d; drawn = ''; render(); };
$('first').onclick = () => { reset(!S.first); say(S.first ? 'The first day: nothing recorded yet. Tap "A run ends".' : 'Back to the filled history.'); };
$('gone').onclick = () => {
  S.gone = !S.gone;
  const n = S.late;
  if (!S.gone) S.late = 0;
  render();
  say(S.gone ? 'The folder can\'t be reached, as if its drive was unplugged. Tap "A run ends": no run is lost.' : n ? `The folder is back. ${many(n, 'run')} joined the rest.` : 'The folder is back. Nothing had to wait.');
};
$('again').onclick = () => { reset(false); choose('a'); say('Everything is back as it was.'); };
$('size').onclick = () => { whole = !whole; fitWindow(true); };
let wide = innerWidth;
addEventListener('resize', () => { fitWindow(innerWidth !== wide); wide = innerWidth; });
if (named()) S.design = named();
laneInput($('win')); render(); fitWindow(true); tell();
}
