import { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Bold, ChevronDown, ChevronRight, Italic, Plus, RotateCcw, Settings2, Strikethrough, Trash2, Underline, X } from 'lucide-react'
import { comparisons, evaluationResults, palettes, ruleName, type CodeBlock, type FormatGroup, type FormatProperty, type Group, type SheetCode, type ValueInput, type ValueResult } from './codeRules'
import { uid, type Column } from './data'
import { supportsOutput } from './evaluateCode'

const newGroup = (): Group => ({ id: uid(), kind: 'group', join: 'AND', conditions: [] })
const constant = (): ValueInput => ({ kind: 'constant', text: '' })
const formatLabels: Record<FormatProperty, string> = {
  backgroundColor: 'Background color', color: 'Text color', fontSize: 'Font size',
  italic: 'Italic', bold: 'Bold', strike: 'Strikethrough', underline: 'Underline',
}
const textStyleIcons = { bold: Bold, italic: Italic, underline: Underline, strike: Strikethrough }
const textStyles = ['bold', 'italic', 'underline', 'strike'] as const
type ResultRowData = FormatGroup | ValueResult
type ColorProperty = 'backgroundColor' | 'color'
const newFormat = (): FormatGroup => ({ id: uid(), kind: 'format-group', columnId: null, settings: [] })

function ColumnOptions({ columns, selected }: { columns: Column[]; selected?: string }) {
  return <>{selected && !columns.some(column => column.id === selected) && <option value={selected}>Missing column</option>}
    {columns.map(column => <option key={column.id} value={column.id}>{column.name}</option>)}
  </>
}

function ConditionGroup({ group, columns, change, remove, depth = 0 }: {
  group: Group; columns: Column[]; change(group: Group): void; remove?(): void; depth?: number
}) {
  return <fieldset className="code-group">
    <legend>{depth ? 'Group (' : 'IF ('}</legend>
    <div className="code-controls">
      <label>Join conditions<select value={group.join} onChange={event => change({ ...group, join: event.target.value as Group['join'] })}><option>AND</option><option>OR</option></select></label>
      {remove && <button type="button" className="tool" onClick={remove}>Remove group</button>}
    </div>
    {group.conditions.length === 0 && <small>With no conditions, this group is always true.</small>}
    {group.conditions.map((condition, index) => {
      const replace = (next: Group['conditions'][number]) => change({ ...group, conditions: group.conditions.map(item => item.id === next.id ? next : item) })
      const removeCondition = () => change({ ...group, conditions: group.conditions.filter(item => item.id !== condition.id) })
      return <div key={condition.id} className="code-condition">
        {index > 0 && <span className="code-join">{group.join}</span>}
        {condition.kind === 'group' ? <ConditionGroup group={condition} columns={columns} change={replace} remove={removeCondition} depth={depth + 1} />
          : <div className="code-controls">
            <label>Field<select value={condition.columnId === null ? 'indent' : `column:${condition.columnId}`} onChange={event => replace({ ...condition, columnId: event.target.value === 'indent' ? null : event.target.value.slice(7) })}>
              <option value="indent">Indent level</option>
              {condition.columnId && !columns.some(column => column.id === condition.columnId) && <option value={`column:${condition.columnId}`}>Missing column</option>}
              {columns.map(column => <option key={column.id} value={`column:${column.id}`}>{column.name}</option>)}
            </select></label>
            <label>Operator<select value={condition.operator} onChange={event => replace({ ...condition, operator: event.target.value as typeof condition.operator })}>
              {comparisons.map(operator => <option key={operator}>{operator}</option>)}
            </select></label>
            {condition.operator !== 'is blank' && <label>Comparison value<input value={condition.value} onChange={event => replace({ ...condition, value: event.target.value })} /></label>}
            <button type="button" className="tool" aria-label="Remove condition" onClick={removeCondition}><Trash2 size={15} /></button>
          </div>}
      </div>
    })}
    <div className="code-controls">
      <button type="button" className="tool" onClick={() => change({ ...group, conditions: [...group.conditions, { id: uid(), kind: 'condition', columnId: null, operator: '=', value: '0' }] })}><Plus size={15} /> Add condition</button>
      {depth < 20 && <button type="button" className="tool" onClick={() => change({ ...group, conditions: [...group.conditions, newGroup()] })}><Plus size={15} /> Add group</button>}
    </div>
    <span className="code-paren" aria-label="Close condition group">)</span>
  </fieldset>
}

