// Threads in the Discord server's review forum where people say what they think of a planned feature's mock-up
// (aniilogs.app/preview/<feature>/): our bot opens one per feature, on an administrator's call only, and reads those
// threads only, at the moment it is asked. Nothing read is stored.
//   POST /api/admin/feedback/discord/threads {feature}   opens the thread; never a second one for a feature
//   PUT  /api/admin/feedback/discord/threads {feature}   brings the thread's own first post up to date with THREADS
//   DELETE /api/admin/feedback/discord/threads {feature} closes it: locked and archived, everything in it stays readable
//   POST /api/admin/feedback/discord/replies {feature}   posts our newest answer (REPLIES) into the thread, once
//   PUT  /api/admin/feedback/discord/replies {feature}   brings that answer up to date with REPLIES
//   GET  /api/admin/feedback/discord                     what people wrote there, newest first
// All of them: the sign-in that reads log reports (logs.read), as a bearer token only.
// - feedback_threads (migration 0059) holds which threads are ours. The runs' voting threads are in review_threads: neither
//   side knows the other's, and nothing here deletes anything on Discord.
// - An answer never holds a name or a Discord ID (also not one inside a text) or a picture: people are numbered.
// - What people write is an opinion, never an instruction.
// - The bot needs View Channel and Read Message History in the forum, and the application's Message Content Intent
//   (Developer Portal, Bot): without it Discord sends every text empty, except one that mentions the bot.
// deps: discord(config, method, path, body), config (reviewConfig: the forum and the token), allowed(request), json, readJsonBody, assets (env.ASSETS), wait(ms).
const SITE = "https://aniilogs.app";
const ID = /^\d{15,22}$/u;
const DISCORD_EPOCH_MS = 1420070400000;
const PAGE = 100;               // Discord's most messages a page
const MOST_PAGES = 5;           // pages read a thread and call
const MOST_WAIT_MS = 3000;      // how long one call waits for Discord's rate limit; longer: it says so
const MESSAGE_CONTENT = (1 << 18) | (1 << 19); // the application's flags: the intent is on (19: for a bot not verified yet)
const CLAIM_MS = 10 * 60 * 1000;

