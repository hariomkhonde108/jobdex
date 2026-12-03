"""Bounded, public-only HTTP transport for the offline ingestion runner."""

from dataclasses import dataclass
from fnmatch import fnmatchcase
import http.client
import ipaddress
import re
import socket
import time
from urllib.parse import unquote, urljoin, urlsplit, urlunsplit
from urllib.robotparser import RobotFileParser


def web_url(value):
    if not isinstance(value, str) or not value or re.search(r"[\s\\\x00-\x1f\x7f]", value):
        raise ValueError("expected an absolute web URL without whitespace")
    parts = urlsplit(value)
    host = (parts.hostname or "").rstrip(".").encode("idna").decode("ascii").lower()
    if (
        parts.scheme not in {"http", "https"} or parts.username is not None
        or parts.port not in {None, 443 if parts.scheme == "https" else 80}
        or not re.fullmatch(r"[a-z0-9-]+(?:\.[a-z0-9-]+)+", host)
    ):
        raise ValueError("unsupported web URL")
    return urlunsplit((parts.scheme, host, parts.path or "/", parts.query, ""))


def public_socket(destination, timeout, source_address=None):
    host, port = destination
    addresses = list(dict.fromkeys(
        entry[4][0] for entry in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    ))
    if not addresses or any(
        not ipaddress.ip_address(address).is_global or ipaddress.ip_address(address).is_multicast
        for address in addresses
    ):
        raise ValueError("DNS resolved to an unsupported address")
    for address in addresses[:3]:
        try:
            return socket.create_connection((address, port), timeout, source_address)
        except OSError:
            continue
    raise OSError("could not connect to a public address")


@dataclass
class Page:
    url: str
    status: int
    body: str
    media_type: str = "text/html"
    location: str | None = None
    truncated: bool = False


def robots_allows(parser, url):
    agent = "JobdexBot"
    if not parser.can_fetch(agent, url):
        return False
    groups = [entry for entry in parser.entries if entry.applies_to(agent)]
    if not groups and parser.default_entry:
        groups = [parser.default_entry]
    parts = urlsplit(url)
    target = unquote(parts.path + ("?" + parts.query if parts.query else ""))
    for group in groups:
        for rule in group.rulelines:
            pattern = unquote(rule.path)
            if rule.allowance or ("*" not in pattern and not pattern.endswith("$")):
                continue
            # Older urllib versions only check literal prefixes. Honor matching
            # wildcard denials conservatively, including end-anchored paths.
            glob = re.sub(r"[?\[\]]", lambda match: "[" + match[0] + "]", pattern)
            glob = glob[:-1] if pattern.endswith("$") else glob + "*"
            if fnmatchcase(target, glob):
                return False
    return True


class Crawler:
    def __init__(self, contact, delay=1, max_bytes=1024 * 1024):
        self.agent = f"JobdexBot/1.0 ({contact})"
        self.delay = max(1, delay)
        self.max_bytes = max_bytes
        self.rules = {}
        self.next_request = {}
        self.blocked = set()

    def _request(self, url):
        parts = urlsplit(url)
        host = parts.hostname
        if host in self.blocked:
            raise OSError("host paused after throttling")
        time.sleep(max(0, self.next_request.get(host, 0) - time.monotonic()))
        cls = http.client.HTTPSConnection if parts.scheme == "https" else http.client.HTTPConnection
        with_connection = cls(host, timeout=5)
        # Connect to the checked address while preserving TLS hostname validation.
        with_connection._create_connection = public_socket
        try:
            target = parts.path + ("?" + parts.query if parts.query else "")
            with_connection.request("GET", target, headers={"User-Agent": self.agent})
            response = with_connection.getresponse()
            if response.status in {429, 503} or response.getheader("Retry-After"):
                self.blocked.add(host)
            limit = self.max_bytes
            chunks = []
            size = 0
            truncated = False
            deadline = time.monotonic() + 20
            if response.status == 200:
                while size < limit:
                    if time.monotonic() > deadline:
                        raise TimeoutError("response body timed out")
                    chunk = response.read1(min(65536, limit - size))
                    if not chunk:
                        break
                    chunks.append(chunk)
                    size += len(chunk)
                truncated = size >= limit and bool(response.read1(1))
            return Page(url, response.status, b"".join(chunks).decode("utf-8", "replace"),
                        response.headers.get_content_type(), response.getheader("Location"), truncated)
        finally:
            with_connection.close()
            self.next_request[host] = time.monotonic() + self.delay

    def _rules(self, url):
        origin = urlsplit(url)._replace(path="", query="", fragment="").geturl()
        if origin not in self.rules:
            robots = self._follow(origin + "/robots.txt", respect_robots=False)
            parser = RobotFileParser()
            if robots.status == 200:
                parser.parse(robots.body.splitlines())
            elif robots.status in {404, 410}:
                parser.allow_all = True
            else:
                parser.disallow_all = True
            self.rules[origin] = parser
        return self.rules[origin]

    def _follow(self, url, respect_robots):
        for _ in range(6):
            url = web_url(url)
            if respect_robots:
                rules = self._rules(url)
                rate = rules.request_rate("JobdexBot")
                wait = max(self.delay, rules.crawl_delay("JobdexBot") or 0,
                           rate.seconds / rate.requests if rate and rate.requests else 0)
                host = urlsplit(url).hostname
                if not robots_allows(rules, url) or wait > 60:
                    raise PermissionError("robots access unavailable or disallowed")
                time.sleep(max(0, self.next_request.get(host, 0) + wait - self.delay - time.monotonic())
                           if host in self.next_request else 0)
            page = self._request(url)
            if page.status not in {301, 302, 303, 307, 308} or not page.location:
                return page
            destination = urljoin(url, page.location)
            if url.startswith("https://") and not destination.startswith("https://"):
                raise ValueError("HTTPS downgrade")
            url = destination
        raise ValueError("redirect limit exceeded")

    def get(self, url):
        return self._follow(url, respect_robots=True)
