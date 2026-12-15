<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight, GanttChart, List, SlidersHorizontal } from 'lucide-vue-next'
import { usePulse } from '../composables/pulse'
import { HOUR } from '../time'
import { matches, overlaps, start } from '../schedule'
import EventFilters from './EventFilters.vue'
import ShareLink from './ShareLink.vue'
import RegionComparison from './RegionComparison.vue'
import EventList from './EventList.vue'
import TimeLanes from './TimeLanes.vue'

const props = withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })
const p = usePulse()
const { t } = p
const width = ref(window.innerWidth)
const isSmall = computed(() => width.value < 768)
const hours = computed(() => width.value < 1200 ? 3 : 6)
const showList = ref<boolean>()
const expanded = ref(false)
const list = computed(() => showList.value ?? isSmall.value)
const resize = () => { width.value = window.innerWidth }
onMounted(() => window.addEventListener('resize', resize))
onUnmounted(() => window.removeEventListener('resize', resize))
const pinned = ref<number>()
const windowStart = computed(() => p.batch ? Date.parse(p.batch.window.from) : p.now)
const windowEnd = computed(() => p.batch ? Date.parse(p.batch.window.to) : p.now)
const anchor = computed(() => p.fresh ? p.now : windowStart.value)
const firstHour = computed(() => {
  const offsetMinutes = p.zone === 'local' ? new Date(anchor.value).getTimezoneOffset() : 0
  return Math.floor((anchor.value - offsetMinutes * 60_000) / HOUR) * HOUR + offsetMinutes * 60_000
})
const duration = computed(() => hours.value * HOUR)
const from = computed(() => Math.max(firstHour.value, pinned.value ?? firstHour.value))
const to = computed(() => from.value + duration.value)
const last = computed(() => Math.min(windowEnd.value, p.batch ? Date.parse(p.batch.context.coverage.to) : p.now))
// The cache timestamp can be earlier than the query anchor. A short gap at
// the end of the 24-hour horizon doesn't affect a fully covered visible range.
const covered = computed(() => {
  const batch = p.batch
  return batch && !batch.next_cursor && batch.context.completeness === 'complete'
    && Date.parse(batch.context.coverage.from) <= Math.max(from.value, anchor.value)
    && to.value <= last.value
})
function shift(direction: number) {
  pinned.value = direction === 0 ? undefined : Math.max(firstHour.value, from.value + duration.value * direction)
}
watch(() => p.regionCode, () => shift(0))
watch(last, value => { if (value <= from.value) shift(0) })
const currentItems = computed(() => props.compact ? p.selectedItems : p.visible.filter(item => matches(item, p.filters)))
const items = computed(() => currentItems.value.filter(item => overlaps(item, from.value, to.value)))
// On phones the map briefing already covers every active event. Keep the
// vertical preview focused on the next starts, with a full list on /timeline.
const upcomingOnly = computed(() => props.compact && list.value && isSmall.value && p.fresh && !pinned.value
  && items.value.some(item => start(item) <= p.now))
const listItems = computed(() => upcomingOnly.value ? items.value.filter(item => start(item) > p.now) : items.value)
const hasFilters = computed(() => p.filters.condition || p.filters.tier || (!props.compact && p.filters.map) || p.invalidMap)
const noResults = computed(() => {
  if (items.value.length) return ''
  if (!currentItems.value.length && hasFilters.value) return t('No matches for these filters.', '没有符合筛选条件的场次。')
  if (!p.fresh || !covered.value) return t('No verified entries in this view. Uncovered times are unknown.', '该时段暂无核验记录，未覆盖时段的情况未知。')
  return t('No conditions scheduled in this window.', '该时段没有已公布的地图条件。')
})
const title = computed(() => {
  if (upcomingOnly.value) return covered.value ? t('Up next', '接下来') : t('Next known', '已知下一场')
  if (list.value && props.compact && isSmall.value) return t('Schedule', '排期')
  return props.compact ? p.selectedName : t('Map conditions', '地图条件')
})
</script>