function ValueEditor({ label, value, columns, change }: {
  label: string; value: ValueInput; columns: Column[]; change(value: ValueInput): void
}) {
  const input = useRef<HTMLInputElement>(null)
  const names = [...new Set(Array.from(value.text.matchAll(/\[([^\[\]]+)\]/g), match => match[1]))]
  return <div className="code-value-editor">
    <div className="code-controls">
      <label>{label} type<select value={value.kind} onChange={event => change({ ...value, kind: event.target.value as ValueInput['kind'] })}><option value="constant">Constant</option><option value="expression">Expression</option></select></label>
      <label className="code-grow">{label}<input ref={input} value={value.text} onChange={event => change({ ...value, text: event.target.value })} placeholder={value.kind === 'expression' ? '(2 + 3) * 10' : undefined} /></label>
      {value.kind === 'expression' && <label>Insert column reference<select value="" onChange={event => {
        if (!event.target.value) return
        const start = input.current?.selectionStart ?? value.text.length
        const end = input.current?.selectionEnd ?? start
        const token = `[${event.target.value}]`
        change({ ...value, text: value.text.slice(0, start) + token + value.text.slice(end) })
        requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(start + token.length, start + token.length) })
      }}><option value="">Choose a column</option><ColumnOptions columns={columns} /></select></label>}
    </div>
    {value.kind === 'expression' && names.length > 0 && <small>References: {names.map(id => columns.find(column => column.id === id)?.name ?? 'Missing column').join(', ')}</small>}
  </div>
}

function paletteHex(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim()
}

function ColorEditor({ label, value, change, close }: {
  label: string; value: string | undefined; change(value?: string): void; close(): void
}) {
  const hex = value && palettes.some(item => item === value) ? paletteHex(value) : value ?? ''
  return <div className="code-color">
      <div className="code-controls">
        <label>{label} (RGB hex)<input value={hex} placeholder="#00E5FF" onChange={event => change(event.target.value)} /></label>
        <label>{label} picker<input type="color" value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#000000'} onChange={event => change(event.target.value)} /></label>
        <button type="button" className="tool" aria-label="Close color editor" onClick={close}><X size={14} /></button>
      </div>
      <div className="code-swatches" role="group" aria-label={`${label} palette`}>{palettes.map(color => {
        const name = color.charAt(0).toUpperCase() + color.slice(1).replace('-', ' ')
        return <button key={color} type="button" className="code-swatch" style={{ backgroundColor: `var(--${color})` }}
          aria-label={`${label}: ${name}`} title={name} onClick={() => change(paletteHex(color) || color)} />
      })}</div>
      {value !== undefined && <button type="button" className="tool" onClick={() => { change(undefined); close() }}>Clear color</button>}
  </div>
}

