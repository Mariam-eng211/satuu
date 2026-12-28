"""Pipeline and AI layer with a fake Claude client (no API calls, no cost)."""

import asyncio
import json
from types import SimpleNamespace

import pytest

from satuu import ai, pipeline
from tests.test_checks import GOOD_ETSY

FACTS = {"product_name": "Ceramic mug", "category": "Home & Kitchen", "attributes": [],
         "key_features": [], "target_buyers": [], "search_keywords": ["ceramic mug", "pottery"],
         "needs_confirmation": ["Is it dishwasher safe?"], "photo_tips": []}


class FakeMessages:
    def __init__(self, answers, stop_reason="end_turn"):
        self.answers, self.stop_reason, self.calls = list(answers), stop_reason, []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        text = json.dumps(self.answers.pop(0))
        return SimpleNamespace(stop_reason=self.stop_reason, content=[SimpleNamespace(type="text", text=text)])


@pytest.fixture
def fake_claude(monkeypatch):
    def install(answers, stop_reason="end_turn"):
        messages = FakeMessages(answers, stop_reason)
        monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
        monkeypatch.setattr(ai, "_client", SimpleNamespace(beta=SimpleNamespace(messages=messages)))
        return messages
    return install


BROKEN = dict(GOOD_ETSY, title="THE BEST HANDMADE CERAMIC MUG EVER MADE BY HAND IN MY STUDIO FOR YOU")


def test_pipeline_fixes_rule_breaks(fake_claude):
    messages = fake_claude([{"listings": [BROKEN]}, {"listings": [GOOD_ETSY]}])
    out = asyncio.run(pipeline.run(FACTS, ["etsy"], ["English"]))
    assert out["fixed"] == 1 and out["first_passed"] == [False]
    assert out["results"][0]["listing"]["title"] == GOOD_ETSY["title"]
    assert out["results"][0]["score"] > out["first_scores"][0]
    fix_call = messages.calls[1]
    assert "ALL CAPS" in fix_call["messages"][0]["content"][0]["text"]


def test_pipeline_scores_original_listing(fake_claude):
    fake_claude([{"listings": [GOOD_ETSY]}])
    out = asyncio.run(pipeline.run(FACTS, ["etsy"], ["English"], original="cute mug\nnice mug for sale"))
    assert out["original"]["score"] < out["results"][0]["score"]
    assert out["fixed"] == 0


def test_fix_is_not_kept_if_worse(fake_claude):
    worse = dict(BROKEN, tags=[], description="")
    fake_claude([{"listings": [BROKEN]}, {"listings": [worse]}, {"listings": [worse]}])
    out = asyncio.run(pipeline.run(FACTS, ["etsy"], ["English"]))
    assert out["results"][0]["listing"]["title"] == BROKEN["title"]


def test_write_request_contains_rules_and_facts(fake_claude):
    messages = fake_claude([{"listings": [GOOD_ETSY]}])
    asyncio.run(ai.write_listings(FACTS, ["etsy", "amazon"], ["English", "Spanish"], brand="Clayhouse"))
    call = messages.calls[0]
    assert "exactly 13 tags" in call["system"] and "75 characters" in call["system"]
    body = call["messages"][0]["content"][0]["text"]
    assert "Clayhouse" in body and "dishwasher" in body
    assert call["output_config"]["format"]["schema"] == ai.LISTINGS_SCHEMA
    assert call["fallbacks"] == "default"


def test_analyze_sends_image_and_notes(fake_claude):
    messages = fake_claude([FACTS])
    facts = asyncio.run(ai.analyze_product(b"img", "image/png", "350 ml"))
    content = messages.calls[0]["messages"][0]["content"]
    assert content[0]["type"] == "image" and "350 ml" in content[1]["text"]
    assert facts["product_name"] == "Ceramic mug"


def test_unusable_answer_raises(fake_claude):
    fake_claude([FACTS], stop_reason="refusal")
    with pytest.raises(ai.AIError):
        asyncio.run(ai.analyze_product(b"img", "image/png"))


def test_bad_api_key_gives_plain_message(fake_claude):
    import anthropic
    import httpx2 as httpx

    messages = fake_claude([])
    request = httpx.Request("POST", "https://api.anthropic.com/v1/messages")

    async def reject(**kwargs):
        raise anthropic.AuthenticationError("invalid x-api-key", response=httpx.Response(401, request=request), body=None)

    messages.create = reject
    with pytest.raises(ai.AIError, match="did not accept the API key"):
        asyncio.run(ai.analyze_product(b"img", "image/png"))


def test_key_whitespace_and_quotes_are_removed(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", '  "sk-test-123"\n')
    monkeypatch.setattr(ai, "_client", None)
    assert ai.client().api_key == "sk-test-123"
    monkeypatch.setattr(ai, "_client", None)


def test_no_fallbacks_sent_for_haiku():
    assert ai.fallback_args("claude-haiku-5-5") == {}
    assert ai.fallback_args("claude-opus-5-6")["fallbacks"] == "default"
