import { cityKey, companyKey, type CareerProgram, type Company, type Location } from "./company";
import confirmed from "@/data/local-directory/companies.json";
import discovered from "@/data/local-directory/discovered.json";
import openJobs from "@/data/local-directory/openjobs.json";
import lastRound from "@/data/local-directory/last-round.json";
import additionalBoards from "@/data/local-directory/additional-boards.json";
import majorEmployers from "@/data/local-directory/major-employers.json";
import placementEmployers from "@/data/local-directory/placement-employers.json";
import locationData from "@/data/local-directory/company-locations.json";
import sectorData from "@/data/local-directory/company-sectors.json";
import fundedEmployers from "@/data/local-directory/funded-employers.json";
import programData from "@/data/local-directory/career-programs.json";

type DirectoryRow = Pick<Company, "name" | "career_url" | "verification"> & { locations?: Location[]; aliases?: string[]; sector?: string };

const locationsByCompany = new Map<string, { countries?: string[]; locations?: Location[] }>(Object.entries(locationData));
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
const previous = [...confirmed, ...discovered, ...openJobs.companies, ...lastRound.companies, ...additionalBoards.companies].filter(
  ({ name, career_url }) => !curatedKeys.has(companyKey(name)) && !curatedUrls.has(career_url),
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
