"""Hackathon finder scraper.

Collects open and upcoming hackathons, tags them by category (coding, sales,
marketing, content, design, business) and saves them to Supabase.

Sources:
  1. Devpost, through its public listing feed (no key needed).
  2. The wider web, including Luma and Unstop, through Firecrawl search.
     Firecrawl then reads each event page and pulls out the details.
     Needs FIRECRAWL_API_KEY. Skipped when the key is missing.

Usage:
  python scraper.py              # scrape everything and save to Supabase
  python scraper.py --dry-run    # scrape and write results.json, save nothing
  python scraper.py --devpost-only
  python scraper.py --max-pages 20   # cap on event pages Firecrawl reads

Settings come from environment variables or a .env file next to this script:
  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, FIRECRAWL_API_KEY
"""

import argparse
import datetime as dt
import html
import json
import os
import re
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import requests

from categories import categorize, is_non_dev_friendly, looks_student_only

HERE = Path(__file__).resolve().parent
TODAY = dt.date.today()
UA = {"User-Agent": "hackathon-finder/2.0 (personal project)"}

DEVPOST_API = "https://devpost.com/api/hackathons"
FIRECRAWL_API = "https://api.firecrawl.dev/v2"

# Web searches for non-coding hackathons. Each runs once per scrape.
# Edit freely: add a line to search for something new.
WEB_SEARCHES = [
    "marketing hackathon",
    "AI marketing hackathon",
    "growth marketing hackathon",
    "GTM hackathon",
    "sales hackathon",
    "RevOps hackathon",
    "content creator hackathon",
    "creator economy hackathon",
    "video creator challenge prizes",
    "adathon advertising competition",
    "marketing hackathon site:luma.com",
    "GTM hackathon site:luma.com",
    "creator hackathon site:luma.com",
    "marketing competition site:unstop.com",
    "sales competition site:unstop.com",
    "content creation competition site:unstop.com",
]

# Pages that are about hackathons but aren't an event to sign up for.
SKIP_URL_PATTERNS = re.compile(
    r"(/blog/|/news/|/article|/resources/|/awards/|/certificate|/directory/|"
    r"/practice/|/tag/|/category/|/search|linkedin\.com/(posts|pulse)|"
    r"youtube\.com|reddit\.com|medium\.com|twitter\.com|x\.com|facebook\.com)",
    re.IGNORECASE,
)

EVENT_SCHEMA = {
    "type": "object",
    "properties": {
        "is_event_listing": {
            "type": "boolean",
            "description": "True only if this page is the page for one specific "
            "hackathon, challenge or competition that people can register for or "
            "enter. False for articles, lists of many events, past-event recaps "
            "and company pages.",
        },
        "title": {"type": "string"},
        "start_date": {"type": "string", "description": "YYYY-MM-DD, or empty"},
        "end_date": {"type": "string", "description": "YYYY-MM-DD, or empty"},
        "registration_deadline": {"type": "string", "description": "YYYY-MM-DD, or empty"},
        "location": {"type": "string", "description": "City and country, or 'Online'"},
        "prize": {"type": "string", "description": "Total prize, e.g. '$10,000', or empty"},
        "organizer": {"type": "string"},
        "who_can_join": {"type": "string", "description": "Eligibility in a few words"},
        "summary": {"type": "string", "description": "One sentence: what participants do"},
    },
    "required": ["is_event_listing", "title"],
}


# ---------------------------------------------------------------- settings

def load_env():
    """Read KEY=value lines from .env next to this script (without overriding)."""
    for name in (".env", "web/.env.local"):
        path = HERE / name
        if not path.exists():
            continue
        for line in path.read_text().splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
    # The web app's file uses the NEXT_PUBLIC_ name for the project URL.
    if not os.environ.get("SUPABASE_URL") and os.environ.get("NEXT_PUBLIC_SUPABASE_URL"):
        os.environ["SUPABASE_URL"] = os.environ["NEXT_PUBLIC_SUPABASE_URL"]


# ---------------------------------------------------------------- helpers

def clean_url(url):
    """Drop tracking query strings so the same event isn't saved twice."""
    if not url:
        return url
    if url.startswith("//"):
        url = "https:" + url
    parts = urlsplit(url)
    host = parts.netloc.lower().replace("lu.ma", "luma.com")
    if host.startswith("www."):
        host = host[4:]
    path = parts.path.rstrip("/") or "/"
    return urlunsplit(("https", host, path, "", ""))


