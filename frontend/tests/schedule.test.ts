import { describe, expect, it } from 'vitest'
import { active, byTime, complete, defaultMap, groupIntervals, matches, nowNext, overlaps, stack, trust } from '../src/schedule'
import { bounds, countdown, dateInput, formatTime, HOUR } from '../src/time'
import { at, catalog, current, epoch, events, gate, occurrence, schedule } from './fixtures'

describe('schedule projection', () => {
  it('uses half-open UTC start/end times and returns every tie', () => {
    const state = nowNext([...events].reverse(), epoch)
    expect(state.current).toEqual(events.slice(0, 2))
    expect(state.next).toEqual(events.slice(2, 4))
    expect(state.change).toBe(epoch + 2_391_000)
    expect(active(current, Date.parse(current.starts_at))).toBe(true)
    expect(active(current, state.change)).toBe(false)
    expect(nowNext(events, state.change).current).toEqual(state.next)
    expect(overlaps(current, state.change, state.change + HOUR)).toBe(false)
    expect(overlaps(events[2]!, epoch, state.change)).toBe(false)
  })

  it('groups only identical endpoints and stacks collisions without moving a start', () => {
    const overlapping = occurrence(7, 0, 2000)
    const adjacent = occurrence(8, 2000, 4000)
    const concurrent = occurrence(9, 0, 3000)
    expect(stack([concurrent, adjacent, overlapping])).toEqual([[overlapping, adjacent], [concurrent]])
    expect(groupIntervals([concurrent, overlapping])).toHaveLength(2)
    expect(groupIntervals(events)).toHaveLength(3)
    expect([...events].reverse().sort(byTime)).toEqual(events)
  })

  it('prefers active then upcoming then the stable code and combines filters with AND', () => {
    expect(defaultMap(catalog.maps, events, epoch)).toBe('spaceport')
    expect(defaultMap(catalog.maps, [occurrence(7, 0, 500, { map: gate }), ...events], epoch)).toBe(gate.code)
    expect(defaultMap(catalog.maps, [], epoch)).toBe('spaceport')
    const query = { map: 'spaceport', condition: 'hidden-bunker', tier: 'major' }
    expect(events.filter(item => matches(item, query))).toEqual([current])
    expect(matches(current, { ...query, tier: 'minor' })).toBe(false)
  })

  it('distinguishes partial coverage, stale clock and display expiry', () => {
    const data = schedule()
    expect(complete(data)).toBe(true)
    expect(complete({ ...data, next_cursor: 'more' })).toBe(false)
    data.context.coverage.to = at(HOUR)
    expect(complete(data)).toBe(false)
    const info = data.context
    expect(trust(info, epoch, true)).toBe('fresh')
    expect(trust(info, epoch, false)).toBe('stale')
    expect(trust(info, epoch - 1, true)).toBe('uncovered')
    expect(trust(info, epoch + HOUR, true)).toBe('stale')
    expect(trust(info, epoch + 2 * HOUR, true)).toBe('expired')
  })
})

describe('display dates', () => {
  it('handles midnight, seconds and non-negative countdowns', () => {
    const fmt = formatTime('en', 'UTC')
    expect(fmt.interval('2026-12-15T23:00:00Z', '2026-12-16T00:00:00Z', epoch)).toBe('23:00 – 16 Dec 00:00')
    expect(countdown(1)).toBe('00:01')
    expect(countdown(-123)).toBe('00:00')
    expect(countdown(HOUR + 61_000)).toBe('01:01:01')
    expect(dateInput(epoch, 'UTC', -15)).toBe('2026-11-30')
  })
  it('accepts a complete 31-day range, rejects invalid ranges, ends today at query time', () => {
    expect(bounds('2026-10-01', '2026-10-31', 'UTC', epoch)?.to).toBe('2026-11-01T00:00:00.000Z')
    expect(bounds('2026-10-01', '2026-11-01', 'UTC', epoch)).toBeNull()
    expect(bounds('2026-12-01', '2026-11-01', 'UTC', epoch)).toBeNull()
    expect(bounds('2026-12-15', '2026-12-15', 'UTC', epoch)?.to).toBe(at())
    expect(bounds('2026-12-16', '2026-12-16', 'UTC', epoch)).toBeNull()
  })
})
