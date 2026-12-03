"use client";

import { useDeferredValue, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Bookmark, Search } from "lucide-react";
import { cityKey, matchesLocation, type Company } from "./company";

const PAGE_SIZE = 50;
const bookmarkKey = "jobdex:saved-companies";
const selectStyle = "mt-1 w-full rounded-lg border border-neutral-400/50 bg-transparent px-3 py-2.5";
const verificationLabels: Record<string, string> = {
  automated: "Checked by Jobdex",
  reviewed: "Checked by Jobdex",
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
  hasCampus: boolean;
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

function matchesVerification(company: Company, selected: string) {
  if (selected === "confirmed") return company.verification !== "source_listed";
  if (selected === "jobdex") return ["automated", "reviewed"].includes(company.verification);
  return !selected || company.verification === selected;
}

export default function Directory({ initialCompanies, total, facets }: {
  initialCompanies: Company[];
  total: number;
  facets: Facets;
}) {
  const [catalog, setCatalog] = useState<Company[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [sector, setSector] = useState("");
  const [backer, setBacker] = useState("");
  const [stage, setStage] = useState("");
  const [verification, setVerification] = useState("");
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [bookmarkError, setBookmarkError] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const deferredQuery = useDeferredValue(query);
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

  const filtersActive = Boolean(query || country || city || sector || backer || stage || verification || featuredOnly || savedOnly);
  const availableCities = facets.cities.filter((location) => !country || location.country === country);
  const results = useMemo(() => {
    if (!catalog) return initialCompanies;
    const words = deferredQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return catalog.filter((company) => {
      if (!matchesVerification(company, verification)) return false;
      if (featuredOnly && !company.featured) return false;
      if (savedOnly && !saved.has(company.career_url)) return false;
      if (sector && sector !== company.sector) return false;
      if (backer && !company.backers?.includes(backer)) return false;
      if (!matchesLocation(company, country, city)) return false;
      if (stage === "campus" && !company.campus) return false;
      if (stage && stage !== "campus" && !company.programs?.some((program) => program.stage === stage)) return false;
      if (words.length === 0) return true;
      const text = [company.name, ...(company.aliases ?? []), new URL(company.career_url).hostname].join(" ").toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [catalog, initialCompanies, deferredQuery, verification, featuredOnly, savedOnly, saved, sector, backer, country, city, stage]);

  const resultCount = catalog ? results.length : total;

  function resetFilters() {
    setQuery(""); setCountry(""); setCity(""); setSector(""); setBacker(""); setStage("");
    setVerification(""); setFeaturedOnly(false); setSavedOnly(false); setLimit(PAGE_SIZE);
  }

  return (
    <section className="border-t border-neutral-400/30 py-8" aria-labelledby="directory-heading">
      <h2 id="directory-heading" className="text-3xl font-semibold tracking-tight">Company directory</h2>
      <label className="mt-5 flex min-w-0 items-center gap-3 rounded-xl border border-neutral-400/50 px-4">
        <Search size={20} aria-hidden="true" />
        <span className="sr-only">Search companies by name or domain</span>
        <input value={query} type="search" placeholder="Search by company name or domain"
          onChange={(event) => { setQuery(event.target.value); setLimit(PAGE_SIZE); }}
          className="min-w-0 flex-1 py-3" />
      </label>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-medium">
          Career stage
          <select aria-label="Career stage" value={stage} className={selectStyle}
            onChange={(event) => { setStage(event.target.value); setLimit(PAGE_SIZE); }}>
            <option value="">All career stages</option>
            {stageOptions.filter(({ value }) => value !== "campus" || facets.hasCampus).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Industry
          <select aria-label="Industry" value={sector} className={selectStyle}
            onChange={(event) => { setSector(event.target.value); setLimit(PAGE_SIZE); }}>
            <option value="">All industries</option>
            {facets.sectors.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Investor or accelerator
          <select aria-label="Investor or accelerator" value={backer} className={selectStyle}
            onChange={(event) => { setBacker(event.target.value); setLimit(PAGE_SIZE); }}>
            <option value="">All companies</option>
            {facets.backers.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Link verification
          <select aria-label="Link verification" value={verification} className={selectStyle}
            onChange={(event) => { setVerification(event.target.value); setLimit(PAGE_SIZE); }}>
            <option value="">All links</option>
            <option value="confirmed">Confirmed links only</option>
            <option value="jobdex">Checked by Jobdex</option>
            <option value="user_confirmed">User-confirmed</option>
            <option value="source_listed">Pending verification</option>
          </select>
        </label>
        <label className="text-sm font-medium">
          Country
          <select aria-label="Country" value={country} className={selectStyle}
            onChange={(event) => { setCountry(event.target.value); setCity(""); setLimit(PAGE_SIZE); }}>
            <option value="">All countries</option>
            {facets.countries.map((countryName) => <option key={countryName}>{countryName}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          City
          <select aria-label="City" value={city} className={selectStyle} disabled={availableCities.length === 0}
            onChange={(event) => { setCity(event.target.value); setLimit(PAGE_SIZE); }}>
            <option value="">{availableCities.length ? "All cities" : "No city data for this country"}</option>
            {availableCities.map((location) => (
              <option key={cityKey(location.country, location.city)} value={cityKey(location.country, location.city)}>
                {country ? location.city : location.city + ", " + location.country}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={featuredOnly}
            onChange={(event) => { setFeaturedOnly(event.target.checked); setLimit(PAGE_SIZE); }} />
          Major employers
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={savedOnly}
            onChange={(event) => { setSavedOnly(event.target.checked); setLimit(PAGE_SIZE); }} />
          Saved companies
        </label>
        {filtersActive && <button type="button" onClick={resetFilters} className="text-sm font-semibold underline">Clear filters</button>}
      </div>
      {(country || city || stage) && (
        <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-300">
          {stage === "campus" ? "Campus employers come from historical placement notes." : "Matches documented locations or employer programs. Check employer pages for current vacancies."}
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
      {(catalog || !filtersActive) && (
        <ul className="mt-3 divide-y divide-neutral-400/30">
          {results.slice(0, limit).map((company) => {
            const program = company.programs?.find((item) => item.stage === stage);
            const bookmarked = saved.has(company.career_url);
            return (
              <li key={company.career_url} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <span className="font-semibold">{company.name}</span>
                  <p className="text-sm text-neutral-600 dark:text-neutral-300">
                    {[company.sector, verificationLabels[company.verification], ...(company.backers ?? [])].filter(Boolean).join(" · ")}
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
          })}
        </ul>
      )}
      {catalog && results.length === 0 && <p className="mt-5">No companies match these filters.</p>}
      {(catalog ? results.length : filtersActive ? 0 : total) > limit && (
        <button type="button" disabled={!catalog} className="mt-5 rounded-md border border-neutral-400/50 px-4 py-2 font-semibold disabled:opacity-60"
          onClick={() => setLimit((count) => count + PAGE_SIZE)}>
          {catalog ? "Show more companies" : "Loading more companies…"}
        </button>
      )}
    </section>
  );
}
