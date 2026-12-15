<script setup lang="ts">
import CollectionNotice from './CollectionNotice.vue'
import { computed } from 'vue'
import { CircleCheck, Clock3, ExternalLink, RefreshCw } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'
import { usePulse } from '../composables/pulse'
import { official } from '../composables/preferences'

defineProps<{ illustrated?: boolean }>()
const p = usePulse()
const { t } = p
const info = computed(() => p.batch?.context)
const waiting = computed(() => {
  void p.now
  return Math.max(p.catalog.retryAt, p.schedule.retryAt) > Date.now()
})
</script>

<template>
  <div class="sources">
    <CollectionNotice v-if="info" :context="info" />
    <div v-if="info" class="source-line">
      <div class="eyebrow status" :class="p.fresh ? 'tide' : 'attention'">
        <CircleCheck v-if="p.fresh" /><Clock3 v-else />
        {{ p.fresh ? t('Verified', '已核验') : p.status === 'uncovered' ? t('Outside coverage', '超出覆盖范围') : t('Delayed', '数据延迟') }}
      </div>
      <a :href="info.source.url" target="_blank" rel="noopener noreferrer">{{ p.label('source', info.source) }} · {{ info.source.kind === 'community' ? t('Community', '社区来源') : t('Official', '官方来源') }} <ExternalLink /></a>
      <span>{{ t('Checked', '最近核验') }} <time :datetime="info.checked_at">{{ p.fmt.stamp(info.checked_at, true) }}</time></span>
      <span>{{ t('Fresh until', '数据有效期至') }} <time :datetime="info.fresh_until">{{ p.fmt.stamp(info.fresh_until) }}</time></span>
      <button class="icon-btn" :disabled="p.schedule.pending || waiting" :aria-label="t('Refresh', '刷新')" :title="t('Refresh', '刷新')" @click="p.refresh"><RefreshCw /></button>
    </div>
    <div v-if="(info && p.schedule.error) || p.catalog.error" class="attention" role="status">{{ t('Refresh failed.', '刷新失败。') }} {{ p.message(p.schedule.error?.code ?? p.catalog.error?.code) }}</div>
    <div class="context-line">
      <span v-if="info">{{ t('Coverage', '覆盖范围') }} · {{ p.fmt.stamp(info.coverage.from) }} – {{ p.fmt.stamp(info.coverage.to) }}</span>
      <a v-if="!p.fresh" :href="official" target="_blank" rel="noopener noreferrer">{{ t('Official schedule', '官方排期') }} ↗</a>
      <RouterLink :to="{ name: 'about', query: p.query }">{{ t('How to read this data', '如何理解这些数据') }} →</RouterLink>
      <span v-if="illustrated" class="art">{{ t('Original illustration · not a geographic map', '原创场景插画 · 非地理地图') }}</span>
    </div>
  </div>
</template>

<style scoped>
.sources { border-top: 1px solid var(--line); padding-block: 12px 14px; margin-top: 25px; color: var(--muted); font-size: .875rem; }
.source-line, .context-line, .status { display: flex; align-items: center; flex-wrap: wrap; gap: 7px clamp(14px, 2.3vw, 36px); }
.status { gap: 8px; }
.source-line a { color: var(--paper); font-weight: 600; }
.source-line button, .art { margin-left: auto; }
.sources a:hover { text-decoration: underline; }
.sources svg { width: 17px; }
.context-line { padding-block: 6px; font-size: .81rem; }
@media (max-width: 767px) {
  .source-line { position: relative; display: grid; justify-items: start; padding-right: 36px; }
  .source-line button { position: absolute; right: 0; top: 0; }
  .art { margin: 0; }
  .sources { margin-top: 18px; }
}
</style>
