# Jobdex implementation plan

**Every company. One index.**

Jobdex indexes employers and sends visitors directly to employer-controlled career destinations. The directory starts with India. Browsing, search and bookmarks require no account.

| Phase | Work | Exit criteria |
| --- | --- | --- |
| 1. Foundation | Next.js App Router and Tailwind scaffold, Supabase migration, source registry, Python discovery and verification, exports and tests | Reproducible install, tested ingestion and a reviewed pilot with traceable evidence |
| 2. First 1,000 | Import Indian employer leads from open datasets and approved directory exports, add independently researched employers, review misses and duplicates, load verified records into Supabase | 1,000 distinct employer records with verified career URLs, timestamps and provenance |
| 3. Directory | Server-rendered search and profiles, URL-backed industry/location/type filters, recently added, localStorage bookmarks, responsive lime-accent design and dark mode using shadcn/ui and Lucide. Add anonymous submissions and broken-link reports behind server-side validation and rate limits | Mobile and keyboard browsing, persisted bookmarks, clean empty states and private moderation queues |
| 4. Launch | Stable category URLs, sitemap with verified profiles, canonical metadata, cache and pagination checks, GitHub Actions rechecks and Vercel deploy | Production smoke tests, moderation flow, broken-link triage, and indexed canonical pages |
| 5. Expansion | Add country-specific sources and review capacity, expand past 5,000 verified employers | Track verification age, source yield and market coverage |

## Data flow

Approved source or reviewed manual research → normalized employer candidates → official-site links or reviewed URL → bounded HTTP verification → private snapshot → verified JSON and CSV → reviewed Supabase import.

The source registry documents the reuse basis and the candidate row records its origin. Multiple sub-brands on one host and cross-domain employer sites require review before scaling. An ATS hostname identifies the provider. Employer evidence establishes which board belongs to which company. HTTP success only establishes reachability. Unknown factual metadata remains null.

At 1,000 records, use PostgreSQL full-text search and indexed filters with server-side pagination. Keep bookmarks client-local and keep moderation tables out of anonymous reads. Use Vercel caching for stable public routes and stagger scheduled verification by URL age and host budget. Keep live openings, funding, alerts, watchlists, internships and application tracking outside the MVP.

## Project structure

- `app/` contains the Next.js entry point and global Tailwind styles.
- `supabase/migrations/` defines the directory and private moderation intake.
- `jobdex/` contains source adapters, candidate normalization, discovery and the CLI.
- `data/` contains the source registry and manual pilot.
- `tests/` covers ingestion with offline HTTP fixtures.
- `docs/` contains the sources and implementation plan.

A verified official career page remains visible even when the employer has zero open roles. Do not collect or filter on vacancy counts for the directory.
