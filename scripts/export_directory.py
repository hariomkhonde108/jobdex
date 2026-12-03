"""Export the records shown in the local Jobdex directory."""
import argparse
from collections import Counter
import csv
import json
from pathlib import Path
import unicodedata

from import_last_round import board_key
from import_additional_boards import board_identity


def company_key(name):
    normalized = unicodedata.normalize("NFKC", name).lower()
    return "".join(char for char in normalized if char.isalnum())


def csv_safe(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def export(directory, destination):
    def read(name):
        return json.loads((directory / f"{name}.json").read_text(encoding="utf-8-sig"))

    curated = read("major-employers") + read("placement-employers")
    funded = {company_key(row["name"]): row for row in read("funded-employers")}
    curated_company_keys = {company_key(row["name"]) for row in curated}
    curated.extend(row for identity, row in funded.items() if identity not in curated_company_keys)
    location_data = read("company-locations")
    recognized = {company_key(name) for row in curated for name in [row["name"], *row.get("aliases", [])]}
    curated_urls = {row["career_url"] for row in curated}
    existing = read("companies") + read("discovered")
    last_round = read("last-round")
    additional = read("additional-boards")
    career_programs = read("career-programs")
    sectors = read("company-sectors")
    campus_names = {row["name"] for row in read("placement-employers")}
    for dataset in (read("openjobs"), last_round):
        existing.extend(dict(row, source=dataset["source"]) for row in dataset["companies"])
    existing.extend(dict(row, source=additional["sources"][row["source_id"]]["url"])
                    for row in additional["companies"])
    rows = [dict(row, source=row["career_url"]) for row in curated]
    rows.extend(row for row in existing if company_key(row["name"]) not in recognized
                and row["career_url"] not in curated_urls)
    if len({company_key(row["name"]) for row in rows}) != len(rows):
        raise ValueError("Duplicate company names in the directory")
    if len({row["career_url"] for row in rows}) != len(rows):
        raise ValueError("Duplicate career page URLs in the directory")
    new_board_keys = {board_key(row["career_url"]) for row in last_round["companies"]}
    previous_board_keys = {board_key(row["career_url"]) for row in rows if "source_id" not in row and row.get("source") != last_round["source"]}
    if new_board_keys.intersection(previous_board_keys):
        raise ValueError("An imported ATS board overlaps the existing directory")

    before = {board_identity(row["career_url"]) for row in rows if "source_id" not in row}
    imported = {board_identity(row["career_url"]) for row in additional["companies"]}
    if len(imported) != len(additional["companies"]) or imported.intersection(before):
        raise ValueError("An additional ATS board overlaps the existing directory")

    fields = ("name", "career_url", "verification", "last_verified_at", "source_checked_at",
              "source", "source_credit", "source_license", "ats_provider", "countries", "cities", "industry", "career_stages", "career_program_urls", "backers", "backer_sources")
    with destination.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=fields)
        writer.writeheader()
        for row in sorted(rows, key=lambda item: item["name"].casefold()):
            tags = location_data.get(company_key(row["name"]), {})
            locations = row.get("locations", tags.get("locations", []))
            country_names = sorted(set(tags.get("countries", [])) | {entry["country"] for entry in locations})
            values = {field: row.get(field) for field in fields}
            if row.get("source") == last_round["source"]:
                values["source_credit"] = "LastRound AI. Jobdex derived and deduplicated career URLs. https://lastroundai.com/blog/salary-transparency-study-2026"
                values["source_license"] = "https://creativecommons.org/licenses/by/4.0/"
            if row.get("source_id") == "storesignal":
                values["source_credit"] = "StoreSignal ATS job boards directory. Jobdex selected and deduplicated entries. https://github.com/storesignalhq/ats-job-boards"
                values["source_license"] = "https://creativecommons.org/licenses/by/4.0/"
            elif row.get("source_id") == "moonie":
                values["source_license"] = "https://creativecommons.org/publicdomain/zero/1.0/"
            programs = career_programs.get(row["name"], [])
            backing = funded.get(company_key(row["name"]), {})
            values["industry"] = row.get("sector") or backing.get("sector") or sectors.get(company_key(row["name"]))
            values["backers"] = "; ".join(backer["name"] for backer in backing.get("backers", []))
            values["backer_sources"] = "; ".join(backer["source"] for backer in backing.get("backers", []))
            values["career_stages"] = "; ".join([program["stage"] for program in programs] + (["campus history"] if row["name"] in campus_names else []))
            values["career_program_urls"] = "; ".join(dict.fromkeys(program["url"] for program in programs))
            values["countries"] = ", ".join(country_names)
            values["cities"] = "; ".join(f"{city}, {entry['country']}" for entry in locations for city in entry["cities"])
            writer.writerow({field: csv_safe(value) for field, value in values.items()})
    return Counter(row["verification"] for row in rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--directory", type=Path, default=Path("data/local-directory"))
    args = parser.parse_args()
    counts = export(args.directory, args.output)
    print(json.dumps({"total": sum(counts.values()), "verification": counts}))


if __name__ == "__main__":
    main()
