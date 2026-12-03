"""Find employer evidence and check the corresponding destination."""

import http.client
from html.parser import HTMLParser
import re
from urllib.parse import urljoin, urlsplit, urlunsplit

from .http import web_url
from .sources import host_key

ATS = {
    "greenhouse": ("greenhouse.io",),
    "lever": ("jobs.lever.co", "jobs.eu.lever.co"),
    "ashby": ("jobs.ashbyhq.com",),
    "workday": ("myworkdayjobs.com", "myworkdaysite.com"),
}
CAREER = re.compile(r"\b(careers?|jobs?|join us|join our team|work with us|work at|open (roles|positions|opportunities)|vacancies)\b", re.I)
ERROR_TITLE = re.compile(r"\b(404|not found|access denied|just a moment|forbidden|service unavailable)\b", re.I)


def ats_provider(url):
    host = urlsplit(url).hostname or ""
    return next((provider for provider, domains in ATS.items()
                 if any(host == domain or host.endswith("." + domain) for domain in domains)), None)


class Markup(HTMLParser):
    def __init__(self, body):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.title = ""
        self.in_title = False
        self.href = None
        self.anchor = []
        self.feed(body)

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.href = dict(attrs).get("href")
            self.anchor = []
        if tag == "title":
            self.in_title = True

    def handle_endtag(self, tag):
        if tag == "a" and self.href:
            self.links.append((self.href, " ".join(self.anchor)))
            self.href = None
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.href:
            self.anchor.append(data)
        if self.in_title:
            self.title += data


def same_employer(url, website):
    host = host_key(url)
    official = host_key(website)
    return host == official or host.endswith("." + official)


def on_career_path(url):
    parts = urlsplit(url)
    return bool(CAREER.search(parts.path) or parts.hostname.split(".")[0] in {"careers", "jobs"})


def employer_links(page, website):
    if page.status != 200 or page.media_type != "text/html" or not same_employer(page.url, website):
        return []
    links = {}
    for href, label in Markup(page.body).links:
        try:
            url = web_url(urljoin(page.url, href))
        except ValueError:
            continue
        if url != page.url and (same_employer(url, website) or ats_provider(url)):
            if CAREER.search(label) or on_career_path(url) or ats_provider(url):
                links[url] = page.url
    return list(links.items())


def fetch(crawler, url):
    try:
        return crawler.get(url)
    except (OSError, http.client.HTTPException, ValueError):
        return None


def discover_careers(website, crawler):
    """Probe a conventional path on an existing official employer domain."""
    parts = urlsplit(website)
    url = urlunsplit((parts.scheme, parts.netloc, "/careers", "", ""))
    page = fetch(crawler, url)
    if not page or page.status != 200 or page.media_type != "text/html":
        return None
    if not same_employer(page.url, website) or not on_career_path(page.url):
        return None
    markup = Markup(page.body)
    if not CAREER.search(markup.title) or ERROR_TITLE.search(markup.title):
        return None
    return page.url


def verify(candidate, crawler):
    targets = []
    if candidate.reviewed_url:
        targets.append((candidate.reviewed_url, candidate.reviewed_url))
    else:
        homepage = fetch(crawler, candidate.website_url)
        if homepage:
            targets.extend(employer_links(homepage, candidate.website_url))
        targets.sort(key=lambda target: (target[0] != candidate.career_hint, bool(ats_provider(target[0]))))

    missing = 0
    for url, evidence in targets[:6]:
        page = fetch(crawler, url)
        if not page:
            continue
        if page.status in {404, 410}:
            missing += 1
            continue
        if page.status != 200 or page.media_type not in {"text/html", "application/xhtml+xml"} or not page.body.strip():
            continue
        provider = ats_provider(page.url)
        if provider:
            direct_board = ats_provider(url) == provider and page.url.rstrip("/") == url.rstrip("/")
            # A changed external tenant or provider requires another employer-side review.
            if not direct_board or urlsplit(page.url).path == "/":
                continue
        elif not same_employer(page.url, candidate.website_url):
            continue
        elif page.url != url and not on_career_path(page.url):
            continue
        markup = Markup(page.body)
        if ERROR_TITLE.search(markup.title):
            continue
        if not provider and not candidate.reviewed_url and not (
            CAREER.search(markup.title) or on_career_path(page.url)
        ):
            continue
        return "verified", page.url, provider, evidence

    if not candidate.reviewed_url and not targets:
        discovered = discover_careers(candidate.website_url, crawler)
        if discovered:
            return "verified", discovered, None, discovered

    status = "broken" if targets and missing == min(6, len(targets)) else "review"
    return status, None, None, None
