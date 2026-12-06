import { useRef } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2, X } from 'lucide-react'
import { comparisons, formatProperties, palettes, ruleName, type CodeBlock, type FormatProperty, type Group, type Result, type SheetCode, type ValueInput } from './codeRules'
import { uid, type Column } from './data'
import { supportsOutput } from './evaluateCode'

const newGroup = (): Group => ({ id: uid(), kind: 'group', join: 'AND', conditions: [] })
const constant = (): ValueInput => ({ kind: 'constant', text: '' })
const formatLabels: Record<FormatProperty, string> = {
  backgroundColor: 'Background color', color: 'Text color', fontSize: 'Font size',
  italic: 'Italic', bold: 'Bold', strike: 'Strikethrough', underline: 'Underline',
}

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

function FormatEditor({ result, columns, change }: {
  result: Extract<Result, { kind: 'format' }>; columns: Column[]; change(result: Result): void
}) {
  const color = result.property === 'backgroundColor' || result.property === 'color'
  const rgb = !palettes.some(item => item === result.value)
  return <div className="code-controls">
    <label>Apply to<select value={result.columnId === null ? 'row' : `column:${result.columnId}`} onChange={event => change({ ...result, columnId: event.target.value === 'row' ? null : event.target.value.slice(7) })}>
      <option value="row">Entire row</option>
      {result.columnId && !columns.some(column => column.id === result.columnId) && <option value={`column:${result.columnId}`}>Missing column</option>}
      {columns.map(column => <option key={column.id} value={`column:${column.id}`}>{column.name}</option>)}
    </select></label>
    <label>Property<select value={result.property} onChange={event => {
      const property = event.target.value as FormatProperty
      change({ ...result, property, value: property === 'backgroundColor' ? 'surface' : property === 'color' ? 'text-primary' : property === 'fontSize' ? '12' : 'true' })
    }}>{formatProperties.map(property => <option key={property} value={property}>{formatLabels[property]}</option>)}</select></label>
    {color ? <>
      <label>Color<select value={rgb ? 'custom' : result.value} onChange={event => change({ ...result, value: event.target.value === 'custom' ? '#00E5FF' : event.target.value })}>
        {palettes.map(item => <option key={item} value={item}>{item.charAt(0).toUpperCase() + item.slice(1).replace('-', ' ')}</option>)}
        <option value="custom">Custom RGB</option>
      </select></label>
      {rgb && <><label>RGB hex<input value={result.value} placeholder="#00E5FF" onChange={event => change({ ...result, value: event.target.value })} /></label>
        <label>Color picker<input type="color" value={/^#[0-9a-f]{6}$/i.test(result.value) ? result.value : '#00E5FF'} onChange={event => change({ ...result, value: event.target.value })} /></label></>}
    </> : result.property === 'fontSize' ? <label>Size (px)<input type="number" min="6" max="72" value={result.value} onChange={event => change({ ...result, value: event.target.value })} /></label>
      : <label>Setting<select value={result.value} onChange={event => change({ ...result, value: event.target.value })}><option value="true">On</option><option value="false">Off</option></select></label>}
  </div>
}

export default function CodePanel({ columns, code, errors, change, close }: {
  columns: Column[]; code: SheetCode; errors: Map<string, Set<string>>; change(code: SheetCode): void; close(): void
}) {
  const outputColumns = columns.filter(supportsOutput)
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
    <header className="code-heading"><h2>Code</h2><button type="button" className="tool" onClick={() => saveBlocks([...code.blocks, { id: uid(), condition: newGroup(), results: [] }])}><Plus size={16} /> Add block</button>
      <button type="button" className="tool" aria-label="Close code" onClick={close}><X size={18} /></button></header>
    <div className="code-notebook">
      {code.blocks.length === 0 && <p>Add a block to format cells or calculate a value when its conditions match.</p>}
      {code.blocks.map((block, index) => {
        const update = (next: CodeBlock) => saveBlocks(code.blocks.map(item => item.id === next.id ? next : item))
        const enabled = block.enabled !== false
        const draft = block.results.length === 0
        const state = !enabled ? 'disabled' : draft || errors.has(block.id) ? 'incomplete' : 'enabled'
        const status = !enabled ? 'Disabled' : draft ? 'Not runnable: add a result' : errors.has(block.id) ? 'Rule has errors' : 'Enabled'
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
          {block.results.map(result => {
            const replace = (next: Result) => update({ ...block, results: block.results.map(item => item.id === next.id ? next : item) })
            return <fieldset className="code-result" key={result.id}><legend>{result.kind === 'format' ? 'Formatting' : 'Set value'}</legend>
              {result.kind === 'format' ? <FormatEditor result={result} columns={columns} change={replace} /> : <>
                <div className="code-controls">
                  <label>Output column<select value={result.columnId} onChange={event => replace({ ...result, columnId: event.target.value })}><ColumnOptions columns={outputColumns} selected={result.columnId} /></select></label>
                  <label>Output mode<select value={code.outputModes[result.columnId] ?? 'calculated'} onChange={event => change({ ...code, outputModes: { ...code.outputModes, [result.columnId]: event.target.value as SheetCode['outputModes'][string] } })}>
                    <option value="calculated">Calculated only</option><option value="override">Allow override</option>
                  </select></label>
                </div>
                <ValueEditor label="IF value" value={result.then} columns={columns} change={then => replace({ ...result, then })} />
                <label className="code-check"><input type="checkbox" checked={result.otherwise !== undefined} onChange={event => replace({ ...result, otherwise: event.target.checked ? constant() : undefined })} /> Use ELSE value</label>
                {result.otherwise && <ValueEditor label="ELSE value" value={result.otherwise} columns={columns} change={otherwise => replace({ ...result, otherwise })} />}
              </>}
              <button type="button" className="tool" onClick={() => update({ ...block, results: block.results.filter(item => item.id !== result.id) })}>Remove result</button>
            </fieldset>
          })}
          <div className="code-controls">
            <button type="button" className="tool" onClick={() => update({ ...block, results: [...block.results, { id: uid(), kind: 'format', columnId: null, property: 'backgroundColor', value: 'surface' }] })}><Plus size={15} /> Add formatting</button>
            <button type="button" className="tool" disabled={!outputColumns.length} onClick={() => update({ ...block, results: [...block.results, { id: uid(), kind: 'value', columnId: outputColumns[0].id, then: constant() }] })}><Plus size={15} /> Add set value</button>
          </div>
          </div>
          {errors.has(block.id) && <ul className="code-errors" role="alert">{Array.from(errors.get(block.id) ?? [], message => <li key={message}>{message}</li>)}</ul>}
        </article>
      })}
    </div>
  </section>
}
