# Jobdex · Awesome career tools

**Every company. One index.**

Browse employer career pages, filter by location, industry, career stage, verification, and investor, then open the official employer site or its hiring portal. Keep a shortlist in your browser or use your own coding agent to prepare and submit selected applications.

[Agent workflow](docs/application-agent.md) · [Awesome tools](#awesome-career-tools) · [Run locally](#run-locally) · [Deploy on Vercel](#deploy-on-vercel) · [Contribute](CONTRIBUTING.md) · [Data and licensing](#data-and-licensing)

## Ask your agent to help you apply

Open or clone this repository in Claude Code, Codex, or another agent session. Attach your résumé privately and use this prompt.

> Use the Jobdex application workflow in this repository. Ask me the setup questions first, then help me apply only to the roles I specify.

The workflow asks for your résumé, target jobs and constraints, and whether you want a draft, form fill, or submission. It tailors the résumé using your documented experience. If you approve an exact review batch and give the agent browser access, it can fill and submit those applications on supported employer sites. When access or forms require your involvement, it pauses and gives you the next action. See [the full workflow](docs/application-agent.md) and [the Claude Code skill](.claude/skills/jobdex-apply/SKILL.md).

## Awesome career tools

These are independent projects. Review the project's documentation, permissions, and supported sites before using it with personal data.

### Application automation

- [AIHawk](https://github.com/feder-cr/Jobs_Applier_AI_Agent) — External project for automating parts of a job application. Review supported sites and submission behavior before running it.

### Internships and new-grad roles

- [Simplify Summer 2027 Internships](https://github.com/SimplifyJobs/Summer2027-Internships) — Browse summer 2027 internships in software engineering, data science, AI, quant, product, and hardware.
- [Simplify New-Grad Positions](https://github.com/SimplifyJobs/New-Grad-Positions) — Find full-time software engineering, quant, and product roles for new graduates.
- [Summer, Fall, and Spring Tech Internships](https://github.com/vanshb03/Summer2027-Internships) — Browse tech internships across multiple academic and recruiting cycles.
- [2027 SWE College Jobs](https://github.com/speedyapply/2027-SWE-College-Jobs) — Find software engineering internships and new-grad openings in one list.
- [India Internship Tracker](https://github.com/Sarthzk/internship-tracker) — Find tech internships in India collected from company career pages.

### Find and evaluate roles

- [Career-Ops](https://github.com/career-ops-hq/career-ops) — Compare a job posting with your CV, draft application materials, and prepare for interviews.
- [JobSpy](https://github.com/speedyapply/JobSpy) — Collect search results from supported job boards. Check the access terms of each board before use.

### Prepare your résumé

- [Resume Matcher](https://github.com/srbhr/Resume-Matcher) — Tailor résumé and cover letter drafts to a specific job description.
- [Reactive Resume](https://github.com/Reactive-Resume/Reactive-Resume) — Build and format a résumé in a browser with customizable templates.
- [RenderCV](https://github.com/rendercv/rendercv) — Generate a formatted PDF résumé from a structured text file.

### Track applications

- [JobSync](https://github.com/Gsync/jobsync) — Track application status, compare roles, and review your résumé in a self-hosted workspace.

### Monitor employer job boards

- [Jobhunt Agent](https://github.com/teslavr/jobhunt-agent) — Read public hiring feeds, score roles against your profile, and draft application materials.
- [Job Radar](https://github.com/Vadim2090/job-radar) — Run a self-hosted feed monitor with configurable filters, relevance scoring, and digest reports.
- [ATS Watcher](https://github.com/yuanhuanghuang/ats-watcher) — Monitor Greenhouse, Ashby, and Lever boards and email alerts for new matching roles.

## Contribute

Missing a company, or found a broken link? Open an [issue](../../issues/new/choose) or add a record to [`data/community/companies.json`](data/community/companies.json). [CONTRIBUTING.md](CONTRIBUTING.md) explains the rules and the checks CI runs.

## Run locally

Use Node.js 22 or newer and npm. Python 3.11 or newer is needed only for the ingestion tools.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Use npm run build for a production build and npm test for the search, live-openings and ingestion tests (Node 22.6+ and Python 3.11+; on Windows use npm run test:win).

## Live openings pilot (India)

[/jobs](app/jobs/page.tsx) lists current openings imported from employer-managed Greenhouse job boards, separately from the company directory. A role is shown for a place only when the posting itself says so: its published location, or explicit eligibility such as “Remote, India”. An employer’s headquarters or a bare “Remote” label is not enough; those roles are listed under “eligibility unclear”. Each board records whether its last check succeeded, found zero openings or failed, and a failed check keeps the previous postings with their last successful check time.

Refresh the snapshot (about two minutes at one request per second; replace the contact with a real project address):

```sh
python -m jobdex.live_jobs --contact "team@example.org"
```

Add `--all-directory` to check every Greenhouse board in the directory (about 7,000; several hours). Output goes to `data/live-jobs/`; every JSON file there is merged at build time.

## Private local data

Rows from privately supplied sources stay out of the repository. Put them in the git-ignored `local-data/directory/` folder, using the same file names as `data/local-directory/` (`companies.json`, `discovered.json`, `placement-employers.json`, `company-locations.json`). They are merged into local builds only; the public build uses the checked-in snapshots alone.

## Deploy on Vercel

1. Open **New Project** in Vercel and import this GitHub repository.
2. Select **Next.js**, leave the root directory at the repository root, and use Node.js 22 or newer.
3. Click **Deploy**. The bundled directory uses checked-in public snapshots, so the preview build requires no environment variables or Supabase project.

Vercel rebuilds the production deployment when the connected production branch changes. The application agent runs in the applicant's own session. See [Vercel's GitHub deployment guide](https://vercel.com/docs/git/vercel-for-github).

## Data and licensing

Jobdex code is [MIT licensed](LICENSE). Imported datasets retain their listed terms, including CC BY 4.0 notices and source credits. See [data sources](docs/sources.md) and the [data credits page](app/data-credits/page.tsx). Source-listed career pages are labeled **Pending verification**. The public snapshot excludes privately supplied workbooks and workbook-derived entries.

For collection and refresh commands, see [the public data guide](docs/public-data.md). Contributions are welcome. For a directory correction, include the employer's official career page and any supporting source. Keep résumés, personal contact information, and application material out of issues and pull requests.
