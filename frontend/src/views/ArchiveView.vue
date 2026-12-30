<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ExternalLink, RefreshCw } from 'lucide-vue-next'
import type { ArchiveQuery, HistoryPage, Observation, Statistics } from '../api/types'
import { RequestError } from '../api/client'
import { usePulse } from '../composables/pulse'
import { useResource } from '../composables/resource'
import { official } from '../composables/preferences'
import { bounds, dateInput, HOUR } from '../time'
import EventFilters from '../components/EventFilters.vue'
import DayDistribution from '../components/DayDistribution.vue'
import EventIcon from '../components/EventIcon.vue'

const p = usePulse()
const { t } = p
const history = computed(() => p.page === 'history')
const anchor = ref(p.now)
const from = ref(dateInput(anchor.value, p.zone, -6))
const through = ref(dateInput(anchor.value, p.zone))
const today = computed(() => dateInput(p.now, p.zone))
// Do not move the end of a query while paging: cursors bind both UTC bounds.
// A direct archive link can mount before the catalog has calibrated the clock.
watch(() => p.enabled, enabled => {
  if (!enabled) return
  anchor.value = p.now
  from.value = dateInput(anchor.value, p.zone, -6)
  through.value = dateInput(anchor.value, p.zone)
}, { flush: 'sync' })
const range = computed(() => bounds(from.value, through.value, p.zone, anchor.value))
const params = computed<ArchiveQuery | undefined>(() => range.value && p.enabled ? {
  ...p.filters, region: p.regionCode, from: range.value.from, to: range.value.to,
} : undefined)
const query = computed(() => params.value ? `${p.page}:${JSON.stringify(params.value)}` : '')
const archive = useResource<HistoryPage | Statistics>(query, async (signal, previous) => {
  const options = params.value!
  if (!history.value) return p.client.statistics(options, signal)
  const older = previous && 'next_cursor' in previous ? previous : undefined
  try {
    const result = await p.client.history(options, signal, older?.next_cursor ?? '')
    if (older && result.source?.code !== older.source?.code) throw new RequestError('CURSOR_EXPIRED')
    if (older) result.items = [...older.items, ...result.items]
    return result
  } catch (error) {
    if (older && error instanceof RequestError && error.code === 'CURSOR_EXPIRED') return p.client.history(options, signal)
    throw error
  }
})
const { data, error, pending } = archive
const records = computed(() => data.value && 'next_cursor' in data.value ? data.value : undefined)
const stats = computed(() => data.value && 'total' in data.value ? data.value : undefined)
const hours = computed(() => range.value ? (Date.parse(range.value.to) - Date.parse(range.value.from)) / HOUR : 0)
const max = computed(() => Math.max(1, ...stats.value?.items.map(item => item.count) ?? []))
const waiting = computed(() => {
  void p.now
  return archive.retryAt.value > Date.now()
})
function refresh() {
  const key = query.value
  anchor.value = p.now
  if (query.value === key) void archive.refresh()
}
function preset(days: number) {
  through.value = today.value
  from.value = dateInput(p.now, p.zone, 1 - days)
  refresh()
}
function evidence(item: Observation) {
  if (item.state === 'withdrawn') return t('Withdrawn by source', '来源已撤回')
  if (item.state === 'unconfirmed') return t('No longer confirmed', '已失去确认')
  if (Date.parse(item.observed_at) < Date.parse(item.starts_at)) return t('Advance notice', '提前预告')
  if (Date.parse(item.observed_at) >= Date.parse(item.ends_at)) return t('Observed after interval', '时段后观测')
  return t('Observed during interval', '时段内观测')
}
</script>

