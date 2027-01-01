import assert from "node:assert/strict";
import test from "node:test";

import { bossRecords, copiesAgree, copyAgreement, eggCheckLimits, eggOutliers, eggStandingChecks, interlinkCards, interlinkCheckLimits, interlinkVerdict, limitPreview, outliersOf, screenCheckLimits, screenChecks, staffReasons, withoutTreasure } from "../src/run-checks.js";
import { slotIsBot } from "../src/bots.js";
import { ARENA_EFFECTS, withoutArena } from "../src/arena-effects.js";
import { INTERLINK_WEEK_BUFFS } from "../src/interlink-week-buffs.js";

// made-up rows and limits only
const copy = (id, sender, score, stars = 20, extra = {}) => ({ id, sender, score, stars, clearTimeS: 180, players: [], ...extra });

test("copies: two senders agreeing verify; three copies keep what most agree on; two answers are for the reading", () => {
  const a = copy("a", "p1", 20000);
  const b = copy("b", "p2", 20000);
  const c = copy("c", "p3", 2000);
  assert.deepEqual(copyAgreement(a, [a, b]), { senders: 2, agreeing: 2, verified: true, oddOneOut: false, contradicted: false });
  // the odd one out is a misread, not a staff matter
  assert.equal(copyAgreement(a, [a, b, c]).verified, true);
  assert.deepEqual(copyAgreement(c, [a, b, c]), { senders: 3, agreeing: 1, verified: false, oddOneOut: true, contradicted: false });
  // two copies, two answers
  assert.deepEqual(copyAgreement(a, [a, c]), { senders: 2, agreeing: 1, verified: false, oddOneOut: false, contradicted: true });
  // two pairs that disagree: nobody wins
  const d = copy("d", "p4", 2000);
  assert.equal(copyAgreement(a, [a, b, c, d]).verified, false);
  // one sender's two copies are one copy
  assert.equal(copyAgreement(a, [a, copy("a2", "p1", 20000)]).verified, false);
  // time within a second; Battle Data cards equal for the players both list
  assert.equal(copiesAgree(a, { ...b, clearTimeS: 181 }), true);
  assert.equal(copiesAgree(a, { ...b, clearTimeS: 183 }), false);
  const card = { name: "Someone", avgDps: 100, breakValue: 1, damageTaken: 2, heal: 3 };
  assert.equal(copiesAgree({ ...a, players: [card] }, { ...b, players: [{ ...card, name: "some one" }] }), true);
  assert.equal(copiesAgree({ ...a, players: [card] }, { ...b, players: [{ ...card, avgDps: 101 }] }), false);
  assert.equal(copiesAgree({ ...a, players: [card] }, { ...b, players: [{ ...card, name: "Other", avgDps: 5 }] }), true);
  assert.equal(copiesAgree({ ...a, score: null }, { ...b, score: null }), false);
});

