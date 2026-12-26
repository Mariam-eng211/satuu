# Satuu

![tests](https://github.com/Mariam-eng211/satuu/actions/workflows/tests.yml/badge.svg)

**One product photo in. Ready-to-sell listings for every marketplace, in any language, out.**

Try it: [live demo](LINK) · [3-minute video](LINK)

Satuu ("selling" in Kyrgyz) helps small online sellers anywhere in the world. Take one photo of your product with your phone. Satuu cleans the photo, works out what the product is, writes listings for Etsy, Amazon, eBay, Shopify and Instagram in the languages your buyers speak, checks every listing against that marketplace's rules, and fixes what breaks.

## The problem

Millions of small sellers now sell online: Etsy alone had about 5.6 million active sellers in 2025 ([Etsy FY2025 results](https://investors.etsy.com/_assets/_fea57334fe81a735b34cf3bf4bdcb553/etsy/db/938/10062/earnings_release/Exhibit+99.1+12.31.2025.pdf)), and independent sellers make more than 60% of sales in Amazon's store ([Amazon 2025 Small Business Empowerment Report](https://www.aboutamazon.com/news/small-business/amazon-2025-small-business-empowerment-report)).

But every listing is a small exam:
- Every marketplace has different rules: Etsy allows 140 characters in a title and exactly 13 tags of up to 20 characters, eBay allows 80 characters, Amazon wants 5 bullet points and no symbols.
- Words like "best", "guaranteed", "eco-friendly" or another company's brand name can get a listing restricted.
- Phone photos on a kitchen table look unprofessional next to studio shots.
- Reaching buyers abroad means writing in a language you may not speak.

Big sellers pay agencies and expensive tools for this. A person selling handmade mugs from their kitchen, or clothes from a small workshop in Bishkek, Lagos or Lima, does it alone, late at night, and often gets it wrong.

## What Satuu does

1. **Photo studio**: removes the background with an open-source model (U2-Net), places the product on a 2000x2000 white square with a soft shadow, and checks the photo for resolution, light and blur.
2. **Product reading**: Claude looks at the photo and the seller's notes and lists the facts, marking each one as seen in the photo, given by the seller, or a guess.
3. **No invented facts**: anything a buyer needs that Satuu cannot see (material, size, food safety, dishwasher safe) goes into a "confirm before publishing" list instead of the listing.
4. **Listings for every marketplace x language**: written natively in each language, not translated word by word, following each marketplace's limits.
5. **Rule checks + automatic fixes**: code checks every listing (length, tags, ALL CAPS, symbols, risky claims, other brands). Listings with errors go back to Claude with the exact problems, up to 2 rounds. A fix is kept only if the score does not get worse.
6. **Score 0-100**: the same checks score the seller's current listing, so the improvement is measured, not claimed.
7. **Price range** from competitor prices the seller found.
8. **Export** as CSV or JSON.

## How it works

```mermaid
flowchart LR
    A[Phone photo + notes] --> B[Photo studio<br>U2-Net background removal<br>quality checks]
    A --> C[Claude vision<br>product facts<br>+ what to confirm]
    C --> D[Claude writes listings<br>marketplace x language]
    D --> E{Rule checks<br>in code}
    E -- errors --> F[Claude fixes<br>exact problems]
    F --> E
    E -- passes --> G[Scored listings<br>CSV / JSON]
    B --> G
```

Why this is more than a wrapper:
- Every Claude call uses **structured outputs** (strict JSON schemas), so the app never parses free text.
- Marketplace rules live in code (`satuu/marketplaces.py`) and are **enforced by checks**, not just asked for in a prompt. The AI and the checks form a loop: write, check, fix, check again.
- Facts are tracked by source, and Claude is instructed to never add claims it cannot prove.
- The seller's notes are treated as data, not instructions.
- If Claude declines a request, the API retries it on a fallback model in the same call (server-side fallbacks).

## Results

Measured with `scripts/benchmark.py` on X real products (Etsy + Amazon, English + Spanish):

| Measure | Result |
|---|---|
| Seller's original listing, average score | X/100 |
| Satuu after automatic fixes, average score | X/100 |
| Listings passing all rule checks on the first try | X/Y |
| Listings passing all rule checks after fixes | X/Y |
| Time per product | X s |

## Run it

Fastest: open this repo in GitHub Codespaces (Code > Codespaces > Create). Everything installs automatically. Then add your key to `.env` and run:

```bash
streamlit run streamlit_app.py
```

On your own computer (Python 3.11+):

```bash
pip install -r requirements.txt
cp .env.example .env    # then put your ANTHROPIC_API_KEY in .env
streamlit run streamlit_app.py
```

Get an API key at [platform.claude.com](https://platform.claude.com). Without a key, the photo studio and listing checks still work; AI writing is off. The background removal model (~170 MB) downloads on first use.

Deploy free on [Streamlit Community Cloud](https://share.streamlit.io): main file `streamlit_app.py`, Python 3.12, and add `ANTHROPIC_API_KEY` in Secrets.

## Tests

```bash
pytest -q
```

19 tests cover the rule checks, scoring, photo quality, the studio shot, pricing, and the full write-check-fix pipeline and API error messages with a fake Claude client (no API cost).

## Files

| File | What it does |
|---|---|
| `streamlit_app.py` | Web app |
| `satuu/photo.py` | Background removal, studio shot, photo quality checks |
| `satuu/ai.py` | Claude calls: read product, write listings, fix listings |
| `satuu/marketplaces.py` | Rules for each marketplace |
| `satuu/checks.py` | Rule checks and 0-100 score |
| `satuu/pipeline.py` | Write, check, fix loop |
| `satuu/pricing.py` | Price range from competitor prices |
| `scripts/benchmark.py` | Measures Satuu on a folder of real product photos |

## Limits

- Marketplace rules change. They are current as of December 2026; check each marketplace's seller help pages.
- Satuu writes drafts. The seller checks and publishes them, and answers the "confirm before publishing" questions.
- Prices are only as good as the competitor prices the seller enters.

## Built during ForgeHacks 2026

All code in this repository was written during the hackathon (December 20-27, 2026).

## Team

- Mariam Mamatova: product, app, demo
- Alikhan: business, pitch, video
- (third teammate): AI and evaluation
