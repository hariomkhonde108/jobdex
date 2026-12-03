"""Live-openings pilot for India from employer-managed Greenhouse job boards.

Boards come from the Jobdex directory: Greenhouse boards of employers that have a
recorded India location. Each run reads the public Greenhouse Job Board API, keeps
postings whose *published* location is in India plus remote internships (to decide
their India eligibility), and records a per-board check outcome so that a
successful check with zero openings is never confused with a failed check.

    python -m jobdex.live_jobs --contact "ops@your-project.example"

Re-running is safe: postings are keyed by board and Greenhouse posting ID, and a
failed board keeps its previous postings and last successful check time.
"""

import argparse
from datetime import datetime, timezone
import html
import http.client
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urlsplit

from .http import Crawler, web_url

DIRECTORY = Path("data/local-directory")
DEFAULT_OUT = Path("data/live-jobs/greenhouse-india.json")
# One API host serves US and EU boards (boards-api.eu.greenhouse.io does not resolve).
API_BASE = "https://boards-api.greenhouse.io/v1/boards/"
INDIA_TOKEN = re.compile(r"india(?!n)", re.I)  # "sadaindia" yes; "indiana", "indianapolis" no
SOURCE = {
    "provider": "greenhouse",
    "name": "Greenhouse Job Board API (employer-managed public job boards)",
    "endpoint": "https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs",
    "documentation": "https://developers.greenhouse.io/job-board.html",
    "board_selection": ("Greenhouse boards in the Jobdex directory whose employer has a recorded India "
                        "location or whose board token names India"),
    "scope": "Postings with a published India location, plus remote internships checked for India eligibility",
}
MAX_DETAIL_FETCHES_PER_BOARD = 25
MAX_BOARD_BYTES = 8 * 1024 * 1024

BENGALURU = re.compile(r"\b(bengaluru|bangalore|bengalooru)\b", re.I)
INDIA = re.compile(
    r"\b(india|bengaluru|bangalore|hyderabad|pune|mumbai|bombay|new delhi|delhi|gurgaon|gurugram|noida|"
    r"chennai|kolkata|ahmedabad|kochi|cochin|jaipur|chandigarh|coimbatore|indore|thiruvananthapuram|"
    r"trivandrum|mysuru|mysore|vadodara|nagpur|bhubaneswar|visakhapatnam|lucknow)\b", re.I)
REMOTE = re.compile(r"\b(remote|work from home|wfh|anywhere|distributed)\b", re.I)
# Words that qualify "Remote" without naming a country. Anything left over (a US
# state, a European city) means the posting names a place that is not India.
UNQUALIFIED = re.compile(
    r"\b(remote|work from home|wfh|anywhere|distributed|global|globally|worldwide|apac|asia|pacific|emea|"
    r"international|hybrid|flexible|virtual|first|friendly|or|and|in|the|any|location|locations|multiple|"
    r"opportunity|role|based|team)\b", re.I)
INTERN = re.compile(r"\b(intern|interns|internship|internships|co-?op)\b", re.I)
# Deliberately narrow: a title must name software work. "AI", "tech" or "analytics"
# alone also appear in product, IT-support and business internships.
TECH = re.compile(
    r"\b(software|engineer|engineering|developer|sde|swe|backend|back-end|frontend|front-end|"
    r"full[- ]?stack|machine learning|ml|devops|sre|qa|sdet|mobile|android|ios|data scien\w*|"
    r"data engineer\w*|programmer|coding|web develop\w*|cloud engineer\w*)\b", re.I)
NOT_SOFTWARE = re.compile(
    r"\b(hardware|mechanical|electrical|civil|chemical|sales|marketing|hr|human resources|recruit\w*|"
    r"finance|legal|operations|design|designer|product manage\w*|business|support)\b", re.I)
ELIGIBLE_FIELD = re.compile(r"country|location|eligib|remote|work.?auth|region|hiring", re.I)
ELIGIBLE_SENTENCE = re.compile(
    r"\b(remote|remotely|work from|based in|located in|residing|resident|residents|reside|eligible|"
    r"eligibility|authori[sz]ed|candidates|applicants|hiring in|hire in|open to)\b", re.I)
NEGATION = re.compile(r"\b(not|unable|cannot|can't|excluding|except|outside)\b", re.I)
OFFICE = re.compile(r"\b(office|offices|headquarter|headquarters|hq|customers|clients)\b", re.I)


def company_key(name):
    return "".join(ch for ch in unicodedata.normalize("NFKC", name).lower() if ch.isalnum())


def clean(value):
    return re.sub(r"\s+", " ", value).strip() if isinstance(value, str) else ""


def classify_location(location):
    """Classify a published location: bengaluru, india, remote_india, remote_unqualified or None."""
    parts = [part.strip() for part in re.split(r"[;|]", location or "") if part.strip()]
    if any(BENGALURU.search(part) for part in parts):
        return "bengaluru"
    if any(REMOTE.search(part) and INDIA.search(part) for part in parts):
        return "remote_india"
    if any(INDIA.search(part) for part in parts):
        return "india"
    if any(REMOTE.search(part) and not re.search(r"[^\W\d_]", UNQUALIFIED.sub(" ", part)) for part in parts):
        return "remote_unqualified"
    return None


