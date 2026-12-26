"""Price suggestion from competitor prices the seller found."""

import re
import statistics


def parse_prices(text: str) -> list[float]:
    prices = []
    for raw in re.findall(r"\d+(?:[.,]\d+)?", text or ""):
        value = float(raw.replace(",", "."))
        if value > 0:
            prices.append(value)
    return prices


def suggest(prices: list[float]) -> dict | None:
    """Needs at least 3 prices. Returns low/median/high and a suggested range."""
    if len(prices) < 3:
        return None
    prices = sorted(prices)
    q = statistics.quantiles(prices, n=4, method="inclusive")
    low, median, high = q[0], q[1], q[2]
    return {
        "count": len(prices),
        "min": prices[0], "max": prices[-1],
        "low": round(low, 2), "median": round(median, 2), "high": round(high, 2),
        "launch": round(median * 0.95, 2),
        "advice": ("Start near the launch price to win first sales and reviews, then move toward "
                   "the median. Price above the high end only with better photos, reviews or materials."),
    }
