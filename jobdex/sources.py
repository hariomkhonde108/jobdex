"""Normalize operator-approved source files into candidates."""

import csv
from dataclasses import asdict, dataclass, field
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urlsplit
from uuid import NAMESPACE_URL, uuid5

from .http import web_url


def host_key(url):
    return urlsplit(url).hostname.removeprefix("www.")


def company_key(url):
    parts = urlsplit(url)
    return host_key(url) + parts.path.rstrip("/")


def optional(row, key):
    value = row.get(key)
    if value is None or isinstance(value, str):
        return value.strip() or None if value else None
    raise ValueError(f"{key} must be text or null")


@dataclass
class Candidate:
    name: str
    website_url: str
    data_source: list[dict] = field(default_factory=list)
    career_hint: str | None = None
    reviewed_url: str | None = None
    logo_url: str | None = None
    description: str | None = None
    industry: str | None = None
    company_type: str | None = None
    headquarters: str | None = None
    country: str | None = None
    company_size: str | None = None
    remote_friendly: bool | None = None

    def record(self):
        row = asdict(self)
        del row["reviewed_url"], row["career_hint"]
        identity = uuid5(NAMESPACE_URL, "jobdex:" + company_key(self.website_url))
        prefix = unicodedata.normalize("NFKD", self.name).encode("ascii", "ignore").decode()
        prefix = re.sub(r"[^a-z0-9]+", "-", prefix.lower()).strip("-") or "company"
        return dict(id=str(identity), slug=f"{prefix[:70].rstrip('-')}-{identity.hex[:10]}", **row)


def normalize(row, key, source):
    website = web_url(optional(row, "website_url"))
    name = optional(row, "name")
    if not name or len(name) > 200:
        raise ValueError("expected a company name of 1–200 characters")
    origin = web_url(optional(row, "source_url") or source.get("url"))
    hint = optional(row, "career_url")
    if hint:
        hint = web_url(hint)
    country = optional(row, "country")
    if country and not re.fullmatch("[A-Z]{2}", country.upper()):
        raise ValueError("expected a two-letter country code")
    remote = row.get("remote_friendly")
    if isinstance(remote, str):
        remote = {"": None, "true": True, "false": False}.get(remote.strip().lower(), remote)
    if remote is not None and not isinstance(remote, bool):
        raise ValueError("remote_friendly must be true, false, or null")
    metadata = {k: optional(row, k) for k in (
        "logo_url", "description", "industry", "company_type", "headquarters", "company_size"
    )}
    taxonomy = source.get("taxonomy", {})
    for field_name in ("industry", "company_type"):
        value = metadata[field_name]
        if value:
            metadata[field_name] = taxonomy.get(field_name, {}).get(value.casefold(), value)
    if metadata["logo_url"]:
        metadata["logo_url"] = web_url(metadata["logo_url"])
    # The manual registry entry is for operator-reviewed official employer pages only.
    reviewed = hint if source["kind"] == "manual" and hint == origin else None
    return Candidate(name, website, [{"source": key, "url": origin}], hint, reviewed,
                     country=country.upper() if country else None, remote_friendly=remote, **metadata)


def wikidata_rows(document):
    for binding in document["results"]["bindings"]:
        yield {"name": binding["itemLabel"]["value"], "website_url": binding["website"]["value"],
               "source_url": binding["item"]["value"], "country": "IN"}


def read_candidates(key, source, path: Path):
    if path.suffix.lower() == ".csv":
        with path.open(encoding="utf-8-sig", newline="") as file:
            rows = list(csv.DictReader(file))
    elif path.suffix.lower() == ".json":
        document = json.loads(path.read_text(encoding="utf-8-sig"))
        rows = list(wikidata_rows(document)) if source["kind"] == "wikidata" else document
    else:
        raise ValueError("expected a CSV or JSON source file")
    if not isinstance(rows, list):
        raise ValueError("expected an array of candidate rows")
    for index, row in enumerate(rows, 1):
        try:
            yield normalize(row, key, source), None
        except (AttributeError, ValueError) as error:
            yield None, {"source": key, "row": index, "reason": str(error)}


def merge(candidates):
    by_site = {}
    for candidate in sorted(candidates, key=lambda row: row.reviewed_url is None):
        existing = by_site.setdefault(company_key(candidate.website_url), candidate)
        if existing is candidate:
            continue
        for source in candidate.data_source:
            if source not in existing.data_source:
                existing.data_source.append(source)
        for field_name, value in vars(candidate).items():
            if getattr(existing, field_name) is None and value is not None:
                setattr(existing, field_name, value)
    return list(by_site.values())
