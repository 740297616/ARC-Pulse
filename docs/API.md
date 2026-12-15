# ARC Pulse read API v1

The [OpenAPI 3.1 document](openapi.json) is served at `/api/v1/openapi.json`. Base URL for the default Compose deployment is `http://127.0.0.1:8188/api/v1`. All operations use GET. A read never triggers an upstream request. The service exposes no raw payloads, credentials, collector controls or account data.

| Path | Query | Result |
| --- | --- | --- |
| `/catalog` | None | Regions, availability, per-region and overall `last_success_at`, maps and conditions |
| `/schedule` | `region`, optional `from` and `to`, filters and paging | One regional publication, its verification context, requested window and matching events |
| `/events/{event_id}` | `region` | Latest displayable revision of a UUID in that region, with evidence and timing |
| `/history` | `region`, `from`, `to`, optional filters and paging | Observed overlapping intervals including revision state and first in-interval observation |
| `/statistics` | `region`, `from`, `to`, optional filters | Counts by condition, daily UTC distribution, eligible hourly rates, first observation and coverage |

```sh
curl 'http://127.0.0.1:8188/api/v1/catalog'
curl 'http://127.0.0.1:8188/api/v1/schedule?region=asia&map=spaceport&limit=5'
curl 'http://127.0.0.1:8188/api/v1/history?region=europe&from=2026-12-14T00:00:00Z&to=2026-12-15T00:00:00Z'
```

The history example may precede the first observation on your instance. Replace both times to inspect another interval. Success includes `data` and `meta`. Errors include `error` and `meta`. `meta.request_id` matches `X-Request-ID`. Use `meta.server_time` for clock calibration. Times use UTC RFC 3339 with `Z` and up to three fractional digits. All ranges are half-open, including their start and excluding their end.

## Regional schedules

- Use a catalog region code (`europe`, `north-america`, `south-america`, `asia`, `oceania`). Availability expresses configuration. Freshness depends on successful checks. There is no cross-region fallback.
- Omit both bounds to request the next 24 hours from the first page's `as_of`. Explicit bounds must both fall inside that window. The response includes events overlapping the intersection with `context.coverage`. Original event endpoints are preserved.
- Optional single-value filters are `map`, `condition` and `tier` (`major`, `minor`, `unknown`). Use catalog codes. Filters combine with AND. Unknown or repeated keys are rejected.
- `limit` is 1–500, default 200. Every page is ordered by `(starts_at,event_id)`. Send the same query plus the returned `next_cursor` until it is null. Cursors are signed, bound to the query and collection version, and valid for at most five minutes. Restart pagination on 400/409. The single API worker rotates its key on restart.
- `checked_at` and `source_time` distinguish local validation from the upstream cache/page clock. The latter is a freshness bound. `last_attempt_at` and `last_attempt_ok` describe the latest check. `completeness` reflects adapter validation within the supplied window. A successful response does not verify in-game activity.
- Only label an event active if `state=scheduled`, the stream is fresh, current time is covered and `starts_at <= now < ends_at`. Stop timers at `fresh_until`. Hide stale listings at `discard_at`. A gap cannot establish the absence of events.
- A slot is identified by source, region, normalized map, condition and both endpoints. A revised time without a stable upstream ID becomes a separate slot. Missing entries in a complete overlapping publication can become `unconfirmed`. Natural expiry does not imply cancellation. `previous_interval` remains null without evidence linking time changes.

## Archive semantics

Use past UTC intervals of at most 31 days starting in 2000 or later. History includes the current revision of an overlapping slot only if a fresh poll observed the slot in its scheduled interval before the requested end. `first_observed_at` is regional and independent of filters. Earlier unobserved forecasts never become historical events solely because time elapsed.

Statistics count confirmed observations once by scheduled start. `daily` contains the intersecting UTC calendar days clipped to the query. Gaps with no observations have `count=null`. Each complete check contributes time from the check to the earliest of the next attempt, expiry of freshness, one sampling period, or range end. Failed and partial checks contribute no time. `coverage_ratio` is covered duration divided by requested duration. `per_hour` is null for intervals below 24 hours, coverage below 95%, or a counted start outside covered time. Rates use covered hours. A raw count with poor coverage is a lower bound on observations, unsuitable for comparing regional rotations.

## Errors

| HTTP | Meaning |
| --- | --- |
| 400 / 409 | Invalid or expired pagination context |
| 404 / 410 | No such event in the requested region, or its live evidence has expired |
| 422 | Invalid field, date range, filter or duplicate parameter |
| 429 | A limiting proxy may request a delay. Respect `Retry-After` |
| 500 / 503 | Internal failure, disabled region, missing usable data or temporary service failure. Retry with backoff |

The reverse proxy rejects writes with 405. Edge and network failures may lack a JSON body. Keep public source links visible, including [MetaForge](https://metaforge.app/) for community data.
