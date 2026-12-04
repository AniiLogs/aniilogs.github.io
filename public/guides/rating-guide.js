// game-audit: n/a AniiLogs' Interlink AniiPoints and Parses, worked out from runs players send; no game rules of its own
// The Interlink AniiPoints guide (WIP): how src/interlink-rating.js scores the Season Ladder's AniiPoints view and Per Aniimo's
// AniiPoints (the owner, 2 Dec). guides.js marks the card and the page WIP (wip: true) and every
// section carries the "planned" badge. The developer-only team boards are left out until they are public.
// Same shape as interlink-guide.js; guides.js lists it on the Guides page as "rating".
(() => {
  const SECTIONS = Object.freeze([
    {
      id: "what-this-is",
      title: "What this is",
      basis: "planned",
      paragraphs: [
        "AniiPoints and Parses for Interlink. They show on the Season Ladder (Rank by: AniiPoints) and on Per Aniimo (pick an Aniimo, then AniiPoints). This is a work in progress: the numbers may still change, and nothing you play is lost or locked in.",
        "Two words the game already uses stay the game's: Score is the number on the result screen and pts are your season points. Ours are called AniiPoints and Parse.",
      ],
    },
    {
      id: "fights",
      title: "A fight, and who you're compared with",
      basis: "planned",
      paragraphs: [
        "A fight is one boss, or one pair of bosses, in one week. You're only ever compared with runs of that same fight, so different bosses, the two-boss fights and each week's fixed buffs never get mixed.",
        "Team sizes are kept apart too: Solo, Duo, Trio and four players. Solo, Duo and Trio runs had bots in the team, so they're compared with each other, not with full teams.",
        "On each fight you count once, with your best run. Sending more runs never pads anything; it only gives you more chances at a better run.",
      ],
    },
    {
      id: "parse",
      title: "Parse: how you did on a fight",
      basis: "planned",
      paragraphs: [
        "Your Parse on a fight is the share of the other players' best runs there that your best run beat or tied: 99 means you beat 99 of every 100. Alone on a fight, you get 100.",
        "On the Season Ladder it's measured on your Avg DPS against everyone on that fight, whatever Aniimo they brought: picking the right Aniimo for each boss is part of the skill.",
      ],
      table: {
        columns: ["Parse", "Colour"],
        rows: [["100", "Gold"], ["99", "Pink"], ["95 to 98", "Orange"], ["75 to 94", "Purple"], ["50 to 74", "Blue"], ["25 to 49", "Green"], ["0 to 24", "Grey"]],
      },
    },
    {
      id: "points",
      title: "AniiPoints: what ranks you",
      basis: "planned",
      paragraphs: [
        "Each fight gives AniiPoints: 100 × (your Avg DPS ÷ the best Avg DPS there) or your Parse, whichever is higher, plus 20 × (your Avg DPS ÷ the best). The best run on a fight gets 120; half its damage with a low Parse gets about 60.",
        "Your AniiPoints from every fight of the season are added up, and the middle fight counts double, as its stars do. Being near the top on more fights is what climbs the ladder; beating someone once doesn't beat them overall.",
        "A fight you didn't play gives no AniiPoints. Your average Parse is shown next to your AniiPoints, but you're ranked by AniiPoints.",
      ],
      table: {
        columns: ["Your run against the best", "Your Parse", "AniiPoints"],
        rows: [["The best run", "100", "120"], ["90% of it", "80", "108"], ["70% of it", "85", "99"], ["50% of it", "10", "60"]],
      },
    },
    {
      id: "roles",
      title: "Damage, Break and Support: three rankings",
      basis: "planned",
      paragraphs: [
        "Damage, Break and Support each have their own AniiPoints, so breakers and supports aren't measured on damage. Switch Role to see each one. The three are never added together.",
        "Break works like Damage, with your BREAK per second in place of your Avg DPS. A run you didn't clear counts for Break and Support only if it lasted at least a minute.",
        "A run counts for Support when all four of your Aniimo are Support, Healer or Regen. The game's results don't show who boosted whom, so you're measured by the damage your teammates dealt together. With a Healer in your team, your Healing per second can count instead, whichever earns you more. Both are compared with everyone on that fight.",
      ],
    },
    {
      id: "per-aniimo",
      title: "Per Aniimo: AniiPoints with one Aniimo",
      basis: "planned",
      paragraphs: [
        "Pick an Aniimo on Per Aniimo and switch Rank by to AniiPoints: only runs where that Aniimo was the player's main (their lead on the Party screen) count, compared with each other. The best run with it on a fight gets 120, even if another Aniimo did more damage there.",
        "So every Aniimo has its own ladder. If you're strong with several Aniimo, you show high on each of their ladders; your profile lists your AniiPoints with each.",
      ],
    },
    {
      id: "seasons",
      title: "Seasons and splits",
      basis: "planned",
      paragraphs: [
        "AniiPoints run for one Interlink season and start again with the next. A split is a filter: pick one to see only its weeks, or the whole season.",
      ],
    },
    {
      id: "fair-play",
      title: "Runs and fights that earn nothing",
      basis: "planned",
      paragraphs: [
        "A run the checks couldn't confirm, or one staff turned down, earns no AniiPoints and no Parse. It stays on the other boards as it is.",
        "If a fight is broken (a bug, or something that can be exploited), staff can leave the whole fight out of AniiPoints.",
      ],
    },
  ]);

  window.AniilogsGuides = window.AniilogsGuides || [];
  window.AniilogsGuides.push(Object.freeze({
    id: "rating",
    wip: true,
    title: "Interlink AniiPoints",
    summary: "How the Season Ladder's AniiPoints and Per Aniimo's AniiPoints are worked out: a Parse on each fight, and AniiPoints added up over the season.",
    intro: "How Interlink AniiPoints and Parses work. On each fight, your best run gets a Parse (how many of the others you beat) and AniiPoints (the best run gets 120); your AniiPoints add up over the season and decide your place. This is a work in progress.",
    sections: SECTIONS,
  }));
})();
