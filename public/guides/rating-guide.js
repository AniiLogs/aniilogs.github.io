// game-audit: n/a AniiLogs' Interlink AniiPoints and Parses, worked out from runs players send; no game rules of its own
// The Interlink AniiPoints guide (WIP): how src/interlink-rating.js scores the Season Ladder's AniiPoints view and Per Aniimo's
// AniiPoints (the owner, 2 Dec). guides.js marks the card and the page WIP (wip: true) and every
// section carries the "ours" badge. The developer-only team boards are left out until they are public.
// Same shape as interlink-guide.js; guides.js lists it on the Guides page as "rating".
(() => {
  const SECTIONS = Object.freeze([
    {
      id: "what-this-is",
      title: "What this is",
      basis: "ours",
      paragraphs: [
        "AniiPoints and Parses for Interlink. They show on the Season Ladder (Rank by: AniiPoints) and on Per Aniimo (pick an Aniimo, then AniiPoints). This is a work in progress: the numbers may still change, and nothing you play is lost or locked in.",
        "Two words the game already uses stay the game's: Score is the number on the result screen and pts are your season points. Ours are called AniiPoints and Parse.",
      ],
    },
    {
      id: "fights",
      title: "A fight, and who you're compared with",
      basis: "ours",
      paragraphs: [
        "A fight is one boss, or one pair of bosses, in one week. You're only ever compared with runs of that same fight, so different bosses, the two-boss fights and each week's fixed buffs never get mixed.",
        "Team sizes are kept apart too: Solo, Duo, Trio and four players. Solo, Duo and Trio runs had bots in the team, so they're compared with each other, not with full teams.",
        "On each fight you count once, with your best run. Sending more runs never pads anything; it only gives you more chances at a better run.",
      ],
    },
    {
      id: "parse",
      title: "Parse: how you did on a fight",
      basis: "ours",
      paragraphs: [
        "Your Parse on a fight is the share of the other players' best runs there that your best run beat or tied: 99 means you beat 99 of every 100. Alone on a fight, you get 100.",
        "It's measured on the damage you caused there: see below.",
      ],
      table: {
        columns: ["Parse", "Colour"],
        rows: [["100", "Gold"], ["99", "Pink"], ["95 to 98", "Orange"], ["75 to 94", "Purple"], ["50 to 74", "Blue"], ["25 to 49", "Green"], ["0 to 24", "Grey"]],
      },
    },
    {
      id: "points",
      title: "AniiPoints: what ranks you",
      basis: "ours",
      paragraphs: [
        "Each fight gives up to 120 AniiPoints, in two halves: up to 60 for your part, and up to 60 for your team's result.",
        "Your part compares the damage you caused with everyone's on that fight: 100 × yours ÷ the best, or your Parse, whichever is higher, plus 20 × yours ÷ the best. The result is halved.",
        "Your team's result is 60 × its Challenge Score ÷ the best there. The game's score comes from the HP your team takes off, the kill and how fast it is, so everyone in the team gets it and a near-kill counts too.",
        "Your AniiPoints from every fight of the season are added up, and the middle fight counts double, as its stars do. Being near the top on more fights is what climbs the ladder.",
        "A fight you didn't play gives no AniiPoints. Your average Parse is shown next to your AniiPoints, but you're ranked by AniiPoints.",
      ],
      table: {
        columns: ["Your part", "Your team's score", "AniiPoints"],
        rows: [["The best", "The best there", "120"], ["Half the best, with a low Parse", "The best there", "90"], ["The best", "Half the best", "90"]],
      },
    },
    {
      id: "roles",
      title: "Damage caused: damage, breakers and supports",
      basis: "ours",
      paragraphs: [
        "A broken boss takes 250% damage. On 78 measured runs that extra came to about 27% of the team's damage, on every boss. Those who broke the boss made it possible, so that 27% is shared out by BREAK, and everyone keeps 73% of their own damage. The team's total stays the same.",
        "You count as a support when all four of your Aniimo are Support, Healer or Regen, or when the result screen gives you the Best Support title with at least 5 support. With a Healer in your team, your Healing per second can count instead, if that gives you more.",
        "Most boosts only help your own Aniimo, so they already show in your own damage. AniiPoints counts eight skills that raise your teammates' damage too: Nebula Burst, Nimbi Burst, Pudding Storm, Self-Destruction, Water Orb, Wind Tackle, Winter's Howl and Keep the Fire Bolt Going! The game's skill code says who each one reaches. Each time you use one, you're given the damage it added to your teammates, and they give it up, so the team's total stays the same. That's a teammate's damage × boost ÷ (1 + boost), for as long as the boost lasts. Using it again before it ends only renews it, so your uses can't cover more than the whole fight. Each boost counts at its full size (its most, at 800 ATK). Winter's Howl gives shielded Aniimo more, but that extra isn't counted, because the app can't see their shields. An element boost, like Nebula Burst's Dark, only counts on teammates whose main Aniimo has that element.",
        "This needs the Companion App to have counted your skill uses (from 0.1.39). On a run sent without them, a support with Leafy, Turbo, Eklue, Glameep, Rookey, Conchkid or Sparkelf can score on the whole team's damage instead.",
        "A run you gave up on within a minute counts for damage caused only.",
        "One run says little about a player, so you're marked provisional until you have 20 runs in the season.",
      ],
    },
    {
      id: "per-aniimo",
      title: "Per Aniimo: AniiPoints with one Aniimo",
      basis: "ours",
      paragraphs: [
        "Pick an Aniimo on Per Aniimo and switch Rank by to AniiPoints: only runs where that Aniimo was the player's main (their lead on the Party screen) count, compared with each other, the same way.",
        "So every Aniimo has its own ladder. If you're strong with several Aniimo, you show high on each of their ladders; your profile lists your AniiPoints with each.",
      ],
    },
    {
      id: "seasons",
      title: "Seasons and splits",
      basis: "ours",
      paragraphs: [
        "AniiPoints run for one Interlink season and start again with the next. A split is a filter: pick one to see only its weeks, or the whole season.",
      ],
    },
    {
      id: "fair-play",
      title: "Runs and fights that earn nothing",
      basis: "ours",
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
    intro: "How Interlink AniiPoints and Parses work. On each fight, your best run gets a Parse (how many of the others you beat) and up to 120 AniiPoints, for your part and your team's result; your AniiPoints add up over the season and decide your place. This is a work in progress.",
    sections: SECTIONS,
  }));
})();
