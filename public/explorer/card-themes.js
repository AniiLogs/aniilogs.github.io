// game-audit: n/a colours of the shareable card; no game data
// The team card's themes (card-draw.js draws with them, team-card.js lets one choose). A theme is one line in LOOKS or a
// theme of the site: a few colours to start from. tokens() works out every colour of the card from them, so no drawing code
// names a colour, and moves each text lighter or darker until it is readable on everything it can stand on.
(() => {
  const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
  const hexOf = (list) => `#${list.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("")}`;
  const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const gamma = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  function toLch(hex) {
    const [r, g, b] = rgb(hex).map(linear);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, c = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(a, c), h: Math.atan2(c, a) };
  }
  function raw({ l, c, h }) {
    const a = c * Math.cos(h), b = c * Math.sin(h);
    const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
  }
  // A colour the screen can't show gets less colourful, never another hue.
  function fromLch({ l, c, h }) {
    let chroma = c;
    while (chroma > 0.002 && raw({ l, c: chroma, h }).some((v) => v < -0.0005 || v > 1.0005)) chroma *= 0.94;
    return hexOf(raw({ l, c: chroma, h }).map((v) => gamma(Math.max(0, v))));
  }
  const tone = (hex, l, most = 1, share = 1) => { const o = toLch(hex); return fromLch({ l, c: Math.min(most, o.c * share), h: o.h }); };
  const mix = (a, b, share) => { const [x, y] = [rgb(a), rgb(b)]; return hexOf(x.map((v, i) => v + (y[i] - v) * share)); };
  const light = (hex) => { const [r, g, b] = rgb(hex).map(linear); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const worst = (hex, grounds) => Math.min(...grounds.map((ground) => contrast(hex, ground)));
  // The nearest tone of a colour that is readable on all of these grounds.
  function readable(hex, grounds, least = 4.5) {
    if (worst(hex, grounds) >= least) return hex;
    const o = toLch(hex);
    for (let step = 1; step <= 100; step += 1) {
      for (const l of [o.l + step / 100, o.l - step / 100]) {
        const near = l >= 0 && l <= 1 ? fromLch({ ...o, l }) : null;
        if (near && worst(near, grounds) >= least) return near;
      }
    }
    return worst("#ffffff", grounds) > worst("#000000", grounds) ? "#ffffff" : "#000000";
  }
  // A ground between both worlds can carry neither black nor white text: it goes a little lighter or darker.
  function clear(hex, isLight, least = 7) {
    const o = toLch(hex); let l = o.l;
    while (l > 0.02 && l < 0.99 && contrast(fromLch({ ...o, l }), isLight ? "#101010" : "#ffffff") < least) l += isLight ? 0.01 : -0.01;
    return fromLch({ ...o, l });
  }

  // seed: { look: "vivid" | "dark" | "light", one, two } or { look: "site", site: the colours of theme-shell.js }
  function tokens(seed) {
    const { one, two = one } = seed;
    let t;
    if (seed.look === "site") {
      const s = seed.site, isLight = light(s.background) > 0.3, safe = (hex) => clear(hex, isLight, 5.6);   // a player may have chosen anything
      t = { isLight, ground: safe(s.background), ground2: safe(s.backgroundAlt), deep: safe(isLight ? mix(s.background, s.backgroundAlt, 0.6) : mix(s.background, "#000000", 0.25)), disc: mix(s.backgroundAlt, s.primary, isLight ? 0.4 : 0.3), surface: safe(s.surface), text: s.text, soft: s.muted, accent: s.primary, bar: s.primary };
    } else if (seed.look === "light") {
      t = { isLight: true, ground: tone(one, 0.95, 0.035), ground2: tone(two, 0.88, 0.07), deep: tone(one, 0.91, 0.05), disc: tone(one, 0.82, 0.11), surface: tone(one, 0.985, 0.01), text: tone(one, 0.26, 0.06), soft: tone(one, 0.45, 0.06), accent: tone(one, 0.5, 0.2), bar: tone(one, 0.62, 0.2) };
    } else if (seed.look === "dark") {
      t = { isLight: false, ground: tone(one, 0.22, 0.06), ground2: tone(two, 0.36, 0.11), deep: tone(one, 0.16, 0.045), disc: tone(two, 0.47, 0.14), surface: tone(one, 0.27, 0.06), text: tone(one, 0.97, 0.015), soft: tone(one, 0.82, 0.045), accent: tone(two, 0.82, 0.14), bar: tone(one, 0.68, 0.17) };
    } else {
      const own = toLch(one), isLight = own.l > 0.74, other = toLch(two), turn = (other.h * 180 / Math.PI + 360) % 360;
      // a yellow made dark enough for white text is olive: then the ground keeps to the first colour, the second is behind the figure
      const beside = !isLight && turn > 60 && turn < 120 ? one : two;
      const base = clear(tone(one, isLight ? Math.max(own.l, 0.8) : Math.min(own.l, 0.54), 0.2), isLight, isLight ? 9 : 5.6), at = toLch(base).l;
      t = { isLight, ground: base, ground2: clear(tone(beside, isLight ? Math.min(0.93, at + 0.07) : at + 0.05, 0.17), isLight, isLight ? 9 : 5.2), deep: tone(one, isLight ? at - 0.02 : at - 0.15, 0.17), disc: beside === two ? tone(two, isLight ? 0.95 : at + 0.16, 0.16) : tone(two, 0.74, 0.17), surface: isLight ? tone(one, 0.97, 0.04) : tone(one, at - 0.2, 0.14), text: isLight ? tone(one, 0.2, 0.05) : "#ffffff", soft: isLight ? tone(one, 0.33, 0.07) : tone(one, 0.93, 0.05), accent: isLight ? tone(one, 0.3, 0.1) : tone(two, 0.92, 0.12), bar: isLight ? tone(one, 0.6, 0.16) : tone(one, 0.72, 0.17) };
    }
    const grounds = [t.ground, t.ground2, t.deep];
    const groove = t.isLight ? mix(t.surface, t.text, 0.12) : mix(t.surface, "#000000", 0.45);
    const on = (hex, least = 4.5) => readable(hex, grounds, least);
    return Object.freeze({
      ...t, groove, grounds,
      text: on(t.text, 7), soft: on(t.soft), accent: on(t.accent), plus: on(t.isLight ? "#1c6a3b" : "#9be8b0"), blue: on(t.isLight ? "#1f5f94" : "#8cc6f7"), pink: on(t.isLight ? "#9c2f68" : "#f4b3d4"),
      onSurface: readable(t.text, [t.surface], 7), softSurface: readable(t.soft, [t.surface]), line: mix(t.ground, t.text, 0.2),
      // the stat bar: what it has with potential 0, what training adds, how far training could go, what comes from outside
      base: t.bar, add: mix(t.bar, t.isLight ? t.surface : "#ffffff", 0.45), room: mix(groove, t.bar, 0.34), more: mix(t.bar, t.isLight ? t.text : "#000000", t.isLight ? 0.5 : 0.34),
      shadow: t.isLight ? 0.2 : 0.42, glyph: t.isLight ? t.text : "#ffffff",
    });
  }

  // The colours an Aniimo is made of, from its own picture: the strongest one, another hue beside it, and how light it is.
  function coloursOf(image) {
    const canvas = document.createElement("canvas"); canvas.width = 60; canvas.height = Math.max(1, Math.round(60 * image.height / image.width));
    const ctx = canvas.getContext("2d", { willReadFrequently: true }); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height), bins = new Map(); let sum = 0, count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;
      const o = toLch(hexOf([data[i] / 255, data[i + 1] / 255, data[i + 2] / 255])); sum += o.l; count += 1;
      if (o.c < 0.03) continue;
      const key = Math.round(o.h / (Math.PI / 9)), bin = bins.get(key) || { weight: 0, l: 0, c: 0, x: 0, y: 0 }, w = o.c * (o.l > 0.2 ? 1 : 0.3);
      bin.weight += w; bin.l += o.l * w; bin.c += o.c * w; bin.x += Math.cos(o.h) * w; bin.y += Math.sin(o.h) * w; bins.set(key, bin);
    }
    const found = [...bins.values()].sort((a, b) => b.weight - a.weight).map((b) => ({ l: b.l / b.weight, c: Math.max(0.09, b.c / b.weight), h: Math.atan2(b.y, b.x) }));
    const one = found[0] || { l: 0.6, c: 0.02, h: 4.4 }, apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const two = found.slice(1).find((o) => apart(o.h, one.h) > 0.6) || one;
    return { one: fromLch(one), two: fromLch(two), light: count ? sum / count : 0.5 };
  }

  // Adding a theme is adding a line. of(aniimo) gives the start; each: every Aniimo of the party has its own.
  // aniimo: { elements: [{ color }], colours } (colours: what coloursOf found in its picture)
  const LOOKS = Object.freeze([
    { id: "element", group: "aniimo", each: true, of: (a) => ({ look: "vivid", one: a.elements[0]?.color || "#6b7a80", two: (a.elements[1] || a.elements[0])?.color || "#6b7a80" }) },
    { id: "own", group: "aniimo", each: true, of: (a) => (a.colours ? { look: a.colours.light > 0.62 ? "dark" : "light", one: a.colours.one, two: a.colours.two } : LOOKS[0].of(a)) },
    { id: "paper", group: "made", of: () => ({ look: "light", one: "#8a7a5c", two: "#b8a888" }) },
    { id: "peach", group: "made", of: () => ({ look: "light", one: "#e5674f", two: "#f2a95c" }) },
    { id: "ink", group: "made", of: () => ({ look: "dark", one: "#77777c", two: "#8d8d94" }) },
    { id: "aurora", group: "made", of: () => ({ look: "dark", one: "#3b56c4", two: "#21b39a" }) },
  ]);
  // A theme of the site (theme-shell.js), one a player made there too.
  const siteLook = (id, site) => ({ id, group: "site", of: () => ({ look: "site", site }) });

  window.AniilogsCardThemes = Object.freeze({ LOOKS, siteLook, tokens, coloursOf, contrast, readable, mix });
})();
