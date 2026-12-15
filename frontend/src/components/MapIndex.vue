<script setup lang="ts">
import { computed } from 'vue'
import { usePulse } from '../composables/pulse'
import { active, end } from '../schedule'
import { countdown } from '../time'
import { moveFocus } from '../focus'

const emit = defineEmits<{ picked: [] }>()
const p = usePulse()
const { t } = p
const entries = computed(() => p.maps.map(map => {
  const current = p.fresh ? p.visible.filter(item => item.map.code === map.code && active(item, p.now)) : []
  const remaining = current.length ? countdown(Math.min(...current.map(end)) - p.now) : ''
  return { ...map, current, remaining }
}))
function choose(code: string) {
  void p.selectMap(code)
  emit('picked')
}
</script>

<template>
  <nav class="destinations" :aria-label="t('Destinations', '地图索引')" @keydown="moveFocus">
    <div class="map-key eyebrow"><span>{{ t('Destinations', '地图索引') }}</span><span class="muted">{{ p.fresh ? t('Active', '进行中') : '—' }}</span></div>
    <div class="map-list">
      <button v-for="entry in entries" :key="entry.code" data-roam :data-map="entry.code" :aria-pressed="entry.code === p.selected?.code && !p.invalidMap" @click="choose(entry.code)">
        <span class="map-name">{{ p.label('map', entry) }}<small v-if="entry.remaining">{{ t('Next end in', entry.current.length > 1 ? '距最早结束' : '距结束') }} {{ entry.remaining }}</small></span>
        <span class="map-count" :class="{ none: !entry.current.length }">{{ entry.current.length || '—' }}</span>
      </button>
      <div v-if="!entries.length" class="map-empty muted">{{ p.busy ? t('Loading maps…', '正在载入地图…') : t('Map catalog unavailable', '暂无地图目录') }}</div>
    </div>
  </nav>
</template>

<style scoped>
.destinations { padding: 0 11px 16px; background: #0c1424eb; border-radius: 12px; }
.map-key { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding-block: 16px 13px; margin-inline: 11px; border-bottom: 1px solid var(--line); }
.map-key span:last-child { font-size: .75rem; }
.map-list { display: grid; gap: 2px; padding-top: 9px; }
.map-list button { width: 100%; padding: 5px 10px 5px 13px; min-height: 48px; border-radius: 7px; display: flex; justify-content: space-between; align-items: center; gap: 6px; text-align: left; font-weight: 700; font-size: 1.055rem; }
.map-name small { display: block; font-size: .7125rem; font-weight: 500; line-height: 1.2; color: var(--muted); }
.map-count { font-size: 1rem; min-width: 27px; line-height: 27px; text-align: center; color: var(--tide); }
.map-count.none { color: var(--muted); }
.map-list button:hover { background: #314053; }
.map-list button[aria-pressed=true] { background: var(--paper); color: var(--panel); }
[aria-pressed=true] .map-count { color: var(--tide); background: #13293b; border-radius: 999px; }
[aria-pressed=true] .map-name small { color: #354254; }
.map-empty { padding: 15px; }
</style>
