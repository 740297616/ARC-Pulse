export const HOUR = 3_600_000
export const DAY = 24 * HOUR
export type Zone = 'local' | 'UTC'
export type Language = 'en' | 'zh'
type Stamp = string | number
const pad = (value: number) => String(value).padStart(2, '0')

export function countdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(seconds / 3600)
  return `${hours ? `${pad(hours)}:` : ''}${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`
}

// Date inputs represent calendar days in the selected display zone. Advancing
// a local day with setDate (not +24h) preserves the boundary across DST.
export function bounds(from: string, through: string, zone: Zone, now: number) {
  if (!from || !through || from > through) return null
  const suffix = zone === 'UTC' ? 'Z' : ''
  const start = new Date(`${from}T00:00:00${suffix}`)
  const end = new Date(`${through}T00:00:00${suffix}`)
  if (zone === 'UTC') end.setUTCDate(end.getUTCDate() + 1)
  else end.setDate(end.getDate() + 1)
  const to = Math.min(+end, now)
  if (!Number.isFinite(+start) || !Number.isFinite(to) || to <= +start || to - +start > 31 * DAY) return null
  return { from: start.toISOString(), to: new Date(to).toISOString() }
}

export function dateInput(value: Stamp, zone: Zone, days = 0) {
  const date = new Date(value)
  if (zone === 'UTC') date.setUTCDate(date.getUTCDate() + days)
  else {
    date.setDate(date.getDate() + days)
    return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`
  }
  return date.toISOString().slice(0, 10)
}

export function formatTime(language: Language, zone: Zone) {
  const locale = language === 'en' ? 'en-GB' : 'zh-CN'
  const timeZone = zone === 'UTC' ? zone : undefined
  const short = new Intl.DateTimeFormat(locale, { timeZone, day: '2-digit', month: 'short' })
  const long = new Intl.DateTimeFormat(locale, { timeZone, day: '2-digit', month: 'short', year: 'numeric' })
  const date = (value: Stamp, year = true) => (year ? long : short).format(new Date(value))
  const offset = (value: Stamp) => {
    const minutes = zone === 'UTC' ? 0 : -new Date(value).getTimezoneOffset()
    if (!minutes) return 'UTC'
    return `UTC${minutes > 0 ? '+' : '−'}${Math.floor(Math.abs(minutes) / 60)}${minutes % 60 ? `:${pad(Math.abs(minutes) % 60)}` : ''}`
  }
  const time = (value: Stamp, seconds = false, withZone = false) => {
    const d = new Date(value)
    const utc = zone === 'UTC'
    const h = utc ? d.getUTCHours() : d.getHours()
    const m = utc ? d.getUTCMinutes() : d.getMinutes()
    const s = utc ? d.getUTCSeconds() : d.getSeconds()
    // Include offsets for both occurrences of a repeated local hour.
    const fold = !utc && new Date(+d - HOUR).getTimezoneOffset() !== new Date(+d + HOUR).getTimezoneOffset()
    return `${pad(h)}:${pad(m)}${seconds ? `:${pad(s)}` : ''}${withZone || fold ? ` ${offset(value)}` : ''}`
  }
  const stamp = (value: Stamp, seconds = false) => `${date(value)} · ${time(value, seconds, true)}`
  const relative = (value: Stamp, reference: Stamp) =>
    `${date(value) !== date(reference) ? `${date(value, false)} ` : ''}${time(value)}`
  const interval = (start: Stamp, end: Stamp, reference: Stamp) => `${relative(start, reference)} – ${relative(end, start)}`
  return { date, time, offset, stamp, interval, relative }
}
