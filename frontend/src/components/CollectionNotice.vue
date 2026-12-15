<script setup lang="ts">
import type { Context } from '../api/types'
import { usePulse } from '../composables/pulse'

defineProps<{ context: Context }>()
const p = usePulse()
</script>

<template>
  <p v-if="context.last_attempt_ok === false" class="note warn" role="status">
    {{ p.t('The latest collection failed. Showing the last successful result.', '最近采集失败，保留上次成功结果。') }}
    <time v-if="context.last_attempt_at" :datetime="context.last_attempt_at">{{ p.fmt.stamp(context.last_attempt_at, true) }}</time>
  </p>
</template>