function ResultRow({ result, index, columns, code, change, changeCode, remove }: {
  result: ResultRowData; index: number; columns: Column[]; code: SheetCode
  change(result: ResultRowData): void; changeCode(code: SheetCode): void; remove(): void
}) {
  const [details, setDetails] = useState(false)
  const [color, setColor] = useState<ColorProperty | null>(null)
  const settings = result.kind === 'format-group' ? result.settings : []
  const current = new Map(settings.map(setting => [setting.property, setting]))
  const outputColumns = columns.filter(supportsOutput)
  const setProperty = (property: FormatProperty, value?: string) => {
    if (result.kind !== 'format-group') return
    const previous = current.get(property)
    const next = value === undefined ? settings.filter(setting => setting.property !== property)
      : previous ? settings.map(setting => setting === previous ? { ...setting, value } : setting)
        : [...settings, { id: uid(), property, value }]
    change({ ...result, settings: next })
  }
  const colorChip = (property: ColorProperty) => {
    const value = current.get(property)?.value
    const fill = value && palettes.some(item => item === value) ? `var(--${value})` : /^#[0-9a-f]{6}$/i.test(value ?? '') ? value : undefined
    return <button key={property} type="button" className="code-color-chip" style={{ backgroundColor: fill }}
      aria-label={`Edit ${formatLabels[property].toLowerCase()}`} title={`${formatLabels[property]}: ${value || 'Unchanged'}`}
      aria-expanded={color === property} onClick={() => setColor(color === property ? null : property)}>{!fill && <Plus size={12} />}</button>
  }
  const colors = ['backgroundColor', 'color'] as const
  return <div className="code-result-entry" role="group" aria-label={`Result ${index + 1}`}>
    <div className="code-result-row">
      <select aria-label="Result type" value={result.kind} onChange={event => {
        setColor(null)
        setDetails(event.target.value === 'value')
        change(event.target.value === 'format-group' ? { ...newFormat(), id: result.id }
          : { id: result.id, kind: 'value', columnId: '', then: constant() })
      }}><option value="format-group">Format</option><option value="value" disabled={!outputColumns.length}>Value</option></select>
      {result.kind === 'format-group' ? <select className="code-result-target" aria-label="Apply to" title="Apply to" value={result.columnId === null ? 'row' : `column:${result.columnId}`} onChange={event => change({ ...result, columnId: event.target.value === 'row' ? null : event.target.value.slice(7) })}>
        <option value="row">Entire row</option>
        {result.columnId && !columns.some(column => column.id === result.columnId) && <option value={`column:${result.columnId}`}>Missing column</option>}
        {columns.map(column => <option key={column.id} value={`column:${column.id}`}>{column.name}</option>)}
      </select> : <select className="code-result-target" aria-label="Output column" title="Output column" value={result.columnId} onChange={event => change({ ...result, columnId: event.target.value })}>
        <option value="">Choose a column</option><ColumnOptions columns={outputColumns} selected={result.columnId} />
      </select>}
      {result.kind === 'format-group' && colors.filter(property => current.has(property)).map(colorChip)}
      <button type="button" className="tool" aria-label={details ? 'Hide result settings' : 'Edit result settings'} aria-expanded={details}
        title={details ? 'Hide result settings' : 'Edit result settings'} onClick={() => setDetails(!details)}><Settings2 size={15} /></button>
      <button type="button" className="tool" aria-label="Remove result" title="Remove result" onClick={remove}><X size={15} /></button>
    </div>
    {details && (result.kind === 'format-group' ? <div className="code-controls code-result-details">
      {colors.filter(property => !current.has(property)).map(property => <div key={property} className="code-color-option"><span>{formatLabels[property]}</span>{colorChip(property)}</div>)}
      <label>Font size (px)<input type="number" min="6" max="72" placeholder="Unchanged" value={current.get('fontSize')?.value ?? ''} onChange={event => setProperty('fontSize', event.target.value || undefined)} /></label>
      <div className="code-text-styles" role="group" aria-label="Text styles">
        {textStyles.map(property => {
          const Icon = textStyleIcons[property]
          const value = current.get(property)?.value
          const on = value === 'true'
          const status = value === undefined ? 'Unchanged' : on ? 'On' : 'Off'
          return <button key={property} type="button" className="tool code-text-style" aria-label={formatLabels[property]}
            aria-pressed={on} aria-description={status} title={`${formatLabels[property]}: ${status}`}
            data-state={status.toLowerCase()} onClick={() => setProperty(property, on ? 'false' : 'true')}><Icon size={15} /></button>
        })}
        <button type="button" className="tool code-text-style" aria-label="Reset text styles" title="Reset text styles to Unchanged"
          disabled={!textStyles.some(property => current.has(property))}
          onClick={() => change({ ...result, settings: settings.filter(setting => !Object.hasOwn(textStyleIcons, setting.property)) })}><RotateCcw size={14} /></button>
      </div>
    </div> : <div className="code-result-details">
      <div className="code-controls"><label>Output mode<select disabled={!result.columnId} value={code.outputModes[result.columnId] ?? 'calculated'} onChange={event => changeCode({ ...code, outputModes: { ...code.outputModes, [result.columnId]: event.target.value as SheetCode['outputModes'][string] } })}>
        <option value="calculated">Calculated only</option><option value="override">Allow override</option>
      </select></label></div>
      <ValueEditor label="IF value" value={result.then} columns={columns} change={then => change({ ...result, then })} />
      <label className="code-check"><input type="checkbox" checked={result.otherwise !== undefined} onChange={event => change({ ...result, otherwise: event.target.checked ? constant() : undefined })} /> Use ELSE value</label>
      {result.otherwise && <ValueEditor label="ELSE value" value={result.otherwise} columns={columns} change={otherwise => change({ ...result, otherwise })} />}
    </div>)}
    {color && result.kind === 'format-group' && <ColorEditor label={formatLabels[color]} value={current.get(color)?.value}
      change={value => setProperty(color, value)} close={() => setColor(null)} />}
  </div>
}

