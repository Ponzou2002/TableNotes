import { describe, expect, it } from 'vitest'
import { changeIndent, deleteRows, visibleRows } from './hierarchy'
import { createSheet, type Row } from './data'

const row = (id: string, parentId: string | null = null, collapsed = false): Row => ({ id, parentId, collapsed, cells: { title: id, status: '未着手' } })
const view = (rows: Row[], query = '', filter = '', sort: '' | 'asc' | 'desc' = '') => {
  const sheet = createSheet('test')
  sheet.columns.push({ id: 'status', name: 'ステータス', type: 'status' })
  return visibleRows({ ...sheet, rows }, query, filter, sort)
}

describe('row hierarchy', () => {
  it('indents under the preceding sibling and expands the new parent', () => {
    const rows = [row('a', null, true), row('a1', 'a'), row('b'), row('b1', 'b')]
    const result = changeIndent(rows, 'b', 'in')
    expect(result.map(r => [r.id, r.parentId])).toEqual([['a', null], ['a1', 'a'], ['b', 'a'], ['b1', 'b']])
    expect(result[0].collapsed).toBe(false)
    expect(rows[2].parentId).toBeNull()
  })
  it('outdents the entire subtree after the previous parent subtree', () => {
    const result = changeIndent([row('a'), row('b', 'a'), row('b1', 'b'), row('c', 'a'), row('d')], 'b', 'out')
    expect(result.map(r => [r.id, r.parentId])).toEqual([['a', null], ['c', 'a'], ['b', null], ['b1', 'b'], ['d', null]])
  })
  it('does not indent the first sibling or outdent a root', () => {
    const rows = [row('a'), row('b', 'a')]
    expect(changeIndent(rows, 'b', 'in')).toEqual(rows)
    expect(changeIndent(rows, 'a', 'out')).toEqual(rows)
  })
  it('hides descendants and preserves nested collapsed states when reopening', () => {
    const rows = [row('a', null, true), row('b', 'a', true), row('c', 'b'), row('d')]
    expect(view(rows).map(v => v.row.id)).toEqual(['a', 'd'])
    rows[0].collapsed = false
    expect(view(rows).map(v => [v.row.id, v.depth, v.hasChildren])).toEqual([['a', 0, true], ['b', 1, true], ['d', 0, false]])
  })
  it('search reveals matching descendants and their ancestors without changing collapse state', () => {
    const rows = [row('a', null, true), row('b', 'a'), row('match', 'b'), row('other', 'a')]
    expect(view(rows, 'match').map(v => v.row.id)).toEqual(['a', 'b', 'match'])
    expect(rows[0].collapsed).toBe(true)
  })
  it('filters with ancestor context and sorts only within siblings', () => {
    const rows = [row('z'), row('b', 'z'), row('a', 'z'), row('c')]
    rows[1].cells.status = '完了'
    expect(view(rows, '', '完了').map(v => v.row.id)).toEqual(['z', 'b'])
    expect(view(rows, '', '', 'asc').map(v => v.row.id)).toEqual(['c', 'z', 'a', 'b'])
  })
  it('promotes surviving descendants when their parents are deleted', () => {
    const rows = [row('a'), row('b', 'a'), row('c', 'b'), row('d', 'c')]
    expect(deleteRows(rows, new Set(['a', 'b'])).map(r => [r.id, r.parentId])).toEqual([['c', null], ['d', 'c']])
  })
})
