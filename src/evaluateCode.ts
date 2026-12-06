import { compileExpression } from './codeExpression'
import { evaluationResults, palettes, type FormatProperty, type Group, type OutputMode, type LegacyFormat, type ValueInput } from './codeRules'
import type { Column, Sheet } from './data'
import { parseDuration } from './duration'

type Format = Partial<Record<FormatProperty, string>>
type Styles = Map<string, Format>
type Formula = { read(get: (id: string) => string): string | number | null; references: Set<string> }
type Assignment = { blockId: string; condition: Group; then: Formula; otherwise?: Formula }

export function formatSetting(property: FormatProperty, value: string): string {
  if (property === 'backgroundColor' || property === 'color') {
    if (palettes.some(item => item === value)) return `var(--${value})`
    if (/^#[0-9a-f]{6}$/i.test(value)) return value
    throw new Error('Choose a palette color or enter a six-digit RGB color.')
  }
  if (property === 'fontSize') {
    if (/^\d+$/.test(value) && Number(value) >= 6 && Number(value) <= 72) return `${Number(value)}px`
    throw new Error('Font size must be between 6 and 72 px.')
  }
  if (value === 'true' || value === 'false') return value
  throw new Error('Choose On or Off for this format.')
}

const numeric = (value: string) => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim()) && Number.isFinite(Number(value)) ? Number(value) : null
const sameRowNumber = (value: string, column: Column) => {
  if (column.type !== 'duration') return numeric(value)
  const minutes = parseDuration(value)
  return minutes ? Number(minutes) : null
}
export const supportsOutput = (column: Column) => column.type !== 'thread'

