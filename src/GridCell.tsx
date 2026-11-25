import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { statuses, type Column } from './data'

type Props = {
  column: Column; value: string; label: string; active: boolean; entry: boolean; autoEdit?: boolean
  main: boolean; depth: number; hasChildren: boolean; expanded: boolean; canToggle: boolean
  onSelect(): void; onCommit(value: string): void; onToggle(): void
  onNavigate(key: string, backwards: boolean): void; onIndent(direction: 'in' | 'out'): void
}

export default function GridCell(props: Props) {
  const { column, value, active } = props
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const cellRef = useRef<HTMLTableCellElement>(null)
  const editorRef = useRef<HTMLInputElement | HTMLSelectElement | null>(null)
  const editingRef = useRef(false)

  useEffect(() => { if (active) cellRef.current?.focus() }, [active])
  useEffect(() => { if (props.autoEdit && active) { setDraft(value); editingRef.current = true; setEditing(true) } }, [props.autoEdit, active])
  useEffect(() => {
    if (editing) {
      editorRef.current?.focus()
      const editor = editorRef.current
      if (editor instanceof HTMLInputElement && editor.type === 'text') editor.setSelectionRange(editor.value.length, editor.value.length)
    }
  }, [editing])
  const begin = () => { props.onSelect(); setDraft(value); editingRef.current = true; setEditing(true) }
  const finish = (commit: boolean, focus = true) => {
    if (!editingRef.current) return
    editingRef.current = false
    setEditing(false)
    if (commit && draft !== value) props.onCommit(draft)
    if (focus) cellRef.current?.focus()
  }
  const displayedValue = column.type === 'status'
    ? <span className={`status status-${statuses.indexOf(value)}`}><span />{value || '未設定'}</span>
    : <span className="cell-value">{value}</span>
  return <td ref={cellRef} tabIndex={active || props.entry ? 0 : -1}
    aria-label={`${props.label}: ${value || '空欄'}${editing ? '（編集中）' : ''}`}
    className={`${props.main ? 'first-cell' : ''} ${column.type === 'status' ? 'status-cell' : ''} ${active ? 'active-cell' : ''} ${editing ? 'editing-cell' : ''}`}
    onFocus={props.onSelect}
    onClick={e => { if (!editingRef.current && !(e.target as HTMLElement).closest('button')) { props.onSelect(); cellRef.current?.focus() } }}
    onDoubleClick={e => { if (!(e.target as HTMLElement).closest('button')) begin() }}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) finish(true, false) }}
    onKeyDown={e => {
      if (e.nativeEvent.isComposing || e.keyCode === 229) return
      if (e.key === 'F2') { e.preventDefault(); if (!editingRef.current) begin(); return }
      if (editingRef.current) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false) }
        else if (e.key === 'Enter' || e.key === 'Tab' || e.key === 'Insert') { e.preventDefault(); finish(true); props.onNavigate(e.key, e.shiftKey) }
        return
      }
      if (e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && (e.key === '[' || e.key === ']')) { e.preventDefault(); props.onIndent(e.key === ']' ? 'in' : 'out'); return }
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (value !== '') props.onCommit(''); return }
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Insert'].includes(e.key)) { e.preventDefault(); props.onNavigate(e.key, e.shiftKey) }
    }}>
    <div className="cell-content" style={props.main ? { paddingLeft: props.depth * 18 } : undefined}>
      {props.main && (props.hasChildren ? <button tabIndex={-1} className="outline-toggle" aria-label={props.expanded ? '子行を折りたたむ' : '子行を展開'} aria-expanded={props.expanded} disabled={!props.canToggle} onClick={props.onToggle}>{props.expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button> : <span className="outline-spacer" />)}
      {editing ? column.type === 'status'
        ? <select ref={el => { editorRef.current = el }} aria-label={`${props.label}を編集`} value={draft} onChange={e => setDraft(e.target.value)}><option value="">未設定</option>{statuses.map(s => <option key={s}>{s}</option>)}</select>
        : <input ref={el => { editorRef.current = el }} aria-label={`${props.label}を編集`} type={column.type === 'date' ? 'date' : 'text'} value={draft} onChange={e => setDraft(e.target.value)} />
        : displayedValue}
    </div>
  </td>
}
