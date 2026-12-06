import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { flushSync } from 'react-dom'
import type { Column } from './data'
import type { FormatProperty } from './codeRules'
import { formatDuration, parseDuration } from './duration'

type Props = {
  calculated?: boolean
  codeMode?: 'calculated' | 'override'
  manualValue?: string
  codeFormat?: Partial<Record<FormatProperty, string>>
  inRange?: boolean
  onRangeStart?(extend: boolean): void
  onRangeEnter?(): void
  onRangeClear?(): void
  column: Column; value: string; label: string; active: boolean; entry: boolean; autoEdit?: boolean; autoFocus?: boolean
  options?: string[]
  main: boolean; depth: number; hasChildren: boolean; expanded: boolean; canToggle: boolean
  onSelect(): void; onCommit(value: string): void; onToggle(): void
  onOpenThread?(trigger: HTMLTableCellElement): void
  onNavigate(key: string, backwards: boolean): void; onIndent(direction: 'in' | 'out'): void
}

export default function GridCell(props: Props) {
  const { column, value, active } = props
  const options = props.options ?? []
  const isDuration = column.type === 'duration'
  const display = isDuration ? formatDuration(value) : value
  const readOnly = props.codeMode === 'calculated' || (props.calculated && props.codeMode !== 'override')
  const format = props.codeFormat
  const decoration = format && (format.underline !== undefined || format.strike !== undefined)
    ? [format.underline === 'true' && 'underline', format.strike === 'true' && 'line-through'].filter(Boolean).join(' ') || 'none' : undefined
  const codeStyle = format && {
    '--code-bg': format.backgroundColor, '--code-fg': format.color, '--code-size': format.fontSize,
    '--code-italic': format.italic === undefined ? undefined : format.italic === 'true' ? 'italic' : 'normal',
    '--code-bold': format.bold === undefined ? undefined : format.bold === 'true' ? '700' : '400',
    '--code-decoration': decoration,
  } as CSSProperties | undefined
  const codeClasses = codeStyle ? Object.entries(codeStyle).flatMap(([name, value]) => value === undefined ? [] : [name.slice(2)]).join(' ') : ''
  const canType = !readOnly && (column.type === 'text' || isDuration)
  const [editing, setEditing] = useState(false)
  const [invalidDuration, setInvalidDuration] = useState(false)
  const [draft, setDraft] = useState(value)
  const cellRef = useRef<HTMLTableCellElement>(null)
  const editorRef = useRef<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>(null)
  const editingRef = useRef(false)
  const changed = useRef(false)
  const changeDraft = (value: string) => { changed.current = true; setDraft(value) }

  useEffect(() => { if (active || props.autoFocus) cellRef.current?.focus() }, [active, props.autoFocus])
  const canEdit = !readOnly && (canType || column.type === 'date' || (column.type === 'status' && options.length > 0))
  useEffect(() => { if (props.autoEdit && active && canEdit) { changed.current = false; setDraft(display); editingRef.current = true; setEditing(true) } }, [props.autoEdit, active, canEdit])
  useEffect(() => {
    if (editing) {
      editorRef.current?.focus()
      const editor = editorRef.current
      if (editor instanceof HTMLTextAreaElement || (isDuration && editor instanceof HTMLInputElement)) editor.setSelectionRange(editor.value.length, editor.value.length)
    }
  }, [editing])
  useLayoutEffect(() => {
    if (editingRef.current && active && document.activeElement === document.body) editorRef.current?.focus()
  }, [active, props.depth])
  const begin = (initialValue?: string) => {
    if (!canEdit || editingRef.current) return
    props.onRangeClear?.()
    props.onSelect()
    setInvalidDuration(false)
    changed.current = initialValue !== undefined
    setDraft(initialValue ?? display)
    editingRef.current = true
    setEditing(true)
  }
  const finish = (commit: boolean, focus = true) => {
    if (!editingRef.current) return true
    const nextValue = commit && isDuration ? parseDuration(draft) : draft
    if (nextValue === null && focus) {
      setInvalidDuration(true)
      return false
    }
    editingRef.current = false
    setEditing(false)
    setInvalidDuration(false)
    if (commit && !readOnly && nextValue !== null && (props.codeMode === 'override'
      ? changed.current && nextValue !== (props.manualValue ?? '')
      : nextValue !== value)) props.onCommit(nextValue)
    if (focus) cellRef.current?.focus()
    return true
  }
  const toggleCheckbox = () => { if (!readOnly) props.onCommit(value === 'true' ? 'false' : 'true') }
  const displayedValue = column.type === 'checkbox'
    ? <input type="checkbox" className="value-checkbox" tabIndex={-1} aria-label={props.label} checked={value === 'true'} disabled={readOnly} onChange={toggleCheckbox} />
    : column.type === 'status'
    ? (value ? <span className={`status status-${options.indexOf(value)}`}><span />{value}</span> : null)
    : <span className="cell-value">{display}</span>
  return <td ref={cellRef} tabIndex={active || props.entry ? 0 : -1}
    aria-selected={props.inRange || undefined}
    aria-label={`${props.label}: ${column.type === 'checkbox' ? (value === 'true' ? 'checked' : 'unchecked') : display || 'blank'}${props.codeMode === 'calculated' ? ' (calculated only)' : props.calculated ? ' (sum of child durations)' : column.type === 'thread' ? ' (read-only)' : editing ? ' (editing)' : ''}`}
    title={props.codeMode === 'calculated' ? 'Calculated only' : props.codeMode === 'override' ? (props.manualValue ? 'Manual override · Delete to restore calculation' : 'Calculated value · Edit to override') : props.calculated ? 'Sum of child durations' : undefined}
    style={codeStyle}
    className={`${props.main ? 'first-cell' : ''} ${column.type === 'status' ? 'status-cell' : ''} ${column.type === 'text' || column.type === 'thread' ? 'text-cell' : ''} ${active ? 'active-cell' : ''} ${editing ? 'editing-cell' : ''} ${props.inRange ? 'range-cell' : ''} ${format ? 'code-formatted' : ''} ${codeClasses}`}
    onFocus={props.onSelect}
    onMouseDown={e => {
      if (e.button !== 0 || editingRef.current || (e.target as HTMLElement).closest('button,input,textarea,select')) return
      props.onRangeStart?.(e.shiftKey)
    }}
    onMouseEnter={e => { if (e.buttons & 1) props.onRangeEnter?.() }}
    onClick={e => { if (!editingRef.current && !(e.target as HTMLElement).closest('button,input,textarea')) { props.onSelect(); cellRef.current?.focus() } }}
    onDoubleClick={e => { if (!(e.target as HTMLElement).closest('button,input,textarea')) begin() }}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) finish(true, false) }}
    onKeyDown={e => {
      if (e.nativeEvent.isComposing || e.keyCode === 229 || e.key === 'Process') {
        if (!editingRef.current && canType && !e.nativeEvent.isComposing) flushSync(() => begin(''))
        return
      }
      if (e.key === 'F2') {
        e.preventDefault()
        if (editingRef.current) finish(true)
        else if (column.type === 'checkbox') toggleCheckbox()
        else if (column.type === 'thread') props.onOpenThread?.(e.currentTarget)
        else begin()
        return
      }
      if (e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && (e.key === '[' || e.key === ']')) { e.preventDefault(); props.onIndent(e.key === ']' ? 'in' : 'out'); return }
      if (editingRef.current) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false) }
        else if (e.key === 'Enter' && e.altKey && e.target instanceof HTMLTextAreaElement) {
          e.preventDefault()
          const editor = e.target
          const { selectionStart, selectionEnd } = editor
          flushSync(() => changeDraft(draft.slice(0, selectionStart) + '\n' + draft.slice(selectionEnd)))
          editor.setSelectionRange(selectionStart + 1, selectionStart + 1)
        }
        else if (e.key === 'Enter' || e.key === 'Tab' || e.key === 'Insert' || e.key === 'PageUp') {
          e.preventDefault()
          if (!finish(true)) return
          if (e.key !== 'Enter' || column.type !== 'status') props.onNavigate(e.key, e.shiftKey)
        }
        return
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (e.key === 'Escape') props.onRangeClear?.()
      if (column.type === 'checkbox' && e.key === ' ') {
        e.preventDefault()
        toggleCheckbox()
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (!readOnly && (props.codeMode === 'override' ? props.manualValue : value) && column.type !== 'thread') props.onCommit(''); return }
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Insert', 'PageUp'].includes(e.key)) {
        e.preventDefault()
        props.onNavigate(e.key, e.shiftKey)
      } else if (canType && ([...e.key].length === 1 || e.key === 'Dead')) {
        if (e.key === 'Dead') flushSync(() => begin(''))
        else { e.preventDefault(); begin(e.key) }
      }
    }}>
    <div className="cell-content" style={props.main ? { paddingLeft: props.depth * 18 } : undefined}>
      {props.main && props.depth > 0 && <span className="indent-guides" style={{ width: props.depth * 18 }} aria-hidden="true" />}
      {props.main && (props.hasChildren ? <button tabIndex={-1} className="outline-toggle" aria-label={props.expanded ? 'Collapse child rows' : 'Expand child rows'} aria-expanded={props.expanded} disabled={!props.canToggle} onClick={props.onToggle}>{props.expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button> : <span className="outline-spacer" />)}
      {editing ? column.type === 'status'
        ? <select size={Math.max(2, Math.min(options.length, 8))} ref={el => { editorRef.current = el }} aria-label={`Edit ${props.label}`} value={draft} onChange={e => changeDraft(e.target.value)}><option value="" hidden disabled />{value && !options.includes(value) && <option value={value} hidden>{value}</option>}{options.map(option => <option key={option}>{option}</option>)}</select>
        : column.type === 'text' ? <div className="text-editor">
          <div className="text-editor-measure" aria-hidden="true">{draft}{'\u200b'}</div>
          <textarea ref={el => { editorRef.current = el }} rows={1} aria-label={`Edit ${props.label}`} value={draft} onChange={e => changeDraft(e.target.value)} />
        </div>
        : <input ref={el => { editorRef.current = el }} aria-label={`Edit ${props.label}`} type={isDuration ? 'text' : 'date'} value={draft}
            placeholder={isDuration ? '150 or 2:30' : undefined}
            aria-invalid={invalidDuration || undefined}
            aria-description={isDuration ? (invalidDuration ? 'Enter minutes or hours and minutes, for example 150 or 2:30.' : 'Enter minutes or hours:minutes.') : undefined}
            onChange={e => { changeDraft(e.target.value); setInvalidDuration(false) }} />
        : displayedValue}
    </div>
  </td>
}