def is_internship(title):
    return bool(INTERN.search(title or ""))


def is_software_internship(title):
    return is_internship(title) and bool(TECH.search(title or "")) and not NOT_SOFTWARE.search(title or "")


def field_eligibility(metadata):
    """Return posting-level structured evidence that names India, such as 'Base Country: India'."""
    for field in metadata or []:
        if not isinstance(field, dict) or not ELIGIBLE_FIELD.search(str(field.get("name") or "")):
            continue
        value = field.get("value")
        values = value if isinstance(value, list) else [value]
        text = ", ".join(clean(str(item)) for item in values if item not in (None, ""))
        if re.search(r"\bindia\b", text, re.I):
            return f"{clean(field['name'])}: {text}"
    return None


def description_text(content):
    text = html.unescape(html.unescape(content or ""))
    text = re.sub(r"<(br|/p|/li|/div|/h\d)[^>]*>", "\n", text, flags=re.I)
    return re.sub(r"[ \t\r\f\v]+", " ", re.sub(r"<[^>]+>", " ", text))


def description_eligibility(content):
    """Return the first sentence that explicitly opens the role to people in India."""
    for sentence in re.split(r"(?<=[.!?])\s+|\n+", description_text(content)):
        sentence = clean(sentence)
        if (re.search(r"\bindia\b", sentence, re.I) and ELIGIBLE_SENTENCE.search(sentence)
                and not NEGATION.search(sentence) and not OFFICE.search(sentence)):
            return sentence[:300]
    return None


def board_token(career_url):
    parts = urlsplit(career_url)
    host = (parts.hostname or "").lower()
    if not (host == "greenhouse.io" or host.endswith(".greenhouse.io")):
        return None
    token = parts.path.strip("/").split("/")[0].lower()
    if host.startswith("boards-api") or not re.fullmatch(r"[a-z0-9][a-z0-9_.-]*", token or ""):
        return None
    return token


def directory_boards(directory=DIRECTORY, all_boards=False):
    """Greenhouse boards from the directory.

    By default: employers with a recorded India location, plus boards whose token names
    India (for example an employer's separate India board). With all_boards, every
    Greenhouse board; postings are always filtered by their own published location.
    """
    def read(name):
        data = json.loads((directory / name).read_text(encoding="utf-8-sig"))
        return data["companies"] if isinstance(data, dict) else data

    rows = []
    for name in ("major-employers.json", "placement-employers.json", "funded-employers.json",
                 "companies.json", "discovered.json", "openjobs.json", "last-round.json",
                 "additional-boards.json"):
        rows += read(name)
    recorded = json.loads((directory / "company-locations.json").read_text(encoding="utf-8-sig"))
    boards = {}
    for row in rows:
        token = board_token(row.get("career_url") or "")
        if not token or token in boards:
            continue
        sourced = recorded.get(company_key(row["name"]), {})
        countries = set(sourced.get("countries") or [])
        countries |= {loc["country"] for loc in (row.get("locations") or sourced.get("locations") or [])}
        if all_boards or "India" in countries or INDIA_TOKEN.search(token):
            boards[token] = {"employer": row["name"], "board_token": token, "career_url": row["career_url"]}
    return sorted(boards.values(), key=lambda board: board["board_token"])


def fetch_json(crawler, url):
    """Return (data, error, http_status). Never raises for network or format problems."""
    for attempt in range(2):  # one retry for transient network errors (DNS, resets)
        try:
            page = crawler.get(url)
            break
        except (OSError, http.client.HTTPException) as error:
            if attempt:
                return None, f"{type(error).__name__}: {error}"[:200], None
        except ValueError as error:
            return None, f"{type(error).__name__}: {error}"[:200], None
    if page.status != 200:
        return None, f"HTTP {page.status}", page.status
    if page.truncated:
        return None, "response exceeded the size limit", page.status
    try:
        return json.loads(page.body), None, page.status
    except ValueError:
        return None, "response was not valid JSON", page.status


