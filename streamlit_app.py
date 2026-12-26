"""Satuu web app: one product photo in, ready-to-sell listings for every marketplace out.

Run:     streamlit run streamlit_app.py
Deploy:  Streamlit Community Cloud, main file streamlit_app.py, secret ANTHROPIC_API_KEY.
"""

import asyncio
import csv
import io
import json
import os

import streamlit as st
from dotenv import load_dotenv

load_dotenv()
for key in ("ANTHROPIC_API_KEY", "CLAUDE_MODEL", "CLAUDE_EFFORT"):
    try:
        if key in st.secrets and not os.getenv(key):
            os.environ[key] = str(st.secrets[key]).strip()
    except Exception:  # no secrets file locally
        pass

from satuu import ai, photo, pipeline, pricing  # noqa: E402
from satuu.marketplaces import LANGUAGES, MARKETPLACES  # noqa: E402

MAX_RUNS_PER_SESSION = 15

st.set_page_config(page_title="Satuu: listings from one photo", layout="wide")
st.session_state.setdefault("runs", 0)


@st.cache_resource(show_spinner="Loading the background removal model (first time only)...")
def warm_photo_model():
    from PIL import Image
    photo.remove_background(Image.new("RGB", (64, 64), "white"))
    return True


def code_box(label: str, text: str):
    st.caption(label)
    st.code(text or "-", language=None, wrap_lines=True)


def listings_csv(results: list[dict]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["marketplace", "language", "score", "title", "bullets", "description", "tags"])
    for r in results:
        listing = r["listing"]
        writer.writerow([MARKETPLACES[listing["marketplace"]].name, listing["language"], r["score"],
                         listing["title"], " | ".join(listing["bullets"]), listing["description"],
                         ", ".join(listing["tags"])])
    return buf.getvalue()


# ---------- sidebar ----------
with st.sidebar:
    st.header("Where do you sell?")
    marketplaces = st.multiselect("Marketplaces", list(MARKETPLACES), default=["etsy", "amazon"],
                                  format_func=lambda k: MARKETPLACES[k].name)
    languages = st.multiselect("Listing languages", LANGUAGES, default=["English", "Spanish"],
                               accept_new_options=True)
    brand = st.text_input("Your brand name (optional)", help="Only your own brand. Satuu flags other brand names.")
    st.divider()
    if ai.available():
        st.caption(f"AI: Claude ({ai.MODEL})")
    else:
        st.warning("No ANTHROPIC_API_KEY set: photo studio and listing checks work, AI writing is off.")

# ---------- input ----------
st.title("Satuu")
st.markdown("**One product photo in. Ready-to-sell listings for every marketplace, in any language, out.** "
            "Satuu cleans your photo, reads the product, writes listings that follow each marketplace's rules, "
            "checks them, and fixes what breaks.")

left, right = st.columns([1, 1])
with left:
    upload = st.file_uploader("Product photo", type=["jpg", "jpeg", "png", "webp"])
    notes = st.text_area("What should buyers know? (optional)", height=110,
                         placeholder="e.g. handmade ceramic mug, 350 ml, dishwasher safe, made in my home studio")
with right:
    original = st.text_area("Improve an existing listing (optional)", height=110,
                            placeholder="Paste your current title on the first line, then the description.")
    competitor_prices = st.text_input("Competitor prices you found (optional)", placeholder="e.g. 18, 22, 24.5, 30")

go = st.button("Create my listings", type="primary", width="stretch",
               disabled=upload is None or not marketplaces or not languages)

if go:
    if st.session_state.runs >= MAX_RUNS_PER_SESSION:
        st.warning("Demo limit reached for this visit. Refresh the page later to try again.")
        st.stop()
    st.session_state.runs += 1
    data = upload.getvalue()
    out = {"marketplaces": marketplaces}
    try:
        with st.status("Working on your product...", expanded=True) as status:
            st.write("Cleaning the photo")
            warm_photo_model()
            img = photo.load(data)
            out["original_photo"] = img
            out["photo_quality"] = photo.quality(img)
            out["studio"] = photo.studio_shot(photo.remove_background(img))
            if ai.available():
                st.write("Reading the product")
                out["facts"] = asyncio.run(ai.analyze_product(data, upload.type or "image/jpeg", notes))
                out["run"] = asyncio.run(pipeline.run(out["facts"], marketplaces, languages, brand, original,
                                                      progress=st.write))
            elif original.strip():
                out["run"] = {"results": [], "first_scores": [], "first_passed": [], "fixed": 0,
                              "original": pipeline.evaluate(pipeline.original_as_listing(original, marketplaces[0]),
                                                            [], brand)}
            out["prices"] = pricing.suggest(pricing.parse_prices(competitor_prices))
            status.update(label="Done", state="complete", expanded=False)
    except ai.AIError as e:
        st.error(str(e))
        st.stop()
    st.session_state.out = out

