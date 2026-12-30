<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowRight, ChevronDown, List } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'
import { usePulse } from '../composables/pulse'
import { mapImage } from '../images'
import { nowNext } from '../schedule'
import PanelDialog from '../components/PanelDialog.vue'
import MapBrief from '../components/MapBrief.vue'
import SceneViewer from '../components/SceneViewer.vue'
import MapIndex from '../components/MapIndex.vue'
import TimelineBoard from '../components/TimelineBoard.vue'
import SourceStrip from '../components/SourceStrip.vue'

const p = usePulse()
const { t } = p
const picker = ref(false)
const failed = ref(false)
watch(() => p.selected?.code, () => { failed.value = false })
const summary = computed(() => nowNext(p.selectedItems, p.now))
const title = computed(() => p.invalidMap ? t('Unknown map', '未知地图') : p.selectedName)
const description = computed(() => {
  if (!p.batch) return t('ARC Raiders · Map conditions', 'ARC Raiders · 地图条件排期')
  if (!p.fresh) return p.staleNote
  const { current, next, change } = summary.value
  const count = current.length
  if (!count && !next.length) return t('Check the verified schedule below', '请查看下方核验范围')
  const first = count ? t(`${count} active condition${count === 1 ? '' : 's'}`, `${count} 项条件进行中`) : t('Up next', '接下来')
  const label = count ? t('Next change at ', '下次变动 ') : ''
  return `${first} · ${label}${p.fmt.relative(change, p.now)} ${p.fmt.offset(change)}`
})
</script>

<template>
  <div class="stage">
    <div class="scene" aria-hidden="true">
      <img v-if="p.selected && !p.invalidMap && !failed" :key="p.selected.code" :src="mapImage(p.selected.code)" fetchpriority="high" alt="" @error="failed = true" />
    </div>
    <div class="shell stage-layout">
      <MapIndex class="desktop-index" />
      <SceneViewer v-if="p.selected && !p.invalidMap && !failed" :key="p.selected.code" :map="p.selected" />
      <button class="mobile-index" aria-haspopup="dialog" @click="picker = true"><List />{{ t('All maps', '全部地图') }}<ChevronDown /></button>
      <div class="map-title">
        <div class="eyebrow kicker">{{ p.regionName }} &nbsp;/&nbsp; {{ p.fmt.date(p.now) }}<span class="mobile-clock">{{ p.fmt.time(p.now) }} {{ p.fmt.offset(p.now) }}</span></div>
        <h1 :key="title" :class="{ long: title.split(' ').some(word => word.length > 10) }">{{ title }}</h1>
        <p role="status">{{ description }}</p>
      </div>
      <MapBrief class="stage-brief" />
    </div>
  </div>
  <div class="shell schedule-preview">
    <TimelineBoard v-if="p.batch" compact />
    <RouterLink v-if="p.batch" class="action mobile-full" :to="{ name: 'timeline', query: p.query }">{{ t('View full schedule', '查看完整排期') }}<ArrowRight /></RouterLink>
    <SourceStrip illustrated />
  </div>
  <PanelDialog v-if="picker" :title="t('All maps', '全部地图')" @close="picker = false">
    <MapIndex @picked="picker = false" />
  </PanelDialog>
</template>

<style scoped>
.stage { position: relative; isolation: isolate; }
.scene { position: absolute; inset: 0; z-index: -1; background: radial-gradient(ellipse at 48% 40%, #69665b, #374756 44%, #172535 82%); }
.scene img { width: 100%; height: 100%; display: block; object-fit: cover; animation: fade .22s ease-out; }
.scene::after { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, #0b111f69, transparent 32%, transparent 67%, #0b111f55), linear-gradient(0deg, var(--ink), #0b111f80 19%, transparent 46%); }
.stage-layout { min-height: clamp(508px, 56vh, 690px); padding-block: clamp(30px, 4.6vh, 48px) clamp(36px, 5vh, 60px); display: grid; align-items: center; grid-template-columns: clamp(245px, 19.6vw, 288px) minmax(0, 1fr) clamp(320px, 23.4vw, 360px); gap: clamp(24px, 3.3vw, 60px); }
.map-title { container-type: inline-size; align-self: end; padding-block: 124px 7px; text-shadow: 0 2px 16px #0b111fee, 0 1px 5px #0b111fa6; }
.map-title h1 { font-size: clamp(3.35rem, 4.96vw, 4.6rem); line-height: .99; font-family: Arial, 'Segoe UI', sans-serif; animation: fade .18s ease-out; }
.map-title h1:lang(zh) { font-family: inherit; line-height: 1.15; letter-spacing: .02em; }
.map-title h1.long { font-size: clamp(2rem, 11cqw, 4.5rem); }
.map-title p { margin-top: 13px; font-size: clamp(1rem, 1.32vw, 1.25rem); }
.mobile-index, .mobile-full, .mobile-clock { display: none; }
.schedule-preview { padding-block: 20px 10px; }
@keyframes fade { from { opacity: .35; } }
@media (max-width: 1199px) {
  .desktop-index { display: none; }
  .stage-layout { grid-template-columns: minmax(0, 1fr) 330px; grid-template-rows: auto 1fr; }
  .stage-brief { grid-area: 1 / 2 / 3 / 3; }
  .mobile-index { display: flex; gap: 10px; align-items: center; justify-self: start; padding: 10px 17px; border-radius: 99px; background: #0b111fe6; font-size: .89rem; }
  .mobile-index svg:last-child { width: 16px; }
  .scene img { object-position: 64% center; }
  .map-title { padding-top: 80px; }
}
@media (max-width: 767px) {
  .stage-layout { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr auto; gap: 0; padding-block: 16px 0; min-height: 0; }
  .scene { height: 308px; }
  .scene img { object-position: 51% center; }
  .scene::after { background: linear-gradient(0deg, var(--ink), #0b111f85 24%, transparent 60%); }
  .map-title { padding: 108px 2px 17px; }
  .map-title:has(.long) { padding-top: 84px; }
  .map-title h1 { font-size: clamp(2.15rem, 10.75vw, 2.75rem); line-height: 1.06; }
  .map-title h1.long { font-size: clamp(1.9rem, 11cqw, 2.75rem); }
  .map-title p, .kicker::before { display: none; }
  .kicker { margin-bottom: 7px; flex-wrap: wrap; gap: 3px 10px; }
  .mobile-clock { display: inline; }
  .stage-brief { grid-area: auto; }
  .schedule-preview { padding-block: 22px 7px; }
  .mobile-full { display: flex; margin-top: 14px; }
}
</style>
