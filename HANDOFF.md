# Handoff

Updated 2026-12-04. This branch (`public-sprint`, based on GitHub `main` @ 60fedd7) is the public-safe version of the project. Nothing has been committed, pushed or deployed.

## Direction (agreed)
- **What:** an open-source, worldwide index of official employer career pages that people contribute to by pull request, with a website generated from the repository.
- **Money:** free for students. Grow first; add GitHub Sponsors or Open Collective and clearly labelled sponsor slots once there's traffic. Sponsorship never changes ranking or verification.
- **Size:** keep more than 20,000 career pages, then grow from open sources.
- **Private data:** privately supplied workbooks and placement notes never enter the repository.

## State of this branch
- **Directory:** 21,780 career pages, all from the open snapshots (OpenJobs MIT; LastRound and StoreSignal CC BY 4.0; Moonie CC0) plus the curated major and funded employers.
- **Private overlay:** `app/catalog.ts` merges the git-ignored `local-data/directory/*.json` only when it exists, so the public build needs nothing private.
- **Search:**
  - synonyms such as Bangalore and Bengaluru, or software and technology
  - role words like "internship" are reported rather than required, and filler words are ignored
  - every filter option shows a count, and zero-result options are hidden or disabled
  - removable chips for each word and filter, plus "Keep only {country}"
  - filters are saved in the URL
  - low-result recovery suggestions, each showing how many results it gives
  - companies with no recorded location only appear behind an explicit option, outside confirmed country results
- **Live openings pilot** (`/jobs`, `jobdex/live_jobs.py`):
  - Greenhouse boards for employers with a recorded India location.
  - Each check is recorded as succeeded, succeeded with zero openings, or failed. A failed check keeps the previous postings and their last-success time.
  - Locations are judged from the posting itself; a bare "Remote" goes under "eligibility unclear".
  - Last run: 130 boards (102 ok, 4 with zero openings, 28 not found) and 1,066 India or India-remote postings. Only **1** is a software internship in Bengaluru or remote from India.
- **Checks passing:** `npm test` (9 search + 3 live-jobs Node tests, 15 Python tests), `npm run build`, type check. A scan for secrets and private data over all 65 publishable files is clean.

## Before making the repository public
1. Review the diff on this branch, then commit and push it (not done yet).
2. Optionally run `gitleaks detect` (not installed on this machine). A manual pattern scan was clean, and history is the single sanitized commit.
3. Flip the repository to public on GitHub (Settings → General → Danger zone).

## Next steps (in order)
1. **Contribution model (done on this branch):**
   - `CONTRIBUTING.md`, issue templates ("Add a company", "Fix or remove an entry") and a PR template
   - `data/community/companies.json` with `scripts/validate_community.py`: required fields, https, employer domain or ATS only, no job boards, no duplicates against the directory, known country and sector spellings, personal fields rejected. Records appear as "Pending verification".
   - `.github/workflows/ci.yml`: validator, typecheck, tests, build, and directory-count guard (`data/directory-count.json`, 1% tolerance)
   - `.github/workflows/verify-community.yml`: fetches submitted pages with the robots-aware crawler
   - Still to do: one-record-per-file data, if pull request conflicts become a problem
2. **Weekly re-verification Action** on a rotating slice of links.
3. **SEO pages:** `/company/[slug]` and `/country/[country]`, statically generated, with "Edit on GitHub" links.
4. **Growth beyond 21.8k:**
   - Wikidata (CC0) employers with official websites, run through the crawler's careers-page discovery
   - Lever, Ashby and SmartRecruiters boards from the open ATS directories
5. **Live openings:**
   - run `--all-directory`
   - add Lever and Ashby feeds
   - then one India hiring system (Darwinbox, Keka or Zoho Recruit), where most Indian internships are posted
6. **Launch:** Show HN, r/developersIndia, r/cscareerquestions, college placement cells. Use privacy-friendly analytics (Plausible or Umami).
