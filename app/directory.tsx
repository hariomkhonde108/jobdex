"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Bookmark, Search } from "lucide-react";
import {
  cityKey, emptyFilters, facetCounts, filtersFromParams, filtersToParams, LOW_RESULTS, planQuery, recoveryOptions, removeWord,
  searchCompanies, searchWords, type Company, type FacetCounts, type Recovery, type RestrictiveFilter, type SearchFilters,
} from "./company";

const PAGE_SIZE = 50;
const bookmarkKey = "jobdex:saved-companies";
const selectStyle = "mt-1 w-full rounded-lg border border-neutral-400/50 bg-transparent px-3 py-2.5";
const verificationLabels: Record<string, string> = {
  automated: "Checked by Jobdex",
  reviewed: "Checked by Jobdex",
  user_confirmed: "User-confirmed",
  source_listed: "Pending verification",
};
const verificationOptionLabels: Record<string, string> = {
  confirmed: "Confirmed links only",
  jobdex: "Checked by Jobdex",
  user_confirmed: "User-confirmed",
  source_listed: "Pending verification",
};
const stageOptions = [
  { value: "internship", label: "Internships" },
  { value: "graduate", label: "Graduate and entry-level programs" },
  { value: "apprenticeship", label: "Apprenticeships" },
  { value: "campus", label: "Campus recruiting history" },
  { value: "experienced", label: "Experienced professionals" },
];

type Facets = {
  backers: string[];
  countries: string[];
  sectors: string[];
  cities: { country: string; city: string }[];
};

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(bookmarkKey, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(bookmarkKey, callback);
  };
}

function bookmarkSnapshot() {
  try {
    return window.localStorage.getItem(bookmarkKey) ?? "[]";
  } catch {
    return "[]";
  }
}

function toggleBookmark(url: string, saved: Set<string>) {
  const next = new Set(saved);
  if (next.has(url)) next.delete(url);
  else next.add(url);
  try {
    window.localStorage.setItem(bookmarkKey, JSON.stringify([...next]));
    window.dispatchEvent(new Event(bookmarkKey));
    return true;
  } catch {
    return false;
  }
}