export function evaluateCode(sheet: Sheet, baseValue: (row: Sheet['rows'][number], column: Column) => string) {
  const columns = new Map(sheet.columns.map(column => [column.id, column]))
  const values = new Map<string, Map<string, string>>()
  const styles = new Map<string, Styles>()
  const modes = new Map<string, OutputMode>()
  const errors = new Map<string, Set<string>>()
  const blocks = sheet.code?.blocks.filter(block => block.enabled !== false) ?? []
  if (!blocks.length) return { values, styles, modes, errors }

  const report = (blockId: string, error: unknown) => {
    const messages = errors.get(blockId) ?? new Set<string>()
    messages.add(error instanceof Error ? error.message : String(error))
    errors.set(blockId, messages)
  }
  function columnFor(id: string): Column {
    const column = columns.get(id)
    if (!column) throw new Error('A referenced column is missing. Select a column.')
    return column
  }
  function formula(input: ValueInput): Formula {
    if (input.kind === 'constant') return { read: () => input.text, references: new Set() }
    const { evaluate, references } = compileExpression(input.text)
    for (const id of references) columnFor(id)
    return { references, read: get => evaluate(id => sameRowNumber(get(id), columnFor(id))) }
  }
  function conditionColumns(group: Group, references = new Set<string>()): Set<string> {
    for (const condition of group.conditions) {
      if (condition.kind === 'group') conditionColumns(condition, references)
      else if (condition.columnId !== null) {
        columnFor(condition.columnId)
        references.add(condition.columnId)
      }
    }
    return references
  }
  function matches(group: Group, get: (id: string) => string, depth: number): boolean {
    if (!group.conditions.length) return true
    const compare = (condition: Group['conditions'][number]): boolean => {
      if (condition.kind === 'group') return matches(condition, get, depth)
      const column = condition.columnId === null ? undefined : columnFor(condition.columnId)
      const actual = column ? get(column.id) : String(depth)
      const expected = condition.value
      if (condition.operator === 'is blank') return actual === ''
      if (condition.operator === 'contains') return actual.includes(expected)
      const a = column ? sameRowNumber(actual, column) : depth
      const b = column ? sameRowNumber(expected, column) : numeric(expected)
      const equal = a !== null && b !== null ? a === b : actual === expected
      if (condition.operator === '=') return equal
      if (condition.operator === '!=') return !equal
      if (a === null || b === null) return false
      switch (condition.operator) {
        case '>': return a > b
        case '>=': return a >= b
        case '<': return a < b
        case '<=': return a <= b
      }
    }
    return group.join === 'AND' ? group.conditions.every(compare) : group.conditions.some(compare)
  }

  const assignments = new Map<string, Assignment[]>()
  const dependencies = new Map<string, Set<string>>()
  const formatting: { condition: Group; result: LegacyFormat; value: string }[] = []
  for (const block of blocks) {
    let conditionRefs: Set<string> | undefined
    try { conditionRefs = conditionColumns(block.condition) } catch (error) { report(block.id, error) }
    for (const result of evaluationResults(block.results)) {
      try {
        if (result.kind === 'format') {
          if (result.columnId !== null) columnFor(result.columnId)
          const value = formatSetting(result.property, result.value)
          if (conditionRefs) formatting.push({ condition: block.condition, result, value })
          continue
        }
        if (!result.columnId) throw new Error('Choose an output column.')
        const column = columnFor(result.columnId)
        if (!supportsOutput(column)) throw new Error('Choose an editable output column.')
        modes.set(column.id, sheet.code?.outputModes[column.id] === 'override' ? 'override' : 'calculated')
        const then = formula(result.then)
        const otherwise = result.otherwise && formula(result.otherwise)
        if (!conditionRefs) continue
        const list = assignments.get(column.id) ?? []
        list.push({ blockId: block.id, condition: block.condition, then, otherwise })
        assignments.set(column.id, list)
        const refs = dependencies.get(column.id) ?? new Set<string>()
        for (const id of [...conditionRefs, ...then.references, ...(otherwise?.references ?? [])]) refs.add(id)
        dependencies.set(column.id, refs)
      } catch (error) { report(block.id, error) }
    }
  }

  const cyclic = new Set<string>()
  for (const id of assignments.keys()) {
    const visited = new Set<string>()
    const pending = [...(dependencies.get(id) ?? [])]
    while (pending.length) {
      const next = pending.pop()!
      if (next === id) { cyclic.add(id); break }
      if (visited.has(next)) continue
      visited.add(next)
      for (const ref of dependencies.get(next) ?? []) pending.push(ref)
    }
  }
  for (const id of cyclic) for (const assignment of assignments.get(id) ?? []) {
    report(assignment.blockId, `Circular reference involving ${columnFor(id).name}.`)
  }

  const rows = new Map(sheet.rows.map(row => [row.id, row]))
  for (const row of sheet.rows) {
    let depth = 0
    let parent = row.parentId
    while (parent !== null) { depth++; parent = rows.get(parent)?.parentId ?? null }
    const outputs = new Map<string, string>()
    function get(id: string): string {
      const column = columnFor(id)
      const mode = modes.get(id)
      if (!mode) return baseValue(row, column)
      const saved = row.cells[id] ?? ''
      if (mode === 'override' && saved !== '') return saved
      const cached = outputs.get(id)
      if (cached !== undefined) return cached
      let result = ''
      if (!cyclic.has(id)) for (const assignment of assignments.get(id) ?? []) {
        const input = matches(assignment.condition, get, depth) ? assignment.then : assignment.otherwise
        if (!input) continue
        try {
          const value = input.read(get)
          if (column.type === 'duration' && value !== null) {
            const minutes = parseDuration(String(value))
            if (minutes === null) throw new Error('Duration results must be whole, nonnegative minutes.')
            result = minutes
          } else result = value === null ? '' : String(value)
        } catch (error) { report(assignment.blockId, error); result = '' }
      }
      outputs.set(id, result)
      return result
    }
    for (const id of modes.keys()) outputs.set(id, get(id))
    values.set(row.id, outputs)
    const formatted: Styles = new Map()
    for (const { condition, result, value } of formatting) if (matches(condition, get, depth)) {
      for (const id of result.columnId === null ? columns.keys() : [result.columnId]) {
        const previous = formatted.get(id) ?? {}
        previous[result.property] = value
        formatted.set(id, previous)
      }
    }
    styles.set(row.id, formatted)
  }
  return { values, styles, modes, errors }
}
