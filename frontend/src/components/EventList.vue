<script setup lang="ts">
import { computed } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import type { Scheduled } from '../api/types'
import { usePulse } from '../composables/pulse'
import { moveFocus } from '../focus'
import { groupIntervals } from '../schedule'
import { countdown } from '../time'
import TierMark from './TierMark.vue'

const props = defineProps<{ items: Scheduled[]; compact: boolean }>()
const p = usePulse()
const { t } = p
const groups = computed(() => groupIntervals(props.items))
</script>

<template>
  <div class="event-list" @keydown="moveFocus">
    <div v-for="group in groups" :key="group.from + '/' + group.to" class="group">
      <div class="clock-column">
        <strong class="mono sun">{{ p.fmt.relative(group.from, p.now) }}</strong>
        <span class="mono muted">{{ p.fmt.relative(group.to, group.from) }}</span>
        <small v-if="p.fresh" class="muted">{{ group.from <= p.now ? t('Ends in', '距结束') : t('Starts in', '距开始') }} {{ countdown((group.from <= p.now ? group.to : group.from) - p.now) }}</small>
      </div>
      <div>
        <button v-for="item in group.events" :key="item.event_id" data-roam @click="p.openEvent(item)">
          <TierMark :value="item.tier" />
          <span class="list-name">{{ p.label('condition', item.condition) }}<small v-if="!compact">{{ p.label('map', item.map) }}</small></span>
          <span class="eyebrow muted">{{ p.tier(item.tier) }}</span><ChevronRight />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.group { padding-block: 9px; border-top: 1px solid var(--line); display: grid; grid-template-columns: minmax(120px, 21%) 1fr; align-items: center; gap: 14px; }
.group:last-child { border-bottom: 1px solid var(--line); }
.clock-column { display: grid; gap: 2px; font-size: 1rem; }
.clock-column strong { font-size: 1.17rem; }
.clock-column small { font-size: .8rem; }
button { width: 100%; display: flex; align-items: center; gap: 12px; text-align: left; font-size: 1.045rem; padding-block: 5px; }
button:hover { color: var(--sun); }
button svg:last-of-type { width: 17px; }
.list-name { flex: 1; }
.list-name small { display: block; color: var(--muted); font-size: .875rem; margin-top: 3px; font-weight: 400; }
@media (max-width: 767px) {
  .group { grid-template-columns: 27% 1fr; gap: 8px; }
  .clock-column small { font-size: .735rem; }
  button { gap: 9px; font-size: 1rem; }
  button .eyebrow { position: absolute; clip-path: inset(50%); }
}
</style>
