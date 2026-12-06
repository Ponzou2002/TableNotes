import type { Row } from './data'

// A duration is stored as a decimal string containing total minutes.
export function parseDuration(input: string): string | null {
  const normalized = input.trim().replace(/[０-９]/g, digit =>
    String(digit.charCodeAt(0) - '０'.charCodeAt(0)),
  ).replaceAll('：', ':')
    .replace(/^(\d+)h\s*(\d+)m$/i, '$1:$2')
    .replace(/^(\d+)(?:m|分)$/i, '$1')
  if (!normalized) return ''

  const match = /^(\d+)(?::([0-5]?\d))?$/.exec(normalized)
  if (!match) return null

  const minutes = match[2] === undefined ? Number(match[1]) : Number(match[1]) * 60 + Number(match[2])
  return Number.isSafeInteger(minutes) ? String(minutes) : null
}

export function formatDuration(value: string): string {
  const minutes = /^\d+$/.test(value) ? value : parseDuration(value)
  if (minutes === null || minutes === '') return value
  const total = BigInt(minutes)
  const hours = total / 60n
  return hours === 0n ? `${total}m` : `${hours}h ${total % 60n}m`
}

export function sumChildDurations(rows: Row[], columnId: string): Map<string, string> {
  const children = new Map<string, Row[]>()
  for (const row of rows) {
    if (row.parentId === null) continue
    const siblings = children.get(row.parentId) ?? []
    siblings.push(row)
    children.set(row.parentId, siblings)
  }

  const totals = new Map<string, string>()
  function total(row: Row): bigint | null {
    const directChildren = children.get(row.id)
    if (!directChildren) {
      const minutes = parseDuration(row.cells[columnId] ?? '')
      return minutes ? BigInt(minutes) : null
    }
    const cached = totals.get(row.id)
    if (cached !== undefined) return cached ? BigInt(cached) : null
    let minutes: bigint | null = null
    for (const child of directChildren) {
      const duration = total(child)
      if (duration !== null) minutes = (minutes ?? 0n) + duration
    }
    totals.set(row.id, minutes?.toString() ?? '')
    return minutes
  }
  for (const row of rows) total(row)
  return totals
}
