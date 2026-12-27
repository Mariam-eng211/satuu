"""Listing rules per marketplace.

Limits as of December 2026. Marketplaces change their rules: check the seller help
pages before relying on them, and update this file.
"""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Marketplace:
    key: str
    name: str
    title_max: int                 # hard limit in characters
    title_ideal: tuple[int, int]   # recommended range
    bullets: int                   # number of bullet points (0 = none)
    tags: int                      # number of tags/keywords (0 = none)
    tag_max: int = 0               # max characters per tag (0 = no limit)
    description_words: tuple[int, int] = (80, 300)
    tag_style: str = "keyword phrases"
    notes: str = ""
    extra_banned: tuple[str, ...] = field(default_factory=tuple)


MARKETPLACES: dict[str, Marketplace] = {
    m.key: m for m in [
        Marketplace(
            "amazon", "Amazon", title_max=75, title_ideal=(40, 75), bullets=5, tags=7,
            tag_style="backend search terms, no brand names, no repeats from the title",
            notes="Title: brand if given, product type, key feature, size or color. No ALL CAPS, no symbols "
                  "like ! $ ?, no promotional words, no word more than twice. Details that do not fit go "
                  "in the bullets. 5 bullets that start with the benefit.",
        ),
        Marketplace(
            "etsy", "Etsy", title_max=140, title_ideal=(60, 140), bullets=0, tags=13, tag_max=20,
            tag_style="multi-word phrases buyers type, each at most 20 characters",
            notes="Title: what it is first, then material, style and who it is for. "
                  "Exactly 13 tags. Warm, personal description that tells how it is made.",
        ),
        Marketplace(
            "ebay", "eBay", title_max=80, title_ideal=(50, 80), bullets=0, tags=6,
            tag_style="item specifics as 'Name: value'",
            notes="Title packed with searchable words buyers use; condition and size matter. "
                  "Item specifics as tags.",
        ),
        Marketplace(
            "shopify", "Shopify / own store", title_max=70, title_ideal=(30, 70), bullets=4, tags=8,
            description_words=(100, 300),
            notes="Product title also used as the page title for search engines (about 70 characters). "
                  "Include a meta description of about 155 characters as the first line of the description.",
        ),
        Marketplace(
            "instagram", "Instagram / Facebook shop", title_max=60, title_ideal=(20, 60), bullets=0, tags=5,
            tag_style="hashtags starting with #", description_words=(40, 150),
            notes="Short catchy title, a friendly caption with a call to action, and relevant hashtags "
                  "(Instagram allows up to 5).",
        ),
    ]
}

LANGUAGES = ["English", "Spanish", "French", "German", "Portuguese", "Italian", "Russian", "Turkish",
             "Arabic", "Hindi", "Indonesian", "Japanese", "Korean", "Chinese", "Kyrgyz", "Kazakh", "Uzbek"]

# Claims that marketplaces restrict or that need proof the seller rarely has.
RISKY_PHRASES = [
    "best", "#1", "number one", "guaranteed", "guarantee", "100%", "cure", "cures", "heals",
    "fda approved", "clinically proven", "doctor recommended", "eco-friendly", "non-toxic",
    "free shipping", "discount", "cheapest", "limited time", "buy now", "hot item",
    "authentic", "genuine", "replica", "inspired by",
]
# Brand names that a small seller usually may not use unless they sell that brand.
PROTECTED_BRANDS = [
    "nike", "adidas", "gucci", "louis vuitton", "chanel", "apple", "iphone", "samsung", "disney",
    "lego", "rolex", "prada", "zara", "ikea", "marvel", "pokemon", "barbie", "starbucks",
]
