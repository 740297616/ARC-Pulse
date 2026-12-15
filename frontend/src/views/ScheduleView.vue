<script setup lang="ts">
import { usePulse } from '../composables/pulse'
import TimelineBoard from '../components/TimelineBoard.vue'
import LoadState from '../components/LoadState.vue'
import SourceStrip from '../components/SourceStrip.vue'

const p = usePulse()
</script>

<template>
  <div class="shell page">
    <header class="page-heading">
      <div>
        <div class="eyebrow kicker">{{ p.regionName }} / {{ p.fmt.stamp(p.now) }}</div>
        <h1>{{ p.titles.timeline }}</h1>
      </div>
      <p class="muted">{{ p.t('Published map conditions · up to 24 hours', '地图条件排期 · 最长 24 小时') }}</p>
    </header>
    <TimelineBoard v-if="p.batch" />
    <LoadState v-else class="note" />
    <SourceStrip />
  </div>
</template>
