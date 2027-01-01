// game-audit: 1.2.4238634 2026-12-31 nothing of its own: skills, held items, Star-Up, Form Research and CP out of team_builder_data.json and aniilog_data.json
// A build of the player's own, as aLogs read it off the game's Aniimo page (src/index.js saveOwnAniimo), made into a
// member of a Team Builder team. Only what was read is filled in. What wasn't keeps what the Team Builder starts with, and
// the member remembers which parts those are (member.game), so that the page can say so until the player sets them.
(() => {
  "use strict";

  const STATS = ["HP", "ATK", "P.DEF", "REGEN", "M.DEF", "BREAK"];

  // The parts of a build in the order they are named, and where each of them stands in a member.
  const PARTS = Object.freeze({
    potential: ({ potential }) => potential,
    star: ({ starUp }) => starUp,
    personality: ({ personality }) => personality,
    perfect: ({ perfect }) => perfect,
    skills: ({ activeSkills, corePlace, coreUpgraded }) => [activeSkills, corePlace, coreUpgraded],
    item: ({ heldItem }) => heldItem,
    gender: ({ gender }) => gender,
  });
  const WHOLE = "build";   // nothing but who it is was known
  const all = (member) => [member.level, ...Object.values(PARTS).map((of) => of(member))];
  // What a part is at the moment, short: a part that says something else later was set by the player.
  function stamp(part, member) {
    const text = JSON.stringify(part === WHOLE || part === "stats" ? [...all(member), member.formResearch, member.formsCaught, member.prismanaCaught] : PARTS[part](member)) || "";
    let sum = 0;
    for (const letter of text) sum = (Math.imul(sum, 31) + letter.codePointAt(0)) >>> 0;
    return sum.toString(36);
  }

  // The parts nobody read and nobody has set since: names of PARTS, or ["build"].
  const leftOf = (member) => Object.entries(member?.game?.left || {}).filter(([part, was]) => (part === WHOLE || PARTS[part]) && stamp(part, member) === was).map(([part]) => part);
  const differs = (member) => Boolean(member?.game?.differs) && member.game.differs === stamp("stats", member);

  // As a saved team holds it.
  function normalize(value) {
    if (!value || typeof value !== "object") return null;
    const isStamp = (text) => typeof text === "string" && /^[0-9a-z]{1,7}$/u.test(text);
    const left = Object.fromEntries(Object.entries(value.left && typeof value.left === "object" ? value.left : {})
      .filter(([part, was]) => (part === WHOLE || Object.hasOwn(PARTS, part)) && isStamp(was)));
    const cp = Number.isInteger(value.cp) && value.cp > 0 ? value.cp : 0;
    return { ...(cp && { cp }), ...(Object.keys(left).length && { left }), ...(isStamp(value.differs) && { differs: value.differs }) };
  }

  // ---- Pictures to skills and items

  // "assets/icons/UI_Skillicon_Water_Note__Sprite_123.png" is "ui_skillicon_water_note"
  const pictureOf = (path) => String(path || "").split("/").pop().toLowerCase().replace(/__sprite_.*$|\.[a-z]+$/u, "");

  // The skills of this very form a picture can be; one that only another form learns isn't among them. The Core skill can
  // have a picture of its own once it is enhanced, or be there twice (Soleon, Fennelun): that is still the Core skill.
  function skillsWith(form, formId, picture) {
    const learned = form.skills.filter((skill) => skill.type === "skill" && (!skill.unlock_forms?.length || skill.unlock_forms.map(String).includes(String(formId))));
    const hits = learned.filter((skill) => [skill.icon, skill.upgrade?.icon].some((icon) => icon && pictureOf(icon) === picture));
    return hits.length && hits.every((skill) => skill.core) ? [form.skills.find((skill) => skill.type === "skill" && skill.core)] : hits;
  }
  const itemIdOf = (data, { icon, quality }) => {
    const hits = Object.entries(data.held_item_catalog).filter(([, item]) => item.quality === quality && pictureOf(item.icon) === icon);
    return hits.length === 1 ? hits[0][0] : "";
  };
  const hasUpgrade = (form) => {
    const cores = form.skills.filter((skill) => skill.type === "skill" && skill.core);
    return Boolean(cores[0]?.upgrade) || cores.length > 1;
  };

  // ---- One build

  // { fields, unread, unclear }: what goes into the member, the parts aLogs hasn't read, and those it has read but the
  // site can't tell what they are (two skills with one picture, an item it doesn't know).
  function understand(build, data) {
    const form = data.forms[build.form];
    const fields = { level: build.level };
    const unread = [];
    const unclear = [];
    if (build.potential) fields.potential = Object.fromEntries(STATS.map((stat, index) => [stat, build.potential[index]]));
    else unread.push("potential");
    const [stage, step] = build.star || [];
    if (!build.star) unread.push("star");
    else if (stage && !data.star_up?.[stage]?.[step]) unclear.push("star");
    else if (stage) fields.starUp = { stage, level: step };
    if (build.personality) fields.personality = [...build.personality];
    else unread.push("personality");
    if (build.perfect === undefined) unread.push("perfect");
    else if (build.perfect) fields.perfect = true;

    const core = form.skills.find((skill) => skill.type === "skill" && skill.core);
    if (!build.skills) unread.push("skills");
    else {
      // Two skills with one picture: the name under it told aLogs which (skill_ids, since 0.1.54).
      const found = build.skills.map((picture, place) => {
        const hits = picture ? skillsWith(form, build.form, picture) : [];
        const named = hits.filter((skill) => String(skill.id) === build.skill_ids?.[place]);
        return named.length ? named : hits;
      });
      const picks = found.map((hits) => (hits.length === 1 ? hits[0] : null));
      const corePlace = core ? picks.indexOf(core) : -1;
      Object.assign(fields, { activeSkills: picks.map((skill) => (skill && skill !== core ? String(skill.id) : "")), corePlace });
      if (build.skills.includes(null) || (corePlace >= 0 && hasUpgrade(form) && build.core_up === undefined)) unread.push("skills");
      else if (picks.includes(null)) unclear.push("skills");
      if (corePlace >= 0 && build.core_up && hasUpgrade(form)) fields.coreUpgraded = true;
    }
    if (build.item === undefined) unread.push("item");
    else if (build.item === null) fields.heldItem = null;
    else {
      const itemId = itemIdOf(data, build.item);
      if (itemId) fields.heldItem = { itemId, level: build.item.level };
      else unclear.push("item");
    }
    const kinds = data.genders;
    if (build.gender) fields.gender = build.gender;
    else if (build.gender === undefined && kinds && ![...kinds.none, ...kinds.female].includes(Number(build.form))) unread.push("gender");
    return { fields, unread, unclear };
  }

  // What an item gives the Aniimo that is out, whoever of the team holds it: it shows in that Aniimo's stats on the game's
  // page (Ring of Tidal Surge +15: 2 points each of ATK and BREAK potential). One list for each such item.
  const giftsOf = (data) => Object.values(data.held_item_catalog).map((item) => [...(item.core_buffs || []), ...(item.tiers || []).flatMap((tier) => tier.buffs || [])]
    .flatMap((buff) => buff.conditional_attributes || []).filter((gift) => gift.on === "active Aniimo").map(({ key, value }) => ({ key, value }))).filter((gifts) => gifts.length);

  // Do the numbers add up? The six stats worked out from what was read, compared with the six the game shows. What the
  // game's page doesn't show is tried: which forms are researched (Form Research), a teammate's item where they don't add up
  // without it, then how many of its forms were caught (5 CP each). Only where nothing fits exactly may a stat be off by 1, as
  // the game rounds one now and then. { differs, formResearch, formsCaught, prismanaCaught }; null when too little was read.
  function check(build, { fields, unread, unclear }, { data, aniilog, damage }) {
    const needed = ["potential", "star", "personality", "perfect", "item"];
    if (!build.stats || [...unread, ...unclear].some((part) => needed.includes(part))) return null;
    const form = data.forms[build.form];
    const options = {
      level: fields.level, potential: fields.potential, starUp: fields.starUp || null, personality: fields.personality, useTemplate: Boolean(fields.perfect),
      heldItems: fields.heldItem ? [{ ...fields.heldItem }] : [], isOut: false,
    };
    const work = (more) => damage.statTotals(data, aniilog, String(build.form), { ...options, ...more });
    const research = (form.form_research || []).map((row) => String(row.form_id));
    const mixes = Array.from({ length: 2 ** research.length }, (_, mix) => research.filter((_form, index) => Math.floor(mix / 2 ** index) % 2));
    const fitting = (extra, off) => mixes.filter((formResearch) => {
      const totals = work({ formResearch, extra });
      return totals && STATS.every((stat, index) => Math.abs(totals.total[stat] - build.stats[index]) <= off);
    });
    const tries = [0, 1].flatMap((off) => [[], ...giftsOf(data)].map((gifts) => [gifts, off]));
    const fits = tries.reduce((found, [gifts, off]) => (found.length ? found : fitting(gifts, off)), []);
    const kin = aniilog.entries.filter((entry) => entry.base_id === aniilog.entries.find((own) => String(own.form_id) === String(build.form))?.base_id);
    const prismana = kin.filter((entry) => entry.form_key === "rainbow").length;
    // (for a second Core skill, Soleon's and Fennelun's, the game counts no CP)
    const canRaise = form.skills.some((skill) => skill.core && skill.upgrade);
    const knowsCore = !canRaise || (build.core_up !== undefined && fields.corePlace >= 0);
    const caught = (knowsCore ? [canRaise && Boolean(build.core_up)] : [false, true])
      .map((coreUpgraded) => (build.cp - work({ coreUpgraded }).cp) / 5)
      .filter((count) => Number.isInteger(count) && count >= 0 && count <= kin.length - 1 + prismana);
    const found = { differs: !fits.length || !caught.length };
    if (fits.length === 1 && fits[0].length) [found.formResearch] = fits;
    if (caught.length === 1 && caught[0]) {   // how many are Prismana ones makes no difference to the CP
      found.formsCaught = 1 + Math.min(caught[0], kin.length - 1);
      found.prismanaCaught = caught[0] - (found.formsCaught - 1);
    }
    return found;
  }

  // The member for a build. start: what the Team Builder puts in for this Aniimo by itself.
  function memberOf(build, start, sources) {
    const told = understand(build, sources.data);
    const member = { ...start, ...told.fields };
    const checked = check(build, told, sources);
    for (const key of ["formResearch", "formsCaught", "prismanaCaught"]) if (checked?.[key]) member[key] = checked[key];
    member.game = normalize({ cp: build.cp, left: Object.fromEntries([...told.unread, ...told.unclear].map((part) => [part, stamp(part, member)])),
      differs: checked?.differs ? stamp("stats", member) : "" });
    return member;
  }
  // The member for one of whom only the Aniimo is known (and its level, from a run).
  function onlyWho(start, { level, cp } = {}) {
    const member = { ...start, ...(level && { level }) };
    member.game = normalize({ cp, left: { [WHOLE]: stamp(WHOLE, member) } });
    return member;
  }

  // ---- Which build stands at a place

  const newest = (list) => list.reduce((best, build) => (!best || build.at > best.at ? build : best), null);
  // The same form with the same CP, the newest of them; without a CP none.
  const buildAt = (builds, form, cp) => (cp ? newest(builds.filter((build) => build.form === String(form) && build.cp === cp)) : null);
  // The same where only the species is known (forms: its form ids): one form alone may fit.
  function buildOfSpecies(builds, forms, cp) {
    const hits = cp ? builds.filter((build) => forms.includes(build.form) && build.cp === cp) : [];
    return new Set(hits.map((build) => build.form)).size === 1 ? newest(hits) : null;
  }

  // Somebody trained it to use it, rather than only looking at it in storage. No Aniimo has more CP than this at level 60 with
  // nothing put into it: the strongest one, caught with the best potential there is, has 1,693 (game build 4263658).
  const BUILT_CP = 1700;
  const isBuilt = (build) => build.cp > BUILT_CP;

  window.AniilogsOwnAniimo = Object.freeze({ PARTS: Object.keys(PARTS), WHOLE, understand, check, memberOf, onlyWho, buildAt, buildOfSpecies, isBuilt, leftOf, differs, normalize });
})();