# ---------- results ----------
out = st.session_state.get("out")
if out:
    st.header("1. Photo")
    c1, c2, c3 = st.columns([1, 1, 1])
    c1.image(out["original_photo"], caption="Your photo", width="stretch")
    c2.image(out["studio"], caption="Marketplace-ready (2000x2000, white background)", width="stretch")
    c2.download_button("Download photo", photo.to_bytes(out["studio"]), "satuu-photo.jpg", "image/jpeg",
                       width="stretch")
    with c3:
        q = out["photo_quality"]
        st.caption(f"Original: {q['width']}x{q['height']} px")
        tips = q["problems"] + out.get("facts", {}).get("photo_tips", [])
        if tips:
            st.markdown("**To sell better:**\n" + "\n".join(f"- {t}" for t in tips))
        else:
            st.success("Photo looks good.")

    facts = out.get("facts")
    if facts:
        st.header("2. What Satuu sees")
        f1, f2 = st.columns([1, 1])
        with f1:
            st.subheader(facts["product_name"])
            st.caption(facts["category"])
            for a in facts["attributes"]:
                mark = {"photo": "from photo", "seller_notes": "from your notes", "guess": "guess, please check"}
                st.write(f"{a['name']}: **{a['value']}** ({mark.get(a['source'], a['source'])})")
        with f2:
            if facts["needs_confirmation"]:
                st.warning("Confirm before publishing (Satuu left these out on purpose):\n"
                           + "\n".join(f"- {x}" for x in facts["needs_confirmation"]))
            st.caption("Buyer search keywords")
            st.write(", ".join(facts["search_keywords"]))

    run = out.get("run")
    if run:
        results = run["results"]
        st.header("3. Your listings")
        before = run.get("original")
        if results:
            avg = round(sum(r["score"] for r in results) / len(results))
            m1, m2, m3 = st.columns(3)
            if before:
                m1.metric("Your current listing", f"{before['score']}/100")
            m2.metric("Satuu listings (average)", f"{avg}/100", delta=f"+{avg - before['score']}" if before else None)
            m3.metric("Rule problems fixed automatically", run["fixed"])
        elif before:
            st.metric("Your current listing", f"{before['score']}/100")
        if before and before["problems"]:
            with st.expander("Problems in your current listing"):
                for p in before["problems"]:
                    st.write(f"- {p['message']}")

        if results:
            tabs = st.tabs([f"{MARKETPLACES[r['listing']['marketplace']].name} · {r['listing']['language']} "
                            f"({r['score']})" for r in results])
            for tab, r in zip(tabs, results):
                listing, m = r["listing"], MARKETPLACES[r["listing"]["marketplace"]]
                with tab:
                    code_box(f"Title ({len(listing['title'])}/{m.title_max} characters)", listing["title"])
                    if listing["bullets"]:
                        code_box("Bullet points", "\n".join(f"- {b}" for b in listing["bullets"]))
                    code_box("Description", listing["description"])
                    if listing["tags"]:
                        code_box(f"Tags ({len(listing['tags'])})", ", ".join(listing["tags"]))
                    if r["problems"]:
                        st.info("Still worth a look:\n" + "\n".join(f"- {p['message']}" for p in r["problems"]))
                    else:
                        st.success(f"Passes all {m.name} checks.")

            st.download_button("Download all listings (CSV)", listings_csv(results), "satuu-listings.csv",
                               "text/csv")
            st.download_button("Download all listings (JSON)",
                               json.dumps([r["listing"] for r in results], ensure_ascii=False, indent=2),
                               "satuu-listings.json", "application/json")

    prices = out.get("prices")
    if prices:
        st.header("4. Price")
        p1, p2, p3, p4 = st.columns(4)
        p1.metric("Launch price", f"{prices['launch']:.2f}")
        p2.metric("Typical (median)", f"{prices['median']:.2f}")
        p3.metric("Low end", f"{prices['low']:.2f}")
        p4.metric("High end", f"{prices['high']:.2f}")
        st.caption(f"Based on the {prices['count']} competitor prices you entered. {prices['advice']}")

st.divider()
st.caption(f"Satuu does not store your photos or listings. Demo limited to {MAX_RUNS_PER_SESSION} products per "
           "visit. Marketplace rules as of December 2026: check each marketplace's seller help pages. "
           "Built for ForgeHacks 2026.")
