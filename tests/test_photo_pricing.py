import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from satuu import photo, pricing


def test_parse_and_suggest_prices():
    prices = pricing.parse_prices("18, 22 24,5; $30 and 20")
    assert prices == [18, 22, 24.5, 30, 20]
    s = pricing.suggest(prices)
    assert s["low"] <= s["median"] <= s["high"] and s["launch"] < s["median"]
    assert pricing.suggest([10, 12]) is None


def _photo(blur=0, dark=False):
    img = Image.new("RGB", (1200, 1200), (40, 40, 40) if dark else (230, 225, 215))
    d = ImageDraw.Draw(img)
    for i in range(0, 1200, 40):
        d.line((i, 0, i, 1200), fill=(20, 60, 160), width=3)
    d.ellipse((300, 300, 900, 900), fill=(200, 60, 40))
    return img.filter(ImageFilter.GaussianBlur(blur)) if blur else img


def test_quality_flags_problems():
    assert photo.quality(_photo())["problems"] == []
    assert any("blurry" in p for p in photo.quality(_photo(blur=8))["problems"])
    assert any("dark" in p for p in photo.quality(_photo(dark=True).point(lambda v: v // 3))["problems"])
    assert any("resolution" in p for p in photo.quality(_photo().resize((600, 600)))["problems"])


def test_studio_shot_centers_product_on_white():
    cutout = Image.new("RGBA", (400, 300), (0, 0, 0, 0))
    ImageDraw.Draw(cutout).rectangle((100, 50, 300, 250), fill=(200, 0, 0, 255))
    shot = photo.studio_shot(cutout, size=1000)
    arr = np.asarray(shot)
    assert shot.size == (1000, 1000)
    assert tuple(arr[5, 5]) == (255, 255, 255)          # corner is white
    assert arr[500, 500][0] > 150 and arr[500, 500][1] < 60  # product in the middle
