import type { Workspace } from './data.ts'
function valid(value: unknown): value is Workspace {
  if (!value || typeof value !== 'object') return false
  const w = value as Workspace
  return w.version === 1 && Array.isArray(w.sheets) && w.sheets.length > 0 && w.sheets.every(s => typeof s.id === 'string' && typeof s.name === 'string' && typeof s.description === 'string' && typeof s.icon === 'string' && Array.isArray(s.columns) && s.columns.length > 0 && s.columns.every(c => typeof c.id === 'string' && typeof c.name === 'string' && ['text', 'status', 'date'].includes(c.type) && (c.width === undefined || (typeof c.width === 'number' && Number.isFinite(c.width) && c.width >= 80))) && Array.isArray(s.rows) && s.rows.every(r => typeof r.id === 'string' && r.cells && typeof r.cells === 'object' && Object.values(r.cells).every(v => typeof v === 'string')))
}
export function parseWorkspace(parsed: unknown): Workspace {
  if (!valid(parsed)) throw new Error('保存データの形式を読み取れませんでした。')
  // Older workspaces have neither a main-column marker nor hierarchy fields.
  for (const sheet of parsed.sheets) {
    sheet.mainColumnId ??= sheet.columns[0].id
    if (!sheet.columns.some(c => c.id === sheet.mainColumnId && c.type === 'text')) throw new Error('メイン列が不正です。')
    const byId = new Map(sheet.rows.map(r => [r.id, r]))
    if (byId.size !== sheet.rows.length) throw new Error('行IDが重複しています。')
    for (const row of sheet.rows) {
      row.parentId ??= null
      row.collapsed ??= false
      if (typeof row.collapsed !== 'boolean' || (row.parentId !== null && typeof row.parentId !== 'string')) throw new Error('階層データが不正です。')
    }
    for (const row of sheet.rows) {
      const visited = new Set([row.id])
      let parentId = row.parentId
      while (parentId !== null) {
        const parent = byId.get(parentId)
        if (!parent || visited.has(parentId)) throw new Error('親子関係が不正です。')
        visited.add(parentId)
        parentId = parent.parentId
      }
    }
  }
  return parsed
}
