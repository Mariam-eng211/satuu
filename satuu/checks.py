"""Checks a listing against marketplace rules and scores it from 0 to 100.

The same checks run on the seller's original listing and on Satuu's version, so the
improvement is measured the same way.
"""

import re
from collections import Counter

from .marketplaces import MARKETPLACES, PROTECTED_BRANDS, RISKY_PHRASES

WORD_RE = re.compile(r"[^\W_]+(?:['-][^\W_]+)*", re.UNICODE)


def words(text: str) -> list[str]:
    return WORD_RE.findall(text.lower())


def find_phrases(text: str, phrases: list[str]) -> list[str]:
    low = " " + text.lower() + " "
    found = []
    for p in phrases:
        pattern = r"(?<![\w#])" + re.escape(p) + r"(?!\w)"
        if re.search(pattern, low):
            found.append(p)
    return found


def check_listing(listing: dict, allowed_brands: list[str] | None = None) -> list[dict]:
    """Return a list of problems: {"field", "severity" (error|warning), "message"}."""
    m = MARKETPLACES[listing["marketplace"]]
    allowed = {b.lower() for b in (allowed_brands or [])}
    problems = []

    def add(field, severity, message):
        problems.append({"field": field, "severity": severity, "message": message})

    title = listing.get("title", "").strip()
    bullets = [b for b in listing.get("bullets", []) if b.strip()]
    tags = [t for t in listing.get("tags", []) if t.strip()]
    description = listing.get("description", "").strip()

    if not title:
        add("title", "error", "Title is missing.")
    elif len(title) > m.title_max:
        add("title", "error", f"Title is {len(title)} characters; {m.name} allows {m.title_max}.")
    elif len(title) < m.title_ideal[0]:
        add("title", "warning", f"Title is short ({len(title)} characters); aim for {m.title_ideal[0]}-{m.title_ideal[1]}.")
    if title and title.isupper() and len(title) > 10:
        add("title", "error", "Title is in ALL CAPS.")
    if m.key == "amazon" and re.search(r"[!$?_{}^¬¦]", title):
        add("title", "error", "Amazon titles may not contain symbols like ! $ ?")
    repeated = [w for w, c in Counter(w for w in words(title) if len(w) > 3).items() if c > 2]
    if repeated:
        add("title", "warning", f"Words repeated more than twice in the title: {', '.join(repeated)}.")

    if m.bullets and len(bullets) < m.bullets:
        add("bullets", "warning", f"{len(bullets)} bullet points; {m.name} listings use {m.bullets}.")

    n_words = len(words(description))
    if n_words < m.description_words[0]:
        add("description", "warning", f"Description has {n_words} words; aim for at least {m.description_words[0]}.")

    if m.tags:
        if len(tags) < m.tags:
            add("tags", "warning", f"{len(tags)} tags; use {m.tags}.")
        if m.key == "etsy" and len(tags) > 13:
            add("tags", "error", "Etsy allows at most 13 tags.")
        if m.tag_max:
            long_tags = [t for t in tags if len(t) > m.tag_max]
            if long_tags:
                add("tags", "error", f"Tags over {m.tag_max} characters: {', '.join(long_tags)}.")
        if len({t.lower() for t in tags}) < len(tags):
            add("tags", "warning", "Some tags are repeated.")

    full_text = " ".join([title, description, *bullets, *tags])
    risky = find_phrases(full_text, RISKY_PHRASES)
    if risky:
        add("claims", "error", f"Risky or restricted claims: {', '.join(risky)}. Remove them unless you can prove them.")
    brands = [b for b in find_phrases(full_text, PROTECTED_BRANDS) if b not in allowed]
    if brands:
        add("claims", "error", f"Brand names you may not have the right to use: {', '.join(brands)}.")
    return problems


def score_listing(listing: dict, problems: list[dict] | None = None, keywords: list[str] | None = None) -> int:
    """0-100. Title 30, details 25, tags 15, clean claims 20, keywords 10."""
    m = MARKETPLACES[listing["marketplace"]]
    problems = check_listing(listing) if problems is None else problems
    fields_with = lambda f, sev=None: [p for p in problems if p["field"] == f and (sev is None or p["severity"] == sev)]
    title = listing.get("title", "").strip()
    score = 0

    # Title (30)
    if title and not fields_with("title", "error"):
        lo, hi = m.title_ideal
        score += round(20 * min(1.0, len(title) / lo))
        if lo <= len(title) <= hi:
            score += 10
    # Details: description + bullets (25)
    n_words = len(words(listing.get("description", "")))
    score += min(15, round(15 * n_words / max(1, m.description_words[0])))
    if m.bullets:
        n = len([b for b in listing.get("bullets", []) if b.strip()])
        score += min(10, round(10 * n / m.bullets))
    else:
        score += 10 if n_words >= m.description_words[0] else 5 if n_words else 0
    # Tags (15)
    if m.tags:
        n = len([t for t in listing.get("tags", []) if t.strip()])
        score += min(15, round(15 * n / m.tags)) - (5 if fields_with("tags", "error") else 0)
    else:
        score += 15
    # Claims (20): full points only for a listing with real content and no risky claims
    if not fields_with("claims"):
        score += 20 if n_words >= 20 else 10
    # Keywords in title (10)
    if keywords:
        title_words = set(words(title))
        hits = sum(1 for k in keywords[:5] if set(words(k)) & title_words)
        score += min(10, hits * 4)
    else:
        score += 5
    return max(0, min(100, score))
