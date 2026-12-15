import type { Context, Filters, Name, Schedule, Scheduled } from './api/types'

export const start = (item: Scheduled) => Date.parse(item.starts_at)
export const end = (item: Scheduled) => Date.parse(item.ends_at)
export const overlaps = (item: Scheduled, from: number, to: number) => start(item) < to && end(item) > from
export const active = (item: Scheduled, now: number) => start(item) <= now && now < end(item)
export const byTime = (a: Scheduled, b: Scheduled) => start(a) - start(b) || end(a) - end(b) || a.event_id.localeCompare(b.event_id)

export function trust(context: Context, now: number, synced: boolean) {
  if (now >= Date.parse(context.discard_at)) return 'expired'
  if (!synced || context.freshness === 'stale' || now >= Date.parse(context.fresh_until)) return 'stale'
  if (now < Date.parse(context.coverage.from) || now >= Date.parse(context.coverage.to)) return 'uncovered'
  return 'fresh'
}

export function complete(batch: Schedule) {
  const { context, window } = batch
  return !batch.next_cursor && context.completeness === 'complete'
    && Date.parse(context.coverage.from) <= Date.parse(window.from)
    && Date.parse(context.coverage.to) >= Date.parse(window.to)
}

export function matches(item: Scheduled, query: Filters) {
  return (!query.map || query.map === item.map.code) && (!query.condition || query.condition === item.condition.code)
    && (!query.tier || query.tier === item.tier)
}

export function nowNext(items: Scheduled[], now: number) {
  const current = items.filter(item => active(item, now)).sort(byTime)
  const future = items.filter(item => start(item) > now).sort(byTime)
  const first = future[0]
  const next = first ? future.filter(item => start(item) === start(first)) : []
  const change = Math.min(...current.map(end), first ? start(first) : Infinity)
  return { current, next, change }
}

export function defaultMap(maps: Name[], items: Scheduled[], now: number) {
  return maps.map(map => {
    const { current, next } = nowNext(items.filter(item => item.map.code === map.code), now)
    const order = current.length ? 0 : next.length ? 1 : 2
    const at = current.length ? Math.min(...current.map(end)) : next[0] ? start(next[0]) : Infinity
    return { code: map.code, order, at }
  }).sort((a, b) => a.order - b.order || a.at - b.at || a.code.localeCompare(b.code))[0]?.code ?? ''
}

export function groupIntervals(items: Scheduled[]) {
  const groups = new Map<string, Scheduled[]>()
  for (const item of [...items].sort(byTime)) {
    const key = `${start(item)}/${end(item)}`
    const group = groups.get(key)
    if (group) group.push(item)
    else groups.set(key, [item])
  }
  return [...groups.values()].map(events => ({ from: start(events[0]!), to: end(events[0]!), events }))
}

export function stack(items: Scheduled[]) {
  const rows: Scheduled[][] = []
  for (const item of [...items].sort(byTime)) {
    const row = rows.find(lane => end(lane[lane.length - 1]!) <= start(item))
    if (row) row.push(item)
    else rows.push([item])
  }
  return rows
}
