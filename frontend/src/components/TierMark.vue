<script setup lang="ts">
import type { Tier } from '../api/types'
import { usePulse } from '../composables/pulse'

defineProps<{ value: Tier }>()
const p = usePulse()
</script>

<template>
  <svg :class="['tier-mark', value]" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" role="img" :aria-label="p.tier(value)">
    <path v-if="value === 'major'" d="M2 17 10 3l8 14ZM7 14l3-5 3 5" />
    <g v-else-if="value === 'minor'"><circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="2.4" fill="currentColor" stroke="none"/></g>
    <path v-else d="M2 4h16v12H2zM6 10h8" />
  </svg>
</template>
