"""Real migrations and Postgres semantics; only run in the isolated pulse_test database."""

import os
from datetime import timedelta
from functools import partial

import httpx
import pytest
from jsonschema import Draft202012Validator, FormatChecker
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from test_sources import AT, sample

from pulse import api
from pulse.collector import LOCK, cycle
from pulse.config import engine
from pulse.models import Acquisition, Event, Member, Publication, Revision, Snapshot
from pulse.publisher import record
from pulse.query import instant
from pulse.sources import DAY, Fetch

pytestmark = pytest.mark.skipif(
    not os.getenv("DATABASE_URL", "").endswith("/pulse_test"), reason="use compose.test.yaml"
)


@pytest.fixture
async def conn(monkeypatch):
    monkeypatch.setenv("PULSE_SOURCE", "metaforge")
    monkeypatch.setenv("PULSE_INTERVAL", "600")
    monkeypatch.delenv("PULSE_REGIONS", raising=False)
    monkeypatch.setattr(
        api, "AsyncSession", partial(AsyncSession, join_transaction_mode="create_savepoint")
    )
    db = engine()
    async with db.connect() as connection:
        async with connection.begin() as transaction:
            assert await connection.scalar(text("select current_database()")) == "pulse_test"
            api.app.state.db = connection
            yield connection
            await transaction.rollback()
    await db.dispose()


@pytest.fixture
async def client(conn, monkeypatch):
    monkeypatch.setattr(api, "now_utc", lambda: AT + timedelta(minutes=2))
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=api.app), base_url="http://test/api/v1/"
    ) as c:
        yield c


async def save(conn, fetched=None, region="europe", raw=False):
    async with AsyncSession(conn, expire_on_commit=False) as session, session.begin():
        return await record(session, "metaforge", region, fetched or sample(), raw)


async def count(conn, table):
    return await conn.scalar(select(func.count()).select_from(table))


async def test_transactions_dedup_revision_loss_and_reappearance(conn):
    first = await save(conn)
    again = await save(
        conn, sample(labels=("Test C", "Test B", "Test A"), checked=AT + timedelta(seconds=1))
    )
    assert first.publication_id == again.publication_id
    assert await count(conn, Publication) == 1 and await count(conn, Member) == 4
    assert await count(conn, Snapshot) == 0 and await count(conn, Acquisition) == 2
    absent = await save(
        conn, sample(labels=("Test C", "Test A"), checked=AT + timedelta(seconds=2)), raw=True
    )
    assert absent.publication_id != first.publication_id and await count(conn, Snapshot) == 1
    assert await count(conn, Revision) == 5
    old = select(Revision.state).where(Revision.condition == "Test B").order_by(Revision.revision)
    assert list(await conn.scalars(old)) == ["scheduled", "unconfirmed"]
    await save(conn, sample(checked=AT + timedelta(seconds=3)))
    assert list(await conn.scalars(old)) == ["scheduled", "unconfirmed", "scheduled"]
    assert await count(conn, Event) == 4 and await count(conn, Revision) == 6
    assert (await save(conn)).detail == "out_of_order"
    assert (
        await save(conn, sample(labels=(), checked=AT + timedelta(seconds=4)))
    ).detail == "sudden_drop"
    assert (await save(conn, sample(checked=AT + timedelta(hours=1)))).outcome == "rejected"
    assert await count(conn, Publication) == 3


async def test_natural_expiry_is_not_a_cancellation(conn):
    await save(conn)
    later = AT + timedelta(minutes=31)
    # Roll the test horizon forward while the earlier intervals have naturally ended.
    import json

    from test_sources import ms

    body = json.loads(sample(checked=later, issued=later).body)
    for item in body["data"][:3]:
        item.update(startTime=ms(later), endTime=ms(later + timedelta(hours=1)))
    assert (await save(conn, Fetch(later, 200, json.dumps(body).encode()))).outcome == "accepted"
    assert await count(conn, Event) == 7 and await count(conn, Revision) == 7
    assert not await conn.scalar(select(Revision.event_id).where(Revision.state != "scheduled"))


