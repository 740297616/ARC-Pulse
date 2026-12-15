<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Check, Link2 } from 'lucide-vue-next'
import { usePulse } from '../composables/pulse'

const props = defineProps<{ compact?: boolean }>()
const p = usePulse()
const { t } = p
const router = useRouter()
const manual = ref<HTMLInputElement>()
const state = ref<'copy' | 'manual' | 'copied'>('copy')
const link = computed(() => {
  const map = p.query.map || (p.page === 'maps' ? p.selected?.code : undefined)
  const { href } = router.resolve({ name: p.page, query: { ...p.query, map, event: p.eventId || undefined } })
  return new URL(href, location.origin).href
})
watch(link, () => { state.value = 'copy' })
async function copy() {
  try {
    await navigator.clipboard.writeText(link.value)
    state.value = 'copied'
  } catch {
    state.value = 'manual'
    await nextTick()
    manual.value?.select()
  }
}
const label = computed(() => state.value === 'copied' ? t('Link copied', '链接已复制') : t('Copy link', '复制链接'))
</script>

<template>
  <div class="share" :class="{ compact: props.compact }">
    <button :class="compact ? 'icon-btn' : 'action'" :aria-label="label" :title="label" @click="copy">
      <Check v-if="state === 'copied'" /><Link2 v-else />
      <span aria-live="polite" :class="{ sr: compact }">{{ label }}</span>
    </button>
    <label v-if="state === 'manual'" class="manual">
      {{ t('Select and copy the link:', '请手动选择并复制链接：') }}
      <input ref="manual" readonly :value="link" @focus="manual?.select()" @click="manual?.select()" />
    </label>
  </div>
</template>

<style scoped>
.share { min-width: 0; }
.share .action { width: 100%; }
.manual { display: grid; gap: 6px; padding: 12px; background: var(--panel); color: var(--text); font-size: .9rem; }
.manual input { width: 100%; min-width: 0; }
.compact { position: relative; }
.compact .manual { position: absolute; right: 0; z-index: 5; width: min(280px, 76vw); border: 1px solid var(--control); border-radius: 8px; }
</style>
