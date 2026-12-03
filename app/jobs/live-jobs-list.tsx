"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { filterPostings, placeLabels, roleLabels, type PlaceScope, type Posting, type RoleScope } from "../live-jobs";

const selectStyle = "mt-1 w-full rounded-lg border border-neutral-400/50 bg-transparent px-3 py-2.5";
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
const PAGE_SIZE = 50;

export default function LiveJobs({ postings }: { postings: Posting[] }) {
  const [role, setRole] = useState<RoleScope>("software-internship");
  const [place, setPlace] = useState<PlaceScope>("bengaluru-or-remote-india");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const results = useMemo(() => filterPostings(postings, role, place, query), [postings, role, place, query]);
  const isDefault = role === "software-internship" && place === "bengaluru-or-remote-india" && !query;
  const wider = useMemo(() => ({
    internship: filterPostings(postings, "internship", place, query).length,
    india: filterPostings(postings, role, "india", query).length,
  }), [postings, role, place, query]);
  const offerInternships = role === "software-internship" && wider.internship > results.length;
  const offerIndia = place !== "india" && place !== "remote_unclear" && wider.india > results.length;

  return (
    <section aria-labelledby="openings-heading">
      <h2 id="openings-heading" className="sr-only">Openings</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-medium">
          Role
          <select value={role} className={selectStyle} onChange={(event) => { setRole(event.target.value as RoleScope); setLimit(PAGE_SIZE); }}>
            {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Posting location
          <select value={place} className={selectStyle} onChange={(event) => { setPlace(event.target.value as PlaceScope); setLimit(PAGE_SIZE); }}>
            {Object.entries(placeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Search titles and employers
          <span className="mt-1 flex items-center gap-2 rounded-lg border border-neutral-400/50 px-3">
            <Search size={16} aria-hidden="true" />
            <input type="search" value={query} className="min-w-0 flex-1 bg-transparent py-2.5" placeholder="e.g. backend, data"
              onChange={(event) => { setQuery(event.target.value); setLimit(PAGE_SIZE); }} />
          </span>
        </label>
      </div>
      {place === "remote_unclear" && (
        <p className="mt-3 text-sm">
          These remote postings do not say whether candidates in India are eligible. Check the posting before applying.
        </p>
      )}
      <p className="mt-4 text-sm text-neutral-600 dark:text-neutral-300" role="status">
        {results.length} {results.length === 1 ? "opening" : "openings"}
        {isDefault ? " · software internships in Bengaluru or remote from India" : ""}
      </p>
      {results.length < 3 && (offerInternships || offerIndia) && (
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          {offerInternships && (
            <button type="button" className="rounded-md border border-neutral-400/50 px-3 py-1.5 font-semibold hover:bg-neutral-500/10"
              onClick={() => setRole("internship")}>Show all internships ({wider.internship})</button>
          )}
          {offerIndia && (
            <button type="button" className="rounded-md border border-neutral-400/50 px-3 py-1.5 font-semibold hover:bg-neutral-500/10"
              onClick={() => setPlace("india")}>Anywhere in India ({wider.india})</button>
          )}
        </div>
      )}
      {results.length === 0 ? (
        <p className="mt-5">No current openings match. Openings change often; employer career pages in the directory stay listed year-round.</p>
      ) : (
        <ul className="mt-3 divide-y divide-neutral-400/30">
          {results.slice(0, limit).map((posting) => (
            <li key={posting.board_token + "/" + posting.posting_id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <span className="font-semibold">{posting.title ?? "Untitled posting"}</span>
                <p className="text-sm">{posting.employer}</p>
                <p className="text-sm text-neutral-600 dark:text-neutral-300">
                  Published location: {posting.published_location ?? "not stated"}
                  {posting.eligibility && posting.eligibility !== posting.published_location && <> · Eligibility: {posting.eligibility}</>}
                  {posting.eligibility_source && <> ({posting.eligibility_source})</>}
                </p>
                <p className="text-xs text-neutral-600 dark:text-neutral-300">
                  Last checked {date.format(new Date(posting.last_checked_at))}
                  {posting.first_published && <> · Posted {date.format(new Date(posting.first_published))}</>}
                  {" "}· Source: {posting.source === "greenhouse" ? "Greenhouse job board" : posting.source === "lever" ? "Lever job board" : posting.source}
                </p>
              </div>
              <a href={posting.application_url!} target="_blank" rel="noopener noreferrer"
                aria-label={`Apply for ${posting.title ?? "this role"} at ${posting.employer}, opens the official posting in a new tab`}
                className="rounded-md bg-lime-300 px-3 py-2 text-sm font-semibold text-neutral-950 hover:bg-lime-400">
                Apply on employer site
              </a>
            </li>
          ))}
        </ul>
      )}
      {results.length > limit && (
        <button type="button" className="mt-5 rounded-md border border-neutral-400/50 px-4 py-2 font-semibold"
          onClick={() => setLimit((count) => count + PAGE_SIZE)}>Show more openings</button>
      )}
    </section>
  );
}
