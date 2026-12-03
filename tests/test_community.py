import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from validate_community import existing_directory, validate  # noqa: E402

EXISTING = ({"acme"}, {"acme.example/careers"}, {"India", "Germany"}, {"Technology", "Finance"})


def record(**changes):
    row = {"name": "Example Labs", "career_url": "https://example.com/careers", "website": "https://example.com",
           "source": "https://example.com/about", "locations": [{"country": "India", "cities": ["Bengaluru"]}],
           "sector": "Technology"}
    row.update(changes)
    return {key: value for key, value in row.items() if value is not None}


class CommunityValidationTests(unittest.TestCase):
    def test_valid_employer_and_ats_board_pass(self):
        self.assertEqual(validate([record()], EXISTING), [])
        board = record(name="Board Co", career_url="https://jobs.lever.co/boardco", website="https://boardco.example")
        self.assertEqual(validate([board], EXISTING), [])

    def test_required_fields_and_https(self):
        problems = validate([record(source=None), record(name="Plain", career_url="http://plain.example/careers",
                                                         website="https://plain.example")], EXISTING)
        self.assertTrue(any("missing source" in p for p in problems))
        self.assertTrue(any("career_url must be an absolute https://" in p for p in problems))

    def test_job_boards_and_foreign_domains_rejected(self):
        problems = validate([
            record(name="Board", career_url="https://www.linkedin.com/company/board/jobs"),
            record(name="Elsewhere", career_url="https://other.example/careers"),
        ], EXISTING)
        self.assertTrue(any("job board" in p for p in problems))
        self.assertTrue(any("employer's website domain" in p for p in problems))

    def test_duplicates_against_directory_and_within_file(self):
        problems = validate([
            record(name="ACME"),
            record(name="Fresh", career_url="https://acme.example/careers/", website="https://acme.example"),
            record(name="Twice", career_url="https://twice.example/jobs", website="https://twice.example"),
            record(name="Twice", career_url="https://twice.example/jobs", website="https://twice.example"),
        ], EXISTING)
        self.assertTrue(any("already in the directory; open an issue" in p for p in problems))
        self.assertTrue(any("career page is already in the directory" in p for p in problems))
        self.assertTrue(any("duplicate employer within" in p for p in problems))

    def test_vocabulary_and_personal_fields(self):
        problems = validate([record(sector="Tech", locations=[{"country": "Bharat"}], email="me@example.com")], EXISTING)
        self.assertTrue(any("unknown sector" in p for p in problems))
        self.assertTrue(any("unknown country" in p for p in problems))
        self.assertTrue(any("unsupported field(s) email" in p for p in problems))

    def test_real_directory_vocabulary_loads(self):
        names, urls, countries, sectors = existing_directory()
        self.assertGreater(len(urls), 20000)
        self.assertIn("India", countries)
        self.assertIn("Technology", sectors)


if __name__ == "__main__":
    unittest.main()
