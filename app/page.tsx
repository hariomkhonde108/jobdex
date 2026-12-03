import Link from "next/link";
import { ScanLine } from "lucide-react";
import Directory from "./directory";
import { companies, directoryFacets } from "./catalog";
import majorEmployers from "@/data/local-directory/major-employers.json";

export default function Home() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-10 sm:px-12">
      <header className="flex items-center justify-between gap-4 border-b border-neutral-400/30 pb-6">
        <div className="flex items-center gap-3 text-xl font-bold">
          <span className="rounded-md bg-lime-300 p-2 text-neutral-950"><ScanLine aria-hidden="true" size={20} /></span>
          Jobdex
        </div>
        <nav aria-label="Main navigation" className="flex gap-1">
          <Link href="/jobs" className="rounded-md px-3 py-2 text-sm font-semibold hover:bg-neutral-500/10">Live openings in India (pilot)</Link>
          <Link href="/tools" className="rounded-md px-3 py-2 text-sm font-semibold hover:bg-neutral-500/10">Career tools</Link>
        </nav>
      </header>
      <section className="max-w-3xl py-14 sm:py-20">
        <p className="mb-5 font-medium">Every company. One index.</p>
        <h1 className="text-5xl leading-[1.03] font-semibold tracking-tight sm:text-7xl">Discover companies you didn&apos;t know existed.</h1>
        <p className="mt-7 max-w-xl text-xl">The open index of company career pages. Find your next opportunity and apply directly.</p>
        <ul aria-label="Featured career pages" className="mt-6 flex flex-wrap gap-2">
          {majorEmployers.slice(0, 6).map(({ name, career_url }) => (
            <li key={name}>
              <a href={career_url} target="_blank" rel="noopener noreferrer"
                aria-label={name + " career page, opens in a new tab"}
                className="inline-block rounded-full border border-neutral-400/40 px-3 py-1.5 text-sm font-medium hover:border-lime-500">
                {name}
              </a>
            </li>
          ))}
        </ul>
      </section>
      <Directory initialCompanies={companies.slice(0, 50)} total={companies.length} facets={directoryFacets} />
      <footer className="mt-8 border-t border-neutral-400/30 pt-5 text-sm">
        <Link href="/data-credits" className="underline">Data credits</Link>
      </footer>
    </main>
  );
}
