<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowLeftRight } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'
import type { Schedule, Scheduled } from '../api/types'
import { usePulse } from '../composables/pulse'
import { useResource } from '../composables/resource'
import { matches, overlaps, start, end, trust } from '../schedule'
import CollectionNotice from './CollectionNotice.vue'
import EventIcon from './EventIcon.vue'

const props = defineProps<{ from: number; to: number }>()
const p = usePulse()
const { t } = p
const code = ref('')
const alternatives = computed(() => p.regions.filter(r => r.availability === 'available' && r.code !== p.regionCode))
const target = computed(() => alternatives.value.find(r => r.code === code.value))
watch(() => p.regionCode, () => { code.value = '' })
const other = useResource(() => target.value?.code ?? '', signal => p.client.schedule(code.value, signal))
const { data, error, pending } = other
watch(() => p.now, () => { if (target.value) other.poll() })

const common = computed(() => {
  const a = p.batch
  const b = data.value
  if (!a || !b || !target.value || !p.fresh || trust(b.context, p.now, p.synced) !== 'fresh') return
  if ([a, b].some(s => s.next_cursor || s.context.completeness !== 'complete')) return
  const left = Math.max(props.from, p.now, ...[a, b].map(s => Date.parse(s.window.from)))
  const right = Math.min(props.to, ...[a, b].flatMap(s => [Date.parse(s.window.to), Date.parse(s.context.coverage.to)]))
  if (right <= left) return
  const key = (e: Scheduled) => `${e.map.code}/${e.condition.code}/${start(e)}/${end(e)}`
  function rows(batch: Schedule) {
    return new Map(batch.items.filter(e => matches(e, p.filters) && overlaps(e, left, right)).map(e => [key(e), e]))
  }
  const first = rows(a)
  const second = rows(b)
  const exclusive = (one: Map<string, Scheduled>, two: Map<string, Scheduled>) => [...one].filter(([k]) => !two.has(k)).map(([,e]) => e)
  const local = exclusive(first, second)
  return { left, right, same: first.size - local.length, columns: [
    { name: p.regionName, code: p.regionCode, events: local, info: a.context },
    { name: p.label('region', target.value), code: code.value, events: exclusive(second, first), info: b.context },
  ] }
})
</script>

<template>
  <div v-if="alternatives.length" class="comparison">
    <label><ArrowLeftRight />{{ t('Compare regions', '地区对照') }}
      <select v-model="code" data-test="compare">
        <option value="">{{ t('Off', '关闭') }}</option>
        <option v-for="region in alternatives" :key="region.code" :value="region.code">{{ p.label('region', region) }}</option>
      </select>
    </label>
    <template v-if="target">
      <span v-if="pending && !data" role="status">{{ t('Checking schedule…', '正在核对排期…') }}</span>
      <span v-else-if="error" class="attention" role="status">{{ p.message(error.code) }}</span>
      <span v-else-if="!common" class="attention" role="status">{{ t('Comparison requires fresh, complete coverage in both regions.', '两个地区的排期均须完整、在有效期内且时段有重叠，才能进行对照。') }}</span>
      <template v-else>
        <span class="muted">{{ p.fmt.interval(common.left, common.right, p.now) }} · {{ t(`${common.same} identical slots`, `${common.same} 项相同排期`) }}</span>
        <p>{{ t('Only differences in map, condition or exact interval are listed. Both sides use the same display clock.', '下方仅列出地图、条件或起止时刻不同的排期。两区采用同一显示时区。') }}</p>
        <div class="columns">
          <section v-for="column in common.columns" :key="column.code">
            <h3>{{ column.name }} · {{ column.events.length }}</h3>
            <small><a :href="column.info.source.url" rel="noopener noreferrer" target="_blank">{{ p.label('source', column.info.source) }} ↗</a> · {{ t('Checked', '核验于') }} {{ p.fmt.time(column.info.checked_at, true, true) }}</small>
            <CollectionNotice :context="column.info" />
            <div class="differences">
              <RouterLink v-for="item in column.events" :key="item.event_id" :to="{ name: 'timeline', query: { ...p.query, region: column.code, event: item.event_id } }">
                <span>{{ p.fmt.interval(start(item), end(item), p.now) }}</span>
                <span><EventIcon :item="item" /> {{ p.label('map', item.map) }} · <b>{{ p.label('condition', item.condition) }}</b></span>
              </RouterLink>
            </div>
          </section>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.comparison, label { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; }
.comparison { margin-block: 8px 16px; font-size: .9rem; }
label { gap: 8px; color: var(--tide); font-weight: 600; }
select { border-color: var(--line); color: var(--paper); }
.columns { display: grid; width: 100%; gap: 12px; grid-template-columns: 1fr 1fr; }
section { background: var(--track); border-radius: 8px; padding: 14px 18px; }
small, .comparison p { color: var(--muted); }
.comparison p { width: 100%; }
.differences { max-height: 260px; overflow: auto; }
.differences a { display: flex; flex-wrap: wrap; gap: 0 12px; align-items: center; min-height: 44px; padding-block: 8px; border-top: 1px solid var(--line); }
.differences span:first-child { color: var(--tide); }
a:hover { color: var(--sun); }
@media (max-width: 767px) { .columns { grid-template-columns: minmax(0, 1fr); } .differences { max-height: 180px; } }
</style>
