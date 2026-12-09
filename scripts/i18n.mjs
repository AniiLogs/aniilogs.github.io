// The site's translations (public/i18n/<language>/<area>.json; docs/i18n.md says how they work).
//   node scripts/i18n.mjs                 checks them (test/i18n.test.js runs this): every English id in every
//                                         language, the same {placeholders} and the same tags, nothing empty, plural
//                                         forms that parse, and localization.js's CATALOGUE_VERSION up to date
//   node scripts/i18n.mjs --write         writes CATALOGUE_VERSION (the catalogues' hash) into localization.js
//   node scripts/i18n.mjs --missing <language> [area]   lists the ids a language still lacks, with their English
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const I18N = join(ROOT, "public", "i18n");
const ENGINE = join(ROOT, "public", "explorer", "localization.js");
export const LANGUAGES = ["en", "de-DE", "es-ES", "fr-FR", "id-ID", "zh-CN", "zh-TW", "ja", "ko", "pt-PT", "ru-RU", "th-TH", "vi-VN"];
const ID = /^[a-z0-9-]+(?:\.[a-z0-9_-]+)+$/u;

export function areas() {
  return readdirSync(join(I18N, "en")).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5)).sort();
}

export function catalogue(language, area) {
  const file = join(I18N, language, `${area}.json`);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

// the variables a message uses: {name}, and {name, plural, ...}; the tags it holds
export function shape(message) {
  const names = new Set();
  const text = String(message);
  for (const match of text.matchAll(/\{\s*([A-Za-z_]\w*)\s*(?:,\s*plural\s*,|\})/gu)) names.add(match[1]);
  const tags = [...text.matchAll(/<([a-z][\w-]*)\b[^>]*>/giu)].map((match) => match[1].toLowerCase()).sort();
  return { names: [...names].sort(), tags };
}

// a plural block's forms must close and have "other"
export function pluralProblems(message) {
  const problems = [];
  const text = String(message);
  let depth = 0;
  for (const char of text) {
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    if (depth < 0) { problems.push("a } without its {"); break; }
  }
  if (depth > 0) problems.push("a { without its }");
  for (const match of text.matchAll(/\{\s*([A-Za-z_]\w*)\s*,\s*plural\s*,([^]*)/gu)) {
    if (!/\bother\s*\{/u.test(match[2])) problems.push(`plural ${match[1]} has no "other" form`);
  }
  return problems;
}

export function version() {
  const hash = createHash("sha256");
  for (const language of LANGUAGES) {
    const folder = join(I18N, language);
    if (!existsSync(folder)) continue;
    for (const name of readdirSync(folder).filter((file) => file.endsWith(".json")).sort()) {
      hash.update(`${language}/${name}\0${readFileSync(join(folder, name), "utf8").replace(/\r\n/gu, "\n")}\0`);
    }
  }
  return hash.digest("hex").slice(0, 12);
}

export function problems() {
  const found = [];
  for (const area of areas()) {
    const english = catalogue("en", area);
    for (const [id, text] of Object.entries(english)) {
      if (!ID.test(id) || !id.startsWith(`${area}.`)) found.push(`en/${area}.json: id ${id} must be "${area}." + lowercase words`);
      if (typeof text !== "string" || !text.trim()) found.push(`en/${area}.json: ${id} is empty`);
      for (const problem of pluralProblems(text)) found.push(`en/${area}.json: ${id}: ${problem}`);
    }
    for (const language of LANGUAGES.slice(1)) {
      const localized = catalogue(language, area);
      if (!localized) { found.push(`${language}/${area}.json is missing`); continue; }
      for (const [id, text] of Object.entries(english)) {
        const value = localized[id];
        if (typeof value !== "string" || !value.trim()) { found.push(`${language}/${area}.json: ${id} is missing (${JSON.stringify(text).slice(0, 80)})`); continue; }
        const want = shape(text);
        const have = shape(value);
        if (want.names.join() !== have.names.join()) found.push(`${language}/${area}.json: ${id} has {${have.names.join("} {")}}, the English {${want.names.join("} {")}}`);
        if (want.tags.join() !== have.tags.join()) found.push(`${language}/${area}.json: ${id} has tags <${have.tags.join("> <")}>, the English <${want.tags.join("> <")}>`);
        for (const problem of pluralProblems(value)) found.push(`${language}/${area}.json: ${id}: ${problem}`);
      }
      for (const id of Object.keys(localized)) if (!Object.hasOwn(english, id)) found.push(`${language}/${area}.json: ${id} isn't in the English`);
    }
  }
  const engine = readFileSync(ENGINE, "utf8");
  const written = engine.match(/const CATALOGUE_VERSION = "([0-9a-f]+)";/u)?.[1];
  if (written !== version()) found.push(`localization.js CATALOGUE_VERSION is ${written}, the catalogues are ${version()}: run node scripts/i18n.mjs --write (and give localization.js a new ?v= tag)`);
  // every area a page asks for exists
  const pages = [];
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { if (entry.name !== "i18n") walk(path); } else if (entry.name.endsWith(".html")) pages.push(path);
  });
  walk(join(ROOT, "public"));
  const known = new Set(areas());
  for (const page of pages) {
    const named = readFileSync(page, "utf8").match(/data-i18n-areas="([^"]*)"/u)?.[1] || "";
    for (const area of named.split(/\s+/u).filter(Boolean)) if (!known.has(area)) found.push(`${page}: area ${area} has no public/i18n/en/${area}.json`);
  }
  return found;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === "--write") {
    const engine = readFileSync(ENGINE, "utf8");
    writeFileSync(ENGINE, engine.replace(/const CATALOGUE_VERSION = "[0-9a-f]*";/u, `const CATALOGUE_VERSION = "${version()}";`));
    console.log(`CATALOGUE_VERSION = ${version()}`);
  } else if (args[0] === "--missing") {
    const [, language, only] = args;
    for (const area of areas().filter((name) => !only || name === only)) {
      const localized = catalogue(language, area) || {};
      for (const [id, text] of Object.entries(catalogue("en", area))) if (!localized[id]) console.log(`${id}\t${text}`);
    }
  } else {
    const found = problems();
    if (found.length) {
      console.error(found.slice(0, 200).join("\n"));
      if (found.length > 200) console.error(`... and ${found.length - 200} more`);
      process.exit(1);
    }
    console.log(`${areas().length} areas, ${LANGUAGES.length} languages: complete`);
  }
}
