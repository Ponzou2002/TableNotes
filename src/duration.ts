// A duration is stored as a decimal string containing total minutes.
export function parseDuration(input: string): string | null {
  const normalized = input.trim().replace(/[０-９]/g, digit =>
    String(digit.charCodeAt(0) - '０'.charCodeAt(0)),
  ).replaceAll('：', ':')
    .replace(/^(\d+)h\s*(\d+)m$/i, '$1:$2')
    .replace(/^(\d+)m$/i, '$1')
  if (!normalized) return ''

  const match = /^(\d+)(?::([0-5]?\d))?$/.exec(normalized)
  if (!match) return null

  const minutes = match[2] === undefined ? Number(match[1]) : Number(match[1]) * 60 + Number(match[2])
  return Number.isSafeInteger(minutes) ? String(minutes) : null
}

export function formatDuration(value: string): string {
  const minutes = parseDuration(value)
  if (minutes === null || minutes === '') return value
  const total = Number(minutes)
  const hours = Math.floor(total / 60)
  return hours === 0 ? `${total}m` : `${hours}h ${total % 60}m`
}
