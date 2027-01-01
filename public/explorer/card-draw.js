// game-audit: n/a draws what team-card.js hands over; no game rules
// The team card as a picture, drawn in the browser on a canvas: nothing is uploaded. Two designs: the whole party alike, each
// on a band of its own, and everything about one build. Every colour comes from card-themes.js.
//
// draw({ design: "party" | "build", hero, party: { name, mode, members }, look, family, num }) → Promise<canvas>
// A member: { id, name, line, art, head, elements: [{ color }], signs: [{ picture, color, level }], big, level, cp, star: { stage, room, parts }, gender,
//   letters, kit: [{ name, picture, isCore, isUp, item: { color, level } }], bars } (all words are in the player's language).
(() => {
  "use strict";

  const { tokens, coloursOf, mix, readable } = window.AniilogsCardThemes;
  const WIDTH = 1080;

  // ---- Pictures: read as blobs, so that the canvas may be saved. Kept, a changed theme only draws again.
  const kept = new Map();
  function picture(url) {
    if (!url) return Promise.resolve(null);
    if (!kept.has(url)) {
      kept.set(url, fetch(url, { mode: "cors" }).then((answer) => (answer.ok ? answer.blob() : null)).then((blob) => blob && createImageBitmap(blob)).catch(() => null)
        .then((image) => { if (!image) kept.delete(url); return image; }));
    }
    return kept.get(url);
  }
  const canvasOf = (width, height = width) => Object.assign(document.createElement("canvas"), { width: Math.ceil(width), height: Math.ceil(height) });

  // The game's signs are small pictures. Behind a figure one stands very large: made larger, smoothed, and its edge drawn
  // sharp again.
  const LARGE = 700;
  const enlarged = new Map();
  function large(url, image) {
    if (!image) return null;
    if (enlarged.has(url)) return enlarged.get(url);
    const canvas = canvasOf(LARGE);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const scale = LARGE * 0.96 / Math.max(image.width, image.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, (LARGE - image.width * scale) / 2, (LARGE - image.height * scale) / 2, image.width * scale, image.height * scale);
    const data = ctx.getImageData(0, 0, LARGE, LARGE);
    let now = new Float32Array(LARGE * LARGE);
    for (let i = 0; i < now.length; i += 1) now[i] = data.data[i * 4 + 3];
    const reach = Math.max(2, Math.round(scale * 0.5));
    for (const [step, line] of [[1, LARGE], [LARGE, 1], [1, LARGE], [LARGE, 1]]) {   // a box blur, twice each way
      const next = new Float32Array(now.length);
      for (let row = 0; row < LARGE; row += 1) {
        let sum = 0;
        for (let at = -reach; at < LARGE; at += 1) {
          if (at + reach < LARGE) sum += now[row * line + (at + reach) * step];
          if (at - reach > 0) sum -= now[row * line + (at - reach - 1) * step];
          if (at >= 0) next[row * line + at * step] = sum / (2 * reach + 1);
        }
      }
      now = next;
    }
    for (let i = 0; i < now.length; i += 1) data.data[i * 4 + 3] = Math.max(0, Math.min(255, (now[i] - 118) * 9 + 128));
    ctx.putImageData(data, 0, 0);
    enlarged.set(url, canvas);
    return canvas;
  }

  // ---- A pen that knows the small things both designs need
  function pen(ctx, images, family, num) {
    const font = (size, weight) => { ctx.font = `${weight} ${size}px ${family}`; };
    const round = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };
    const fit = (image, x, y, size, share = 1) => {
      if (!image) return;
      const scale = Math.min(size / image.width, size / image.height) * share;
      ctx.drawImage(image, x + (size - image.width * scale) / 2, y + (size - image.height * scale) / 2, image.width * scale, image.height * scale);
    };

    // A text is never cut: too long, it gets smaller down to `min`, then goes on a second line, then smaller still.
    function text(value, x, y, { size = 32, weight = 700, color, align = "left", max = 0, min = size * 0.55, tight = 0, lines = 1 } = {}) {
      const all = String(value ?? "");
      const width = (part) => ctx.measureText(part).width;
      let now = size;
      let rows = [all];
      ctx.textAlign = align;
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = color;
      if ("letterSpacing" in ctx) ctx.letterSpacing = `${tight * size}px`;
      font(now, weight);
      if (max) {
        while (now > min && width(all) > max) font(now -= 1, weight);
        if (width(all) > max && lines > 1) {
          font(now = Math.min(size, min * 1.25), weight);
          const glue = all.includes(" ") ? " " : "";
          const parts = all.split(glue);
          rows = parts.slice(1).map((_, index) => [parts.slice(0, index + 1).join(glue), parts.slice(index + 1).join(glue)])
            .reduce((best, two) => (Math.max(...two.map(width)) < Math.max(...best.map(width)) ? two : best), [all]);
        }
        while (now > 12 && Math.max(...rows.map(width)) > max) font(now -= 1, weight);
      }
      rows.forEach((row, index) => ctx.fillText(row, x, y + (index - (lines > 1 ? (rows.length - 1) / 2 : 0)) * now * 1.12));
      const wide = Math.max(...rows.map(width));
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
      return { wide, size: now };
    }

    // A glyph in any colour
    function stamp(image, x, y, size, color) {
      if (!image) return;
      const canvas = canvasOf(size);
      const own = canvas.getContext("2d");
      const scale = Math.min(size / image.width, size / image.height);
      own.drawImage(image, (size - image.width * scale) / 2, (size - image.height * scale) / 2, image.width * scale, image.height * scale);
      own.globalCompositeOperation = "source-in";
      own.fillStyle = color;
      own.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(canvas, x, y);
    }
    const behind = (a, x, y, size, color) => stamp(large(a.big, images.get(a.big)), x, y, size, color);

    // Role and elements, an element with its level at the corner; gives back how wide they are.
    function signs(a, x, y, size) {
      a.signs.forEach(({ picture: url, color, level }, index) => {
        const left = x + index * size * 1.3;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(left + size / 2, y + size / 2, size / 2, 0, 7);
        ctx.fill();
        ctx.lineWidth = Math.max(2, size * 0.045);
        ctx.strokeStyle = "rgba(255,255,255,.55)";
        ctx.stroke();
        fit(images.get(url), left, y, size, 0.68);
        if (!level) return;
        font(size * 0.56, 900);
        ctx.textAlign = "center";
        ctx.lineJoin = "round";
        ctx.lineWidth = size * 0.17;
        ctx.strokeStyle = "#0c0e18";
        ctx.strokeText(level, left + size * 0.95, y + size * 1.06);
        ctx.fillStyle = "#fff";
        ctx.fillText(level, left + size * 0.95, y + size * 1.06);
      });
      return a.signs.length * size * 1.3;
    }

    // The Star-Up sign of the page, from its own lines
    function star(a, cx, cy, size, t) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(size / (2 * a.star.room), size / (2 * a.star.room));
      a.star.parts.forEach(({ kind, line }) => {
        const shape = new Path2D(line);
        ctx.fillStyle = { lit: t.isLight ? "#35b8d6" : "#d0fbff", dim: mix(t.ground, t.text, 0.42), rim: "#6072ce", leaf: "#4fb4ee" }[kind];
        ctx.fill(shape);
        if (kind !== "rim") return;
        ctx.lineWidth = 30;
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#6072ce";
        ctx.stroke(shape);
      });
      ctx.restore();
    }
    function gender(a, x, y, size, t) {
      if (!a.gender) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size / 32, size / 32);
      ctx.lineWidth = 4.6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = a.gender.isMale ? t.blue : t.pink;
      ctx.stroke(new Path2D(a.gender.line));
      ctx.restore();
    }
    // The personality on the page's blue and pink keys
    function letters(a, x, y, size) {
      a.letters.forEach(({ letter, isPink }, index) => {
        const left = x + index * size * 1.08;
        ctx.fillStyle = isPink ? "#f08fc0" : "#74b9f2";
        round(left, y - size * 0.935, size * 0.98, size * 1.14, size * 0.24);
        ctx.fill();
        text(letter, left + size * 0.49, y, { size: size * 0.82, weight: 900, color: "#12162a", align: "center" });
      });
      return a.letters.length * size * 1.08;
    }

    // A skill on the game's dark tile, an enhanced Core skill with the page's frame and star; an item in its quality's colour.
    function tile(entry, x, y, size) {
      if (entry.item) {
        const ground = ctx.createLinearGradient(x, y, x, y + size);
        ground.addColorStop(0, "#171a2a");
        ground.addColorStop(1, mix(entry.item.color, "#171a2a", 0.35));
        ctx.fillStyle = ground;
      } else ctx.fillStyle = "#0d101c";
      round(x, y, size, size, size * 0.26);
      ctx.fill();
      if (entry.item || entry.isUp) {
        ctx.lineWidth = size * (entry.item ? 0.035 : 0.05);
        ctx.strokeStyle = entry.item ? entry.item.color : "#c3f6ff";
        ctx.stroke();
      }
      fit(images.get(entry.picture), x, y, size, entry.item ? 0.86 : 0.96);
      if (!entry.isUp) return;
      const [cx, cy, r] = [x + size / 2, y - size * 0.02, size * 0.24];
      const shine = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
      ["#6ff0ff", "#d5c6ff", "#ffbfe8"].forEach((color, index) => shine.addColorStop(index / 2, color));
      ctx.fillStyle = shine;
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) ctx.lineTo(cx + Math.sin(i * Math.PI / 4) * r * (i % 2 ? 0.27 : 1), cy - Math.cos(i * Math.PI / 4) * r * (i % 2 ? 0.27 : 1));
      ctx.fill();
    }
    function tiles(list, x, y, size, gap) {
      list.forEach((entry, index) => tile(entry, x + index * (size + gap), y, size));
      return Math.max(0, list.length * (size + gap) - gap);
    }

    // The Aniimo standing on a line, as large as the room allows. One without a cut-out has its round portrait.
    function stand(a, cx, floor, w, h, t, shade = false) {
      const image = images.get(a.art) || images.get(a.head);
      if (!image) return;
      const scale = Math.min(w / image.width, h / image.height) * (images.get(a.art) ? 1 : 0.8);
      const [wide, high] = [image.width * scale, image.height * scale];
      if (shade) {
        ctx.save();
        ctx.translate(cx, floor - high * 0.012);
        ctx.scale(1, 0.16);
        const dark = ctx.createRadialGradient(0, 0, 0, 0, 0, wide * 0.46);
        dark.addColorStop(0, `rgba(0,0,0,${t.shadow})`);
        dark.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = dark;
        ctx.beginPath();
        ctx.arc(0, 0, wide * 0.46, 0, 7);
        ctx.fill();
        ctx.restore();
      }
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, cx - wide / 2, floor - high, wide, high);
    }
    function fill(x, y, w, h, first, second, down = true) {
      const ground = ctx.createLinearGradient(x, y, down ? x : x + w, y + h);
      ground.addColorStop(0, first);
      ground.addColorStop(1, second);
      ctx.fillStyle = ground;
      ctx.fillRect(x, y, w, h);
    }
    return { ctx, num, text, round, stamp, behind, signs, star, gender, letters, tile, tiles, stand, fill, images };
  }

  // ---- The whole party: all alike, each on a band in its own colour
  const HEAD = 92;
  const BAND = 314;
  const LEAN = 46;
  const partySize = ({ members }) => [WIDTH, HEAD + BAND * members.length];
  function drawParty(p, { party, themeOf }) {
    const { ctx } = p;
    const { members } = party;
    const [, height] = partySize(party);
    const first = themeOf(0);
    // where the band at a place begins: slanting, one this way and the next the other
    const edge = (index, x) => (index === 0 ? HEAD : index >= members.length ? height : HEAD + index * BAND + (index % 2 ? 1 : -1) * (LEAN * x / WIDTH - LEAN / 2));
    const clipped = (from, to, work) => {
      ctx.save();
      ctx.beginPath();
      [[0, from(0)], [WIDTH, from(WIDTH)], [WIDTH, to(WIDTH)], [0, to(0)]].forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.clip();
      work();
      ctx.restore();
    };
    ctx.fillStyle = first.deep;
    ctx.fillRect(0, 0, WIDTH, height);
    p.text("aniilogs.app", WIDTH - 48, 61, { size: 30, weight: 700, color: first.soft, align: "right" });
    const name = p.text(party.name, 48, 62, { size: 42, weight: 900, color: first.text, max: 480 });
    p.text(party.mode, 48 + name.wide + 22, 61, { size: 30, weight: 700, color: first.soft, max: 760 - name.wide });

    members.forEach((a, index) => {
      const t = themeOf(index);
      const onLeft = index % 2 === 1;
      const top = HEAD + index * BAND;
      clipped((x) => edge(index, x), () => height, () => {
        // neighbours in the same colours stay two bands: every second one is a little deeper
        const [one, two] = index % 2 ? [t.ground2, t.ground] : [mix(t.ground2, t.deep, 0.55), mix(t.ground, t.deep, 0.55)];
        p.fill(0, top - LEAN, WIDTH, BAND + LEAN * 2, one, two, false);
        p.behind(a, (onLeft ? 250 : 830) - 245, top + BAND / 2 - 245, 490, t.disc);
      });
    });
    // the figures reach over the band above, never over the one below
    members.forEach((a, index) => clipped(() => 0, (x) => edge(index + 1, x), () => p.stand(a, index % 2 ? 250 : 830,
      HEAD + (index + 1) * BAND + (index === members.length - 1 ? 6 : 26), 440, BAND * (index ? 1.16 : 1.06), themeOf(index))));
    members.forEach((a, index) => {
      const t = themeOf(index);
      const left = index % 2 ? 492 : 48;
      const top = HEAD + index * BAND;
      const title = p.text(a.name, left, top + 98, { size: 78, weight: 900, color: t.text, max: index % 2 ? 480 : 500, tight: -0.03 });
      p.gender(a, left + title.wide + 10, top + 98 - title.size * 0.74, 40, t);
      let at = left + p.signs(a, left, top + 124, 46) + 14;
      at += p.text(a.cp, at, top + 161, { size: 40, weight: 900, color: t.accent }).wide + 20;
      p.text(a.level, at, top + 161, { size: 32, weight: 700, color: t.soft });
      at = left + p.tiles(a.kit, left, top + 200, 70, 11) + 20;
      if (a.star) {
        p.star(a, at + 22, top + 218, 46, t);
        p.text(a.star.stage, at + 52, top + 231, { size: 32, weight: 800, color: t.text });
      }
      p.letters(a, at, top + 272, 31);
    });
  }

  // ---- One build: everything about it, to ask or to answer "how did you build yours?"
  const HERO = 560;
  const BARS = 634;
  const KIT = 1066;
  const buildFoot = (a) => KIT + Math.ceil(a.kit.length / 2) * 104 + 6;
  const buildSize = ({ members }, hero) => [WIDTH, buildFoot(members[hero]) + (members.length > 1 ? 176 : 40)];
  function drawBuild(p, { party, hero, themeOf }) {
    const { ctx } = p;
    const a = party.members[hero];
    const t = themeOf(hero);
    const mates = party.members.filter((_, index) => index !== hero);
    const [, height] = buildSize(party, hero);
    ctx.fillStyle = t.surface;
    ctx.fillRect(0, 0, WIDTH, height);
    p.fill(0, 0, WIDTH, HERO, t.ground2, t.ground);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, WIDTH, HERO);
    ctx.clip();
    p.behind(a, 470, -60, 690, t.disc);
    ctx.restore();
    p.stand(a, 810, HERO + 32, 500, HERO, t, true);

    const title = p.text(a.name, 52, 142, { size: 104, weight: 900, color: t.text, max: 500, min: 62, tight: -0.035 });
    p.gender(a, 60 + title.wide, 142 - title.size * 0.74, 44, t);
    p.text(a.line, 56, 192, { size: 32, weight: 600, color: t.soft, max: 500 });
    p.signs(a, 56, 222, 62);
    p.text(a.cp, 54, 400, { size: 92, weight: 900, color: t.accent, max: 500, tight: -0.02 });
    let at = 56 + p.text(a.level, 56, 474, { size: 44, weight: 800, color: t.text }).wide + 34;
    if (a.star) {
      p.star(a, at + 28, 458, 58, t);
      at += 68 + p.text(a.star.stage, at + 68, 474, { size: 44, weight: 800, color: t.text }).wide + 34;
    }
    p.letters(a, at, 474, 44);

    // The page's own bars: potential 0, what training adds, how far it could go, what comes from outside; below them the others.
    const [left, wide, r] = [496, 352, 11];
    a.bars.forEach((bar, index) => {
      const y = BARS + index * 72;
      p.stamp(p.images.get(bar.picture), 54, y - 30, 36, t.softSurface);
      p.text(bar.label, 104, y, { size: 31, weight: 700, color: t.softSurface, max: 180 });
      p.text(p.num(bar.value), 420, y + 2, { size: 44, weight: 900, color: t.onSurface, align: "right" });
      if (bar.plus > 0) p.text(`+${p.num(bar.plus)}`, 428, y, { size: 25, weight: 800, color: readable(t.plus, [t.surface]), max: 66 });
      const part = (to, color) => { ctx.fillStyle = color; p.round(left, y - 22, Math.max(r * 2, wide * to), 22, r); ctx.fill(); };
      part(1, t.groove);
      if (!Number.isFinite(bar.value)) return;
      part(bar.end, t.room);
      if (bar.plus > 0) part(Math.min(1, Math.max(bar.sum, bar.true + 0.022)), t.more);
      part(bar.true, t.add);
      part(bar.start, t.base);
      ctx.fillStyle = mix(t.surface, t.onSurface, 0.45);
      bar.others.forEach((other) => { ctx.globalAlpha = other > bar.sum ? 0.45 : 1; ctx.fillRect(left + r + (wide - 2 * r) * other, y + 5, 1.6, 8); });
      ctx.globalAlpha = 1;
      p.text(`#${bar.rank} / ${bar.of}`, WIDTH - 54, y, { size: 29, weight: 800, color: bar.rank <= 10 ? readable(t.accent, [t.surface]) : t.softSurface, align: "right", max: 156 });
    });
    ctx.fillStyle = mix(t.surface, t.onSurface, 0.16);
    ctx.fillRect(54, KIT - 28, WIDTH - 108, 2);
    a.kit.forEach((entry, index) => {
      const x = 54 + (index % 2) * 496;
      const y = KIT + Math.floor(index / 2) * 104;
      p.tile(entry, x, y, 84);
      p.text(entry.name, x + 104, y + (entry.item ? 38 : 53), { size: 33, weight: 700, color: t.onSurface, max: 372, min: 27, lines: entry.item ? 1 : 2 });
      if (entry.item) p.text(entry.item.level, x + 104, y + 74, { size: 27, weight: 700, color: readable(entry.item.color, [t.surface]) });
    });
    const foot = buildFoot(a);
    // an odd number of pictures leaves the last place free: the party's name and the site stand there, else beside the name
    if (a.kit.length % 2) {
      p.text(party.name, WIDTH - 54, foot - 72, { size: 33, weight: 900, color: t.onSurface, align: "right", max: 440 });
      p.text("aniilogs.app", WIDTH - 54, foot - 36, { size: 27, weight: 700, color: t.softSurface, align: "right" });
    } else p.text("aniilogs.app", 56, 528, { size: 28, weight: 700, color: t.soft });
    if (!mates.length) return;
    ctx.fillStyle = t.ground;
    ctx.fillRect(0, foot, WIDTH, height - foot);
    const place = (WIDTH - 66) / Math.max(3, mates.length);
    const art = Math.min(124, place * 0.38);
    mates.forEach((mate, index) => {
      const x = 40 + index * place;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, foot - 30, art + 6, height - foot + 30);
      ctx.clip();
      p.stand(mate, x + art / 2, height + 4, art, height - foot + 24, t);
      ctx.restore();
      p.text(mate.name, x + art + 18, foot + 52, { size: 34, weight: 800, color: t.text, max: place - art - 26, min: 21, lines: 2 });
      const shown = [mate.kit.find((entry) => entry.isCore) || mate.kit[0], mate.kit.find((entry) => entry.item)].filter((entry, at_, list) => entry && list.indexOf(entry) === at_);
      p.tiles(shown, x + art + 18, foot + 82, Math.min(62, (place - art - 38) / 2), 12);
    });
  }

  const DESIGNS = Object.freeze({ party: { draw: drawParty, size: partySize }, build: { draw: drawBuild, size: buildSize } });
  const size = ({ design, party, hero }) => DESIGNS[design].size(party, hero);

  async function draw(card) {
    const { design, party, hero, look, family, num } = card;
    const urls = new Set(party.members.flatMap((a) => [a.art, a.big, ...a.signs.map((sign) => sign.picture), ...a.kit.map((entry) => entry.picture), ...a.bars.map((bar) => bar.picture)]));
    const images = new Map(await Promise.all([...urls].map(async (url) => [url, await picture(url)])));
    await Promise.all(party.members.filter((a) => !images.get(a.art)).map(async (a) => images.set(a.head, await picture(a.head))));
    const colours = new Map(party.members.map((a) => [a.id, images.get(a.art) ? coloursOf(images.get(a.art)) : null]));
    const made = party.members.map((a) => tokens(look.of({ elements: a.elements, colours: colours.get(a.id) })));
    const canvas = canvasOf(...size(card));
    DESIGNS[design].draw(pen(canvas.getContext("2d"), images, family, num), { party, hero, themeOf: (index) => made[look.each ? index : 0] });
    return { canvas, colours };
  }
  const toBlob = (canvas) => new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("no picture"))), "image/png"));

  window.AniilogsCardDraw = Object.freeze({ draw, size, toBlob });
})();