export default function Directory({ initialCompanies, total, facets }: {
  initialCompanies: Company[];
  total: number;
  facets: Facets;
}) {
  const [catalog, setCatalog] = useState<Company[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [chosen, setChosen] = useState<SearchFilters>(emptyFilters);
  const [urlRead, setUrlRead] = useState(false);
  const [showUnknown, setShowUnknown] = useState(false);
  const [bookmarkError, setBookmarkError] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const deferredQuery = useDeferredValue(chosen.query);
  const snapshot = useSyncExternalStore(subscribe, bookmarkSnapshot, () => "[]");
  const saved = useMemo(() => {
    try {
      const stored: unknown = JSON.parse(snapshot);
      return new Set(Array.isArray(stored) ? stored.filter((value): value is string => typeof value === "string") : []);
    } catch {
      return new Set<string>();
    }
  }, [snapshot]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/directory", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Directory unavailable");
        return response.json() as Promise<Company[]>;
      })
      .then(setCatalog)
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      });
    return () => controller.abort();
  }, [retry]);

  const { query, country, city, sector, backer, stage, verification, featuredOnly, savedOnly } = chosen;
  const filters: SearchFilters = useMemo(() => ({ ...chosen, query: deferredQuery }), [chosen, deferredQuery]);

  // Filters live in the URL so a search survives reload and can be shared. Read once after
  // hydration (the server render has no query string), then keep the URL in step.
  useEffect(() => {
    setChosen(filtersFromParams(new URLSearchParams(window.location.search)));
    setUrlRead(true);
  }, []);
  useEffect(() => {
    if (!urlRead) return;
    const params = filtersToParams(filters).toString();
    window.history.replaceState(window.history.state, "", (params ? "?" + params : window.location.pathname) + window.location.hash);
  }, [filters, urlRead]);

  const filtersActive = Boolean(query || country || city || sector || backer || stage || verification || featuredOnly || savedOnly);
  const search = useMemo(
    () => catalog ? searchCompanies(catalog, filters, saved) : { confirmed: initialCompanies, unknownLocation: [] },
    [catalog, initialCompanies, filters, saved],
  );
  const results = search.confirmed;
  const counts = useMemo(() => catalog ? facetCounts(catalog, filters, saved) : null, [catalog, filters, saved]);
  const recovery = useMemo(
    () => catalog && filtersActive && results.length < LOW_RESULTS ? recoveryOptions(catalog, filters, saved) : [],
    [catalog, filtersActive, results.length, filters, saved],
  );
  const resultCount = catalog ? results.length : total;
  const plan = useMemo(() => planQuery(query), [query]);
  const roleStage = plan.roles[0]?.stage ?? "";
  const roleCount = useMemo(
    () => catalog && roleStage && !stage ? searchCompanies(catalog, { ...filters, stage: roleStage }, saved).confirmed.length : 0,
    [catalog, roleStage, stage, filters, saved],
  );

  /** Options with no results are hidden once counts are known; the current choice always stays. */
  function visible<T>(items: T[], value: (item: T) => string, map: keyof FacetCounts, selected: string) {
    return counts ? items.filter((item) => value(item) === selected || (counts[map].get(value(item)) ?? 0) > 0) : items;
  }
  function label(text: string, map: keyof FacetCounts, value: string) {
    return counts ? `${text} (${new Intl.NumberFormat("en").format(counts[map].get(value) ?? 0)})` : text;
  }
  const availableCities = visible(facets.cities.filter((location) => !country || location.country === country),
    (location) => cityKey(location.country, location.city), "city", city);

  function applyFilters(next: SearchFilters) {
    setChosen(next);
    setLimit(PAGE_SIZE);
  }
  function update(changes: Partial<SearchFilters>) {
    applyFilters({ ...chosen, ...changes });
  }

  function recoveryLabel(option: Recovery) {
    if (option.kind === "word") return <>Remove “{option.word}”</>;
    if (option.kind === "only-word") return <>Search only “{option.word}”</>;
    if (option.kind === "keep-country") return country ? <>Clear everything except {country}</> : <>Clear all filters</>;
    const labels: Record<RestrictiveFilter, string> = {
      city: "Any city", sector: "Any industry", backer: "Any investor or accelerator", stage: "Any career stage",
      verification: "Any verification status", featuredOnly: "Not only major employers", savedOnly: "Not only saved",
    };
    return <>{labels[option.filter]}</>;
  }

  function applyRecovery(option: Recovery) {
    if (option.kind === "word") update({ query: removeWord(query, option.word) });
    else if (option.kind === "only-word") update({ query: option.word });
    else if (option.kind === "keep-country") applyFilters({ ...emptyFilters, country });
    else update({ [option.filter]: emptyFilters[option.filter] });
  }

  const chips: { key: string; text: string; remove: Partial<SearchFilters> }[] = [
    ...searchWords(query).map((word) => ({
      key: "word:" + word,
      text: `“${word}”${plan.roles.some((role) => role.word === word) ? " (role)" : plan.ignored.includes(word) ? " (ignored)" : ""}`,
      remove: { query: removeWord(query, word) },
    })),
    ...(country ? [{ key: "country", text: `Country: ${country}`, remove: { country: "", city: "" } }] : []),
    ...(city ? [{ key: "city", text: `City: ${(JSON.parse(city) as string[])[1]}`, remove: { city: "" } }] : []),
    ...(stage ? [{ key: "stage", text: stageOptions.find((option) => option.value === stage)?.label ?? stage, remove: { stage: "" } }] : []),
    ...(sector ? [{ key: "sector", text: `Industry: ${sector}`, remove: { sector: "" } }] : []),
    ...(backer ? [{ key: "backer", text: `Investor: ${backer}`, remove: { backer: "" } }] : []),
    ...(verification ? [{ key: "verification", text: verificationOptionLabels[verification] ?? verification, remove: { verification: "" } }] : []),
    ...(featuredOnly ? [{ key: "featured", text: "Major employers", remove: { featuredOnly: false } }] : []),
    ...(savedOnly ? [{ key: "saved", text: "Saved companies", remove: { savedOnly: false } }] : []),
  ];

  return (
    <section className="border-t border-neutral-400/30 py-8" aria-labelledby="directory-heading">
      <h2 id="directory-heading" className="text-3xl font-semibold tracking-tight">Company directory</h2>
      <label className="mt-5 flex min-w-0 items-center gap-3 rounded-xl border border-neutral-400/50 px-4">
        <Search size={20} aria-hidden="true" />
        <span className="sr-only">Search companies by name, domain, sector, investor, country, or city</span>
        <input value={query} type="search" placeholder="Search companies, sectors, investors or locations"
          onChange={(event) => update({ query: event.target.value })}
          className="min-w-0 flex-1 py-3" />
      </label>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-medium">
          Country
          <select aria-label="Country" value={country} className={selectStyle}
            onChange={(event) => update({ country: event.target.value, city: "" })}>
            <option value="">All countries</option>
            {visible(facets.countries, (name) => name, "country", country).map((name) => (
              <option key={name} value={name}>{label(name, "country", name)}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          City
          <select aria-label="City" value={city} className={selectStyle} disabled={availableCities.length === 0}
            onChange={(event) => update({ city: event.target.value })}>
            <option value="">
              {availableCities.length ? "All cities" : !country ? "Choose a country first"
                : facets.cities.some((location) => location.country === country) ? "No cities match this search" : "No recorded cities here"}
            </option>
            {availableCities.map((location) => {
              const key = cityKey(location.country, location.city);
              return <option key={key} value={key}>{label(country ? location.city : `${location.city}, ${location.country}`, "city", key)}</option>;
            })}
          </select>
        </label>
        <label className="text-sm font-medium">
          Career stage
          <select aria-label="Career stage" value={stage} className={selectStyle}
            onChange={(event) => update({ stage: event.target.value })}>
            <option value="">All career stages</option>
            {stageOptions.map(({ value, label: text }) => (
              <option key={value} value={value} disabled={Boolean(counts) && value !== stage && !counts?.stage.get(value)}>
                {label(text, "stage", value)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Industry
          <select aria-label="Industry" value={sector} className={selectStyle}
            onChange={(event) => update({ sector: event.target.value })}>
            <option value="">All industries</option>
            {visible(facets.sectors, (name) => name, "sector", sector).map((name) => (
              <option key={name} value={name}>{label(name, "sector", name)}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Investor or accelerator
          <select aria-label="Investor or accelerator" value={backer} className={selectStyle}
            onChange={(event) => update({ backer: event.target.value })}>
            <option value="">All companies</option>
            {visible(facets.backers, (name) => name, "backer", backer).map((name) => (
              <option key={name} value={name}>{label(name, "backer", name)}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Link verification
          <select aria-label="Link verification" value={verification} className={selectStyle}
            onChange={(event) => update({ verification: event.target.value })}>
            <option value="">All links</option>
            {Object.entries(verificationOptionLabels).map(([value, text]) => (
              <option key={value} value={value} disabled={Boolean(counts) && value !== verification && !counts?.verification.get(value)}>
                {label(text, "verification", value)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={featuredOnly} onChange={(event) => update({ featuredOnly: event.target.checked })} />
          Major employers
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={savedOnly} onChange={(event) => update({ savedOnly: event.target.checked })} />
          Saved companies
        </label>
      </div>
      {chips.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">Active:</span>
          <ul className="contents" aria-label="Active search words and filters">
            {chips.map((chip) => (
              <li key={chip.key}>
                <button type="button" aria-label={`Remove ${chip.text}`} onClick={() => update(chip.remove)}
                  className="rounded-full border border-neutral-400/50 px-3 py-1 text-sm hover:bg-neutral-500/10">
                  {chip.text} <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
          {country && chips.length > 1 && (
            <button type="button" onClick={() => applyFilters({ ...emptyFilters, country })} className="ml-2 text-sm font-semibold underline">
              Keep only {country}
            </button>
          )}
          <button type="button" onClick={() => applyFilters(emptyFilters)} className="ml-2 text-sm font-semibold underline">Clear all</button>
        </div>
      )}
      {plan.roles.length > 0 && !stage && (
        <div className="mt-3 rounded-lg bg-neutral-500/10 p-3 text-sm">
          <p>
            “{plan.roles.map((role) => role.word).join("”, “")}” describes a role. Company records list employers, not
            openings, so Jobdex does not require it to match. Every career page below stays reachable.
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
            {roleCount > 0 && (
              <button type="button" className="font-semibold underline" onClick={() => update({ stage: roleStage })}>
                Only employers with a recorded {roleStage} program page ({roleCount})
              </button>
            )}
            {(!country || country === "India") && (
              <Link href="/jobs" className="font-semibold underline">See live openings in India (pilot)</Link>
            )}
          </div>
        </div>
      )}
      {(country || city || stage) && (
        <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-300">
          {stage === "campus" ? "Campus employers come from historical placement notes." : "Matches recorded employer locations (offices or hiring markets) or employer programs. A recorded location does not mean there is a current vacancy there. Companies with no recorded location are excluded unless you choose to show them."}
        </p>
      )}
      {bookmarkError && <p className="mt-3 text-sm" role="alert">This browser could not save your bookmark.</p>}
      <p className="mt-4 text-sm text-neutral-600 dark:text-neutral-300" role="status">
        {!catalog && filtersActive ? loadFailed ? "The full directory could not load." : "Loading the full directory…" :
          new Intl.NumberFormat("en").format(resultCount) + (resultCount === 1 ? " company" : " companies")}
      </p>
      {loadFailed && (
        <button type="button" className="mt-3 text-sm font-semibold underline"
          onClick={() => { setLoadFailed(false); setRetry((attempt) => attempt + 1); }}>
          Retry directory load
        </button>
      )}
      {catalog && recovery.length > 0 && (
        <div className="mt-4 rounded-lg border border-neutral-400/50 p-4" aria-label="Widen your search">
          <p className="font-semibold">
            {results.length === 0 ? "No companies match all of these filters." : `Only ${results.length} ${results.length === 1 ? "company matches" : "companies match"} all of these filters.`}
          </p>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
            Each search word (other than role words such as “internship”) must appear in a company’s name, industry, investors or recorded locations. Common spellings such as Bangalore and Bengaluru count as the same. Try one of these:
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {recovery.slice(0, 6).map((option) => (
              <li key={option.kind + ("word" in option ? option.word : "filter" in option ? option.filter : "")}>
                <button type="button" onClick={() => applyRecovery(option)}
                  className="rounded-md border border-neutral-400/50 px-3 py-1.5 text-sm font-semibold hover:bg-neutral-500/10">
                  {recoveryLabel(option)} <span className="font-normal">({new Intl.NumberFormat("en").format(option.count)})</span>
                </button>
              </li>
            ))}
          </ul>
          {country === "India" && (
            <p className="mt-3 text-sm">
              Looking for a role such as an internship? Company search does not read job titles.{" "}
              <Link href="/jobs" className="font-semibold underline">See live openings in India (pilot)</Link>.
            </p>
          )}
        </div>
      )}
      {(catalog || !filtersActive) && (
        <ul className="mt-3 divide-y divide-neutral-400/30">
          {results.slice(0, limit).map(renderCompany)}
        </ul>
      )}
      {catalog && country && !city && search.unknownLocation.length > 0 && (
        <div className="mt-6 border-t border-neutral-400/30 pt-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showUnknown} onChange={(event) => setShowUnknown(event.target.checked)} />
            Also show {new Intl.NumberFormat("en").format(search.unknownLocation.length)} matching {search.unknownLocation.length === 1 ? "company" : "companies"} with no recorded location
          </label>
          {showUnknown && (
            <>
              <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
                Jobdex has no recorded employer location for these companies, so they are not counted as {country} results. They may or may not hire there.
              </p>
              <ul className="mt-2 divide-y divide-neutral-400/30" aria-label="Companies with no recorded location">
                {search.unknownLocation.slice(0, limit).map(renderCompany)}
              </ul>
            </>
          )}
        </div>
      )}
      {catalog && results.length === 0 && recovery.length === 0 && <p className="mt-5">No companies match these filters.</p>}
      {(catalog ? results.length : filtersActive ? 0 : total) > limit && (
        <button type="button" disabled={!catalog} className="mt-5 rounded-md border border-neutral-400/50 px-4 py-2 font-semibold disabled:opacity-60"
          onClick={() => setLimit((count) => count + PAGE_SIZE)}>
          {catalog ? "Show more companies" : "Loading more companies…"}
        </button>
      )}
    </section>
  );

  function renderCompany(company: Company) {
            const program = company.programs?.find((item) => item.stage === stage);
            const bookmarked = saved.has(company.career_url);
            return (
              <li key={company.career_url} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <span className="font-semibold">{company.name}</span>
                  <p className="text-sm text-neutral-600 dark:text-neutral-300">
                    {[company.sector, verificationLabels[company.verification], ...(company.backers ?? [])].filter(Boolean).join(" · ")}
                  </p>
                  <p className="text-sm text-neutral-600 dark:text-neutral-300">
                    {company.locations.length
                      ? <>Recorded employer locations: {company.locations.map((location) =>
                          location.cities.length ? `${location.country} (${location.cities.slice(0, 4).join(", ")}${location.cities.length > 4 ? ", …" : ""})` : location.country,
                        ).slice(0, 5).join(" · ")}{company.locations.length > 5 ? " · …" : ""}</>
                      : "No recorded employer location"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {program && (
                    <a href={program.url} target="_blank" rel="noopener noreferrer"
                      aria-label={company.name + " program page, opens in a new tab"}
                      className="rounded-md border border-neutral-400/50 px-3 py-2 text-sm font-semibold">
                      Program page
                    </a>
                  )}
                  <a href={company.career_url} target="_blank" rel="noopener noreferrer"
                    aria-label={company.name + " career page, opens in a new tab"}
                    className="rounded-md bg-lime-300 px-3 py-2 text-sm font-semibold text-neutral-950 hover:bg-lime-400">
                    Career page
                  </a>
                  <button type="button" aria-label={(bookmarked ? "Unsave " : "Save ") + company.name}
                    aria-pressed={bookmarked} className="rounded-md border border-neutral-400/50 px-2.5"
                    onClick={() => setBookmarkError(!toggleBookmark(company.career_url, saved))}>
                    <Bookmark aria-hidden="true" size={16} fill={bookmarked ? "currentColor" : "none"} />
                  </button>
                </div>
              </li>
            );
  }
}
