// The mock-up's data, built when it opens from the two files the site serves. Nothing of the game is kept here:
// only ids. PICK: which form stands for its species. REACH: whom a Core skill helps, sorted by hand (the rest deals
// damage). BENCH: forms whose trait may also work from a support slot.
(() => {
  const DATA = "https://aniilogs-api.pages.dev/api/content/releases/3535596/data/";
  const PICK = new Set(["1005300", "1023200", "1032300", "1033300", "1067300", "1067400"]);
  const REACH = {"team": [10301220, 10301370, 10600301, 10600480, 10600880, 10800111, 10900221, 10900260, 10900590], "own": [10200400, 10300040, 10301290, 10301410, 10400140, 10400380, 10400470, 10500580, 10500630, 10600560, 10800700, 10900161, 10900230, 10900650], "enemy": [10200120, 10200520, 10301080, 10301130, 10400360, 10500380, 10600532, 10600750, 10800460, 10800800, 10900020, 10900480, 11200202, 11200290, 11200360, 11200570, 11201190]};
  const BENCH = new Set(["1004500", "1026300", "1020300", "1033300", "1023100", "1023200", "1023300", "1044300", "1035200", "1043300", "1014300", "1012200", "1003300", "6999300", "1061400", "1063300", "1039300", "1057100", "1057300", "1059100", "1059300", "1059400", "1060300", "1063100", "1046100", "1046300", "1064300"]);
  const NAMES = { Rock: "Earth", Electric: "Lightning", Holy: "Light" }; // the data's names -> the game's words
  const word = (name) => NAMES[name] || name;
  const plain = (text) => String(text || "").replace(/<[^>]+>|[[\]]/g, "").replace(/\\n|\n/g, " ").trim();
  const reachOf = (id) => Object.keys(REACH).find((key) => REACH[key].includes(id)) || "dmg";

  function build(log, team) {
    const byName = new Map();
    const nameOf = {};
    for (const entry of log.entries) {
      if (!byName.has(entry.name)) byName.set(entry.name, []);
      byName.get(entry.name).push(entry);
      nameOf[entry.form_id] = entry.name;
    }
    // Soleon and Fennelun have their Core skill twice: as Helion and Lunara have it, and as those two have it enhanced. Here it is one skill with the switch, as everywhere
    const twins = (list) => {
      const [first, second] = list.filter((skill) => skill.t === "core");
      if (!second || first.n !== second.n) return list;
      first.up = { i: second.i, m: second.m, e: second.e, c: second.c, d: second.d, own: 1 };
      return list.filter((skill) => skill !== second);
    };
    const species = [...byName].map(([name, forms]) => {
      const entry = forms.find((form) => PICK.has(form.form_id)) || forms.find((form) => form.form_label === "Basic Form") || forms[0];
      const form = team.forms[entry.form_id];
      const combat = {};
      for (const skill of [...entry.skills, ...entry.ultimates]) combat[skill.skill_id || skill.ultimate_id] = skill.combat || {};
      return {
        id: entry.form_id, n: name, form: entry.form_label, no: entry.aniilog_number || "", role: entry.role,
        el: entry.elements.map((element) => [word(element.name), element.level]),
        stats: entry.stats.map(({ label, value }) => ({ label, value })),
        rec: form.stat_template?.recommended_stats || [],
        sk: twins(form.skills.filter((skill) => ["skill", "ultimate"].includes(skill.type)).map((skill) => ({
          id: skill.id, t: skill.core ? "core" : skill.type, n: skill.name, i: skill.icon, m: skill.might, e: skill.ep_cost, c: skill.cooldown,
          d: plain(skill.description), el: word(combat[skill.id]?.element || ""), cat: combat[skill.id]?.category || "",
          ...(skill.core ? { r: reachOf(skill.id) } : {}),
          ...(skill.core && skill.upgrade ? { up: { i: skill.upgrade.icon, m: skill.upgrade.might, e: skill.upgrade.ep_cost, c: skill.upgrade.cooldown, d: plain(skill.upgrade.description) } } : {}), // once it is enhanced
        }))),
        tr: form.traits.map((trait) => ({ n: trait.name, d: plain(trait.description), i: trait.icon })),
        ts: BENCH.has(entry.form_id),
        items: form.recommended.held_items.map((item) => item.name),
        pa: form.recommended.partners,
      };
    });
    for (const one of species) one.pa = [...new Set(one.pa.map((id) => nameOf[id]))].filter(Boolean);

    const catalog = {};
    const items = [];
    for (const [id, item] of Object.entries(team.held_item_catalog)) {
      if (item.quality_label !== "Legendary") continue;
      catalog[id] = item;
      items.push({ id, n: item.name, s: item.stats.map((stat) => [stat.label, stat.value]), d: plain(item.core_buffs.map((buff) => buff.text).filter(Boolean).join(" ")), i: item.icon });
    }

    // A Gizmo's text names its numbers: customRichText(a,b,c,...) -> the value kept under the longest key that fits.
    const values = team.holo_sim.text_values;
    const amount = (tag) => {
      const parts = (tag.match(/customRichText\(([^)]*)\)/)?.[1] || "").split(",").map((part) => part.trim());
      for (let size = parts.length; size > 2; size -= 1) {
        const value = values[parts.slice(0, size).join(",")];
        if (value !== undefined && value !== null) return String(value);
      }
      return "¤";
    };
    const gizmos = team.holo_sim.gizmos.map((gizmo) => ({
      n: gizmo.levels[0].name.text, st: gizmo.style, i: gizmo.icon,
      d: plain(gizmo.levels[0].text.text.replace(/<style=[^>]*>\s*<customRichText\([^>]*\)>%?\s*<\/style>/g, (tag) => amount(tag) + (tag.includes(">%<") ? "%" : ""))),
    })).filter((gizmo) => !gizmo.d.includes("¤"));

    const elements = {};
    for (const element of Object.values(team.elements)) {
      elements[word(element.name)] = { against: Object.fromEntries(Object.entries(element.against).filter(([id]) => team.elements[id]).map(([id, times]) => [word(team.elements[id].name), times])) };
    }
    return [species, {
      elements, personality: team.personality,
      star_up: Object.fromEntries(Object.entries(team.star_up).map(([stage, levels]) => [stage, { 0: levels[0] || Object.values(levels)[0] }])),
      held_item_levels: team.held_item_levels, held_item_catalog: catalog, potential_cp: team.potential_cp, stat_growth: log.stat_growth,
      elementKeys: Object.fromEntries(Object.entries(team.combat.element_damage_keys).filter(([id]) => team.elements[id]).map(([id, keys]) => [word(team.elements[id].name), keys])),
      items, styles: team.holo_sim.styles.map((style) => ({ n: style.name.text, d: plain(style.intro.text) })), gizmos,
    }];
  }

  const read = async (file) => {
    const answer = await fetch(DATA + file, { credentials: "omit" });
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
    return answer.json();
  };
  window.buildMock = build;
  window.openMock = async () => {
    const box = document.getElementById("app");
    box.innerHTML = '<p class="load">Loading the Team Builder…</p>';
    try {
      begin(build(...await Promise.all(["aniilog_data.json", "team_builder_data.json"].map(read))));
    } catch (error) {
      console.error(error);
      box.innerHTML = '<div class="load"><p>The Team Builder could not load its data.</p><button class="btn go" id="again" style="margin-top:14px">Try again</button></div>';
      document.getElementById("again").addEventListener("click", window.openMock);
    }
  };
})();
