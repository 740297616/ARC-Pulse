<script setup lang="ts">
import { RouterView } from 'vue-router'
import { providePulse } from './composables/pulse'
import SiteHeader from './components/SiteHeader.vue'
import SiteFooter from './components/SiteFooter.vue'
import EventDetails from './components/EventDetails.vue'

const p = providePulse()
</script>

<template>
  <a class="skip" href="#content">{{ p.t('Skip to content', '跳至正文') }}</a>
  <SiteHeader />
  <main id="content" tabindex="-1">
    <RouterView />
  </main>
  <SiteFooter />
  <EventDetails v-if="p.eventId" :key="p.eventId" />
</template>
