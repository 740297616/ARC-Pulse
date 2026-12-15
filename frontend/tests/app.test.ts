import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import App from '../src/App.vue'
import { makeRouter } from '../src/router'
import { archive, at, catalog, current, detail, epoch, events, failure, gate, occurrence, schedule, statistics, success } from './fixtures'
import { HOUR } from '../src/time'

let wrapper: VueWrapper
const requests: URL[] = []
const serve = (url: URL) => {
  if (url.pathname.endsWith('/catalog')) return success(catalog)
  if (url.pathname.endsWith('/history')) return success(archive)
  if (url.pathname.endsWith('/statistics')) return success(statistics)
  if (url.pathname.includes('/events/')) return success(detail)
  return success(schedule(events, url.searchParams.get('region') ?? ''))
}
async function render(path = '/', respond: (url: URL) => Response | Promise<Response> = serve) {
  const router = makeRouter(createMemoryHistory())
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    const url = new URL(path, 'https://example.org')
    requests.push(url)
    return respond(url)
  }))
  await router.push(path)
  await router.isReady()
  wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  return router
}
const withSchedule = (data: ReturnType<typeof schedule>) => (url: URL) => url.pathname.endsWith('/schedule') ? success(data) : serve(url)
const button = (label: string) => wrapper.get(`button[aria-label="${label}"]`)
const nowCard = () => wrapper.get('[data-test="brief"]')
const filter = async (name: string, value: string) => {
  await wrapper.get(`select[data-filter="${name}"]`).setValue(value)
  await flushPromises()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(epoch)
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('innerWidth', 1440)
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  localStorage.clear()
  localStorage.setItem('pulse.lang', 'en')
  localStorage.setItem('pulse.zone', 'UTC')
  requests.length = 0
})
afterEach(() => {
  wrapper?.unmount()
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('map application', () => {
  it('defaults to an enabled region and shows tied times, map, independent controls and exact credits', async () => {
    await render()
    expect(requests[1]?.searchParams.get('region')).toBe('europe')
    expect(wrapper.get('h1').text()).toBe('Spaceport')
    expect(wrapper.get('.scene img').attributes('src')).toBe('/maps/spaceport.svg')
    expect(nowCard().findAll('.progress')).toHaveLength(1)
    expect(nowCard().text()).toContain('39:51')
    expect(nowCard().findAll('.condition')).toHaveLength(4)
    expect(wrapper.findAll('.bar.current')).toHaveLength(2)
    await wrapper.get('[data-test="zone"]').trigger('click')
    await wrapper.get('[data-test="lang"]').trigger('click')
    expect(nowCard().text()).toContain('距结束')
    expect(requests).toHaveLength(2)
    const footer = wrapper.get('footer')
    expect(footer.get('p[lang="en"]').text().startsWith('ARC Pulse is an independent, unofficial fan-made project. Not affiliated with or endorsed by Embark Studios.')).toBe(true)
    expect(footer.text()).toContain('仅供参考，可能存在延迟或误差')
    expect(footer.text()).toContain('v0.1.0')
    expect(footer.text()).toContain('最后成功采集')
    expect(footer.get('time').attributes('datetime')).toBe(catalog.last_success_at)
    expect(footer.get('a[href="https://metaforge.app/"]').text()).toContain('MetaForge')
    expect(footer.get('a[href="https://github.com/740297616/ARC-Pulse"]').text()).toContain('GitHub')
  })

  it('honors the deep link instead of the saved map, handles broken images and arrow navigation', async () => {
    localStorage.setItem('pulse.map.europe', 'spaceport')
    const router = await render('/?region=europe&map=the-blue-gate')
    expect(wrapper.get('h1').text()).toBe('The Blue Gate')
    await wrapper.get('.scene img').trigger('error')
    expect(wrapper.find('.scene img').exists()).toBe(false)
    const first = wrapper.get('[data-map="the-blue-gate"]')
    await first.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(wrapper.get('[data-map="spaceport"]').element)
    await wrapper.get('[data-map="spaceport"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.map).toBe('spaceport')
    expect(nowCard().text()).toContain('Hidden Bunker')
    expect(wrapper.find('.scene img').exists()).toBe(true)
  })

  it('updates at shared boundaries and gives distinct timers to disjoint endpoints', async () => {
    const data = schedule([occurrence(10, -1000, 1000), occurrence(11, -1000, 3000), occurrence(12, 1000, 5000)])
    await render('/', withSchedule(data))
    expect(nowCard().findAll('.progress')).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(1000)
    expect(nowCard().findAll('.condition')).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(4000)
    expect(nowCard().text()).toContain('No conditions scheduled')
    expect(requests).toHaveLength(2)
  })

  it('keeps collection warnings independent of freshness and removes expired occurrences locally', async () => {
    const data = schedule()
    Object.assign(data.context, { fresh_until: at(1000), discard_at: at(3000), last_attempt_at: at(-6000), last_attempt_ok: false })
    await render('/', withSchedule(data))
    expect(wrapper.text()).toContain('latest collection failed')
    expect(nowCard().text()).toContain('remaining')
    await vi.advanceTimersByTimeAsync(1000)
    expect(nowCard().text()).toContain('Awaiting verification')
    expect(wrapper.text()).toContain('latest collection failed')
    expect(wrapper.text()).not.toContain('remaining')
    expect(wrapper.find('.bar.current').exists()).toBe(false)
    expect(wrapper.text()).toContain('Hidden Bunker')
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.text()).not.toContain('Hidden Bunker')
    expect(wrapper.text()).toContain('Schedule unavailable')
    expect(wrapper.find('.lanes').exists()).toBe(false)
  })

  it('does not fall back to a different region or invent conditions with missing data', async () => {
    await render('/?region=asia')
    expect(requests).toHaveLength(1)
    expect(nowCard().text()).toContain('No verified data')
    expect(wrapper.find('.progress').exists()).toBe(false)
    expect(wrapper.get('[data-test="region"]').text()).toContain('Asia')
  })

  it('clears the old region while loading, ignores an out-of-order response and preserves local filters', async () => {
    let resolve!: (data: Response) => void
    const late = new Promise<Response>(done => { resolve = done })
    await render('/?tier=major', url => url.searchParams.get('region') === 'north-america' ? late : serve(url))
    expect(nowCard().text()).toContain('Hidden Bunker')
    await wrapper.get('[data-test="region"]').trigger('click')
    await wrapper.get('[data-region="north-america"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('Hidden Bunker')
    expect(nowCard().text()).toContain('Loading')
    await wrapper.get('[data-test="region"]').trigger('click')
    await wrapper.get('[data-region="europe"]').trigger('click')
    await flushPromises()
    resolve(success(schedule([], 'north-america')))
    await flushPromises()
    expect(nowCard().text()).toContain('Hidden Bunker')
    expect(nowCard().text()).not.toContain('Harvester')
  })

  it('does not label a covered viewport as partial because of a distant cutoff', async () => {
    const data = schedule()
    data.context.coverage.to = at(8 * HOUR)
    await render('/', withSchedule(data))
    expect(wrapper.text()).not.toContain('Partial coverage')
    await button('Later').trigger('click')
    expect(wrapper.text()).toContain('Partial coverage')
    expect(wrapper.text()).toContain('Not published beyond')
  })

  it('zooms and resets the scene without changing the chosen map or region', async () => {
    const router = await render('/?region=europe&map=spaceport')
    await button('Explore illustration').trigger('click')
    await button('Zoom in').trigger('click')
    expect(wrapper.get('dialog output').text()).toBe('150%')
    await button('Reset view').trigger('click')
    expect(wrapper.get('dialog output').text()).toBe('100%')
    await button('Close').trigger('click')
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(router.currentRoute.value.query.map).toBe('spaceport')
  })

  it('compares published intervals across regions without assuming a time offset', async () => {
    await render('/timeline?region=europe', url => url.searchParams.get('region') === 'north-america'
      ? success(schedule([occurrence(20, -1_209_000, 2_391_000), occurrence(21, HOUR, HOUR * 2)], 'north-america'))
      : serve(url))
    await wrapper.get('[data-test=compare]').setValue('north-america')
    await flushPromises()
    expect(wrapper.get('.comparison').text()).toContain('1 identical slots')
    expect(wrapper.findAll('.differences a')).toHaveLength(4)
    await filter('tier', 'minor')
    expect(wrapper.findAll('.differences a')).toHaveLength(2)
    await wrapper.get('[data-test=compare]').setValue('')
    expect(wrapper.find('.columns').exists()).toBe(false)
  })
  it('withholds regional comparisons when the other publication is partial', async () => {
    const other = schedule(events, 'north-america')
    other.context.completeness = 'partial'
    await render('/timeline?region=europe', url => url.searchParams.get('region') === 'north-america' ? success(other) : serve(url))
    await wrapper.get('[data-test=compare]').setValue('north-america')
    await flushPromises()
    expect(wrapper.get('.comparison').text()).toContain('Comparison requires')
    expect(wrapper.find('.columns').exists()).toBe(false)
  })

  it('shows the coverage gap instead of an empty schedule on a partial batch', async () => {
    const data = schedule([])
    data.context.completeness = 'partial'
    await render('/', withSchedule(data))
    expect(wrapper.text()).toContain('Partial coverage')
    expect(wrapper.text()).not.toContain('No conditions scheduled')
  })
  it('starts with a vertical list on a narrow device, with a map picker and an optional timeline', async () => {
    vi.stubGlobal('innerWidth', 360)
    await render()
    expect(wrapper.find('.event-list').exists()).toBe(true)
    await button('Timeline view').trigger('click')
    expect(wrapper.find('.lanes').exists()).toBe(true)
    await wrapper.get('.mobile-index').trigger('click')
    await wrapper.get('dialog [data-map="the-blue-gate"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe(gate.name)
  })
})

describe('timeline, detail and archive routes', () => {
  it('pans, returns to now, shows all collisions, filters and resets', async () => {
    const items = [...events, occurrence(6, 0, HOUR)]
    const router = await render('/timeline?region=europe', withSchedule(schedule(items)))
    expect(wrapper.findAll('.bar.current')).toHaveLength(3)
    expect(wrapper.findAll('.subrow')).toHaveLength(3)
    await button('Later').trigger('click')
    expect(wrapper.find('.now-line').exists()).toBe(false)
    expect(wrapper.findAll('.bar')).toHaveLength(1)
    await wrapper.get('.board-controls .pill').trigger('click')
    expect(wrapper.find('.now-line').exists()).toBe(true)
    await filter('map', 'spaceport')
    await filter('condition', 'hidden-bunker')
    await filter('tier', 'minor')
    expect(router.currentRoute.value.query).toMatchObject({ map: 'spaceport', tier: 'minor', condition: 'hidden-bunker' })
    expect(wrapper.text()).toContain('No matches for these filters')
    await button('Clear filters').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.bar.current')).toHaveLength(3)
    await button('List view').trigger('click')
    expect(wrapper.findAll('.event-list button')).toHaveLength(5)
  })

  it('opens the exact event, offers manual copy, restores selection and closes on cancel', async () => {
    const router = await render('/?region=europe&map=spaceport')
    await nowCard().get('button.condition').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.event).toBe(current.event_id)
    expect(wrapper.get('dialog').text()).toContain('Ends in 39:51')
    await wrapper.get('dialog button.action').trigger('click')
    await flushPromises()
    const link = new URL((wrapper.get('dialog input').element as HTMLInputElement).value)
    expect(link.searchParams.get('region')).toBe('europe')
    expect(link.searchParams.get('event')).toBe(current.event_id)
    expect(link.searchParams.has('zone')).toBe(false)
    await wrapper.get('dialog').trigger('cancel')
    await flushPromises()
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(router.currentRoute.value.query.map).toBe('spaceport')
  })

  it.each([['withdrawn', 'Withdrawn by source'], ['unconfirmed', 'No longer on the current schedule']])('distinguishes %s from a live event and shows previous times', async (state, copy) => {
    await render(`/?region=europe&event=${current.event_id}`, url => url.pathname.includes('/events/')
      ? success({ ...detail, event: { ...detail.event, state, revision: 2, previous_interval: { from: at(-HOUR), to: at() } } }) : serve(url))
    const sheet = wrapper.get('dialog')
    expect(sheet.text()).toContain(copy)
    expect(sheet.text()).toContain('Previously')
    expect(sheet.text()).not.toContain('Ends in')
  })

  it.each([[410, 'EVENT_UNAVAILABLE', 'has expired'], [404, 'EVENT_NOT_FOUND', 'not found']])('does not replace %s deep links', async (status, code, copy) => {
    const router = await render(`/?region=europe&event=${current.event_id}`, url => url.pathname.includes('/events/') ? failure(Number(status), String(code)) : serve(url))
    expect(wrapper.get('dialog').text()).toContain(copy)
    expect(router.currentRoute.value.query.event).toBe(current.event_id)
  })
  it('never guesses an event region even with a saved preference', async () => {
    localStorage.setItem('pulse.region', 'europe')
    await render(`/?event=${current.event_id}`)
    expect(wrapper.get('dialog').text()).toContain('require a server region')
    expect(requests).toHaveLength(1)
  })

  it('queries UTC history with fixed bounds, paginates and distinguishes advance notices', async () => {
    await render('/history?region=europe&map=spaceport&tier=minor', url => {
      if (!url.pathname.endsWith('/history')) return serve(url)
      return url.searchParams.has('cursor')
        ? success({ ...archive, items: [{ ...archive.items[0]!, observed_at: at(-5000) }] })
        : success({ ...archive, next_cursor: 'next' })
    })
    const historyRequest = requests.find(url => url.pathname.endsWith('/history'))!
    expect(Object.fromEntries(historyRequest.searchParams)).toMatchObject({
      region: 'europe', map: 'spaceport', tier: 'minor', limit: '200', from: '2026-12-09T00:00:00.000Z', to: at(),
    })
    expect(wrapper.text()).toContain('Advance notice')
    expect(wrapper.text()).toContain('Incomplete coverage')
    await vi.advanceTimersByTimeAsync(5000)
    await wrapper.get('.more').trigger('click')
    await flushPromises()
    expect(requests.at(-1)?.searchParams.get('to')).toBe(at())
    expect(wrapper.text()).toContain('Observed during interval')
    expect(wrapper.findAll('.record')).toHaveLength(2)
    await wrapper.get('input[type="date"]').setValue('2025-01-01')
    expect(wrapper.text()).toContain('31 days')
    expect(wrapper.find('.record').exists()).toBe(false)
  })

  it('displays statistics coverage and does not turn unknown rates into zero', async () => {
    await render('/statistics?region=europe')
    expect(wrapper.text()).toContain('65.0%')
    expect(wrapper.text()).toContain('Incomplete coverage')
    expect(wrapper.get('.totals').text()).toContain('5')
    expect(wrapper.get('tbody td:last-child').text()).toBe('—')
    expect(requests.find(url => url.pathname.endsWith('/statistics'))?.searchParams.has('limit')).toBe(false)
  })
})
