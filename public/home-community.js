// The home page's community row, between the tools and the site updates: Online now, Joined this week, the best
// Interlink run on each of this week's bosses, and one number picked at random on each visit.
// It reads what the site already publishes: GET /api/profiles/directory (the sidebar's lists: public profiles listed by
// their owners, the rest only counted) and GET /api/leaderboard/interlink (this week's boards, in their own order).
// A card whose data can't be read is left out; with none left, the row goes.
(() => {
  const section = document.querySelector("[data-home-community]");
  if (!section) return;
  const params = new URLSearchParams(window.location.search);
  const API_URL = String(window.ANIILOGS_CONFIG?.apiUrl || window.ANIILOGS_CONFIG?.shareApiUrl || "").replace(/\/+$/u, "");
  if (!API_URL || params.get("view") === "profile" || params.has("profile")) { section.remove(); return; }

  const SHOWN = 4;                                             // players listed per card
  const WEEK_S = 7 * 86400;                                    // the API's "joined this week"
  const locale = () => window.AniipediaI18n?.intlLocale;
  const number = (value) => Number(value).toLocaleString(locale());
  const card = (id) => section.querySelector(`[data-community-card="${id}"]`);
  const body = (id) => card(id).querySelector("[data-community-body]");

  function element(tag, className = "", text = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }
  const note = (text) => element("p", "site-panel-note", text);
  const bossName = (boss) => (boss.second ? `${boss.name} + ${boss.second.name}` : boss.name);   // two bosses in one run, as on the boards
  const list = (items) => {
    const ul = element("ul", "site-player-list");
    ul.append(...items.map((item) => { const li = element("li"); li.append(item); return li; }));
    return ul;
  };
  function player(name, nameSource, publicId) {
    const row = element(publicId ? "a" : "span", "site-player");
    if (publicId) row.href = `/?profile=${encodeURIComponent(publicId)}`;
    const shown = window.AniiSite.playerName(name, nameSource);
    shown.classList.add("site-player-name");
    row.append(shown);
    return row;
  }
  function drop(...ids) {
    for (const id of ids) card(id)?.remove();
    if (!section.querySelector("[data-community-card]")) section.remove();
  }
  async function read(path) {
    const response = await fetch(`${API_URL}${path}`, { credentials: "omit" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }
  const count = (id, value) => { card(id).querySelector("[data-community-count]").textContent = number(value); };

  function showPlayers({ recent = [], online = {}, counts = {} }) {
    const listed = online.players || [];
    const others = Number(online.others || 0);
    const rows = listed.slice(0, SHOWN).map((row) => {
      const item = player(row.name, row.nameSource, row.publicId);
      const afk = row.state === "afk";
      const state = element("span", "profile-presence", afk ? "AFK" : "Online");
      state.dataset.state = afk ? "afk" : "online";
      item.append(state);
      return item;
    });
    const total = Number.isFinite(counts.online) ? counts.online : listed.length + others;
    count("online", total);
    body("online").replaceChildren(...(rows.length ? [list(rows)] : []),
      ...(total > rows.length && rows.length ? [note(`And ${number(total - rows.length)} more.`)] : []),
      ...(rows.length ? [] : [note("No public profiles online right now.")]));

    const since = Date.now() / 1000 - WEEK_S;
    const joined = recent.filter((row) => row.joinedAt > since);
    // Those the list can't name (no name yet) or has no room for are counted under it, as in the online list.
    const joinedTotal = Math.max(Number(counts.joinedThisWeek) || 0, joined.length);
    const more = joinedTotal - Math.min(joined.length, SHOWN);
    count("joined", joinedTotal);
    body("joined").replaceChildren(...(joined.length ? [list(joined.slice(0, SHOWN).map((row) => {
      const item = player(row.name, row.nameSource, row.publicId);
      item.append(element("small", "site-player-when",
        new Date(row.joinedAt * 1000).toLocaleDateString(locale(), { month: "short", day: "numeric" })));
      return item;
    })), ...(more > 0 ? [note(`And ${number(more)} more.`)] : [])] : [note("No new public profiles this week.")]));
  }

  // The numbers the last card can show. Each is exactly what this week's boards hold; none is worth showing at 0 or 1.
  function weekNumbers({ bosses = [], week = [] }) {
    const sum = (rows, value) => rows.reduce((all, row) => all + (Number(value(row)) || 0), 0);
    return [
      { value: sum(bosses, (boss) => boss.teams), text: "team runs on this week's Interlink boards" },
      { value: week.length, text: "players on this week's Interlink boards" },
      { value: sum(week, (row) => row.stars), text: "stars on this week's Interlink boards, all players together" },
      ...bosses.map((boss) => ({ value: boss.entries?.[0]?.teamDps, text: "Team DPS of this week's best run", boss: bossName(boss) })),
    ].filter((item) => Number(item.value) > 1);
  }
  function showBoards(boards) {
    const bosses = (boards.bosses || []).filter((boss) => boss.entries?.length);
    body("runs").replaceChildren(bosses.length ? list(bosses.map((boss) => {
      const best = boss.entries[0];
      const item = element("div", "home-community-run");
      const who = player(best.discordName || best.player, best.discordName ? "discord" : null, best.profileId);
      who.append(element("small", "site-player-when", number(best.score)));
      item.append(element("strong", "", bossName(boss)), who);
      return item;
    })) : note("No runs sent in yet this week."));
    const numbers = weekNumbers({ ...boards, bosses });
    if (!numbers.length) { drop("number"); return; }
    const pick = numbers[Math.floor(Math.random() * numbers.length)];
    body("number").replaceChildren(element("strong", "home-community-number", number(pick.value)), element("span", "", pick.text),
      ...(pick.boss ? [element("small", "", pick.boss)] : []));
  }

  read("/profiles/directory").then(showPlayers).catch(() => drop("online", "joined"));
  read("/leaderboard/interlink").then(showBoards).catch(() => drop("runs", "number"));
})();