test("verdict: impossible values go to staff; misreads get nothing; a reading counts only when plausible and showing less", () => {
  const lone = { senders: 1, agreeing: 1, verified: false, oddOneOut: false, contradicted: false };
  // made-up numbers: what was sent, what the picture read, the run's star cap
  const reading = (sent, read, cap = 40) => {
    const differences = ["score", "stars"].filter((field) => read[field] != null && read[field] !== sent[field]).map((field) => ({ field, sent: sent[field], read: read[field] }));
    return { agreement: lone, reading: { checked: 3, differences }, read, sent, cap };
  };
  assert.equal(interlinkVerdict({ flags: [{ rule: "stars above the cap" }] }).state, "mismatch");
  assert.deepEqual(interlinkVerdict({ misread: [{ rule: "stars track score" }], ...reading({ score: 9000, stars: 9 }, { score: 4000, stars: 4 }) }), { state: null });
  assert.deepEqual(interlinkVerdict(reading({ score: 20000, stars: 20 }, { score: 20000, stars: 20 })), { state: "match", verifiedBy: "reading" });
  // the five shapes the reader produced by itself: no badge, no staff, and the reason recorded
  const harmless = [
    [{ score: 17391, stars: 17 }, { score: 71, stars: 0 }, "reading not plausible: fewer digits"],
    [{ score: 13258, stars: 13 }, { score: 0, stars: 13 }, "reading not plausible: fewer digits"],
    [{ score: 11347, stars: 11 }, { score: 615, stars: 3 }, "reading not plausible: fewer digits"],
    [{ score: 6301, stars: 6 }, { score: 89, stars: 6 }, "reading not plausible: fewer digits"],
    [{ score: 8215, stars: 8 }, { score: 8275, stars: 8 }, "sent lower than the picture"],
  ];
  for (const [sent, read, note] of harmless) assert.deepEqual(interlinkVerdict(reading(sent, read)), { state: null, note }, JSON.stringify(sent));
  // a reading whose own score and stars don't fit each other, or that read nothing for one of them
  assert.deepEqual(interlinkVerdict(reading({ score: 30000, stars: 30 }, { score: 21000, stars: 5 })), { state: null, note: "reading not plausible: its score and stars don't fit" });
  assert.deepEqual(interlinkVerdict(reading({ score: 30000, stars: 30 }, { score: 21000, stars: null })), { state: null, note: "reading not plausible: score or stars not read" });
  // a real mismatch: sent 99,000 with 40 stars, the picture 34,333 with 20 (on a boss whose cap is 20 those fit)
  const cheat = interlinkVerdict(reading({ score: 99000, stars: 40 }, { score: 34333, stars: 20 }, 20));
  assert.equal(cheat.state, "mismatch");
  assert.deepEqual(cheat.staff, [{ why: "picture shows less", differences: [{ field: "score", sent: 99000, read: 34333 }, { field: "stars", sent: 40, read: 20 }], shown: { score: 34333, stars: 20 } }]);
  // read once: a differing picture is never read a second time
  assert.equal(interlinkVerdict({ ...reading({ score: 99000, stars: 40 }, { score: 34333, stars: 20 }, 20), readable: true }).needs, undefined);
  assert.deepEqual(interlinkVerdict({ agreement: lone, reading: { checked: 0, differences: [] } }), { state: "unreadable" });
  assert.deepEqual(interlinkVerdict({ agreement: lone, reading: { checked: 3, differences: [{ field: "x Avg DPS", sent: 1, read: 2 }] }, read: { score: 1, stars: 0 }, sent: { score: 1, stars: 0 }, cap: 20 }), { state: null });
  assert.deepEqual(interlinkVerdict({ agreement: lone, wanted: true, readable: true }), { state: null, needs: "reading" });
  assert.deepEqual(interlinkVerdict({ agreement: lone, wanted: false, readable: true }), { state: null });
  // copies that contradict: the same test on the copy's own reading
  const contradicted = { ...lone, senders: 2, contradicted: true };
  assert.deepEqual(interlinkVerdict({ agreement: contradicted, readable: true }), { state: null, needs: "reading" });
  assert.equal(interlinkVerdict({ ...reading({ score: 21000, stars: 21 }, { score: 20000, stars: 20 }), agreement: contradicted }).state, "mismatch");
  assert.deepEqual(interlinkVerdict({ ...reading({ score: 19000, stars: 19 }, { score: 20000, stars: 20 }), agreement: contradicted }), { state: null, note: "sent lower than the picture" });
  assert.deepEqual(interlinkVerdict({ ...reading({ score: 19381, stars: 19 }, { score: 81, stars: 0 }), agreement: contradicted }), { state: null, note: "reading not plausible: fewer digits" });
  assert.deepEqual(interlinkVerdict({ ...reading({ score: 20000, stars: 20 }, { score: 20000, stars: 20 }), agreement: contradicted }), { state: "match", verifiedBy: "reading" });
  // the staff list's words: the picture against what was sent
  assert.deepEqual(staffReasons({ staff: cheat.staff }, "mismatch"), ["Its picture shows less than was sent: the picture shows score 34,333 and 20 stars; sent: score 99,000 and 40 stars."]);
});

