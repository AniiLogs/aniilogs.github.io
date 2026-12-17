// View Model share links: an Aniimo's page that opens straight into its 3D model, set the way the sharer had it.
//   /explorer/?aniimo=<form id>&model=1&look=<look>&gender=<gender>&motion=<animation>
// ?aniimo= stays the page's own address; the rest are separate parameters (never a "/", which would break the id).
// They carry only what the 3D viewer already takes from the site: the look of its choice=<form id>:<look> (an
// appearance such as style-03 or common-umbral, or an outfit o<colour>-<wings>-<headwear>-<body>[-f]) and the gender
// and animation of its {type: "control"} message. Anything else in the address is ignored; a value that isn't of
// that shape is dropped. app.js reads the address on load and on Back/Forward and rewrites it as the model changes.
(() => {
  "use strict";

  const PAGE_PATH = "/explorer/";
  const KEYS = Object.freeze(["model", "look", "gender", "motion"]);
  // Shapes, not lists: the viewer's own menus decide what a form has, and one it lacks falls back to its default.
  const LOOK = /^[a-z0-9]+(?:-[a-z0-9]+){0,7}$/u;
  const VIEWER_VALUE = /^[A-Za-z0-9_.:-]{1,64}$/u;
  const OUTFIT = /^o(\d{1,6})-(\d{1,6})-(\d{1,6})-(\d{1,6})(-f)?$/u;

  const clean = (value, shape) => {
    const text = String(value ?? "").trim();
    return shape.test(text) ? text : "";
  };

  // What a page address asks of View Model: { open, look, gender, motion } ("" for anything not asked or not valid).
  function parse(search) {
    const params = search instanceof URLSearchParams ? search : new URLSearchParams(String(search ?? ""));
    return {
      open: params.get("model") === "1",
      look: clean(params.get("look"), LOOK),
      gender: clean(params.get("gender"), VIEWER_VALUE),
      motion: clean(params.get("motion"), VIEWER_VALUE),
    };
  }

  // An outfit look (Irisalis, Tempestra) as its slots: { colour, wings, headwear, body, sparkling }, else null.
  function outfit(look) {
    const match = OUTFIT.exec(String(look ?? ""));
    if (!match) return null;
    const [colour, wings, headwear, body] = match.slice(1, 5).map(Number);
    return { colour, wings, headwear, body, sparkling: Boolean(match[5]) };
  }

  const isUmbral = (look) => /(?:^|-)umbral$/u.test(String(look ?? ""));

  // Puts View Model's state in an address (a URL), in place: open sets model=1 and what's known; closed drops them.
  // The page's other parameters stay. Closing keeps a gender the address had without model=1 (the artwork's own).
  function apply(url, { open = false, look = "", gender = "", motion = "" } = {}) {
    const hadModel = url.searchParams.get("model") === "1";
    for (const key of KEYS) {
      if (key !== "gender" || open || hadModel) url.searchParams.delete(key);
    }
    if (!open) return url;
    url.searchParams.set("model", "1");
    const values = { look: clean(look, LOOK), gender: clean(gender, VIEWER_VALUE), motion: clean(motion, VIEWER_VALUE) };
    for (const [key, value] of Object.entries(values)) if (value) url.searchParams.set(key, value);
    return url;
  }

  // The link to share: the Aniimo's page on this site, opening View Model as it is now.
  function build(origin, formId, settings = {}) {
    const id = String(formId ?? "").trim();
    if (!/^\d+$/u.test(id)) return "";
    const url = new URL(PAGE_PATH, origin);
    url.searchParams.set("aniimo", id);
    return apply(url, { ...settings, open: true }).href;
  }

  const api = Object.freeze({ parse, build, apply, outfit, isUmbral, KEYS });
  if (typeof window !== "undefined") window.AniilogsViewModelLink = api;
})();
