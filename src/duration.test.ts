import { expect, it } from 'vitest'
import type { Row } from './data'
import { sumChildDurations } from './duration'

it('totals nested work once, including collapsed children, without using saved parent values', () => {
  const row = (id: string, parentId: string | null, duration: string): Row => ({
    id, parentId, cells: { duration }, collapsed: true,
  })
  const rows = [
    row('root', null, '600'), row('group', 'root', '400'),
    row('first', 'group', '１：３０'), row('second', 'group', '30分'),
    row('third', 'root', '30'), row('other', null, '500'),
    row('empty', null, '60'), row('blank', 'empty', ''),
  ]
  expect(sumChildDurations(rows, 'duration')).toEqual(new Map([
    ['group', '120'], ['root', '150'], ['empty', ''],
  ]))
  expect(rows[0].cells.duration).toBe('600')
})
