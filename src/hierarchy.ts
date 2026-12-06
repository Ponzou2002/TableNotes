import { cellValue, type Row, type Sheet } from './data'

export function childrenOf(rows: Row[], parentId: string | null) {
  return rows.filter(r => r.parentId === parentId)
}
export function descendantIds(rows: Row[], id: string): Set<string> {
  const ids = new Set<string>()
  const visit = (parent: string) => { for (const row of childrenOf(rows, parent)) { ids.add(row.id); visit(row.id) } }
  visit(id)
  return ids
}
export function previousSibling(rows: Row[], id: string) {
  const row = rows.find(r => r.id === id)
  if (!row) return undefined
  const siblings = childrenOf(rows, row.parentId)
  return siblings[siblings.findIndex(r => r.id === id) - 1]
}
export function moveSibling(rows: Row[], sourceId: string, targetId: string, after: boolean): Row[] {
  const source = rows.find(row => row.id === sourceId)
  const target = rows.find(row => row.id === targetId)
  if (!source || !target || source === target || source.parentId !== target.parentId) return rows

  const sourceTree = descendantIds(rows, sourceId)
  sourceTree.add(sourceId)
  const block = rows.filter(row => sourceTree.has(row.id))
  const remaining = rows.filter(row => !sourceTree.has(row.id))
  let index = remaining.findIndex(row => row.id === targetId)
  if (after) {
    const targetTree = descendantIds(remaining, targetId)
    index = remaining.reduce((last, row, i) => targetTree.has(row.id) ? Math.max(last, i) : last, index) + 1
  }
  remaining.splice(index, 0, ...block)
  return remaining
}
export function changeIndent(rows: Row[], id: string, direction: 'in' | 'out'): Row[] {
  const row = rows.find(r => r.id === id)
  if (!row) return rows
  const target = direction === 'in' ? previousSibling(rows, id) : rows.find(r => r.id === row.parentId)
  if (!target) return rows
  const subtree = descendantIds(rows, id); subtree.add(id)
  const block = rows.filter(r => subtree.has(r.id)).map(r => r.id === id ? { ...r, parentId: direction === 'in' ? target.id : target.parentId } : r)
  const remaining = rows.filter(r => !subtree.has(r.id))
  const targetTree = descendantIds(remaining, target.id); targetTree.add(target.id)
  const insertAt = remaining.reduce((last, r, i) => targetTree.has(r.id) ? i + 1 : last, 0)
  remaining.splice(insertAt, 0, ...block)
  return remaining.map(r => direction === 'in' && r.id === target.id ? { ...r, collapsed: false } : r)
}
// Deleting a parent preserves its children, promoting them to its former level.
export function deleteRows(rows: Row[], ids: Set<string>): Row[] {
  const byId = new Map(rows.map(r => [r.id, r]))
  return rows.filter(r => !ids.has(r.id)).map(r => {
    let parentId = r.parentId
    while (parentId && ids.has(parentId)) parentId = byId.get(parentId)?.parentId ?? null
    return { ...r, parentId }
  })
}
export type OutlineRow = { row: Row; depth: number; hasChildren: boolean }
export function visibleRows(sheet: Sheet, query: string, status: string, sort: '' | 'asc' | 'desc'): OutlineRow[] {
  const byId = new Map(sheet.rows.map(r => [r.id, r]))
  const statusColumn = sheet.columns.find(c => c.type === 'status')
  const mainColumn = sheet.columns.find(c => c.id === sheet.mainColumnId)
  const needle = query.toLowerCase()
  const searching = Boolean(query || status)
  const included = new Set<string>()
  for (const r of sheet.rows) {
    if ((!query || sheet.columns.some(c => cellValue(r, c).toLowerCase().includes(needle))) && (!status || !statusColumn || r.cells[statusColumn.id] === status)) {
      let current: Row | undefined = r
      while (current && !included.has(current.id)) { included.add(current.id); current = current.parentId ? byId.get(current.parentId) : undefined }
    }
  }
  const result: OutlineRow[] = []
  const visit = (parentId: string | null, depth: number) => {
    const siblings = childrenOf(sheet.rows, parentId)
    if (sort && mainColumn) siblings.sort((a, b) => cellValue(a, mainColumn).localeCompare(cellValue(b, mainColumn), 'ja') * (sort === 'asc' ? 1 : -1))
    for (const row of siblings) {
      if (!included.has(row.id)) continue
      const hasChildren = sheet.rows.some(r => r.parentId === row.id)
      result.push({ row, depth, hasChildren })
      if (searching || !row.collapsed) visit(row.id, depth + 1)
    }
  }
  visit(null, 0)
  return result
}
