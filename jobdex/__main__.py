"""Run with python -m jobdex. The output directory is owned by one writer."""

import argparse
from collections import Counter
import csv
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import tempfile

from .http import Crawler
from .sources import merge, read_candidates
from .verify import verify

FIELDS = (
    "id", "name", "slug", "website_url", "career_url", "logo_url", "description", "industry",
    "company_type", "headquarters", "country", "company_size", "remote_friendly", "ats_provider",
    "data_source", "verification_status", "last_verified_at", "created_at",
)
CACHE_VERSION = 1


@contextmanager
def atomic_file(path, newline=None):
    with tempfile.NamedTemporaryFile(
        mode="w", dir=path.parent, encoding="utf-8", newline=newline, delete=False
    ) as file:
        temporary = Path(file.name)
        try:
            yield file
            file.close()
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


def write_json(path, data):
    with atomic_file(path) as file:
        json.dump(data, file, indent=2, ensure_ascii=False)
        file.write("\n")


def csv_cell(value):
    if isinstance(value, (list, bool)):
        return json.dumps(value, ensure_ascii=False)
    # Prevent spreadsheet software interpreting externally supplied strings as formulas.
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def process(candidates, previous, crawler, now, max_age):
    snapshot = {}
    for candidate in candidates:
        row = candidate.record()
        old = previous.get(row["id"], {})
        fingerprint = sha256(json.dumps(
            [CACHE_VERSION, vars(candidate)], sort_keys=True, ensure_ascii=False
        ).encode()).hexdigest()
        if old.get("fingerprint") == fingerprint:
            age = now - datetime.fromisoformat(old["checked_at"])
            if timedelta(0) <= age < max_age:
                snapshot[row["id"]] = old
                continue

        status, url, provider, evidence = verify(candidate, crawler)
        if evidence:
            row["data_source"].append({"source": "employer_evidence", "url": evidence})
        old_record = old.get("record", {})
        row.update(
            slug=old_record.get("slug", row["slug"]),
            career_url=url, ats_provider=provider, verification_status=status,
            last_verified_at=now.isoformat() if status == "verified" else old_record.get("last_verified_at"),
            created_at=old_record.get("created_at", now.isoformat()),
        )
        snapshot[row["id"]] = {"record": row, "fingerprint": fingerprint, "checked_at": now.isoformat()}
    return snapshot


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--registry", type=Path, default=Path("data/sources.json"))
    parser.add_argument("--input", action="append", metavar="SOURCE=PATH", required=True)
    parser.add_argument("--out", type=Path, default=Path("local-data"))
    parser.add_argument("--contact", required=True, help="Real crawler contact email or URL")
    parser.add_argument("--max-age-days", type=int, default=14, help="Set 0 to recheck every candidate")
    args = parser.parse_args(argv)
    if args.max_age_days < 0 or not args.contact.strip() or any(ord(c) < 32 for c in args.contact):
        parser.error("provide a crawler contact and a non-negative cache age")
    candidates, rejected = [], []
    try:
        registry = json.loads(args.registry.read_text(encoding="utf-8-sig"))
        for descriptor in args.input:
            key, path = descriptor.split("=", 1)
            source = registry[key]
            if source.get("kind") not in {"manual", "permitted_export", "wikidata"} or not source.get("reuse"):
                raise ValueError(f"source {key} requires a registered reuse basis")
            for candidate, error in read_candidates(key, source, Path(path)):
                if error:
                    rejected.append(error)
                else:
                    candidates.append(candidate)
        if not candidates:
            raise ValueError("no valid input candidates")
        args.out.mkdir(parents=True, exist_ok=True)
        lock = args.out / ".ingestion.lock"
        with lock.open("x"):
            pass
    except (ValueError, KeyError, TypeError, OSError) as error:
        parser.error(str(error))

    try:
        state_path = args.out / "state.json"
        previous = json.loads(state_path.read_text(encoding="utf-8")) if state_path.exists() else {}
        snapshot = process(
            merge(candidates), previous, Crawler(args.contact), datetime.now(timezone.utc),
            timedelta(days=args.max_age_days),
        )
        records = sorted(
            (entry["record"] for entry in snapshot.values()), key=lambda row: (row["name"].casefold(), row["id"])
        )
        verified = [row for row in records if row["verification_status"] == "verified"]
        write_json(args.out / "companies.json", verified)
        with atomic_file(args.out / "companies.csv", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=FIELDS)
            writer.writeheader()
            writer.writerows({key: csv_cell(value) for key, value in row.items()} for row in verified)
        write_json(args.out / "review.json", {
            "candidates": [row for row in records if row["verification_status"] != "verified"],
            "invalid_rows": rejected,
        })
        # Retain the cache for the entire input set, including rows absent from this run.
        write_json(state_path, previous | snapshot)
        print(json.dumps({"statuses": Counter(row["verification_status"] for row in records),
                          "invalid_rows": len(rejected)}))
    finally:
        lock.unlink()


if __name__ == "__main__":
    main()
