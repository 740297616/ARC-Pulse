from datetime import timedelta
from uuid import uuid4

import pytest
from starlette.datastructures import QueryParams
from test_sources import AT

from pulse.archive import metrics
from pulse.models import Revision
from pulse.query import Page, Problem, arguments, instant, page_for
from pulse.sources import DAY


@pytest.mark.parametrize(
    "query",
    [
        "",
        "region=x",
        "region=europe&region=asia",
        "region=asia&foo=1",
        "region=asia&limit=501",
        "region=asia&limit=-5",
        "region=asia&map=zzz",
        "region=asia&cursor=",
        "region=asia&tier=invalid",
        "region=asia&condition=<foo>",
    ],
)
def test_invalid_queries(query, monkeypatch):
    monkeypatch.setenv("PULSE_SOURCE", "metaforge")
    with pytest.raises(Problem) as bad:
        arguments("schedule", QueryParams(query))
    assert bad.value.status == 422


@pytest.mark.parametrize(
    "params",
    [
        {"from": instant(AT)},
        {"to": instant(AT)},
        {"from": "2030-01-01", "to": instant(AT)},
        {"from": "2030-01-01T00:01:00+08:00", "to": instant(AT)},
        {"from": instant(AT), "to": instant(AT)},
        {"from": instant(AT - 32 * DAY), "to": instant(AT)},
        {"from": instant(AT), "to": instant(AT + DAY)},
    ],
)
def test_invalid_archive_bounds(params):
    with pytest.raises(Problem):
        page_for("history", params, AT, "A")


def test_cursor_lifetime_and_binding():
    p = page_for("schedule", {}, AT, "A")
    token = p.following(AT, uuid4())
    for version, now in [("B", AT), ("A", AT + timedelta(minutes=5))]:
        with pytest.raises(Problem) as exc:
            page_for("schedule", {"cursor": token}, now, version)
        assert exc.value.status == 409


def test_stats_coverage_start_boundary_and_state():
    page = Page("", AT, AT - DAY, AT, None, 20)
    seen = Revision(condition="A", state="scheduled", starts_at=page.start)
    excluded = [
        Revision(condition="B", state="unconfirmed", starts_at=page.start),
        Revision(condition="C", state="scheduled", starts_at=page.start - DAY),
    ]
    counts, hours = metrics([seen, *excluded], page, [(page.start, page.end)])
    assert hours == 24 and counts == {"A": 1}
    assert metrics([seen], page, [(page.start + timedelta(seconds=1), page.end)])[1] is None
    assert metrics([seen], page, [(page.start, page.end - timedelta(hours=2))])[1] is None


def test_utc_distribution_distinguishes_gaps_from_covered_zeros():
    from pulse.archive import daily

    start = AT - DAY
    midnight = AT.replace(hour=0, minute=0)
    page = Page("", AT, start, AT + DAY, None, 20)
    rev = Revision(condition="Test", state="scheduled", starts_at=midnight)
    result = daily([rev], page, [(midnight, AT + DAY)])
    assert [day["count"] for day in result] == [None, 1, 0]
    assert [day["coverage_ratio"] for day in result] == [0, 1, 1]