<template>
  <section class="board" :aria-label="t('Schedule', '排期')">
    <div class="toolbar" :class="{ simplified: compact && isSmall && !expanded && !hasFilters && !pinned && list }">
      <div class="board-heading">
        <h2>{{ title }}</h2><i></i>
        <span class="eyebrow muted">{{ t(`${hours}-hour view`, `${hours} 小时排期`) }}</span>
        <button v-if="compact && isSmall && !hasFilters && !pinned && list" class="icon-btn" :aria-expanded="expanded" :aria-label="t('Schedule controls', '排期操作')" @click="expanded = !expanded"><SlidersHorizontal /></button>
      </div>
      <EventFilters :hide-map="compact" />
      <div class="board-controls">
        <ShareLink compact />
        <button class="icon-btn" :aria-label="list ? t('Timeline view', '切换为时间轴') : t('List view', '切换为列表')" :title="list ? t('Timeline view', '切换为时间轴') : t('List view', '切换为列表')" @click="showList = !list">
          <GanttChart v-if="list" /><List v-else />
        </button>
        <button class="icon-btn" :disabled="from <= firstHour" :aria-label="t('Earlier', '上一时段')" @click="shift(-1)"><ChevronLeft /></button>
        <button class="pill" @click="shift(0)">{{ p.fresh ? t('Back to now', '回到现在') : t('First window', '首个时段') }}</button>
        <button class="icon-btn" :disabled="to >= last" :aria-label="t('Later', '下一时段')" @click="shift(1)"><ChevronRight /></button>
      </div>
    </div>
    <div v-if="(list && !isSmall) || pinned || !compact" class="view-period muted">
      <span>{{ p.regionName }} · {{ p.fmt.stamp(from) }} – {{ p.fmt.relative(to, from) }}</span>
      <span v-if="pinned">{{ t('Following paused', '已暂停跟随') }}</span>
    </div>
    <RegionComparison v-if="!compact" :from="from" :to="to" />
    <p v-if="!p.fresh" class="note warn" role="status">{{ p.staleNote }}</p>
    <p v-if="!covered" class="note hatch">{{ p.partialNote }}</p>
    <p v-if="noResults" class="note" role="status">
      {{ noResults }}
      <button v-if="hasFilters" class="text-link" @click="p.clearFilters()">{{ t('Clear filters', '清除筛选') }}</button>
      <button v-else-if="to < last" class="text-link" @click="shift(1)">{{ t('Next window', '下一时段') }} →</button>
    </p>
    <p v-if="upcomingOnly && !listItems.length" class="note">{{ t('No further starts published in this view.', '该时段内尚未公布更多场次。') }}</p>
    <EventList v-if="list" :compact="compact" :items="listItems" />
    <TimeLanes v-else :compact="compact" :items="items" :from="from" :to="to" :hours="hours" />
    <p v-if="to > last" class="cutoff hatch">{{ t('Not published beyond', '此时间之后尚未公布') }} {{ p.fmt.stamp(last) }}</p>
  </section>
</template>

<style scoped>
.toolbar, .board-heading, .board-controls, .view-period { display: flex; flex-wrap: wrap; align-items: center; }
.toolbar { gap: 8px 24px; }
.board-heading { margin-right: auto; gap: 14px; }
h2 { font-size: clamp(1.125rem, 1.6vw, 1.5rem); text-transform: uppercase; }
.board-heading i { height: 1px; background: var(--control); width: 32px; }
.board-controls { gap: 3px; }
.board-controls .pill { font-size: .75rem; }
.view-period { margin-block: 12px 16px; justify-content: space-between; font-size: .875rem; gap: 8px; }
.cutoff { margin-top: 10px; padding: 9px 14px; font-size: .875rem; }
@media (max-width: 767px) {
  .toolbar { gap: 2px 12px; }
  .board-heading { width: 100%; margin-bottom: 5px; justify-content: space-between; gap: 8px; }
  .board-heading i { flex: 1; }
  .simplified .board-heading { margin: 0; }
  .simplified :deep(.filters), .simplified .board-controls > :not(.icon-btn:first-of-type) { display: none; }
  .simplified .board-controls { width: auto; position: absolute; right: 44px; top: 0; }
  .simplified .board-heading { padding-right: 44px; }
  .simplified .board-heading button { position: absolute; right: 0; top: 0; }
  .simplified .board-heading .muted { margin-right: 44px; }
  .simplified { position: relative; min-height: 44px; margin-bottom: 6px; }
  .board-controls { width: 100%; gap: 0; justify-content: space-between; }
  .board-controls .pill { padding-inline: 12px; }
  .view-period { margin-block: 8px 11px; font-size: .815rem; }
}
</style>
