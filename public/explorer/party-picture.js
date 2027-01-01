// Battle Parties from a picture of the game: finds the cards of the game's party list in a screenshot and says which
// Aniimo, in which form, each of a card's four portraits shows. All of it happens on this device: the picture is never
// sent anywhere. The heads it compares with come as one sheet (data/party_forms.json, assets/party-heads/forms-*.webp).
// window.AniilogsPartyPicture: core (pure, on pixel arrays: the tests run it) and, in a browser, read(file, url).
(() => {
  "use strict";

  // A card as the game draws it, in shares of its own width: the list grows with the game's window, a card's parts
  // with it. Its height, the first portrait's middle, one portrait to the next, and half a portrait's hexagon.
  const CARD = Object.freeze({ high: 0.448, first: 0.1498, step: 0.2331, middle: 0.2552, halfWide: 0.0902, halfHigh: 0.0975 });
  const NAME = Object.freeze({ left: 0.146, top: 0.012, wide: 0.82, high: 0.104 });   // where a card has its party's name
  const SLOTS = 4;
  // A card's colour and that of the chosen one: red, green, blue, and how far a pixel may be off.
  const LOOKS = Object.freeze([[219, 224, 234, 7], [233, 238, 250, 4]]);
  const OFF = 0.025;        // how far a card's height may be from its share
  const SMALLEST = 120;     // px a card is wide at least: below, its portraits can't be told apart
  const LONGEST = 1920;     // a bigger picture is made this long first; a card of a 4K screenshot keeps 360 px
  const N = 32;             // a portrait is compared on N x N points over the hexagon
  const DRAWN = 1.6;        // how many hexagons wide the game draws a head behind it
  const CANDIDATES = 8;     // this many heads are fitted closely
  const SURE = 0.85;        // a portrait counts from this likeness on …
  const AHEAD = 0.03;       // … when the next form is this far behind
  const MAYBE = [[0.8, 0], [0.65, 0.15]];   // a guess to be looked at: so alike and so far ahead; else nobody is named

  const PLAIN = 9;          // a place whose colours differ by less than this from their mean shows nobody

  // The points of the N x N that lie inside the hexagon, a little away from its rim.
  const INSIDE = [];
  for (let y = 0; y < N; y += 1) {
    for (let x = 0; x < N; x += 1) {
      const u = Math.abs((x + 0.5) / N * 2 - 1);
      const v = Math.abs((y + 0.5) / N * 2 - 1);
      if (u <= 0.9 && v + u * 0.5 <= 0.9) INSIDE.push(y * N + x);
    }
  }

  // Every connected area of one colour that could be a card: { x, y, w, h, whole, colour }.
  function areas({ data, width, height }, [red, green, blue, off]) {
    const total = width * height;
    const open = new Uint8Array(total);
    for (let i = 0, p = 0; i < total; i += 1, p += 4) {
      if (Math.abs(data[p] - red) <= off && Math.abs(data[p + 1] - green) <= off && Math.abs(data[p + 2] - blue) <= off) open[i] = 1;
    }
    const out = [];
    const next = [];
    for (let from = 0; from < total; from += 1) {
      if (!open[from]) continue;
      let left = width, right = 0, top = height, bottom = 0, count = 0;
      open[from] = 0;
      next.push(from);
      while (next.length) {
        const at = next.pop();
        const x = at % width;
        const y = (at - x) / width;
        count += 1;
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        if (x > 0 && open[at - 1]) { open[at - 1] = 0; next.push(at - 1); }
        if (x < width - 1 && open[at + 1]) { open[at + 1] = 0; next.push(at + 1); }
        if (y > 0 && open[at - width]) { open[at - width] = 0; next.push(at - width); }
        if (y < height - 1 && open[at + width]) { open[at + width] = 0; next.push(at + width); }
      }
      const w = right - left + 1;
      const h = bottom - top + 1;
      if (w >= SMALLEST && count >= w * h * 0.4) out.push({ x: left, y: top, w, h, whole: Math.abs(h / w - CARD.high) <= OFF, colour: [red, green, blue] });
    }
    return out;
  }

  // The colours a picture has most of, for one whose colours were changed (night light, HDR, a photo filter).
  function commonColours({ data }, most = 14) {
    const bins = new Map();
    for (let p = 0; p < data.length; p += 28) {   // every seventh pixel
      const key = (data[p] >> 3) << 10 | (data[p + 1] >> 3) << 5 | data[p + 2] >> 3;
      const bin = bins.get(key) || [0, 0, 0, 0];
      bin[0] += data[p]; bin[1] += data[p + 1]; bin[2] += data[p + 2]; bin[3] += 1;
      bins.set(key, bin);
    }
    return [...bins.values()].sort((a, b) => b[3] - a[3]).slice(0, most)
      .flatMap(([red, green, blue, count]) => [7, 4].map((off) => [Math.round(red / count), Math.round(green / count), Math.round(blue / count), off]));
  }

  // Whether two areas are about the same place.
  const over = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > a.w / 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > a.h / 2;

  // The list's cards from top to bottom: { whole: [card], cut: how many more are only partly in the picture }.
  function cards(image) {
    let found = LOOKS.flatMap((look) => areas(image, look));
    if (!found.some(({ whole }) => whole)) {   // every card once, whichever of the colours found it
      found = commonColours(image).flatMap((look) => areas(image, look))
        .filter((card, index, all) => !card.whole || !all.slice(0, index).some((other) => other.whole && over(card, other)));
    }
    const whole = found.filter((card) => card.whole).sort((a, b) => a.y - b.y || a.x - b.x);
    const like = (card) => whole.some((other) => Math.abs(other.w - card.w) <= other.w * 0.03 && Math.abs(other.x - card.x) <= other.w * 0.03);
    return { whole, cut: found.filter((card) => !card.whole && card.h < card.w * CARD.high && like(card)).length };
  }

  // A part of a picture brought to N x N points: red, green, blue as they are, and how solid it is there (0 to 1).
  function points({ data, width, height }, left, top, wide, high) {
    const out = new Float32Array(N * N * 4);
    const stepX = wide / N;
    const stepY = high / N;
    const across = Math.max(1, Math.ceil(stepX));
    const down = Math.max(1, Math.ceil(stepY));
    for (let j = 0; j < N; j += 1) {
      for (let i = 0; i < N; i += 1) {
        let red = 0, green = 0, blue = 0, solid = 0;
        for (let q = 0; q < down; q += 1) {
          const y = top + (j + (q + 0.5) / down) * stepY - 0.5;
          const y0 = Math.floor(y);
          for (let p = 0; p < across; p += 1) {
            const x = left + (i + (p + 0.5) / across) * stepX - 0.5;
            const x0 = Math.floor(x);
            for (let corner = 0; corner < 4; corner += 1) {
              const cx = x0 + (corner & 1);
              const cy = y0 + (corner >> 1);
              if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue;
              const at = (cy * width + cx) * 4;
              const share = (corner & 1 ? x - x0 : 1 - x + x0) * (corner >> 1 ? y - y0 : 1 - y + y0) * data[at + 3] / 255;
              red += data[at] * share;
              green += data[at + 1] * share;
              blue += data[at + 2] * share;
              solid += share;
            }
          }
        }
        const to = (j * N + i) * 4;
        if (solid > 0) {
          out[to] = red / solid;
          out[to + 1] = green / solid;
          out[to + 2] = blue / solid;
        }
        out[to + 3] = solid / (across * down);
      }
    }
    return out;
  }

  // How alike a portrait and a head are where the head is solid: 1 is the same picture. Taken with its three colours
  // together, which tells two forms of one shape apart, and with each colour by itself, which goes by the shape alone;
  // the lower one counts. An empty place has a colour, but no shape.
  function likeness(portrait, head) {
    const sums = [[0, 0], [0, 0], [0, 0]];
    let n = 0, aa = 0, bb = 0, ab = 0;
    for (const point of INSIDE) {
      const at = point * 4;
      if (head[at + 3] < 0.8) continue;
      n += 1;
      for (let c = 0; c < 3; c += 1) {
        const p = portrait[at + c];
        const q = head[at + c];
        sums[c][0] += p; sums[c][1] += q; aa += p * p; bb += q * q; ab += p * q;
      }
    }
    if (n < INSIDE.length * 0.3) return -1;   // too little of a head to go by
    const alike = (both, one, other) => both / (Math.sqrt(Math.max(0, one * other)) + 1e-6);
    const [a, b] = [0, 1].map((side) => sums[0][side] + sums[1][side] + sums[2][side]);
    let shape = ab, one = aa, other = bb;
    for (const [p, q] of sums) { shape -= p * q / n; one -= p * p / n; other -= q * q / n; }
    if (one < n * 3 * PLAIN * PLAIN) return -1;
    return Math.min(alike(ab - a * b / n / 3, aa - a * a / n / 3, bb - b * b / n / 3), alike(shape, one, other));
  }

  // The part of a head that the hexagon shows, the head drawn `drawn` hexagons wide and off by dx, dy of one.
  function shown(head, drawn, dx, dy) {
    const wide = head.width / drawn;
    const high = wide * CARD.halfHigh / CARD.halfWide;
    return points(head, head.width / 2 - dx * wide - wide / 2, head.height / 2 - dy * wide - high / 2, wide, high);
  }

  // One portrait of a card. Where the picture's colours were changed, the card's own colour says how: it is undone.
  function portrait(image, card, slot) {
    const out = points(image, card.x + card.w * (CARD.first + CARD.step * slot - CARD.halfWide),
      card.y + card.w * (CARD.middle - CARD.halfHigh), card.w * CARD.halfWide * 2, card.w * CARD.halfHigh * 2);
    const undo = card.colour.map((value, c) => LOOKS[0][c] / Math.max(1, value));
    for (let at = 0; at < out.length; at += 4) for (let c = 0; c < 3; c += 1) out[at + c] *= undo[c];
    return out;
  }

  // The forms a portrait looks like, best first: [{ form, score }]. heads: [{ form, width, height, data }]; two heads
  // of one form (it looks different as a female) count as one. A quick look at all of them, a close one at a few.
  function ranking(seen, heads, most = 6) {
    const quick = heads.map((head) => {
      head.shown ||= shown(head, DRAWN, 0, 0);
      return { head, score: likeness(seen, head.shown) };
    }).sort((left, right) => right.score - left.score).slice(0, CANDIDATES);
    const best = new Map();
    for (const { head, score } of quick) {
      let top = score;
      let size = DRAWN;
      for (const drawn of [DRAWN - 0.05, DRAWN + 0.05]) {
        const now = likeness(seen, shown(head, drawn, 0, 0));
        if (now > top) [top, size] = [now, drawn];
      }
      for (const dx of [-0.03, 0, 0.03]) {
        for (const dy of [-0.03, 0, 0.03]) if (dx || dy) top = Math.max(top, likeness(seen, shown(head, size, dx, dy)));
      }
      if (top > (best.get(head.form) ?? -2)) best.set(head.form, top);
    }
    return [...best].map(([form, score]) => ({ form, score })).sort((left, right) => right.score - left.score).slice(0, most);
  }

  // One place of a party: the form it shows ("" for none we know), whether that is certain, and what else it could be.
  function place(seen, heads) {
    const ranked = ranking(seen, heads);
    const [first, second] = ranked;
    const ahead = first ? first.score - (second?.score ?? 0) : 0;
    const known = Boolean(first) && MAYBE.some(([score, lead]) => first.score >= score && ahead >= lead);
    return { form: known ? first.form : "", sure: known && first.score >= SURE && ahead >= AHEAD,
      score: first?.score ?? 0, others: (known ? ranked.slice(1) : ranked).map(({ form }) => form) };
  }

  // A card with no Aniimo in it that we are sure of isn't a party.
  const isParty = (places) => places.some(({ sure }) => sure);

  const core = Object.freeze({ CARD, NAME, SLOTS, N, cards, areas, points, portrait, shown, likeness, ranking, place, isParty });

  // ---- In a browser -------------------------------------------------------------------------------

  function pixels(source, width, height, from = [0, 0, source.width, source.height]) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.imageSmoothingQuality = "high";
    context.drawImage(source, ...from, 0, 0, width, height);
    return { canvas, image: context.getImageData(0, 0, width, height) };
  }

  // The sheet is asked for once, when the first picture comes.
  let sheet = null;
  function loadHeads(url) {
    sheet ||= (async () => {
      const get = async (path) => {
        const answer = await fetch(url(path));
        if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
        return answer;
      };
      const { file, size, cols, forms } = await (await get("data/party_forms.json")).json();
      const picture = await createImageBitmap(await (await get(file)).blob());
      const { image } = pixels(picture, picture.width, picture.height);
      return forms.map((form, index) => {
        const data = new Uint8ClampedArray(size * size * 4);
        const left = (index % cols) * size;
        const top = Math.floor(index / cols) * size;
        for (let y = 0; y < size; y += 1) {
          const at = ((top + y) * image.width + left) * 4;
          data.set(image.data.subarray(at, at + size * 4), y * size * 4);
        }
        return { form, width: size, height: size, data };
      });
    })();
    sheet.catch(() => { sheet = null; });   // the next picture tries again
    return sheet;
  }

  const breath = () => new Promise((done) => { setTimeout(done, 0); });

  // What a picture shows: { parties: [{ name: a small picture of the party's name, places }], cut }. Fails when the
  // file is no picture ("picture") or the heads can't be loaded ("heads"). url(path): where the site's content is.
  async function read(file, url) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error("picture");
    }
    const scale = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height));
    const { image } = pixels(bitmap, Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    const { whole, cut } = cards(image);
    if (!whole.length) return { parties: [], cut };
    let heads;
    try {
      heads = await loadHeads(url);
    } catch {
      throw new Error("heads");
    }
    const parties = [];
    for (const card of whole) {
      const places = [];
      for (let slot = 0; slot < SLOTS; slot += 1) {
        await breath();   // the page goes on in between
        places.push(place(portrait(image, card, slot), heads));
      }
      if (!isParty(places)) continue;
      const wide = card.w / scale;
      const from = [card.x / scale + NAME.left * wide, card.y / scale + NAME.top * wide, NAME.wide * wide, NAME.high * wide];
      const high = 44;
      parties.push({ places, name: pixels(bitmap, Math.round(high * NAME.wide / NAME.high), high, from).canvas.toDataURL("image/png") });
    }
    bitmap.close?.();
    return { parties, cut };
  }

  const api = Object.freeze({ core, read });
  if (typeof window !== "undefined") window.AniilogsPartyPicture = api;
})();
