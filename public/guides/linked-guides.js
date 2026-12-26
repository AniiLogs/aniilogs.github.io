// game-audit: 1.2.4238634 2026-12-25 the end of the Starfrost Festival (game_event_data 10000107, 10000111, 10000137, 11000128 tabEndDayTime) and of its Home Season (common_time_config_data 13002), one instant on every server, 2027-01-20 23:59:59 UTC; the end of Resonance Fantasia (game_event_data 10000098 tabEndDayTime), latest on the Americas server, 2026-12-17 07:59:59 UTC
// Guides hosted elsewhere, listed on the Guides page (/guides/) as cards that open the guide itself in a new tab.
// Adding a guide is one more entry: id, title, summary and the guide's direct url (never the site's index), plus by
// and host. Give it `ends` (an ISO time in UTC) only when the guide is about a limited-time event: once that time has
// passed the card moves to the page's "Archived" group by itself.
(() => {
  "use strict";
  const SARGEEVA = { by: "sargeeva", host: "sargeeva.github.io" };
  const guide = (entry) => Object.freeze({ ...SARGEEVA, ...entry });

  const guides = Object.freeze([
    guide({
      id: "events",
      title: "Event Calendar",
      url: "https://sargeeva.github.io/aniimo-guides/events/",
      summary: "Every timed event on one page: what's live, what's next and when each one ends, in your local time for the server you play on, with a six-week timeline.",
    }),
    guide({
      id: "starfrost-festival",
      title: "Starfrost Festival",
      url: "https://sargeeva.github.io/aniimo-guides/starfrost-festival/",
      summary: "The year-end festival: how to earn Starfrost Flowers and what the Starfrost Shop sells for them, the rewards for logging in, Celebration Points and Starfrost Invitation, and the Starfrost Ode Home Season.",
      ends: "2027-01-20T23:59:59Z",
    }),
    guide({
      id: "rv-crop-planner",
      title: "RV Crop Planner",
      url: "https://sargeeva.github.io/aniimo-guides/rv-crop-planner/",
      summary: "A balanced, nonstop farm for every Home Store item that needs crops or trees: plots, trees and wells at your RV level, with profit per hour.",
    }),
    guide({
      id: "outings",
      title: "Aniimo Outings",
      url: "https://sargeeva.github.io/aniimo-guides/outings/",
      summary: "Hiking, Adventure and Camping trips from the RV Park: unlocks and costs, what an egg inherits, which Aniimo can't bring eggs back, and each Park's specialties.",
    }),
    guide({
      id: "badges",
      title: "Badge Guide",
      url: "https://sargeeva.github.io/aniimo-guides/badges/",
      summary: "Every badge from Bronze to Legendary: how to earn each one, and the privileges and titles it unlocks.",
    }),
    guide({
      id: "egg-heist",
      title: "Egg Heist Loot Tables",
      url: "https://sargeeva.github.io/aniimo-guides/egg-heist/",
      summary: "Operation: Egg Heist loot by mode and difficulty, every egg with its scent and Prismana variants, and the rank, daily chest and Display Case rewards.",
    }),
    guide({
      id: "aniimo-affinity",
      title: "Aniimo Affinity",
      url: "https://sargeeva.github.io/aniimo-guides/aniimo-affinity/",
      summary: "The four Affinity levels and what they unlock, every way to earn it, the daily and weekly limits, and a days-to-max calculator.",
    }),
    guide({
      id: "friendship",
      title: "Friendship & Illusory",
      url: "https://sargeeva.github.io/aniimo-guides/friendship/",
      summary: "Friend Affinity's six levels and what each unlocks, the fastest daily routine, and how Illusory Friends and their odds work.",
    }),
    guide({
      id: "resonance-fantasia",
      title: "Resonance Fantasia",
      url: "https://sargeeva.github.io/aniimo-guides/resonance-fantasia/",
      summary: "Jaguaraun's event: when it runs, each Fantasia Survey quest with its reward, how Friends' catches count in Companion Mode, and what the Thundercharge Cluster and Fantasia Marks are for.",
      ends: "2026-12-17T07:59:59Z",
    }),
  ]);

  // True once `now` (ms, as Date.now()) is past the guide's end; a guide without `ends` is never archived.
  function isArchived(entry, now) {
    if (!entry || !entry.ends) return false;
    const end = Date.parse(entry.ends);
    return Number.isFinite(end) && now > end;
  }

  window.AniilogsLinkedGuides = Object.freeze({ guides, isArchived });
})();