test("Egg Heist and screen limits: only from their secrets, any part may be left out, nothing without them", () => {
  assert.equal(eggCheckLimits({}), null);
  assert.equal(eggCheckLimits({ EGG_CHECK_LIMITS: "{oops" }), null);
  assert.equal(eggCheckLimits({ EGG_CHECK_LIMITS: "{}" }), null);
  assert.equal(eggCheckLimits({ EGG_CHECK_LIMITS: JSON.stringify({ maxLoot: { Easy: 10 }, minTimeS: { Easy: 50 }, maxDefeats: 9 }) }), null);   // the old fixed limits say nothing
  const points = eggCheckLimits({ EGG_CHECK_LIMITS: JSON.stringify({ maxPointsPerMatch: 10, minMatchS: 100 }) });
  assert.deepEqual(eggStandingChecks({ score: 125, at: 1000 }, { score: 100, at: 990 }, 0, points).map((f) => f.rule), ["egg points"]);
  assert.deepEqual(eggStandingChecks({ score: 125, at: 1000 }, { score: 100, at: 990 }, 3, points), []);          // three matches sent
  assert.deepEqual(eggStandingChecks({ score: 125, at: 1300 }, { score: 100, at: 990 }, 0, points), []);         // time for four
  assert.equal(screenCheckLimits({ SCREEN_CHECK_LIMITS: "[]" }), null);
  const screen = screenCheckLimits({ SCREEN_CHECK_LIMITS: JSON.stringify({ maxOver40: 5, copyFailed: true }) });
  assert.deepEqual(screenChecks({ screenCheck: { result: { source: "window" } } }, screen), []);
  assert.deepEqual(screenChecks({ screenCheck: { result: { source: "screen", copy: "ok", over40: 5 } } }, screen), []);
  assert.deepEqual(screenChecks({ screenCheck: { result: { source: "screen", copy: "ok", over40: 6 }, battleData: { source: "screen", copy: "failed" } } }, screen)
    .map((f) => [f.rule, f.screen]), [["screen differs", "result"], ["screen copy failed", "battleData"]]);
});

test("staff read every reason as a sentence", () => {
  const reasons = staffReasons({ staff: [{ why: "impossible", rule: "stars above the cap", sent: 26, expected: 20 }],
    reviewOnly: { flags: [{ rule: "egg loot", sent: 90000, limit: 50000 }] } }, "mismatch");
  assert.deepEqual(reasons, ["26 stars sent; this boss gives at most 20.", "90,000 loot; a match at this difficulty gives at most 50,000."]);
  // a decided review-only flag is no longer a reason
  assert.deepEqual(staffReasons({ reviewOnly: { flags: [{ rule: "egg loot" }], decision: { decision: "confirmed" } } }, null), []);
  // checks stored before 21 Nov
  assert.match(staffReasons({ rules: { flags: [{ rule: "Avg DPS add up to the meter's DPS", sent: 1, expected: 2 }] } }, "mismatch")[0], /note only/u);
});

