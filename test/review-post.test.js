import assert from "node:assert/strict";
import test from "node:test";
import { clock, reviewConfig, reviewMessage, voteButtons } from "../src/review-post.js";

const KEY = "ab".repeat(32);
test("review threads stay off until the channel, the public key and the bot's token are all set", () => {
  const all = { REVIEW_FORUM: "1583529939108364409", DISCORD_PUBLIC_KEY: KEY, DISCORD_BOT_TOKEN: "token" };
  assert.equal(reviewConfig(all).votes, 5);
  assert.equal(reviewConfig({ ...all, REVIEW_VOTES: "3" }).votes, 3);
  for (const name of Object.keys(all)) assert.equal(reviewConfig({ ...all, [name]: undefined }), null, name);
  assert.equal(reviewConfig({ ...all, DISCORD_PUBLIC_KEY: "nothex" }), null);
});

test("a held run's post: who, what, the time and why, pinging nobody, with a button for each side", () => {
  assert.equal(clock(224), "3:44");
  const message = reviewMessage({ submissionId: "abcdefgh1234", player: "Nova*Star @everyone", trial: "Ice", difficulty: "Trial", clearTimeS: 224, playedAt: 1797588972,
    rules: ["clear time possible for the difficulty"], evidenceKey: "evidence/99887766554433221/abc.jpg" }, 5);
  assert.deepEqual(message.allowed_mentions, { parse: [] });
  const text = JSON.stringify(message);
  for (const part of ["3:44", "Ice Training · Trial", "a very fast clear time", "doesn't mean anyone cheated", "lead by 5 votes"]) assert.ok(text.includes(part), part);
  assert.equal(message.embeds[0].fields[0].value, "Nova\\*Star \\@everyone");
  assert.ok(!text.includes("99887766554433221"));
  assert.deepEqual(voteButtons("abcdefgh1234", { up: 2, down: 1 })[0].components.map((button) => [button.label, button.custom_id]),
    [["Approve (2)", "review:up:abcdefgh1234"], ["Reject (1)", "review:down:abcdefgh1234"]]);
});
