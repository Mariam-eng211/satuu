from satuu.checks import check_listing, find_phrases, score_listing

GOOD_ETSY = {
    "marketplace": "etsy", "language": "English",
    "title": "Handmade Ceramic Coffee Mug, Speckled Stoneware Cup, Rustic Pottery Gift for Tea Lovers",
    "bullets": [],
    "description": " ".join(["Each mug is thrown by hand in my small studio and glazed in a speckled finish."] * 8),
    "tags": ["ceramic mug", "handmade mug", "pottery mug", "stoneware cup", "coffee mug", "tea cup",
             "rustic mug", "speckled mug", "gift for her", "kitchen gift", "coffee lover", "tea lover",
             "housewarming gift"],
}


def fields(problems):
    return {p["field"] for p in problems}


def test_good_listing_passes_and_scores_high():
    problems = check_listing(GOOD_ETSY)
    assert not [p for p in problems if p["severity"] == "error"]
    assert score_listing(GOOD_ETSY, problems, ["ceramic mug", "pottery"]) >= 90


def test_etsy_tag_rules():
    listing = dict(GOOD_ETSY, tags=GOOD_ETSY["tags"] + ["one more tag"] + ["a very long tag that breaks the limit"])
    msgs = " ".join(p["message"] for p in check_listing(listing))
    assert "at most 13 tags" in msgs and "over 20 characters" in msgs


def test_title_limits_per_marketplace():
    long_title = "Handmade ceramic coffee mug with speckled glaze and comfortable handle for tea"  # 78
    assert "title" not in fields([p for p in check_listing({"marketplace": "ebay", "title": long_title}) if p["severity"] == "error"])
    shop = check_listing({"marketplace": "shopify", "title": long_title})
    assert any("allows 70" in p["message"] for p in shop)


def test_amazon_symbols_and_caps():
    msgs = " ".join(p["message"] for p in check_listing({"marketplace": "amazon", "title": "GREAT MUG FOR YOU!!!"}))
    assert "ALL CAPS" in msgs and "symbols" in msgs


def test_risky_claims_and_brands():
    listing = dict(GOOD_ETSY, description="The best eco-friendly mug, like Starbucks cups. 100% guaranteed.")
    msg = " ".join(p["message"] for p in check_listing(listing))
    assert "best" in msg and "eco-friendly" in msg and "100%" in msg and "starbucks" in msg


def test_own_brand_is_allowed():
    listing = dict(GOOD_ETSY, description=GOOD_ETSY["description"] + " Made by Ikea.")
    assert "claims" in fields(check_listing(listing))
    assert "claims" not in fields(check_listing(listing, allowed_brands=["IKEA"]))


def test_phrase_matching_uses_word_boundaries():
    assert find_phrases("bestseller in the bestiary", ["best"]) == []
    assert find_phrases("the best mug", ["best"]) == ["best"]
    assert find_phrases("#1 seller", ["#1"]) == ["#1"]


def test_score_rewards_better_listing():
    weak = {"marketplace": "etsy", "title": "mug", "description": "nice mug", "tags": ["mug"]}
    assert score_listing(weak) < 40 < score_listing(GOOD_ETSY)
