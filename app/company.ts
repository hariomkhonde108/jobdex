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