def strip_html(text):
    return html.unescape(re.sub(r"<[^>]+>", "", text or "")).strip()


MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def parse_devpost_dates(text):
    """'Oct 27 - Dec 22, 2026' or 'Nov 11, 2026 - Jan 11, 2027' -> (start, end)."""
    m = re.match(
        r"\s*([A-Za-z]{3})\w*\s+(\d{1,2})(?:,\s*(\d{4}))?\s*-\s*"
        r"(?:([A-Za-z]{3})\w*\s+)?(\d{1,2}),\s*(\d{4})",
        text or "",
    )
    if not m:
        return None, None
    m1, d1, y1, m2, d2, y2 = m.groups()
    try:
        end = dt.date(int(y2), MONTHS[(m2 or m1).lower()], int(d2))
        start_year = int(y1) if y1 else int(y2)
        start = dt.date(start_year, MONTHS[m1.lower()], int(d1))
        if start > end and not y1:  # e.g. 'Dec 01 - Jan 15, 2027'
            start = start.replace(year=start_year - 1)
        return start.isoformat(), end.isoformat()
    except (KeyError, ValueError):
        return None, None


def parse_iso(value):
    try:
        return dt.date.fromisoformat((value or "")[:10]).isoformat()
    except ValueError:
        return None


def friendly_dates(start, end):
    def fmt(d):
        return dt.date.fromisoformat(d).strftime("%b %d, %Y").replace(" 0", " ")
    if start and end and start != end:
        return f"{fmt(start)} - {fmt(end)}"
    if start or end:
        return fmt(start or end)
    return None


# ---------------------------------------------------------------- Devpost

def scrape_devpost(max_pages=25):
    print("Devpost: reading the listing feed...")
    rows, page = [], 1
    while page <= max_pages:
        resp = requests.get(
            DEVPOST_API,
            params={"status[]": ["upcoming", "open"], "page": page},
            headers=UA, timeout=30,
        )
        resp.raise_for_status()
        data = resp.json()
        items = data.get("hackathons", [])
        if not items:
            break
        for h in items:
            if h.get("invite_only"):
                continue
            themes = [t["name"] for t in h.get("themes", [])]
            start, end = parse_devpost_dates(h.get("submission_period_dates"))
            text = h.get("title", "") + " " + " ".join(themes)
            cats = categorize(text, themes, always=["coding"])
            rows.append({
                "title": h.get("title", "").strip(),
                "url": clean_url(h.get("url")),
                "dates": h.get("submission_period_dates") or None,
                "start_date": start,
                "end_date": end,
                "location": (h.get("displayed_location") or {}).get("location") or "Online",
                "prize": prize if (prize := strip_html(h.get("prize_amount"))) not in ("", "$0") else None,
                "organizer": h.get("organization_name") or None,
                "description": ", ".join(themes) or None,
                "categories": cats,
                "is_non_dev_friendly": is_non_dev_friendly(cats, themes),
                "is_student_only": looks_student_only(h.get("title", "")),
                "source": "devpost",
            })
        total = data.get("meta", {}).get("total_count", 0)
        per_page = data.get("meta", {}).get("per_page", 9) or 9
        if page * per_page >= total:
            break
        page += 1
        time.sleep(0.5)
    print(f"Devpost: {len(rows)} hackathons.")
    return rows


# ---------------------------------------------------------------- web (Firecrawl)

def firecrawl(endpoint, body):
    resp = requests.post(
        f"{FIRECRAWL_API}/{endpoint}",
        headers={"Authorization": f"Bearer {os.environ['FIRECRAWL_API_KEY']}"},
        json=body, timeout=120,
    )
    resp.raise_for_status()
    return resp.json()


def search_web(known_urls):
    """Run WEB_SEARCHES and return new candidate URLs with their search snippet."""
    found = {}
    for query in WEB_SEARCHES:
        try:
            data = firecrawl("search", {
                "query": query,
                "limit": 10,
                "tbs": "qdr:m3",  # pages updated in the last 3 months
                "sources": [{"type": "web"}],
            })
        except requests.RequestException as e:
            print(f"  search failed for '{query}': {e}")
            continue
        for r in (data.get("data") or {}).get("web", []):
            url = clean_url(r.get("url"))
            if not url or url in known_urls or url in found:
                continue
            if SKIP_URL_PATTERNS.search(url):
                continue
            found[url] = f"{r.get('title', '')} {r.get('description', '')}"
        print(f"  '{query}': {len(found)} candidates so far")
    return found


