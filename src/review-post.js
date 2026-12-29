// The Holo-Battle Sim runs the checks hold off the boards, for the community to settle (the owner, 18 Dec 2026): each gets
// a thread in a forum channel of the Discord server, with Approve and Reject buttons. When one side leads by enough votes
// (REVIEW_VOTES, 5 unless set) the run is decided as staff would decide it, and the thread is deleted; so is the thread
// of a run settled another way (staff, the account deleted, ...).
// Off until all three are set: REVIEW_FORUM (the channel's ID), DISCORD_PUBLIC_KEY (the application's) and the secret
// DISCORD_BOT_TOKEN. The bot needs, in that channel: View Channel, Send Messages (posts), Send Messages in Threads, Embed Links,
// Attach Files, Manage Threads; and Read Message History for the threads about mock-ups (src/feedback-threads.js). The application's Interactions Endpoint URL is <API>/api/discord/interactions: Discord sends each click there.
// The run's page opens only for its sender and staff while it is held, so the post carries its pictures itself: the
// result screen and the first Gizmo views, as the boards show them for any run. Never the clips, a UID, a Discord name
// or the checks' limits; and it says the run is waiting for a look, not that anyone cheated.
// Never posted: runs of held accounts (the owner's list), runs staff hid, runs held longer ago than POST_WITHIN_S.
const DISCORD = "https://discord.com/api/v10";
const MOST_PICTURES = 4;
const MOST_BYTES = 8 * 1024 * 1024;
const POST_WITHIN_S = 14 * 86400;
const MOST_AT_ONCE = 3;
// a Discord account younger than this can't vote (an ID holds when the account was made)
const VOTER_AGE_S = 30 * 86400;
const DISCORD_EPOCH_MS = 1420070400000;
const ID = /^\d{15,22}$/u;
const REASONS = Object.freeze({
  "clear time possible for the difficulty": "a very fast clear time",
  "coins of a full run": "few coins for a full run",
  "gizmos of a full run": "few gizmos for a full run",
});

// a run still waiting (the alias s), and one that may be shown to everyone
export const WAITING = `s.kind = 'sim_run' AND s.status = 'hidden' AND s.moderation_json IS NULL AND s.verify_state = 'mismatch'
  AND json_valid(s.verify_json) AND json_extract(s.verify_json, '$.held') = 1 AND json_extract(s.verify_json, '$.review') IS NULL
  AND NOT EXISTS (SELECT 1 FROM held_accounts h WHERE h.discord_id = s.discord_id)`;

