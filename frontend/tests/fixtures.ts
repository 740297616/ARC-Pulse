import type { Catalog, Detail, HistoryPage, Schedule, Scheduled, Source, Statistics } from '../src/api/types'
import { HOUR } from '../src/time'

export const epoch = Date.parse('2026-12-15T09:20:09Z')
export const at = (delta = 0) => new Date(epoch + delta).toISOString()
export const source: Source = { code: 'community', name: 'Test Source', url: 'https://example.org/', kind: 'community' }
export const port = { name: 'Spaceport', code: 'spaceport' }
export const gate = { name: 'The Blue Gate', code: 'the-blue-gate' }
export const first = { name: 'Hidden Bunker', code: 'hidden-bunker', tier: 'major' } as const
export const second = { name: 'Harvester', code: 'harvester', tier: 'minor' } as const
export const catalog: Catalog = {
  regions: [
    { code: 'asia', name: 'Asia', availability: 'unavailable', last_success_at: null },
    { code: 'europe', name: 'Europe', availability: 'available', last_success_at: at(-1000) },
    { code: 'north-america', name: 'North America', availability: 'available', last_success_at: at(-2000) },
  ],
  maps: [gate, port], conditions: [first, second], last_success_at: at(-1000),
}
export function occurrence(n: number, start: number, end: number, changes: Partial<Scheduled> = {}): Scheduled {
  return {
    event_id: `018a4e00-0000-4000-8000-${String(n).padStart(12, '0')}`,
    revision: 1, starts_at: at(start), ends_at: at(end), recorded_at: at(-20_000),
    condition: first, map: port, tier: 'major', state: 'scheduled', ...changes,
  }
}
const minor = { condition: second, tier: second.tier }
export const current = occurrence(1, -1_209_000, 2_391_000)
export const events = [
  current, occurrence(2, -1_209_000, 2_391_000, minor),
  occurrence(3, 2_391_000, 5_991_000, { condition: { code: 'cold-snap', name: 'Cold Snap' } }),
  occurrence(4, 2_391_000, 5_991_000, { ...minor, condition: { code: 'launch-tower-loot', name: 'Launch Tower Loot' } }),
  occurrence(5, 6 * HOUR, 7 * HOUR, { ...minor, map: gate }),
]
export function schedule(items = events, region = 'europe'): Schedule {
  return {
    context: {
      source, region, publication_id: '018a4e00-0000-4000-8000-000000000101',
      checked_at: at(-20_000), source_time: null, completeness: 'complete',
      coverage: { from: at(), to: at(24 * HOUR) }, freshness: 'fresh', fresh_until: at(HOUR), discard_at: at(2 * HOUR),
    },
    window: { as_of: at(), from: at(), to: at(24 * HOUR) }, items, next_cursor: null,
  }
}
export const detail: Detail = { context: schedule().context, event: { ...current, previous_interval: null } }
export const archive: HistoryPage = {
  items: [{ ...current, source, observed_at: at(-1_300_000) }],
  next_cursor: null, source, coverage_ratio: .45, first_observed_at: at(-HOUR),
}
export const statistics: Statistics = {
  source, coverage_ratio: .65, first_observed_at: at(-HOUR), total: 5,
  items: [{ condition: first, count: 5, per_hour: null }],
  daily: [{ date: '2026-12-14', count: null, coverage_ratio: 0 }, { date: '2026-12-15', count: 5, coverage_ratio: .65 }],
}
export function success(data: unknown, server_time = at()) {
  return Response.json({ data, meta: { server_time, request_id: 'test' } })
}
export function failure(status: number, code: string, seconds = 0) {
  return Response.json({ error: { code, message: 'Internal message' }, meta: { server_time: at(), request_id: 'request' } },
    { status, headers: { 'Retry-After': String(seconds) } })
}
