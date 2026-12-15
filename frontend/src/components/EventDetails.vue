<script setup lang="ts">
import { computed } from 'vue'
import { ExternalLink } from 'lucide-vue-next'
import { validId } from '../api/client'
import { usePulse } from '../composables/pulse'
import { official } from '../composables/preferences'
import { countdown } from '../time'
import PanelDialog from './PanelDialog.vue'
import ShareLink from './ShareLink.vue'
import TierMark from './TierMark.vue'
import CollectionNotice from './CollectionNotice.vue'

const p = usePulse()
const { t } = p
const item = computed(() => p.event?.event)
const context = computed(() => p.event?.context)
const status = computed(() => {
  const value = item.value
  if (!value) return ''
  if (value.state === 'withdrawn') return t('Withdrawn by source', '来源已撤回')
  if (value.state === 'unconfirmed') return t('No longer on the current schedule. Cancellation is not confirmed.', '原排期已不在当前清单，不能据此认定取消。')
  if (p.detailStatus !== 'fresh') return t('Last record only · current status unverified', '仅为上次记录，当前状态待核实')
  const from = Date.parse(value.starts_at)
  const to = Date.parse(value.ends_at)
  if (p.now >= to) return t('Scheduled interval ended', '原定时段已结束')
  if (p.now < from) return `${t('Starts in', '距开始')} ${countdown(from - p.now)}`
  return `${t('Ends in', '距结束')} ${countdown(to - p.now)}`
})
const error = computed(() => {
  if (!p.regionCode) return t('Event links require a server region.', '场次链接必须包含服务器地区。')
  if (!validId(p.eventId)) return p.message('INVALID_QUERY')
  if (!p.enabled) return p.unavailable
  if (p.detailStatus === 'expired') return p.message('EVENT_UNAVAILABLE')
  return p.message(p.detail.error?.code)
})
const mayRetry = computed(() => {
  void p.now
  return p.enabled && validId(p.eventId) && p.detail.retryAt <= Date.now() && !p.detail.pending
})
</script>

<template>
  <PanelDialog side :title="t('Event details', '场次详情')" @close="p.closeEvent">
    <div v-if="item && context" class="details">
      <p class="eyebrow kicker">{{ p.regionName }} / {{ p.label('map', item.map) }}</p>
      <h2>{{ p.label('condition', item.condition) }}</h2>
      <div class="type"><TierMark :value="item.tier" />{{ p.tier(item.tier) }} · {{ t('Revision', '版本') }} {{ item.revision }}</div>
      <p class="status" :class="{ attention: item.state !== 'scheduled' || p.detailStatus !== 'fresh' }">{{ status }}</p>
      <div class="endpoints">
        <div><small>{{ t('Scheduled start', '计划开始') }}</small><time :datetime="item.starts_at">{{ p.fmt.stamp(item.starts_at, true) }}</time></div>
        <div><small>{{ t('Scheduled end', '计划结束') }}</small><time :datetime="item.ends_at">{{ p.fmt.stamp(item.ends_at, true) }}</time></div>
      </div>
      <p v-if="item.revision > 1 || item.previous_interval" role="status" class="note">
        {{ t('Revised schedule', '排期已修订') }}
        <span v-if="item.previous_interval">{{ t('Previously', '上个版本') }} · {{ p.fmt.stamp(item.previous_interval.from, true) }} – {{ p.fmt.stamp(item.previous_interval.to, true) }}</span>
      </p>
      <CollectionNotice :context="context" />
      <p v-if="p.detail.error" class="note warn">{{ p.message(p.detail.error.code) }}</p>
      <dl class="facts">
        <div><dt>{{ t('Source', '来源') }}</dt><dd><a :href="context.source.url" target="_blank" rel="noopener noreferrer" class="text-link">{{ p.label('source', context.source) }} <ExternalLink /></a> · {{ context.source.kind === 'community' ? t('Community', '社区') : t('Official', '官方') }}</dd></div>
        <div><dt>{{ t('Last checked', '最近核验') }}</dt><dd>{{ p.fmt.stamp(context.checked_at, true) }}</dd></div>
        <div v-if="context.source_time"><dt>{{ t('Source time', '来源时间') }}</dt><dd>{{ p.fmt.stamp(context.source_time, true) }}</dd></div>
        <div><dt>{{ t('Fresh until', '数据有效期至') }}</dt><dd>{{ p.fmt.stamp(context.fresh_until, true) }}</dd></div>
        <div><dt>{{ t('Revision recorded', '版本记录') }}</dt><dd>{{ p.fmt.stamp(item.recorded_at, true) }}</dd></div>
      </dl>
      <p v-if="context.completeness === 'partial'" class="note hatch">{{ p.partialNote }}</p>
      <p class="explain muted">{{ t('Published times, not in-game telemetry. Shared links retain the server region and use the recipient’s display time zone.', '排期并非游戏实况。分享链接保留服务器地区，以接收者选择的时区显示。') }}</p>
      <ShareLink />
    </div>
    <p v-else-if="p.detail.pending || (p.catalog.pending && !p.catalog.data)" role="status">{{ t('Checking this event…', '正在核验场次…') }}</p>
    <div v-else class="missing">
      <p class="note warn" role="alert">{{ error }}</p>
      <button v-if="p.detail.error" class="pill" :disabled="!mayRetry" @click="p.detail.refresh()">{{ t('Retry', '重试') }}</button>
      <a class="text-link" :href="official" target="_blank" rel="noopener noreferrer">{{ t('Official schedule', '官方排期') }} ↗</a>
    </div>
  </PanelDialog>
</template>

<style scoped>
.details { padding-top: 6px; }
h2 { font-size: 2.05rem; }
.type { display: flex; gap: 9px; align-items: center; margin-top: 12px; color: var(--muted); }
.status { font-size: 1.2rem; font-weight: 700; margin-block: 24px 9px; }
.status:not(.attention) { color: var(--sun); }
.endpoints { background: var(--paper); color: var(--panel); border-radius: 9px; padding: 8px 20px; margin-bottom: 15px; }
.endpoints div { padding-block: 10px; display: grid; gap: 2px; font-size: 1.1rem; font-weight: 700; }
.endpoints div + div { border-top: 1px solid #c9bfac; }
.endpoints small { font-size: .8rem; color: #374254; }
.explain { margin-block: 21px; font-size: .9rem; }
.facts svg { width: 15px; }
.missing { display: grid; justify-items: start; gap: 12px; }
</style>
