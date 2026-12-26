"""Measure Satuu on real products.

Put product photos in a folder. Optionally add products.csv in the same folder with columns
  photo,notes,original
where `original` is the seller's current listing (title on the first line).

    python scripts/benchmark.py data/products --marketplaces etsy amazon --languages English Spanish

Prints a markdown table for the README and writes data/benchmark_results.csv.
Each product costs a few Claude calls: start with 5 products.
"""

import argparse
import asyncio
import csv
import mimetypes
import statistics
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from dotenv import load_dotenv  # noqa: E402

load_dotenv()
from satuu import ai, pipeline  # noqa: E402
from satuu.pipeline import has_errors  # noqa: E402


async def one(path: Path, info: dict, marketplaces, languages) -> dict:
    start = time.time()
    data = path.read_bytes()
    media = mimetypes.guess_type(path.name)[0] or "image/jpeg"
    facts = await ai.analyze_product(data, media, info.get("notes", ""))
    out = await pipeline.run(facts, marketplaces, languages, original=info.get("original", ""))
    results = out["results"]
    return {
        "photo": path.name,
        "listings": len(results),
        "first_draft_score": round(statistics.mean(out["first_scores"]), 1),
        "final_score": round(statistics.mean(r["score"] for r in results), 1),
        "passed_first_try": sum(out["first_passed"]),
        "passed_final": sum(1 for r in results if not has_errors(r["problems"])),
        "original_score": out["original"]["score"] if out["original"] else "",
        "needs_confirmation": len(facts["needs_confirmation"]),
        "seconds": round(time.time() - start, 1),
    }


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("folder")
    parser.add_argument("--marketplaces", nargs="+", default=["etsy", "amazon"])
    parser.add_argument("--languages", nargs="+", default=["English", "Spanish"])
    args = parser.parse_args()
    if not ai.available():
        sys.exit("Set ANTHROPIC_API_KEY in .env first.")

    folder = Path(args.folder)
    info = {}
    if (folder / "products.csv").exists():
        with open(folder / "products.csv", newline="", encoding="utf-8") as f:
            info = {row["photo"]: row for row in csv.DictReader(f)}
    photos = sorted(p for p in folder.iterdir() if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp"))
    if not photos:
        sys.exit(f"No photos in {folder}")

    rows = []
    for p in photos:
        print(f"{p.name}...", flush=True)
        try:
            rows.append(await one(p, info.get(p.name, {}), args.marketplaces, args.languages))
        except ai.AIError as e:
            print(f"  skipped: {e}")

    out_path = Path("data/benchmark_results.csv")
    out_path.parent.mkdir(exist_ok=True)
    with open(out_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

    n_listings = sum(r["listings"] for r in rows)
    originals = [r["original_score"] for r in rows if r["original_score"] != ""]
    print(f"\n{len(rows)} products, {n_listings} listings "
          f"({', '.join(args.marketplaces)} x {', '.join(args.languages)}), model {ai.MODEL}\n")
    print("| Measure | Result |\n|---|---|")
    if originals:
        print(f"| Seller's original listing, average score | {statistics.mean(originals):.0f}/100 |")
    print(f"| Satuu first draft, average score | {statistics.mean(r['first_draft_score'] for r in rows):.0f}/100 |")
    print(f"| Satuu after automatic fixes, average score | {statistics.mean(r['final_score'] for r in rows):.0f}/100 |")
    print(f"| Listings passing all rule checks on the first try | {sum(r['passed_first_try'] for r in rows)}/{n_listings} |")
    print(f"| Listings passing all rule checks after fixes | {sum(r['passed_final'] for r in rows)}/{n_listings} |")
    print(f"| Facts Satuu refused to guess (asked the seller) | {sum(r['needs_confirmation'] for r in rows)} |")
    print(f"| Time per product | {statistics.mean(r['seconds'] for r in rows):.0f} s |")
    print(f"\nSaved {out_path}")


if __name__ == "__main__":
    asyncio.run(main())