test("Egg Heist matches: compared with the best of the other players at their difficulty; loot without one rare treasure; time the other way round", () => {
  const rule = { top: 0.5, least: 2, others: 3, times: 4 };
  const match = (id, who, over = {}) => ({ id, who, counts: true, loot: 100, defeats: 10, timeS: 400, ...over });
  const others = [match("a", "1", { loot: 300 }), match("b", "2", { loot: 100, defeats: 30, timeS: 200 }), match("c", "3"), match("d", "4")];
  const flags = (one, rows = others) => eggOutliers([...rows, one], rule).get(one.id);
  // the others' best: loot 300 and 100 average 200, defeats 30 and 10 average 20, times 200 and 400 average 300
  assert.equal(flags(match("x", "9", { loot: 800, defeats: 80, timeS: 75 })), undefined);           // at it is not past it
  assert.deepEqual(flags(match("x", "9", { loot: 801, defeats: 81, timeS: 74 })), [{ rule: "egg outlier", figure: "loot", sent: 801, average: 200 },
    { rule: "egg outlier", figure: "defeats", sent: 81, average: 20 }, { rule: "egg outlier", figure: "time", sent: 74, average: 300 }]);
  assert.equal(flags(match("x", "9", { timeS: null })), undefined);                                 // not won: no time to judge
  // their own other matches, and rejected ones, are no measure
  assert.equal(flags(match("x", "9", { loot: 801 }), [...others, match("y", "9", { loot: 900 }), match("z", "8", { loot: 900, counts: false })]).length, 1);
  assert.equal(flags(match("x", "9", { loot: 801 }), [...others, match("z", "8", { loot: 900 })]), undefined);   // somebody else came near: no outlier any more
  assert.equal(flags(match("x", "9", { loot: 1e6 }), others.slice(0, 2)), undefined);               // too few others
  assert.deepEqual([...eggOutliers(others, null)], []);
  // one rare treasure is luck: it comes off, and off the measure too
  assert.deepEqual([withoutTreasure(10000700), withoutTreasure(7777777), withoutTreasure(900)], [{ value: 700, treasure: 10000000 }, { value: 0, treasure: 7777777 }, { value: 900, treasure: null }]);
  assert.equal(flags(match("x", "9", { loot: 10000700 })), undefined);
  assert.deepEqual(flags(match("x", "9", { loot: 10000900 })), [{ rule: "egg outlier", figure: "loot", sent: 10000900, average: 200, compared: 900, treasure: 10000000 }]);
  assert.equal(flags(match("x", "9", { loot: 801 }), [match("t", "7", { loot: 10000050 }), ...others]).length, 1);
  assert.deepEqual(staffReasons({ reviewOnly: { flags: [...flags(match("x", "9", { loot: 10000900 })), { rule: "egg outlier", figure: "defeats", sent: 84, average: 39, difficulty: "Chaos" },
    { rule: "egg outlier", figure: "time", sent: 74, average: 300, difficulty: "Chaos" }] } }, null),
  ["10,000,900 loot (900 without one treasure of 10,000,000); the best of the others average 200.", "84 defeats; the most of the others at Chaos average 39.", "Won in 74 s; the fastest of the others at Chaos average 300 s."]);
});

// ---------------------------------------------------------------- Interlink: compared with the best of its boss, made-up numbers
const RULE = { top: 0.5, least: 2, others: 3, times: 4 };
const secret = (value) => interlinkCheckLimits({ INTERLINK_CHECK_LIMITS: JSON.stringify(value) });

test("Interlink comparison: from the secret only; either part can be left out; a missing, broken or incomplete secret checks nothing", () => {
  for (const text of [undefined, "{oops", "[1]", "{}"]) assert.equal(interlinkCheckLimits({ INTERLINK_CHECK_LIMITS: text }), null);
  assert.deepEqual(secret({ outlier: RULE }), { outlier: RULE });
  for (const part of Object.keys(RULE)) assert.equal(secret({ outlier: { ...RULE, [part]: undefined } }), null, part);
  for (const wrong of [{ top: 1.5 }, { top: 0 }, { least: 0 }, { others: "3" }, { times: 0.5 }]) assert.equal(secret({ outlier: { ...RULE, ...wrong } }), null);
  assert.deepEqual(secret({ maxPlayerAvgDps: 5, maxTeamDps: 5, fight: { clockRate: { max: 2 } } }), { fight: { clockRate: { max: 2 } } });   // the old limits say nothing
  assert.deepEqual(outliersOf([{ card: 1, uid: "1", name: "a", avgDps: 1e9 }], bossRecords([]), null), []);
});

