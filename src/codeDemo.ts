import type { CodeBlock, Condition, Group, Result } from './codeRules'
import type { Row, Workspace } from './data'

export function createCodeDemo(): Workspace {
  const condition = (id: string, columnId: string | null, operator: Condition['operator'], value: string): Condition =>
    ({ id, kind: 'condition', columnId, operator, value })
  const group = (id: string, join: Group['join'], ...conditions: Group['conditions']): Group => ({ id, kind: 'group', join, conditions })
  const format = (id: string, columnId: string | null, property: Extract<Result, { kind: 'format' }>['property'], value: string): Result =>
    ({ id, kind: 'format', columnId, property, value })
  const row = (id: string, parentId: string | null, title: string, category: string, active: string, minutes: string): Row =>
    ({ id, parentId, collapsed: false, cells: { title, category, active, minutes } })
  const blocks: CodeBlock[] = [
    { id: 'indent', condition: group('depth', 'AND', condition('depth-check', null, '>=', '1')),
      results: [format('row-color', null, 'backgroundColor', 'surface'), format('row-bold', null, 'bold', 'true')] },
    { id: 'target', condition: group('category-active', 'AND',
      group('category-matches', 'OR', condition('urgent', 'category', '=', 'Urgent'), condition('review', 'category', '=', 'Review')),
      condition('is-active', 'active', '=', 'true')),
    results: [format('target-color', 'category', 'color', 'accent'), format('target-underline', 'category', 'underline', 'true')] },
    { id: 'double', condition: group('double-if', 'AND', condition('has-estimate', 'minutes', '>=', '0')),
      results: [{ id: 'double-value', kind: 'value', columnId: 'double', then: { kind: 'expression', text: '[minutes] * 2' } }] },
    { id: 'with-buffer', condition: group('buffer-if', 'AND', condition('buffer-active', 'active', '=', 'true')),
      results: [{ id: 'buffer-value', kind: 'value', columnId: 'buffer', then: { kind: 'expression', text: '[double] + 15' }, otherwise: { kind: 'constant', text: '0' } }] },
    { id: 'long-estimate', condition: group('long-if', 'AND', condition('long-duration', 'double', '>=', '120')),
      results: [format('long-text', 'double', 'color', '#FFBF69')] },
  ]

  return { version: 1, defaultWorkspaceName: 'Code Prototype', sheets: [{
    id: 'code-playground', name: 'Code Playground', icon: 'table', mainColumnId: 'title',
    description: 'Sample rows for conditional formatting, arithmetic, and manual overrides.',
    columns: [
      { id: 'title', name: 'Task', type: 'text' }, { id: 'category', name: 'Category', type: 'text' },
      { id: 'active', name: 'Active', type: 'checkbox' }, { id: 'minutes', name: 'Estimate', type: 'duration' },
      { id: 'double', name: 'Double estimate', type: 'duration' }, { id: 'buffer', name: 'With buffer', type: 'duration' },
    ],
    rows: [
      row('plan', null, 'Plan rollout', 'Routine', 'true', '60'),
      row('draft', 'plan', 'Draft checklist', 'Urgent', 'true', '45'),
      row('review', 'plan', 'Review checklist', 'Review', 'false', '30'),
      row('archive', null, 'Archive notes', 'Review', 'true', '10'),
    ],
    code: { blocks, outputModes: { double: 'calculated', buffer: 'override' } },
  }] }
}
