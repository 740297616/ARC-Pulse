import { computed, inject, provide, reactive, ref, watch, watchEffect, type InjectionKey } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import { createClient, validId } from '../api/client'
import type { Filters, Scheduled } from '../api/types'
import { complete, defaultMap, end, matches, trust } from '../schedule'
import { useClock } from './clock'
import { readPref, savePref, usePreferences } from './preferences'
import { useResource } from './resource'

function createPulse() {
  const route = useRoute()
  const router = useRouter()
  const prefs = usePreferences()
  const { t, titles } = prefs
  const { now, synced, calibrate, run } = useClock()
  const client = createClient(calibrate)
  const catalog = useResource(() => 'catalog', client.catalog)
  const regions = computed(() => catalog.data.value?.regions ?? [])
  const maps = computed(() => catalog.data.value?.maps ?? [])
  const conditions = computed(() => catalog.data.value?.conditions ?? [])
  const page = computed(() => route.name as keyof typeof titles.value)
  watchEffect(() => { document.title = `${titles.value[page.value] ?? 'ARC Pulse'} · ARC Pulse` })
  function param(key: string) {
    const value = route.query[key]
    return value === undefined ? '' : typeof value === 'string' && value ? value : '!'
  }
  const filters = computed<Filters>(() => ({ map: param('map'), condition: param('condition'), tier: param('tier') }))
  const eventId = computed(() => param('event'))
  const firstRegion = ref('')
  const regionCode = computed(() => {
    if (param('region')) return param('region')
    if (eventId.value) return '' // never infer a missing region for a shared occurrence
    if (firstRegion.value) return firstRegion.value
    const enabled = regions.value.filter(item => item.availability === 'available')
    return (enabled.find(item => item.code === readPref('region')) ?? enabled[0] ?? regions.value[0])?.code ?? ''
  })
  // Catalog refreshes may disable a region. Never silently switch an open view.
  watch(regionCode, code => {
    if (code && !param('region') && !eventId.value) firstRegion.value = code
  })
  const region = computed(() => regions.value.find(item => item.code === regionCode.value))
  const regionName = computed(() => region.value ? prefs.label('region', region.value) : t('Server region', '服务器地区'))
  const enabled = computed(() => region.value?.availability === 'available')
  const query = computed<LocationQueryRaw>(() => {
    const { condition, tier, map } = filters.value
    return { region: regionCode.value || undefined, map: map || undefined, condition: condition || undefined, tier: tier || undefined }
  })
  const schedule = useResource(() => enabled.value ? regionCode.value : '', signal => client.schedule(regionCode.value, signal))
  const detail = useResource(() => enabled.value && validId(eventId.value) ? `${regionCode.value}/${eventId.value}` : '',
    signal => client.detail(regionCode.value, eventId.value, signal))
  const status = computed(() => {
    const value = schedule.data.value
    return value ? trust(value.context, now.value, synced.value) : 'absent'
  })
  const batch = computed(() => status.value !== 'expired' ? schedule.data.value : undefined)
  const fresh = computed(() => status.value === 'fresh')
  const full = computed(() => Boolean(batch.value && complete(batch.value)))
  const items = computed(() => {
    const value = batch.value
    if (!value) return []
    // Keep a single immutable batch behind all map and schedule projections.
    return value.items
  })
  const visible = computed(() => {
    const { condition, tier } = filters.value
    return items.value.filter(item => matches(item, { map: '', condition, tier }) && (!fresh.value || end(item) > now.value))
  })
  const focus = ref('')
  function remember(code: string) {
    focus.value = code
    savePref(`map.${regionCode.value}`, code)
  }
  watch(regionCode, () => { focus.value = '' }, { flush: 'sync' })
  watch([maps, filters, batch, regionCode], () => {
    const requested = filters.value.map
    const known = (code: string) => maps.value.some(map => map.code === code)
    if (requested && known(requested)) return remember(requested)
    if (known(focus.value)) return
    const saved = readPref(`map.${regionCode.value}`)
    if (known(saved)) focus.value = saved
    else if (batch.value) focus.value = defaultMap(maps.value, fresh.value ? visible.value : [], now.value)
  }, { immediate: true })
  const selected = computed(() => maps.value.find(map => map.code === focus.value) ?? maps.value[0])
  const selectedName = computed(() => selected.value ? prefs.label('map', selected.value) : t('Map conditions', '地图条件'))
  const invalidMap = computed(() => Boolean(filters.value.map && !maps.value.some(map => map.code === filters.value.map)))
  const selectedItems = computed(() => invalidMap.value ? [] : visible.value.filter(item => item.map.code === selected.value?.code))
  const detailStatus = computed(() => {
    const value = detail.data.value
    return value ? trust(value.context, now.value, synced.value) : 'absent'
  })
  const event = computed(() => detailStatus.value !== 'expired' ? detail.data.value : undefined)
  watch(event, value => {
    if (!value) return
    const incoming = value.event
    const cached = items.value.find(item => item.event_id === incoming.event_id)
    if (cached && (cached.revision !== incoming.revision || incoming.state !== 'scheduled')) void schedule.refresh()
    if (!filters.value.map) remember(incoming.map.code)
  })
  function setFilters(changes: Partial<Filters>) {
    const params: LocationQueryRaw = { ...query.value }
    for (const [name, value] of Object.entries(changes)) params[name] = value || undefined
    return router.replace({ query: params })
  }
  function clearFilters() { return setFilters({ map: '', tier: '', condition: '' }) }
  function selectRegion(code: string) {
    savePref('region', code)
    return router.replace({ query: { ...query.value, region: code, map: undefined } })
  }
  function selectMap(code: string) {
    remember(code)
    return setFilters({ map: code })
  }
  function openEvent(item: Scheduled) {
    remember(item.map.code)
    return router.push({ query: { ...query.value, event: item.event_id }, state: { fromSchedule: true } })
  }
  function closeEvent() {
    if (router.options.history.state?.fromSchedule) router.back()
    else void router.replace({ query: query.value })
  }
  function refresh() {
    void catalog.refresh()
    void schedule.refresh()
    void detail.refresh()
  }
  run(force => {
    if (force) return refresh()
    catalog.poll()
    schedule.poll()
    detail.poll()
  })
  const unavailable = computed(() => catalog.error.value?.code && !catalog.data.value
    ? prefs.message(catalog.error.value.code)
    : !enabled.value ? prefs.message('REGION_UNAVAILABLE')
      : status.value === 'expired' ? prefs.message('DATA_UNAVAILABLE') : prefs.message(schedule.error.value?.code))
  const partialNote = computed(() => t('Partial coverage · only known schedules are shown. Gaps are not confirmed empty.', '覆盖不完整 · 仅显示已知排期，空白处并不代表没有活动。'))
  const staleNote = computed(() => status.value === 'uncovered'
    ? t('Now is outside the verified window.', '当前时刻不在核验范围内。')
    : t('Last record only · current status unverified.', '仅为上次记录，当前状态待核实。'))
  const busy = computed(() => !batch.value && (catalog.pending.value && !catalog.data.value || schedule.pending.value))
  return reactive({
    ...prefs, now, synced, client, catalog, schedule, detail, regionName, regions, regionCode, enabled, maps, conditions,
    page, query, filters, eventId, batch, status, fresh, full, visible, selected, selectedName, invalidMap, selectedItems,
    event, detailStatus, busy, unavailable, partialNote, staleNote,
    selectRegion, selectMap, setFilters, clearFilters, openEvent, closeEvent, refresh,
  })
}

const key: InjectionKey<ReturnType<typeof createPulse>> = Symbol('ARC Pulse')
export function providePulse() {
  const pulse = createPulse()
  provide(key, pulse)
  return pulse
}
export function usePulse() {
  const pulse = inject(key)
  if (!pulse) throw new Error('Missing ARC Pulse provider')
  return pulse
}
