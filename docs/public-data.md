# Public data

The shipped directory snapshot combines the independently verified Jobdex pilot, independently sourced major and funded employer pages, and third-party career-board snapshots. Country and city filters use documented locations. Career-stage filters use documented employer programs. User-supplied records belong in a local workspace unless their publication rights are established.

| Snapshot | Terms and provenance |
| --- | --- |
| OpenJobs | [Outscal OpenJobs](https://github.com/outscal/OpenJobs), MIT notice in data/local-directory/OpenJobs-LICENSE.txt |
| LastRound | [LastRound AI ATS Company Directory](https://doi.org/10.6084/m9.figshare.33154145), [publisher study](https://lastroundai.com/blog/salary-transparency-study-2026), CC BY 4.0 |
| StoreSignal | [StoreSignal ATS job boards directory](https://github.com/storesignalhq/ats-job-boards), CC BY 4.0 |
| Moonie | [Moonie ATS directory](https://github.com/moonie0201/ats-directory), CC0 1.0 |
| Live openings (pilot) | [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html): employer-published postings from public boards. Jobdex stores the title, published location, eligibility evidence when stated, the official application URL and check times, and links to the employer’s posting for everything else. |

Jobdex selects and deduplicates records and may derive URLs from published ATS slugs. The associated snapshot files retain the source revision and available source-check dates. Pending verification marks upstream-sourced career pages that still need a Jobdex check.

To check a batch of original employer research with the Python crawler, provide project contact information and follow [the collection source policy](sources.md). The pilot command is:

```sh
python -m jobdex --input manual=data/india-pilot.csv --input manual=data/global-pilot.csv --contact team@example.org
```

For the local directory export, run python scripts/export_directory.py PATH_TO_OUTPUT.csv. For a fresh import, use the --help option on scripts/import_openjobs.py, scripts/import_last_round.py, and scripts/import_additional_boards.py. Import in that order so deduplication checks the previous snapshots. When replacing a dataset, re-export and check the rendered directory before publishing.

The optional Supabase SQL migration is included for backed deployments. The bundled site reads repository snapshots and runs without it.
