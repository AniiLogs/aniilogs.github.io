// A name linked to the wrong UID (from a player card somebody opened, player_sightings): staff take any such link off, a
// player only one to a character verified on their own account, never by the name alone. The pair is remembered
// (refused_player_links), because aLogs sends it again; staff can put it back. A name the player proved in their own game
// menu isn't such a link and stays. The build takes no import here (scripts/build-pages-api.mjs): index.js hands over deps.

const STAFF_ROLES = new Set(["administrator", "owner"]);
const isStaff = (account) => Boolean(account && STAFF_ROLES.has(account.role));
const RUNS_AT_ONCE = 6;           // settled per request; the answer's `next` asks for the rest

// For a query on player_sightings s: the pairs nobody took off
export const LINK_STANDS = "NOT EXISTS (SELECT 1 FROM refused_player_links r WHERE r.game_uid = s.game_uid AND r.skeleton = s.skeleton AND r.refused = 1)";
// ... as its button shows it: a change that stopped halfway still shows the button that finishes it
const SHOWN_LINKED = "NOT EXISTS (SELECT 1 FROM refused_player_links r WHERE r.game_uid = s.game_uid AND r.skeleton = s.skeleton AND r.refused = r.settled)";
// ... and the ones that aren't a name proven for that UID
const NOT_PROVEN = "NOT EXISTS (SELECT 1 FROM character_names n WHERE n.game_uid = s.game_uid AND n.skeleton = s.skeleton AND n.verified = 1)";
const OWN = "s.game_uid IN (SELECT game_uid FROM game_characters WHERE discord_id = ? AND verified_at IS NOT NULL)";

// GET /api/leaderboard/submissions/<id>/player-links: the links on this run's names that this account may change
async function linksOfRun(request, env, deps, id) {
  const account = await deps.currentAccount(request, env);
  if (!account) return deps.json({ links: [] });
  const staff = isStaff(account);
  const run = await env.DB.prepare("SELECT status, discord_id AS discordId, players_json AS players, extra_json AS extra FROM leaderboard_submissions WHERE submission_id = ?").bind(id).first();
  if (!run || (run.status !== "visible" && !staff && run.discordId !== account.discordId)) return deps.json({ links: [] });
  const read = (text) => { try { return JSON.parse(text || "null"); } catch { return null; } };
  const lineup = read(run.extra)?.lineup;
  const names = [...(read(run.players) || []), ...(Array.isArray(lineup) ? lineup : [])]
    .filter((one) => one && typeof one.name === "string" && one.name && one.self !== true && !one.ai).map((one) => deps.nameSkeleton(one.name));
  const skeletons = [...new Set(names)].slice(0, 12);
  if (!skeletons.length) return deps.json({ links: [] });
  const { results } = await env.DB.prepare(
    `SELECT s.game_uid AS gameUid, MIN(s.character_name) AS name, CASE WHEN ${SHOWN_LINKED} THEN 1 ELSE 0 END AS linked
     FROM player_sightings s WHERE s.skeleton IN (${skeletons.map(() => "?").join(", ")}) AND ${NOT_PROVEN}${staff ? "" : ` AND ${OWN} AND ${SHOWN_LINKED}`}
     GROUP BY s.game_uid, s.skeleton ORDER BY name, s.game_uid LIMIT 20`,
  ).bind(...skeletons, ...(staff ? [] : [account.discordId])).all();
  return deps.json({ links: (results || []).map((row) => ({ gameUid: String(row.gameUid), name: row.name, linked: Number(row.linked) === 1 })) });
}

