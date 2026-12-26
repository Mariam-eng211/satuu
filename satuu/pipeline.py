"""Photo in, checked listings out.

1. Claude reads the photo and notes -> product facts (and what the seller must confirm)
2. Claude writes one listing per marketplace x language
3. Rule checks find problems (length, tags, risky claims, brands)
4. Claude fixes listings with errors, up to 2 rounds
5. Every listing gets a 0-100 score; the seller's original listing is scored the same way
"""

from . import ai
from .checks import check_listing, score_listing

MAX_FIX_ROUNDS = 2


def has_errors(problems: list[dict]) -> bool:
    return any(p["severity"] == "error" for p in problems)


def original_as_listing(text: str, marketplace: str) -> dict:
    lines = [line.strip() for line in text.strip().splitlines() if line.strip()]
    return {"marketplace": marketplace, "language": "", "title": lines[0] if lines else "",
            "bullets": [], "description": " ".join(lines[1:]), "tags": []}


def evaluate(listing: dict, keywords: list[str], brand: str = "") -> dict:
    problems = check_listing(listing, allowed_brands=[brand] if brand else None)
    return {"listing": listing, "problems": problems,
            "score": score_listing(listing, problems, keywords)}


async def run(facts: dict, marketplaces: list[str], languages: list[str], brand: str = "",
              original: str = "", progress=lambda msg: None) -> dict:
    keywords = facts.get("search_keywords", [])
    progress("Writing listings")
    listings = await ai.write_listings(facts, marketplaces, languages, brand, original)
    results = [evaluate(listing, keywords, brand) for listing in listings]
    first_scores = [r["score"] for r in results]
    first_passed = [not has_errors(r["problems"]) for r in results]
    fixed_count = 0

    for round_no in range(1, MAX_FIX_ROUNDS + 1):
        broken = [(i, r) for i, r in enumerate(results) if has_errors(r["problems"])]
        if not broken:
            break
        progress(f"Fixing {len(broken)} listing(s) that broke rules (round {round_no})")
        fixed = await ai.fix_listings(facts, [(r["listing"], r["problems"]) for _, r in broken])
        for (i, _), new_listing in zip(broken, fixed):
            new_result = evaluate(new_listing, keywords, brand)
            if new_result["score"] >= results[i]["score"]:
                results[i] = new_result
                fixed_count += 1

    before = None
    if original.strip():
        before = evaluate(original_as_listing(original, marketplaces[0]), keywords, brand)
    return {"results": results, "first_scores": first_scores, "first_passed": first_passed, "fixed": fixed_count, "original": before}
