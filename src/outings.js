// game-audit: n/a outings are matched against a reference made from the game files and kept in R2, not in this file
// Aniimo Outings (the aLogs plug-in github.com/AniiLogs/AniimoOutings, migration 0044): what Aniimo bring back from an
// Outing, read from the game's Trip Rewards screen and kept for drop charts.
// - POST /api/outings (multipart/form-data, no sign-in): `record`, the screen as the plug-in read it (JSON, below), and
//   `picture`, a JPEG of the screen with everything that isn't the screen's own left out. No player name, UID or
//   account is sent or kept; the sender's network is kept only as a salted hash, for the rate limit.
//   The same screen sent again within DUPLICATE_SECONDS from the same network is answered { duplicate: true } and not
//   kept twice.
// - The items, Aniimo, place and trip are named here, by matching the record against the reference (R2 EVIDENCE
//   `outings/reference.json`): fingerprints of the game's own item icons and Aniimo head pictures, the RV Parks' and
//   trips' names. It is made from the game files on the maintainer's PC and never committed. Without it, records are
//   kept unnamed; POST /api/admin/outings/identify names them again once it is there (or newer).
// - GET /api/admin/outings (logs.read): the records, newest first, with what was named; ?format=csv gives one line per
//   card. GET /api/admin/outings/<id>/picture: the picture.
// - A picture is deleted after PICTURE_KEEP_SECONDS (prunePictures); the record, its names and counts stay.
//
// record (from the plug-in's src/record.rs):
//   { v: 1, plugin, screen: [w, h], ocr, title, place, trip, size: 16,
//     rows: [{ portrait: hex(16x16 RGB), badges, counts_text, cards: [{ count, colour, rgb, art: hex(16x16 RGB) }] }],
//     game_saved?: { items: { <item id>: <the game's number> }, changed: [item id], before } }
//     (only plug-ins 0.1.2 to 0.1.4; thrown away on arrival since 25 Dec 2026, so only older records have it; see savedCheck)

export const OUTING_LIMITS = Object.freeze({ perNetworkHour: 40, recordBytes: 64 * 1024, pictureBytes: 2 * 1024 * 1024, rows: 8, cards: 8 });
export const DUPLICATE_SECONDS = 6 * 3600;
export const SAME_TRIP_SECONDS = 10 * 60;
export const PICTURE_KEEP_SECONDS = 90 * 86400;
export const REFERENCE_KEY = "outings/reference.json";
export const MATCH = Object.freeze({ item: 0.6, aniimo: 0.6 });
const PICTURE_PATH = /^\/api\/admin\/outings\/([A-Za-z0-9_-]{16})\/picture$/u;
export const OUTINGS_PICTURE_PATH = PICTURE_PATH;

const COLOUR_QUALITY = Object.freeze({ blue: 3, purple: 4, orange: 5 });