// POST /api/leaderboard/player-links {gameUid, name, linked, next?}: linked false takes the link off, true (staff) puts it
// back. The runs it credited are settled again, newest first, RUNS_AT_ONCE a request: send the answer's next until it is null.
// Stopped before that, the pair keeps its button (SHOWN_LINKED) and a new start goes through the runs that are left.
async function setLink(request, env, deps) {
  if (!deps.browserWriteAllowed(request, env)) return deps.json({ error: "Cross-origin request denied." }, 403);
  const account = await deps.currentAccount(request, env);
  if (!account) return deps.json({ error: "Authentication required." }, 401);
  let body;
  try { body = await deps.readJsonBody(request, 1024); } catch (error) { return deps.json({ error: error.message }, 400); }
  const { gameUid, name, linked, next = null } = body || {};
  const from = next === null ? null : /^(\d{1,12}):([A-Za-z0-9_-]{8,40})$/u.exec(String(next));
  if (typeof gameUid !== "string" || !/^\d{6,20}$/u.test(gameUid) || typeof name !== "string" || !name.trim() || name.length > 40
    || typeof linked !== "boolean" || (next !== null && !from)) return deps.json({ error: "Send gameUid, name and linked." }, 400);
  const staff = isStaff(account);
  if (!staff) {
    const own = linked ? null : await env.DB.prepare(`SELECT 1 AS yes FROM game_characters s WHERE s.game_uid = ? AND ${OWN}`).bind(gameUid, account.discordId).first();
    if (!own) return deps.json({ error: "Only staff can change this link." }, 403);
  }
  const skeleton = deps.nameSkeleton(name);
  const { results: seen } = await env.DB.prepare(`SELECT seen_by AS seenBy FROM player_sightings s WHERE s.game_uid = ? AND s.skeleton = ? AND ${NOT_PROVEN} LIMIT 40`).bind(gameUid, skeleton).all();
  if (!seen?.length) return deps.json({ error: "There is no such link." }, 404);
  await (linked
    ? env.DB.prepare("UPDATE refused_player_links SET refused = 0, settled = 0 WHERE game_uid = ? AND skeleton = ?").bind(gameUid, skeleton)
    : env.DB.prepare(`INSERT INTO refused_player_links (game_uid, skeleton, refused_by, refused_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (game_uid, skeleton) DO UPDATE SET refused = 1, settled = 0,
          refused_by = CASE WHEN refused = 1 THEN refused_by ELSE excluded.refused_by END,
          refused_at = CASE WHEN refused = 1 THEN refused_at ELSE excluded.refused_at END`)
      .bind(gameUid, skeleton, account.discordId, Math.floor(Date.now() / 1000))).run();
  // off: the seats that got this UID from a link; back: the open seats of that name on runs of the accounts that saw it
  const accounts = [...new Set(seen.map((row) => row.seenBy))];
  const { results } = await env.DB.prepare(
    `SELECT s.submission_id AS id, s.created_at AS at FROM leaderboard_submissions s
     WHERE s.kind = 'interlink_run' AND ${linked ? `s.discord_id IN (${accounts.map(() => "?").join(", ")}) AND` : ""}
       (? IS NULL OR s.created_at < ? OR (s.created_at = ? AND s.submission_id < ?))
       AND EXISTS (SELECT 1 FROM json_each(s.players_json) pl WHERE json_extract(pl.value, '$.skel') = ?
         AND ${linked ? "json_extract(pl.value, '$.uid') IS NULL AND COALESCE(json_extract(pl.value, '$.self'), 0) = 0"
    : "json_extract(pl.value, '$.uid') = ? AND json_extract(pl.value, '$.noted') = 1"})
     ORDER BY s.created_at DESC, s.submission_id DESC LIMIT ?`,
  ).bind(...(linked ? accounts : []), ...(from ? [Number(from[1]), Number(from[1]), Number(from[1]), from[2]] : [null, null, null, null]),
    skeleton, ...(linked ? [] : [gameUid]), RUNS_AT_ONCE).all();
  const runs = results || [];
  const done = new Set();
  for (const { id } of runs) {
    if (done.has(id)) continue;
    const { members = [] } = await deps.corroborateRun(env, id);
    for (const member of [id, ...members]) done.add(member);
  }
  const last = runs.at(-1);
  const more = runs.length === RUNS_AT_ONCE;
  if (!more) {
    await env.DB.prepare(linked ? "DELETE FROM refused_player_links WHERE game_uid = ? AND skeleton = ? AND refused = 0"
      : "UPDATE refused_player_links SET settled = 1 WHERE game_uid = ? AND skeleton = ? AND refused = 1").bind(gameUid, skeleton).run();
  }
  return deps.json({ ok: true, next: more ? `${last.at}:${last.id}` : null });
}

// The answer to a request about such links, or null when it is about something else.
export function playerLinksApi(request, env, deps) {
  const { pathname } = new URL(request.url);
  if (pathname === "/api/leaderboard/player-links" && request.method === "POST") return setLink(request, env, deps);
  const [, run] = /^\/api\/leaderboard\/submissions\/([A-Za-z0-9_-]{8,40})\/player-links$/u.exec(pathname) || [];
  if (run && request.method === "GET") return linksOfRun(request, env, deps, run);
  return null;
}
