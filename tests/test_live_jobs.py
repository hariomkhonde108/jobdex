import json
import unittest

from jobdex.http import Page
from jobdex.live_jobs import (
    board_token, classify_location, description_eligibility, field_eligibility,
    is_software_internship, run,
)

API = "https://boards-api.greenhouse.io/v1/boards/"
T1 = "2026-12-04T00:00:00+00:00"
T2 = "2026-12-05T00:00:00+00:00"


def board(token, employer=None):
    return {"employer": employer or token.title(), "board_token": token,
            "career_url": f"https://job-boards.greenhouse.io/{token}"}


def job(job_id, title, location, **extra):
    return {"id": job_id, "title": title, "location": {"name": location},
            "absolute_url": f"https://job-boards.greenhouse.io/acme/jobs/{job_id}", **extra}


class FixtureCrawler:
    def __init__(self, pages):
        self.pages = pages
        self.requested = []

    def get(self, url):
        self.requested.append(url)
        value = self.pages.get(url)
        if isinstance(value, Exception):
            raise value
        if value is None:
            return Page(url, 404, '{"status":404,"error":"Job not found"}', "application/json")
        return Page(url, 200, json.dumps(value), "application/json")


class ClassificationTests(unittest.TestCase):
    def test_location_classes(self):
        cases = {
            "Bengaluru, India": "bengaluru",
            "Bangalore": "bengaluru",
            "Mumbai, India; Remote - California": "india",
            "Remote - India": "remote_india",
            "India (Remote)": "remote_india",
            "Remote": "remote_unqualified",
            "Remote - APAC": "remote_unqualified",
            "Remote - US": None,
            "Remote - California": None,
            "Indianapolis, Indiana": None,
            "San Francisco, California": None,
            "": None,
        }
        for location, expected in cases.items():
            with self.subTest(location=location):
                self.assertEqual(classify_location(location), expected)

    def test_software_internship_uses_word_boundaries(self):
        self.assertTrue(is_software_internship("Software Engineer Intern (2027)"))
        self.assertTrue(is_software_internship("Data Science Internship"))
        self.assertFalse(is_software_internship("International Accounts Payable Manager"))
        self.assertFalse(is_software_internship("Product Design Intern"))
        self.assertFalse(is_software_internship("Senior Software Engineer - Database Engine Internals"))
        # Real titles seen in the pilot that mention AI/tech but are not software work.
        self.assertFalse(is_software_internship("Hardware Intern — Robotics & AI"))
        self.assertFalse(is_software_internship("IT Intern – Gadget & Tech Support Operations"))
        self.assertFalse(is_software_internship("Product Management Intern – AI & Analytics"))
        self.assertTrue(is_software_internship("QA Interns || Robotics"))

    def test_eligibility_evidence_must_name_india_explicitly(self):
        self.assertEqual(field_eligibility([{"name": "Base Country", "value": ["India"]}]), "Base Country: India")
        self.assertIsNone(field_eligibility([{"name": "Employment Type", "value": "India"}]))
        self.assertIsNone(field_eligibility([{"name": "Base Country", "value": ["United States"]}]))
        positive = "&lt;p&gt;This is a remote role open to candidates based in India.&lt;/p&gt;"
        self.assertEqual(description_eligibility(positive), "This is a remote role open to candidates based in India.")
        for text in ("<p>We have offices in India and the US. This role is remote.</p>",
                     "<p>This remote role is not open to candidates in India.</p>",
                     "<p>Fully remote team.</p>"):
            with self.subTest(text=text):
                self.assertIsNone(description_eligibility(text))

    def test_board_token_parsing(self):
        self.assertEqual(board_token("https://job-boards.greenhouse.io/Acme"), "acme")
        self.assertEqual(board_token("https://boards.greenhouse.io/acme/jobs/1"), "acme")
        self.assertIsNone(board_token("https://acme.example/careers"))
        self.assertIsNone(board_token("https://greenhouse.io.evil.example/acme"))


