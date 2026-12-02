// game-audit: n/a AniiLogs' Interlink points and Parses, worked out from runs players send; no game rules of its own
// The Interlink points guide (WIP): how src/interlink-rating.js scores the Season Ladder's Points view and Per Aniimo's
// Points (the owner, 2 Dec, after FF Logs' rankings). guides.js marks the card and the page WIP (wip: true) and every
// section carries the "planned" badge. The developer-only team boards are left out until they are public.
// Same shape as interlink-guide.js; guides.js lists it on the Guides page as "rating".
(() => {
  const SECTIONS = Object.freeze([
    {
      id: "what-this-is",
      title: "What this is",
      basis: "planned",
      paragraphs: [
        "Points and Parses for Interlink, scored the way raid-log sites such as FF Logs score their raids. They show on the Season Ladder (Rank by: Points) and on Per Aniimo (pick an Aniimo, then Points). This is a work in progress: the numbers may still change, and nothing you play is lost or locked in.",
        "Two words the game already uses stay the game's: Score is the number on the result screen and pts are your season points. Ours are called Points and Parse.",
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
      note: "The colours are FF Logs' own.",
    },
    {
      id: "points",
      title: "Points: what ranks you",
      basis: "planned",
      paragraphs: [
        "Each fight gives points by FF Logs' All Star formula: 100 × (your Avg DPS ÷ the best Avg DPS there) or your Parse, whichever is higher, plus 20 × (your Avg DPS ÷ the best). The best run on a fight gets 120; half its damage with a low Parse gets about 60.",
        "Your points from every fight of the season are added up, and the middle fight counts double, as its stars do. Being near the top on more fights is what climbs the ladder; beating someone once doesn't beat them overall.",
        "A fight you didn't play gives no points. Your average Parse is shown next to your points, but you're ranked by points.",
      ],
      table: {
        columns: ["Your run against the best", "Your Parse", "Points"],
        rows: [["The best run", "100", "120"], ["90% of it", "80", "108"], ["70% of it", "85", "99"], ["50% of it", "10", "60"]],
      },
    },
    {
      id: "per-aniimo",
      title: "Per Aniimo: points with one Aniimo",
      basis: "planned",
      paragraphs: [
        "Pick an Aniimo on Per Aniimo and switch Rank by to Points: only runs where that Aniimo was the player's main (their lead on the Party screen) count, compared with each other. The best run with it on a fight gets 120, even if another Aniimo did more damage there.",
        "So every Aniimo has its own ladder, like FF Logs ranks each job on its own. If you're strong with several Aniimo, you show high on each of their ladders; your profile lists your points with each.",
      ],
    },
    {
      id: "seasons",
      title: "Seasons and splits",
      basis: "planned",
      paragraphs: [
        "Points run for one Interlink season and start again with the next, like FF Logs starts again with each raid tier. A split is a filter: pick one to see only its weeks, or the whole season.",
      ],
    },
    {
      id: "fair-play",
      title: "Runs and fights that earn nothing",
      basis: "planned",
      paragraphs: [
        "A run the checks couldn't confirm, or one staff turned down, earns no points and no Parse. It stays on the other boards as it is.",
        "If a fight is broken (a bug, or something that can be exploited), staff can leave the whole fight out of points, as FF Logs does with such bosses.",
      ],
    },
    {
      id: "still-open",
      title: "Still being decided",
      basis: "planned",
      paragraphs: [
        "These parts may change before points are final. Tell us what you think in the Discord.",
      ],
      tests: [
        { id: "middle", text: "Whether the middle fight should count double, as its stars do." },
        { id: "brackets", text: "Whether Solo, Duo and Trio should stay apart from full teams." },
        { id: "parse-field", text: "Whether the Season Ladder's Parse should compare you only with players using the same Aniimo, once there are enough of them." },
      ],
    },
  ]);

  window.AniilogsGuides = window.AniilogsGuides || [];
  window.AniilogsGuides.push(Object.freeze({
    id: "rating",
    wip: true,
    title: "Interlink points",
    summary: "How the Season Ladder's Points and Per Aniimo's Points are worked out: a Parse on each fight, FF Logs-style All Star points added up over the season.",
    intro: "How Interlink points and Parses work. On each fight, your best run gets a Parse (how many of the others you beat) and points (the best run gets 120); your points add up over the season and decide your place. This is a work in progress.",
    sections: SECTIONS,
  }));
})();
