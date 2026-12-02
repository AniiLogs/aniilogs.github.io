// game-audit: n/a a planned AniiLogs leaderboard rating, worked out from runs players send; no game rules of its own
// The Interlink Rating guide (WIP): the owner's planned point system for the Interlink boards, 2 Dec. Nothing in it is
// live yet; guides.js marks the card and the page WIP (wip: true) and every section carries the "planned" badge.
// Same shape as interlink-guide.js; guides.js lists it on the Guides page as "rating".
(() => {
  const SECTIONS = Object.freeze([
    {
      id: "what-this-is",
      title: "What this is",
      basis: "planned",
      paragraphs: [
        "A planned rating for the Interlink leaderboards, shown on the boards and on each profile. It isn't live yet: the numbers and steps on this page may still change, and nothing you play today is lost or locked in.",
        "The idea is the same as raid-log sites in other games: you're graded against people who play like you, so being great with any Aniimo counts, and nobody climbs just by owning more Aniimo or sending more runs.",
        "Two words the game already uses stay the game's: Score is the number on the result screen and pts are your season points. Ours is called Rating, and its colour is your Parse.",
      ],
    },
    {
      id: "best-run",
      title: "One run per boss: your best",
      basis: "planned",
      paragraphs: [
        "On each boss, only your best run counts. A hundred runs on one boss count the same as one, so playing more never pads your Rating; it only gives you more chances at a better run.",
        "Your main is the lead Aniimo on your Party screen for that run. Weeks are kept apart, because each week's fixed buffs change how hard a boss is, and so are team sizes (Solo, Duo, Trio, four players), because bots fill the empty seats.",
      ],
    },
    {
      id: "own-aniimo",
      title: "Compared with your own Aniimo",
      basis: "planned",
      paragraphs: [
        "Your run is compared with everyone else who used the same main, on the same boss, in the same week and team size. Line up their best runs from lowest to highest and take the one in the middle: that's the typical run for that Aniimo.",
        "Your Rating on that boss is how your Avg DPS compares with that typical run: the same is 100, 20% better is 120, 10% worse is 90.",
        "So picking the strongest Aniimo doesn't give you a free lead, and an Aniimo few people use can still earn a top Rating.",
      ],
      table: {
        columns: ["", "Typical run on this boss", "Your run", "Your Rating"],
        rows: [
          ["Strong Aniimo", "180,000 DPS", "180,000 DPS", "100: just typical"],
          ["Weaker Aniimo", "90,000 DPS", "117,000 DPS", "130: 30% better than typical"],
        ],
      },
      note: "Everyone counts once, with their best run, so one player sending lots of runs can't move the typical run up or down.",
    },
    {
      id: "small-pools",
      title: "When few people use an Aniimo",
      basis: "planned",
      paragraphs: [
        "With only two or three players on an Aniimo, the middle run isn't a fair measure yet. So its typical run is blended with what that Aniimo usually does across the whole season (how its players' runs compare with everyone's on the same fights), counted as 10 players' worth: with few players the season picture decides most of it, and as more people use the Aniimo on that boss, their own runs take over.",
      ],
    },
    {
      id: "parse",
      title: "Parse: the colour",
      basis: "planned",
      paragraphs: [
        "Next to your Rating sits your Parse: out of everyone with the same main on that boss, week and team size, the share you beat (99 means you beat 99 of every 100). It's shown once 10 or more players are in that group; before that it shows a dash.",
        "The Parse only colours your Rating. The ranking itself always uses the Rating, so it works even when few people use an Aniimo.",
      ],
      table: {
        columns: ["Parse", "Colour"],
        rows: [["100", "Gold"], ["99", "Pink"], ["95 to 98", "Orange"], ["75 to 94", "Purple"], ["50 to 74", "Blue"], ["25 to 49", "Green"], ["0 to 24", "Grey"]],
      },
    },
    {
      id: "main-rating",
      title: "A main's season Rating",
      basis: "planned",
      paragraphs: [
        "Each of your mains gets a season Rating: the average of its best Rating on every boss of the season so far. A boss you didn't play with that main counts as 0.",
        "So a main has to be good across the whole season to rate well. A main played on one boss of nine ends up with about a ninth of that boss's Rating.",
      ],
    },
    {
      id: "more-mains",
      title: "More good mains, more Rating",
      basis: "planned",
      paragraphs: [
        "Your season Rating starts from your best main. Every other main then adds the part of its Rating that is above 100, the typical run, and each one adds a smaller share than the one before.",
        "A main at or below typical adds nothing. Being good with many Aniimo is rewarded; just owning them or playing them a little isn't.",
      ],
      table: {
        columns: ["Your mains, best first", "What each adds"],
        rows: [
          ["1st", "Its whole Rating"],
          ["2nd", "60% of what it has above 100"],
          ["3rd", "36% of what it has above 100"],
          ["4th", "22% of what it has above 100"],
          ["5th", "13% of what it has above 100"],
          ["6th", "8% of what it has above 100"],
          ["7th to 10th", "Smaller still; mains after the 10th add nothing"],
        ],
      },
    },
    {
      id: "examples",
      title: "Examples",
      basis: "planned",
      paragraphs: [
        "Five made-up players over a nine-boss season, each main played on every boss unless it says otherwise.",
      ],
      table: {
        columns: ["Player", "Mains", "Season Rating"],
        rows: [
          ["Many good mains", "Four mains at 135, 130, 125 and 120", "135 + 18 + 9 + 4.3 = 166.3"],
          ["Collector, all good", "Six mains at 125", "125 + 34.6 = 159.6"],
          ["One great main", "One main at 140", "140.0"],
          ["Collector, all typical", "Six mains at 105", "105 + 6.9 = 111.9"],
          ["Spammer", "Twenty mains, each played on one boss", "About 17: no main is above 100 over the season"],
        ],
      },
    },
    {
      id: "no-padding",
      title: "What can't pad your Rating",
      basis: "planned",
      paragraphs: [
        "Sending more runs: only your best run on each boss counts, and the typical run counts each player once.",
        "Owning more Aniimo: an extra main adds only what it has above typical, and each one adds less than the one before.",
        "Picking the strongest Aniimo: you're only compared with other people using it.",
        "Playing one boss on many mains: a main's season Rating is spread over every boss, so one boss is worth a ninth.",
      ],
    },
    {
      id: "still-open",
      title: "Still being decided",
      basis: "planned",
      paragraphs: [
        "These parts may change before the Rating goes live. Tell us what you think in the Discord.",
      ],
      tests: [
        { id: "step", text: "How much each extra main adds: the 60% step, or bigger or smaller." },
        { id: "underdog", text: "A small bonus (at most 5%) for doing well with an Aniimo near the bottom of the season's Per Aniimo board." },
        { id: "pool", text: "Whether 10 players is the right size for an Aniimo's own typical run and for showing a Parse." },
      ],
    },
  ]);

  window.AniilogsGuides = window.AniilogsGuides || [];
  window.AniilogsGuides.push(Object.freeze({
    id: "rating",
    wip: true,
    title: "Interlink Rating (planned)",
    summary: "The planned point system for the Interlink boards: graded against your own Aniimo, best run per boss, and more good mains rewarded without letting anyone pad it.",
    intro: "How the planned Interlink Rating will work. You're compared with players who used the same Aniimo, only your best run on each boss counts, and every main you're genuinely good with adds to your season Rating. This is a work in progress: nothing here is live yet.",
    sections: SECTIONS,
  }));
})();
