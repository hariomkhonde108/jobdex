"""Shared URL and employer-name normalization for public imports."""
import sys
from pathlib import Path
import unicodedata

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from jobdex.http import web_url

JOB_BOARDS = {"linkedin.com", "indeed.com", "glassdoor.com", "angel.co", "wellfound.com",
              "remoteok.com", "remoteok.io", "ziprecruiter.com", "remotive.com", "weworkremotely.com",
              "github.com", "twitter.com", "facebook.com", "x.com"}


def key(name):
    return "".join(c for c in unicodedata.normalize("NFKC", name).casefold() if c.isalnum())


def host_matches(host, domains):
    return any(host == domain or host.endswith("." + domain) for domain in domains)


def parse_url(value):
    if not isinstance(value, str):
        return None
    try:
        return web_url(value.strip())
    except ValueError:
        return None
