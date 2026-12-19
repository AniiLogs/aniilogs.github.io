// The boards' and profiles' heavy searches go through every run, and gave the same rows again and again: a profile took
// about a second, and some fifty pages opened at once filled the database's queue, so the rest got a 503.
//
// - A search marked KEPT has its rows kept under the board's version (migration 0049: up with every change such a search
//   can see, made by the site, a background task or by hand). The version is read first on every page, so an answer is
//   never from before a change. The key is the search's own text and values: another viewer's or filter's is another one.
//   A KEPT search reads only VERSIONED tables and no clock (a test checks every one that runs).
// - A search the database turns away for being busy is asked again a few times, some tenths of a second apart.
//
// Only pages (GET, HEAD) use kept rows; what a request that changes something reads is always asked for.
export const KEPT = "/* kept: src/read-cache.js */";
export const VERSIONED = Object.freeze(["leaderboard_submissions", "game_characters", "users", "profiles", "menu_trusted"]);

const KEEP_S = 600;                          // how long rows nobody asks for stay
const HERE = Object.freeze({ entries: 60, chars: 24_000_000, one: 4_000_000 });     // kept in the worker's own memory
const AGAIN_MS = Object.freeze([150, 400, 900]);
const BUSY = /overloaded|too many requests queued|network connection lost|reset because|object to be reset|storage operation exceeded|SQLITE_BUSY/iu;
const READS = /^\s*(?:--[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*(?:SELECT|WITH)\b/iu;

const stores = new WeakMap();                // a database -> what this worker keeps of it
function storeOf(db) {
  // rows: key -> rows as JSON, oldest first; asked: key -> the search under way, so pages opened together ask once
  if (!stores.has(db)) stores.set(db, { rows: new Map(), chars: 0, asked: new Map() });
  return stores.get(db);
}
function keepHere(store, key, text) {
  if (text.length > HERE.one || store.rows.has(key)) return;
  store.rows.set(key, text);
  store.chars += text.length;
  for (const [old, value] of store.rows) {
    if (store.rows.size <= HERE.entries && store.chars <= HERE.chars) break;
    store.rows.delete(old);
    store.chars -= value.length;
  }
}

async function persist(read) {
  for (let turn = 0; ; turn += 1) {
    try { return await read(); } catch (error) {
      if (turn >= AGAIN_MS.length || !BUSY.test(String(error?.message || error))) throw error;
      const wait = AGAIN_MS[turn];
      await new Promise((resolve) => { setTimeout(resolve, wait / 2 + Math.random() * wait); });
    }
  }
}

async function keyOf(version, sql, values) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([version, sql, values])));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// env with a database that keeps KEPT searches' rows (keep: this request only shows something) and asks again when busy.
export function withReadCache(env, { keep }) {
  if (!env?.DB?.prepare) return env;
  const db = env.DB;
  const edge = keep && typeof caches !== "undefined" ? caches.default : null;
  const store = storeOf(db);
  const raw = new WeakMap();
  let version;
  const boardVersion = () => (version ??= persist(() => db.prepare("SELECT version FROM board_version WHERE id = 1").first())
    .then((row) => row?.version ?? null, () => null));

  const kept = async (sql, values, read) => {
    const at = await boardVersion();
    if (at === null) return read();
    const key = await keyOf(at, sql, values);
    if (store.rows.has(key)) return { results: JSON.parse(store.rows.get(key)) };
    if (!store.asked.has(key)) {
      const url = `https://kept-rows.invalid/${key}`;                // no page's address: only this code can ask for it
      store.asked.set(key, (async () => {
        const found = await edge?.match(url).catch(() => null);
        if (found) return found.text();
        const text = JSON.stringify((await read()).results ?? []);
        const stored = edge?.put(url, new Response(text, { headers: { "cache-control": `max-age=${KEEP_S}` } })).catch(() => null);
        if (stored) { if (env.waitUntil) env.waitUntil(stored); else await stored; }
        return text;
      })().then((text) => { keepHere(store, key, text); return text; }).finally(() => store.asked.delete(key)));
    }
    return { results: JSON.parse(await store.asked.get(key)) };
  };

  const statement = (sql, inner, values) => {
    const reads = READS.test(sql);
    const keeps = keep && reads && sql.includes(KEPT);
    const all = () => (keeps ? kept(sql, values, () => persist(() => inner.all())) : reads ? persist(() => inner.all()) : inner.all());
    const out = {
      bind: (...next) => statement(sql, inner.bind(...next), next),
      all,
      first: async (column) => {
        if (!keeps) return reads ? persist(() => (column === undefined ? inner.first() : inner.first(column))) : column === undefined ? inner.first() : inner.first(column);
        const row = (await all()).results[0] ?? null;
        return column === undefined || row === null ? row : row[column];
      },
      run: () => inner.run(),
      raw: (options) => inner.raw(options),
    };
    raw.set(out, inner);
    return out;
  };
  const DB = {
    raw: db,
    prepare: (sql) => statement(sql, db.prepare(sql), []),
    batch: (list) => db.batch(list.map((item) => raw.get(item) || item)),
    exec: (sql) => db.exec(sql),
  };
  return Object.create(env, { DB: { value: DB, enumerable: true } });
}
