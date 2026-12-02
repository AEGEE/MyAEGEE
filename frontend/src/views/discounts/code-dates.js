export const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

const format = new Intl.DateTimeFormat('en-GB', {
  timeZone,
  dateStyle: 'medium',
  timeStyle: 'short',
  hourCycle: 'h23'
})

export function formatCodeDate (instant) {
  return `${format.format(new Date(instant))} ${timeZone}`
}

// The datetime-local control contains wall time. Check the round trip so a time in a
// daylight saving gap cannot silently become an hour later.
export function localExpiryToUTC (value) {
  const local = new Date(value)
  if (Number.isNaN(local.getTime())) return null

  const wallTime = new Date(local.getTime() - local.getTimezoneOffset() * 60000)
  return wallTime.toISOString().slice(0, 16) === value.slice(0, 16) ? local.toISOString() : null
}
