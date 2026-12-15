<script setup lang="ts">
import { computed } from 'vue'
import { usePulse } from '../composables/pulse'
import type { Statistics } from '../api/types'

const props = defineProps<{ daily: Statistics['daily'] }>()
const p = usePulse()
const { t } = p
// These are UTC calendar days, independent of the chosen display time zone.
const dayLabel = computed(() => new Intl.DateTimeFormat(p.lang === 'zh' ? 'zh-CN' : 'en-GB', {
  month: 'short', day: 'numeric', timeZone: 'UTC',
}))
function coverage(ratio: number) {
  if (!ratio) return t('No coverage', '缺测')
  const percent = (ratio * 100).toFixed(1) + '%'
  return t(percent + ' covered', '覆盖率 ' + percent)
}
const max = computed(() => Math.max(1, ...props.daily.map(day => day.count ?? 0)))
</script>

<template>
  <section class="distribution">
    <h2>{{ t('Daily starts', '每日开始场次') }} · UTC</h2>
    <p class="muted">{{ t('Each day is clipped to your selection. Stripes indicate missing coverage.', '按 UTC 日汇总所选时段。斜纹表示缺测。') }}</p>
    <div class="days">
      <div v-for="day in daily" :key="day.date" class="day" :class="{ hatch: day.coverage_ratio === 0 }">
        <time :datetime="day.date">{{ dayLabel.format(new Date(day.date)) }}</time>
        <strong>{{ day.count ?? '—' }}</strong>
        <div class="gauge"><i :style="{ width: `${100 * (day.count ?? 0) / max}%` }"></i></div>
        <small>{{ coverage(day.coverage_ratio) }}</small>
      </div>
    </div>
  </section>
</template>

<style scoped>
.distribution { padding-block: 32px 6px; }
.distribution p { margin: 6px 0 15px; font-size: .92rem; }
.days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
.day { padding: 10px 12px; border: 1px solid var(--line); border-radius: 6px; display: grid; gap: 4px; }
.day strong { font-size: 1.3rem; font-variant-numeric: tabular-nums; }
.day small, time { color: var(--muted); }
.gauge { height: 4px; background: var(--line); }
.gauge i { display: block; height: 100%; background: var(--sun); }
@media(max-width:900px) { .days { grid-template-columns: repeat(auto-fit, minmax(106px, 1fr)); } }
</style>
