"""Bounded, read-only adapters. No remote content is evaluated or rendered."""

import asyncio
import hashlib
import json
import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from typing import Any

import httpx

from pulse import VERSION
from pulse.config import MAJOR, MAPS, MINOR, REGIONS, SOURCES, now_utc

ENDPOINT = "https://metaforge.app/api/arc-raiders/events-schedule"
MAX_BYTES = 4 * 1024 * 1024
DAY = timedelta(days=1)
ALIASES = {"Dam": "Dam Battlegrounds", "Blue Gate": "The Blue Gate"}
PARSER = "schedule-v1"


class InvalidBatch(ValueError):
    pass


@dataclass(frozen=True, order=True)
class Slot:
    map_name: str
    condition: str
    start: datetime
    end: datetime

    @property
    def identity(self) -> str:
        value = [self.map_name, self.condition, self.start.isoformat(), self.end.isoformat()]
        return hashlib.sha256(json.dumps(value).encode()).hexdigest()

    @property
    def tier(self) -> str:
        return tier(self.condition)


def tier(condition: str) -> str:
    return "major" if condition in MAJOR else "minor" if condition in MINOR else "unknown"


@dataclass(frozen=True)
class Batch:
    slots: tuple[Slot, ...]
    timestamp: datetime
    until: datetime
    complete: bool


@dataclass(frozen=True)
class Fetch:
    checked: datetime
    status: int | None
    body: bytes = b""
    error: str | None = None
    retry: datetime | None = None

    @property
    def digest(self) -> str | None:
        return hashlib.sha256(self.body).hexdigest() if self.body else None


def millis(value: object) -> datetime:
    if type(value) is not int or not 10**12 <= value < 10**13:
        raise InvalidBatch("invalid_epoch_ms")
    return datetime.fromtimestamp(value / 1000, UTC)


def flight(body: bytes) -> dict[str, Any]:
    """Decode only JSON string chunks and the relevant fields, never JavaScript."""
    chunks = re.findall(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)', body.decode())
    stream = "".join(json.loads(chunk) for chunk in chunks)
    result = {}
    for field in ("liveEntries", "serverNow", "lookAheadMs"):
        marker = f'"{field}":'
        if stream.count(marker) != 1:
            raise InvalidBatch("page_schema_changed")
        result[field], _ = json.JSONDecoder().raw_decode(stream.split(marker, 1)[1].lstrip())
    return result


def parse(source: str, region: str, fetch: Fetch) -> Batch:
    try:
        return _parse(source, region, fetch)
    except InvalidBatch:
        raise
    except (KeyError, ValueError, TypeError, AttributeError, RecursionError) as exc:
        raise InvalidBatch("invalid_structure") from exc


def _parse(source: str, region: str, fetch: Fetch) -> Batch:
    key = REGIONS[region][1]
    community = source == "metaforge"
    data = json.loads(fetch.body) if community else flight(fetch.body)
    if community and data["region"] != key:
        raise InvalidBatch("region_mismatch")
    if not community and data["lookAheadMs"] != 86400000:
        raise InvalidBatch("window_changed")
    timestamp = millis(data["cachedAt" if community else "serverNow"])
    if timestamp > fetch.checked + timedelta(minutes=2):
        raise InvalidBatch("future_timestamp")
    timestamp = min(timestamp, fetch.checked)
    until = timestamp + DAY
    rows = data["data" if community else "liveEntries"]
    if not isinstance(rows, list) or not 1 <= len(rows) <= 2500:
        raise InvalidBatch("unexpected_count")
    complete = True
    slots: set[Slot] = set()
    for row in rows:
        if community:
            label, name = row["name"], row["map"]
            left, right = row["startTime"], row["endTime"]
        else:
            label, name = row["conditionName"], row["mapDisplayName"]
            if region == "europe":
                left, right = row["startTimestamp"], row["endTimestamp"]
            else:
                times = row["regionTimestamps"]
                if times == "$undefined":
                    complete = False
                    continue
                left, right = times[key]
            if (
                type(row["durationInSeconds"]) is not int
                or right - left != row["durationInSeconds"] * 1000
            ):
                raise InvalidBatch("duration_mismatch")
        name = ALIASES.get(name, name)
        if name not in MAPS or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 '&-]{0,79}", label):
            raise InvalidBatch("unknown_map_or_invalid_condition")
        start, end = millis(left), millis(right)
        if not timedelta(0) < end - start <= DAY or abs(start - timestamp) > 7 * DAY:
            raise InvalidBatch("invalid_interval")
        if end > fetch.checked and start < until:
            slots.add(Slot(name, label, start, end))
    if not slots:
        raise InvalidBatch("empty_window")
    # A truncated response must not revoke a full day of known slots.
    if max(s.end for s in slots) < until - timedelta(hours=2):
        raise InvalidBatch("incomplete_horizon")
    return Batch(tuple(sorted(slots)), timestamp, until, complete)


def retry_time(value: str, at: datetime) -> datetime:
    fallback = at + timedelta(minutes=5)
    try:
        if value.isascii() and value.isdigit() and len(value) <= 9:
            return at + timedelta(seconds=max(60, int(value)))
        return max(at + timedelta(minutes=1), parsedate_to_datetime(value).astimezone(UTC))
    except (ValueError, OverflowError, TypeError):
        return fallback


async def download(client: httpx.AsyncClient, source: str, region: str) -> Fetch:
    official = source == "embark"
    url = SOURCES["embark"]["url"] if official else ENDPOINT
    params = {} if official else {"region": REGIONS[region][1]}
    expected = "text/html" if official else "application/json"
    headers = {"User-Agent": f"ARC-Pulse/{VERSION}", "Accept": expected}
    for attempt in range(2):
        try:
            async with (
                asyncio.timeout(22),
                client.stream("GET", url, params=params, headers=headers) as response,
            ):
                status = response.status_code
                at = now_utc()
                if status == 429 or (status == 503 and "retry-after" in response.headers):
                    return Fetch(
                        at,
                        status,
                        error="backoff",
                        retry=retry_time(response.headers.get("retry-after", ""), at),
                    )
                if status != 200:
                    if status < 500 or attempt:
                        return Fetch(at, status, error="http_status")
                elif (
                    response.headers.get("content-type", "").split(";")[0].strip().lower()
                    != expected
                ):
                    return Fetch(at, status, error="wrong_media_type")
                else:
                    body = bytearray()
                    async for chunk in response.aiter_bytes(65536):
                        if len(body) + len(chunk) > MAX_BYTES:
                            return Fetch(at, status, error="too_large")
                        body.extend(chunk)
                    return Fetch(now_utc(), status, bytes(body))
        except (httpx.HTTPError, TimeoutError):
            if attempt:
                return Fetch(now_utc(), None, error="transport_error")
        await asyncio.sleep(4)
    raise AssertionError("unreachable")
