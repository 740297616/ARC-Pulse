"""Shared validation and signed, query-bound keyset pagination for the read API."""

import base64
import hashlib
import hmac
import json
import re
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID

from starlette.datastructures import QueryParams

from pulse.config import MAPS, REGIONS, enabled_regions
from pulse.sources import DAY

SIGNING_KEY = secrets.token_bytes(32)  # A restarted single-worker API invalidates old cursors.
WINDOW = {"region", "from", "to", "map", "condition", "tier"}
PAGED = WINDOW | {"limit", "cursor"}
FIELDS = {
    "catalog": set(),
    "schedule": PAGED,
    "detail": {"region"},
    "history": PAGED,
    "statistics": WINDOW,
}


class Problem(Exception):
    def __init__(self, status: int, code: str, message: str, field: str | None = None):
        self.status = status
        self.error = {"code": code, "message": message}
        if field:
            self.error["field"] = field


def invalid(field: str | None = None) -> Problem:
    return Problem(422, "INVALID_QUERY", "Check the query parameters and time range.", field)


def slug(name: str) -> str:
    return re.sub("[^a-z0-9]+", "-", name.lower()).strip("-")


def instant(value: datetime) -> str:
    return value.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def parse_time(value: str, field: str) -> datetime:
    if not re.fullmatch(
        r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?Z", value
    ):
        raise invalid(field)
    try:
        return datetime.fromisoformat(value)
    except ValueError as exc:
        raise invalid(field) from exc


def arguments(kind: str, params: QueryParams) -> dict[str, str]:
    if len(params.multi_items()) != len(params) or set(params) - FIELDS[kind]:
        raise invalid()
    if kind == "catalog":
        return {}
    region = params.get("region", "")
    if region not in REGIONS:
        raise invalid("region")
    if region not in enabled_regions():
        raise Problem(503, "REGION_UNAVAILABLE", "This region is not enabled.", "region")
    if "map" in params and params["map"] not in {slug(name) for name in MAPS}:
        raise invalid("map")
    if "tier" in params and params["tier"] not in ("major", "minor", "unknown"):
        raise invalid("tier")
    if (
        "condition" in params
        and not re.fullmatch("[a-z0-9]+(-[a-z0-9]+)*", params["condition"][:81])
        or len(params.get("condition", "")) > 80
    ):
        raise invalid("condition")
    if "cursor" in params and not 1 <= len(params["cursor"]) <= 2048:
        raise invalid("cursor")
    if "limit" in params and (
        not re.fullmatch("[1-9][0-9]{0,2}", params["limit"]) or int(params["limit"]) > 500
    ):
        raise invalid("limit")
    return dict(params)


def encode(payload: bytes) -> str:
    return base64.urlsafe_b64encode(payload).decode().rstrip("=")


@dataclass
class Page:
    fingerprint: str
    anchor: datetime
    start: datetime
    end: datetime
    after: tuple[datetime, UUID] | None
    limit: int

    def following(self, start: datetime, event_id: UUID) -> str:
        payload = json.dumps(
            [self.fingerprint, instant(self.anchor), instant(start), str(event_id)]
        ).encode()
        return encode(hmac.digest(SIGNING_KEY, payload, "sha256") + payload)


def page_for(kind: str, params: dict[str, str], now: datetime, version: str) -> Page:
    params = params.copy()
    token = params.pop("cursor", None)
    fingerprint = hashlib.sha256(
        json.dumps([kind, params, version], sort_keys=True).encode()
    ).hexdigest()
    anchor, after = now, None
    if token:
        try:
            raw = base64.b64decode(token + "=" * (-len(token) % 4), altchars=b"-_", validate=True)
            sig, payload = raw[:32], raw[32:]
            if encode(raw) != token or not hmac.compare_digest(
                sig, hmac.digest(SIGNING_KEY, payload, "sha256")
            ):
                raise ValueError
            original, date, key, uid = json.loads(payload)
            anchor = datetime.fromisoformat(date)
            after = (datetime.fromisoformat(key), UUID(uid))
        except (TypeError, ValueError) as exc:
            raise Problem(400, "INVALID_CURSOR", "Invalid page cursor.", "cursor") from exc
        if fingerprint != original or now >= anchor + timedelta(minutes=5):
            raise Problem(
                409, "CURSOR_EXPIRED", "The results changed. Restart from page one.", "cursor"
            )
    archive = kind != "schedule"
    if ("from" in params) != ("to" in params) or (archive and "from" not in params):
        raise invalid("from")
    start = parse_time(params["from"], "from") if "from" in params else anchor
    end = parse_time(params["to"], "to") if "to" in params else anchor + DAY
    if end <= start:
        raise invalid("to")
    if archive:
        if end > anchor or end - start > 31 * DAY or start.year < 2000:
            raise invalid("to")
    elif start < anchor or end > anchor + DAY:
        raise invalid("from")
    return Page(fingerprint, anchor, start, end, after, int(params.get("limit", "200")))