async def test_schema_and_region_isolation(client, conn):
    await save(conn)
    await save(conn, sample("east-asia"), "asia")
    assert await count(conn, Event) == 8
    assert (await client.get("http://test/health/ready")).status_code == 200
    spec = (await client.get("openapi.json")).json()
    routes = {
        r.path
        for r in api.app.routes
        if r.name in ("catalog", "schedule", "history", "statistics", "detail")
    }
    assert routes == set(spec["paths"])

    def validate(reply, reference):
        schema = {
            "$ref": f"#/components/schemas/{reference}Response",
            "components": spec["components"],
        }
        Draft202012Validator(schema, format_checker=FormatChecker()).validate(reply.json())
        assert reply.headers["x-request-id"] == reply.json()["meta"]["request_id"]

    validate(await client.get("catalog"), "Catalog")
    query = {"region": "asia"}
    listing = await client.get("schedule", params=query)
    validate(listing, "Schedule")
    assert len(listing.json()["data"]["items"]) == 4
    event = "events/" + listing.json()["data"]["items"][0]["event_id"]
    validate(await client.get(event, params=query), "Detail")
    other = await client.get(event, params={"region": "europe"})
    assert other.status_code == 404
    validate(other, "Error")
    archive = {**query, "from": instant(AT - DAY), "to": instant(AT + timedelta(minutes=1))}
    for name in ("history", "statistics"):
        reply = await client.get(name, params=archive)
        validate(reply, name.title())
        assert len(reply.json()["data"]["items"]) == 3  # no future sample
        assert 0 < reply.json()["data"]["coverage_ratio"] < 0.01
    assert reply.json()["data"]["total"] == 3
    assert all(v["per_hour"] is None for v in reply.json()["data"]["items"])


async def test_filtered_keyset_pages(client, conn):
    await save(conn)
    query = {"region": "europe", "limit": 1, "map": "dam-battlegrounds", "tier": "unknown"}
    first = await client.get("schedule", params=query)
    page = first.json()["data"]
    token = page["next_cursor"]
    ids = {page["items"][0]["event_id"]}
    while page["next_cursor"]:
        page = (
            await client.get("schedule", params={**query, "cursor": page["next_cursor"]})
        ).json()["data"]
        assert page["window"] == first.json()["data"]["window"]
        ids.add(page["items"][0]["event_id"])
    assert len(ids) == 3
    for extra, expected in [
        ({"cursor": token + "x"}, 400),
        ({"cursor": token, "limit": 2}, 409),
        ({"cursor": token, "region": "asia"}, 503),
    ]:
        assert (await client.get("schedule", params={**query, **extra})).status_code == expected
    await save(conn, sample(checked=AT + timedelta(minutes=1)))
    assert (await client.get("schedule", params={**query, "cursor": token})).status_code == 409
    assert (
        len((await client.get("schedule?region=europe&condition=test-a")).json()["data"]["items"])
        == 1
    )
    assert not (await client.get("schedule?region=europe&tier=major")).json()["data"]["items"]


async def test_failed_poll_never_refreshes_or_replaces_data(client, conn, monkeypatch):
    base = "schedule?region=europe"
    assert (await client.get(base)).status_code == 503
    await save(conn)
    await save(conn, Fetch(AT + timedelta(minutes=1), 429, error="backoff"))
    res = (await client.get(base)).json()["data"]
    assert res["context"]["checked_at"] == instant(AT) and not res["context"]["last_attempt_ok"]
    url = "events/" + res["items"][0]["event_id"] + "?region=europe"
    history = await client.get(
        "history",
        params={"from": instant(AT), "to": instant(AT + timedelta(minutes=2)), "region": "europe"},
    )
    assert history.json()["data"]["coverage_ratio"] == 0.5
    monkeypatch.setattr(api, "now_utc", lambda: AT + timedelta(minutes=30))
    assert (await client.get(base)).json()["data"]["context"]["freshness"] == "stale"
    monkeypatch.setattr(api, "now_utc", lambda: AT + timedelta(minutes=60))
    expired = await client.get(base)
    assert expired.status_code == 503 and expired.headers["retry-after"] == "60"
    assert (await client.get(url)).status_code == 410
    monkeypatch.setenv("PULSE_SOURCE", "off")
    assert (await client.get(base)).json()["error"]["code"] == "REGION_UNAVAILABLE"
    assert (await client.get("catalog")).json()["data"]["last_success_at"] is None


async def test_publisher_lock(conn):
    db = engine()
    await conn.execute(text(f"SELECT pg_advisory_xact_lock({LOCK})"))
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: pytest.fail("unexpected fetch"))
    ) as http:
        assert not await cycle(db, http, 0)
    await db.dispose()


async def test_collector_health_is_local_and_requires_all_enabled_regions(conn, monkeypatch):
    from pulse import collector

    monkeypatch.setenv("PULSE_REGIONS", "europe,asia")
    monkeypatch.setattr(collector, "now_utc", lambda: AT)
    await save(conn)
    assert not await collector.healthy(conn)
    await save(conn, sample("east-asia"), "asia")
    assert await collector.healthy(conn)
    monkeypatch.setattr(collector, "now_utc", lambda: AT + timedelta(minutes=30))
    assert not await collector.healthy(conn)
    monkeypatch.setenv("PULSE_SOURCE", "off")
    assert await collector.healthy(conn)