const parse = (text) => { try { return JSON.parse(text || "null"); } catch { return null; } };
const oneLine = (value) => String(value ?? "").replace(/\s+/gu, " ").trim().slice(0, 60);
const plain = (value) => oneLine(value).replace(/[\\*_~`|>#[\]()<@:]/gu, "\\$&");
export function clock(seconds) {
  const whole = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
// stored as its element ("Ice"), shown as the boards show it ("Ice Training")
const trialName = (trial) => (oneLine(trial) ? (/\s/u.test(oneLine(trial)) ? oneLine(trial) : `${oneLine(trial)} Training`) : "");
const runName = (run) => [trialName(run.trial), oneLine(run.difficulty)].filter(Boolean).join(" · ") || "Holo-Battle Sim";

export function reviewConfig(env) {
  const forum = String(env?.REVIEW_FORUM || "").trim();
  const token = String(env?.DISCORD_BOT_TOKEN || "").trim();
  const key = String(env?.DISCORD_PUBLIC_KEY || "").trim().toLowerCase();
  if (!ID.test(forum) || !token || !/^[0-9a-f]{64}$/u.test(key)) return null;
  const votes = Number(env.REVIEW_VOTES);
  return { forum, token, key, votes: Number.isInteger(votes) && votes >= 1 && votes <= 100 ? votes : 5 };
}

export function voteButtons(submissionId, { up = 0, down = 0 } = {}) {
  const button = (vote, style, label) => ({ type: 2, style, label, custom_id: `review:${vote}:${submissionId}` });
  return [{ type: 1, components: [button("up", 3, `Approve (${up})`), button("down", 4, `Reject (${down})`)] }];
}

// The owner's own buttons, in a reply only they see: they settle the run at once, whatever the votes.
export function ownerButtons(submissionId) {
  const button = (what, style, label) => ({ type: 2, style, label, custom_id: `review:${what}:${submissionId}` });
  return [{ type: 1, components: [button("approve", 3, "Approve now"), button("reject", 4, "Reject now")] }];
}

export function reviewMessage(run, votes) {
  const why = [...new Set((run.rules || []).map((rule) => REASONS[rule]).filter(Boolean))].join(", ");
  return {
    allowed_mentions: { parse: [] },
    embeds: [{
      title: "Does this run look right to you?",
      description: `It's off the leaderboards until it is checked. Being here doesn't mean anyone cheated.\nOne side has to lead by ${votes} vote${votes === 1 ? "" : "s"}: **Approve** puts it on the boards, **Reject** keeps it off. This thread is deleted then.`,
      fields: [
        { name: "Player", value: plain(run.player) || "Unknown", inline: true },
        { name: "Trial", value: plain(runName(run)), inline: true },
        { name: "Time", value: clock(run.clearTimeS), inline: true },
        ...(Number(run.playedAt) > 0 ? [{ name: "Played", value: `<t:${Math.floor(Number(run.playedAt))}:f>`, inline: true }] : []),
        ...(why ? [{ name: "Why it's here", value: why }] : []),
      ],
    }],
    components: voteButtons(run.submissionId),
  };
}

export async function discord(config, method, path, body) {
  const response = await fetch(`${DISCORD}${path}`, { method, headers: { authorization: `Bot ${config.token}`, ...(body && !(body instanceof FormData) ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}) });
  return { ok: response.ok, status: response.status, data: response.status === 204 ? null : await response.json().catch(() => null) };
}

async function makeThread(env, config, run) {
  const channel = await discord(config, "GET", `/channels/${config.forum}`);
  if (!channel.ok) throw new Error(`Discord answered ${channel.status} for the review channel`);
  // a forum that wants a tag on each post (flag 1 << 4) gets its first one anybody may use
  const tag = (Number(channel.data?.flags) & 16) ? (channel.data.available_tags || []).find((item) => !item.moderated) || channel.data.available_tags?.[0] : null;
  const form = new FormData();
  const gizmos = (parse(run.extraJson) || {}).proofGizmos;
  let bytes = 0;
  let count = 0;
  for (const key of [run.evidenceKey, ...(Array.isArray(gizmos) ? gizmos : [])].filter(Boolean).slice(0, MOST_PICTURES)) {
    const object = env.EVIDENCE ? await env.EVIDENCE.get(key).catch(() => null) : null;
    if (!object) continue;
    const picture = await new Response(object.body).arrayBuffer();
    if (bytes + picture.byteLength > MOST_BYTES) break;
    bytes += picture.byteLength;
    // a name of its own: the stored one holds the sender's Discord ID
    const ending = /\.(png|jpg|jpeg|webp)$/u.exec(key)?.[1] || "jpg";
    form.append(`files[${count}]`, new Blob([picture], { type: ending === "png" ? "image/png" : ending === "webp" ? "image/webp" : "image/jpeg" }), `picture-${count + 1}.${ending}`);
    count += 1;
  }
  const rules = ((parse(run.verifyJson) || {}).rules?.flags || []).map((flag) => flag.rule);
  form.append("payload_json", JSON.stringify({
    name: `${runName(run)} · ${clock(run.clearTimeS)} · ${oneLine(run.player) || "Unknown"}`.slice(0, 100),
    auto_archive_duration: 10080,
    ...(tag ? { applied_tags: [tag.id] } : {}),
    message: reviewMessage({ ...run, rules }, config.votes),
  }));
  const made = await discord(config, "POST", `/channels/${config.forum}/threads`, form);
  if (!made.ok || !ID.test(String(made.data?.id))) throw new Error(`Discord answered ${made.status} for a review thread`);
  return String(made.data.id);
}

async function dropThread(env, config, submissionId, threadId) {
  const gone = await discord(config, "DELETE", `/channels/${threadId}`);
  if (!gone.ok && gone.status !== 404) throw new Error(`Discord answered ${gone.status} deleting a review thread`);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM review_votes WHERE submission_id = ?").bind(submissionId),
    env.DB.prepare("DELETE FROM review_threads WHERE submission_id = ?").bind(submissionId),
  ]);
}

// Brings the forum in line with the runs: threads of settled runs go, waiting runs without one get theirs (a few at a
// time; the next call does the rest, and one Discord refused is tried again). Run after each Sim send, staff decision
// and vote. playerName: the SQL for a run's player (alias s).
export async function syncReviews(env, playerName) {
  const config = reviewConfig(env);
  if (!config) return;
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("DELETE FROM review_threads WHERE thread_id IS NULL AND at < ?").bind(now - 600).run();   // a post that never finished
  const { results: settled } = await env.DB.prepare(`SELECT t.submission_id AS id, t.thread_id AS threadId FROM review_threads t
    WHERE t.thread_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM leaderboard_submissions s WHERE s.submission_id = t.submission_id AND ${WAITING}) LIMIT 10`).all();
  for (const item of settled || []) {
    await dropThread(env, config, item.id, item.threadId).catch((error) => console.error("Closing a review thread failed", error));
  }
  const { results: waiting } = await env.DB.prepare(`SELECT s.submission_id AS submissionId, s.trial, s.difficulty, s.clear_time_s AS clearTimeS, s.played_at AS playedAt,
      s.evidence_key AS evidenceKey, s.extra_json AS extraJson, s.verify_json AS verifyJson, ${playerName} AS player
    FROM leaderboard_submissions s WHERE ${WAITING} AND s.created_at > ? AND NOT EXISTS (SELECT 1 FROM review_threads t WHERE t.submission_id = s.submission_id)
    ORDER BY s.created_at LIMIT ?`).bind(now - POST_WITHIN_S, MOST_AT_ONCE).all();
  for (const run of waiting || []) {
    // claimed first: two sends at once never make two threads
    const claimed = await env.DB.prepare("INSERT INTO review_threads (submission_id, thread_id, at) VALUES (?, NULL, ?) ON CONFLICT DO NOTHING").bind(run.submissionId, now).run();
    if (!Number(claimed.meta?.changes)) continue;
    try {
      const threadId = await makeThread(env, config, run);
      await env.DB.prepare("UPDATE review_threads SET thread_id = ? WHERE submission_id = ?").bind(threadId, run.submissionId).run();
    } catch (error) {
      await env.DB.prepare("DELETE FROM review_threads WHERE submission_id = ? AND thread_id IS NULL").bind(run.submissionId).run();
      console.error("Posting a run for review failed", error);
      break;                                          // (Discord or its setup: the rest would fail too)
    }
  }
}

const bytesOf = (hex) => Uint8Array.from(hex.match(/../gu) || [], (pair) => parseInt(pair, 16));
async function fromDiscord(config, request, body) {
  const signature = request.headers.get("x-signature-ed25519") || "";
  const timestamp = request.headers.get("x-signature-timestamp") || "";
  if (!/^[0-9a-f]{128}$/iu.test(signature) || !/^\d{1,15}$/u.test(timestamp)) return false;
  const key = await crypto.subtle.importKey("raw", bytesOf(config.key), { name: "Ed25519" }, false, ["verify"]);
  return crypto.subtle.verify({ name: "Ed25519" }, key, bytesOf(signature), new TextEncoder().encode(timestamp + body));
}

const answer = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const whisper = (content) => answer({ type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } });   // seen by the one who clicked only

// POST /api/discord/interactions: a click on Approve or Reject, signed by Discord (anything else is refused).
// decide(submissionId, decision, record) -> true when it settled the run (record: who did, kept with the decision);
// sync() brings the forum in line after. isOwner(discordId): a click of theirs is also answered, for their eyes only,
// with buttons that settle the run without the votes.
export async function reviewInteraction(request, env, { decide, sync, isOwner = () => false }) {
  const config = reviewConfig(env);
  if (!config) return answer({ error: "Not found" }, 404);
  if (Number(request.headers.get("content-length") || 0) > 65536) return answer({ error: "Too large." }, 413);
  const body = await request.text();
  if (!(await fromDiscord(config, request, body).catch(() => false))) return answer({ error: "Bad signature." }, 401);
  const sent = parse(body);
  if (sent?.type === 1) return answer({ type: 1 });   // Discord checking the address
  const click = /^review:(up|down|approve|reject):([A-Za-z0-9_-]{8,40})$/u.exec(sent?.type === 3 ? String(sent.data?.custom_id) : "");
  const voter = String(sent?.member?.user?.id || "");
  if (!click || !ID.test(voter)) return whisper("That button isn't known here.");
  const [, vote, submissionId] = click;
  const run = await env.DB.prepare(`SELECT s.discord_id AS sender FROM leaderboard_submissions s JOIN review_threads t ON t.submission_id = s.submission_id
    WHERE s.submission_id = ? AND t.thread_id = ? AND ${WAITING}`).bind(submissionId, String(sent.channel_id || "")).first();
  if (!run) return whisper("This run is settled already.");
  const settle = async (decision, record) => {
    const settled = await decide(submissionId, decision, record);
    const closing = sync().catch((error) => console.error("Closing a review thread failed", error));
    if (env.waitUntil) env.waitUntil(closing);
    else await closing;
    const content = !settled ? "This run is settled already." : decision === "confirmed" ? "Approved: it's on the leaderboards." : "Rejected: it stays off the leaderboards.";
    return answer({ type: 7, data: { components: [], content } });
  };
  const owner = isOwner(voter);
  if (vote === "approve" || vote === "reject") {
    // (the buttons are only ever shown to the owner; checked again all the same)
    return owner ? settle(vote === "approve" ? "confirmed" : "rejected", { by: voter }) : whisper("That button isn't known here.");
  }
  const ownerPanel = (content) => answer({ type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] }, components: ownerButtons(submissionId) } });
  if (run.sender === voter) return owner ? ownerPanel("It's your own run, so your vote doesn't count. Settle it now?") : whisper("You can't vote on your own run.");
  if (Date.now() - (Number(BigInt(voter) >> 22n) + DISCORD_EPOCH_MS) < VOTER_AGE_S * 1000) return whisper("Your Discord account is too new to vote here.");
  await env.DB.prepare(`INSERT INTO review_votes (submission_id, voter_id, vote, at) VALUES (?, ?, ?, ?)
    ON CONFLICT(submission_id, voter_id) DO UPDATE SET vote = excluded.vote, at = excluded.at`)
    .bind(submissionId, voter, vote === "up" ? 1 : -1, Math.floor(Date.now() / 1000)).run();
  const count = await env.DB.prepare("SELECT COALESCE(SUM(vote = 1), 0) AS up, COALESCE(SUM(vote = -1), 0) AS down FROM review_votes WHERE submission_id = ?").bind(submissionId).first();
  const votes = { up: Number(count.up), down: Number(count.down) };
  if (Math.abs(votes.up - votes.down) >= config.votes) {
    return settle(votes.up > votes.down ? "confirmed" : "rejected", { by: "votes", ...votes });
  }
  if (owner) {
    // the answer goes to the private reply, so the post's counts are brought up to date beside it (its first message
    // has the thread's ID)
    const thread = String(sent.channel_id);
    const counting = discord(config, "PATCH", `/channels/${thread}/messages/${thread}`, { components: voteButtons(submissionId, votes) })
      .then((done) => { if (!done.ok) console.error(`Discord answered ${done.status} updating a review thread's votes`); }, (error) => console.error("Updating a review thread's votes failed", error));
    if (env.waitUntil) env.waitUntil(counting);
    else await counting;
    return ownerPanel(`Your vote is counted (${vote === "up" ? "Approve" : "Reject"}). As the owner you can also settle it now, without the other votes:`);
  }
  return answer({ type: 7, data: { components: voteButtons(submissionId, votes) } });
}
