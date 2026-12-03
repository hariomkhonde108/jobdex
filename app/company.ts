export type CareerProgram = { stage: string; url: string };
export type Location = { country: string; cities: string[] };

export type Company = {
  name: string;
  career_url: string;
  verification: string;
  countries: string[];
  locations: Location[];
  featured: boolean;
  aliases?: string[];
  sector?: string;
  backers?: string[];
  campus?: boolean;
  programs?: CareerProgram[];
};

export function companyKey(name: string): string {
  return name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function matchesLocation(company: Company, country: string, city: string): boolean {
  if (country && !company.countries.includes(country)) return false;
  if (!city) return true;
  return company.locations.some((location) =>
    (!country || location.country === country)
    && location.cities.some((name) => city === cityKey(location.country, name))
  );
}

export function cityKey(country: string, city: string): string {
  return JSON.stringify([country, city]);
}

/** Filters other than the free-text query and the selected country. */
export type RestrictiveFilter = "city" | "sector" | "backer" | "stage" | "verification" | "featuredOnly" | "savedOnly";

export type SearchFilters = {
  query: string;
  country: string;
  city: string;
  sector: string;
  backer: string;
  stage: string;
  verification: string;
  featuredOnly: boolean;
  savedOnly: boolean;
};

export const emptyFilters: SearchFilters = {
  query: "", country: "", city: "", sector: "", backer: "", stage: "", verification: "",
  featuredOnly: false, savedOnly: false,
};

export const restrictiveFilters: RestrictiveFilter[] = ["city", "stage", "sector", "backer", "verification", "featuredOnly", "savedOnly"];

/** Below this many confirmed results the directory offers ways to widen the search. */
export const LOW_RESULTS = 5;

export function searchWords(query: string): string[] {
  return [...new Set(query.trim().toLowerCase().split(/\s+/).filter(Boolean))];
}

export function removeWord(query: string, word: string): string {
  return query.trim().split(/\s+/).filter((part) => part && part.toLowerCase() !== word).join(" ");
}

export function matchesVerification(company: Company, selected: string): boolean {
  if (!selected) return true;
  if (selected === "confirmed") return company.verification !== "source_listed";
  if (selected === "jobdex") return company.verification === "automated" || company.verification === "reviewed";
  return company.verification === selected;
}

/** Words that describe a role rather than a company. Company records cannot confirm them. */
const ROLE_WORDS: Record<string, string> = {
  intern: "internship", interns: "internship", internship: "internship", internships: "internship",
  graduate: "graduate", graduates: "graduate", grad: "graduate", fresher: "graduate", freshers: "graduate",
  "entry-level": "graduate", apprentice: "apprenticeship", apprentices: "apprenticeship",
  apprenticeship: "apprenticeship", apprenticeships: "apprenticeship",
};

/** Words that say nothing about which company: ignored when matching. */
const FILLER_WORDS = new Set(["job", "jobs", "career", "careers", "hiring", "role", "roles", "opening", "openings",
  "vacancy", "vacancies", "position", "positions", "work", "in", "at", "for", "and", "the", "of"]);

/** Alternative spellings and the directory’s own vocabulary (industry is recorded as “Technology”). */
const SYNONYMS: Record<string, string[]> = {
  software: ["technology"], tech: ["technology"], saas: ["technology"], technology: ["software"],
  fintech: ["finance"], banking: ["finance"], games: ["gaming"], game: ["gaming"],
  bangalore: ["bengaluru"], bengaluru: ["bangalore"], bombay: ["mumbai"], mumbai: ["bombay"],
  gurgaon: ["gurugram"], gurugram: ["gurgaon"], madras: ["chennai"], chennai: ["madras"],
  calcutta: ["kolkata"], kolkata: ["calcutta"], poona: ["pune"], pune: ["poona"],
  trivandrum: ["thiruvananthapuram"], thiruvananthapuram: ["trivandrum"],
};

export type QueryPlan = {
  /** Each entry is one typed word with its accepted spellings; every entry must match. */
  terms: string[][];
  /** Role words typed, mapped to a career-stage filter value. Not used to match companies. */
  roles: { word: string; stage: string }[];
  ignored: string[];
};

export function planQuery(query: string): QueryPlan {
  const plan: QueryPlan = { terms: [], roles: [], ignored: [] };
  for (const word of searchWords(query)) {
    if (ROLE_WORDS[word]) plan.roles.push({ word, stage: ROLE_WORDS[word] });
    else if (FILLER_WORDS.has(word)) plan.ignored.push(word);
    else plan.terms.push([word, ...(SYNONYMS[word] ?? [])]);
  }
  return plan;
}

function matchesTerms(company: Company, terms: string[][]): boolean {
  if (terms.length === 0) return true;
  const text = searchText(company);
  return terms.every((spellings) => spellings.some((spelling) => text.includes(spelling)));
}

function searchText(company: Company): string {
  return [company.name, ...(company.aliases ?? []), new URL(company.career_url).hostname,
    company.sector, ...(company.backers ?? []), ...company.countries,
    ...company.locations.flatMap((location) => location.cities),
  ].join(" ").toLowerCase();
}

/** Every filter except location. */
function matchesAttributes(company: Company, filters: SearchFilters, saved: Set<string>, terms: string[][]): boolean {
  if (!matchesVerification(company, filters.verification)) return false;
  if (filters.featuredOnly && !company.featured) return false;
  if (filters.savedOnly && !saved.has(company.career_url)) return false;
  if (filters.sector && filters.sector !== company.sector) return false;
  if (filters.backer && !company.backers?.includes(filters.backer)) return false;
  if (filters.stage === "campus" && !company.campus) return false;
  if (filters.stage && filters.stage !== "campus" && !company.programs?.some((program) => program.stage === filters.stage)) return false;
  return matchesTerms(company, terms);
}

export type SearchResult = {
  /** Companies whose recorded employer locations match the selected country and city. */
  confirmed: Company[];
  /**
   * Companies with no recorded location that match every other filter. Only populated
   * when a country is selected; never mixed into the confirmed results.
   */
  unknownLocation: Company[];
};

export function searchCompanies(catalog: Company[], filters: SearchFilters, saved: Set<string> = new Set()): SearchResult {
  const { terms } = planQuery(filters.query);
  const confirmed: Company[] = [];
  const unknownLocation: Company[] = [];
  for (const company of catalog) {
    if (!matchesAttributes(company, filters, saved, terms)) continue;
    if (matchesLocation(company, filters.country, filters.city)) confirmed.push(company);
    // A city filter is a stronger claim than a country one; unknown locations cannot satisfy it.
    else if (filters.country && !filters.city && company.countries.length === 0) unknownLocation.push(company);
  }
  return { confirmed, unknownLocation };
}

export type Recovery =
  | { kind: "word"; word: string; count: number }
  | { kind: "only-word"; word: string; count: number }
  | { kind: "filter"; filter: RestrictiveFilter; count: number }
  | { kind: "keep-country"; count: number };

/**
 * Ways to widen a narrow search, each with the confirmed result count it would give.
 * The selected country is always kept. Only options that would add results are returned.
 */
export function recoveryOptions(catalog: Company[], filters: SearchFilters, saved: Set<string> = new Set()): Recovery[] {
  const current = searchCompanies(catalog, filters, saved).confirmed.length;
  const count = (changed: SearchFilters) => searchCompanies(catalog, changed, saved).confirmed.length;
  const options: Recovery[] = [];
  // Only words that actually narrow the search are worth removing; role and filler words do not.
  const words = planQuery(filters.query).terms.map(([word]) => word);
  if (words.length > 1) {
    for (const word of words) options.push({ kind: "word", word, count: count({ ...filters, query: removeWord(filters.query, word) }) });
  }
  // With three or more words, dropping one may still leave nothing; offer single words too.
  if (words.length > 2) {
    for (const word of words) options.push({ kind: "only-word", word, count: count({ ...filters, query: word }) });
  }
  const active = restrictiveFilters.filter((filter) => Boolean(filters[filter]));
  for (const filter of active) {
    options.push({ kind: "filter", filter, count: count({ ...filters, [filter]: emptyFilters[filter] }) });
  }
  const keepCountry = { ...emptyFilters, country: filters.country };
  if (words.length + active.length > 1) options.push({ kind: "keep-country", count: count(keepCountry) });
  return options.filter((option) => option.count > current).sort((a, b) => b.count - a.count);
}

/** Option counts for each filter: how many confirmed results there would be if that option were chosen. */
export type FacetCounts = {
  country: Map<string, number>;
  city: Map<string, number>;
  sector: Map<string, number>;
  backer: Map<string, number>;
  stage: Map<string, number>;
  verification: Map<string, number>;
};

type Facet = "sector" | "backer" | "stage" | "verification";

const verificationOptions = ["confirmed", "jobdex", "user_confirmed", "source_listed"];

function facetValues(company: Company, facet: Facet): string[] {
  if (facet === "sector") return company.sector ? [company.sector] : [];
  if (facet === "backer") return company.backers ?? [];
  if (facet === "verification") return verificationOptions.filter((option) => matchesVerification(company, option));
  return [...new Set([...(company.programs ?? []).map((program) => program.stage), ...(company.campus ? ["campus"] : [])])];
}

function matchesFacet(company: Company, facet: Facet, filters: SearchFilters): boolean {
  if (facet === "verification") return matchesVerification(company, filters.verification);
  return !filters[facet] || facetValues(company, facet).includes(filters[facet]);
}

/**
 * Faceted counts in one pass. Each option is counted against every other active filter,
 * so a count of zero means choosing it would show no confirmed companies. Choosing a
 * country clears the city, so country counts ignore the city filter.
 */
export function facetCounts(catalog: Company[], filters: SearchFilters, saved: Set<string> = new Set()): FacetCounts {
  const counts: FacetCounts = {
    country: new Map(), city: new Map(), sector: new Map(), backer: new Map(), stage: new Map(), verification: new Map(),
  };
  const add = (map: Map<string, number>, values: Iterable<string>) => {
    for (const value of values) map.set(value, (map.get(value) ?? 0) + 1);
  };
  const facets: Facet[] = ["sector", "backer", "stage", "verification"];
  const { terms } = planQuery(filters.query);
  for (const company of catalog) {
    if (filters.featuredOnly && !company.featured) continue;
    if (filters.savedOnly && !saved.has(company.career_url)) continue;
    if (!matchesTerms(company, terms)) continue;
    const failed = facets.filter((facet) => !matchesFacet(company, facet, filters));
    if (failed.length > 1) continue;
    const inCountry = matchesLocation(company, filters.country, "");
    const located = inCountry && matchesLocation(company, filters.country, filters.city);
    if (failed.length === 1) {
      if (located) add(counts[failed[0]], facetValues(company, failed[0]));
      continue;
    }
    add(counts.country, company.countries);
    if (inCountry) {
      add(counts.city, company.locations
        .filter((location) => !filters.country || location.country === filters.country)
        .flatMap((location) => location.cities.map((city) => cityKey(location.country, city))));
    }
    if (located) for (const facet of facets) add(counts[facet], facetValues(company, facet));
  }
  return counts;
}

const textParams = ["query", "country", "city", "sector", "backer", "stage", "verification"] as const;
const paramNames: Record<keyof SearchFilters, string> = {
  query: "q", country: "country", city: "city", sector: "industry", backer: "investor", stage: "stage",
  verification: "links", featuredOnly: "major", savedOnly: "saved",
};

/** Filters as URL search params, so a search survives reload, back/forward and sharing. */
export function filtersToParams(filters: SearchFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of textParams) {
    const value = key === "city" && filters.city ? (JSON.parse(filters.city) as string[])[1] : filters[key].trim();
    if (value) params.set(paramNames[key], value);
  }
  if (filters.featuredOnly) params.set(paramNames.featuredOnly, "1");
  if (filters.savedOnly) params.set(paramNames.savedOnly, "1");
  return params;
}

export function filtersFromParams(params: URLSearchParams): SearchFilters {
  const filters = { ...emptyFilters };
  for (const key of textParams) filters[key] = params.get(paramNames[key])?.slice(0, 200) ?? "";
  // The URL carries a readable city name; internally a city is scoped to its country.
  filters.city = filters.country && filters.city ? cityKey(filters.country, filters.city) : "";
  filters.featuredOnly = params.get(paramNames.featuredOnly) === "1";
  filters.savedOnly = params.get(paramNames.savedOnly) === "1";
  return filters;
}
