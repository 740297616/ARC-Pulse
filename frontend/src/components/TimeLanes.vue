<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import type { Scheduled, Tier } from '../api/types'
import { usePulse } from '../composables/pulse'
import { HOUR } from '../time'
import { active, end, stack, start } from '../schedule'
import { moveFocus } from '../focus'
import EventIcon from './EventIcon.vue'
import TierMark from './TierMark.vue'

const props = defineProps<{ items: Scheduled[]; from: number; to: number; hours: number; compact: boolean }>()
const p = usePulse()
const { t } = p
const axis = ref<HTMLElement>()
const trackWidth = ref(600)
let observer: ResizeObserver | undefined
onMounted(() => {
  if (typeof ResizeObserver === 'undefined' || !axis.value) return
  observer = new ResizeObserver(entries => { trackWidth.value = entries[0]?.contentRect.width || 600 })
  observer.observe(axis.value)
})
onUnmounted(() => observer?.disconnect())

const position = (time: number) => Math.min(100, Math.max(0, 100 * (time - props.from) / (props.to - props.from)))
const label = (item: Scheduled) => `${p.label('condition', item.condition)} · ${p.label('map', item.map)} · ${p.tier(item.tier)} · ${p.fmt.stamp(item.starts_at)} – ${p.fmt.stamp(item.ends_at)}`
const ticks = computed(() => Array.from({ length: props.hours + 1 }, (_, i) => props.from + i * HOUR))
const lanes = computed(() => {
  const tiers: Tier[] = ['major', 'minor', 'unknown']
  if (props.compact) return tiers
    .filter(tier => (!p.filters.tier || tier === p.filters.tier) && (tier !== 'unknown' || p.filters.tier || props.items.some(item => item.tier === tier)))
    .map(tier => ({ key: tier, title: p.tier(tier), tier, rows: stack(props.items.filter(item => item.tier === tier)) }))
  return p.maps.filter(map => !p.filters.map || p.filters.map === map.code)
    .map(map => ({ key: map.code, title: p.label('map', map), tier: undefined, rows: stack(props.items.filter(item => item.map.code === map.code)) }))
})
const nearTick = computed(() => ticks.value.some(tick => Math.abs(p.now - tick) / HOUR * trackWidth.value / props.hours < 64))
const showNow = computed(() => p.fresh && p.now >= props.from && p.now < props.to)
const leftGap = computed(() => p.batch ? position(Date.parse(p.batch.context.coverage.from)) : 0)
const rightGap = computed(() => p.batch ? position(Date.parse(p.batch.context.coverage.to)) : 100)
const width = (item: Scheduled) => position(end(item)) - position(start(item))
const small = (item: Scheduled) => width(item) * trackWidth.value / 100 < 44
const shortItems = computed(() => props.items.filter(small))
</script>

<template>
  <div class="lanes" @keydown="moveFocus">
    <div class="lane-scroll" tabindex="0" :aria-label="t('Hourly timeline', '按小时排列的时间轴')">
      <div class="lane-grid" :style="{ '--current': `${position(p.now)}%` }">
        <div class="axis-row">
          <div class="lane-heading eyebrow muted">{{ p.fmt.offset(from) }}</div>
          <div ref="axis" class="axis">
            <span v-for="tick in ticks" :key="tick" class="tick mono" :style="{left: `${position(tick)}%`}">
              <b v-if="p.fmt.date(tick) !== p.fmt.date(tick - HOUR) || (tick === from && p.fmt.date(tick) !== p.fmt.date(p.now))">{{ p.fmt.date(tick, false) }}</b>
              {{ p.fmt.time(tick) }}
            </span>
            <span v-if="showNow" class="now eyebrow" :class="{ tight: nearTick }">{{ t('Now', '现在') }}</span>
          </div>
        </div>
        <div v-for="lane in lanes" :key="lane.key" class="lane" :class="{ selected: !compact && lane.key === p.selected?.code }">
          <div class="lane-heading">
            <template v-if="lane.tier"><TierMark :value="lane.tier" /><span class="eyebrow">{{ lane.title }}</span></template>
            <RouterLink v-else :to="{ name: 'maps', query: { ...p.query, map: lane.key } }">{{ lane.title }}</RouterLink>
          </div>
          <div class="track" :class="{ hatch: p.batch?.context.completeness === 'partial' }">
            <div v-for="tick in ticks" :key="tick" class="gridline" :class="{ midnight: p.fmt.date(tick) !== p.fmt.date(tick-HOUR) }" :style="{ left: `${position(tick)}%` }"></div>
            <div v-if="leftGap" class="uncovered hatch" :style="{ width: `${leftGap}%` }"></div>
            <div v-if="rightGap < 100" class="uncovered hatch" :style="{ left: `${rightGap}%` }"></div>
            <div v-if="showNow" class="now-line"></div>
            <div v-for="(row,index) in lane.rows" :key="index" class="subrow">
              <button v-for="item in row" :key="item.event_id" data-roam :class="['bar', item.tier, { current: p.fresh && active(item, p.now), short: small(item) }]"
                :style="{ left: `${position(start(item))}%`, width: `${width(item)}%` }" :title="label(item)" :aria-label="label(item)" @click="p.openEvent(item)">
                <span class="bar-body">
                  <span v-if="start(item) < from">‹</span>
                  <EventIcon :item="item" />
                  <span class="bar-title">{{ p.label('condition', item.condition) }}</span>
                  <span v-if="end(item) > to">›</span>
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div v-if="shortItems.length" class="short-items">
      <span class="eyebrow muted">{{ t('Short intervals', '短时段') }}</span>
      <button v-for="item in shortItems" :key="item.event_id" data-roam @click="p.openEvent(item)"><EventIcon :item="item" /> {{ p.label('condition', item.condition) }} · {{ p.fmt.interval(item.starts_at, item.ends_at, p.now) }} →</button>
    </div>
  </div>
