# Contributing to Jobdex

Jobdex is an open index of official employer career pages. The most useful contributions are missing companies, fixes to broken or wrong entries, and new public sources of career pages or job feeds.

## Add a company

Easiest: open an [Add a company](../../issues/new?template=add-company.yml) issue.

Or open a pull request that adds one record to [`data/community/companies.json`](data/community/companies.json):

```json
{
  "name": "Example Labs",
  "career_url": "https://example.com/careers",
  "website": "https://example.com",
  "source": "https://example.com/about",
  "locations": [{ "country": "India", "cities": ["Bengaluru"] }],
  "sector": "Technology",
  "aliases": ["Example"]
}
```

Rules:
- **`career_url`** must be the employer's own careers page or its applicant tracking system board (Greenhouse, Lever, Ashby, Workday and similar). Job boards and social networks are not accepted.
- **`website`** is the employer's main site.
- **`source`** is a page on the employer's site that supports the locations you list.
- **`locations`, `sector`, `aliases`** are optional. Use the country and sector spellings already shown in the site's filters. Leave a field out rather than guess.
- Do not include personal details, salaries, interview or hiring outcomes, or data you do not have the right to publish.

Before opening the pull request, check your record:

```sh
python scripts/validate_community.py
```

CI runs the same check, then fetches each submitted page with the robots-aware crawler. New entries appear as **Pending verification** until Jobdex confirms the link.

## Fix or remove an entry

Open a [Fix or remove an entry](../../issues/new?template=fix-entry.yml) issue with evidence from the employer's site. Entries from imported datasets are corrected in Jobdex's data rather than upstream. If a pull request removes more than 1% of the directory, CI fails until the count baseline is updated and the removal is explained.

## Add a data source

New sources must be openly licensed (for example CC0, CC BY or MIT) or published by employers for reuse, such as public applicant tracking system job board APIs. Add the import script under `scripts/`, record the source and licence in [`docs/public-data.md`](docs/public-data.md) and on the data credits page, and pin the upstream revision.

## Develop locally

```sh
npm install
npm run dev          # http://localhost:3000
npm test             # search, live openings and ingestion tests (Windows: npm run test:win)
npm run build
npm run check:count  # after a build: fails if the directory shrank by more than 1%
```

Requires Node 22.6+ and Python 3.11+. Code is MIT licensed. Imported data keeps its own licence, listed in [`docs/public-data.md`](docs/public-data.md).
