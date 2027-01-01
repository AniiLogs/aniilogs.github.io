// A shareable picture of one Aniimo's build (Team Builder, Build tab): drawn in the browser on a canvas and handed
// to the player to copy, save or share. Nothing is uploaded and no link is made: the picture is the share.
// draw(spec) -> Promise<HTMLCanvasElement>; spec is plain data built by team-builder.js (buildCardSpec):
// { name, formLabel, role, icon, elements: [{ name, color }], level, cp, personality, perfect,
//   stats: [{ stat, value, potential }], skills: [{ name, icon, slot }], heldItem: { name, icon, rarity, level } | null,
//   starUp: { stage, level } | null, research: [labels], aniilog: { forms, prismana }, footer,
//   mode, team: [{ name, role, icon, skills: [{ name, icon }], traits, heldItem }] } (the rest of the team: no stats or CP);
//   traits: [{ name, icon }], always active, in teal beside the elements and on each teammate's tile.
(() => {
  "use strict";

  const WIDTH = 1200;
  const HEIGHT = 675;
  const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
  const COLORS = Object.freeze({
    bg: "#0c1417", panel: "#132126", panel2: "#1a2c32", line: "rgba(255,255,255,0.08)",
    text: "#eef6f4", muted: "#9fb5b0", accent: "#62d9b3", gold: "#f4bd4f",
  });
  const RARITY = Object.freeze({ Common: "#b8c4c2", Uncommon: "#6fd08c", Rare: "#4da3ff", Epic: "#b57cff", Legendary: "#f2a93b" });

  // Icons come from the content server (CORS open), read as blobs so the canvas stays exportable.
  async function loadImage(url) {
    if (!url) return null;
    try {
      const response = await fetch(url, { mode: "cors" });
      if (!response.ok) return null;
      return await createImageBitmap(await response.blob());
    } catch {
      return null;
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function panel(ctx, x, y, w, h, fill = COLORS.panel) {
    roundRect(ctx, x, y, w, h, 14);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function text(ctx, value, x, y, { size = 16, weight = 400, color = COLORS.text, align = "left", max = 0 } = {}) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    let shown = String(value ?? "");
    if (max > 0 && ctx.measureText(shown).width > max) {
      while (shown.length > 1 && ctx.measureText(`${shown}…`).width > max) shown = shown.slice(0, -1);
      shown = `${shown}…`;
    }
    ctx.fillText(shown, x, y);
    return ctx.measureText(shown).width;
  }

  // A skill's name with " (Core)" after it in gold when it is the Aniimo's Core skill; centred or from the left.
  function skillName(ctx, skill, x, y, { size, weight = 400, align = "left", max }) {
    const tag = skill.core ? (skill.enhanced ? " (Core · Enhanced)" : " (Core)") : "";
    ctx.font = `${weight} ${size}px ${FONT}`;
    const tagW = tag ? ctx.measureText(tag).width : 0;
    const nameW = Math.min(ctx.measureText(skill.name).width, max - tagW);
    const startX = align === "center" ? x - (nameW + tagW) / 2 : x;
    const drawn = text(ctx, skill.name, startX, y, { size, weight, max: max - tagW });
    if (tag) text(ctx, tag, startX + drawn, y, { size, weight: 700, color: COLORS.gold });
  }

  function drawIcon(ctx, image, x, y, size) {
    if (!image) {
      roundRect(ctx, x, y, size, size, size / 5);
      ctx.fillStyle = COLORS.panel2;
      ctx.fill();
      return;
    }
    const scale = Math.min(size / image.width, size / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    ctx.drawImage(image, x + (size - w) / 2, y + (size - h) / 2, w, h);
  }

  function chip(ctx, label, x, y, color) {
    ctx.font = `600 15px ${FONT}`;
    const w = ctx.measureText(label).width + 22;
    roundRect(ctx, x, y, w, 26, 13);
    ctx.fillStyle = `${color}33`;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, label, x + 11, y + 18, { size: 15, weight: 600, color: COLORS.text });
    return w;
  }

  // The rest of the team, under the main card: one tile each with its skills and held item, one per line.
  const TEAM_TOP = 606;
  const TEAM_LINE = 25;

  function teamTileHeight(team) {
    const lines = Math.max(1, ...team.map((mate) => mate.skills.length + (mate.traits || []).length + 1));
    return 76 + lines * TEAM_LINE + 4;
  }

  function drawTeam(ctx, team, images, mode) {
    const left = 40;
    const width = WIDTH - 80;
    text(ctx, mode ? `TEAM · ${mode.toUpperCase()}` : "TEAM", WIDTH / 2, TEAM_TOP + 16, { size: 13, weight: 700, color: COLORS.muted, align: "center" });
    // Tiles keep a quarter of the row each and sit centred, however many teammates there are.
    const tileW = (width - 30) / 4;
    const tileH = teamTileHeight(team);
    const shown = team.slice(0, 4);
    const start = left + (width - (shown.length * tileW + (shown.length - 1) * 10)) / 2;
    shown.forEach((mate, index) => {
      const x = start + index * (tileW + 10);
      const y = TEAM_TOP + 28;
      panel(ctx, x, y, tileW, tileH);
      drawIcon(ctx, images.get(mate.icon), x + 12, y + 12, 52);
      text(ctx, mate.name, x + 74, y + 36, { size: 18, weight: 700, max: tileW - 86 });
      text(ctx, mate.role, x + 74, y + 56, { size: 12, color: COLORS.muted, max: tileW - 86 });
      let line = y + 74;
      mate.skills.forEach((skill) => {
        drawIcon(ctx, images.get(skill.icon), x + 12, line, 20);
        skillName(ctx, skill, x + 40, line + 15, { size: 14, max: tileW - 52 });
        line += TEAM_LINE;
      });
      (mate.traits || []).forEach((trait) => {
        drawIcon(ctx, images.get(trait.icon), x + 12, line, 20);
        text(ctx, trait.name, x + 40, line + 15, { size: 14, color: COLORS.accent, max: tileW - 52 });
        line += TEAM_LINE;
      });
      if (mate.heldItem) {
        drawIcon(ctx, images.get(mate.heldItem.icon), x + 12, line, 20);
        text(ctx, mate.heldItem.name, x + 40, line + 15, { size: 14, weight: 600, color: RARITY[mate.heldItem.rarity] || COLORS.text, max: tileW - 52 });
      } else text(ctx, "No held item", x + 40, line + 15, { size: 14, color: COLORS.muted });
    });
  }

  async function draw(spec) {
    const team = (spec.team || []).slice(0, 4);
    const height = team.length ? TEAM_TOP + 28 + teamTileHeight(team) + 56 : HEIGHT;
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    const lead = spec.elements?.[0]?.color || COLORS.accent;

    const [portrait, held, ...skillIcons] = await Promise.all([
      loadImage(spec.icon), loadImage(spec.heldItem?.icon), ...(spec.skills || []).map((skill) => loadImage(skill.icon)),
    ]);
    const traitIcons = await Promise.all((spec.traits || []).map((trait) => loadImage(trait.icon)));
    const teamUrls = [...new Set(team.flatMap((mate) => [mate.icon, mate.heldItem?.icon, ...mate.skills.map((skill) => skill.icon),
      ...(mate.traits || []).map((trait) => trait.icon)]).filter(Boolean))];
    const teamImages = new Map(await Promise.all(teamUrls.map(async (url) => [url, await loadImage(url)])));

    // Background: dark, tinted by the first element.
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, WIDTH, height);
    const glow = ctx.createRadialGradient(220, 230, 20, 220, 230, 520);
    glow.addColorStop(0, `${lead}55`);
    glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Left: the Aniimo.
    const left = 40;
    drawIcon(ctx, portrait, left + 30, 40, 300);
    text(ctx, spec.name, left, 380, { size: 38, weight: 700, max: 380 });
    text(ctx, [spec.formLabel, spec.role].filter(Boolean).join(" · "), left, 410, { size: 18, color: COLORS.muted, max: 380 });
    let chipX = left;
    (spec.elements || []).forEach((element) => { chipX += chip(ctx, element.name, chipX, 426, element.color || COLORS.accent) + 8; });
    // The trait(s) on the same line, after the elements.
    (spec.traits || []).forEach((trait, index) => {
      if (chipX > left + 330) return;
      drawIcon(ctx, traitIcons[index], chipX + 4, 428, 22);
      chipX += 32 + text(ctx, trait.name, chipX + 32, 445, { size: 16, weight: 600, color: COLORS.accent, max: left + 380 - chipX - 32 }) + 8;
    });

    panel(ctx, left, 472, 380, 116);
    text(ctx, "LEVEL", left + 20, 502, { size: 13, weight: 700, color: COLORS.muted });
    text(ctx, String(spec.level ?? "–"), left + 20, 552, { size: 44, weight: 700 });
    text(ctx, "CP", left + 150, 502, { size: 13, weight: 700, color: COLORS.muted });
    text(ctx, Number.isFinite(spec.cp) ? spec.cp.toLocaleString(window.AniipediaI18n?.intlLocale) : "–", left + 150, 552, { size: 44, weight: 700, color: COLORS.gold });
    const tags = [spec.personality ? `Personality ${spec.personality}` : "", spec.perfect ? "Perfect" : ""].filter(Boolean).join(" · ");
    if (tags) text(ctx, tags, left + 20, 576, { size: 15, color: COLORS.muted, max: 340 });

    // Right: stats.
    const rx = 460;
    const rw = WIDTH - rx - 40;
    text(ctx, "STATS", rx, 58, { size: 13, weight: 700, color: COLORS.muted });
    const cellW = (rw - 20) / 3;
    (spec.stats || []).forEach((row, index) => {
      const x = rx + (index % 3) * (cellW + 10);
      const y = 70 + Math.floor(index / 3) * 86;
      panel(ctx, x, y, cellW, 76);
      text(ctx, row.stat, x + 16, y + 26, { size: 14, weight: 700, color: COLORS.muted });
      text(ctx, row.value === null || row.value === undefined ? "–" : Number(row.value).toLocaleString(window.AniipediaI18n?.intlLocale), x + 16, y + 62, { size: 30, weight: 700 });
      if (row.potential) text(ctx, `Potential ${row.potential}`, x + cellW - 14, y + 26, { size: 13, color: COLORS.accent, align: "right" });
    });

    // Skills, in the stats' three columns: the Core skill on the left, the two active skills stacked in the middle,
    // the Ultimate on the right.
    text(ctx, "SKILLS", rx, 268, { size: 13, weight: 700, color: COLORS.muted });
    const skills = (spec.skills || []).map((skill, index) => ({ skill, image: skillIcons[index] }));
    const core = skills.find(({ skill }) => skill.core && skill.slot !== "Ultimate");
    const ultimate = skills.find(({ skill }) => skill.slot === "Ultimate");
    const actives = skills.filter((entry) => entry !== core && entry !== ultimate).slice(0, 2);
    const tall = (entry, x, empty, fill, subColor) => {
      panel(ctx, x, 280, cellW, 132, fill);
      if (!entry) {
        text(ctx, empty, x + cellW / 2, 352, { size: 15, color: COLORS.muted, align: "center", max: cellW - 16 });
        return;
      }
      drawIcon(ctx, entry.image, x + (cellW - 56) / 2, 290, 56);
      // The Core box: "(Core)" after the name, and underneath whether it is enhanced, in gold when it is.
      const isCore = entry.skill.core && entry.skill.slot !== "Ultimate";
      skillName(ctx, isCore ? { ...entry.skill, enhanced: false } : entry.skill, x + cellW / 2, 372, { size: 16, weight: 600, align: "center", max: cellW - 16 });
      const sub = isCore ? (entry.skill.enhanced ? "Enhanced" : "Not enhanced") : entry.skill.slot;
      text(ctx, sub, x + cellW / 2, 396, { size: 13, color: isCore && entry.skill.enhanced ? COLORS.gold : subColor, align: "center", max: cellW - 16 });
    };
    const mx = rx + cellW + 10;
    // Columns view (spec.twoPlaces): two places for skills, as in the game, and the Core skill takes one of them.
    if (spec.twoPlaces) {
      const placed = skills.filter((entry) => entry !== ultimate);
      [rx, mx].forEach((x, place) => tall(placed[place], x, "No active skill picked", COLORS.panel, COLORS.muted));
    } else tall(core, rx, "No Core skill", COLORS.panel, COLORS.muted);
    if (!spec.twoPlaces) [0, 1].forEach((row) => {
      const entry = actives[row];
      const y = 280 + row * 71;
      panel(ctx, mx, y, cellW, 61);
      if (!entry) {
        text(ctx, "No active skill picked", mx + 16, y + 36, { size: 14, color: COLORS.muted, max: cellW - 32 });
        return;
      }
      drawIcon(ctx, entry.image, mx + 12, y + 12, 38);
      skillName(ctx, entry.skill, mx + 60, y + 29, { size: 16, weight: 600, max: cellW - 72 });
      text(ctx, "Active", mx + 60, y + 49, { size: 13, color: COLORS.muted, max: cellW - 72 });
    });
    tall(ultimate, mx + cellW + 10, "No Ultimate", "#2a2416", COLORS.gold);

    // Held item, Star-Up and the Aniilog bonuses.
    const boxW = (rw - 20) / 3;
    const by = 428;
    panel(ctx, rx, by, boxW, 160);
    text(ctx, "HELD ITEM", rx + 16, by + 26, { size: 13, weight: 700, color: COLORS.muted });
    if (spec.heldItem) {
      drawIcon(ctx, held, rx + 16, by + 40, 64);
      text(ctx, spec.heldItem.name, rx + 92, by + 66, { size: 17, weight: 600, max: boxW - 104 });
      const rarity = spec.heldItem.rarity || "";
      text(ctx, [rarity, spec.heldItem.level ? `Lv ${spec.heldItem.level}` : ""].filter(Boolean).join(" · "), rx + 92, by + 90,
        { size: 14, color: RARITY[rarity] || COLORS.muted, max: boxW - 104 });
    } else text(ctx, "None", rx + 16, by + 70, { size: 18, color: COLORS.muted });

    const sx = rx + boxW + 10;
    panel(ctx, sx, by, boxW, 160);
    text(ctx, "STAR-UP", sx + 16, by + 26, { size: 13, weight: 700, color: COLORS.muted });
    if (spec.starUp?.stage) {
      text(ctx, "★".repeat(Math.min(7, spec.starUp.stage)), sx + 16, by + 70, { size: 26, color: COLORS.gold, max: boxW - 32 });
      text(ctx, `Stage ${spec.starUp.stage}${spec.starUp.level ? ` · Level ${spec.starUp.level}` : ""}`, sx + 16, by + 98, { size: 16 });
    } else text(ctx, "None", sx + 16, by + 70, { size: 18, color: COLORS.muted });

    const ax = sx + boxW + 10;
    panel(ctx, ax, by, boxW, 160);
    text(ctx, "ANIILOG", ax + 16, by + 26, { size: 13, weight: 700, color: COLORS.muted });
    const lines = [
      spec.aniilog ? `Forms caught ${spec.aniilog.forms}${spec.aniilog.total ? `/${spec.aniilog.total}` : ""}` : "",
      spec.aniilog?.prismana ? `Prismana caught ${spec.aniilog.prismana}` : "",
      ...(spec.research || []).map((label) => `${label} researched`),
    ].filter(Boolean);
    lines.slice(0, 5).forEach((line, index) => text(ctx, line, ax + 16, by + 56 + index * 22, { size: 15, max: boxW - 32 }));

    if (team.length) drawTeam(ctx, team, teamImages, spec.mode);

    // Footer.
    text(ctx, spec.footer || "aniilogs.app", WIDTH - 40, height - 24, { size: 14, color: COLORS.muted, align: "right" });
    text(ctx, [spec.slot, "aLogs Team Builder"].filter(Boolean).join(" · "), left, height - 24, { size: 14, weight: 700, color: COLORS.accent });
    return canvas;
  }

  const toBlob = (canvas) => new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The card could not be drawn."))), "image/png"));

  window.AniilogsBuildCard = Object.freeze({ draw, toBlob, WIDTH, HEIGHT });
})();