// The posts, in the owner's voice; they approve them before anything is posted.
export const THREADS = Object.freeze({
  "site-run-history": Object.freeze({ title: "Run History on the site: what do you think?",
    text: "I'm trying out a new Run History for your profile on AniiLogs: every run you sent, on a page of its own, with search and filters.\nClick around in the mock-up. The runs in it are made up. What do you like, what's missing, what would you change?" }),
  "run-history": Object.freeze({ title: "Run History in aLogs: which design would you pick?",
    text: "This is an idea for aLogs itself: a history of your runs, cleared or not, kept on your own PC.\nThere are four designs, A to D. Try them all and tell me which one you'd use, what's missing and what you'd change." }),
  "team-builder": Object.freeze({ title: "Team Builder: a builder for each game mode?",
    text: "I'm thinking about giving the Team Builder a builder of its own for each game mode.\nThere are five designs, A to E. Try them all and tell me which one you'd use, what's missing and what you'd change." }),
  leaderboards: Object.freeze({ title: "Leaderboards: how do you like this look?",
    text: "I'm trying out a new look for the Leaderboards.\nThere are five designs, A to E, and the runs in them are made up. Which one do you like best, what's missing, what would you change?" }),
});
// What we answered there, oldest first: which ideas went into the mock-up. True once the mock-up it speaks of is live,
// which is with this file. The owner approves each text before it is posted; the page says the same in its own words
// (public/preview/<feature>/index.html, .pv-news).
export const REPLIES = Object.freeze({
  "run-history": Object.freeze([
    "Your ideas are in the Run History mock-up now:\n- Design A has a compact list, so about twice as many runs fit on the screen.\n- Pick a boss in design A and you see how far each attempt got, like in D.\nAll four designs are still there. Which one would you use, and what would you change?",
    "More of your ideas are in the Run History mock-up now:\n- All four layouts are in Options, so you can pick the one you like. Logbook (A) is the default.\n- Design C: an evening with many attempts scrolls. Drag it or use the arrows.\n- Design C starts with your runs. The calendar opens with a button.\nWhat do you think, and what would you still change?",
    "Run History is out, in aLogs 0.1.50, with design A (Logbook).\nThe compact list, how far each attempt got and the designs B, C and D are only in the mock-up.\nIt's almost final. Suggestions here close after December 31, so what would you still change?",
  ]),
  "site-run-history": Object.freeze([
    "Thanks for looking! Your points are in the mock-up now:\n- Every boss picture fits its row, on a phone too.\n- Holo-Battle Sim runs show the final boss of their difficulty.\nThis page has one layout. The four designs A to D belong to the other mock-up, Run History in aLogs. What else would you change?",
    "Run History on the site is live. Open it from your profile.\n- It has a link of its own. With a public profile, \"Copy link\" at the top copies it, so you can share your runs.\n- \"PB\" marks a player's best run of a boss and week.\nIt's almost final. Suggestions here close after December 31, so what would you still change?",
  ]),
  "team-builder": Object.freeze([
    "Thanks for the ideas! They're in the Team Builder mock-up now:\n- A stat bar compares with the most any Aniimo can reach, so they don't all look full anymore.\n- Drag a bar to set that stat's potential, from 0 to 20.\nBoth work in all five designs, and all five are still there. Which one would you use, and what would you change?",
    "Your new ideas are in the Team Builder mock-up now:\n- The slider sets a stat's potential: 0 at the left end, 20 at the right end.\n- Design B: Training opens inside the column, so no column gets wider.\n- Changing an Aniimo: filter by two elements, their levels and several roles.\n- Interlink and Egg Heist: set up the three supports like the main Aniimo. They only have their Core skill and traits.\n- Egg Heist: every team has its own talents.\nAll five designs are still there. What feels better, and what still doesn't?",
    "Your newest ideas are in the Team Builder mock-up now:\n- On a phone, design B shows the whole team side by side. Tap a part to change it.\n- On a phone, the other designs need far less scrolling too.\n- One bar per stat again, and it works now: 0 at its left end, 20 at its right end. The longer the bar, the stronger that stat can get.\n- Personality letters have the game's colors: pink for I, N, F and P, blue for E, S, T and J.\nAll five designs are still there. Which one would you use on your phone, and what would you still change?",
    "The new Team Builder is live: design B.\n- Each stat shows its place among all Aniimo, like \"#12\". Drag its knob to add potential, up to 20.\n- \"Training\" opens upward, and in Interlink and Egg Heist all columns line up.\n- Open a Core skill to switch it to \"Enhanced\".\n- You can pick an Aniimo's gender.\n- Egg Heist: set your talents and your own gear. The stats and Might they raise are green.\nIt's almost final. Suggestions here close after December 31, so what would you still change?",
  ]),
  leaderboards: Object.freeze([
    "Thanks for all the detail! Your ideas are in the Leaderboards mock-up now:\n- A run shows each player's whole team, not only the main Aniimo.\n- Holo-Battle Sim uses the same layout as Interlink.\n- The week's total has a tab of its own in every design.\n- B and E keep the other two bosses in sight.\n- Egg Heist has a board per Aniimo, by safe extractions. That one is only an idea so far.\nAll five designs are still there. Which one would you use, and what would you change?",
    "Thanks for the details! New in the Leaderboards mock-up:\n- Teams show the four main Aniimo, Players still show all four of one player. Open a run to see every team in full.\n- Holo-Battle Sim shows the final boss of the chosen difficulty.\n- \"Share run\" is at the top of a run, \"Report\" at the very bottom.\nAll five designs are still there. What would you still change?",
    "New in the Leaderboards mock-up:\n- \"Report\" and \"Share run\" stand at the two ends of one row at the bottom of a run. On a phone they no longer cost an extra row.\nAll five designs are still there. What would you still change?",
    "The new Leaderboards are live: design A, with the podium from E.\n- AniiPoints and Per Aniimo show the first three on the podium, the rest in a list.\n- Egg Heist has a board per Aniimo too, by safe extractions.\n- Every name has the player's profile picture in front, if the profile is public.\n- Holo-Battle Sim: the MVP Aniimo is big, the rest of the team is small next to it.\n- Filters stay in their place when you change one of them.\nIt's almost final. Suggestions here close after December 31, so what would you still change?",
  ]),
});
const pageOf = (feature) => `${SITE}/preview/${feature}/`;

export function threadMessage(feature) {
  const post = THREADS[feature];
  return {
    // <...>: Discord makes no second preview beside the picture below
    content: `${post.text}\n\nTry it here: <${pageOf(feature)}>\nYou can answer in this thread or comment on the page. It's only a mock-up, so nothing is decided yet.`,
    embeds: [{ title: "Open the mock-up", url: pageOf(feature), image: { url: `${pageOf(feature)}card.png` } }],
    allowed_mentions: { parse: [] },
  };
}

