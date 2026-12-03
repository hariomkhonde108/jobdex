"""Import named public boards from the licensed StoreSignal and Moonie snapshots."""
import argparse
from collections import Counter
import csv
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

from import_last_round import NON_CAREER_BOARD, PLACEHOLDER, board_key, employer_key

STORESIGNAL = "https://huggingface.co/datasets/storesignalhq/ats-job-boards"
MOONIE = "https://github.com/moonie0201/ats-directory"
STAFFING = re.compile(r"\b(staffing|recruitment agency|job board|temp agency|headhunter)\b", re.I)
HOSTS = {
    "greenhouse": {"boards.greenhouse.io", "job-boards.greenhouse.io", "boards.eu.greenhouse.io", "job-boards.eu.greenhouse.io"},
    "ashby": {"jobs.ashbyhq.com"},
    "lever": {"jobs.lever.co", "jobs.eu.lever.co"},
    "workable": {"apply.workable.com", "jobs.workable.com"},
    "smartrecruiters": {"jobs.smartrecruiters.com", "careers.smartrecruiters.com"},
}


def board_identity(url):
    parts = urlsplit(url)
    host = parts.hostname or ""
    first = parts.path.strip("/").split("/")[0].casefold()
    if host in HOSTS["smartrecruiters"] | HOSTS["workable"] and first:
        return host.split(".")[1], first
    if host.endswith(".recruitee.com"):
        return "recruitee", host.removesuffix(".recruitee.com")
    return board_key(url)


def board_url_ok(url, vendor):
    try:
        parts = urlsplit(url)
        if parts.scheme != "https" or parts.username is not None or parts.port is not None:
            return False
    except ValueError:
        return False
    if parts.query or parts.fragment or re.search(r"\s|\\", url):
        return False
    if vendor == "recruitee":
        return bool(re.fullmatch(r"[\w-]+\.recruitee\.com", parts.hostname or "", re.ASCII)
                    and parts.path in {"", "/"})
    return (parts.hostname in HOSTS.get(vendor, set())
            and bool(re.fullmatch(r"/[a-zA-Z0-9][a-zA-Z0-9_.-]*/?", parts.path)))


def storesignal_rows(path):
    with path.open(encoding="utf-8-sig", newline="") as file:
        for row in csv.DictReader(file):
            yield row["company_name"], row["board_url"], row["ats"], "2026-11-16"


def moonie_rows(path):
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        row = json.loads(line)
        if row["status"] != "ok" or not row.get("name"):
            continue
        provider, slug = row["provider"], row["slug"]
        if provider == "greenhouse":
            url = f"https://job-boards.greenhouse.io/{slug}"
        elif provider == "recruitee":
            url = f"https://{slug}.recruitee.com/"
        else:
            continue
        yield row["name"], url, provider, None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("storesignal", type=Path)
    parser.add_argument("storesignal_revision")
    parser.add_argument("moonie", type=Path)
    parser.add_argument("moonie_revision")
    parser.add_argument("--directory", type=Path, default=Path("data/local-directory"))
    args = parser.parse_args()
    if not all(re.fullmatch(r"[a-f0-9]{40}", value) for value in (args.storesignal_revision, args.moonie_revision)):
        parser.error("expected two pinned snapshot revisions")

    directory = args.directory
    def read(name):
        return json.loads((directory / f"{name}.json").read_text(encoding="utf-8-sig"))

    existing = read("companies") + read("discovered") + read("major-employers") + read("placement-employers") + read("funded-employers")
    existing += read("openjobs")["companies"] + read("last-round")["companies"]
    names = {employer_key(name) for row in existing for name in [row["name"], *row.get("aliases", [])]}
    destinations = {board_identity(row["career_url"]) for row in existing}
    sources = {
        "storesignal": {"url": STORESIGNAL, "revision": args.storesignal_revision, "license": "CC BY 4.0"},
        "moonie": {"url": MOONIE, "revision": args.moonie_revision, "license": "CC0 1.0"},
    }
    records = []
    for source, items in (("storesignal", storesignal_rows(args.storesignal)), ("moonie", moonie_rows(args.moonie))):
        for raw_name, url, vendor, date in items:
            name = raw_name.strip()
            if (not name or len(name) > 150 or PLACEHOLDER.fullmatch(name)
                    or STAFFING.search(name) or NON_CAREER_BOARD.search(name) or not board_url_ok(url, vendor)):
                continue
            name_id, url_id = employer_key(name), board_identity(url)
            if not name_id or name_id in names or url_id in destinations:
                continue
            names.add(name_id)
            destinations.add(url_id)
            records.append({
                "name": name, "career_url": url, "verification": "source_listed",
                "ats_provider": vendor, "source_checked_at": date, "source_id": source,
            })
    records.sort(key=lambda row: row["name"].casefold())
    (directory / "additional-boards.json").write_text(json.dumps({
        "sources": sources, "companies": records,
    }, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"added": len(records), "by_source": Counter(row["source_id"] for row in records)}))


if __name__ == "__main__":
    main()