<template>
  <div class="shell page">
    <div class="page-heading">
      <div>
        <p class="eyebrow kicker">{{ p.regionName }} / {{ p.zone === 'UTC' ? 'UTC' : t('Local time', '本地时间') + ' · ' + p.fmt.offset(p.now) }}</p>
        <h1>{{ history ? p.titles.history : p.titles.statistics }}</h1>
      </div>
      <RouterLink :to="{ name: history ? 'statistics' : 'history', query: p.query }" class="pill">{{ history ? p.titles.statistics : p.titles.history }} →</RouterLink>
    </div>
    <p class="intro">{{ history ? t('Observed schedules only. Advance notices and observations do not establish what happened in-game.', '只收录实际观测到的排期。提前预告与观测记录均不代表游戏实况。') : t('Occurrences verified during their scheduled interval, counted once by start time. Not a measure of matches played.', '只统计在计划时段内核验过的场次，每场按开始时间计一次。每小时场次按已覆盖的时长计算。') }}</p>
    <div class="archive-controls">
      <div class="dates">
        <label>{{ t('From', '开始日期') }}<input v-model="from" type="date" :max="today" /></label>
        <label>{{ t('Through', '结束日期（含）') }}<input v-model="through" type="date" :max="today" /></label>
        <button class="pill" :disabled="waiting" @click="preset(1)">{{ t('Today', '今天') }}</button>
        <button class="pill" :disabled="waiting" @click="preset(7)">{{ t('7 days', '近 7 天') }}</button>
        <button class="pill" :disabled="waiting" @click="preset(30)">{{ t('30 days', '近 30 天') }}</button>
        <button class="icon-btn" :disabled="pending || waiting" :aria-label="t('Refresh', '刷新')" @click="refresh"><RefreshCw /></button>
      </div>
      <EventFilters />
    </div>
    <p v-if="!range" class="note warn" role="alert">{{ t('Choose a past time range of up to 31 days. Today ends at the query time.', '请选择过去的日期范围，最长 31 天，今天截至查询时刻。') }}</p>
    <p v-else-if="!p.enabled" class="note warn">{{ p.busy ? t('Loading…', '正在加载…') : p.unavailable }} <a class="text-link" :href="official" target="_blank" rel="noopener noreferrer">{{ t('Official schedule', '官方排期') }} ↗</a></p>
    <template v-else>
      <div class="period muted">{{ p.fmt.stamp(range.from, true) }} – {{ p.fmt.stamp(range.to, true) }} · {{ t('End exclusive', '不含结束时刻') }}</div>
      <p v-if="pending" role="status" class="note">{{ t('Loading observations…', '正在加载观测记录…') }}</p>
      <p v-if="error" role="alert" class="note warn">{{ p.message(error.code) }}<button :disabled="waiting" class="text-link" @click="refresh">{{ t('Retry', '重试') }}</button></p>
      <template v-if="data">
        <div class="coverage">
          <strong>{{ t('Coverage', '覆盖率') }} · {{ (100 * data.coverage_ratio).toFixed(1) }}%</strong>
          <span>{{ t('Observed hours', '已覆盖时长') }} · {{ (hours * data.coverage_ratio).toFixed(2) }} / {{ hours.toFixed(2) }} {{ t('h', '小时') }}</span>
          <span>{{ t('First observation', '最早观测') }} · {{ data.first_observed_at ? p.fmt.stamp(data.first_observed_at) : t('None', '暂无') }}</span>
          <a v-if="data.source" class="text-link" :href="data.source.url" target="_blank" rel="noopener noreferrer">{{ p.label('source', data.source) }} <ExternalLink /></a>
        </div>
        <p v-if="data.coverage_ratio < 1" class="note warn hatch" role="status">{{ t('Incomplete coverage. Missing observations do not mean zero occurrences. Avoid comparing rates across gaps.', '部分时段缺少数据，仍可能有活动。请谨慎比较出现频率。') }}</p>
        <p v-if="!data.items.length" class="note">{{ data.coverage_ratio < 1 ? t('No observations to show for this selection.', '此范围内没有可展示的观测记录。') : t('No matching records in this covered interval.', '已覆盖区间内没有匹配记录。') }}</p>
        <template v-if="records">
          <article v-for="(item,index) in records.items" :key="`${item.event_id}-${item.observed_at}-${index}`" class="record">
            <div>
              <h3><EventIcon :item="item" /> {{ p.label('condition', item.condition) }}</h3>
              <span class="muted">{{ p.label('map', item.map) }} · {{ p.tier(item.tier) }} · {{ t('Revision', '版本') }} {{ item.revision }}</span>
            </div>
            <div>
              <strong>{{ p.fmt.stamp(item.starts_at) }} – {{ p.fmt.relative(item.ends_at, item.starts_at) }}</strong>
              <div class="muted">{{ t('Observed', '观测于') }} {{ p.fmt.stamp(item.observed_at, true) }}</div>
            </div>
            <div>
              <span :class="item.state === 'scheduled' ? 'tide' : 'attention'">{{ evidence(item) }}</span>
              <div><a class="text-link" :href="item.source.url" target="_blank" rel="noopener noreferrer">{{ p.label('source', item.source) }} ↗</a></div>
            </div>
          </article>
          <button v-if="records.next_cursor" class="pill more" :disabled="pending || waiting" @click="archive.refresh(true)">{{ t('Load more', '加载更多') }}</button>
        </template>
        <template v-if="stats && (data.coverage_ratio > 0 || stats.items.length)">
          <div class="totals eyebrow">{{ t('Sample size', '样本量') }} · {{ stats.total }}</div>
          <table v-if="stats.items.length">
            <thead><tr><th>{{ t('Condition', '地图条件') }}</th><th>{{ t('Count', '场次') }}</th><th>{{ t('Per covered hour', '每小时场次') }}</th></tr></thead>
            <tbody>
              <tr v-for="item in stats.items" :key="item.condition.code">
                <th><EventIcon :item="item" /> {{ p.label('condition', item.condition) }}<div class="meter"><i :style="{ width: `${100 * item.count / max}%` }"></i></div></th>
                <td>{{ item.count }}</td><td>{{ item.per_hour === null ? '—' : item.per_hour.toLocaleString(p.lang, {maximumFractionDigits: 4}) }}</td>
              </tr>
            </tbody>
          </table>
        </template>
        <DayDistribution v-if="stats" :daily="stats.daily" />
      </template>
    </template>
  </div>
