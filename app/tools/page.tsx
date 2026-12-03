import type { Metadata } from "next";
import Link from "next/link";
import { Code2 } from "lucide-react";

export const metadata: Metadata = {
  title: "Career tools · Jobdex",
  description: "Open-source tools for finding roles, preparing applications, and tracking your job search.",
};

const sections = [
  {
    title: "Application automation",
    tools: [
      { name: "AIHawk", url: "https://github.com/feder-cr/Jobs_Applier_AI_Agent",
        description: "External project for automating parts of a job application. Review supported sites and submission behavior before running it." },
    ],
  },
  {
    title: "Internships and new-grad roles",
    tools: [
      { name: "Simplify Summer 2027 Internships", url: "https://github.com/SimplifyJobs/Summer2027-Internships",
        description: "Browse summer 2027 internships in software engineering, data science, AI, quant, product, and hardware." },
      { name: "Simplify New-Grad Positions", url: "https://github.com/SimplifyJobs/New-Grad-Positions",
        description: "Find full-time software engineering, quant, and product roles for new graduates." },
      { name: "Summer, Fall, and Spring Tech Internships", url: "https://github.com/vanshb03/Summer2027-Internships",
        description: "Browse tech internships across multiple academic and recruiting cycles." },
      { name: "2027 SWE College Jobs", url: "https://github.com/speedyapply/2027-SWE-College-Jobs",
        description: "Find software engineering internships and new-grad openings in one list." },
      { name: "India Internship Tracker", url: "https://github.com/Sarthzk/internship-tracker",
        description: "Find tech internships in India collected from company career pages." },
    ],
  },
  {
    title: "Find and evaluate roles",
    tools: [
      { name: "Career-Ops", url: "https://github.com/career-ops-hq/career-ops",
        description: "Compare a job posting with your CV, draft application materials, and prepare for interviews." },
      { name: "JobSpy", url: "https://github.com/speedyapply/JobSpy",
        description: "Collect search results from supported job boards. Check the access terms of each board before use." },
    ],
  },
  {
    title: "Prepare your résumé",
    tools: [
      { name: "Resume Matcher", url: "https://github.com/srbhr/Resume-Matcher",
        description: "Tailor résumé and cover letter drafts to a specific job description." },
      { name: "Reactive Resume", url: "https://github.com/Reactive-Resume/Reactive-Resume",
        description: "Build and format a résumé in a browser with customizable templates." },
      { name: "RenderCV", url: "https://github.com/rendercv/rendercv",
        description: "Generate a formatted PDF résumé from a structured text file." },
    ],
  },
  {
    title: "Track applications",
    tools: [
      { name: "JobSync", url: "https://github.com/Gsync/jobsync",
        description: "Track application status, compare roles, and review your résumé in a self-hosted workspace." },
    ],
  },
  {
    title: "Monitor employer job boards",
    tools: [
      { name: "Jobhunt Agent", url: "https://github.com/teslavr/jobhunt-agent",
        description: "Read public hiring feeds, score roles against your profile, and draft application materials." },
      { name: "Job Radar", url: "https://github.com/Vadim2090/job-radar",
        description: "Run a self-hosted feed monitor with configurable filters, relevance scoring, and digest reports." },
      { name: "ATS Watcher", url: "https://github.com/yuanhuanghuang/ats-watcher",
        description: "Monitor Greenhouse, Ashby, and Lever boards and email alerts for new matching roles." },
    ],
  },
];

export default function ToolsPage() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-10 sm:px-12">
      <nav aria-label="Main navigation" className="border-b border-neutral-400/30 pb-6">
        <Link href="/" className="text-xl font-bold">Jobdex</Link>
      </nav>
      <h1 className="mt-12 text-4xl font-semibold tracking-tight sm:text-6xl">Career tools</h1>
      <p className="mt-4 max-w-xl text-lg">Open-source projects for finding roles, preparing applications, and tracking your search.</p>
      <p className="mt-3 max-w-xl text-sm text-neutral-600 dark:text-neutral-300">Review generated materials before submitting them through the employer&apos;s career page.</p>
      <p className="mt-4"><a className="font-medium underline" href="https://github.com/hariomkhonde108/jobdex/blob/main/docs/application-agent.md">Use Jobdex with a coding agent</a></p>
      <div className="mt-12 grid gap-10">
        {sections.map(({ title, tools }) => (
          <section key={title} aria-label={title}>
            <h2 className="mb-4 text-xl font-semibold">{title}</h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {tools.map(({ name, url, description }) => (
                <li key={url} className="rounded-xl border border-neutral-400/40 p-5">
                  <h3 className="text-lg font-semibold">{name}</h3>
                  <p className="mb-4 mt-1 text-neutral-600 dark:text-neutral-300">{description}</p>
                  <a href={url} aria-label={`View ${name} on GitHub`} className="inline-flex items-center gap-2 rounded-md bg-lime-300 px-3 py-2 text-sm font-semibold text-neutral-950 hover:bg-lime-400">
                    <Code2 aria-hidden="true" size={16} />
                    View on GitHub
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