</template>

<style scoped>
.lane-scroll { overflow-x: auto; scrollbar-color: var(--control) var(--track); }
.lane-grid { min-width: 610px; padding: 0 6px 10px 0; --label: clamp(132px, 10vw, 180px); }
.lane, .axis-row { display: grid; grid-template-columns: var(--label) 1fr; }
.axis-row { height: 56px; color: var(--muted); }
.lane-heading { position: sticky; left: 0; display: flex; align-items: center; gap: 10px; padding-right: 13px; z-index: 3; background: var(--ink); font-size: .96rem; font-weight: 700; }
.axis-row .lane-heading { font-size: .75rem; padding-top: 15px; }
.lane-heading a { display: flex; align-items: center; min-height: 44px; }
.lane-heading a:hover, .selected .lane-heading a { color: var(--sun); }
.axis { position: relative; }
.tick, .now { position: absolute; bottom: 9px; transform: translateX(-50%); font-size: .88rem; white-space: nowrap; }
.tick:first-child { transform: none; }
.tick:nth-last-child(1), .tick:has(+ .now) { transform: translateX(-100%); }
.tick b { position: absolute; left: 0; bottom: 100%; color: var(--tide); font-size: .75rem; }
.now { left: clamp(17px, var(--current), calc(100% - 17px)); color: var(--sun); font-size: .74rem; }
.now.tight { bottom: 30px; background: var(--ink); }
.axis:has(.now)::after { content: ''; position: absolute; bottom: -1px; left: var(--current); transform: translateX(-50%); border: 7px solid transparent; border-top-color: var(--sun); border-bottom: 0; }
.track { position: relative; background-color: var(--track); min-height: 62px; box-shadow: inset 0 -1px var(--line); }
.lane:nth-child(2) .track { border-radius: 6px 6px 0 0; }
.lane:last-child .track { border-radius: 0 0 6px 6px; box-shadow: none; }
.gridline, .uncovered, .now-line { position: absolute; inset: 0 0 0 0; pointer-events: none; }
.gridline { width: 1px; background: var(--line); }
.gridline.midnight { background: var(--tide); }
.now-line { left: var(--current); background: var(--sun); width: 3px; transform: translateX(-50%); }
.lane:last-child .now-line { bottom: -7px; }
.subrow { position: relative; height: 62px; }
.bar { display: block; position: absolute; top: 6px; height: 50px; padding: 0 4px; z-index: 1; }
.bar-body { display: flex; height: 100%; background: #343445; border-radius: 6px; align-items: center; justify-content: center; overflow: hidden; gap: 5px; padding-inline: 8px; font-weight: 700; }
.bar.minor .bar-body { background: #1f3c47; }
.bar.unknown .bar-body { background: #303947; }
.bar.current .bar-body { background: var(--major); color: var(--panel); }
.bar.minor.current .bar-body { background: var(--minor); }
.bar.unknown.current .bar-body { background: var(--muted); }
.bar-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bar-title:lang(zh) { white-space: normal; text-wrap: balance; line-height: 1.25; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.bar.current .tier-mark { color: var(--panel); }
.bar:hover .bar-body, .bar:focus-visible .bar-body { box-shadow: inset 0 0 0 2px currentColor; }
.bar:focus-visible { outline-offset: 1px; z-index: 2; }
.bar.short, .bar.short .bar-body { padding: 0; }
.bar.short .bar-body { border: 1px solid var(--control); }
.bar.short .bar-body > * { display: none; }
.bar.short::after { content: ''; position: absolute; left: 50%; transform: translateX(-50%); width: 44px; inset-block: 0; }
.short-items { display: flex; align-items: center; gap: 8px 18px; flex-wrap: wrap; margin-top: 12px; }
.short-items button { color: var(--tide); font-size: .9rem; }
@media (max-width: 767px) { .lane-grid { --label: 116px; min-width: 560px; } }
</style>
