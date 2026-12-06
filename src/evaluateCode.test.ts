import { expect, it } from 'vitest'
import { createCodeDemo } from './codeDemo'
import { cellValue } from './data'
import { evaluateCode } from './evaluateCode'
import { evaluationResults, normalizeCode } from './codeRules'

it('combines grouped conditions and styles, and uses calculated Duration in another rule', () => {
  const sheet = createCodeDemo().sheets[0]
  const first = evaluateCode(sheet, cellValue)
  expect(first.styles.get('draft')?.get('category')).toEqual({ backgroundColor: 'var(--surface)', bold: 'true', color: 'var(--accent)', underline: 'true' })
  expect(first.styles.get('draft')?.get('title')).toEqual({ backgroundColor: 'var(--surface)', bold: 'true' })
  expect(first.styles.get('review')?.get('category')).toEqual({ backgroundColor: 'var(--surface)', bold: 'true' })
  expect(first.styles.get('archive')?.get('category')).toEqual({ color: 'var(--accent)', underline: 'true' })
  expect(first.styles.get('plan')?.get('double')).toEqual({ color: '#FFBF69' })
  expect(first.values.get('review')?.get('buffer')).toBe('0')

  sheet.rows[1].parentId = null
  sheet.code!.blocks.push({ ...sheet.code!.blocks[1], id: 'later', results: [{ id: 'new-color', kind: 'format', columnId: 'category', property: 'color', value: '#FFAA00' }] })
  expect(evaluateCode(sheet, cellValue).styles.get('draft')?.get('category')).toEqual({ color: '#FFAA00', underline: 'true' })
})

it('reports syntax, arithmetic, and circular dependencies on their rule blocks', () => {
  const sheet = createCodeDemo().sheets[0]
  const code = sheet.code!
  const double = code.blocks.find(block => block.id === 'double')!.results[0]
  if (double.kind !== 'value') throw new Error('Missing demo calculation.')
  double.then.text = 'globalThis.alert(1)'
  expect([...evaluateCode(sheet, cellValue).errors.get('double') ?? []].join()).toMatch(/Use numbers/)
  double.then.text = '[minutes] / (1 - 1)'
  expect(evaluateCode(sheet, cellValue).errors.get('double')).toContain('Division by zero.')
  double.then.text = '[buffer]'
  const result = evaluateCode(sheet, cellValue)
  expect([...result.errors.get('double') ?? []].join()).toMatch(/Circular reference.*Double estimate/)
  expect([...result.errors.get('with-buffer') ?? []].join()).toMatch(/Circular reference.*With buffer/)
})

it('groups legacy results without splitting the rule or changing scopes and precedence', () => {
  const sheet = createCodeDemo().sheets[0]
  const original = sheet.code!
  const block = original.blocks[0]
  block.results.push(
    { id: 'legacy-value', kind: 'value', columnId: 'double', then: { kind: 'constant', text: '120' }, otherwise: { kind: 'constant', text: '15' } },
    { id: 'legacy-column-color', kind: 'format', columnId: 'category', property: 'backgroundColor', value: '#ABCDEF' },
    { id: 'legacy-row-color', kind: 'format', columnId: null, property: 'backgroundColor', value: '#101010' },
  )
  const before = evaluateCode(sheet, cellValue)
  const migrated = normalizeCode(original)
  expect(migrated.blocks.map(rule => rule.id)).toEqual(original.blocks.map(rule => rule.id))
  expect(evaluationResults(migrated.blocks[0].results)).toEqual(block.results)
  expect(migrated.blocks[0].results.map(result => result.kind)).toEqual(['format-group', 'value', 'format-group', 'format-group'])
  expect(normalizeCode(migrated)).toBe(migrated)
  const after = evaluateCode({ ...sheet, code: migrated }, cellValue)
  expect(after.values).toEqual(before.values)
  expect(after.styles).toEqual(before.styles)
  expect(after.modes).toEqual(before.modes)
})
