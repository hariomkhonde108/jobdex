import type { Metadata } from "next";
import Link from "next/link";
import { ScanLine } from "lucide-react";
import { coverage } from "../live-jobs";
import { loadLiveJobs } from "./load";
import LiveJobs from "./live-jobs-list";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Live openings in India (pilot) · Jobdex",
  description: "Current openings from employer-managed job boards, filtered by each posting's published location and eligibility.",
};

const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export default function JobsPage() {
  const data = loadLiveJobs();
  const stats = coverage(data);
  const failed = data.boards.filter((board) => board.status === "failed");
  const empty = data.boards.filter((board) => board.status === "ok" && board.total_openings === 0);
  return (
    <main className="mx-auto max-w-5xl px-6 py-10 sm:px-12">
      <header className="flex items-center justify-between gap-4 border-b border-neutral-400/30 pb-6">
        <Link href="/" className="flex items-center gap-3 text-xl font-bold">
          <span className="rounded-md bg-lime-300 p-2 text-neutral-950"><ScanLine aria-hidden="true" size={20} /></span>
          Jobdex
        </Link>
        <nav aria-label="Main navigation" className="flex gap-1">
          <Link href="/" className="rounded-md px-3 py-2 text-sm font-semibold hover:bg-neutral-500/10">Company directory</Link>
          <Link href="/tools" className="rounded-md px-3 py-2 text-sm font-semibold hover:bg-neutral-500/10">Career tools</Link>
        </nav>
      </header>
      <section className="max-w-3xl py-10">
        <p className="mb-3 text-sm font-semibold uppercase tracking-wide">Pilot</p>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Live openings in India</h1>
        <p className="mt-4 text-lg">
          Current postings read from employer-managed job boards. Jobdex matches each posting on its own published
          location and eligibility, not the employer&apos;s headquarters. A plain &ldquo;Remote&rdquo; label does not count as open to India.
          Apply on the employer&apos;s official page.
        </p>
      </section>

      <LiveJobs postings={data.postings} />

      <section className="mt-10 border-t border-neutral-400/30 pt-6 text-sm" aria-labelledby="coverage-heading">
        <h2 id="coverage-heading" className="text-lg font-semibold">Pilot coverage</h2>
        <p className="mt-2">
          {stats.checked} employer boards checked{data.generatedAt ? `, last run ${dateTime.format(new Date(data.generatedAt))} IST` : ""}:{" "}
          {stats.ok} checked successfully ({stats.zeroOpenings} of them had no openings at all) and {stats.failed} could not be checked.
          {" "}{stats.postings} postings in India or open to remote work from India.
        </p>
        <p className="mt-2 text-neutral-600 dark:text-neutral-300">
          Source: {data.sources.map((source) => (
            <span key={source.board_selection}>
              <a href={source.documentation} target="_blank" rel="noopener noreferrer" className="underline">{source.name}</a> ({source.board_selection}){" "}
            </span>
          ))}
          This pilot covers one applicant tracking system. Many employers, including most Indian internship programs, are not included yet, so
          use the <Link href="/" className="underline">company directory</Link> to find career pages year-round.
        </p>
        {empty.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer font-semibold">Checked, no openings right now ({empty.length})</summary>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              {empty.map((board) => (
                <li key={board.board_token}>
                  <a href={board.career_url} target="_blank" rel="noopener noreferrer" className="underline"
                    aria-label={`${board.employer} career page, opens in a new tab`}>{board.employer}</a>
                  {board.last_success_at && <span className="text-neutral-600 dark:text-neutral-300"> · checked {dateTime.format(new Date(board.last_success_at))}</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
        {failed.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer font-semibold">Could not be checked ({failed.length})</summary>
            <p className="mt-2 text-neutral-600 dark:text-neutral-300">
              A failed check is not the same as no openings. Previously found postings from these boards are kept with their last successful check date.
            </p>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              {failed.map((board) => (
                <li key={board.board_token}>
                  <a href={board.career_url} target="_blank" rel="noopener noreferrer" className="underline"
                    aria-label={`${board.employer} career page, opens in a new tab`}>{board.employer}</a>
                  <span className="text-neutral-600 dark:text-neutral-300"> · {board.error ?? "error"}{board.last_success_at ? `, last success ${dateTime.format(new Date(board.last_success_at))}` : ", never checked successfully"}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      <footer className="mt-8 border-t border-neutral-400/30 pt-5 text-sm">
        <Link href="/data-credits" className="underline">Data credits</Link>
      </footer>
    </main>
  );
}
