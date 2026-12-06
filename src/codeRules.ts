export const comparisons = ['=', '!=', '>', '>=', '<', '<=', 'contains', 'is blank'] as const
export const palettes = ['background', 'surface', 'border', 'text-primary', 'text-secondary', 'accent'] as const
export const formatProperties = ['backgroundColor', 'color', 'fontSize', 'italic', 'bold', 'strike', 'underline'] as const
export type Comparison = typeof comparisons[number]
export type FormatProperty = typeof formatProperties[number]
export type Condition = { id: string; kind: 'condition'; columnId: string | null; operator: Comparison; value: string }
export type Group = { id: string; kind: 'group'; join: 'AND' | 'OR'; conditions: (Condition | Group)[] }
export type ValueInput = { kind: 'constant' | 'expression'; text: string }
export type OutputMode = 'calculated' | 'override'
export type FormatSetting = { id: string; property: FormatProperty; value: string }
export type LegacyFormat = FormatSetting & { kind: 'format'; columnId: string | null }
export type FormatGroup = { id: string; kind: 'format-group'; columnId: string | null; settings: FormatSetting[] }
export type ValueResult = { id: string; kind: 'value'; columnId: string; then: ValueInput; otherwise?: ValueInput }
export type Result = LegacyFormat | FormatGroup | ValueResult
export type CodeBlock = { id: string; condition: Group; results: Result[]; formatTarget?: string | null; name?: string; enabled?: boolean; collapsed?: boolean }
export type SheetCode = { blocks: CodeBlock[]; outputModes: Record<string, OutputMode> }

// Combine adjacent legacy styles on the same target without reordering results.
export function normalizeCode(code: SheetCode): SheetCode {
  let changed = false
  const blocks = code.blocks.map(block => {
    if (block.results.length && block.results.every(result => result.kind !== 'format')) return block
    changed = true
    const results: (FormatGroup | ValueResult)[] = []
    let pending: FormatGroup | undefined
    for (const result of block.results) {
      if (result.kind !== 'format') {
        pending = undefined
        results.push(result)
        continue
      }
      if (!pending || pending.columnId !== result.columnId) {
        pending = { id: result.id, kind: 'format-group', columnId: result.columnId, settings: [] }
        results.push(pending)
      }
      pending.settings.push({ id: result.id, property: result.property, value: result.value })
    }
    if (!results.length) results.push({ id: `${block.id}-result`, kind: 'format-group', columnId: block.formatTarget ?? null, settings: [] })
    return { ...block, results }
  })
  return changed ? { ...code, blocks } : code
}

export function evaluationResults(results: Result[]): (LegacyFormat | ValueResult)[] {
  return results.flatMap(result => result.kind === 'format-group'
    ? result.settings.map<LegacyFormat>(setting => ({ ...setting, kind: 'format', columnId: result.columnId }))
    : [result])
}

export function ruleName(block: CodeBlock, columns: { id: string; name: string }[]): string {
  if (block.name?.trim()) return block.name.trim()
  const fields = new Set<string | null>()
  function collect(group: Group) {
    for (const condition of group.conditions) {
      if (condition.kind === 'group') collect(condition)
      else fields.add(condition.columnId)
    }
  }
  collect(block.condition)
  const [onlyField] = fields
  const fieldName = fields.size > 1 ? (fields.has(null) ? 'Multiple fields' : 'Multiple columns')
    : onlyField === undefined ? 'All rows' : onlyField === null ? 'Indent level'
      : columns.find(column => column.id === onlyField)?.name ?? 'Missing column'
  const hasValue = block.results.some(result => result.kind === 'value')
  const hasDesign = block.results.some(result => result.kind === 'format' || result.kind === 'format-group')
  const prefix = hasValue ? (hasDesign ? 'MULTIPLE' : 'VALUE') : 'DESIGN'
  return `【${prefix}】 ${fieldName}`
}

export function validCode(value: unknown): value is SheetCode {
  const object = (input: unknown): input is Record<string, unknown> => Boolean(input && typeof input === 'object' && !Array.isArray(input))
  const entries = (input: unknown, check: (item: Record<string, unknown>) => boolean) => {
    const ids = new Set<string>()
    return Array.isArray(input) && input.every(item => {
      if (!object(item) || typeof item.id !== 'string' || !item.id || ids.has(item.id)) return false
      ids.add(item.id)
      return check(item)
    })
  }
  function group(input: unknown, depth = 0): boolean {
    return depth <= 20 && object(input) && typeof input.id === 'string' && input.kind === 'group' &&
      (input.join === 'AND' || input.join === 'OR') && entries(input.conditions, item => item.kind === 'group'
        ? group(item, depth + 1)
        : item.kind === 'condition' && (item.columnId === null || typeof item.columnId === 'string') &&
          comparisons.some(operator => operator === item.operator) && typeof item.value === 'string')
  }
  const inputValue = (input: unknown) => object(input) &&
    (input.kind === 'constant' || input.kind === 'expression') && typeof input.text === 'string'
  const style = (item: Record<string, unknown>) => formatProperties.some(property => property === item.property) && typeof item.value === 'string'
  const target = (item: Record<string, unknown>) => item.columnId === null || typeof item.columnId === 'string'
  return object(value) && object(value.outputModes) && Object.values(value.outputModes).every(mode => mode === 'calculated' || mode === 'override') &&
    entries(value.blocks, block => (block.name === undefined || typeof block.name === 'string') &&
      (block.enabled === undefined || typeof block.enabled === 'boolean') && (block.collapsed === undefined || typeof block.collapsed === 'boolean') &&
      (block.formatTarget === undefined || block.formatTarget === null || typeof block.formatTarget === 'string') &&
      group(block.condition) && entries(block.results, result => result.kind === 'format'
      ? target(result) && style(result)
      : result.kind === 'format-group' ? target(result) && entries(result.settings, style)
      : result.kind === 'value' && typeof result.columnId === 'string' && inputValue(result.then) &&
        (result.otherwise === undefined || inputValue(result.otherwise))))
}
