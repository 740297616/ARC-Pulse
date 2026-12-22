import type { Name } from './api/types'
import type { Language } from './time'

export type NameKind = 'map' | 'region' | 'condition' | 'source'

// Community display names only. Codes and the original source records stay intact.
const zh: Record<NameKind, Record<string, string>> = {
  map: {
    'buried-city': '掩埋废城',
    'dam-battlegrounds': '大坝战场',
    'pendola-pass': '彭多拉山口',
    'riven-tides': '裂潮镇',
    spaceport: '太空港',
    'stella-montis': '星辰山',
    'the-blue-gate': '蓝门',
  },
  region: {
    europe: '欧洲',
    'north-america': '北美洲',
    'south-america': '南美洲',
    asia: '亚洲',
    oceania: '大洋洲',
  },
  condition: {
    'arc-frigate': 'ARC“护卫者”',
    'bird-city': '鸟城',
    ceasefire: '停火',
    'close-scrutiny': '严密排查',
    'cold-snap': '寒潮',
    'electromagnetic-storm': '电磁风暴',
    harvester: '收割者',
    'hidden-bunker': '隐藏地堡',
    hurricane: '飓风',
    'husk-graveyard': '机械坟场',
    'launch-tower-loot': '发射塔上的战利品',
    'locked-gate': '上锁的大门',
    'lush-blooms': '繁花盛开',
    matriarch: '族母',
    'night-raid': '夜间奇袭',
    'prospecting-probes': '四处窥探的探测器',
    redirection: '航向重定向',
    snowblind: '雪盲',
    'uncovered-caches': '暴露的奇袭者箱',
  },
  source: { embark: 'ARC Raiders 地图条件' },
}

export function displayName(language: Language, kind: NameKind, item: Name): string {
  const terms = zh[kind]
  return language === 'zh' && Object.hasOwn(terms, item.code) ? terms[item.code]! : item.name
}