export default function CodePanel({ columns, code, errors, change, close }: {
  columns: Column[]; code: SheetCode; errors: Map<string, Set<string>>; change(code: SheetCode): void; close(): void
}) {
  const saveBlocks = (blocks: CodeBlock[]) => change({ ...code, blocks })
  const move = (index: number, direction: number) => {
    const blocks = [...code.blocks]
    const other = index + direction
    if (!blocks[other]) return
    const [block] = blocks.splice(index, 1)
    blocks.splice(other, 0, block)
    saveBlocks(blocks)
  }
  return <section className="code-panel" aria-label="Sheet code">
    <header className="code-heading"><h2>Code</h2><button type="button" className="tool" onClick={() => saveBlocks([...code.blocks, { id: uid(), condition: newGroup(), results: [newFormat()] }])}><Plus size={16} /> Add block</button>
      <button type="button" className="tool" aria-label="Close code" onClick={close}><X size={18} /></button></header>
    <div className="code-notebook">
      {code.blocks.length === 0 && <p>Add a block to format cells or calculate a value when its conditions match.</p>}
      {code.blocks.map((block, index) => {
        const update = (next: CodeBlock) => saveBlocks(code.blocks.map(item => item.id === next.id ? next : item))
        const results = block.results.filter((result): result is ResultRowData => result.kind !== 'format')
        const enabled = block.enabled !== false
        const draft = evaluationResults(block.results).length === 0
        const state = !enabled ? 'disabled' : draft || errors.has(block.id) ? 'incomplete' : 'enabled'
        const status = !enabled ? 'Disabled' : draft ? 'Not runnable: choose a format setting' : errors.has(block.id) ? 'Rule has errors' : 'Enabled'
        return <article key={block.id} className={`code-block${block.collapsed ? ' code-block-collapsed' : ''}`}>
          <header><button type="button" className="tool code-collapse" aria-label={`${block.collapsed ? 'Expand' : 'Collapse'} rule ${index + 1}`}
            aria-expanded={!block.collapsed} aria-controls={`code-rule-body-${block.id}`} onClick={() => update({ ...block, collapsed: !block.collapsed })}>
            {block.collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
          </button><h3>{ruleName(block, columns)}</h3><div className="code-controls code-block-actions">
            <button type="button" className={`tool code-rule-status status-${state}`} aria-label={`${enabled ? 'Disable' : 'Enable'} rule ${index + 1}`}
              aria-description={status} aria-pressed={enabled} title={`${status}. Click to ${enabled ? 'disable' : 'enable'}.`}
              onClick={() => update({ ...block, enabled: !enabled })}><span aria-hidden="true" /></button>
            <button type="button" className="tool" aria-label={`Move rule ${index + 1} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={15} /></button>
            <button type="button" className="tool" aria-label={`Move rule ${index + 1} down`} disabled={index === code.blocks.length - 1} onClick={() => move(index, 1)}><ArrowDown size={15} /></button>
            <button type="button" className="tool" aria-label={`Delete rule ${index + 1}`} onClick={() => saveBlocks(code.blocks.filter(item => item.id !== block.id))}><Trash2 size={15} /></button>
          </div></header>
          <div id={`code-rule-body-${block.id}`} className="code-block-body" hidden={block.collapsed}>
            <div className="code-controls">
              <label className="code-grow">Rule name<input maxLength={120} value={block.name ?? ''} placeholder={ruleName({ ...block, name: undefined }, columns)} onChange={event => update({ ...block, name: event.target.value || undefined })} /></label>
              <button type="button" className="tool" disabled={!block.name} onClick={() => update({ ...block, name: undefined })}>Use automatic name</button>
            </div>
            <ConditionGroup group={block.condition} columns={columns} change={condition => update({ ...block, condition })} />
            <fieldset className="code-result"><legend>Results</legend>
              {results.map((result, index) => <ResultRow key={result.id} result={result} index={index} columns={columns} code={code}
                change={next => update({ ...block, results: block.results.map(item => item.id === result.id ? next : item) })} changeCode={change}
                remove={() => {
                  const remaining = block.results.filter(item => item.id !== result.id)
                  update({ ...block, results: remaining.length ? remaining : [newFormat()] })
                }} />)}
              <button type="button" className="tool" onClick={() => update({ ...block, results: [...block.results, newFormat()] })}><Plus size={14} />Add result</button>
            </fieldset>
          </div>
          {errors.has(block.id) && <ul className="code-errors" role="alert">{Array.from(errors.get(block.id) ?? [], message => <li key={message}>{message}</li>)}</ul>}
        </article>
      })}
    </div>
  </section>
}