def check_board(crawler, board, now):
    """Check one board. Returns (board_record, postings or None when the check failed)."""
    base = API_BASE + board["board_token"]
    record = {**board, "last_attempt_at": now}
    data, error, status = fetch_json(crawler, base + "/jobs")
    jobs = data.get("jobs") if isinstance(data, dict) else None
    if error is None and not isinstance(jobs, list):
        error = "response had no jobs list"
    if error:
        return {**record, "status": "failed", "http_status": status, "error": error}, None

    postings, detail_fetches = {}, 0
    for job in jobs:
        if not isinstance(job, dict) or job.get("id") in (None, ""):
            continue
        posting_id = str(job["id"])
        title = clean(job.get("title"))
        location = clean((job.get("location") or {}).get("name"))
        location_class = classify_location(location)
        if location_class is None or (location_class == "remote_unqualified" and not is_internship(title)):
            continue
        eligibility, eligibility_source = None, None
        if location_class == "remote_india":
            eligibility, eligibility_source = location, "published location"
        evidence = field_eligibility(job.get("metadata"))
        if evidence and not eligibility:
            eligibility, eligibility_source = evidence, "posting field"
        detail_check = None
        if location_class == "remote_unqualified" and not eligibility:
            if detail_fetches < MAX_DETAIL_FETCHES_PER_BOARD:
                detail_fetches += 1
                detail, detail_error, _ = fetch_json(crawler, f"{base}/jobs/{posting_id}")
                detail_check = "failed" if detail_error or not isinstance(detail, dict) else "ok"
                if detail_check == "ok":
                    sentence = description_eligibility(detail.get("content"))
                    if sentence:
                        eligibility, eligibility_source = sentence, "job description"
            else:
                detail_check = "skipped"
        if location_class == "remote_unqualified":
            india_match = "remote_india" if eligibility else "remote_unclear"
        else:
            india_match = location_class
        try:
            application_url = web_url(job.get("absolute_url"))
        except ValueError:
            application_url = None
        postings[(board["board_token"], posting_id)] = {
            "employer": board["employer"],
            "board_token": board["board_token"],
            "posting_id": posting_id,
            "title": title or None,
            "published_location": location or None,
            "eligibility": eligibility,
            "eligibility_source": eligibility_source,
            "india_match": india_match,
            "software_internship": is_software_internship(title),
            "application_url": application_url,
            "first_published": job.get("first_published") or None,
            "updated_at": job.get("updated_at") or None,
            "eligibility_detail_check": detail_check,
            "last_checked_at": now,
            "source": "greenhouse",
        }
    record.update({
        "status": "ok", "http_status": status, "error": None, "last_success_at": now,
        "total_openings": len(jobs), "india_or_remote_kept": len(postings),
    })
    return record, postings


def run(boards, crawler, previous=None, now=None):
    now = now or datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    previous = previous or {}
    old_boards = {board["board_token"]: board for board in previous.get("boards", [])}
    old_postings = {}
    for posting in previous.get("postings", []):
        old_postings.setdefault(posting["board_token"], {})[(posting["board_token"], posting["posting_id"])] = posting
    board_records, postings = [], {}
    for board in boards:
        record, found = check_board(crawler, board, now)
        if found is None:
            prior = old_boards.get(board["board_token"], {})
            record["last_success_at"] = prior.get("last_success_at")
            record["total_openings"] = prior.get("total_openings")
            record["india_or_remote_kept"] = prior.get("india_or_remote_kept")
            found = old_postings.get(board["board_token"], {})
        board_records.append(record)
        postings.update(found)
    return {
        "source": SOURCE,
        "generated_at": now,
        "boards": board_records,
        "postings": sorted(postings.values(), key=lambda p: (p["employer"].casefold(), p["title"] or "", p["posting_id"])),
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--contact", required=True, help="Project contact for the crawler User-Agent")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--directory", type=Path, default=DIRECTORY)
    parser.add_argument("--board", action="append", default=[], metavar="TOKEN=EMPLOYER",
                        help="Add a Greenhouse board token outside the directory selection")
    parser.add_argument("--only", action="store_true", help="Check only the --board entries")
    parser.add_argument("--all-directory", action="store_true",
                        help="Check every Greenhouse board in the directory (about 7,000; hours at 1 request/second)")
    args = parser.parse_args(argv)

    boards = [] if args.only else directory_boards(args.directory, args.all_directory)
    known = {board["board_token"] for board in boards}
    for entry in args.board:
        token, _, employer = entry.partition("=")
        token = token.strip().lower()
        if not re.fullmatch(r"[a-z0-9][a-z0-9_.-]*", token) or not employer.strip():
            parser.error(f"expected TOKEN=EMPLOYER, got {entry!r}")
        if token not in known:
            boards.append({"employer": employer.strip(), "board_token": token,
                           "career_url": f"https://job-boards.greenhouse.io/{token}"})
            known.add(token)
    previous = json.loads(args.out.read_text(encoding="utf-8")) if args.out.exists() else None
    result = run(boards, Crawler(args.contact, max_bytes=MAX_BOARD_BYTES), previous)
    if args.all_directory:
        result["source"] = {**SOURCE, "board_selection": "Every Greenhouse board in the Jobdex directory"}
    elif args.only:
        result["source"] = {**SOURCE, "board_selection": "Boards named on the command line"}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.out.with_suffix(".tmp")
    temporary.write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    temporary.replace(args.out)
    statuses = [board["status"] for board in result["boards"]]
    print(json.dumps({
        "boards": len(statuses), "ok": statuses.count("ok"), "failed": statuses.count("failed"),
        "ok_with_zero_openings": sum(1 for b in result["boards"] if b["status"] == "ok" and b["total_openings"] == 0),
        "postings": len(result["postings"]),
    }))


if __name__ == "__main__":
    main()