class RunTests(unittest.TestCase):
    def fixture(self):
        return {
            API + "acme/jobs": {"jobs": [
                job(1, "Software Engineer Intern", "Bengaluru, India"),
                job(1, "Software Engineer Intern", "Bengaluru, India"),  # duplicate posting ID
                job(2, "Account Executive", "Mumbai, India"),
                job(3, "Software Engineer Intern", "San Francisco, California"),
                job(4, "Backend Engineering Intern", "Remote"),
                job(5, "ML Research Intern", "Remote", metadata=[{"name": "Base Country", "value": ["India"]}]),
                job(6, "Data Intern", "Remote"),
                job(7, "Senior Engineer", "Remote"),
            ]},
            API + "acme/jobs/4": {"content": "&lt;p&gt;Fully remote team across many time zones.&lt;/p&gt;"},
            API + "acme/jobs/6": {"content": "&lt;p&gt;Remote role open to applicants residing in India.&lt;/p&gt;"},
            API + "quiet/jobs": {"jobs": [], "meta": {"total": 0}},
        }

    def test_records_postings_and_board_outcomes(self):
        crawler = FixtureCrawler(self.fixture())
        result = run([board("acme"), board("quiet"), board("gone")], crawler, now=T1)
        by_token = {b["board_token"]: b for b in result["boards"]}
        self.assertEqual(by_token["quiet"]["status"], "ok")
        self.assertEqual(by_token["quiet"]["total_openings"], 0)
        self.assertEqual(by_token["quiet"]["last_success_at"], T1)
        self.assertEqual(by_token["gone"]["status"], "failed")
        self.assertEqual(by_token["gone"]["error"], "HTTP 404")
        self.assertIsNone(by_token["gone"]["last_success_at"])

        postings = {p["posting_id"]: p for p in result["postings"]}
        self.assertEqual(sorted(postings), ["1", "2", "4", "5", "6"])  # deduplicated, out-of-scope dropped
        self.assertEqual(postings["1"]["india_match"], "bengaluru")
        self.assertTrue(postings["1"]["software_internship"])
        self.assertFalse(postings["2"]["software_internship"])
        self.assertEqual(postings["4"]["india_match"], "remote_unclear")
        self.assertIsNone(postings["4"]["eligibility"])
        self.assertEqual(postings["5"]["india_match"], "remote_india")
        self.assertEqual(postings["5"]["eligibility_source"], "posting field")
        self.assertEqual(postings["6"]["eligibility_source"], "job description")
        self.assertEqual(postings["1"]["application_url"], "https://job-boards.greenhouse.io/acme/jobs/1")
        self.assertEqual(postings["1"]["last_checked_at"], T1)
        self.assertNotIn(API + "acme/jobs/7", crawler.requested)  # non-internship remote roles skipped

    def test_failed_recheck_keeps_previous_postings_and_success_time(self):
        first = run([board("acme")], FixtureCrawler(self.fixture()), now=T1)
        second = run([board("acme")], FixtureCrawler({API + "acme/jobs": OSError("timed out")}), first, now=T2)
        record = second["boards"][0]
        self.assertEqual(record["status"], "failed")
        self.assertEqual(record["last_attempt_at"], T2)
        self.assertEqual(record["last_success_at"], T1)
        self.assertEqual(second["postings"], first["postings"])

    def test_successful_recheck_with_zero_openings_clears_postings(self):
        first = run([board("acme")], FixtureCrawler(self.fixture()), now=T1)
        second = run([board("acme")], FixtureCrawler({API + "acme/jobs": {"jobs": []}}), first, now=T2)
        self.assertEqual(second["boards"][0]["status"], "ok")
        self.assertEqual(second["boards"][0]["total_openings"], 0)
        self.assertEqual(second["postings"], [])

    def test_india_board_token_excludes_indiana(self):
        from jobdex.live_jobs import INDIA_TOKEN
        self.assertTrue(INDIA_TOKEN.search("sadaindia"))
        self.assertTrue(INDIA_TOKEN.search("bluevineindia"))
        self.assertFalse(INDIA_TOKEN.search("vpaindianamg"))
        self.assertFalse(INDIA_TOKEN.search("indianapoliscolts"))

    def test_transient_network_error_is_retried_once(self):
        class Flaky(FixtureCrawler):
            def get(self, url):
                if not self.requested:
                    self.requested.append(url)
                    raise OSError("getaddrinfo failed")
                return super().get(url)

        result = run([board("quiet")], Flaky(self.fixture()), now=T1)
        self.assertEqual(result["boards"][0]["status"], "ok")

    def test_unexpected_payload_is_a_failed_check(self):
        result = run([board("acme")], FixtureCrawler({API + "acme/jobs": {"error": "nope"}}), now=T1)
        self.assertEqual(result["boards"][0]["status"], "failed")


if __name__ == "__main__":
    unittest.main()
