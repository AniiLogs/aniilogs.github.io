import test from "node:test";
import assert from "node:assert/strict";
import { interlinkRating, seasonRating } from "../src/interlink-rating.js";

const near = (actual, expected, places = 1) => assert.equal(Math.round(actual * 10 ** places) / 10 ** places, expected);

test("Season Rating: the best main, then each next main adds 60%, 36%, 22%... of what it has above 100", () => {
  // the guide's examples (public/guides/rating-guide.js)
  near(seasonRating([135, 130, 125, 120]), 166.3);
  near(seasonRating([125, 125, 125, 125, 125, 125]), 159.6);
  near(seasonRating([140]), 140);
  near(seasonRating([105, 105, 105, 105, 105, 105]), 111.9);
  // a main at or below typical adds nothing; order doesn't matter
  near(seasonRating([90, 140, 100]), 140);
  assert.equal(seasonRating([]), 0);
  // only ten mains count
  assert.equal(seasonRating(Array(30).fill(150)), seasonRating(Array(10).fill(150)));
});

test("Only each player's best run on a fight counts, however many they send", () => {
  const one = interlinkRating([{ who: "a", cycle: "1", bossId: "b", partySize: 4, main: "Emberpup", avgDps: 50000 },
    { who: "b", cycle: "1", bossId: "b", partySize: 4, main: "Emberpup", avgDps: 40000 }]);
  const many = interlinkRating([
    ...Array.from({ length: 50 }, (_, i) => ({ who: "a", cycle: "1", bossId: "b", partySize: 4, main: "Emberpup", avgDps: 10000 + i })),
    { who: "a", cycle: "1", bossId: "b", partySize: 4, main: "Emberpup", avgDps: 50000 },
    { who: "b", cycle: "1", bossId: "b", partySize: 4, main: "Emberpup", avgDps: 40000 }]);
  assert.deepEqual(many.players.map((p) => [p.who, p.rating]), one.players.map((p) => [p.who, p.rating]));
});

test("Rating and Parse against the same main: 100 is typical, Parse once ten players are in the group", () => {
  const runs = Array.from({ length: 10 }, (_, i) => ({ who: `p${i}`, cycle: "1", bossId: "b", partySize: 4, main: "Emberpup", avgDps: (i + 1) * 1000 }));
  const { players, fights } = interlinkRating(runs);
  assert.equal(fights, 1);
  // median 5500, the main's strength 1: the best (10000) is 181.8, the worst 18.2
  assert.equal(players[0].who, "p9");
  near(players[0].rating, 181.8);
  assert.deepEqual([players[0].fights[0].parse, players.at(-1).fights[0].parse], [100, 0]);
  // nine players: no Parse yet
  const few = interlinkRating(runs.slice(1));
  assert.ok(few.players.every((p) => p.fights[0].parse === null));
});

test("A weaker Aniimo's player is judged against that Aniimo, not against the strongest", () => {
  const runs = [
    ...Array.from({ length: 10 }, (_, i) => ({ who: `s${i}`, cycle: "1", bossId: "b", partySize: 4, main: "Strong", avgDps: 175000 + i * 1000 })),
    ...Array.from({ length: 10 }, (_, i) => ({ who: `w${i}`, cycle: "1", bossId: "b", partySize: 4, main: "Weak", avgDps: 85000 + i * 1000 })),
    { who: "hero", cycle: "1", bossId: "b", partySize: 4, main: "Weak", avgDps: 117000 },
    { who: "plain", cycle: "1", bossId: "b", partySize: 4, main: "Strong", avgDps: 180000 },
  ];
  const { players } = interlinkRating(runs);
  const of = (who) => players.find((p) => p.who === who).rating;
  // the hero did far less damage than the typical Strong player, but outplayed the Weak ones: the higher Rating
  assert.ok(of("hero") > 110, `hero ${of("hero")}`);
  // near typical; a little over while the field is small, as each main's strength is settled towards typical
  assert.ok(Math.abs(of("plain") - 100) < 6, `plain ${of("plain")}`);
  assert.ok(of("hero") > of("plain"));
});

test("A main's season Rating is spread over every fight; weeks and team sizes are kept apart", () => {
  const runs = [
    { who: "a", cycle: "1", bossId: "x", partySize: 4, main: "Emberpup", avgDps: 1000 },
    { who: "b", cycle: "1", bossId: "y", partySize: 4, main: "Emberpup", avgDps: 1000 },
  ];
  const { players, fights } = interlinkRating(runs);
  assert.equal(fights, 2);
  // each played one of two fights at exactly typical: 100 / 2
  assert.deepEqual(players.map((p) => p.rating), [50, 50]);
  // the same boss in another week, or with another team size, is its own group
  const split = interlinkRating([
    { who: "a", cycle: "1", bossId: "x", partySize: 4, main: "Emberpup", avgDps: 1000 },
    { who: "b", cycle: "2", bossId: "x", partySize: 4, main: "Emberpup", avgDps: 3000 },
    { who: "c", cycle: "1", bossId: "x", partySize: 2, main: "Emberpup", avgDps: 3000 },
  ]);
  assert.equal(split.fights, 2);
  assert.ok(split.players.every((p) => p.fights[0].players === 1));
});

test("Playing one fight on many mains earns next to nothing", () => {
  const field = Array.from({ length: 9 }, (_, f) => Array.from({ length: 5 }, (_, i) => (
    { who: `f${i}`, cycle: "1", bossId: `b${f}`, partySize: 4, main: `M${i}`, avgDps: 100000 }))).flat();
  const spammer = Array.from({ length: 20 }, (_, i) => ({ who: "spam", cycle: "1", bossId: "b0", partySize: 4, main: `S${i}`, avgDps: 150000 }));
  const { players } = interlinkRating([...field, ...spammer]);
  const spam = players.find((p) => p.who === "spam");
  const steady = players.find((p) => p.who === "f0");
  assert.ok(spam.rating < 30, `spam ${spam.rating}`);
  assert.ok(steady.rating > spam.rating);
});
