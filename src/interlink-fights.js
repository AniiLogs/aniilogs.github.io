// The Interlink fights a boss's id stands for. A two-boss fight (weeks 4003 on, the Center) is stored under its first
// boss, and from Season 2 the same id is that boss alone in other weeks (Alpha Luminelle in week 5001, Alpha Luminelle +
// Omega Jeburst in 5003): which one a run was takes its week. Weeks: [{ id, bosses: [{ id, name, second? }] }].

const second = (boss) => (boss?.second?.name ? { id: String(boss.second.id), name: String(boss.second.name) } : null);
const digits = (value) => /^\d{1,12}$/u.test(String(value));

// boss id -> second boss's id ("" for the boss alone) -> { second, weeks: [week id] }
export function fightsOf(weeks) {
  const found = new Map();
  for (const week of weeks || []) {
    for (const boss of week.bosses || []) {
      const [id, other] = [String(boss.id), second(boss)];
      if (!found.has(id)) found.set(id, new Map());
      const kinds = found.get(id);
      if (!kinds.has(other?.id || "")) kinds.set(other?.id || "", { second: other, weeks: [] });
      kinds.get(other?.id || "").weeks.push(String(week.id));
    }
  }
  return found;
}

// The second boss of the fight a boss's id was in that week, else null
export function secondOf(weeks, bossId, cycleId) {
  if (bossId == null || cycleId == null) return null;
  const week = (weeks || []).find((one) => String(one.id) === String(cycleId));
  return second(week?.bosses?.find((boss) => String(boss.id) === String(bossId)));
}

// A fight's own value for the boss menus and ?boss=: the boss's id, and "<id>-<second boss's id>" for a pair whose
// first boss is also a fight of another kind in some week. An id with one kind of fight stays the plain id.
export function fightKey(fights, bossId, cycleId) {
  const id = String(bossId);
  const kinds = fights.get(id);
  if (!kinds || kinds.size < 2) return id;
  for (const [other, { weeks }] of kinds) if (other && weeks.includes(String(cycleId))) return `${id}-${other}`;
  return id;
}

// The SQL for one fight's runs (null: not a fight's value). A plain id is the boss alone where the weeks know it both
// ways; asked for together with a week (cycle), it is what the boss was in that week.
export function fightSql(fights, key, columns = { boss: "boss_id", cycle: "cycle" }, cycle = null) {
  const [id, other, more] = String(key ?? "").split("-");
  if (!digits(id) || more !== undefined || (other !== undefined && !digits(other))) return null;
  const list = (weeks) => weeks.filter(digits).map((week) => `'${week}'`).join(", ");
  const kinds = fights.get(id);
  const boss = `${columns.boss} = '${id}'`;
  if (other !== undefined) return `(${boss} AND ${columns.cycle} IN (${list(kinds?.get(other)?.weeks || [])}))`;
  if (cycle || !kinds?.has("") || kinds.size < 2) return `(${boss})`;
  const paired = [...kinds].filter(([one]) => one).flatMap(([, { weeks }]) => weeks);
  return `(${boss} AND COALESCE(${columns.cycle}, '') NOT IN (${list(paired)}))`;
}

// Runs counted per boss and week ([{ id, name, cycle, count }]) as the boss menu's fights: each by its bosses' names
export function fightMenu(weeks, rows) {
  const fights = fightsOf(weeks);
  const menu = new Map();
  for (const row of rows) {
    const id = fightKey(fights, row.id, row.cycle);
    const held = menu.get(id) || { id, name: null, second: null, count: 0 };
    if (row.name != null && (held.name === null || row.name > held.name)) held.name = row.name;
    held.second ||= secondOf(weeks, row.id, row.cycle);
    held.count += row.count;
    menu.set(id, held);
  }
  const text = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  return [...menu.values()].map(({ second: other, ...row }) => ({ ...row, name: other && row.name ? `${row.name} + ${other.name}` : row.name }))
    .sort((x, y) => text(x.name ?? "", y.name ?? "") || text(x.id, y.id));
}
