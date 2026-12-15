import { computed, ref, watchEffect } from 'vue'
import type { Failure } from '../api/client'
import type { Name, Tier } from '../api/types'
import { displayName, type NameKind } from '../localization'
import { formatTime, type Language, type Zone } from '../time'

export const official = 'https://arcraiders.com/map-conditions'
export const repository = 'https://github.com/740297616/ARC-Pulse'
export const metaforge = 'https://metaforge.app/'

export function readPref(key: string) {
  try { return localStorage.getItem(`pulse.${key}`) ?? '' } catch { return '' }
}
export function savePref(key: string, value: string) {
  try { localStorage.setItem(`pulse.${key}`, value) } catch { /* Preferences are optional. */ }
}

export function usePreferences() {
  const saved = readPref('lang')
  const lang = ref<Language>(saved === 'en' || saved === 'zh' ? saved : navigator.language.startsWith('zh') ? 'zh' : 'en')
  const zone = ref<Zone>(readPref('zone') === 'UTC' ? 'UTC' : 'local')
  const t = (en: string, zh: string) => lang.value === 'en' ? en : zh
  const label = (kind: NameKind, item: Name) => displayName(lang.value, kind, item)
  const description = document.querySelector<HTMLMetaElement>('meta[name="description"]')
  const defaultDescription = description?.content ?? ''
  watchEffect(() => {
    if (description) description.content = t(defaultDescription, '查看 ARC Raiders 各地区的地图条件与事件排期，查询历史记录、核对数据来源并分享场次。ARC Pulse 是独立的非官方社区项目。')
    document.documentElement.lang = lang.value === 'zh' ? 'zh-CN' : 'en'
    savePref('lang', lang.value)
    savePref('zone', zone.value)
  })
  const fmt = computed(() => formatTime(lang.value, zone.value))
  const tier = (value: Tier) => ({ major: t('Major', '主要'), minor: t('Minor', '次要'), unknown: t('Unclassified', '未分类') })[value]
  const titles = computed(() => ({
    maps: t('Maps', '行动地图'), timeline: t('Schedule', '排期'), history: t('History', '历史'),
    statistics: t('Statistics', '统计'), about: t('Sources', '来源与限制'),
  }))
  function message(code?: Failure) {
    switch (code) {
      case 'REGION_UNAVAILABLE': return t('No verified data for this region. Choose another server region or check the official schedule.', '此地区暂无可核验数据。请切换服务器地区或前往官网核对。')
      case 'DATA_UNAVAILABLE': return t('No verified schedule is available. Check the official schedule or try again later.', '暂无有效排期，请前往官网核对或稍后重试。')
      case 'EVENT_NOT_FOUND': return t('Event not found in this server region.', '此服务器地区未找到该场次。')
      case 'EVENT_UNAVAILABLE': return t('This link has expired or can no longer be displayed.', '此场次链接已过期或不再可用。')
      case 'RATE_LIMITED': return t('Too many requests. Please wait before retrying.', '请求过于频繁，请稍后重试。')
      case 'CURSOR_EXPIRED': case 'INVALID_CURSOR': return t('The records changed. Reload the first page.', '记录已变化，请从第一页重新加载。')
      case 'INVALID_QUERY': return t('Invalid link or filters. Check your selection.', '链接或筛选条件无效，请检查所选内容。')
      case 'INVALID_RESPONSE': return t('Could not verify the response. Please try again.', '无法核验返回数据，请重试。')
      default: return t('Could not reach the data service. Check your connection or try again later.', '暂时无法连接数据服务，请检查网络或稍后重试。')
    }
  }
  return { lang, zone, fmt, t, label, tier, titles, message }
}
