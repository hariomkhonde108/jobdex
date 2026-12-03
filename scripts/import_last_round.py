"""Add source-reported employer boards from the pinned LastRound AI CSV."""
import argparse
import csv
from datetime import date
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import parse_qs, unquote, urlsplit

HOSTS = {
    "ashby": "jobs.ashbyhq.com",
    "greenhouse": "job-boards.greenhouse.io",
    "lever": "jobs.lever.co",
}
SOURCE = "https://doi.org/10.6084/m9.figshare.33154145"
NON_CAREER_BOARD = re.compile(r"\s[-–—]\s*(?:events|talent community|test|staging|internal)\s*$", re.I)
CAREERS_SUFFIX = re.compile(r"\s[-–—]\s*(?:careers|jobs)\s*$", re.I)
PLACEHOLDER = re.compile(r"^(?:(?:lever|greenhouse|ashby)[ -]?)?(?:demo(?:corp|[ -].*)?|test(?:[ -].*)?|example|sample|staging|sandbox|company|job board(?: api)?|embedded)$", re.I)
SUFFIX = re.compile(r"(?:[\s,.]+(?:incorporated|inc|corporation|corp|llc|ltd|limited|plc|gmbh))\.?$", re.I)


def employer_key(name):
    name = unicodedata.normalize("NFKC", name).strip()
    name = CAREERS_SUFFIX.sub("", name)
    return "".join(char for char in (SUFFIX.sub("", name) or name).casefold() if char.isalnum())


def board_key(url):
    parts = urlsplit(url)
    host = (parts.hostname or "").removeprefix("www.")
    segments = [unquote(item) for item in parts.path.split("/") if item]
    slug = segments[0] if segments else ""
    if host.endswith(".greenhouse.io") or host == "greenhouse.io":
        if slug == "embed":
            slug = parse_qs(parts.query).get("for", [""])[0]
        if slug and slug not in {"job", "jobs"}:
            return "greenhouse", slug.casefold()
    if host in {"jobs.lever.co", "jobs.eu.lever.co"} and slug:
        return "lever", slug.casefold()
    if host == "jobs.ashbyhq.com" and slug:
        return "ashby", slug.casefold()
    return host, parts.path.rstrip("/"), parts.query


def expand(rows, existing):
    names = {employer_key(name) for row in existing for name in [row["name"], *row.get("aliases", [])]}
    destinations = {board_key(row["career_url"]) for row in existing}
    additions = []
    for row in sorted(rows, key=lambda item: item["last_crawled"], reverse=True):
        vendor = row["ats_vendor"].strip().lower()
        slug = row["board_slug"].strip()
        name = row["company_name"].strip()
        if vendor not in HOSTS or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,149}", slug):
            continue
        if not name or len(name) > 200 or not employer_key(name):
            continue
        if PLACEHOLDER.fullmatch(name) or PLACEHOLDER.fullmatch(slug) or NON_CAREER_BOARD.search(name):
            continue
        try:
            seen_date = date.fromisoformat(row["last_crawled"]).isoformat()
        except ValueError:
            continue
        name_id = employer_key(name)
        career_url = f"https://{HOSTS[vendor]}/{slug}"
        destination = board_key(career_url)
        if name_id in names or destination in destinations:
            continue
        names.add(name_id)
        destinations.add(destination)
        additions.append({
            "name": name, "career_url": career_url, "verification": "source_listed",
            "ats_provider": vendor, "source_checked_at": seen_date,
        })
    return sorted(additions, key=lambda item: item["name"].casefold())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("revision")
    parser.add_argument("--directory", type=Path, default=Path("data/local-directory"))
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}", args.revision):
        parser.error("expected a pinned Git commit")
    directory = args.directory

    def read(dataset):
        return json.loads((directory / f"{dataset}.json").read_text(encoding="utf-8-sig"))

    existing = read("companies") + read("discovered") + read("major-employers") + read("placement-employers") + read("funded-employers") + read("openjobs")["companies"]
    with args.input.open(encoding="utf-8-sig", newline="") as file:
        records = expand(list(csv.DictReader(file)), existing)
    document = {"source": SOURCE, "revision": args.revision, "companies": records}
    (directory / "last-round.json").write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Added {len(records):,} LastRound AI employer boards.")


if __name__ == "__main__":
    main()
