<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { X } from 'lucide-vue-next'
import { usePulse } from '../composables/pulse'

defineProps<{ title: string; side?: boolean; wide?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const { t } = usePulse()
const dialog = ref<HTMLDialogElement>()
const previous = document.activeElement
onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => {
  dialog.value?.close()
  if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
})
</script>

<template>
  <dialog ref="dialog" :aria-label="title" :class="{ side, wide }" @cancel.prevent="emit('close')" @click.self="emit('close')">
    <div class="sheet">
      <div class="sheet-heading">
        <h2 class="eyebrow">{{ title }}</h2>
        <button class="icon-btn" autofocus :aria-label="t('Close', '关闭')" @click="emit('close')"><X /></button>
      </div>
      <slot />
    </div>
  </dialog>
</template>

<style scoped>
dialog { padding: 0; color: var(--paper); background: var(--panel); border: 1px solid var(--line); border-radius: 16px; width: min(440px, 96vw); max-height: 90dvh; overscroll-behavior: contain; animation: enter .18s ease-out; }
dialog.wide { width: min(1200px, 96vw, 150dvh); }
dialog.side { margin: auto 0 auto auto; width: min(454px, 95vw); min-height: 100dvh; max-height: 100dvh; border-radius: 0; }
dialog::backdrop { background: #030813a8; }
.sheet { padding: 0 24px calc(24px + env(safe-area-inset-bottom)); }
.sheet-heading { position: sticky; top: 0; z-index: 3; display: flex; align-items: center; justify-content: space-between; padding: 10px 0; margin-bottom: 18px; background: var(--panel); border-bottom: 1px solid var(--line); }
.sheet-heading button { margin-right: -9px; }
@media (max-width: 767px) {
  dialog, dialog.side { margin: auto 0 0; width: 100%; max-width: 100%; min-height: 0; max-height: 90dvh; border-radius: 18px 18px 0 0; }
  .sheet { padding-inline: 18px; }
}
</style>
