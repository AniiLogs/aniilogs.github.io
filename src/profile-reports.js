// Reports of a player's page. A signed-in visitor reports a public profile once, with an optional reason; staff
// (administrator, owner) see the reported pages on the Profile page and either take the player's own words off the page
// or close the reports; on any player's page they can take a photo off. The player isn't told who reported. The build takes no import here (scripts/build-pages-api.mjs):
// index.js hands over what is needed as deps, the page's own functions (profile-page.js) included.

const REASON_MAX = 200;
const OPEN_PER_ACCOUNT = 20;
const STAFF_ROLES = new Set(["administrator", "owner"]);
const isStaff = (account) => Boolean(account && STAFF_ROLES.has(account.role));

// deps.resolveProfileId: a profile's address is its public id or a game UID; { publicId } or { private: true }
async function profileAt(env, deps, id) {
  const { publicId } = await deps.resolveProfileId(env, id);
  return publicId ? env.DB.prepare("SELECT discord_id AS discordId, preferences_json AS prefs, is_public AS isPublic FROM profiles WHERE public_id = ?").bind(publicId).first() : null;
}

// POST /api/profiles/<id>/report {reason?}
async function report(request, env, deps, id) {
  if (!deps.browserWriteAllowed(request, env)) return deps.json({ error: "Cross-origin request denied." }, 403);
  const account = await deps.currentAccount(request, env);
  if (!account) return deps.json({ error: "Sign in to report a page." }, 401);
  let body;
  try { body = await deps.readJsonBody(request, 2048); } catch (error) { return deps.json({ error: error.message }, 400); }
  const reason = typeof body?.reason === "string" ? [...body.reason.replace(/\s+/gu, " ").trim()].slice(0, REASON_MAX).join("") : "";
  const profile = await profileAt(env, deps, id);
  if (!profile || Number(profile.isPublic) !== 1) return deps.json({ error: "Profile not found." }, 404);
  if (profile.discordId === account.discordId) return deps.json({ error: "You can't report your own page." }, 400);
  const { open } = await env.DB.prepare("SELECT COUNT(*) AS open FROM profile_reports WHERE reported_by = ?").bind(account.discordId).first();
  if (Number(open) >= OPEN_PER_ACCOUNT) return deps.json({ error: "Staff still have to look at your other reports. Try again later." }, 429);
  const result = await env.DB.prepare("INSERT OR IGNORE INTO profile_reports (discord_id, reported_by, reason, created_at) VALUES (?, ?, ?, ?)")
    .bind(profile.discordId, account.discordId, reason || null, Math.floor(Date.now() / 1000)).run();
  if (!Number(result?.meta?.changes)) return deps.json({ error: "You already reported this page." }, 409);
  return deps.json({ ok: true });
}

// GET /api/admin/profile-reports: the reported pages, most reported first, with the words that are on them now
async function list(request, env, deps) {
  if (!isStaff(await deps.currentAccount(request, env))) return deps.json({ error: "Staff access required." }, 403);
  const { results } = await env.DB.prepare(
    `SELECT p.public_id AS id, p.display_name AS displayName, p.bio, p.preferences_json AS prefs, COUNT(*) AS reports, MAX(r.created_at) AS lastAt,
       json_group_array(r.reason) AS reasons,
       (SELECT character_name FROM game_characters c WHERE c.discord_id = r.discord_id AND character_name IS NOT NULL ORDER BY last_seen_at DESC LIMIT 1) AS characterName
     FROM profile_reports r JOIN profiles p ON p.discord_id = r.discord_id
     GROUP BY r.discord_id ORDER BY reports DESC, lastAt DESC LIMIT 100`,
  ).all();
  return deps.json({ pages: (results || []).map((row) => ({
    id: row.id, name: row.characterName || row.displayName || "Pathfinder", reports: Number(row.reports), lastAt: Number(row.lastAt),
    reasons: JSON.parse(row.reasons || "[]").filter(Boolean).slice(0, 10),
    words: [...deps.wordsOfPage(deps.storedProfilePage(row.prefs)), ...(row.bio ? [row.bio] : [])],
  })) });
}

