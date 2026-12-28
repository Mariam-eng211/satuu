# Satuu

![tests](https://github.com/Mariam-eng211/satuu/actions/workflows/tests.yml/badge.svg)

**One product photo in. Ready-to-sell listings for every marketplace, in any language, out.**

Satuu ("selling" in Kyrgyz) helps small online sellers anywhere in the world. Take one photo of your product with your phone. Satuu cleans the photo, works out what the product is, writes listings for Etsy, Amazon, eBay, Shopify and Instagram in the languages your buyers speak, checks every listing against that marketplace's rules, and fixes what breaks.

## The problem

Millions of small sellers now sell online: Etsy alone had about 5.6 million active sellers in 2025 ([Etsy FY2025 results](https://investors.etsy.com/_assets/_fea57334fe81a735b34cf3bf4bdcb553/etsy/db/938/10062/earnings_release/Exhibit+99.1+12.31.2025.pdf)), and independent sellers make more than 60% of sales in Amazon's store ([Amazon 2025 Small Business Empowerment Report](https://www.aboutamazon.com/news/small-business/amazon-2025-small-business-empowerment-report)).

But every listing is a small exam:
- Every marketplace has different rules: Etsy allows 140 characters in a title and exactly 13 tags of up to 20 characters, eBay allows 80 characters, Amazon wants short titles, 5 bullet points and no symbols, and Instagram allows 5 hashtags.
- Words like "best", "guaranteed", "eco-friendly" or another company's brand name can get a listing restricted.
- Phone photos on a kitchen table look unprofessional next to studio shots.
- Reaching buyers abroad means writing in a language you may not speak.

Big sellers pay agencies and expensive tools for this. A person selling handmade mugs from their kitchen, or clothes from a small workshop in Bishkek, Lagos or Lima, does it alone, late at night, and often gets it wrong.

## What Satuu does

1. **Photo studio**: removes the background with an open-source model (U²-Net), places the product on a 2000x2000 white square with a soft shadow, and checks the photo for resolution, light and blur.
2. **Product reading**: Claude looks at the photo and the seller's notes and lists the facts, marking each one as seen in the photo, given by the seller, or a guess.
3. **No invented facts**: guesses are left out of the listings, and anything a buyer needs that Satuu cannot see (size, dishwasher safe) becomes a question for the seller. The seller answers, and Satuu rewrites the listings with the answers.
4. **Listings for every marketplace and language**: written natively in each language, not translated word by word, following each marketplace's limits.
5. **Rule checks and automatic fixes**: code checks every listing (length, tags, ALL CAPS, symbols, repeated words, risky claims, other brands). Listings with errors go back to Claude with the exact problems, up to 2 rounds. A fix is kept only if it does not score worse.
6. **Score 0-100**: the same checks score the seller's current listing, so the improvement is measured, not claimed.
7. **Edit, copy, export**: every field can be edited and is re-checked as you type; copy one field or the whole listing, or download CSV or JSON.
8. **Price range** from competitor prices the seller found.

## How it works

```mermaid
flowchart LR
    A[Phone photo + notes] --> B[Photo studio in the browser<br>U²-Net + ONNX Runtime Web]
    A --> C[Claude vision<br>product facts<br>+ questions for the seller]
    C --> D[Claude writes listings<br>marketplace x language]
    D --> E{Rule checks<br>in code}
    E -- errors --> F[Claude fixes<br>exact problems]
    F --> E
    E -- passes --> G[Scored listings<br>edit, copy, CSV, JSON]
    B --> G
```

Why this is more than a wrapper:
- Every Claude call uses **structured outputs** (strict JSON schemas), so the app never parses free text.
- Marketplace rules live in code (`public/rules.js`) and are **enforced by checks**, not just asked for in a prompt. The AI and the checks form a loop: write, check, fix, check again.
- Facts are tracked by source. Guesses never reach a listing.
- **Background removal runs on the seller's own device** (U²-Net in the browser through WebAssembly), so it costs nothing per photo.
- The prompts live on the server, so visitors can only ask for listings. The server checks an access code, validates every request and limits calls per visitor and per day, which protects the API credit.
- The seller's notes are treated as data, not instructions. If Claude declines a request, the API retries it on a fallback model in the same call (server-side fallbacks).

## Results

Measured with `scripts/benchmark.py` on X real products (Etsy + Amazon, English + Spanish):

| Measure | Result |
|---|---|
| Seller's original listing, average score | X/100 |
| Satuu after automatic fixes, average score | X/100 |
| Listings passing all rule checks on the first try | X/Y |
| Listings passing all rule checks after fixes | X/Y |
| Time per product | X s |

## Put the web app online (Vercel, free, about 10 minutes)

1. **Get an API key.** Sign in at [platform.claude.com](https://platform.claude.com), add a small prepaid amount such as $5 under Billing, and turn auto-reload off. The prepaid amount is the most the site can spend. Then create a key under API keys.
2. **Import the repo.** Sign in at [vercel.com](https://vercel.com) with GitHub. Click Add New, then Project, then Import next to `satuu`. Framework Preset: Other. Leave the build settings empty.
3. **Add two environment variables** before you press Deploy:
   - `ANTHROPIC_API_KEY`: the key from step 1
   - `ACCESS_CODE`: a word you make up, letters, numbers and hyphens only, such as `red-cup-4821`
4. **Deploy.** Every push to `main` then updates the site by itself. If you change a variable later, open Deployments, press the three dots on the latest one, then Redeploy.
5. **Share the link** with the code after a `#`: `https://your-project.vercel.app/#red-cup-4821`. Visitors need no account.

To stop access, change `ACCESS_CODE` and redeploy, or delete the API key.

Optional variables: `CLAUDE_MODEL` (default `claude-opus-5-6`) and `CALLS_PER_DAY` (default 200).

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
ANTHROPIC_API_KEY="your key" ACCESS_CODE="tea-cup" npm start
```

Then open http://localhost:3000/#tea-cup. Without a key, the worked example, the photo clean-up and the rule checks still work. Never commit a key.

## Tests

```bash
npm test
pytest -q
```

`npm test` runs the server checks (access code, request validation, limits, error messages, request shape) against a stand-in for Claude, at no cost. `pytest` runs 20 tests for the Python version. Both run on GitHub Actions on every push.

## Python version and benchmark

Satuu started as a Python app, which is kept in this repo. It has the same pipeline and scoring, runs as a Streamlit app, and holds the benchmark script.

```bash
pip install -r requirements.txt
cp .env.example .env    # then put your ANTHROPIC_API_KEY in .env
streamlit run streamlit_app.py
python scripts/benchmark.py data/products
```

The benchmark reads product photos from a folder (plus an optional `products.csv` with columns `photo,notes,original`), runs the full pipeline and prints the Results table above. To deploy the Python version on [Streamlit Community Cloud](https://share.streamlit.io), use main file `streamlit_app.py`, Python 3.12, and add `ANTHROPIC_API_KEY` in Secrets.

## Files

| Path | What it does |
|---|---|
| `public/index.html`, `public/app.js` | The web app page: form, steps, results, editing |
| `public/rules.js` | Marketplace rules, checks, 0-100 score, price maths |
| `public/studio.js` | Photo quality checks and background removal in the browser |
| `public/ort*.js`, `public/*.wasm`, `public/u2netp.onnx.txt` | ONNX Runtime Web 1.20.1 and the U²-Net (u2netp) model, unchanged (the model is stored as base64 text) |
| `api/claude.js` | Server: access code, limits, request checks, Claude calls |
| `lib/prompts.js` | The instructions and JSON schemas given to Claude |
| `test/` | Server tests with a stand-in for Claude; `test/local.js` runs the site locally |
| `satuu/`, `streamlit_app.py` | Python version |
| `scripts/benchmark.py` | Measures Satuu on a folder of real product photos |
| `tests/` | Python tests |

## Limits

- Marketplace rules change. They are current as of December 2026 (Amazon's 75-character title limit for most categories, Instagram's 5-hashtag limit); check each marketplace's seller help pages.
- The check for risky words such as "best" works in English only.
- Satuu writes drafts. The seller checks and publishes them.
- Call limits are kept in server memory and restart with the server, so the prepaid credit is the real cap.
- Prices are only as good as the competitor prices the seller enters.

## Credits

Background removal uses [U²-Net](https://github.com/xuebinqin/U-2-Net) (Apache-2.0) and [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT). Example photo by Rachel Michetti (CC0).

## Built during ForgeHacks 2026

All code in this repository was written during the hackathon (December 20-27, 2026).

## Team

- Mariam Mamatova: product, app, demo
- Alikhan: business, pitch, video
- Umar: AI and evaluation
