export function mapImage(code: string) {
  return `/images/maps/${code}.svg`
}

const iconNames = new Map([
  ['arc-frigate', 'ARC_Frigate'],
  ['beachcombing', 'Beachcombing'],
  ['bird-city', 'BirdCity'],
  ['ceasefire', 'Ceasefire'],
  ['close-scrutiny', 'CloseScrutiny'],
  ['cold-snap', 'ColdSnap'],
  ['electromagnetic-storm', 'ElectromagneticStorm'],
  ['harvester', 'ARC_Harvester'],
  ['hidden-bunker', 'HiddenBunker'],
  ['hurricane', 'Hurricane'],
  ['husk-graveyard', 'HuskGraveyard'],
  ['launch-tower-loot', 'LaunchTowerLoot'],
  ['locked-gate', 'LockedGate'],
  ['matriarch', 'ARC_Matriarch'],
  ['prospecting-probes', 'ProspectingProbes'],
  ['redirection', 'Redirection'],
  ['snowblind', 'Snowblind'],
  ['uncovered-caches', 'UncoveredCaches'],
  ['night-raid', 'NightRaid'],
])

export function eventIcon(code: string) {
  const name = iconNames.get(code)
  return name && `/images/events/480px-Icon_${name}.png.webp`
}
