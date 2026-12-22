"""Isolated boundary fixtures; never load upstream archives or write to a live feed."""

import json
from datetime import UTC, datetime, timedelta
from email.utils import format_datetime
from unittest.mock import AsyncMock

import httpx
import pytest

from pulse import sources
from pulse.sources import DAY, Fetch, InvalidBatch, download, parse, retry_time

AT = datetime(2030, 1, 1, 23, 30, tzinfo=UTC)


def ms(at: datetime) -> int:
    return int(at.timestamp() * 1000)


def sample(region="europe", labels=("Test A", "Test B", "Test C"), checked=AT, issued=AT):
    rows = [
        {
            "name": label,
            "map": "Dam",
            "startTime": ms(AT - timedelta(minutes=30)),
            "endTime": ms(AT + timedelta(minutes=30)),
        }
        for label in labels
    ]
    rows.append(
        {
            "name": "Test Next",
            "map": "Blue Gate",
            "startTime": ms(AT + timedelta(hours=23)),
            "endTime": ms(AT + DAY),
        }
    )
    return Fetch(
        checked, 200, json.dumps({"data": rows, "region": region, "cachedAt": ms(issued)}).encode()
    )


def test_parse_concurrent_duplicate_rollover():
    result = parse("metaforge", "asia", sample("east-asia", ("Test B", "Test B", "Test A")))
    assert len(result.slots) == 3 and result.complete
    assert result.slots[0].map_name == "Dam Battlegrounds"
    assert result.slots[-1].map_name == "The Blue Gate"
    assert result.slots[0].tier == "unknown"
    assert result.until == AT + DAY
    assert len({x.identity for x in result.slots}) == 3


def test_condition_tiers():
    batch = parse("metaforge", "europe", sample(labels=("Husk Graveyard", "Night Raid")))
    assert {slot.condition: slot.tier for slot in batch.slots} == {
        "Husk Graveyard": "minor",
        "Night Raid": "major",
        "Test Next": "unknown",
    }


@pytest.mark.parametrize(
    "key,value",
    [
        ("region", "brazil"),
        ("cachedAt", ms(AT) // 1000),
        ("cachedAt", ms(AT + DAY)),
        ("data", []),
        ("data", [None]),
        ("data", {}),
        ("data", [{}]),
    ],
)
def test_malformed_batch(key, value):
    payload = json.loads(sample().body)
    payload[key] = value
    with pytest.raises(InvalidBatch):
        parse("metaforge", "europe", Fetch(AT, 200, json.dumps(payload).encode()))


@pytest.mark.parametrize(
    "key,value",
    [
        ("startTime", False),
        ("startTime", ms(AT + DAY)),
        ("endTime", ms(AT - DAY)),
        ("map", "Test Unknown"),
        ("name", "<x>"),
    ],
)
def test_reject_bad_row_in_otherwise_valid_batch(key, value):
    payload = json.loads(sample().body)
    payload["data"][0][key] = value
    with pytest.raises(InvalidBatch):
        parse("metaforge", "europe", Fetch(AT, 200, json.dumps(payload).encode()))


def test_page_decodes_json_chunks_and_never_infers_region():
    entry = {
        "conditionName": "Test",
        "mapDisplayName": "Spaceport",
        "durationInSeconds": 3600,
        "startTimestamp": ms(AT),
        "endTimestamp": ms(AT + timedelta(hours=1)),
        "regionTimestamps": {"brazil": [ms(AT + timedelta(hours=23)), ms(AT + DAY)]},
    }
    obj = {
        "serverNow": ms(AT),
        "lookAheadMs": 86400000,
        "liveEntries": [entry, dict(entry, regionTimestamps="$undefined")],
    }
    stream = json.dumps(obj, separators=(",", ":"))
    html = "".join(
        f"<script>self.__next_f.push([1,{json.dumps(x)}])</script>"
        for x in (stream[:45], stream[45:])
    )
    fetched = Fetch(AT, 200, html.encode())
    batch = parse("embark", "south-america", fetched)
    assert not batch.complete and len(batch.slots) == 1 and batch.slots[0].end == AT + DAY
    with pytest.raises(InvalidBatch):
        parse("embark", "asia", fetched)


@pytest.mark.parametrize(
    "status,expected",
    [
        (429, "backoff"),
        (304, "http_status"),
        (403, "http_status"),
        (302, "http_status"),
        (200, "wrong_media_type"),
    ],
)
async def test_transport_rejections(status, expected):
    def reply(request):
        assert request.url.params["region"] == "brazil"
        assert request.headers["User-Agent"].startswith("ARC-Pulse/")
        return httpx.Response(status, text="ignored", headers={"Retry-After": "120"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(reply)) as client:
        failure = await download(client, "metaforge", "south-america")
        assert failure.error == expected and not failure.body
        if status == 429:
            assert failure.retry == failure.checked + timedelta(seconds=120)


async def test_timeout_retry_and_size_limit(monkeypatch):
    def timeout(request):
        raise httpx.ReadTimeout("timeout")

    wait = AsyncMock()
    monkeypatch.setattr(sources.asyncio, "sleep", wait)
    async with httpx.AsyncClient(transport=httpx.MockTransport(timeout)) as client:
        assert (await download(client, "metaforge", "europe")).error == "transport_error"
        wait.assert_awaited_once()
    monkeypatch.setattr(sources, "MAX_BYTES", 10)
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: httpx.Response(200, json={"unexpected": 123}))
    ) as client:
        assert (await download(client, "metaforge", "europe")).error == "too_large"
    assert retry_time(format_datetime(AT + DAY), AT) == AT + DAY
    assert retry_time("invalid", AT) == AT + timedelta(minutes=5)


def test_official_channel_needs_confirmation(monkeypatch):
    from pulse.config import source_code

    monkeypatch.setenv("PULSE_SOURCE", "embark")
    monkeypatch.delenv("EMBARK_PERMISSION", raising=False)
    with pytest.raises(ValueError):
        source_code()
