// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyFilters, recoveryOptions, removeWord, searchCompanies, searchWords } from "../app/company.ts";

const company = (name, countries, cities = [], extra = {}) => ({
  name, career_url: `https://${name.toLowerCase().replace(/\W/g, "")}.example/careers`, verification: "reviewed",
  countries, locations: countries.map((country) => ({ country, cities: country === "India" ? cities : [] })),
  featured: false, ...extra,
});

const catalog = [
  company("Acme Software", ["India"], ["Bengaluru"], { sector: "Software", programs: [{ stage: "internship", url: "https://acme.example/interns" }] }),
  company("Beta Labs", ["India"], ["Pune"], { sector: "Software" }),
  company("Gamma Bank", ["India", "United States"], ["Mumbai"], { sector: "Finance" }),
  company("Delta Software", [], [], { sector: "Software" }),
  company("Epsilon Software", ["Germany"], [], { sector: "Software" }),
];
const filters = (changes) => ({ ...emptyFilters, ...changes });

test("query words are deduplicated and removable one at a time", () => {
  assert.deepEqual(searchWords("  Software internship software Bengaluru "), ["software", "internship", "bengaluru"]);
  assert.equal(removeWord("Software internship Bengaluru", "internship"), "Software Bengaluru");
});

test("unknown-location companies stay out of confirmed country results", () => {
  const result = searchCompanies(catalog, filters({ country: "India", query: "software" }));
  assert.deepEqual(result.confirmed.map((c) => c.name), ["Acme Software", "Beta Labs"]);
  assert.deepEqual(result.unknownLocation.map((c) => c.name), ["Delta Software"]);
});

test("unknown locations are not offered for a city filter or without a country", () => {
  const city = JSON.stringify(["India", "Bengaluru"]);
  assert.deepEqual(searchCompanies(catalog, filters({ country: "India", city, query: "software" })).unknownLocation, []);
  assert.deepEqual(searchCompanies(catalog, filters({ query: "software" })).unknownLocation, []);
});

test("a student query is not defeated by role words or spelling", async () => {
  const { planQuery } = await import("../app/company.ts");
  // "internship" describes a role, so it is reported, not required of the company record.
  const student = filters({ country: "India", query: "software internship Bangalore jobs" });
  assert.deepEqual(searchCompanies(catalog, student).confirmed.map((c) => c.name), ["Acme Software"]);
  const plan = planQuery(student.query);
  assert.deepEqual(plan.roles, [{ word: "internship", stage: "internship" }]);
  assert.deepEqual(plan.ignored, ["jobs"]);
  // "tech" reaches the directory’s own industry label.
  const tech = [company("Zeta", ["India"], [], { sector: "Technology" })];
  assert.equal(searchCompanies(tech, filters({ query: "tech" })).confirmed.length, 1);
});

test("a query that matches nothing gets per-word recovery that keeps the country", () => {
  const narrow = filters({ country: "India", query: "software bengaluru mumbai" });
  assert.equal(searchCompanies(catalog, narrow).confirmed.length, 0);
  const options = recoveryOptions(catalog, narrow);
  assert.equal(options.find((o) => o.kind === "word" && o.word === "mumbai").count, 1); // Acme
  assert.equal(options.find((o) => o.kind === "keep-country").count, 3); // never Germany or unknown
  // Role words never appear as removal suggestions: removing them changes nothing.
  const withRole = recoveryOptions(catalog, filters({ country: "India", query: "internship bengaluru mumbai" }));
  assert.ok(withRole.every((o) => !("word" in o) || o.word !== "internship"));
});

test("restrictive filters can be cleared individually and only useful options are offered", () => {
  const narrow = filters({ country: "India", sector: "Finance", stage: "internship" });
  const options = recoveryOptions(catalog, narrow);
  assert.deepEqual(options.find((o) => o.filter === "sector").count, 1);
  assert.deepEqual(options.find((o) => o.filter === "stage").count, 1);
  assert.ok(options.every((o) => o.count > 0));
  assert.deepEqual(recoveryOptions(catalog, filters({ country: "India" })), []);
});

test("when dropping one word still finds nothing, single-word searches are offered", () => {
  // Every pair of these words matches no company, so only single words can recover.
  const options = recoveryOptions(catalog, filters({ country: "India", query: "finance pune bengaluru" }));
  const onlyWords = options.filter((option) => option.kind === "only-word").map((option) => option.word);
  assert.deepEqual(onlyWords.sort(), ["bengaluru", "finance", "pune"]);
  assert.ok(options.every((option) => option.count > 0));
});

test("facet counts give the result count each option would produce", async () => {
  const { facetCounts } = await import("../app/company.ts");
  const current = filters({ country: "India", sector: "Software" });
  const counts = facetCounts(catalog, current);
  // Sector counts keep the India filter: Software 2 (Acme, Beta), Finance 1 (Gamma).
  assert.equal(counts.sector.get("Software"), 2);
  assert.equal(counts.sector.get("Finance"), 1);
  // Country counts keep the Software filter but ignore the current country.
  assert.equal(counts.country.get("India"), 2);
  assert.equal(counts.country.get("Germany"), 1);
  assert.equal(counts.country.get("United States"), undefined);
  // Every count matches what selecting that option really returns.
  for (const [sector, n] of counts.sector) {
    assert.equal(searchCompanies(catalog, { ...current, sector }).confirmed.length, n);
  }
  assert.equal(counts.stage.get("internship"), 1);
});

test("filters round-trip through the URL with a readable city", async () => {
  const { filtersFromParams, filtersToParams, cityKey } = await import("../app/company.ts");
  const chosen = filters({ query: "software", country: "India", city: cityKey("India", "Bengaluru"), stage: "internship", featuredOnly: true });
  const params = filtersToParams(chosen);
  assert.equal(params.toString(), "q=software&country=India&city=Bengaluru&stage=internship&major=1");
  assert.deepEqual(filtersFromParams(params), chosen);
  // A city without its country is ignored rather than guessed.
  assert.equal(filtersFromParams(new URLSearchParams("city=Bengaluru")).city, "");
});
