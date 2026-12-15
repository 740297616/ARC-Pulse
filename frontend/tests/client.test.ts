import { describe, it, vi, expect } from 'vitest'
import { createClient } from '../src/api/client'
import { events, failure, schedule, success } from './fixtures'

const signal = new AbortController().signal
const client = createClient(vi.fn())
describe('read API', () => {
  it('requests the whole default window and repeats the exact query when paging', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(success({ ...schedule(events.slice(0, 1)), next_cursor: 'a+/=' }))
      .mockResolvedValueOnce(success(schedule(events.slice(1))))
    vi.stubGlobal('fetch', fetch)
    const batch = await client.schedule('europe', signal)
    expect(batch.items).toEqual(events)
    expect(batch.next_cursor).toBeNull()
    expect(fetch.mock.calls.map(call => call[0])).toEqual([
      '/api/v1/schedule?region=europe&limit=200', '/api/v1/schedule?region=europe&limit=200&cursor=a%2B%2F%3D',
    ])
  })
  it('restarts an expired cursor once without stitching versions together', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(success({ ...schedule(events), next_cursor: 'old' }))
      .mockResolvedValueOnce(failure(409, 'CURSOR_EXPIRED')).mockResolvedValueOnce(success(schedule([])))
    vi.stubGlobal('fetch', fetch)
    expect((await client.schedule('europe', signal)).items).toEqual([])
    expect(fetch).toHaveBeenCalledTimes(3)
  })
  it('fails closed on mismatched region, unsafe source URL or non-JSON response', async () => {
    const bad = schedule()
    bad.context.source = { ...bad.context.source, url: 'http://example.org/' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(success(schedule([], 'asia')))
      .mockResolvedValueOnce(success(bad)).mockResolvedValueOnce(new Response('<html>proxy</html>')))
    for (let i = 0; i < 3; i++) await expect(client.schedule('europe', signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('passes through a retry interval but not the raw server error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(failure(429, 'RATE_LIMITED', 42)))
    await expect(client.catalog(signal)).rejects.toMatchObject({ code: 'RATE_LIMITED', retryAfter: 42, message: 'RATE_LIMITED' })
  })
})