// POST /api/admin/profile-reports/<public id> {remove}: remove true takes the player's own words and links off the page
// (its look and blocks stay); either way its reports are done with
async function settle(request, env, deps, id) {
  if (!deps.browserWriteAllowed(request, env)) return deps.json({ error: "Cross-origin request denied." }, 403);
  if (!isStaff(await deps.currentAccount(request, env))) return deps.json({ error: "Staff access required." }, 403);
  let body;
  try { body = await deps.readJsonBody(request, 512); } catch (error) { return deps.json({ error: error.message }, 400); }
  if (typeof body?.remove !== "boolean") return deps.json({ error: "Say whether to remove the words." }, 400);
  const profile = await profileAt(env, deps, id);
  if (!profile) return deps.json({ error: "Profile not found." }, 404);
  const done = [env.DB.prepare("DELETE FROM profile_reports WHERE discord_id = ?").bind(profile.discordId)];
  if (body.remove) {
    const page = deps.storedProfilePage(profile.prefs);
    done.push(env.DB.prepare("UPDATE profiles SET bio = NULL, updated_at = ? WHERE discord_id = ?").bind(Math.floor(Date.now() / 1000), profile.discordId));
    if (page) {
      done.push(env.DB.prepare("UPDATE profiles SET preferences_json = json_set(preferences_json, '$.profilePage', json(?)) WHERE discord_id = ?")
        .bind(JSON.stringify(deps.pageWithoutWords(page)), profile.discordId));
    }
  }
  await env.DB.batch(done);
  return deps.json({ ok: true });
}

// POST /api/admin/profile-photos/<photo id>/remove: the photo is deleted, and the app can't send the same one again
async function removePhoto(request, env, deps, photoId) {
  if (!deps.browserWriteAllowed(request, env)) return deps.json({ error: "Cross-origin request denied." }, 403);
  const account = await deps.currentAccount(request, env);
  if (!isStaff(account)) return deps.json({ error: "Staff access required." }, 403);
  const photo = await env.DB.prepare("SELECT photo_id AS id, discord_id AS discordId, game_photo_id AS gamePhotoId, photo_key AS photoKey FROM profile_photos WHERE photo_id = ?").bind(photoId).first();
  if (!photo) return deps.json({ error: "Photo not found." }, 404);
  await deps.dropPhoto(env, photo, [
    env.DB.prepare("INSERT OR IGNORE INTO profile_photo_removals (discord_id, game_photo_id, removed_by, removed_at) VALUES (?, ?, ?, ?)")
      .bind(photo.discordId, photo.gamePhotoId, account.discordId, Math.floor(Date.now() / 1000)),
  ]);
  return deps.json({ ok: true });
}

// The answer to a request about reports, or null when it is about something else.
export function profileReportsApi(request, env, deps) {
  const { pathname } = new URL(request.url);
  const { method } = request;
  if (pathname === "/api/admin/profile-reports" && method === "GET") return list(request, env, deps);
  const [, reported] = /^\/api\/profiles\/([A-Za-z0-9]{8,24}|\d{1,24})\/report$/u.exec(pathname) || [];
  if (reported && method === "POST") return report(request, env, deps, reported);
  const [, settled] = /^\/api\/admin\/profile-reports\/([A-Za-z0-9]{8,24})$/u.exec(pathname) || [];
  if (settled && method === "POST") return settle(request, env, deps, settled);
  const [, photo] = /^\/api\/admin\/profile-photos\/([A-Za-z0-9_-]{8,64})\/remove$/u.exec(pathname) || [];
  if (photo && method === "POST") return removePhoto(request, env, deps, photo);
  return null;
}