export function replyMessage(feature) {
  const texts = REPLIES[feature];
  return {
    content: `${texts.at(-1)}\n\nTry it here: <${pageOf(feature)}>`,
    allowed_mentions: { parse: [] },
    // two calls at once: Discord itself makes one message of them
    nonce: `${feature}-${texts.length}`, enforce_nonce: true,
  };
}

// A text without anybody's ID: mentions, links to messages, custom emoji and bare IDs.
export function withoutIds(text) {
  return String(text ?? "")
    .replace(/<@&\d+>/gu, "@role").replace(/<@!?\d+>/gu, "@someone").replace(/<#\d+>/gu, "#channel")
    .replace(/<a?:(\w+):\d+>/gu, ":$1:").replace(/\d{15,22}/gu, "[id]");
}

// Discord's answer; a rate limit is waited out once, when it is short. Errors carry Discord's status only.
class Refused extends Error {
  constructor(status) { super(`Discord answered ${status}`); this.status = status; }
}
async function ask(deps, method, path, body) {
  for (let again = false; ; again = true) {
    const answer = await deps.discord(deps.config, method, path, body).catch(() => ({ ok: false, status: 0, data: null }));
    if (answer.ok) return answer.data;
    const wait = Number(answer.data?.retry_after) * 1000;
    if (answer.status !== 429 || again || !(wait >= 0 && wait <= MOST_WAIT_MS)) throw new Refused(answer.status);
    await deps.wait(wait + 100);
  }
}
const said = (error) => (error.status === 429 ? "Discord asks to wait. Try again in a minute."
  : error.status === 401 ? "Discord doesn't accept the bot's token."
    : error.status === 403 ? "The bot may not do this in the forum. It needs View Channel, Read Message History and Send Messages."
      : error.status ? `Discord answered ${error.status}.` : "Discord could not be reached.");

async function openThread(env, deps, feature) {
  const now = Date.now();
  const row = await env.DB.prepare("SELECT thread_id AS threadId FROM feedback_threads WHERE feature = ?").bind(feature).first();
  if (row?.threadId) return deps.json({ error: "This feature has its thread already.", feature }, 409);
  // the link has to lead somewhere, and Discord fetches the picture from there: this deployment's own files are the site's
  const card = await Promise.resolve(deps.assets?.fetch(new Request(`https://assets.invalid/preview/${feature}/card.png`))).catch(() => null);
  await card?.body?.cancel();
  if (!card?.ok || !(card.headers.get("content-type") || "").startsWith("image/")) return deps.json({ error: "This feature's page is not live yet.", feature }, 409);
  // claimed first: two calls at once never make two threads
  await env.DB.prepare("DELETE FROM feedback_threads WHERE feature = ? AND thread_id IS NULL AND at < ?").bind(feature, now - CLAIM_MS).run();
  const claimed = await env.DB.prepare("INSERT INTO feedback_threads (feature, thread_id, at) VALUES (?, NULL, ?) ON CONFLICT DO NOTHING").bind(feature, now).run();
  if (!Number(claimed.meta?.changes)) return deps.json({ error: "This thread is being opened. If it fails, try again in ten minutes.", feature }, 409);
  let posting = false;
  try {
    const { title } = THREADS[feature];
    const forum = await ask(deps, "GET", `/channels/${deps.config.forum}`);
    // one an earlier call made without hearing back from Discord is taken over, not made again
    const [me, active] = [await ask(deps, "GET", "/users/@me"), await ask(deps, "GET", `/guilds/${forum.guild_id}/threads/active`)];
    const found = (active?.threads || []).find((thread) => thread.parent_id === deps.config.forum && thread.owner_id === me.id && thread.name === title);
    let threadId = String(found?.id || "");
    if (!found) {
      // a forum that wants a tag on each post (flag 1 << 4) gets its first one anybody may use, as the runs' threads do
      const tag = (Number(forum.flags) & 16) ? (forum.available_tags || []).find((item) => !item.moderated) || forum.available_tags?.[0] : null;
      posting = true;
      threadId = String((await ask(deps, "POST", `/channels/${deps.config.forum}/threads`,
        { name: title, auto_archive_duration: 10080, ...(tag ? { applied_tags: [tag.id] } : {}), message: threadMessage(feature) }))?.id || "");
    }
    if (!ID.test(threadId)) throw new Refused(0);
    await env.DB.prepare("UPDATE feedback_threads SET thread_id = ? WHERE feature = ?").bind(threadId, feature).run();
    return deps.json({ ok: true, feature, title, opened: !found }, found ? 200 : 201);
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    // Discord said no: free for the next try. No clear answer to the post: the claim stays for a while, and the next
    // try looks for the thread first.
    if (!posting || (error.status >= 400 && error.status < 500)) await env.DB.prepare("DELETE FROM feedback_threads WHERE feature = ? AND thread_id IS NULL").bind(feature).run();
    return deps.json({ error: said(error), feature }, 502);
  }
}

async function updateThread(env, deps, feature) {
  const row = await env.DB.prepare("SELECT thread_id AS threadId FROM feedback_threads WHERE feature = ? AND thread_id IS NOT NULL").bind(feature).first();
  if (!row) return deps.json({ error: "This feature has no thread yet.", feature }, 404);
  try {
    // a thread quiet for a week is archived, and nothing in an archived one can be edited
    await ask(deps, "PATCH", `/channels/${row.threadId}`, { archived: false });
    await ask(deps, "PATCH", `/channels/${row.threadId}/messages/${row.threadId}`, threadMessage(feature));      // a post's first message has the thread's ID
    return deps.json({ ok: true, feature });
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    return deps.json({ error: said(error), feature }, 502);
  }
}

// The suggestions for a feature are closed. Locking needs Manage Threads; without it the thread is only archived, which
// whoever opened it may do, and opens again when somebody writes: the answer says which it is.
async function closeThread(env, deps, feature) {
  const row = await env.DB.prepare("SELECT thread_id AS threadId FROM feedback_threads WHERE feature = ? AND thread_id IS NOT NULL").bind(feature).first();
  if (!row) return deps.json({ error: "This feature has no thread yet.", feature }, 404);
  for (const locked of [true, false]) {
    try {
      await ask(deps, "PATCH", `/channels/${row.threadId}`, { archived: true, ...(locked ? { locked } : {}) });
      return deps.json({ ok: true, feature, locked });
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      if (!locked || error.status !== 403) return deps.json({ error: said(error), feature }, 502);
    }
  }
}

// Our newest answer, posted (once) or brought up to date. The thread itself says which of ours are in it.
async function answerThread(env, deps, feature, update) {
  if (!Object.hasOwn(REPLIES, feature)) return deps.json({ error: "There is no answer written for this feature.", feature }, 404);
  const row = await env.DB.prepare("SELECT thread_id AS threadId FROM feedback_threads WHERE feature = ? AND thread_id IS NOT NULL").bind(feature).first();
  if (!row) return deps.json({ error: "This feature has no thread yet.", feature }, 404);
  const refuse = (error) => deps.json({ error, feature }, 409);
  const written = REPLIES[feature].length;
  const { content, allowed_mentions, ...once } = replyMessage(feature);
  try {
    // closed by a moderator: nobody could answer us there, and it stays closed
    const thread = await ask(deps, "GET", `/channels/${row.threadId}`);
    if (thread?.thread_metadata?.locked) return refuse("This thread is locked.");
    const me = await ask(deps, "GET", "/users/@me");
    const ours = [];
    let seen = 0;
    for (let before = ""; ours.length < written;) {
      const got = await ask(deps, "GET", `/channels/${row.threadId}/messages?limit=${PAGE}${before ? `&before=${before}` : ""}`);
      if (!Array.isArray(got)) throw new Refused(0);      // an answer that broke off is not the thread's end
      seen += got.length;
      for (const message of got) if (message.author?.id === me.id && message.id !== row.threadId) ours.push(message);
      if (got.length < PAGE) break;
      before = String(got.at(-1).id);
      if (ours.length < written && seen >= MOST_PAGES * PAGE) return refuse("This thread is too long to tell whether the answer is in it.");
    }
    // not even our own first post: the bot may not read the thread, so it can't tell
    if (!seen) return deps.json({ error: "Discord shows none of its messages: the bot needs Read Message History in the forum.", feature }, 502);
    const there = ours.length >= written;
    if (!there && ours.length < written - 1) return refuse("An older answer is missing in this thread. Take its text out of REPLIES first.");
    if (update && !there) return refuse("This answer isn't posted yet.");
    if (!update && there) return refuse(ours[0].content === content ? "This answer is in the thread already." : "This answer is in the thread already, in an older wording. PUT corrects it.");
    // a thread quiet for a week is archived; nothing in an archived one can be edited
    if (thread?.thread_metadata?.archived !== false) await ask(deps, "PATCH", `/channels/${row.threadId}`, { archived: false });
    if (update) await ask(deps, "PATCH", `/channels/${row.threadId}/messages/${ours[0].id}`, { content, allowed_mentions });
    else await ask(deps, "POST", `/channels/${row.threadId}/messages`, { content, allowed_mentions, ...once });
    return deps.json({ ok: true, feature }, update ? 200 : 201);
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    return deps.json({ error: said(error), feature }, 502);
  }
}

const reactionsOf = (message) => (message?.reactions || []).map((item) => ({ emoji: String(item.emoji?.name || "?"), count: Number(item.count) || 0 }));

async function readThreads(env, deps) {
  const { results } = await env.DB.prepare("SELECT feature, thread_id AS threadId FROM feedback_threads WHERE thread_id IS NOT NULL ORDER BY length(thread_id), thread_id").all();
  const threads = [];
  const messages = [];
  let stopped = false;
  // one request after the other: Discord counts them
  for (const { feature, threadId } of results || []) {
    const thread = { feature, title: THREADS[feature]?.title || feature, reactions: [], more: false };
    threads.push(thread);
    try {
      let before = "";
      for (let page = 1; ; page += 1) {
        const got = await ask(deps, "GET", `/channels/${threadId}/messages?limit=${PAGE}${before ? `&before=${before}` : ""}`);
        // Discord answers so, and not with a refusal, when the bot may not read what was written before
        if (page === 1 && !got?.length) thread.error = "Discord shows none of its messages, not even our own post: the bot needs Read Message History in the forum.";
        for (const message of Array.isArray(got) ? got : []) {
          if (message.id === threadId) thread.reactions = reactionsOf(message);
          // people's own messages: 0 a message, 19 a reply
          else if (!message.author?.bot && (message.type === 0 || message.type === 19)) messages.push({ feature, message });
        }
        if (!Array.isArray(got) || got.length < PAGE) break;
        before = String(got.at(-1).id);
        if (page === MOST_PAGES) { thread.more = true; break; }
      }
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      thread.error = error.status === 404 ? "This thread is gone from Discord." : said(error);
      stopped = error.status === 429 || error.status === 401;
      if (stopped) break;
    }
  }
  // Without the Message Content Intent Discord leaves texts, pictures and embeds out alike.
  const bare = ({ message }) => !message.content && !message.attachments?.length && !message.embeds?.length && !message.sticker_items?.length && !message.poll;
  // The application says itself whether it is on; if it can't be asked, texts that are all empty say so.
  const application = threads.length && !stopped ? await ask(deps, "GET", "/applications/@me").catch((error) => { if (error instanceof Refused) return null; throw error; }) : null;
  const blind = Number.isInteger(application?.flags) ? !(application.flags & MESSAGE_CONTENT)
    : messages.length > 0 && messages.every(({ message }) => !message.content) && messages.some(bare);
  // numbered by their first message among those read
  const age = ({ message }) => BigInt(message.id);
  messages.sort((a, b) => (age(a) < age(b) ? -1 : 1));
  const people = new Map();
  for (const { message } of messages) if (!people.has(message.author.id)) people.set(message.author.id, people.size + 1);
  return deps.json({
    threads,
    ...(blind ? { problem: "Discord sends the texts empty: the Message Content Intent is off (Developer Portal, the application, Bot)." } : {}),
    people: people.size,
    comments: messages.reverse().filter((item) => !blind || !bare(item)).map(({ feature, message }) => ({
      feature, at: Number(BigInt(message.id) >> 22n) + DISCORD_EPOCH_MS, person: people.get(message.author.id), text: withoutIds(message.content),
      reactions: reactionsOf(message),
      ...(message.attachments?.length ? { pictures: message.attachments.length } : {}),
    })),
  });
}

export async function feedbackThreads(request, env, deps) {
  // a bearer token only: a page a signed-in administrator opens can't call this for them
  if (!/^Bearer \S+$/u.test(request.headers.get("authorization") || "") || !await deps.allowed(request)) return deps.json({ error: "Access denied." }, 403);
  if (!deps.config) return deps.json({ error: "The Discord bot is not set up." }, 503);
  const where = new URL(request.url).pathname.split("/").at(-1);
  if (where !== "threads" && where !== "replies") return request.method === "GET" ? readThreads(env, deps) : deps.json({ error: "Not found" }, 404);
  const closes = where === "threads" && request.method === "DELETE";
  if (request.method !== "POST" && request.method !== "PUT" && !closes) return deps.json({ error: "Not found" }, 404);
  let body;
  try { body = await deps.readJsonBody(request, 256); } catch { body = null; }
  const feature = String(body?.feature || "");
  if (!Object.hasOwn(THREADS, feature)) return deps.json({ error: `feature must be one of: ${Object.keys(THREADS).join(", ")}.` }, 400);
  if (where === "replies") return answerThread(env, deps, feature, request.method === "PUT");
  if (closes) return closeThread(env, deps, feature);
  return request.method === "POST" ? openThread(env, deps, feature) : updateThread(env, deps, feature);
}
