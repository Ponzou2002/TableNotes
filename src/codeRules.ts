export const comparisons = ['=', '!=', '>', '>=', '<', '<=', 'contains', 'is blank'] as const
export const palettes = ['background', 'surface', 'border', 'text-primary', 'text-secondary', 'accent'] as const
export const formatProperties = ['backgroundColor', 'color', 'fontSize', 'italic', 'bold', 'strike', 'underline'] as const
export type Comparison = typeof comparisons[number]
export type FormatProperty = typeof formatProperties[number]
export type Condition = { id: string; kind: 'condition'; columnId: string | null; operator: Comparison; value: string }
export type Group = { id: string; kind: 'group'; join: 'AND' | 'OR'; conditions: (Condition | Group)[] }
export type ValueInput = { kind: 'constant' | 'expression'; text: string }
export type OutputMode = 'calculated' | 'override'
export type Result =
  | { id: string; kind: 'format'; columnId: string | null; property: FormatProperty; value: string }
  | { id: string; kind: 'value'; columnId: string; then: ValueInput; otherwise?: ValueInput }
export type CodeBlock = { id: string; condition: Group; results: Result[]; formatTarget?: string | null; name?: string; enabled?: boolean; collapsed?: boolean }
export type SheetCode = { blocks: CodeBlock[]; outputModes: Record<string, OutputMode> }

// Adjacent styles on the same target share one Format editor. Keep the original
// order when a legacy rule changes target or assigns a value.
export function normalizeCode(code: SheetCode): SheetCode {
  const ids = new Set(code.blocks.map(block => block.id))
  let changed = false
  const blocks = code.blocks.flatMap(block => {
    const groups: Result[][] = []
    for (const result of block.results) {
      const group = groups.at(-1)
      const previous = group?.[0]
      if (group && result.kind === 'format' && previous?.kind === 'format' && previous.columnId === result.columnId) group.push(result)
      else groups.push([result])
    }
    if (groups.length < 2) return [block]
    changed = true
    let suffix = 1
    return groups.map((results, index) => {
      let id = block.id
      if (index) {
        do { id = `${block.id}~${suffix++}` } while (ids.has(id))
        ids.add(id)
      }
      return { ...block, id, results }
    })
  })
  return changed ? { ...code, blocks } : code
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
  const hasDesign = block.results.some(result => result.kind === 'format')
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
  return object(value) && object(value.outputModes) && Object.values(value.outputModes).every(mode => mode === 'calculated' || mode === 'override') &&
    entries(value.blocks, block => (block.name === undefined || typeof block.name === 'string') &&
      (block.enabled === undefined || typeof block.enabled === 'boolean') && (block.collapsed === undefined || typeof block.collapsed === 'boolean') &&
      (block.formatTarget === undefined || block.formatTarget === null || typeof block.formatTarget === 'string') &&
      group(block.condition) && entries(block.results, result => result.kind === 'format'
      ? (result.columnId === null || typeof result.columnId === 'string') && formatProperties.some(property => property === result.property) && typeof result.value === 'string'
      : result.kind === 'value' && typeof result.columnId === 'string' && inputValue(result.then) &&
        (result.otherwise === undefined || inputValue(result.otherwise))))
}
