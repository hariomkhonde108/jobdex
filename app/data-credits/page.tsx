import type { Metadata } from "next";
import Link from "next/link";
import lastRound from "@/data/local-directory/last-round.json";

export const metadata: Metadata = { title: "Data credits · Jobdex" };

export default function DataCredits() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Link href="/" className="text-xl font-bold">Jobdex</Link>
      <h1 className="mt-10 text-4xl font-semibold tracking-tight">Data credits</h1>
      <section className="mt-8 border-t border-neutral-400/30 pt-6">
        <h2 className="text-xl font-semibold">ATS Company Directory</h2>
        <p className="mt-2">
          LastRound AI published the underlying board records under{" "}
          <a className="underline" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
          Jobdex converted vendor slugs into career-page links and removed duplicates.
          These links show as pending verification until Jobdex confirms them.
        </p>
        <ul className="mt-4 flex flex-wrap gap-4 text-sm">
          <li><a className="underline" href={lastRound.source}>Dataset and DOI</a></li>
          <li><a className="underline" href="https://lastroundai.com/blog/salary-transparency-study-2026">Publisher study</a></li>
        </ul>
      </section>
      <section className="mt-8 border-t border-neutral-400/30 pt-6">
        <h2 className="text-xl font-semibold">StoreSignal ATS job boards directory</h2>
        <p className="mt-2">
          StoreSignal published its snapshot under{" "}
          <a className="underline" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
          Jobdex selected and deduplicated employer board links from that snapshot.
        </p>
        <a className="mt-4 inline-block text-sm underline" href="https://github.com/storesignalhq/ats-job-boards">StoreSignal source directory</a>
      </section>
      <section className="mt-8 border-t border-neutral-400/30 pt-6">
        <h2 className="text-xl font-semibold">Open ATS directory</h2>
        <p className="mt-2">
          Additional named boards come from the{" "}
          <a className="underline" href="https://github.com/moonie0201/ats-directory">Moonie ATS directory</a>
          {" "}under <a className="underline" href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</a>.
        </p>
      </section>
      <section className="mt-8 border-t border-neutral-400/30 pt-6">
        <h2 className="text-xl font-semibold">Live openings pilot</h2>
        <p className="mt-2">
          Current openings on the <Link href="/jobs" className="underline">live openings page</Link> come from employers&apos;
          public boards through the{" "}
          <a className="underline" href="https://developers.greenhouse.io/job-board.html">Greenhouse Job Board API</a>.
          Each posting links to the employer&apos;s official application page.
        </p>
      </section>
    </main>
  );
}
