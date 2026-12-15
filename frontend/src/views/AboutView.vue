<script setup lang="ts">
import { ExternalLink } from 'lucide-vue-next'
import { usePulse } from '../composables/pulse'
import { metaforge, official, repository } from '../composables/preferences'
import SourceStrip from '../components/SourceStrip.vue'

const p = usePulse()
const { t } = p
</script>

<template>
  <article class="page shell">
    <div class="page-heading">
      <div><p class="eyebrow kicker">ARC Pulse / {{ t('Data guide', '数据说明') }}</p><h1>{{ t('Sources & limits', '来源与限制') }}</h1></div>
      <a class="pill" :href="`${repository}/issues`" rel="noopener noreferrer" target="_blank">{{ t('Report an issue', '报告问题') }} <ExternalLink /></a>
    </div>
    <div class="about-layout">
      <div class="guide">
        <section>
          <h2>{{ t('Published schedules, not live matches', '公开排期并非对局实况') }}</h2>
          <p>{{ t('ARC Pulse is an independent community tool for ARC Raiders map conditions. It does not monitor game servers or predict rotations. The map scenes are decorative illustrations, not accurate terrain.', 'ARC Pulse 是用于查询 ARC Raiders 地图条件的独立社区工具。本站不监控游戏服务器，也不预测轮换。地图场景是装饰性插画，非真实地形。') }}</p>
          <p v-if="p.lang === 'zh'">地图和条件名称参考社区译名，其中“繁花盛开”为本站暂译。新条目在译名确认前保留原名。切换到英文可核对原名。</p>
          <div class="links"><a class="text-link" :href="official" target="_blank" rel="noopener noreferrer">ARC Raiders · {{ t('Map Conditions', '地图条件') }} ↗</a><a class="text-link" :href="metaforge" target="_blank" rel="noopener noreferrer">MetaForge ↗</a></div>
        </section>
        <section>
          <h2>{{ t('Reading the clock', '如何理解时间') }}</h2>
          <p>{{ t('Select your in-game server region separately from local time or UTC. “Checked” is our last verification, not the time a publisher changed its schedule. The timer counts down to the advertised boundary. At the end of an interval that condition is no longer counted as active.', '服务器地区决定展示哪份排期，显示时区可以选本地时间或 UTC。“最近核验”指本站上次核对排期的时间。倒计时以公布的开始和结束时间为准，到达结束时间后，该场次即从进行中移除。') }}</p>
          <p>{{ t('When verification lapses we stop timers and show the last published times only until retention ends. Partial coverage may omit conditions. A gap does not guarantee an empty map. Check the source or game before departure.', '数据过期后，倒计时会停止，原定时间会保留至展示期限结束。覆盖不全可能遗漏排期，空白不代表地图无活动。出发前请核对来源或游戏内信息。') }}</p>
        </section>
        <section>
          <h2>{{ t('History and statistics', '历史与统计') }}</h2>
          <p>{{ t('History contains only observed publications. An advance notice does not prove a condition started. Statistics use verified occurrences counted by scheduled start, not the number of collection attempts. Compare rates only when coverage is sufficient.', '历史页只收录本站观测到的排期。提前预告无法证明活动实际开启。统计页按计划开始时间计数，同一场次多次采集只计一次。数据覆盖不足时请谨慎比较频率。') }}</p>
        </section>
      </div>
      <section class="regions">
        <h2>{{ t('Server regions', '服务器地区') }}</h2>
        <p>{{ t('Enabled does not guarantee current coverage. Select a region to view its schedule.', '已开放不代表当前有数据，选择地区查看排期。') }}</p>
        <div v-for="item in p.regions" :key="item.code" class="region">
          <RouterLink :to="{ name: 'maps', query: {region:item.code} }">{{ p.label('region', item) }} →</RouterLink>
          <span :class="item.availability === 'available' ? 'tide' : 'muted'">{{ item.availability === 'available' ? t('Available', '已开放') : t('Unavailable', '未开放') }}</span>
          <small class="muted">{{ t('Last collection', '上次成功采集') }} · {{ item.last_success_at ? p.fmt.stamp(item.last_success_at) : t('No record', '暂无记录') }}</small>
        </div>
        <p v-if="!p.regions.length" class="attention">{{ p.busy ? t('Loading…', '载入中…') : p.unavailable }}</p>
      </section>
    </div>
    <SourceStrip />
  </article>
</template>

<style scoped>
.about-layout { display: grid; grid-template-columns: 1.6fr 1fr; align-items: start; gap: 38px clamp(20px, 8vw, 160px); }
.guide { display: grid; gap: 32px; }
section p { margin-top: 10px; line-height: 1.7; color: var(--muted); }
.links { display: flex; flex-wrap: wrap; gap: 10px 22px; margin-top: 15px; }
.regions { padding: clamp(18px, 2vw, 32px); border-radius: 12px; background: var(--panel); }
.region { padding-block: 12px; border-bottom: 1px solid var(--line); display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 2px 14px; }
.region a { font-weight: 700; min-height: 44px; display: flex; align-items: center; }
.region a:hover { color: var(--sun); }
.region small { width: 100%; }
@media (max-width: 850px) { .about-layout { grid-template-columns: 1fr; } }
</style>