test("Interlink comparison: a run far above the best of the other players; their own runs, rejected ones and too few players don't count", () => {
  const player = (uid, avgDps, name = null, card = 1) => ({ card, uid, name, avgDps });
  const run = (id, players, counts = true) => ({ id, counts, players });
  const field = (...more) => bossRecords([run("a", [player("1", 100), player("2", 60, null, 2)]), run("b", [player("1", 90), player("3", 20, null, 2)]), run("c", [player("4", 40)]), ...more]);
  // the others' best, each once: 100, 60, 40, 20; the best half of them average 80
  const high = [player("9", 321)];
  assert.deepEqual(outliersOf(high, field(run("x", high)), RULE), [{ rule: "outlier", card: 1, sent: 321, average: 80 }]);
  assert.deepEqual(outliersOf([player("9", 320)], field(), RULE), []);                       // at it is not above it
  // the player's own runs are no measure for them, under their name neither once the boss's runs give it their UID
  assert.equal(outliersOf(high, field(run("x", high), run("y", [player("9", 300)])), RULE).length, 1);
  const named = [player("9", 321, "ansel")];
  assert.equal(outliersOf(named, field(run("x", named), run("y", [player(null, 300, "ansel")])), RULE).length, 1);
  assert.equal(outliersOf(high, field(run("y", [player("8", 300)])), RULE).length, 0);        // somebody else reached it: no outlier any more
  assert.equal(outliersOf(high, field(run("y", [player("8", 300)], false)), RULE).length, 1); // ... but not by a run staff rejected
  // a name two UIDs have is nobody's
  const two = bossRecords([run("a", [player("1", 10, "ansel"), player("2", 20, "ansel", 2), player(null, 5, "ansel", 3)])]);
  assert.deepEqual(two.best, [["u:2", 20], ["u:1", 10], ["n:ansel", 5]]);
  // too few others: nothing to compare with
  assert.deepEqual(outliersOf([player("9", 1e6)], bossRecords([run("a", [player("1", 1), player("2", 1)])]), RULE), []);
  // at least so many of the best, however small the share
  assert.equal(outliersOf(high, field(), { ...RULE, top: 0.01, least: 3 })[0].average, 67);
});

test("Interlink comparison in words: the card by its place, the boss, and the hint when the meter says something else", () => {
  const flag = { rule: "outlier", card: 2, sent: 285000, average: 113000, boss: "Alpha Luminelle" };
  assert.deepEqual(staffReasons({ outlier: [flag] }, null), ["Player 2: 285,000 DPS; the best of the others at Alpha Luminelle average 113,000."]);
  assert.match(staffReasons({ outlier: [{ ...flag, meterDps: 2100, cardsSum: 21000 }] }, null)[0], /look at the Battle Data picture for a misread first/u);
  assert.deepEqual(staffReasons({ outlier: [{ ...flag, compared: 120000, effect: "Berserker" }] }, null), ["Player 2: 285,000 DPS (120,000 without Berserker); the best of the others at Alpha Luminelle average 113,000."]);
  assert.deepEqual(staffReasons({ outlier: [flag] }, "confirmed"), []);                       // decided: nothing to look at
});

test("arena effects: Berserker by the HP a card lost, of its main Aniimo; any other effect, or none, changes nothing", () => {
  const card = (damageTaken, heal = 0) => ({ avgDps: 28000, damageTaken, heal });
  const dps = (one, effect = "Berserker", aniimo = "Nobody yet") => withoutArena(one, effect, aniimo).avgDps;      // 13,500 HP
  assert.deepEqual([0, 1349, 1350, 6750, 12200, 99999].map((lost) => dps(card(lost))), [28000, 28000, 23333, 14000, 10000, 10000]);
  assert.equal(dps(card(8000, 1250)), 14000);                                    // healed is not lost
  assert.equal(dps(card(1000, 5000)), 28000);
  assert.equal(dps({ avgDps: 28000, damageTaken: null, heal: null }), 28000);
  assert.ok(dps(card(9000), "Berserker", "Helmut") < dps(card(9000), "Berserker", "Buffby"));                    // the smaller one lost more of its HP
  assert.deepEqual(withoutArena(card(9000), "Charge Crit"), { avgDps: 28000, effect: null });
  assert.deepEqual(withoutArena(card(9000), undefined), { avgDps: 28000, effect: null });
  // the effects are the game's names, as the weeks have them
  const names = new Set(Object.values(INTERLINK_WEEK_BUFFS).flat().map((one) => one?.effect?.name));
  for (const name of Object.keys(ARENA_EFFECTS)) assert.ok(names.has(name), name);
  // compared without it, told with it
  const records = bossRecords([{ id: "a", counts: true, players: [1, 2, 3, 4].map((uid) => ({ card: 1, uid: String(uid), name: null, avgDps: 100 })) }]);
  const mine = (lost) => [{ card: 1, uid: "9", name: null, sent: 1000, ...withoutArena({ avgDps: 1000, damageTaken: lost }, "Berserker") }];
  assert.deepEqual(outliersOf(mine(99999), records, RULE), []);
  assert.deepEqual(outliersOf(mine(1350), records, RULE), [{ rule: "outlier", card: 1, sent: 1000, average: 100, compared: 833, effect: "Berserker" }]);
});

