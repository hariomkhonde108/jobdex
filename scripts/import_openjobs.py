"""Extract company-level career URLs from a pinned OpenJobs dataset."""
import argparse
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

from source_rows import JOB_BOARDS, host_matches, key, parse_url

EXCLUDED_HOSTS = JOB_BOARDS | {
    "emploi.afjv.com", "workwithindies.com", "google.com", "cutshort.io",
    "linktr.ee", "youtube.com", "instagram.com", "discord.com", "discord.gg",
}
JOB_DETAIL = re.compile(
    r"/(?:job|jobs|positions|vacancies|apply)/[^/]*(?:\d{5,}|[a-f\d]{8}-[a-f\d]{4}-)[^/]*(?:/|$)",
    re.IGNORECASE,
)


def destination_key(url):
    part = urlsplit(url)
    return part.hostname.removeprefix("www."), part.path.rstrip("/"), part.query


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("revision")
    parser.add_argument("--directory", type=Path, default=Path("data/local-directory"))
    args = parser.parse_args()
    if not re.fullmatch("[0-9a-f]{40}", args.revision):
        parser.error("expected a pinned Git commit")
    verified = json.loads((args.directory / "companies.json").read_text(encoding="utf-8"))
    verified += json.loads((args.directory / "discovered.json").read_text(encoding="utf-8"))
    names = {key(row["name"]) for row in verified}
    destinations = {destination_key(row["career_url"]) for row in verified}
    source = json.loads(args.input.read_text(encoding="utf-8"))
    output = []
    for row in source:
        name = row.get("name")
        if not isinstance(name, str) or not key(name) or key(name) in names:
            continue
        candidates = []
        for raw in (row.get("ats_links") or []) + (row.get("list_urls") or []):
            url = parse_url(raw)
            if not url:
                continue
            parts = urlsplit(url)
            if host_matches(parts.hostname, EXCLUDED_HOSTS) or JOB_DETAIL.search(parts.path):
                continue
            if destination_key(url) not in destinations:
                candidates.append(url)
        if not candidates:
            continue
        url = candidates[0]
        names.add(key(name))
        destinations.add(destination_key(url))
        output.append({
            "name": name.strip(), "career_url": url, "verification": "source_listed",
        })
    output.sort(key=lambda row: row["name"].casefold())
    (args.directory / "openjobs.json").write_text(json.dumps({
        "source": f"https://github.com/outscal/OpenJobs/blob/{args.revision}/data/companies_v2.json",
        "companies": output,
    }, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"confirmed": len(verified), "source_listed": len(output),
                      "total": len(verified) + len(output)}))


if __name__ == "__main__":
    main()
