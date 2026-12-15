<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { Check, ChevronDown, Clock3, Globe2, Languages, Menu } from 'lucide-vue-next'
import { usePulse } from '../composables/pulse'
import { official } from '../composables/preferences'
import { moveFocus } from '../focus'
import PanelDialog from './PanelDialog.vue'

const p = usePulse()
const { t } = p
const modal = ref<'region' | 'menu'>()
const regionTitle = computed(() => t('Server region', '服务器地区'))
const zoneTitle = computed(() => t('Display time zone', '显示时区'))
function toggleZone() { p.zone = p.zone === 'local' ? 'UTC' : 'local' }
function toggleLanguage() { p.lang = p.lang === 'en' ? 'zh' : 'en' }
function pickRegion(code: string) {
  void p.selectRegion(code)
  modal.value = undefined
}
</script>

<template>
  <header class="masthead">
    <div class="shell head-inner">
      <RouterLink :to="{ name: 'maps', query: p.query }" class="wordmark"><img :src="'/pulse.svg'" alt="" />ARC PULSE</RouterLink>
      <nav class="wide-nav" :aria-label="t('Navigation', '导航')">
        <RouterLink v-for="(title, name) in p.titles" :key="name" :to="{ name, query: p.query }" class="eyebrow">{{ title }}</RouterLink>
      </nav>
      <div class="preferences">
        <button class="region-btn" :title="regionTitle" data-test="region" aria-haspopup="dialog" @click="modal = 'region'">
          <Globe2 /><span v-if="p.regionName !== regionTitle" class="sr">{{ regionTitle }}: </span><span aria-live="polite">{{ p.regionName }}</span><ChevronDown />
        </button>
        <button class="zone-btn" :title="zoneTitle" data-test="zone" @click="toggleZone">
          <span class="sr">{{ zoneTitle }}: </span><span class="mono">{{ p.fmt.time(p.now, true) }}</span>
          <span>{{ p.zone === 'UTC' ? 'UTC' : t('Local', '本地') }}</span>
        </button>
        <button class="lang-btn" :aria-label="t('Switch to Simplified Chinese', '切换到英语')" :title="t('简体中文', '切换到英语')" data-test="lang" @click="toggleLanguage">
          {{ p.lang === 'en' ? '中' : 'EN' }}
        </button>
        <button class="icon-btn menu-btn" :aria-label="t('Menu', '菜单')" aria-haspopup="dialog" @click="modal = 'menu'"><Menu /></button>
      </div>
    </div>
  </header>
  <PanelDialog v-if="modal === 'region'" :title="regionTitle" @close="modal = undefined">
    <p class="muted">{{ t('Choose your in-game server region. This is separate from the time zone.', '请选择游戏内的服务器地区，显示时区与选区互相独立。') }}</p>
    <div class="option-list" @keydown="moveFocus">
      <button v-for="item in p.regions" :key="item.code" data-roam :aria-pressed="p.regionCode === item.code" :data-region="item.code" @click="pickRegion(item.code)">
        {{ p.label('region', item) }}
        <small :class="item.availability === 'available' ? 'tide' : 'muted'">{{ item.availability === 'available' ? t('Available', '已开放') : t('Unavailable', '未开放') }}</small>
        <Check v-if="p.regionCode === item.code" />
      </button>
      <p v-if="!p.regions.length" class="attention">{{ p.unavailable }}</p>
    </div>
    <a class="text-link" :href="official" target="_blank" rel="noopener noreferrer">{{ t('Official map conditions', '查看官方排期') }} ↗</a>
  </PanelDialog>
  <PanelDialog v-if="modal === 'menu'" :title="t('Menu', '菜单')" @close="modal = undefined">
    <nav class="option-list">
      <RouterLink v-for="(title, name) in p.titles" :key="name" :to="{ name, query: p.query }" @click="modal = undefined">{{ title }}</RouterLink>
      <button @click="toggleZone"><Clock3 />{{ zoneTitle }}<small>{{ p.zone === 'UTC' ? 'UTC' : t('Local', '本地') }} · {{ p.fmt.time(p.now) }}</small></button>
      <button @click="toggleLanguage"><Languages />{{ t('Language', '语言') }}<small>{{ t('简体中文', '英语 (English)') }}</small></button>
    </nav>
  </PanelDialog>
</template>

<style scoped>
.masthead { background: var(--ink); border-bottom: 1px solid #ffffff0c; }
.head-inner, .wide-nav, .preferences, .preferences button { display: flex; align-items: center; }
.head-inner { min-height: 72px; justify-content: space-between; gap: 18px; }
.wide-nav { gap: clamp(0px, .6vw, 14px); }
.wide-nav a { padding: 12px clamp(12px, 1.3vw, 22px); border: 1.5px solid transparent; border-radius: 99px; color: var(--muted); }
.wide-nav a:hover { color: var(--paper); }
.wide-nav .router-link-active { color: var(--paper); border-color: currentColor; }
.preferences { gap: 12px; min-width: 0; }
.preferences button { padding: 0; gap: 8px; font-weight: 700; }
.preferences .menu-btn { display: none; }
.preferences button:hover { color: var(--sun); }
.region-btn { font-size: 1rem; text-align: left; min-width: 0; }
.region-btn svg:first-child { color: var(--tide); }
.region-btn svg:last-child { width: 16px; }
.zone-btn { position: relative; padding-left: 20px !important; font-size: .915rem; }
.zone-btn::before { content: ''; position: absolute; left: 0; height: 22px; width: 1px; background: var(--line); }
.lang-btn { width: 44px; justify-content: center; color: var(--muted); }
@media (max-width: 1199px), (max-width: 75em) {
  .wide-nav { display: none; }
  .preferences .menu-btn { display: inline-flex; margin-right: -9px; }
  .menu-btn svg { width: 26px; height: 26px; }
}
@media (max-width: 767px) {
  .head-inner { gap: 6px; min-height: 58px; flex-wrap: wrap; }
  .preferences { gap: 8px; }
  .preferences .region-btn { gap: 4px; font-size: .94rem; }
  .region-btn svg:first-child, .preferences .zone-btn, .preferences .lang-btn { display: none; }
}
@media (max-width: 370px) {
  .preferences { gap: 1px; }
  .wordmark { font-size: 1rem; }
}
</style>
