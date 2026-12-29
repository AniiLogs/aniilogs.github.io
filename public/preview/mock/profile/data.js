// Made-up players. Real are only the names of badges, Steam achievements, bosses and places, and the totals.
const BADGES = [[101004, "Windspeaker of the Plains", 4], [101073, "Stargazer", 3], [302013, "Breezy Sentinel", 3], [500010, "Starbound Journey", 3], [101023, "Skypasture", 3], [101053, "Thunderchaser", 3], [101083, "Primal Breath", 3], [101123, "Meadow of Clouded Dreams", 3], [101042, "Seeker in the Mist", 2], [101062, "Flower Dance", 2], [101112, "Stoneway Shadows", 2], [101132, "Path of the Brave", 2], [101142, "Flower Guardian", 2], [101152, "Through the Hills and Vales", 2], [102012, "Crescent Glow", 2], [102022, "Tidewood Frogsong", 2], [202012, "Egg Raider", 2], [401012, "Master Homemaker", 2], [101031, "Where Gulls Sing", 1], [101091, "Azure Echoes", 1], [102041, "Against the Current", 1]];
const TIERS = ["", "Bronze", "Silver", "Gold", "Rainbow"];
const PLAYERS = {
  full: {
    name: "Sample Player", face: "irisal", frame: true, status: "Looking for a team for the Center route.",
    facts: [["Character", "Sample"], ["Level", "62"], ["Rank", "Trailblazer I"], ["EXP", "21,300 / 55,000", 38.7], ["EXP to level 70", "334,275 / 1,290,475", 25.9], ["Server", "Aniimo-Americas"], ["Joined AniiLogs", "Oct 20, 2026"]],
    worn: [0, 4, 18, 1], badges: BADGES, badgeCount: 44,
    days: ["Dec 20", "Dec 12", "Nov 30", "Sep 30", "Dec 5", "Dec 2", "Nov 27", "Nov 24", "Nov 22", "Nov 19", "Nov 16", "Nov 12", "Nov 10", "Nov 6", "Dec 18", "Dec 15", "Dec 9", "Nov 2", "Oct 25", "Oct 18", "Dec 13"],
    numbers: [["aniimo-point", "Aniimo Point", "206", "+12"], ["sparkling-aniimo", "Sparkling Aniimo", "77", "+9"], ["style-points", "Style Points", "6,115", "+640"], ["prismana-aniimo", "Prismana Aniimo", "27", ""], ["crown-gold", "Gold Crown", "5", "+2"], ["crown-silver", "Silver Crown", "31", "+4"]], since: "Nov 29",
    places: [["Holo-Battle Interlink", "Season 2.0 · 212 stars", 41, 1830], ["Holo-Battle Sim", "Best clear 6:52", 12, 640], ["Egg Heist", "Egg Baron", 88, 2100]],
    trophies: [["Best score", "48,400", "Interlink · Season 2.0", 3, 900, "Dec 28"], ["Fastest clear", "6:52", "Sim · Season 2.0", 12, 640, "Dec 21"], ["Fastest clear", "1:41", "Interlink · Season 2.0", 18, 900, "Dec 14"], ["Best Avg DPS", "187,960", "Interlink · Season 2.0", 41, 880, "Dec 14"]],
    season: { stars: 212, of: 240, score: "107,840", weeks: [
      ["Dec 23 – 28", 72, "107,840", [["Left", "Stromp", 18, 20], ["Center", "Stashix", 34, 40], ["Right", "Sugartini", 20, 20]]],
      ["Dec 16 – 21", 68, "98,780", [["Left", "Luminelle", 16, 20], ["Center", "Jartillary", 34, 40], ["Right", "Panpanta", 18, 20]]],
      ["Dec 9 – 14", 72, "105,870", [["Left", "Rookey", 20, 20], ["Center", "Blazen", 34, 40], ["Right", "Stromp", 18, 20]]]] },
    play: "214 hours in Aniimo, 31 in the last two weeks",
    miles: [["Dec 14", "Rank Expert Egg Raider", "Expert Egg Raider", 1], ["Dec 6", "20 badges", "Box of Badges"], ["Nov 21", "Level 60", "Institute Senior", 1], ["Nov 18", "50 stars in Holo-Battle Interlink", "Interlink Star"], ["Nov 15", "10 Prismana Aniimo", "Over the Rainbow"], ["Nov 9", "First Prismana Aniimo", "Prismana Splendor", 1], ["Nov 4", "80 Aniimo in the Index", "Aniilog Expert"], ["Nov 1", "Holo-Battle Sim on the highest difficulty", "Holo Training Ace", 1], ["Oct 28", "First Aniimo with 6 stars", "Six-Star Supremacy"], ["Oct 24", "200 chests", "Chest Chaser"], ["Oct 19", "10 Sanctums", "Sanctum Savant"], ["Oct 12", "RV at level 8", "Welcome Home"], ["Oct 6", "First Alpha Aniimo", "You're Gonna Need a Bigger Aniipod"], ["Oct 2", "First Sparkling Aniimo", "Twinkle, Twinkle, Little Star"], ["Sep 30", "Arrived in Idyll", "First Step into a New World"]],
    lands: [["Breezy Plains", 12, 100, 171, 195, 58, 19], ["Whisperwake Isles", 6, 54, 35, 102, 19, 8]], rv: 14,
    amber: [310, 420], pins: "980",
    lists: [["Badges", 44, 128], ["Titles", 12, 38], ["Egg Heist", 41, 41], ["Home Index", 812, 1699], ["Clothing", 133, 370], ["Avatars & cards", 30, 88]],
    photos: [["ph1", "Dec 28", "Coral bay"], ["ph2", "Dec 25", "Night sky"], ["ph3", "Dec 19", "Meadow"], ["bg2", "Dec 13", ""]],
    best: [["irisal", "Irisal", "Level 62 · 6 stars"], ["geoclaw", "Geoclaw", "Level 60 · 5 stars"], ["stellarys", "Stellarys", "Level 60 · 5 stars"]],
    egg: [["148", "matches"], ["61%", "got out safely"], ["9%", "won"]],
  },
  fresh: {
    name: "New Player", letter: "N",
    facts: [["Character", "Sample"], ["Level", "14"], ["Rank", "Rookie"], ["EXP", "180 / 525", 34.3], ["Server", "Aniimo-Europe"], ["Joined AniiLogs", "Dec 25, 2026"]],
    worn: [0], badges: [[101021, "Skypasture", 1], [302011, "Breezy Departure", 1]], badgeCount: 2, days: ["Dec 28", "Dec 27"],
    numbers: [["aniimo-point", "Aniimo Point", "23", "+9"], ["sparkling-aniimo", "Sparkling Aniimo", "1", ""], ["style-points", "Style Points", "310", "+120"], ["prismana-aniimo", "Prismana Aniimo", "0", ""]], since: "Dec 26",
    season: { stars: 6, of: 240, score: "8,400", weeks: [["Dec 23 – 28", 6, "8,400", [["Left", "Stromp", 3, 20], ["Center", "Stashix", 0, 40], ["Right", "Sugartini", 3, 20]]]] },
    play: "11 hours in Aniimo",
    miles: [["Dec 28", "10 Aniimo in the Index", "Aniilog Beginner"], ["Dec 27", "First Sparkling Aniimo", "Twinkle, Twinkle, Little Star", 1], ["Dec 25", "Arrived in Idyll", "First Step into a New World"]],
    lands: [["Breezy Plains", 2, 35, 23, 195, 1, 0]], rv: 2,
    best: [["panpanta", "Panpanta", "Level 14 · 1 star"]], egg: null,
  },
};
// id, name, what it covers, on at first, kind: "" today's switches, "new" the asked ones, "idea"
const SWITCHES = [
  ["standing", "Leaderboard standing", "Trophies, places and the Interlink season", true, ""],
  ["collection", "Collection", "Game numbers and their growth, crowns, Aniilog, RV, checklists", true, ""],
  ["photos", "Photos", "Your photos from the game", true, ""],
  ["about", "About me, characters and badges", "Level, rank, server and your badges", true, ""],
  ["runs", "Run History", "Every run aLogs sent, with your teammates and the pictures. Today's switch for My runs", false, ""],
  ["dates", "Milestones and playtime", "The days of your firsts and how long you played, from Steam on this PC", false, "new"],
  ["best", "Best Aniimo", "Your strongest Aniimo, later with their builds", false, "new"],
  ["egg", "Egg Heist season", "Matches, how often you got out and won", false, "idea"],
];
