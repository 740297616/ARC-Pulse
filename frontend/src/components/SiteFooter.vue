<script setup lang="ts">
import { ExternalLink, Github } from 'lucide-vue-next'
import { usePulse } from '../composables/pulse'
import { repository, official, metaforge } from '../composables/preferences'

const p = usePulse()
const { t } = p
</script>

<template>
  <footer>
    <div class="shell">
      <div class="foot-top">
        <div>
          <div class="wordmark"><img :src="'/pulse.svg'" alt="" />ARC PULSE <span class="mono version">v0.1.0</span></div>
          <div class="tagline">{{ t('Track Every World Event.', '追踪全球每一场地图事件') }}</div>
        </div>
        <div class="credits">
          <div>
            {{ t('Data attribution', '数据署名') }}
            <a :href="metaforge" target="_blank" rel="noopener noreferrer">MetaForge <ExternalLink /></a>
          </div>
          <div>{{ t('Last successful collection', '最后成功采集') }} · <time v-if="p.catalog.data?.last_success_at" :datetime="p.catalog.data.last_success_at">{{ p.fmt.stamp(p.catalog.data.last_success_at, true) }}</time><span v-else>{{ t('No record', '暂无记录') }}</span></div>
        </div>
        <div class="foot-links">
          <a :href="official" target="_blank" rel="noopener noreferrer">{{ t('Official schedule', '官方排期') }} <ExternalLink /></a>
          <a :href="repository" target="_blank" rel="noopener noreferrer"><Github /> GitHub</a>
        </div>
      </div>
      <div class="disclaimers">
        <p lang="en">ARC Pulse is an independent, unofficial fan-made project. Not affiliated with or endorsed by Embark Studios.<span v-if="p.lang === 'en'"> We have no partnership with Embark Studios and no affiliation, partnership or endorsement from Nexon. ARC Raiders and all related trademarks, game content and intellectual property belong to their respective owners. Data from public online sources is for reference only and may be delayed or inaccurate. Please check in-game.</span></p>
        <p lang="zh-CN">ARC Pulse 是独立的非官方社区项目，与 Embark Studios 或 Nexon 无隶属、合作或认可关系。ARC Raiders 及相关商标、游戏内容和知识产权归各自权利人所有。数据来自公开网络，仅供参考，可能存在延迟或误差，请以游戏内实际信息为准。</p>
      </div>
    </div>
  </footer>
</template>

<style scoped>
footer { border-top: 1px solid var(--line); color: var(--muted); background: #090f1b; font-size: .855rem; }
.foot-top, .foot-links, a { display: flex; align-items: center; }
.foot-top { padding-block: 26px; justify-content: space-between; gap: 18px 36px; flex-wrap: wrap; }
.wordmark { font-size: 1rem; }
.wordmark img { width: 26px; height: 26px; }
.version { color: var(--muted); font-weight: 400; font-size: .78rem; }
.tagline { margin-top: 5px; }
.foot-links { gap: 24px; flex-wrap: wrap; }
a { min-height: 44px; gap: 6px; font-weight: 700; color: var(--paper); }
a svg { width: 16px; }
.credits a { display: inline-flex; min-height: 0; margin-left: 6px; color: var(--tide); }
.credits > div + div { margin-top: 5px; }
a:hover { text-decoration: underline; }
.disclaimers { display: grid; grid-template-columns: 1.35fr 1fr; padding-block: 21px calc(28px + env(safe-area-inset-bottom)); gap: 12px 42px; border-top: 1px solid #293548; font-size: .8rem; line-height: 1.65; }
.disclaimers:lang(zh) p[lang="zh-CN"] { order: -1; }
@media (max-width: 767px) {
  .foot-top { display: grid; padding-block: 21px 10px; gap: 14px; }
  .disclaimers { grid-template-columns: 1fr; padding-top: 16px; }
}
</style>
