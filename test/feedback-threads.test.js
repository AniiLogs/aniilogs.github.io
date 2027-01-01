// The Discord threads about the mock-ups (src/feedback-threads.js) against a made-up Discord: nothing here reaches the real one.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import worker from "../src/index.js";
import { REPLIES, THREADS, replyMessage, threadMessage, withoutIds } from "../src/feedback-threads.js";
import { syncReviews } from "../src/review-post.js";

const FORUM = "1583529939108364409";
const GUILD = "1400000000000000001";
const BOT = "1300000000000000001";
const TOKEN = "made-up-bot-token";
const IDS = { ada: "100000000000000001", dev: "100000000000000002", admin: "100000000000000003", owner: "100000000000000004" };
const SESSIONS = Object.fromEntries(Object.keys(IDS).map((key, index) => [key, String.fromCharCode(97 + index).repeat(48)]));
const LIST = "/api/admin/feedback/discord";
const MAKE = "/api/admin/feedback/discord/threads";
const ANSWER = "/api/admin/feedback/discord/replies";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = resolve(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) sqlite.exec(readFileSync(resolve(dir, file), "utf8"));
  const statement = (sql, values = []) => ({
    async first() { return sqlite.prepare(sql).get(...values) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...values) }; },
    async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }; },
  });
  const DB = { prepare: (sql) => ({ ...statement(sql), bind: (...values) => statement(sql, values) }), async batch(list) { const out = []; for (const item of list) out.push(await item.run()); return out; } };
  const t = Math.floor(Date.now() / 1000);
  for (const [key, id] of Object.entries(IDS)) {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SESSIONS[key])));
    sqlite.prepare("INSERT INTO users VALUES (?, ?, ?, NULL, ?, ?)").run(id, key, null, t, t);
    sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(Buffer.from(digest).toString("base64url"), id, t, t + 86400);
  }
  for (const [key, role] of [["dev", "developer"], ["admin", "administrator"]]) sqlite.prepare("INSERT INTO developer_roles (discord_id, role, granted_by_discord_id, created_at) VALUES (?, ?, ?, ?)").run(IDS[key], role, IDS.owner, t);
  // the site's own files, as the deployment holds them; a missing one is the 404 page
  const files = { live: true, asked: [] };
  const ASSETS = { async fetch(request) {
    files.asked.push(new URL(request.url).pathname);
    return files.live ? new Response("png", { headers: { "content-type": "image/png" } }) : new Response("<p>", { status: 404, headers: { "content-type": "text/html" } });
  } };
  return { sqlite, files, env: { DB, ASSETS, PUBLIC_SITE_ORIGIN: "https://aniilogs.app", ADMIN_DISCORD_IDS: IDS.owner, REVIEW_FORUM: FORUM, DISCORD_PUBLIC_KEY: "ab".repeat(32), DISCORD_BOT_TOKEN: TOKEN } };
}
const call = (env, path, { as, method = "GET", body, headers = {} } = {}) => worker.fetch(new Request(`https://api.aniilogs.example${path}`, { method,
  headers: { ...(as ? { authorization: `Bearer ${SESSIONS[as]}` } : {}), ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body && JSON.stringify(body) }), env);
const open = (env, feature, as = "admin", method = "POST") => call(env, MAKE, { as, method, body: { feature } });
const answer = (env, feature, as = "admin", method = "POST") => call(env, ANSWER, { as, method, body: { feature } });

// A Discord that remembers what it was asked; answers[path start] = a status or a function stands in for its own answer.
const snowflake = (at, n = 0) => String((BigInt(at - 1420070400000) << 22n) + BigInt(n));
function fakeDiscord() {
  const real = globalThis.fetch;
  const state = { asked: [], threads: [], messages: {}, archived: new Set(), locked: new Set(), flags: 1 << 19, answer: () => null, restore() { globalThis.fetch = real; } };
  globalThis.fetch = async (address, init = {}) => {
    const url = new URL(address);
    const method = init.method || "GET";
    assert.equal(url.hostname, "discord.com", "never the site's own address: a function asking its own domain");
    assert.equal(init.headers.authorization, `Bot ${TOKEN}`);
    const path = url.pathname.replace("/api/v10", "");
    state.asked.push(`${method} ${path}${url.search}`);
    const own = state.answer(method, path, url);
    if (own instanceof Error) throw own;
    if (own) return own;
    if (path === `/channels/${FORUM}`) return Response.json({ id: FORUM, guild_id: GUILD, flags: 16, available_tags: [{ id: "1", moderated: true }, { id: "2", moderated: false }] });
    if (path === "/applications/@me") return Response.json({ id: BOT, flags: state.flags });
    if (path === "/users/@me") return Response.json({ id: BOT });
    if (path === `/guilds/${GUILD}/threads/active`) return Response.json({ threads: state.threads });
    if (method === "POST" && path === `/channels/${FORUM}/threads`) {
      const sent = JSON.parse(init.body);
      const id = snowflake(1_798_000_000_000 + state.threads.length * 1000);
      state.threads.push({ id, parent_id: FORUM, owner_id: BOT, name: sent.name, sent });
      return Response.json({ id }, { status: 201 });
    }
    const messages = /^\/channels\/(\d+)\/messages$/u.exec(path);
    if (messages && method === "POST") {
      assert.ok(!state.archived.has(messages[1]));
      const sent = JSON.parse(init.body);
      const list = state.messages[messages[1]] ??= [];
      // Discord drops a second message with the same nonce for some minutes
      if (!list.some((message) => sent.enforce_nonce && message.nonce === sent.nonce)) list.push({ id: snowflake(1_798_300_000_000 + list.length * 1000), type: 0, author: { id: BOT, bot: true }, ...sent });
      return Response.json({});
    }
    if (messages && method === "GET") {
      const before = url.searchParams.get("before");
      const all = (state.messages[messages[1]] || []).toSorted((a, b) => (BigInt(a.id) < BigInt(b.id) ? 1 : -1)).filter((message) => !before || BigInt(message.id) < BigInt(before));
      return Response.json(all.slice(0, Number(url.searchParams.get("limit"))));
    }
    const thread = /^\/channels\/(\d+)(\/messages\/\d+)?$/u.exec(path);
    if (method === "GET" && thread && !thread[2]) return Response.json({ id: thread[1], thread_metadata: { archived: state.archived.has(thread[1]), locked: state.locked.has(thread[1]) } });
    if (method === "PATCH" && thread && !thread[2]) {
      const body = JSON.parse(init.body);
      if (body.archived) {                                                       // closed: locked only by who may manage threads
        if (body.locked && state.mayLock === false) return Response.json({ code: 50013, message: "Missing Permissions" }, { status: 403 });
        state.archived.add(thread[1]);
        if (body.locked) state.locked.add(thread[1]);
        return Response.json({});
      }
      assert.deepEqual(body, { archived: false });
      state.archived.delete(thread[1]);
      return Response.json({});
    }
    if (method === "PATCH" && state.archived.has(thread[1])) return Response.json({ code: 50083, message: "Thread is archived" }, { status: 400 });
    if (method === "PATCH") { state.edited = { path, body: JSON.parse(init.body) }; return Response.json({}); }
    throw new Error(`not expected: ${method} ${path}`);
  };
  return state;
}
const said = (id, author, content, more = {}) => ({ id, type: 0, author: { id: author, username: `name-of-${author}`, global_name: "Real Name" }, content, attachments: [], embeds: [], ...more });
// our answers there before the newest one: a new one is posted only behind them
const earlier = (feature, at = 1_798_050_000_000) => REPLIES[feature].slice(0, -1).map((text, n) => said(snowflake(at + n * 1000), BOT, text, { author: { id: BOT, bot: true } }));
async function withDiscord(run) {
  const discord = fakeDiscord();
  try { await run(discord, await setup()); } finally { discord.restore(); }
}

test("administrators and the owner only, by bearer token; anyone else changes and reads nothing", () => withDiscord(async (discord, { env }) => {
  for (const as of [undefined, "ada", "dev"]) {
    for (const [path, method] of [[LIST, "GET"], [MAKE, "POST"], [MAKE, "PUT"], [ANSWER, "POST"], [ANSWER, "PUT"]]) {
      assert.equal((await call(env, path, { as, method, body: method === "GET" ? undefined : { feature: "run-history" } })).status, 403, `${as} ${method}`);
    }
  }
  assert.equal((await call(env, LIST, { headers: { cookie: `session=${SESSIONS.admin}; aniilogs_session=${SESSIONS.admin}` } })).status, 403);
  assert.deepEqual(discord.asked, []);
  assert.equal((await call({ ...env, DISCORD_BOT_TOKEN: "" }, LIST, { as: "owner" })).status, 503);
  assert.equal((await open(env, "nothing")).status, 400);
  assert.equal((await open(env, "constructor")).status, 400);
  assert.equal((await call(env, LIST, { as: "admin", method: "DELETE" })).status, 404);
  assert.equal((await call(env, ANSWER, { as: "admin" })).status, 404);
  assert.deepEqual(discord.asked, []);
}));

test("one thread a feature: posted once, to the review forum, pinging nobody, and its first post can be brought up to date", () => withDiscord(async (discord, { env, sqlite, files }) => {
  files.live = false;
  assert.equal((await open(env, "run-history")).status, 409);
  assert.deepEqual(discord.asked, [], "no post while the page isn't live");
  assert.equal((await open(env, "run-history", "admin", "PUT")).status, 404);
  files.live = true;
  files.asked.length = 0;
  const answers = await Promise.all([open(env, "run-history"), open(env, "run-history", "owner")]);
  assert.deepEqual(answers.map((answer) => answer.status).sort(), [201, 409]);
  assert.equal((await open(env, "run-history")).status, 409);
  assert.equal(discord.threads.length, 1);
  assert.deepEqual([...new Set(files.asked)], ["/preview/run-history/card.png"]);
  const { sent, id } = discord.threads[0];
  assert.equal(sent.name, THREADS["run-history"].title);
  assert.deepEqual(sent.applied_tags, ["2"]);
  assert.deepEqual(sent.message, threadMessage("run-history"));
  assert.deepEqual(sent.message.allowed_mentions, { parse: [] });
  assert.equal(sent.message.embeds[0].image.url, "https://aniilogs.app/preview/run-history/card.png");
  assert.equal(sqlite.prepare("SELECT thread_id AS id FROM feedback_threads").get().id, id);
  discord.archived.add(id);                                                     // quiet for a week
  assert.equal((await open(env, "run-history", "admin", "PUT")).status, 200);
  assert.equal(discord.edited.path, `/channels/${id}/messages/${id}`);
  assert.ok(!discord.asked.some((line) => line.startsWith("DELETE")));
}));

test("closing a thread: locked and archived; without Manage Threads only archived, and the answer says so", () => withDiscord(async (discord, { env }) => {
  const close = async (feature, as = "admin") => { const got = await open(env, feature, as, "DELETE"); return [got.status, await got.json()]; };
  assert.equal((await close("leaderboards"))[0], 404, "it has no thread yet");
  await open(env, "leaderboards");
  const { id } = discord.threads[0];
  for (const as of ["ada", "dev"]) assert.equal((await close("leaderboards", as))[0], 403, as);
  assert.ok(!discord.archived.has(id));
  assert.deepEqual(await close("leaderboards"), [200, { ok: true, feature: "leaderboards", locked: true }]);
  assert.ok(discord.archived.has(id) && discord.locked.has(id));
  assert.equal((await answer(env, "leaderboards")).status, 409, "nothing of ours goes into a closed one");
  discord.archived.clear();
  discord.locked.clear();
  discord.mayLock = false;
  assert.deepEqual(await close("leaderboards"), [200, { ok: true, feature: "leaderboards", locked: false }]);
  assert.ok(discord.archived.has(id) && !discord.locked.has(id));
  assert.ok(!discord.asked.some((line) => line.startsWith("DELETE")), "nothing is deleted on Discord");
}));

test("a refused post can be tried again; one with no clear answer is looked for before another is made", () => withDiscord(async (discord, { env, sqlite }) => {
  discord.answer = (method) => (method === "POST" ? Response.json({ message: "Missing Access" }, { status: 403 }) : null);
  const refused = await open(env, "leaderboards");
  assert.equal(refused.status, 502);
  const text = await refused.text();
  assert.match(text, /may not do this/u);
  assert.ok(!text.includes(TOKEN));
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM feedback_threads").get().n, 0);
  // Discord makes it, but the answer is lost
  discord.answer = (method) => {
    if (method !== "POST") return null;
    discord.threads.push({ id: snowflake(1_798_000_000_000), parent_id: FORUM, owner_id: BOT, name: THREADS.leaderboards.title });
    return new Error(`socket closed ${TOKEN}`);
  };
  const lost = await open(env, "leaderboards");
  assert.equal(lost.status, 502);
  assert.ok(!(await lost.text()).includes(TOKEN));
  discord.answer = () => null;
  assert.equal((await open(env, "leaderboards")).status, 409, "held for ten minutes");
  sqlite.prepare("UPDATE feedback_threads SET at = at - 700000").run();
  // someone else's thread of the same name isn't ours
  discord.threads.unshift({ id: "1", parent_id: FORUM, owner_id: IDS.ada, name: THREADS.leaderboards.title });
  assert.deepEqual(await (await open(env, "leaderboards")).json(), { ok: true, feature: "leaderboards", title: THREADS.leaderboards.title, opened: false });
  assert.equal(discord.threads.length, 2);
  assert.equal(discord.asked.filter((line) => line.startsWith("POST")).length, 2);
}));

test("our answer goes into the feature's own thread once, pings nobody, and can be corrected", () => withDiscord(async (discord, { env }) => {
  for (const feature of Object.keys(THREADS)) assert.equal((await answer(env, feature)).status, 404, `${feature}: no thread yet, or nothing to say there`);
  await open(env, "leaderboards");
  await open(env, "team-builder");
  const [id, other] = discord.threads.map((thread) => thread.id);
  // it can't tell what is in a thread it may not read: nothing is posted
  assert.match((await (await answer(env, "leaderboards")).json()).error, /needs Read Message History/u);
  assert.equal((await answer(env, "leaderboards", "admin", "PUT")).status, 502);
  const old = earlier("leaderboards");
  discord.messages[id] = [said(id, BOT, "our post", { author: { id: BOT, bot: true } }), ...old,
    ...Array.from({ length: 130 }, (_, n) => said(snowflake(1_798_100_000_000 + n), IDS.ada, `n${n}`)),
    said(snowflake(1_798_100_000_500), IDS.dev, replyMessage("leaderboards").content)];              // someone quoting it
  assert.equal((await answer(env, "leaderboards", "admin", "PUT")).status, 409, "not posted yet");
  discord.archived.add(id);
  const twice = await Promise.all([answer(env, "leaderboards"), answer(env, "leaderboards", "owner")]);
  assert.ok(twice.some((one) => one.status === 201));
  const ours = () => discord.messages[id].filter((message) => message.author.id === BOT && message.id !== id && !old.includes(message));
  assert.equal(ours().length, 1);
  assert.equal(ours()[0].content, replyMessage("leaderboards").content);
  assert.deepEqual(ours()[0].allowed_mentions, { parse: [] });
  assert.equal((await answer(env, "leaderboards")).status, 409);
  assert.equal(ours().length, 1);
  assert.equal(discord.messages[other], undefined);
  assert.equal((await answer(env, "leaderboards", "admin", "PUT")).status, 200);
  assert.deepEqual(discord.edited, { path: `/channels/${id}/messages/${ours()[0].id}`, body: { content: replyMessage("leaderboards").content, allowed_mentions: { parse: [] } } });
  // among what people wrote it doesn't appear: only the one who quoted it
  assert.equal((await (await call(env, LIST, { as: "admin" })).json()).comments.filter((comment) => comment.text.includes(REPLIES.leaderboards.at(-1).split("\n")[0])).length, 1);
  discord.answer = (method, path) => (method === "POST" ? Response.json({}, { status: 403 }) : null);
  discord.messages[other] = [said(other, BOT, "our post", { author: { id: BOT, bot: true } }), ...earlier("team-builder")];
  assert.equal((await answer(env, "team-builder")).status, 502);
  // one of the earlier ones isn't there: something is wrong, and nothing is posted
  if (old.length) { discord.messages[other].pop(); assert.match((await (await answer(env, "team-builder")).json()).error, /older answer is missing/u); }
}));

test("an answer is never posted on a guess, and what the caller hears is what is in the thread", () => withDiscord(async (discord, { env }) => {
  await open(env, "leaderboards");
  const [id] = discord.threads.map((thread) => thread.id);
  const old = earlier("leaderboards"), late = earlier("leaderboards", 1_798_190_000_000);
  const ours = () => discord.messages[id].filter((message) => message.author.id === BOT && message.id !== id && !old.includes(message) && !late.includes(message));
  const people = (from, count) => Array.from({ length: count }, (_, n) => said(snowflake(from + n), IDS.ada, `n${n}`));
  const first = said(id, BOT, "our post", { author: { id: BOT, bot: true } });
  const mine = (at, content) => said(snowflake(at), BOT, content, { author: { id: BOT, bot: true } });
  const text = replyMessage("leaderboards").content;
  const heard = async (method) => { const got = await answer(env, "leaderboards", "admin", method); return [got.status, (await got.json()).error]; };
  // an older page that breaks off is not the end of the thread
  discord.messages[id] = [first, ...old, mine(1_798_100_000_000, text), ...people(1_798_100_100_000, 150)];
  discord.answer = (method, path, url) => (path.endsWith("/messages") && url.searchParams.get("before") ? new Response("[{", { status: 200 }) : null);
  assert.equal((await heard("POST"))[0], 502);
  assert.equal(ours().length, 1);
  discord.answer = () => null;
  assert.match((await heard("POST"))[1], /already\.$/u);
  // an old wording is said to be one, and only PUT changes it
  ours()[0].content = "an older wording";
  assert.match((await heard("POST"))[1], /older wording/u);
  assert.equal(ours().length, 1);
  // found among the newest messages: how long the thread is doesn't matter
  discord.messages[id] = [first, ...people(1_798_100_000_000, 700), ...late, mine(1_798_200_000_000, text)];
  assert.equal((await heard("PUT"))[0], 200);
  discord.messages[id].pop();
  assert.match((await heard("POST"))[1], /too long to tell/u);
  // closed by a moderator: it stays closed
  discord.messages[id] = [first];
  discord.archived.add(id);
  discord.locked.add(id);
  for (const method of ["POST", "PUT"]) assert.deepEqual(await heard(method), [409, "This thread is locked."]);
  assert.ok(discord.archived.has(id));
  assert.equal(ours().length, 0);
}));

test("reading: our threads only, newest first, people numbered, no name and no ID anywhere", () => withDiscord(async (discord, { env, sqlite }) => {
  await open(env, "run-history");
  await open(env, "site-run-history");
  const [a, b] = discord.threads.map((thread) => thread.id);
  const voting = "1583600000000000001";
  sqlite.prepare("INSERT INTO review_threads (submission_id, thread_id, at) VALUES ('RunAAAA0001', ?, 1)").run(voting);
  const base = 1_798_100_000_000;
  discord.messages[a] = [
    said(a, BOT, "our post", { author: { id: BOT, bot: true }, reactions: [{ emoji: { id: null, name: "👍" }, count: 4 }] }),
    said(snowflake(base + 1000), IDS.ada, `Hi <@${IDS.dev}> <@!${IDS.dev}> <@&${IDS.dev}> <#${FORUM}> <:nice:${GUILD}> see https://discord.com/channels/${GUILD}/${FORUM}/${a}`, { reactions: [{ emoji: { id: GUILD, name: "nice" }, count: 2 }] }),
    said(snowflake(base + 3000), IDS.ada, "", { attachments: [{ id: "5", url: "https://cdn.discordapp.com/x.png" }] }),
    said(snowflake(base + 4000), BOT, "a bot", { author: { id: BOT, bot: true } }),
    said(snowflake(base + 5000), IDS.ada, "", { type: 6 }),
  ];
  discord.messages[b] = [said(snowflake(base + 2000), IDS.dev, "B is best", { type: 19 })];
  discord.asked.length = 0;
  const response = await call(env, LIST, { as: "owner" });
  const text = await response.text();
  const answer = JSON.parse(text);
  assert.deepEqual(answer.threads.map(({ feature, reactions, more }) => [feature, reactions, more]), [["run-history", [{ emoji: "👍", count: 4 }], false], ["site-run-history", [], false]]);
  assert.equal(answer.people, 2);
  assert.deepEqual(answer.comments, [
    { feature: "run-history", at: base + 3000, person: 1, text: "", reactions: [], pictures: 1 },
    { feature: "site-run-history", at: base + 2000, person: 2, text: "B is best", reactions: [] },
    { feature: "run-history", at: base + 1000, person: 1, text: "Hi @someone @someone @role #channel :nice: see https://discord.com/channels/[id]/[id]/[id]", reactions: [{ emoji: "nice", count: 2 }] },
  ]);
  assert.doesNotMatch(text, /\d{15,}|name-of|Real Name|cdn\.discord/u);
  assert.deepEqual(discord.asked, [`GET /channels/${a}/messages?limit=100`, `GET /channels/${b}/messages?limit=100`, "GET /applications/@me"], "never the voting thread or the rest of the forum");
  // nothing of it is kept
  for (const { name } of sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all()) {
    assert.doesNotMatch(JSON.stringify(sqlite.prepare(`SELECT * FROM "${name}"`).all(), (key, value) => (value instanceof Uint8Array ? "" : value)), /B is best/u, name);
  }
}));

test("the switch for texts is off: said clearly instead of empty lines", () => withDiscord(async (discord, { env }) => {
  await open(env, "run-history");
  const id = discord.threads[0].id;
  const read = async () => (await call(env, LIST, { as: "admin" })).json();
  const at = 1_798_100_000_000;
  discord.messages[id] = [said(id, BOT, "our post", { author: { id: BOT, bot: true } }), said(snowflake(at), IDS.ada, ""), said(snowflake(at + 1000), IDS.dev, "")];
  discord.flags = 0;
  let answer = await read();
  assert.match(answer.problem, /Message Content Intent is off/u);
  assert.deepEqual([answer.people, answer.comments], [2, []]);
  // one that mentions the bot arrives with its text: shown, and the others still aren't passed over in silence
  discord.messages[id].push(said(snowflake(at + 2000), IDS.dev, `<@${BOT}> I like A`));
  answer = await read();
  assert.match(answer.problem, /Message Content Intent is off/u);
  assert.deepEqual(answer.comments.map((comment) => comment.text), ["@someone I like A"]);
  // on, for a verified bot (18) or one not verified yet (19): nothing to say, also about a message that is only a sticker
  for (const flags of [1 << 18, 1 << 19]) {
    discord.flags = flags;
    answer = await read();
    assert.equal(answer.problem, undefined);
    assert.equal(answer.comments.length, 3);
  }
  // Discord doesn't say: texts that are all empty do
  discord.answer = (method, path) => (path === "/applications/@me" ? Response.json({}, { status: 500 }) : null);
  assert.equal((await read()).problem, undefined);
  discord.messages[id].pop();
  assert.match((await read()).problem, /Message Content Intent is off/u);
}));

test("without Read Message History Discord answers with an empty list: said, not shown as silence", () => withDiscord(async (discord, { env }) => {
  await open(env, "run-history");
  await open(env, "leaderboards");
  const [a, b] = discord.threads.map((thread) => thread.id);
  discord.messages[b] = [said(b, BOT, "our post", { author: { id: BOT, bot: true } })];
  assert.equal(discord.messages[a], undefined);
  const answer = await (await call(env, LIST, { as: "admin" })).json();
  assert.match(answer.threads[0].error, /needs Read Message History/u);
  assert.equal(answer.threads[1].error, undefined, "a thread nobody has answered yet is no error");
  assert.deepEqual(answer.comments, []);
}));

test("page by page up to 500 a thread; a short rate limit is waited out, a long one is said; a deleted thread doesn't stop the others", () => withDiscord(async (discord, { env }) => {
  await open(env, "run-history");
  await open(env, "leaderboards");
  const [a, b] = discord.threads.map((thread) => thread.id);
  discord.messages[a] = Array.from({ length: 620 }, (_, n) => said(snowflake(1_798_100_000_000 + n), IDS.ada, `n${n}`));
  discord.messages[b] = [said(snowflake(1_798_200_000_000), IDS.dev, "still here")];
  let limited = 0;
  discord.asked.length = 0;
  discord.answer = (method, path) => (path.endsWith("/messages") && !(limited++) ? Response.json({ retry_after: 0.01 }, { status: 429 }) : null);
  let answer = await (await call(env, LIST, { as: "admin" })).json();
  assert.equal(answer.comments.length, 501);
  assert.equal(new Set(answer.comments.map((comment) => comment.text)).size, 501);
  assert.deepEqual(answer.threads.map((thread) => thread.more), [true, false]);
  assert.equal(discord.asked.length, 8);
  discord.answer = (method, path) => (path.includes(a) ? Response.json({}, { status: 404 }) : null);
  answer = await (await call(env, LIST, { as: "admin" })).json();
  assert.match(answer.threads[0].error, /gone/u);
  assert.equal(answer.comments.length, 1);
  discord.asked.length = 0;
  discord.answer = () => Response.json({ retry_after: 60 }, { status: 429 });
  answer = await (await call(env, LIST, { as: "admin" })).json();
  assert.match(answer.threads[0].error, /asks to wait/u);
  assert.equal(discord.asked.length, 1, "no further question once Discord asks to wait");
}));

test("the runs' votes leave these threads alone, and a vote inside one does nothing", () => withDiscord(async (discord, { env, sqlite }) => {
  await open(env, "run-history");
  discord.asked.length = 0;
  await syncReviews(env, "'someone'");
  await syncReviews(env, "'someone'");
  assert.deepEqual(discord.asked, []);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM feedback_threads WHERE thread_id IS NOT NULL").get().n, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM review_threads").get().n, 0);
  assert.equal(threadMessage("run-history").components, undefined);
}));

test("the posts: short, in plain words, with their page's link; IDs never stay in a text", () => {
  for (const [feature, { title, text }] of Object.entries(THREADS)) {
    assert.ok(title.length <= 100 && text.length < 400, feature);
    assert.ok(threadMessage(feature).content.includes(`https://aniilogs.app/preview/${feature}/`), feature);
    assert.doesNotMatch(`${title} ${text}`, /\bsoon\b|will be|coming|—|@/iu, feature);
  }
  for (const [feature, texts] of Object.entries(REPLIES)) {
    const { content, nonce } = replyMessage(feature);
    assert.ok(Object.hasOwn(THREADS, feature) && nonce.length <= 25 && content.length < 900, feature);
    assert.ok(content.endsWith(`<https://aniilogs.app/preview/${feature}/>`), feature);
    for (const text of texts) assert.doesNotMatch(text, /\bsoon\b|will be|coming|—|@|https?:/iu, feature);
  }
  assert.equal(withoutIds(null), "");
  assert.equal(withoutIds("98 runs in 2026"), "98 runs in 2026");
});