</template>

<style scoped>
.intro { color: var(--muted); font-size: 1.03rem; }
.archive-controls, .dates, .coverage { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; }
.archive-controls { justify-content: space-between; padding-block: 22px 18px; border-bottom: 1px solid var(--line); }
.dates { gap: 10px; align-items: end; }
.dates label { display: grid; min-width: 0; gap: 6px; color: var(--muted); font-size: .9rem; }
.dates input { color: var(--paper); }
.period, .coverage { font-size: .91rem; padding-block: 15px; }
.coverage { background: var(--track); padding-inline: 16px; margin-bottom: 12px; border-radius: 6px; }
.coverage strong { color: var(--tide); }
.coverage svg { width: 16px; }
.record { display: grid; grid-template-columns: 1fr 1.25fr .8fr; align-items: center; gap: 10px 24px; padding-block: 20px; border-bottom: 1px solid var(--line); font-size: .94rem; line-height: 1.75; }
.record h3 { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
.more { margin-top: 24px; }
.totals { margin-block: 26px 8px; color: var(--sun); }
table { width: 100%; border-collapse: collapse; text-align: right; }
th, td { border-bottom: 1px solid var(--line); padding: 14px 6px; }
thead th { color: var(--muted); font-size: .9rem; }
th:first-child { width: 60%; text-align: left; }
.meter { height: 4px; margin-top: 9px; background: var(--line); }
.meter i { display: block; height: 100%; background: var(--tide); }
@media (max-width: 840px) {
  .record { grid-template-columns: 1fr; }
  .record > div:last-child { display: flex; flex-wrap: wrap; gap: 10px; justify-content: space-between; }
  .dates label { width: calc(50% - 6px); }
  .dates input { padding-inline: 5px; width: 100%; }
  .dates { width: 100%; }
  th:first-child { width: 47%; }
}
</style>