function fromHex(text, length) {
  if (typeof text !== "string" || text.length !== length * 2 || !/^[0-9a-f]*$/u.test(text)) return null;
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) out[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function fromBase64(text) {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

// Masked correlation of a read part (RGB) with a reference picture (RGBA): only the reference's solid pixels count, so
// the card's colour and the hexagon's edge around the art don't. An icon of thin lines (Flufftail Grass has 3 solid pixels
// at this size) is compared by thinNcc instead, when the card's colour (`under`, RGB) is known.
export function maskedNcc(part, ref, under = null) {
  let sa = 0; let sb = 0; let n = 0;
  for (let i = 0, j = 0; i < part.length && j < ref.length; i += 3, j += 4) {
    if (ref[j + 3] < 200) continue;
    for (let k = 0; k < 3; k += 1) { sa += part[i + k]; sb += ref[j + k]; n += 1; }
  }
  if (n < 30) return Array.isArray(under) && under.length === 3 && under.every(Number.isFinite) ? thinNcc(part, ref, under) : -1;
  const ma = sa / n; const mb = sb / n;
  let num = 0; let da = 0; let db = 0;
  for (let i = 0, j = 0; i < part.length && j < ref.length; i += 3, j += 4) {
    if (ref[j + 3] < 200) continue;
    for (let k = 0; k < 3; k += 1) {
      const a = part[i + k] - ma; const b = ref[j + k] - mb;
      num += a * b; da += a * a; db += b * b;
    }
  }
  return num / Math.max(Math.sqrt(da) * Math.sqrt(db), 1e-9);
}

// The same for an icon with next to no solid pixels: how far each pixel is from the card's colour, against how far the
// icon drawn over that colour would be, on every pixel the icon touches.
function thinNcc(part, ref, under) {
  const seen = []; const drawn = [];
  for (let i = 0, j = 0; i < part.length && j < ref.length; i += 3, j += 4) {
    if (ref[j + 3] < 30) continue;
    for (let k = 0; k < 3; k += 1) { seen.push(part[i + k] - under[k]); drawn.push((ref[j + k] - under[k]) * (ref[j + 3] / 255)); }
  }
  if (seen.length < 60) return -1;
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
  const ma = mean(seen); const mb = mean(drawn);
  let num = 0; let da = 0; let db = 0;
  for (let i = 0; i < seen.length; i += 1) {
    const a = seen[i] - ma; const b = drawn[i] - mb;
    num += a * b; da += a * a; db += b * b;
  }
  return num / Math.max(Math.sqrt(da) * Math.sqrt(db), 1e-9);
}

const letters = (text) => String(text || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

// The reference, with its fingerprints decoded and its items grouped by icon (several items share one).
export function prepareReference(raw) {
  if (!raw || raw.version !== 1 || !Array.isArray(raw.items)) return null;
  const icons = new Map();
  for (const item of raw.items) {
    const key = item.icon || item.fp;
    if (!icons.has(key)) icons.set(key, { fp: fromBase64(item.fp), qualities: new Set(), items: [] });
    icons.get(key).qualities.add(item.quality);
    icons.get(key).items.push({ id: item.id, name: item.name, quality: item.quality, type: item.type });
  }
  return {
    build: String(raw.build || ""),
    size: Number(raw.size) || 16,
    icons: [...icons.values()],
    heads: (raw.heads || []).map((head) => ({ key: head.key, ids: head.ids, name: head.name, fp: fromBase64(head.fp) })),
    places: (raw.places || []).map((place) => ({ ...place, letters: letters(place.name) })),
    trips: (raw.trips || []).map((trip) => ({ ...trip, letters: letters(trip.name) })),
  };
}

function best(part, candidates, under = null) {
  let top = null; let second = -2;
  for (const candidate of candidates) {
    const score = maskedNcc(part, candidate.fp, under);
    if (!top || score > top.score) { if (top) second = Math.max(second, top.score); top = { candidate, score }; } else second = Math.max(second, score);
  }
  return top ? { ...top, margin: top.score - second } : null;
}

const round3 = (value) => Math.round(value * 1000) / 1000;

// What a record shows, named: the place and trip by their words, each card's item and each row's Aniimo by their art.
export function identify(record, reference) {
  const placeLetters = letters(record.place);
  const place = reference?.places.find((p) => p.letters && placeLetters.includes(p.letters))
    || reference?.places.find((p) => p.letters && p.letters.endsWith(placeLetters.replace(/^rvpark/u, "")) && placeLetters.length > 6) || null;
  const tripLetters = letters(String(record.trip || "").split(/[:：]/u)[0]);
  const trip = reference?.trips.find((t) => t.letters && t.letters === tripLetters) || null;
  const size = Number(record.size) || 16;
  const rows = (record.rows || []).map((row) => {
    const portrait = fromHex(row.portrait, size * size * 3);
    const head = reference && portrait ? best(portrait, reference.heads) : null;
    const aniimo = head && head.score >= MATCH.aniimo
      ? { key: head.candidate.key, ids: head.candidate.ids, name: head.candidate.name, score: round3(head.score) } : null;
    const cards = (row.cards || []).map((card) => {
      const art = fromHex(card.art, size * size * 3);
      const quality = COLOUR_QUALITY[card.colour];
      // a card's colour is its item's quality; one icon can stand for items of several qualities (Held Items)
      const pool = reference ? reference.icons.filter((icon) => !quality || icon.qualities.has(quality)) : [];
      const match = art && pool.length ? best(art, pool, card.rgb) : null;
      const named = match && match.score >= MATCH.item ? match.candidate.items.filter((item) => !quality || item.quality === quality) : [];
      return {
        count: Number.isInteger(card.count) ? card.count : null,
        colour: typeof card.colour === "string" ? card.colour : null,
        quality: quality || null,
        item: named[0] ? { id: named[0].id, name: named[0].name } : null,
        // items that share the same icon (eggs of one family, say): the art can't tell them apart
        alike: named.slice(1).map((item) => item.id),
        score: match ? round3(match.score) : null,
      };
    });
    return { aniimo, badges: Number.isInteger(row.badges) ? row.badges : null, cards };
  });
  return {
    reference: reference?.build || null,
    place: place ? { id: place.id, name: place.name } : null,
    trip: trip ? { id: trip.id, name: trip.name, seconds: trip.seconds } : null,
    rows,
    saved: savedCheck(record.game_saved, rows),
  };
}

// The game's own numbers for this trip (record.game_saved, from aLogs' copy of the game's saved data; only
// plug-ins 0.1.2 to 0.1.4 sent them, from 0.1.5 on they stay on the player's PC):
// each outing reward's total from the last trip that brought it, and which changed while the screen was up. Each named
// item's total on the screen (all rows) is checked against it; a changed item nobody on the screen was named as is one
// the read missed or misnamed. null when the plug-in sent none.
// The game saves these totals one after another, as far as its code shows, and those plug-ins sent at the first change,
// so a number that differs may still be an earlier trip's. A difference counts (`differ`) only for an item that changed
// with this trip; the others are `late`.
export function savedCheck(saved, rows) {
  if (!saved || typeof saved !== "object" || !saved.items || typeof saved.items !== "object") return null;
  const totals = new Map();
  for (const row of rows) for (const card of row.cards) {
    if (!card.item) continue;
    const total = totals.get(card.item.id);
    totals.set(card.item.id, card.count === null || total === null ? null : (total || 0) + card.count);
  }
  const items = [...totals].map(([id, read]) => {
    const game = Number.isInteger(saved.items[String(id)]) ? saved.items[String(id)] : null;
    return { id, read, game, agree: read !== null && game !== null && read === game };
  });
  const changed = Array.isArray(saved.changed) ? saved.changed.filter(Number.isInteger) : [];
  const differ = differing({ items, changed });
  return {
    items,
    agree: items.filter((item) => item.agree).length,
    differ,
    late: items.filter((item) => item.read !== null && item.game !== null && !item.agree).length - differ,
    changed,
    unread: changed.filter((id) => !totals.has(id)),
    watched: saved.before === true,
  };
}

// How many of a check's items the game's number contradicts (see savedCheck). Worked out from what is stored, so it
// holds for the checks kept before `late` was.
function differing({ items = [], changed = [] }) {
  return items.filter((item) => item.read !== null && item.game !== null && !item.agree && changed.includes(item.id)).length;
}

// The record as sent, checked: its shape and sizes, nothing more (the words are only matched, never shown as HTML).
export function checkRecord(value) {
  if (!value || value.v !== 1 || !Array.isArray(value.rows)) return "Not an outing record.";
  if (!value.rows.length || value.rows.length > OUTING_LIMITS.rows) return "An outing has 1 to 8 rows.";
  const size = Number(value.size);
  if (size !== 16) return "Unknown fingerprint size.";
  for (const row of value.rows) {
    if (!fromHex(row?.portrait, size * size * 3)) return "A portrait fingerprint is missing.";
    if (!Array.isArray(row.cards) || !row.cards.length || row.cards.length > OUTING_LIMITS.cards) return "A row has 1 to 8 cards.";
    for (const card of row.cards) {
      if (!fromHex(card?.art, size * size * 3)) return "A card fingerprint is missing.";
      if (card.count !== null && !(Number.isInteger(card.count) && card.count >= 0 && card.count < 100000)) return "A card count is out of range.";
    }
  }
  for (const key of ["title", "place", "trip", "plugin"]) {
    if (value[key] !== undefined && value[key] !== null && (typeof value[key] !== "string" || value[key].length > 200)) return `${key} is not a short text.`;
  }
  return null;
}

// What stays the same when one Trip Rewards screen is read twice, a count or a fingerprint aside: the place, the trip's
// name (its time is where OCR slips) and every row's card colours. Two real trips from one network with the same place,
// trip and every card's colour within minutes are very unlikely.
export function shapeOf(record) {
  const trip = String(record?.trip || "").split(":")[0];
  const rows = (record?.rows || []).map((row) => (row?.cards || []).map((card) => String(card?.colour || "?")).join(","));
  return [letters(record?.place), letters(trip), ...rows].join("|");
}

// What makes two sends the same screen: the words and every card's colour, count and art.
export async function contentHash(record) {
  const parts = [letters(record.place), letters(record.trip)];
  for (const row of record.rows) parts.push(row.cards.map((card) => `${card.colour}:${card.count}:${card.art}`).join(","));
  const bytes = new TextEncoder().encode(parts.join("|"));
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const isJpeg = (head) => head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;

export function createOutings({ json, leaderboardAccount, can, sha256, randomToken }) {
  // the prepared reference per bucket, looked at again after 10 minutes (re-read only when its etag changed)
  const caches = new WeakMap(); // EVIDENCE -> { at, etag, reference }

  async function reference(env, fresh = false) {
    const now = Date.now();
    const cached = caches.get(env.EVIDENCE);
    if (!fresh && cached && now - cached.at < 10 * 60 * 1000) return cached.reference;
    const object = await env.EVIDENCE.get(REFERENCE_KEY);
    if (!object) { caches.set(env.EVIDENCE, { at: now, etag: null, reference: null }); return null; }
    if (cached && cached.etag === object.etag && cached.reference) { cached.at = now; return cached.reference; }
    let prepared = null;
    try { prepared = prepareReference(await object.json()); } catch { prepared = null; }
    caches.set(env.EVIDENCE, { at: now, etag: object.etag, reference: prepared });
    return prepared;
  }

  async function keepDrops(env, id, named) {
    const statements = [env.DB.prepare("DELETE FROM outing_drops WHERE record_id = ?").bind(id)];
    named.rows.forEach((row, rowIndex) => row.cards.forEach((card, cardIndex) => {
      statements.push(env.DB.prepare(
        `INSERT INTO outing_drops (record_id, row_index, card_index, place_id, trip_id, aniimo_key, item_id, item_name, quality, colour, count, score)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(id, rowIndex, cardIndex, named.place?.id ?? null, named.trip?.id ?? null, row.aniimo?.key ?? null,
        card.item?.id ?? null, card.item?.name ?? null, card.quality, card.colour, card.count, card.score));
    }));
    await env.DB.batch(statements);
  }

  async function submit(request, env) {
    if (!env.DB || !env.EVIDENCE) return json({ error: "Outings are unavailable." }, 503);
    if (!(request.headers.get("content-type") || "").toLowerCase().startsWith("multipart/form-data")) {
      return json({ error: "Send the outing as multipart/form-data." }, 400);
    }
    if (Number(request.headers.get("content-length") || 0) > OUTING_LIMITS.recordBytes + OUTING_LIMITS.pictureBytes + 16384) {
      return json({ error: "The outing is too large." }, 413);
    }
    let form;
    try { form = await request.formData(); } catch { return json({ error: "Could not read the outing." }, 400); }
    const recordText = form.get("record");
    if (typeof recordText !== "string" || !recordText || recordText.length > OUTING_LIMITS.recordBytes) return json({ error: "The record is missing or too large." }, 400);
    let record;
    try { record = JSON.parse(recordText); } catch { return json({ error: "The record is not JSON." }, 400); }
    // the game's saved totals stay on the player's PC: what plug-ins before 0.1.5 still send of them is never kept
    if (record && typeof record === "object") delete record.game_saved;
    const problem = checkRecord(record);
    if (problem) return json({ error: problem }, 400);
    const picture = form.get("picture");
    if (!picture || typeof picture === "string" || !picture.size) return json({ error: "The picture is required." }, 400);
    if (picture.size > OUTING_LIMITS.pictureBytes) return json({ error: "The picture is too large." }, 413);
    if (!isJpeg(new Uint8Array(await picture.slice(0, 3).arrayBuffer()))) return json({ error: "The picture must be a JPEG." }, 400);

    const now = Math.floor(Date.now() / 1000);
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const ipHash = await sha256(`${ip}|outings|${env.SESSION_SECRET || ""}`);
    const hash = await contentHash(record);
    const seen = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM outing_records WHERE ip_hash = ? AND created_at > ?) AS hour,
              (SELECT id FROM outing_records WHERE ip_hash = ? AND content_hash = ? AND created_at > ? LIMIT 1) AS same`,
    ).bind(ipHash, now - 3600, ipHash, hash, now - DUPLICATE_SECONDS).first();
    if (seen?.same) return json({ ok: true, id: seen.same, duplicate: true });
    const shape = shapeOf(record);
    const recent = await env.DB.prepare(
      "SELECT id, record_json FROM outing_records WHERE ip_hash = ? AND created_at > ? ORDER BY created_at DESC LIMIT 20",
    ).bind(ipHash, now - SAME_TRIP_SECONDS).all();
    const sameTrip = (recent?.results || []).find((row) => { try { return shapeOf(JSON.parse(row.record_json)) === shape; } catch { return false; } });
    if (sameTrip) return json({ ok: true, id: sameTrip.id, duplicate: true });
    if (Number(seen?.hour) >= OUTING_LIMITS.perNetworkHour) return json({ error: "Too many outings in the last hour. Try again later." }, 429);

    const id = randomToken(12);
    const pictureKey = `outings/${id}.jpg`;
    await env.EVIDENCE.put(pictureKey, picture.stream(), { httpMetadata: { contentType: "image/jpeg" } });
    const named = identify(record, await reference(env));
    await env.DB.prepare(
      `INSERT INTO outing_records (id, created_at, ip_hash, content_hash, plugin_version, place_id, trip_id, reference_build, record_json, named_json, picture_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, now, ipHash, hash, String(record.plugin || "").slice(0, 40) || null, named.place?.id ?? null, named.trip?.id ?? null,
      named.reference, JSON.stringify(record), JSON.stringify(named), pictureKey).run();
    await keepDrops(env, id, named);
    const pruning = prunePictures(env, 4).catch((error) => console.error("Outing picture retention failed", error));
    if (env.waitUntil) env.waitUntil(pruning);
    else await pruning;
    return json({ ok: true, id, place: named.place?.name || null, trip: named.trip?.name || null,
      named: named.rows.reduce((n, row) => n + row.cards.filter((card) => card.item).length, 0),
      cards: named.rows.reduce((n, row) => n + row.cards.length, 0) });
  }

  // Deletes the oldest pictures past PICTURE_KEEP_SECONDS (the owner, 25 Dec 2026), at most `max` a time; naming works
  // from the record's fingerprints, so nothing else needs them. Pages has no scheduled runs, so a few go after each
  // outing and each submitted run (src/index.js). The key goes last: a delete that fails is tried again.
  async function prunePictures(env, max) {
    if (!env.DB || !env.EVIDENCE) return 0;
    const { results } = await env.DB.prepare(
      "SELECT id, picture_key AS key FROM outing_records WHERE created_at < ? AND picture_key IS NOT NULL ORDER BY created_at LIMIT ?",
    ).bind(Math.floor(Date.now() / 1000) - PICTURE_KEEP_SECONDS, max).all();
    for (const row of results) {
      await env.EVIDENCE.delete(row.key);
      await env.DB.prepare("UPDATE outing_records SET picture_key = NULL WHERE id = ?").bind(row.id).run();
    }
    return results.length;
  }

  async function staff(request, env) {
    const account = await leaderboardAccount(request, env);
    return can(account, "logs.read") ? account : null;
  }

  async function list(request, env) {
    if (!await staff(request, env)) return json({ error: "Access denied." }, 403);
    const url = new URL(request.url);
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 200, 1), 2000);
    const { results } = await env.DB.prepare(
      `SELECT id, created_at AS createdAt, plugin_version AS plugin, reference_build AS reference, named_json AS namedJson,
         record_json AS recordJson FROM outing_records ORDER BY created_at DESC LIMIT ?`,
    ).bind(limit).all();
    const rows = results.map((row) => {
      const named = JSON.parse(row.namedJson || "{}");
      const record = JSON.parse(row.recordJson || "{}");
      return { id: row.id, createdAt: row.createdAt, plugin: row.plugin, reference: row.reference, read: { place: record.place, trip: record.trip }, ...named };
    });
    if (url.searchParams.get("format") !== "csv") return json({ outings: rows });
    const cell = (value) => (value === null || value === undefined ? "" : /[",\n]/u.test(String(value)) ? `"${String(value).replace(/"/gu, "\"\"")}"` : String(value));
    const lines = [["outing", "time_utc", "place", "trip", "aniimo_row", "aniimo", "badges", "card", "item_id", "item", "count", "colour", "score"].join(",")];
    for (const outing of rows) {
      const when = new Date(outing.createdAt * 1000).toISOString();
      (outing.rows || []).forEach((row, r) => row.cards.forEach((card, c) => {
        lines.push([outing.id, when, outing.place?.name ?? outing.read.place, outing.trip?.name ?? outing.read.trip, r + 1, row.aniimo?.name, row.badges,
          c + 1, card.item?.id, card.item?.name, card.count, card.colour, card.score].map(cell).join(","));
      }));
    }
    return new Response(`${lines.join("\n")}\n`, { headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store" } });
  }

  async function picture(request, env, id) {
    if (!await staff(request, env)) return json({ error: "Access denied." }, 403);
    const row = await env.DB.prepare("SELECT picture_key AS key FROM outing_records WHERE id = ?").bind(id).first();
    const object = row?.key ? await env.EVIDENCE.get(row.key) : null;
    if (!object) return json({ error: "No such picture." }, 404);
    return new Response(object.body, { headers: { "content-type": "image/jpeg", "cache-control": "private, no-store" } });
  }

  // Names every record again with the reference as it is now (after a new one is uploaded).
  async function renameAll(request, env) {
    if (!await staff(request, env)) return json({ error: "Access denied." }, 403);
    const ref = await reference(env, true);
    if (!ref) return json({ error: "No outing reference yet." }, 409);
    const { results } = await env.DB.prepare("SELECT id, record_json AS recordJson FROM outing_records").all();
    for (const row of results) {
      const named = identify(JSON.parse(row.recordJson), ref);
      await env.DB.prepare("UPDATE outing_records SET named_json = ?, place_id = ?, trip_id = ?, reference_build = ? WHERE id = ?")
        .bind(JSON.stringify(named), named.place?.id ?? null, named.trip?.id ?? null, named.reference, row.id).run();
      await keepDrops(env, row.id, named);
    }
    return json({ ok: true, outings: results.length, reference: ref.build });
  }

  // The public feed (GET /api/outings.json and /api/outings.csv, docs/outings-feed.md): every outing for charts, with no
  // sign-in. No picture, record id, network hash or anything else about the sender: only what was read and named.
  // Oldest first by `n` (the outing's number here); page with ?after=<the last n> (the answer's `next`), and narrow with
  // ?since=<unix seconds>. Answers are kept at the edge for FEED_CACHE_SECONDS, so anyone may poll it.
  async function feed(request, env, format) {
    if (!env.DB) return json({ error: "Outings are unavailable." }, 503);
    const url = new URL(request.url);
    const whole = (name) => { const v = Number(url.searchParams.get(name)); return Number.isInteger(v) && v >= 0 ? v : null; };
    const after = whole("after") ?? 0;
    const since = whole("since") ?? 0;
    const limit = Math.min(Math.max(whole("limit") || FEED_LIMIT.default, 1), FEED_LIMIT.most);
    // the answer for these values only (other query words don't make another copy)
    const canonical = new URL(url.origin + url.pathname);
    canonical.searchParams.set("after", String(after));
    canonical.searchParams.set("since", String(since));
    canonical.searchParams.set("limit", String(limit));
    const cache = globalThis.caches?.default;
    const key = new Request(canonical.toString(), { method: "GET" });
    if (cache) {
      const hit = await cache.match(key);
      if (hit) return hit;
    }
    const { results } = await env.DB.prepare(
      `SELECT rowid AS n, created_at AS createdAt, plugin_version AS plugin, reference_build AS reference, named_json AS namedJson,
         record_json AS recordJson FROM outing_records WHERE rowid > ? AND created_at >= ? ORDER BY rowid LIMIT ?`,
    ).bind(after, since, limit).all();
    const outings = results.map((row) => publicOuting(row));
    const next = outings.length === limit ? outings[outings.length - 1].n : null;
    let response;
    if (format === "csv") {
      response = new Response(feedCsv(outings), { headers: { "content-type": "text/csv; charset=utf-8" } });
    } else {
      response = new Response(JSON.stringify({ outings, next, limit, cached_seconds: FEED_CACHE_SECONDS }), { headers: { "content-type": "application/json; charset=utf-8" } });
    }
    response.headers.set("cache-control", `public, max-age=60, s-maxage=${FEED_CACHE_SECONDS}`);
    response.headers.set("access-control-allow-origin", "*");
    response.headers.set("x-content-type-options", "nosniff");
    if (next !== null) response.headers.set("x-next-after", String(next));
    if (cache) await cache.put(key, response.clone());
    return response;
  }

  return { submit, list, picture, renameAll, feed, prunePictures };
}

export const FEED_CACHE_SECONDS = 300;
export const FEED_LIMIT = Object.freeze({ default: 500, most: 2000 });

// What the game's own numbers (record.game_saved, savedCheck) say about an outing, in one word: "agree" (every named
// reward's total matched), "mismatch" (one differed, or the game changed a reward the screen didn't name), "partial"
// (some couldn't be compared: a count or a name wasn't read, or the game's number hadn't come yet) or "unchecked" (no
// numbers came with it).
export function checkWord(saved) {
  if (!saved) return "unchecked";
  if (differing(saved) > 0 || (saved.unread || []).length > 0) return "mismatch";
  if (saved.items.length && saved.agree === saved.items.length) return "agree";
  return "partial";
}

// One stored outing as the public feed gives it.
export function publicOuting(row) {
  const named = JSON.parse(row.namedJson || "{}");
  const record = JSON.parse(row.recordJson || "{}");
  return {
    n: row.n,
    time: row.createdAt,
    plugin: row.plugin || null,
    reference: row.reference || null,
    place: named.place || null,
    trip: named.trip || null,
    read: { place: typeof record.place === "string" ? record.place : null, trip: typeof record.trip === "string" ? record.trip : null },
    rows: (named.rows || []).map((r) => ({
      aniimo: r.aniimo ? { key: r.aniimo.key, name: r.aniimo.name, score: r.aniimo.score } : null,
      badges: r.badges ?? null,
      cards: (r.cards || []).map((c) => ({ item: c.item || null, alike: c.alike || [], count: c.count ?? null, colour: c.colour ?? null, quality: c.quality ?? null, score: c.score ?? null })),
    })),
    check: checkWord(named.saved),
  };
}

export const FEED_CSV_COLUMNS = Object.freeze(["outing", "time_utc", "place_id", "place", "trip_id", "trip", "aniimo_row", "aniimo", "badges", "card", "item_id", "item", "count", "colour", "quality", "score", "check"]);

// The feed as CSV: one line per reward card.
export function feedCsv(outings) {
  const cell = (value) => (value === null || value === undefined ? "" : /[",\n]/u.test(String(value)) ? `"${String(value).replace(/"/gu, "\"\"")}"` : String(value));
  const lines = [FEED_CSV_COLUMNS.join(",")];
  for (const o of outings) {
    const when = new Date(o.time * 1000).toISOString();
    o.rows.forEach((row, r) => row.cards.forEach((card, c) => {
      lines.push([o.n, when, o.place?.id, o.place?.name ?? o.read.place, o.trip?.id, o.trip?.name ?? o.read.trip, r + 1, row.aniimo?.name, row.badges,
        c + 1, card.item?.id, card.item?.name, card.count, card.colour, card.quality, card.score, o.check].map(cell).join(","));
    }));
  }
  return `${lines.join("\n")}\n`;
}
