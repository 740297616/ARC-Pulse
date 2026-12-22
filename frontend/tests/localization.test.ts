import { describe, expect, it } from 'vitest'
import { displayName, type NameKind } from '../src/localization'

const codes = {
  map: ['buried-city', 'dam-battlegrounds', 'pendola-pass', 'riven-tides', 'spaceport', 'stella-montis', 'the-blue-gate'],
  region: ['europe', 'north-america', 'south-america', 'asia', 'oceania'],
  condition: [
    'arc-frigate', 'bird-city', 'ceasefire', 'close-scrutiny', 'cold-snap', 'electromagnetic-storm', 'harvester',
    'hidden-bunker', 'hurricane', 'husk-graveyard', 'launch-tower-loot', 'locked-gate', 'lush-blooms', 'matriarch',
    'night-raid', 'prospecting-probes', 'redirection', 'snowblind', 'uncovered-caches',
  ],
  source: ['embark'],
}

describe('localized display names', () => {
  it.each(Object.keys(codes) as NameKind[])('covers known %s codes and leaves source records alone', kind => {
    for (const code of codes[kind]) {
      const record = Object.freeze({ code, name: 'Upstream label' })
      expect(displayName('zh', kind, record), code).toMatch(/\p{Script=Han}/u)
      expect(displayName('en', kind, record)).toBe(record.name)
    }
  })

  it('displays Husk Graveyard as 机械坟场 in Chinese', () => {
    const condition = { code: 'husk-graveyard', name: 'Husk Graveyard' }
    expect(displayName('zh', 'condition', condition)).toBe('机械坟场')
    expect(displayName('en', 'condition', condition)).toBe('Husk Graveyard')
  })

  it('keeps unknown codes, brands and different namespaces distinct', () => {
    for (const code of ['future-condition', 'constructor', 'spaceport']) {
      expect(displayName('zh', 'condition', { code, name: 'Original' })).toBe('Original')
    }
    expect(displayName('zh', 'source', { code: 'metaforge', name: 'MetaForge' })).toBe('MetaForge')
    expect(displayName('zh', 'source', { code: 'unknown', name: 'Other source' })).toBe('Other source')
  })
})
