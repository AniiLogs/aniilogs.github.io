// game-audit: 1.2.4238634 2026-12-26 star thresholds, star caps, the buffs an Alpha gets per star, fight time and revives, buffs on offer, season-star buffs, weekly star rewards, assist gifts (bossrush_grade_data, buff_calc_value_data 4000002 and 4000003 with their buff scripts, formula 3008, sys_config_data, bossrush_cycle_data, bossrush_buff_data, bossrush_season_reward_data, bossrush_reward_data; level, revives, claiming, leaderboards, season end and season stamps: bossrush_cycle_data bossLv and isRankView, DeadPanelCtrl, BossRushRewardCtrl, BossRushUtils.isRankOpen, bossrush_season_data, item_condition_convert_data 1013)
// The Interlink guide: how stars and score work, what the game files prove, and what only the server knows.
// Same shape as damage-guide.js; guides.js lists it on the Guides page as "interlink".
(() => {
  // bossrush_grade_data: the share of the Alpha's max HP removed for each star (bossHpLossPercent, _2, _3).
  const STAR_ROWS = [
    ["1", "0.44%", "1.17%", "0.23%"], ["2", "0.89%", "2.34%", "0.47%"], ["3", "1.44%", "3.80%", "0.70%"],
    ["4", "1.99%", "5.26%", "0.94%"], ["5", "2.66%", "7.01%", "1.17%"], ["6", "3.32%", "8.76%", "1.41%"],
    ["7", "4.09%", "10.8%", "1.64%"], ["8", "4.76%", "12.6%", "4.07%"], ["9", "6.19%", "16.3%", "5.87%"],
    ["10", "7.86%", "20.7%", "7.67%"], ["11", "9.52%", "25.1%", "9.43%"], ["12", "11.9%", "31.4%", "11.2%"],
    ["13", "15.0%", "39.1%", "13.0%"], ["14", "19.2%", "46.4%", "14.7%"], ["15", "22.4%", "55.9%", "18.1%"],
    ["16", "25.4%", "62.3%", "21.4%"], ["17", "28.4%", "68.6%", "25.6%"], ["18", "34.2%", "74.9%", "29.7%"],
    ["19", "41.4%", "84.4%", "34.8%"], ["20", "50.0%", "95.0%", "39.8%"], ["Eliminate (kill)", "100%", "100%", "100%"],
  ];

  // bossrush_grade_data's buff lists: levels of 4000002 (Enhance: P.ATK +30% each) and of the nameless 4000003 (P.ATK +30%
  // and bp_reduce_rate_v -0.1 each, which formula 3008 adds to the BREAK multiplier). 4000001, at 9 stars, is the warning.
  const ALPHA_BUFF_ROWS = [
    ["3 to 5", "Level 1: +30% P.ATK", "–"],
    ["6 to 8", "Level 2: +60% P.ATK", "–"],
    ["9 to 11", "Level 2: +60% P.ATK", "Level 1: +30% P.ATK, 10% less BREAK"],
    ["12 to 14", "Level 3: +90% P.ATK", "Level 1: +30% P.ATK, 10% less BREAK"],
    ["15 to 17", "Level 4: +120% P.ATK", "Level 2: +60% P.ATK, 20% less BREAK"],
    ["18 to 20", "Level 5: +150% P.ATK", "Level 2: +60% P.ATK, 20% less BREAK"],
    ["Eliminate (kill)", "Level 6: +180% P.ATK", "Level 2: +60% P.ATK, 20% less BREAK"],
  ];

  const SECTIONS = Object.freeze([
    {
      id: "stars-not-grades",
      title: "Stars, not grades",
      basis: "exact",
      paragraphs: [
        "Interlink has no S, A or B grades. Each Alpha gives a Star Rank from 0 to 20 stars, plus one more step called Eliminate for the kill.",
        "A week has three Alphas: left, middle and right. The side Alphas give up to 20 stars each. The middle one counts double, up to 40, so a week tops out at 80 stars.",
        "Stars come from how much of the Alpha's HP your team takes off, not from time or damage per second. The table in the next section is the game's own.",
      ],
    },
    {
      id: "star-table",
      title: "How much HP each star needs",
      basis: "exact",
      paragraphs: [
        "The share of the Alpha's max HP your team has to remove for each star. The first stars come quickly; the last few need big chunks. 20 stars on a single Alpha is half its HP, and Eliminate is the kill.",
        "In a middle fight with two Alphas, the second one appears only after you've defeated the first. Each has its own column: the first gives all 20 stars at 95% of its HP, the second at about 40%.",
      ],
      table: {
        columns: ["Stars", "One Alpha", "Two Alphas: first", "Two Alphas: second"],
        rows: STAR_ROWS,
      },
    },
    {
      id: "alpha-grows",
      title: "The Alpha gets tougher as you earn stars",
      basis: "exact",
      paragraphs: [
        "From 3 stars on, the Alpha has a buff called Enhance. Each level adds 30% P.ATK, so level 5 is +150%. The game's own text also promises BREAK resistance, but Enhance's data only raises P.ATK.",
        "At 9 stars a second buff joins it, along with the game's warning that the Alpha has entered Enraged State. The buff itself has no name in the game. Each level adds another 30% P.ATK and makes the Alpha take 10% less BREAK. It reaches level 2 at 15 stars.",
        "Many Alphas also look at these buffs when they choose an attack, so they can fight differently at higher stars. The levels below are the ones the game lists for each star. The server puts them on, so the files don't show whether a level starts when you reach the star or while you're working towards it.",
      ],
      table: {
        columns: ["Stars", "Enhance", "Second buff"],
        rows: ALPHA_BUFF_ROWS,
      },
    },
    {
      id: "score",
      title: "Score",
      basis: "server",
      paragraphs: [
        "The score is worked out on the game's server. The game only shows the number it's sent, on the HUD and the result screen, so the exact formula isn't in the files.",
        "What the files do show: each star is listed as worth 500 + 500 points, and Eliminate 2,500 + 2,500. The game itself never reads those numbers, so they're a hint, not proof.",
      ],
    },
    {
      id: "score-measured",
      title: "What real scores look like",
      basis: "measured",
      paragraphs: [
        "From real results read by the aLogs meter: a score sits in its stars' thousand, about 1,000 per star (12,058 is 12 stars). Once you have all 20 stars it keeps rising until time runs out (21,519 is 20 stars without a kill). In every run we have since late October, a kill scored 25,000 or more. The middle Alpha's score is doubled, like its stars, so a kill there scored 50,000 or more.",
        "That's for a fight with one Alpha. A middle fight with two Alphas isn't doubled: each Alpha gives up to 20 stars, and they're added up (one run ended on 33). It also scores much more. In the two-Alpha weeks from 19 November to 7 December 2026, all 40 stars without defeating the second Alpha gave about 123,000 to 128,000, and defeating both gave more than 138,000.",
        "We compared 366 runs in early December, before Season 2. Three things explained the score: how much HP the team took off, the kill, and how fast the kill came. Nothing else we looked at changed it.",
      ],
    },
    {
      id: "week-and-season",
      title: "Your week and your season",
      basis: "exact",
      paragraphs: [
        "Your week's score is your best score on each Alpha, added up. Your week's stars work the same way. Each route keeps its own best, so a bad run never lowers what you already have.",
        "Season stars are your best stars on every Alpha of every week of the season, added up. They unlock buffs (next section). You can only fight the current week's Alphas, so stars you miss are gone once the week ends.",
        "Interlink is open from Thursday 4:00 to Monday 3:59, server time. The first week of a season opens later that Thursday, after the update.",
        "When a season ends, your season stars and season buffs start again from zero. The season that began on 10 December 2026 ends on 21 January 2027 at 10:00 server time. Its last Interlink week closes on 18 January.",
        "The game's files also hold leaderboards and trophies for Interlink, but no week in them switches the leaderboards on, so you can't open them in the game yet.",
      ],
    },
    {
      id: "season-buffs",
      title: "Season-star buffs",
      basis: "exact",
      paragraphs: [
        "Season stars unlock two buffs that apply on their own in every Interlink fight. They take turns levelling up: Joint Defense at 16 season stars, Coordinated Offensive at 24, then each again every 16 stars, up to level 7 at 112 and 120.",
        "Coordinated Offensive: +2% damage per level (+14% at level 7), and the same again against elements you counter. Joint Defense: 1% less damage taken per level (7% at level 7), again with extra against elements you counter.",
        "In a team, everyone gets the team leader's season buffs, not their own. Only the leader picks the battle buff, and it counts for everyone too.",
      ],
      table: {
        columns: ["Season stars", "Unlocks"],
        rows: [
          ["16", "Joint Defense 1"], ["24", "Coordinated Offensive 1"], ["32", "Joint Defense 2"], ["40", "Coordinated Offensive 2"],
          ["48", "Joint Defense 3"], ["56", "Coordinated Offensive 3"], ["64", "Joint Defense 4"], ["72", "Coordinated Offensive 4"],
          ["80", "Joint Defense 5"], ["88", "Coordinated Offensive 5"], ["96", "Joint Defense 6"], ["104", "Coordinated Offensive 6"],
          ["112", "Joint Defense 7"], ["120", "Coordinated Offensive 7"],
        ],
      },
    },
    {
      id: "rules",
      title: "Time, revives and the team",
      basis: "exact",
      paragraphs: [
        "Each fight lasts 180 seconds. The Overtime buff adds 60.",
        "The team shares 4 revives in each fight, 5 seconds each. The Resurgence buff gives the team 4 more revives.",
        "Which buffs you can pick changes with the Interlink season. From December 2026 to January 2027, Overtime is on offer and Resurgence isn't.",
        "A team is four players; empty slots are filled with bots. Every Alpha in Interlink is level 60, whoever is on the team.",
        "Each week sets an environment rule and a hazard for each side, and a recommended Aniimo for each Alpha.",
      ],
    },
    {
      id: "rewards",
      title: "Weekly star rewards",
      basis: "exact",
      paragraphs: [
        "Your week's stars (out of 80) unlock these. Claim them on Interlink's reward screen.",
        "Season stamps change with the season. From December 2026 to January 2027 they're Azure Stamps.",
        "If you leave a fight your team is still playing, you get no star rewards for it. Rewards you haven't collected come by mail after the week ends.",
        "Assist Gifts: if a run doesn't raise your own best, you get 1 Assist Gift for every 5 stars gained by the teammate who improved the most, rounded up, up to 12.",
      ],
      table: {
        columns: ["Week stars", "Reward"],
        rows: [
          ["4", "Sparkling Crystal ×20 and a Gift of Encounter"],
          ["8 to 28", "Sparkling Crystal ×20 every 4 stars (plus season stamps ×50 at 20 and 28)"],
          ["32 and 36", "Sparkling Crystal ×30 (plus season stamps ×50 at 36)"],
          ["40, 44, 52, 56, 60", "Starcryst Essence ×1 (plus season stamps ×50 at 44)"],
          ["48", "Wonder Egg and season stamps ×100"],
          ["66", "Advanced Held Item Core ×2"],
          ["72 and 80", "Tumbler ×2"],
        ],
      },
    },
    {
      id: "result-titles",
      title: "Result-screen titles",
      basis: "exact",
      paragraphs: [
        "The titles on the result screen (Best DPS, Best Strike, BREAK Expert, Last Strike, Reaper and the rest) are just for show: they don't change stars, score or rewards, and the server picks them. The DPS figure there is total damage divided by fight time.",
      ],
    },
  ]);

  window.AniilogsGuides = window.AniilogsGuides || [];
  window.AniilogsGuides.push(Object.freeze({
    id: "interlink",
    title: "How Interlink is scored",
    summary: "Stars, score, the HP each star needs, season-star buffs and weekly rewards: what the game files prove and what only the server knows.",
    intro: "How Interlink stars and score work, from the game's own files. Stars come straight from the HP you take off each Alpha. The score is worked out on the game's server, so that part is measured from real results rather than read from the files. Each section says how sure it is.",
    sections: SECTIONS,
  }));
})();
