import { onUnmounted, ref, shallowRef, watch, type WatchSource } from 'vue'
import { RequestError } from '../api/client'

// An empty key disables the resource. Key changes synchronously invalidate both
// the previous view and its pending request, even when fetch ignores abort.
export function useResource<T>(key: WatchSource<string>, load: (signal: AbortSignal, previous?: T) => Promise<T>) {
  const data = shallowRef<T>()
  const error = shallowRef<RequestError>()
  const pending = ref(false)
  const retryAt = ref(0)
  let enabled = false
  let request: AbortController | undefined
  let failures = 0
  let pollAt = 0

  async function refresh(append = false) {
    if (!enabled || pending.value || retryAt.value > Date.now()) return
    const active = new AbortController()
    request = active
    pending.value = true
    error.value = undefined
    try {
      const result = await load(active.signal, append ? data.value : undefined)
      if (active.signal.aborted) return
      data.value = result
      failures = 0
    } catch (reason) {
      if (active.signal.aborted) return
      const failure = reason instanceof RequestError ? reason : new RequestError('CONNECTION')
      error.value = failure
      failures++
      // A temporary network failure may leave the last batch available, but
      // explicit unavailability, withdrawal of access or a stale link may not.
      if (!['CONNECTION', 'INTERNAL_ERROR', 'RATE_LIMITED', 'SERVICE_UNAVAILABLE'].includes(failure.code)) {
        data.value = undefined
      }
      retryAt.value = Date.now() + failure.retryAfter * 1000
    } finally {
      if (!active.signal.aborted) {
        pending.value = false
        pollAt = Date.now() + Math.min(300_000, 60_000 * 2 ** failures) + Math.random() * 4_000
      }
    }
  }

  watch(key, value => {
    request?.abort()
    enabled = Boolean(value)
    data.value = undefined
    pending.value = false
    error.value = undefined
    failures = 0
    retryAt.value = 0
    void refresh()
  }, { immediate: true, flush: 'sync' })
  onUnmounted(() => request?.abort())

  return {
    data, pending, error, retryAt, refresh,
    poll: () => { if (Date.now() >= pollAt) void refresh() },
  }
}
