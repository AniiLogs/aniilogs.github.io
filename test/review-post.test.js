import assert from "node:assert/strict";
import test from "node:test";
import { clock, postRunForReview, reviewMessage } from "../src/review-post.js";

const HOOK = `https://discord.com/api/webhooks/123456789012345678/${"a".repeat(68)}`;
const run = { player: "Nova*Star @everyone", trial: "Ice Training", difficulty: "Trial", clearTimeS: 224, playedAt: 1797588972,
  rules: ["clear time possible for the difficulty"], evidenceKey: "evidence/99887766554433221/abc.jpg" };
const store = (sizes) => ({ async get(key) { return key in sizes ? { body: new Uint8Array(sizes[key]) } : null; } });
async function posted(env, keys, status = 200) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), form: init.body }); return new Response(null, { status }); };
  try {
    const answer = await postRunForReview(env, run, keys).catch((error) => error);
    return { answer, calls };
  } finally {
    globalThis.fetch = real;
  }
}

test("a held run's post: who, what, the time and why, pinging nobody, without the limits or anything private", () => {
  assert.equal(clock(224), "3:44");
  const message = reviewMessage(run);
  assert.deepEqual(message.allowed_mentions, { parse: [] });
  const text = JSON.stringify(message);
  for (const part of ["3:44", "Ice Training · Trial", "a very fast clear time", "doesn't mean anyone cheated"]) assert.ok(text.includes(part), part);
  assert.equal(message.embeds[0].fields[0].value, "Nova\\*Star \\@everyone");
  assert.ok(!text.includes("99887766554433221"));
});

test("a held run's pictures go with the post under names of their own; no more than four, none that is gone", async () => {
  const keys = ["evidence/99887766554433221/abc.jpg", "gone.jpg", "g1.webp", "g2.png", "g3.jpg"];
  const { answer, calls } = await posted({ REVIEW_DISCORD_WEBHOOK: HOOK, EVIDENCE: store({ [keys[0]]: 10, "g1.webp": 10, "g2.png": 10, "g3.jpg": 10 }) }, keys);
  assert.equal(answer, true);
  assert.equal(calls[0].url, HOOK);
  const files = [...calls[0].form.entries()].filter(([name]) => name.startsWith("files[")).map(([name, file]) => [name, file.name, file.type]);
  assert.deepEqual(files, [["files[0]", "picture-1.jpg", "image/jpeg"], ["files[1]", "picture-2.webp", "image/webp"], ["files[2]", "picture-3.png", "image/png"]]);
  assert.ok(JSON.parse(calls[0].form.get("payload_json")).embeds.length);
});

test("nothing is posted without a Discord webhook address; a refusal is told without the address", async () => {
  for (const hook of [undefined, "", "https://example.com/api/webhooks/123456789012345678/abc", "http://discord.com/api/webhooks/1/2"]) {
    const { answer, calls } = await posted({ REVIEW_DISCORD_WEBHOOK: hook }, []);
    assert.deepEqual([answer, calls.length], [false, 0]);
  }
  const { answer } = await posted({ REVIEW_DISCORD_WEBHOOK: HOOK }, [], 404);
  assert.equal(answer.message, "Discord answered 404");
});
