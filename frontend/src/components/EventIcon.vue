<script setup lang="ts">
import { computed } from 'vue'
import type { Name, Tier } from '../api/types'
import { eventIcon } from '../images'
import TierMark from './TierMark.vue'

const props = defineProps<{ item: { condition: Name; tier?: Tier } }>()
const icon = computed(() => eventIcon(props.item.condition.code))
</script>

<template>
  <i v-if="icon" :class="['event-icon', 'tier-mark', item.tier]" :style="{ '--icon': `url(${icon})` }" aria-hidden="true"></i>
  <TierMark v-else-if="item.tier" :value="item.tier" />
</template>

<style scoped>
/* Use the WebP alpha channel so the same icon works on both light and dark surfaces. */
.event-icon {
  display: inline-block;
  flex: none;
  width: 1.5em;
  height: 1.5em;
  vertical-align: middle;
  background-color: currentColor;
  -webkit-mask: var(--icon) center / contain no-repeat;
  mask: var(--icon) center / contain no-repeat;
}
</style>
