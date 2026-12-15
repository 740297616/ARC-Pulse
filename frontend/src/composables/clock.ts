import { onUnmounted, ref } from 'vue'

export function useClock() {
  const now = ref(Date.now())
  const synced = ref(false)
  let baseline: number | undefined
  let system = Date.now() - performance.now()
  let lastSample = -1

  function calibrate(iso: string, started: number, catalog: boolean) {
    const received = performance.now()
    // A cached catalog must never supersede a fresh reading.
    if (started < lastSample || (catalog && baseline !== undefined)) return
    const rtt = received - started
    if (!catalog && rtt > 5000 && synced.value) return
    baseline = Date.parse(iso) + rtt / 2 - received
    now.value = baseline + received
    synced.value = !catalog && rtt <= 5000
    system = Date.now() - received
    lastSample = started
  }

  function run(tick: (force: boolean) => void) {
    function advance(force = false) {
      if (document.hidden) return
      const mono = performance.now()
      const drift = Date.now() - mono - system
      if (Math.abs(drift) > 3000) {
        force = true
        if (baseline !== undefined) baseline += Math.max(0, drift)
        system += drift
      }
      if (force) synced.value = false
      now.value = baseline === undefined ? Date.now() : baseline + mono
      tick(force)
    }
    const resync = () => advance(true)
    const timer = window.setInterval(advance, 1000)
    document.addEventListener('visibilitychange', resync)
    window.addEventListener('online', resync)
    onUnmounted(() => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', resync)
      window.removeEventListener('online', resync)
    })
  }
  return { now, synced, calibrate, run }
}
