import csv
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from jobdex.__main__ import main, process
from jobdex.http import Crawler, Page, public_socket, web_url
from jobdex.sources import merge, normalize, read_candidates
from jobdex.verify import ats_provider, verify


HOME = "https://employer.example/"
CAREERS = HOME + "careers"
BOARD = "https://jobs.ashbyhq.com/employer"
NOW = datetime(2026, 12, 3, tzinfo=timezone.utc)


class FixtureCrawler:
    def __init__(self, pages=None):
        self.pages = pages or {}
        self.requested = []

    def get(self, url):
        self.requested.append(url)
        return self.pages.get(url, Page(url, 404, ""))


def lead(**changes):
    return normalize(
        {"name": "Employer", "website_url": HOME, "source_url": "https://source.example/data", **changes},
        "directory", {"kind": "permitted_export"},
    )


class VerificationTests(unittest.TestCase):
    def test_official_link_establishes_ats_ownership(self):
        crawler = FixtureCrawler({
            HOME: Page(HOME, 200, f'<a href="{BOARD}">Careers</a>'),
            BOARD: Page(BOARD, 200, "<title>Employer jobs</title>"),
        })
        self.assertEqual(verify(lead(), crawler), ("verified", BOARD, "ashby", HOME))

    def test_unlinked_directory_hint_never_fetched(self):
        crawler = FixtureCrawler({HOME: Page(HOME, 200, "<title>Employer</title>")})
        self.assertEqual(verify(lead(career_url=BOARD), crawler)[0], "review")
        self.assertEqual(crawler.requested, [HOME, CAREERS])

    def test_homepage_redirect_cannot_verify_unrelated_board(self):
        crawler = FixtureCrawler({
            HOME: Page(HOME, 200, '<a href="/careers">Careers</a>'),
            CAREERS: Page(BOARD, 200, "<title>Jobs</title>"),
        })
        self.assertEqual(verify(lead(), crawler)[0], "review")

    def test_homepage_fallback_and_soft_404_are_held(self):
        for final in (Page(HOME, 200, "<title>Employer</title>"),
                      Page(CAREERS, 200, "<title>404: Not found</title>")):
            crawler = FixtureCrawler({
                HOME: Page(HOME, 200, '<a href="/careers">Careers</a>'), CAREERS: final
            })
            self.assertEqual(verify(lead(), crawler)[0], "review")

    def test_confirmed_gone_destination_is_broken(self):
        crawler = FixtureCrawler({HOME: Page(HOME, 200, '<a href="/careers">Careers</a>')})
        self.assertEqual(verify(lead(), crawler)[0], "broken")

    def test_career_page_with_no_openings_is_still_verified(self):
        crawler = FixtureCrawler({
            HOME: Page(HOME, 200, '<a href="/careers">Careers</a>'),
            CAREERS: Page(CAREERS, 200, "<title>Employer careers</title><p>No open roles currently.</p>"),
        })
        self.assertEqual(verify(lead(), crawler), ("verified", CAREERS, None, HOME))

    def test_conventional_careers_path_requires_employer_and_career_title(self):
        for page, expected in (
            (Page(CAREERS, 200, "<title>Employer careers</title>"), "verified"),
            (Page(HOME, 200, "<title>Employer careers</title>"), "review"),
            (Page(CAREERS, 200, "<title>Employer home</title>"), "review"),
        ):
            with self.subTest(page=page):
                crawler = FixtureCrawler({CAREERS: page})
                self.assertEqual(verify(lead(), crawler)[0], expected)

    def test_ats_detection(self):
        providers = {
            "https://job-boards.greenhouse.io/acme": "greenhouse",
            "https://jobs.eu.lever.co/acme": "lever",
            BOARD: "ashby",
            "https://acme.wd3.myworkdayjobs.com/en-US/jobs": "workday",
            "https://greenhouse.io.employer.example/acme": None,
        }
        for url, provider in providers.items():
            with self.subTest(url=url):
                self.assertEqual(ats_provider(url), provider)