test("Interlink cards: real players by their place, bots and unread cards out, far from the meter noted", () => {
  const lineup = [{ name: "Alpha", slot: 0, cp: 400 }, { name: "Flora", slot: 2 }];
  const players = [{ name: "Gamma", avgDps: null }, { name: "Alpha", avgDps: 1200 }, "not a card", { name: "Beta", avgDps: -1 }, { name: "Flora", avgDps: 600 }];
  const read = (meterDps, list = players) => interlinkCards({ players: list, lineup, meterDps }, slotIsBot);
  assert.deepEqual([read(null).read, read(null).sum, read(null).cards.map((item) => [item.card, item.avgDps])], [true, 1800, [[2, 1200]]]);
  assert.deepEqual([5000, 6000, 700, 500, null, 0].map((meter) => read(meter).meterFarOff), [false, true, false, true, false, false]);
  assert.deepEqual([read(500, []).read, read(500, []).sum, read(500, []).meterFarOff], [false, null, false]);
  // a real player with a bot's name (CP on the Party card) is one; without a bot rule the card's own ai flag decides
  assert.equal(interlinkCards({ players: [{ name: "Flora", avgDps: 5 }], lineup: [{ name: "Flora", cp: 4000 }] }, slotIsBot).cards.length, 1);
  assert.equal(interlinkCards({ players: [{ name: "Gamma", avgDps: 5, ai: true }] }).cards.length, 0);
});

test("Interlink limit preview: each run once across its copies, runs without Avg DPS and far from the meter counted, no names", () => {
  const card = (name, avgDps) => ({ name, avgDps });
  const lineup = [{ name: "Alpha", slot: 0, cp: 400 }, { name: "Beta", slot: 1, cp: 500 }];
  const rows = [
    // one run, sent by both team-mates (the newest copy stands for it)
    { kind: "interlink_run", submissionId: "a1", createdAt: 10, players: [card("Alpha", 1200), card("Beta", 900)], meterDps: 2000, extra: { instanceId: "x1", lineup } },
    { kind: "interlink_run", submissionId: "a2", createdAt: 11, players: [card("Alpha", 1200), card("Beta", 900)], meterDps: 2000, extra: { instanceId: "x1", lineup } },
    // a run of its own (no instance id)
    { kind: "interlink_run", submissionId: "b1", createdAt: 12, players: [card("Alpha", 500)], meterDps: 600, extra: { lineup } },
    // ten times the meter: checked, and counted as far off
    { kind: "interlink_run", submissionId: "c1", createdAt: 13, players: [card("Alpha", 9000)], meterDps: 900, extra: { instanceId: "x2", lineup } },
    // no Battle Data read
    { kind: "interlink_run", submissionId: "d1", createdAt: 14, players: [card("Beta", null)], meterDps: 900, extra: { lineup } },
    { kind: "eggheist_match", score: 1, extra: {} },
  ];
  const preview = limitPreview(rows, { interlink: { outlier: RULE } }, slotIsBot).interlink;
  assert.deepEqual(preview.limits, { outlier: RULE });
  assert.equal("skippedAsMisread" in preview, false);
  assert.deepEqual([preview.copies, preview.runs, preview.runsChecked, preview.noAvgDps, preview.meterFarOff], [5, 4, 3, 1, 1]);
  assert.deepEqual(preview.playerAvgDps, { rows: 4, min: 500, p10: 500, p50: 900, p90: 1200, p99: 1200, max: 9000 });
  assert.deepEqual(preview.teamDps, { rows: 3, min: 500, p10: 500, p50: 2100, p90: 2100, p99: 2100, max: 9000 });
  assert.equal(/Alpha|Beta/u.test(JSON.stringify(preview)), false);
  // without candidate limits: the distributions, nothing flagged
  const none = limitPreview(rows, {}, slotIsBot).interlink;
  assert.deepEqual([none.limits, none.runs, none.runsChecked], [null, 4, 3]);
});
