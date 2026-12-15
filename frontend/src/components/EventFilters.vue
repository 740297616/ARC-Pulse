<script setup lang="ts">
import { computed } from 'vue'
import { ChevronDown, X } from 'lucide-vue-next'
import { usePulse } from '../composables/pulse'
import type { Filters, Tier } from '../api/types'

defineProps<{ hideMap?: boolean }>()
const p = usePulse()
const { t } = p
const tiers: Tier[] = ['major', 'minor', 'unknown']
const dimensions = computed(() => [
  { key: 'map', label: t('All maps', '全部地图'), options: p.maps.map(map => ({ code: map.code, name: p.label('map', map) })) },
  { key: 'condition', label: t('All conditions', '全部条件'), options: p.conditions.map(condition => ({ code: condition.code, name: p.label('condition', condition) })) },
  { key: 'tier', label: t('All tiers', '全部等级'), options: tiers.map(code => ({ code, name: p.tier(code) })) },
] as const)
function set(key: keyof Filters, event: Event) {
  if (event.target instanceof HTMLSelectElement) void p.setFilters({ [key]: event.target.value })
}
</script>

<template>
  <div class="filters">
    <template v-for="dim in dimensions" :key="dim.key">
      <label v-if="dim.key !== 'map' || !hideMap" :class="{ chosen: p.filters[dim.key] }">
        <span class="eyebrow">{{ dim.options.find(opt => opt.code === p.filters[dim.key])?.name ?? (p.filters[dim.key] ? t('Unknown', '未知') : dim.label) }}</span>
        <ChevronDown />
        <select :value="p.filters[dim.key]" :aria-label="dim.label" :data-filter="dim.key" @change="set(dim.key, $event)">
          <option value="">{{ dim.label }}</option>
          <option v-if="p.filters[dim.key] && !dim.options.some(opt => opt.code === p.filters[dim.key])" :value="p.filters[dim.key]" disabled>{{ t('Unknown', '未知') }}</option>
          <option v-for="opt in dim.options" :key="opt.code" :value="opt.code">{{ opt.name }}</option>
        </select>
      </label>
    </template>
    <button v-if="p.filters.tier || p.filters.condition || (p.filters.map && !hideMap) || p.invalidMap" class="icon-btn" :aria-label="t('Clear filters', '清除筛选')" :title="t('Clear filters', '清除筛选')" @click="p.clearFilters()"><X /></button>
  </div>
</template>

<style scoped>
.filters, label { display: flex; align-items: center; gap: 6px; }
.filters { flex-wrap: wrap; gap: 4px clamp(10px, 1.25vw, 24px); }
label { max-width: min(245px, 72vw); position: relative; min-height: 44px; color: var(--muted); }
label span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
label.chosen, label:hover { color: var(--sun); }
label:focus-within { outline: 2px solid var(--focus); outline-offset: 2px; border-radius: 2px; }
select { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; }
svg { width: 16px; }
</style>