class PipelineTests(unittest.TestCase):
    def test_merge_keeps_provenance_and_preserves_false_and_unknown(self):
        records = merge([lead(remote_friendly=False), lead(
            website_url="http://www.employer.example/", source_url="https://other.example/",
            remote_friendly=True, country="in",
        )])
        self.assertEqual(len(records), 1)
        self.assertIs(records[0].remote_friendly, False)
        self.assertIsNone(records[0].company_size)
        self.assertEqual(records[0].country, "IN")
        self.assertEqual(len(records[0].data_source), 2)

    def test_incremental_refresh_and_stable_ids(self):
        crawler = FixtureCrawler({
            HOME: Page(HOME, 200, '<a href="/careers">Careers</a>'),
            CAREERS: Page(CAREERS, 200, "<title>Employer careers</title>"),
        })
        max_age = timedelta(days=14)
        initial = process([lead()], {}, crawler, NOW, max_age)
        self.assertEqual(crawler.requested, [HOME, CAREERS])
        self.assertEqual(process([lead()], initial, crawler, NOW, max_age), initial)
        self.assertEqual(crawler.requested, [HOME, CAREERS])
        renewed = process([lead(name="Renamed")], initial, crawler, NOW + max_age, max_age)
        key = next(iter(initial))
        self.assertEqual(renewed[key]["record"]["slug"], initial[key]["record"]["slug"])
        self.assertEqual(renewed[key]["record"]["created_at"], NOW.isoformat())
        self.assertEqual(renewed[key]["record"]["last_verified_at"], (NOW + max_age).isoformat())

    def test_source_taxonomy_maps_sourced_labels_without_inventing_missing_fields(self):
        candidate = normalize(
            {"name": "Employer", "website_url": HOME, "industry": "DevTools"},
            "source",
            {"kind": "permitted_export", "url": "https://source.example/data",
             "taxonomy": {"industry": {"devtools": "Developer Tools"}}},
        )
        self.assertEqual(candidate.industry, "Developer Tools")
        self.assertIsNone(candidate.company_type)

    def test_wikidata_adapter(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "source.json"
            path.write_text(json.dumps({"results": {"bindings": [{
                "item": {"value": "https://www.wikidata.org/entity/Q1"},
                "itemLabel": {"value": "Employer"},
                "website": {"value": HOME},
            }]}}))
            candidate, error = next(read_candidates("wikidata", {"kind": "wikidata"}, path))
            self.assertIsNone(error)
            self.assertEqual(candidate.country, "IN")
            self.assertIsNone(candidate.reviewed_url)

    def test_cli_public_exports_exclude_unverified_rows(self):
        crawler = FixtureCrawler({CAREERS: Page(CAREERS, 200, "<title>Careers</title>")})
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            source = path / "leads.csv"
            source.write_text(
                "name,website_url,career_url,source_url\n"
                f"Employer,{HOME},{CAREERS},{CAREERS}\n"
                "Other,https://other.example/,,https://source.example/\n"
                "Invalid,invalid,,https://source.example/\n",
                encoding="utf-8",
            )
            out = path / "exports"
            with patch("jobdex.__main__.Crawler", return_value=crawler):
                main(["--input", f"manual={source}", "--out", str(out), "--contact", "tests@example.com"])
            result = json.loads((out / "companies.json").read_text())
            self.assertEqual([row["name"] for row in result], ["Employer"])
            self.assertIsNone(result[0]["industry"])
            with (out / "companies.csv").open(encoding="utf-8", newline="") as file:
                self.assertEqual([row["name"] for row in csv.DictReader(file)], ["Employer"])
            review = json.loads((out / "review.json").read_text())
            self.assertEqual(len(review["invalid_rows"]), 1)
            self.assertEqual([row["name"] for row in review["candidates"]], ["Other"])


class TransportTests(unittest.TestCase):
    def test_rejects_ambiguous_or_non_web_urls(self):
        for url in ("file:///secrets", "https://example.com:9000/", "https://user@example.com/",
                    "https://example.com\\@evil.example"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                web_url(url)

    def test_private_dns_answers_are_rejected_before_connection(self):
        with patch("jobdex.http.socket.getaddrinfo", return_value=[(2, 1, 6, "", ("127.0.0.1", 443))]):
            with self.assertRaises(ValueError):
                public_socket(("internal.example", 443), 1)

    def test_robots_is_checked_again_at_redirect_destination(self):
        crawler = Crawler("tests@example.com")
        request_pages = {
            "https://employer.example/robots.txt": Page(HOME, 404, ""),
            CAREERS: Page(CAREERS, 302, "", location=BOARD),
            "https://jobs.ashbyhq.com/robots.txt": Page(BOARD, 200, "User-agent: *\nDisallow: /empl*er$"),
        }
        with patch.object(crawler, "_request", side_effect=request_pages.__getitem__) as request:
            with self.assertRaises(PermissionError):
                crawler.get(CAREERS)
            self.assertEqual(request.call_count, 3)


if __name__ == "__main__":
    unittest.main()
