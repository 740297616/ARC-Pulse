<script setup lang="ts">
import { ref } from 'vue'
import { Expand, Minus, Plus, RotateCcw } from 'lucide-vue-next'
import { usePulse } from '../composables/pulse'
import { mapImage } from '../images'
import PanelDialog from './PanelDialog.vue'
import type { Name } from '../api/types'

defineProps<{ map: Name }>()
const { t, label } = usePulse()
const open = ref(false)
const frame = ref<HTMLElement>()
const scale = ref(1)
const x = ref(0)
const y = ref(0)
let origin: { x: number; y: number; id: number } | undefined

function pan(left: number, top: number) {
  if (!frame.value) return
  const maxX = frame.value.clientWidth * (scale.value - 1) / 2
  const maxY = frame.value.clientHeight * (scale.value - 1) / 2
  x.value = Math.max(-maxX, Math.min(maxX, left))
  y.value = Math.max(-maxY, Math.min(maxY, top))
}
function zoom(value: number) {
  const next = Math.min(4, Math.max(1, value))
  const ratio = next / scale.value
  scale.value = next
  pan(x.value * ratio, y.value * ratio)
}
function start(event: PointerEvent) {
  if (scale.value <= 1 || !event.isPrimary || event.button !== 0) return
  frame.value?.setPointerCapture(event.pointerId)
  origin = { x: event.clientX - x.value, y: event.clientY - y.value, id: event.pointerId }
}
function drag(event: PointerEvent) {
  if (origin?.id === event.pointerId) pan(event.clientX - origin.x, event.clientY - origin.y)
}
function close() {
  zoom(1)
  origin = undefined
  open.value = false
}
</script>

<template>
  <button class="expand icon-btn" :aria-label="t('Explore illustration', '浏览地图插画')" aria-haspopup="dialog" @click="open = true"><Expand /></button>
  <PanelDialog v-if="open" wide :title="label('map', map)" @close="close">
    <div ref="frame" class="viewport" :class="{ zoomed: scale > 1 }" tabindex="0"
      @pointerdown="start" @pointermove="drag" @lostpointercapture="origin = undefined"
      @wheel.prevent="zoom(scale + (Math.sign($event.deltaY) * -0.5))"
      @keydown.left.prevent="pan(x + 48, y)" @keydown.right.prevent="pan(x - 48, y)"
      @keydown.up.prevent="pan(x, y + 48)" @keydown.down.prevent="pan(x, y - 48)">
      <img :src="mapImage(map.code)" :alt="label('map', map)" draggable="false" :style="{transform: `translate(${x}px, ${y}px) scale(${scale})`}" />
    </div>
    <div class="scene-tools">
      <span>{{ t('Original illustration · Drag or use arrow keys when zoomed', '原创场景插画 · 放大后可拖动或按方向键平移') }}</span>
      <div>
        <button class="icon-btn" :aria-label="t('Zoom out', '缩小')" :disabled="scale === 1" @click="zoom(scale - .5)"><Minus /></button>
        <output>{{ scale * 100 }}%</output>
        <button class="icon-btn" :aria-label="t('Zoom in', '放大')" :disabled="scale === 4" @click="zoom(scale + .5)"><Plus /></button>
        <button class="icon-btn" :aria-label="t('Reset view', '重置视图')" @click="zoom(1)"><RotateCcw /></button>
      </div>
    </div>
  </PanelDialog>
</template>

<style scoped>
.expand { position: absolute; top: 24px; left: 50%; transform: translateX(-50%); background: #0b111fb3; color: var(--paper); border: 1px solid #fff3; }
.viewport { overflow: hidden; aspect-ratio: 20/9; }
.viewport.zoomed { touch-action: none; cursor: grab; }
.viewport.zoomed:active { cursor: grabbing; }
.viewport img { display: block; width: 100%; user-select: none; }
.scene-tools, .scene-tools div { display: flex; align-items: center; gap: 6px; }
.scene-tools { flex-wrap: wrap; justify-content: space-between; margin-top: 10px; font-size: .9rem; color: var(--muted); }
output { width: 4ch; text-align: center; color: var(--sun); }
@media(max-width:1199px) { .expand { top: 26px; left: calc(var(--gutter) + 195px); } }
@media(max-width:767px) { .expand { top: 16px; right: var(--gutter); left: auto; transform: none; } }
</style>
