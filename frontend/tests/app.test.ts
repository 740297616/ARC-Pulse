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
    expect(wrapper.get('.scene img').attributes('src')).toBe('/images/maps/spaceport.svg')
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

  it('uses condition artwork across languages and keeps tier symbols for events without artwork', async () => {
    const future = occurrence(6, 0, HOUR, { condition: { code: 'future-event', name: 'Future Event' } })
    await render('/', withSchedule(schedule([...events, future])))
    expect(nowCard().get('.event-icon.major').attributes('style')).toContain('/images/events/480px-Icon_HiddenBunker.png.webp')
    expect(nowCard().get('.event-icon.minor').attributes('style')).toContain('/images/events/480px-Icon_ARC_Harvester.png.webp')
    expect(nowCard().get('.condition svg.tier-mark').classes()).toContain('major')
    expect(wrapper.findAll('.bar .event-icon')).toHaveLength(4)
    await wrapper.get('[data-test="lang"]').trigger('click')
    expect(nowCard().get('.event-icon.major').attributes('style')).toContain('HiddenBunker.png.webp')
    expect(nowCard().text()).toContain('隐藏地堡')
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

describe('Chinese interface', () => {
  const toggleLanguage = async () => {
    await wrapper.get('[data-test=lang]').trigger('click')
    await flushPromises()
  }

  it('localizes the index, map, region picker, scene and all briefing slots without refetching', async () => {
    const router = await render('/?region=europe&map=spaceport')
    const route = router.currentRoute.value.fullPath
    await toggleLanguage()
    expect(document.documentElement.lang).toBe('zh-CN')
    expect(document.title).toBe('行动地图 · ARC Pulse')
    expect(localStorage.getItem('pulse.lang')).toBe('zh')
    expect(wrapper.get('[data-test=region]').text()).toContain('欧洲')
    expect(wrapper.get('[data-map=the-blue-gate]').text()).toContain('蓝门')
    expect(wrapper.get('[data-map=spaceport]').text()).toContain('太空港')
    expect(wrapper.get('h1').text()).toBe('太空港')
    expect(wrapper.get('.board-heading h2').text()).toBe('太空港')
    for (const name of ['隐藏地堡', '收割者', '寒潮', '发射塔上的战利品']) expect(nowCard().text()).toContain(name)
    expect(wrapper.get('footer .tagline').text()).toContain('追踪全球')
    expect(wrapper.get('footer p[lang=en]').text()).toBe('ARC Pulse is an independent, unofficial fan-made project. Not affiliated with or endorsed by Embark Studios.')
    await wrapper.get('[data-test=region]').trigger('click')
    expect(wrapper.get('[data-region=asia]').text()).toContain('亚洲')
    expect(wrapper.get('[data-region=north-america]').text()).toContain('北美洲')
    await button('关闭').trigger('click')
    await button('浏览地图插画').trigger('click')
    expect(wrapper.get('dialog').attributes('aria-label')).toBe('太空港')
    expect(wrapper.get('dialog img').attributes('alt')).toBe('太空港')
    expect(wrapper.get('dialog img').attributes('src')).toBe('/images/maps/spaceport.svg')
    await button('关闭').trigger('click')
    await toggleLanguage()
    expect(wrapper.get('h1').text()).toBe('Spaceport')
    expect(nowCard().text()).toContain('Hidden Bunker')
    expect(router.currentRoute.value.fullPath).toBe(route)
    expect(requests).toHaveLength(2)
  })

  it('translates filters, lane labels, list, details and both comparison columns while keeping deep links stable', async () => {
    localStorage.setItem('pulse.lang', 'zh')
    const router = await render('/timeline?region=europe', url => url.searchParams.get('region') === 'north-america'
      ? success(schedule([occurrence(20, HOUR, 2 * HOUR)], 'north-america')) : serve(url))
    expect(wrapper.get('[data-filter=map] option[value=spaceport]').text()).toBe('太空港')
    expect(wrapper.get('[data-filter=condition] option[value=hidden-bunker]').text()).toBe('隐藏地堡')
    expect(wrapper.get('[data-test=compare] option[value=north-america]').text()).toBe('北美洲')
    await wrapper.get('[data-test=compare]').setValue('north-america')
    await filter('map', 'spaceport')
    await filter('condition', 'hidden-bunker')
    expect(wrapper.get('.lane-heading a').text()).toBe('太空港')
    const bar = wrapper.get('button.bar')
    expect(bar.get('.bar-title').text()).toBe('隐藏地堡')
    expect(bar.attributes('aria-label')).toContain('隐藏地堡 · 太空港 · 主要')
    expect(bar.attributes('title')).toBe(bar.attributes('aria-label'))
    const columns = wrapper.findAll('.columns section')
    expect(columns.map(column => column.get('h3').text())).toEqual(['欧洲 · 1', '北美洲 · 1'])
    for (const column of columns) expect(column.get('.differences a').text()).toContain('太空港 · 隐藏地堡')
    expect(columns[1]!.get('a[href*="event="]').attributes('href')).toContain('region=north-america')
    const route = router.currentRoute.value.fullPath
    const count = requests.length
    await toggleLanguage()
    expect(wrapper.get('.bar').attributes('title')).toContain('Hidden Bunker · Spaceport')
    expect(wrapper.get('.columns').text()).toContain('North America')
    await toggleLanguage()
    expect(wrapper.get('.filters').text()).not.toMatch(/Spaceport|Hidden Bunker/)
    expect(router.currentRoute.value.fullPath).toBe(route)
    expect(requests).toHaveLength(count)
    await button('切换为列表').trigger('click')
    expect(wrapper.get('.list-name').text()).toContain('隐藏地堡')
    expect(wrapper.get('.list-name small').text()).toBe('太空港')
    await wrapper.get('.event-list button').trigger('click')
    await flushPromises()
    expect(wrapper.get('.details h2').text()).toBe('隐藏地堡')
    expect(wrapper.get('.details .kicker').text()).toBe('欧洲 / 太空港')
    await wrapper.get('dialog button.action').trigger('click')
    await flushPromises()
    const link = new URL((wrapper.get('dialog input').element as HTMLInputElement).value)
    expect(Object.fromEntries(link.searchParams)).toEqual({ region: 'europe', map: 'spaceport', condition: 'hidden-bunker', event: current.event_id })
  })

  it('translates historical observations, statistics and UTC days independently of schedule data', async () => {
    localStorage.setItem('pulse.lang', 'zh')
    const router = await render('/history?region=europe')
    expect(wrapper.get('.record h3').text()).toBe('隐藏地堡')
    expect(wrapper.get('.record').text()).toContain('太空港')
    expect(wrapper.get('.coverage').text()).toContain('小时')
    await router.push('/statistics?region=europe')
    await flushPromises()
    expect(wrapper.get('tbody th').text()).toBe('隐藏地堡')
    expect(wrapper.get('time[datetime="2026-12-15"]').text()).toBe('12月15日')
    expect(wrapper.get('.distribution').text()).toContain('覆盖率 65.0%')
    const count = requests.length
    await toggleLanguage()
    expect(wrapper.get('tbody th').text()).toBe('Hidden Bunker')
    expect(requests).toHaveLength(count)
  })

  it('localizes source names and the region directory while preserving external URLs', async () => {
    localStorage.setItem('pulse.lang', 'zh')
    const data = schedule()
    const url = 'https://arcraiders.com/map-conditions'
    data.context.source = { code: 'embark', kind: 'official', name: 'ARC Raiders Map Conditions', url }
    await render('/about?region=europe', withSchedule(data))
    expect(wrapper.get('.region a').text()).toContain('亚洲')
    expect(wrapper.get('.source-line a').text()).toContain('ARC Raiders 地图条件')
    expect(wrapper.get('.source-line a').attributes('href')).toBe(url)
    expect(wrapper.get('.guide').text()).toContain('社区译名')
    expect(wrapper.text()).not.toMatch(/Map Conditions|North America|Europe|Asia/)
  })
})
