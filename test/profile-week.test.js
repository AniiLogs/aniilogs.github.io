// The profile's "Week of Nov 18 – 23": the month once, where the language writes it so, inside each language's sentence.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../public/profile.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const code = source.slice(source.indexOf("const shortDate"), source.indexOf("// the days alone"));
const at = (month, day) => Date.UTC(2026, month - 1, day, 12) / 1000;
function week(language, start, end) {
  const context = { window: { AniipediaI18n: { intlLocale: language } } };
  vm.runInNewContext(`${code}\nthis.days = weekDays; this.of = weekOf;`, context);
  const text = JSON.parse(readFileSync(new URL(`../public/i18n/${language}/home.json`, import.meta.url), "utf8"))["home.week_of_start_end"];
  const days = context.days({ start, end });
  return { days: [...days], sentence: text.replace("{start}", days[0]).replace("{end}", days[1]), english: context.of({ start, end }) };
}

test("a week within one month names it once, in every language's own order", () => {
  const start = at(11, 18);
  const end = at(11, 23);
  assert.equal(week("en", start, end).english, "Week of Nov 18 – 23");
  assert.equal(week("de-DE", start, end).sentence, "Woche vom 18. – 23. Nov.");
  assert.equal(week("es-ES", start, end).sentence, "Semana del 18 al 23 nov");
  assert.equal(week("fr-FR", start, end).sentence, "Semaine du 18 au 23 nov.");
  assert.deepEqual(week("ko", start, end).days, ["11월 18일", "23일"]);
  assert.deepEqual(week("ja", start, end).days, ["11月18日", "11月23日"]);      // no short range of its own
});

test("a week across two months names both; one without an end its first day", () => {
  assert.equal(week("en", at(11, 30), at(12, 5)).english, "Week of Nov 30 – Dec 5");
  assert.deepEqual(week("de-DE", at(11, 30), at(12, 5)).days, ["30. Nov.", "5. Dez."]);
  assert.equal(week("en", at(11, 18), null).english, "Week of Nov 18");
});
