import type {
  ApiErrorCode, ArchiveQuery, Catalog, Context, Detail, HistoryPage, Meta, Name,
  Schedule, Scheduled, Source, Statistics,
} from './types'

export type Failure = ApiErrorCode | 'CONNECTION' | 'INVALID_RESPONSE'
export class RequestError extends Error {
  constructor(readonly code: Failure, readonly retryAfter = 0, readonly requestId?: string) {
    super(code)
  }
}

export function isCode(code: string) {
  return typeof code === 'string' && code.length <= 80 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(code)
}

export function validId(id: string) {
  return /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)
}

function instant(value: string) {
  return typeof value === 'string' && value.endsWith('Z') && Number.isFinite(Date.parse(value))
}

function optionalInstant(value: string | null | undefined) {
  return value == null || instant(value)
}

function named(item: Name) {
  return isCode(item.code) && typeof item.name === 'string' && item.name.length > 0
}

function source(item: Source) {
  return named(item) && new URL(item.url).protocol === 'https:' && item.url.startsWith('https://')
    && ['official', 'community'].includes(item.kind)
}

function context(info: Context, region: string) {
  return info.region === region && source(info.source) && instant(info.checked_at)
    && optionalInstant(info.source_time) && optionalInstant(info.last_attempt_at)
    && instant(info.coverage.from) && instant(info.coverage.to) && instant(info.fresh_until)
    && instant(info.discard_at) && ['fresh', 'stale'].includes(info.freshness)
    && ['complete', 'partial'].includes(info.completeness)
}

function occurrence(item: Scheduled | Detail['event'] | HistoryPage['items'][number]) {
  return validId(item.event_id) && named(item.map) && named(item.condition)
    && instant(item.starts_at) && instant(item.ends_at) && Date.parse(item.starts_at) < Date.parse(item.ends_at)
    && ['major', 'minor', 'unknown'].includes(item.tier) && instant(item.recorded_at)
    && ['scheduled', 'unconfirmed', 'withdrawn'].includes(item.state)
}

function cursor(value: string | null) {
  return value === null || (typeof value === 'string' && value.length > 0 && value.length <= 2048)
}

function coverage(data: HistoryPage | Statistics) {
  return (data.source === null || source(data.source)) && (data.first_observed_at === null || instant(data.first_observed_at))
    && Number.isFinite(data.coverage_ratio) && data.coverage_ratio >= 0 && data.coverage_ratio <= 1
}

export function createClient(calibrate: (iso: string, started: number, catalog: boolean) => void) {
  async function read<T>(path: string, params: Record<string, string>, signal: AbortSignal, valid: (data: T) => boolean) {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value)).toString()
    const started = performance.now()
    const controller = new AbortController()
    const abort = () => controller.abort()
    const timeout = window.setTimeout(abort, 15000)
    signal.addEventListener('abort', abort, { once: true })
    try {
      signal.throwIfAborted()
      const response = await fetch(`/api/v1/${path}${query ? `?${query}` : ''}`, {
        signal: controller.signal, cache: 'no-store', headers: { Accept: 'application/json' },
      })
      const body: { data?: T; meta?: Meta; error?: { code?: ApiErrorCode } } | null = await response.json().catch(() => null)
      controller.signal.throwIfAborted()
      if (!response.ok) {
        const seconds = Number(response.headers.get('Retry-After'))
        const retry = Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 0
        throw new RequestError(body?.error?.code ?? 'CONNECTION', retry, body?.meta?.request_id)
      }
      try {
        if (!body?.data || body.error || !body.meta || !instant(body.meta.server_time) || !valid(body.data)) {
          throw new RequestError('INVALID_RESPONSE')
        }
      } catch {
        throw new RequestError('INVALID_RESPONSE')
      }
      calibrate(body.meta.server_time, started, path === 'catalog')
      return body.data
    } finally {
      signal.removeEventListener('abort', abort)
      window.clearTimeout(timeout)
    }
  }

  async function pages(region: string, signal: AbortSignal): Promise<Schedule> {
    const seen = new Set<string>()
    let first: Schedule | undefined
    let next = ''
    do {
      if (seen.has(next)) throw new RequestError('INVALID_CURSOR')
      seen.add(next)
      const page = await read<Schedule>('schedule', { region, limit: '200', cursor: next }, signal, data =>
        context(data.context, region) && instant(data.window.from) && instant(data.window.to) && instant(data.window.as_of)
        && cursor(data.next_cursor) && data.items.every(item => occurrence(item) && item.state === 'scheduled'))
      if (!first) {
        first = page
      } else {
        // Never stitch together pages from different publications or checks.
        if (first.context.publication_id !== page.context.publication_id || first.context.checked_at !== page.context.checked_at
          || first.context.source.code !== page.context.source.code || first.window.as_of !== page.window.as_of) {
          throw new RequestError('CURSOR_EXPIRED')
        }
        first.items.push(...page.items)
        first.context = page.context
        first.next_cursor = page.next_cursor
      }
      next = page.next_cursor ?? ''
    } while (next)
    return first
  }

  return {
    catalog: (signal: AbortSignal) => read<Catalog>('catalog', {}, signal, data =>
      optionalInstant(data.last_success_at) && data.regions.every(item => named(item) && optionalInstant(item.last_success_at) && ['available', 'unavailable'].includes(item.availability))
      && data.maps.every(named) && data.conditions.every(named)),
    async schedule(region: string, signal: AbortSignal) {
      try {
        return await pages(region, signal)
      } catch (error) {
        if (error instanceof RequestError && error.code === 'CURSOR_EXPIRED') return pages(region, signal)
        throw error
      }
    },
    detail: (region: string, id: string, signal: AbortSignal) =>
      read<Detail>(`events/${encodeURIComponent(id)}`, { region }, signal, data =>
        context(data.context, region) && occurrence(data.event) && data.event.event_id.toLowerCase() === id.toLowerCase()
        && (!data.event.previous_interval || (instant(data.event.previous_interval.from) && instant(data.event.previous_interval.to)))),
    history: (params: ArchiveQuery, signal: AbortSignal, next = '') =>
      read<HistoryPage>('history', { ...params, limit: '200', cursor: next }, signal, data =>
        coverage(data) && cursor(data.next_cursor) && data.items.every(item => occurrence(item) && instant(item.observed_at) && source(item.source))),
    statistics: (params: ArchiveQuery, signal: AbortSignal) =>
      read<Statistics>('statistics', { ...params }, signal, data => coverage(data) && Number.isInteger(data.total)
        && data.daily.every(day => /^\d{4}-\d{2}-\d{2}$/.test(day.date) && day.coverage_ratio >= 0 && day.coverage_ratio <= 1
          && (day.count === null || Number.isInteger(day.count)))
        && data.items.every(item => named(item.condition) && Number.isInteger(item.count)
          && (item.per_hour === null || Number.isFinite(item.per_hour)))),
  }
}
