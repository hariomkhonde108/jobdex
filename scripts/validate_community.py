"""Validate community-submitted employers in data/community/companies.json.

Each record adds one employer career page to the directory:

    {
      "name": "Example Labs",
      "career_url": "https://example.com/careers",
      "website": "https://example.com",
      "source": "https://example.com/about",
      "locations": [{"country": "India", "cities": ["Bengaluru"]}],
      "sector": "Technology",
      "aliases": ["Example"]
    }

name, career_url, website and source are required. The career page must be on the
employer's own domain or a recognised applicant tracking system, and must not be a job
board. Countries and sectors must use the spellings already in the directory.

    python scripts/validate_community.py                 # offline checks (CI on every PR)
    python scripts/validate_community.py --check-urls --contact URL   # also fetch each page
"""
import argparse
import json
import sys
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from jobdex.verify import ats_provider, same_employer  # noqa: E402
from source_rows import JOB_BOARDS, host_matches, key, parse_url  # noqa: E402

DIRECTORY = ROOT / "data" / "local-directory"
COMMUNITY = ROOT / "data" / "community" / "companies.json"
REQUIRED = {"name", "career_url", "website", "source"}
OPTIONAL = {"locations", "sector", "aliases"}
LIST_FILES = ("companies", "discovered", "placement-employers", "major-employers", "funded-employers")
SNAPSHOT_FILES = ("openjobs", "last-round", "additional-boards")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def url_key(url):
    parts = urlsplit(url)
    return (parts.hostname or "").removeprefix("www.") + parts.path.rstrip("/").lower()


def existing_directory(directory=DIRECTORY):
    """Names, career URLs, countries and sectors already in the directory."""
    rows = []
    for name in LIST_FILES:
        rows += read_json(directory / f"{name}.json")
    for name in SNAPSHOT_FILES:
        rows += read_json(directory / f"{name}.json")["companies"]
    names = {key(alias) for row in rows for alias in [row["name"], *row.get("aliases", [])]}
    urls = {url_key(row["career_url"]) for row in rows}
    countries, sectors = set(), set(read_json(directory / "company-sectors.json").values())
    for record in read_json(directory / "company-locations.json").values():
        countries.update(record.get("countries", []))
        countries.update(location["country"] for location in record.get("locations", []))
    for row in rows:
        countries.update(location["country"] for location in row.get("locations", []))
        if row.get("sector"):
            sectors.add(row["sector"])
    return names, urls, countries, sectors


def is_text(value, limit=120):
    return isinstance(value, str) and 0 < len(value.strip()) <= limit and value == value.strip()


def validate(rows, existing):
    """Return a list of human-readable problems; empty means the file is valid."""
    names, urls, countries, sectors = existing
    if not isinstance(rows, list):
        return ["the file must contain a JSON list of employer records"]
    problems, seen_names, seen_urls = [], set(), set()
    for index, row in enumerate(rows, start=1):
        label = f"record {index}"
        if not isinstance(row, dict):
            problems.append(f"{label}: must be an object")
            continue
        label += f" ({row.get('name')})" if isinstance(row.get("name"), str) else ""
        say = lambda message: problems.append(f"{label}: {message}")  # noqa: E731
        missing, unknown = REQUIRED - row.keys(), row.keys() - REQUIRED - OPTIONAL
        if missing:
            say("missing " + ", ".join(sorted(missing)))
        if unknown:
            say("unsupported field(s) " + ", ".join(sorted(unknown)) + "; keep personal details out of the directory")
        if missing:
            continue
        if not is_text(row["name"]):
            say("name must be 1-120 characters without surrounding spaces")
        career, website, source = (parse_url(row[field]) for field in ("career_url", "website", "source"))
        for field, value in (("career_url", career), ("website", website), ("source", source)):
            if not value or not value.startswith("https://"):
                say(f"{field} must be an absolute https:// URL")
        if career and website:
            host = urlsplit(career).hostname or ""
            if host_matches(host, JOB_BOARDS):
                say("career_url is a job board or social network; link the employer's own careers page")
            elif not (same_employer(career, website) or ats_provider(career)):
                say("career_url must be on the employer's website domain or a recognised applicant tracking system")
        name_keys = {key(alias) for alias in [row["name"], *row.get("aliases", [])] if isinstance(alias, str)}
        if name_keys & names:
            say("this employer is already in the directory; open an issue to correct the existing entry")
        elif name_keys & seen_names:
            say("duplicate employer within the community file")
        if career:
            if url_key(career) in urls:
                say("this career page is already in the directory")
            elif url_key(career) in seen_urls:
                say("duplicate career page within the community file")
            seen_urls.add(url_key(career))
        seen_names |= name_keys
        aliases = row.get("aliases", [])
        if not isinstance(aliases, list) or not all(is_text(alias) for alias in aliases):
            say("aliases must be a list of names")
        if "sector" in row and row["sector"] not in sectors:
            say(f"unknown sector {row['sector']!r}; use one of: " + ", ".join(sorted(sectors)))
        locations = row.get("locations", [])
        if not isinstance(locations, list):
            say("locations must be a list")
            continue
        for location in locations:
            if not isinstance(location, dict) or set(location) - {"country", "cities"} or "country" not in location:
                say('each location must look like {"country": "India", "cities": ["Bengaluru"]}')
                continue
            if location["country"] not in countries:
                say(f"unknown country {location['country']!r}; check the spelling used in the directory filters")
            cities = location.get("cities", [])
            if not isinstance(cities, list) or not all(is_text(city, 80) for city in cities):
                say("cities must be a list of city names")
    return problems


def check_urls(rows, contact):
    """Fetch each career page with the robots-aware crawler; return problems."""
    from jobdex.http import Crawler
    from jobdex.sources import Candidate
    from jobdex.verify import verify

    crawler, problems = Crawler(contact), []
    for row in rows:
        status, _, _, _ = verify(Candidate(row["name"], row["website"], reviewed_url=row["career_url"]), crawler)
        if status != "verified":
            problems.append(f"{row['name']}: career page could not be confirmed ({status}); "
                            "check that it loads publicly and is a careers page")
    return problems


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--file", type=Path, default=COMMUNITY)
    parser.add_argument("--check-urls", action="store_true", help="Also fetch each career page")
    parser.add_argument("--contact", help="Project URL or address for the crawler User-Agent (with --check-urls)")
    args = parser.parse_args(argv)
    try:
        rows = read_json(args.file)
    except (OSError, ValueError) as error:
        print(f"{args.file}: cannot read JSON: {error}")
        return 1
    problems = validate(rows, existing_directory())
    if not problems and args.check_urls:
        if not args.contact:
            parser.error("--check-urls needs --contact")
        problems = check_urls(rows, args.contact)
    for problem in problems:
        print(f"{args.file.name}: {problem}")
    print(f"{len(rows)} community record(s), {len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