def read_event(url):
    """Ask Firecrawl to read an event page and return its details, or None."""
    data = firecrawl("scrape", {
        "url": url,
        "formats": [{
            "type": "json",
            "schema": EVENT_SCHEMA,
            "prompt": f"Today is {TODAY.isoformat()}. Extract the details of the "
                      "hackathon, challenge or competition on this page.",
        }],
        "onlyMainContent": True,
        "timeout": 60000,
    })
    return (data.get("data") or {}).get("json")


def is_still_open(info):
    """Keep events whose deadline or end date hasn't passed. Unknown dates are kept
    only if a start date in the future is known."""
    for key in ("registration_deadline", "end_date", "start_date"):
        day = parse_iso(info.get(key))
        if day:
            return dt.date.fromisoformat(day) >= TODAY
    return False


def scrape_web(known_urls, max_pages):
    if not os.environ.get("FIRECRAWL_API_KEY"):
        print("Web search: skipped (no FIRECRAWL_API_KEY).")
        return []
    print("Web search: looking for sales, marketing and content hackathons...")
    candidates = search_web(known_urls)
    rows = []
    for i, (url, snippet) in enumerate(list(candidates.items())[:max_pages], 1):
        try:
            info = read_event(url)
        except requests.RequestException as e:
            print(f"  [{i}] could not read {url}: {e}")
            continue
        if not info or not info.get("is_event_listing") or not is_still_open(info):
            print(f"  [{i}] skipped {url}")
            continue
        start = parse_iso(info.get("start_date"))
        end = parse_iso(info.get("end_date")) or parse_iso(info.get("registration_deadline"))
        text = " ".join(filter(None, [
            info.get("title"), info.get("summary"), info.get("who_can_join"), snippet]))
        cats = categorize(text)
        if not cats:
            cats = ["business"]
        rows.append({
            "title": info.get("title", "").strip()[:200],
            "url": url,
            "dates": friendly_dates(start, end),
            "start_date": start,
            "end_date": end,
            "location": info.get("location") or "Online",
            "prize": info.get("prize") or None,
            "organizer": info.get("organizer") or None,
            "description": info.get("summary") or None,
            "categories": cats,
            "is_non_dev_friendly": is_non_dev_friendly(cats),
            "is_student_only": looks_student_only(info.get("who_can_join", "")),
            "source": urlsplit(url).netloc,
        })
        print(f"  [{i}] added {rows[-1]['title']} ({', '.join(cats)})")
    print(f"Web search: {len(rows)} hackathons.")
    return rows


# ---------------------------------------------------------------- Supabase

def supabase_client():
    from supabase import create_client
    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        sys.exit("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. See .env.example.")
    return create_client(url, key)


def known_urls(client):
    """URLs already saved, so Firecrawl doesn't spend credits reading them again."""
    if client is None:
        return set()
    rows = client.table("hackathons").select("url").execute().data or []
    return {r["url"] for r in rows}


def save(client, rows):
    now = dt.datetime.now(dt.timezone.utc).isoformat()
    for r in rows:
        r["updated_at"] = now
    for i in range(0, len(rows), 200):
        client.table("hackathons").upsert(rows[i:i + 200], on_conflict="url").execute()
    print(f"Saved {len(rows)} hackathons to Supabase.")


# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dry-run", action="store_true", help="write results.json, don't save")
    ap.add_argument("--devpost-only", action="store_true")
    ap.add_argument("--max-pages", type=int, default=40,
                    help="most event pages Firecrawl reads per run (each costs credits)")
    args = ap.parse_args()

    load_env()
    client = None if args.dry_run else supabase_client()

    rows = scrape_devpost()
    if not args.devpost_only:
        skip = known_urls(client) | {r["url"] for r in rows}
        rows += scrape_web(skip, args.max_pages)

    # One row per URL.
    rows = list({r["url"]: r for r in rows if r["url"] and r["title"]}.values())

    if args.dry_run:
        out = HERE / "results.json"
        out.write_text(json.dumps(rows, indent=2))
        print(f"Dry run: wrote {len(rows)} hackathons to {out.name}")
    else:
        save(client, rows)


if __name__ == "__main__":
    main()
