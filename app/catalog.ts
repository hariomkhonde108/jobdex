import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { cityKey, companyKey, type CareerProgram, type Company, type Location } from "./company";
import publicConfirmed from "@/data/local-directory/companies.json";
import publicDiscovered from "@/data/local-directory/discovered.json";
import openJobs from "@/data/local-directory/openjobs.json";
import lastRound from "@/data/local-directory/last-round.json";
import additionalBoards from "@/data/local-directory/additional-boards.json";
import majorEmployers from "@/data/local-directory/major-employers.json";
import publicPlacement from "@/data/local-directory/placement-employers.json";
import publicLocations from "@/data/local-directory/company-locations.json";
import sectorData from "@/data/local-directory/company-sectors.json";
import fundedEmployers from "@/data/local-directory/funded-employers.json";
import programData from "@/data/local-directory/career-programs.json";
import communityData from "@/data/community/companies.json";

type DirectoryRow = Pick<Company, "name" | "career_url" | "verification"> & { locations?: Location[]; aliases?: string[]; sector?: string };
type LocationRecord = { countries?: string[]; locations?: Location[] };

/**
 * Optional private overlay. Rows from user-supplied sources whose publication rights are not
 * established live in the git-ignored local-data/directory folder (same file names as
 * data/local-directory). They are merged only when that folder exists, so the public
 * repository builds from public snapshots alone.
 */
const PRIVATE_DIR = path.join(process.cwd(), "local-data", "directory");
function privateData<T>(name: string, fallback: T): T {
  const file = path.join(PRIVATE_DIR, name);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, "")) as T : fallback;
}

const confirmed: DirectoryRow[] = [...(publicConfirmed as DirectoryRow[]), ...privateData<DirectoryRow[]>("companies.json", [])];
const discovered: DirectoryRow[] = [...(publicDiscovered as DirectoryRow[]), ...privateData<DirectoryRow[]>("discovered.json", [])];
const placementEmployers: DirectoryRow[] = [
  ...(publicPlacement as DirectoryRow[]), ...privateData<DirectoryRow[]>("placement-employers.json", []),
];
const locationData: Record<string, LocationRecord> = {
  ...(publicLocations as Record<string, LocationRecord>), ...privateData<Record<string, LocationRecord>>("company-locations.json", {}),
};

const locationsByCompany = new Map<string, LocationRecord>(Object.entries(locationData));
const sectorsByCompany = new Map(Object.entries(sectorData));
const fundedSectors = new Map(fundedEmployers.map(({ name, sector }) => [companyKey(name), sector]));
const programsByCompany = new Map<string, CareerProgram[]>(Object.entries(programData));
const majorKeys = new Set(majorEmployers.map(({ name }) => companyKey(name)));
const campusKeys = new Set(placementEmployers.map(({ name }) => companyKey(name)));
const baseCurated = [...majorEmployers, ...placementEmployers];
const baseKeys = new Set(baseCurated.map(({ name }) => companyKey(name)));
const fundedByCompany = new Map(fundedEmployers.map((row) => [companyKey(row.name), row.backers.map(({ name }) => name)]));
const curated = [...baseCurated, ...fundedEmployers.filter(({ name }) => !baseKeys.has(companyKey(name)))];
const curatedKeys = new Set(curated.flatMap(({ name, aliases = [] }: { name: string; aliases?: string[] }) => [name, ...aliases].map(companyKey)));
const curatedUrls = new Set(curated.map(({ career_url }) => career_url));
// First occurrence wins: the private overlay can repeat public rows (for example the pilot).
const seenKeys = new Set(curatedKeys);
const seenUrls = new Set(curatedUrls);
// Community records are validated by scripts/validate_community.py; their career page has not
// yet been checked by Jobdex, so they are labelled pending until the re-verification run confirms them.
const community: DirectoryRow[] = (communityData as Omit<DirectoryRow, "verification">[]).map(
  ({ name, career_url, locations, aliases, sector }) => ({ name, career_url, verification: "source_listed", locations, aliases, sector }),
);
const previous = [...confirmed, ...discovered, ...community, ...openJobs.companies, ...lastRound.companies, ...additionalBoards.companies].filter(
  ({ name, career_url }) => {
    const key = companyKey(name);
    if (seenKeys.has(key) || seenUrls.has(career_url)) return false;
    seenKeys.add(key);
    seenUrls.add(career_url);
    return true;
  },
);
const rows: DirectoryRow[] = [...curated, ...previous];

export const companies = rows.map(({ name, career_url, verification, locations, aliases, sector }): Company => {
  const key = companyKey(name);
  const sourced = locationsByCompany.get(key);
  const knownCities = locations ?? sourced?.locations ?? [];
  const countries = [...new Set([
    ...(sourced?.countries ?? []), ...knownCities.map((location) => location.country),
  ])].sort();
  return {
    name, career_url, verification, countries, locations: knownCities, aliases,
    featured: majorKeys.has(key), campus: campusKeys.has(key) || undefined,
    sector: sector ?? fundedSectors.get(key) ?? sectorsByCompany.get(key), programs: programsByCompany.get(name),
    backers: fundedByCompany.get(key),
  };
}).sort((a, b) => a.name.localeCompare(b.name, "en"));

export const directoryFacets = {
  hasCampus: companies.some((company) => company.campus),
  backers: [...new Set(companies.flatMap((company) => company.backers ?? []))].sort(),
  countries: [...new Set(companies.flatMap((company) => company.countries))].sort(),
  sectors: [...new Set(companies.flatMap((company) => company.sector ? [company.sector] : []))].sort(),
  cities: [...new Map(companies.flatMap((company) => company.locations.flatMap(({ country, cities }) =>
    cities.map((city) => [cityKey(country, city), { country, city }] as const)
  ))).values()].sort((a, b) => a.city.localeCompare(b.city) || a.country.localeCompare(b.country)),
};
