<script setup lang="ts">
import { computed } from 'vue'
import { ArrowUpRight, RefreshCw } from 'lucide-vue-next'
import { usePulse } from '../composables/pulse'
import { official } from '../composables/preferences'

const p = usePulse()
const { t } = p
const waiting = computed(() => {
  void p.now
  return Math.max(p.schedule.retryAt, p.catalog.retryAt) > Date.now()
})
</script>

<template>
  <div class="empty" role="status">
    <template v-if="p.busy">
      <strong>{{ t('Loading schedule…', '正在读取排期…') }}</strong>
      <div class="skeleton"></div><div class="skeleton"></div>
    </template>
    <template v-else>
      <strong>{{ t('Schedule unavailable', '排期暂不可用') }}</strong>
      <p>{{ p.unavailable }}</p>
      <small v-if="p.schedule.error?.requestId || p.catalog.error?.requestId">{{ t('ID', '请求编号') }} · {{ p.schedule.error?.requestId ?? p.catalog.error?.requestId }}</small>
      <button class="pill" :disabled="waiting || p.schedule.pending || p.catalog.pending" @click="p.refresh"><RefreshCw />{{ waiting ? t('Please wait', '请稍候') : t('Retry', '重试') }}</button>
    </template>
    <a :href="official" target="_blank" rel="noopener noreferrer">{{ t('Official schedule', '查看官方排期') }} <ArrowUpRight /></a>
  </div>
</template>

<style scoped>
.empty { display: grid; justify-items: start; gap: 12px; padding: 24px; }
.empty strong { font-size: 1.24rem; }
.empty p, .empty a { font-size: .94rem; }
.empty small { opacity: .85; }
.empty a { display: flex; align-items: center; gap: 5px; min-height: 44px; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
.empty .pill { color: inherit; border-color: currentColor; }
.skeleton { width: 100%; height: 18px; background: currentColor; opacity: .11; border-radius: 3px; }
.skeleton + .skeleton { width: 64%; }
</style>
