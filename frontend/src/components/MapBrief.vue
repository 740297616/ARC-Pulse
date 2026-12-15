<script setup lang="ts">
import { computed } from 'vue'
import { ArrowRight, ChevronRight, Clock3 } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'
import { usePulse } from '../composables/pulse'
import { groupIntervals, nowNext } from '../schedule'
import { countdown, HOUR } from '../time'
import { moveFocus } from '../focus'
import { official } from '../composables/preferences'
import TierMark from './TierMark.vue'
import LoadState from './LoadState.vue'

const p = usePulse()
const { t } = p
const summary = computed(() => nowNext(p.selectedItems, p.now))
const known = computed(() => p.batch?.context.completeness === 'complete' && !p.batch.next_cursor)
const groups = computed(() => [
  ...groupIntervals(summary.value.current).map(group => ({ ...group, active: true })),
  ...groupIntervals(summary.value.next).map(group => ({ ...group, active: false })),
])
const filtered = computed(() => p.invalidMap || p.filters.condition || p.filters.tier)
const empty = computed(() => {
  if (filtered.value) return t('No matches for these filters.', '没有符合筛选条件的场次。')
  if (!p.full) return t('No known conditions here. Coverage is incomplete.', '数据覆盖不完整，暂无已知排期。')
  return t('No conditions scheduled in the verified window.', '已核验的时段内没有排期。')
})
</script>

<template>
  <section class="brief" data-test="brief" :aria-label="t('Map briefing', '地图行动单')" @keydown="moveFocus">
    <LoadState v-if="!p.batch" />
    <template v-else>
      <div v-if="!p.fresh" class="blank">
        <Clock3 /><h2>{{ t('Awaiting verification', '当前状态待核实') }}</h2>
        <p>{{ p.staleNote }}</p>
        <a :href="official" rel="noopener noreferrer" target="_blank">{{ t('Official schedule', '查看官方排期') }} ↗</a>
      </div>
      <template v-else>
        <div v-if="!groups.length" class="blank">
          <Clock3 /><h2>{{ empty }}</h2>
          <button v-if="filtered" @click="p.clearFilters()">{{ t('Clear filters', '清除筛选') }}</button>
          <p v-else>{{ t('Verified through', '核验范围截至') }} {{ p.fmt.stamp(p.batch.context.coverage.to) }}</p>
        </div>
        <section v-for="group in groups" :key="group.from + '/' + group.to" :class="['timeslot', { upcoming: !group.active, primary: group.active || !summary.current.length, distant: group.from - p.now >= 2 * HOUR }]">
          <div class="slot-label">
            <h2 class="eyebrow">
              <i v-if="group.active"></i>{{ group.active ? t('Active now', '排期进行中') : known ? t('Up next', '接下来') : t('Next known', '已知下一场') }}
            </h2>
            <span>{{ p.fmt.interval(group.from, group.to, p.now) }}</span>
          </div>
          <div class="timer">
            <strong class="mono">{{ countdown((group.active ? group.to : group.from) - p.now) }}</strong>
            <span>{{ group.active ? t('remaining', '距结束') : t('until start', '距开始') }}</span>
          </div>
          <div v-if="group.active" class="progress" aria-hidden="true"><div :style="{ width: `${100 * (p.now - group.from) / (group.to - group.from)}%` }"></div></div>
          <button v-for="item in group.events" :key="item.event_id" class="condition" data-roam @click="p.openEvent(item)">
            <TierMark :value="item.tier" />
            <span>{{ p.label('condition', item.condition) }} <small v-if="item.revision > 1">↻ {{ t('Changed', '已修订') }}</small></span>
            <span class="eyebrow">{{ p.tier(item.tier) }}</span><ChevronRight class="forward" />
          </button>
        </section>
        <p v-if="summary.current.length && !summary.next.length" class="not-yet">{{ t('Next start not published in this window.', '该时段内尚未公布下一场。') }}</p>
      </template>
      <div v-if="!known" class="partial">{{ t('Partial coverage · known times only', '部分覆盖 · 仅显示已知排期') }}</div>
      <div class="brief-end"><RouterLink class="action" :to="{ name: 'timeline', query: p.query }">{{ t('View full schedule', '查看完整排期') }}<ArrowRight /></RouterLink></div>
    </template>
  </section>
</template>

<style scoped>
.brief { overflow: clip; --focus: #101727; color: var(--panel); background: var(--paper); border-radius: 12px; box-shadow: 0 9px 24px #09101c23; }
.timeslot { padding: 18px 24px 12px; border-bottom: 1px solid #d4cbb8; }
.slot-label { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 5px 10px; font-weight: 700; font-size: .9rem; }
.slot-label i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #12655f; margin-right: 9px; }
.timer { display: flex; align-items: baseline; gap: 12px; margin-block: 5px 3px; font-size: .9rem; flex-wrap: wrap; }
.timer strong { font-size: 1rem; }
.primary .timer { margin-block: 10px 8px; }
.primary .timer strong { font-size: clamp(2.05rem, 3.2vw, 2.95rem); line-height: 1.08; letter-spacing: -.055em; }
.progress { height: 5px; background: #c9bfac; margin: 6px 0 10px; }
.progress div { height: 100%; background: #246360; }
.condition { min-height: 51px; display: flex; width: 100%; justify-content: space-between; gap: 10px; align-items: center; padding-block: 7px; font-size: 1.16rem; font-weight: 700; text-align: left; }
.condition + .condition { border-top: 1px solid #d4cbb8; }
.condition:hover { color: #13615c; }
.condition span:first-of-type { flex: 1; }
.condition small { font-size: .78rem; }
.condition .tier-mark { color: currentColor; }
.condition .eyebrow { font-size: .735rem; }
.condition .forward { display: none; width: 15px; }
.upcoming:not(.primary) { padding-block: 12px 8px; background: var(--paper-inset); }
.upcoming:not(.primary) .condition { font-size: 1rem; min-height: 44px; padding-block: 4px; }
.upcoming:not(.primary) .condition:first-of-type { margin-top: 2px; }
.not-yet, .partial { padding: 13px 24px; font-size: .9rem; background: var(--paper-inset); }
.partial { font-weight: 600; font-size: .83rem; }
.brief-end { padding: 14px 21px 17px; }
.brief .action { width: 100%; min-height: 46px; text-align: center; }
.blank { padding: 24px; display: grid; gap: 12px; }
.blank a, .blank button { display: inline-flex; align-items: center; min-height: 44px; text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 767px) {
  .timeslot { padding: 16px 19px 11px; }
  .timeslot.upcoming:not(.primary, .distant), .brief-end { display: none; }
  .timeslot:first-child { border: none; }
  .condition { font-size: 1.08rem; gap: 7px; }
  .condition .forward { display: block; }
  .primary:has(.progress) { display: grid; grid-template-columns: 1fr minmax(0, max-content); align-items: baseline; gap: 0 8px; }
  .primary:has(.progress) .slot-label, .primary:has(.progress) .timer { display: grid; gap: 4px; margin: 0; }
  .primary:has(.progress) .timer { text-align: right; }
  .primary:has(.progress) .timer strong { font-size: 1.65rem; }
  .progress, .condition { grid-column: 1 / -1; }
  .progress { margin-top: 13px; }
}
</style>
