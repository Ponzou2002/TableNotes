import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, BookOpen, Check, CheckCheck, ChevronDown, ChevronRight, Download, Folder, IndentIncrease, IndentDecrease, LayoutGrid, ListFilter, MoreHorizontal, PanelLeftClose, Plus, Search, Sparkles, Table2, Trash2, X } from 'lucide-react'
import { createSheet, seed, statuses, uid, type Column, type Sheet, type Workspace } from './data'
import { localRepository, toCSV } from './repository'
import { WorkspaceConflict } from './serverRepository'
import GridCell from './GridCell'
import { changeIndent, deleteRows, previousSibling, visibleRows } from './hierarchy'

function SheetIcon({ name, size = 17 }: { name: string; size?: number }) { const Icon = name === 'sparkles' ? Sparkles : name === 'folder' ? Folder : name === 'book' ? BookOpen : Table2; return <Icon size={size} /> }
const MIN_COLUMN_WIDTH = 80
const columnWidth = (column: Column, mainColumnId: string) => column.width ?? (column.id === mainColumnId ? 250 : column.type === 'date' ? 135 : 150)
const serverSaveError = 'サーバーに保存できませんでした。'
type ServerWorkspace = { workspace: Workspace; save(workspace: Workspace): Promise<void> }
export default function App({ server }: { server?: ServerWorkspace }) {
  const [initial] = useState(() => { try { return { workspace: server?.workspace ?? localRepository.load(), error: '' } } catch { return { workspace: seed(), error: '保存データを読み込めませんでした。元のデータを保護するため自動保存を停止しています。' } } })
  const [workspace, setWorkspace] = useState<Workspace>(initial.workspace)
  const [active, setActive] = useState(workspace.sheets[0].id)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState<'' | 'asc' | 'desc'>('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [panel, setPanel] = useState<'sheet' | 'column' | 'filter' | 'menu' | null>(null)
  const [name, setName] = useState('')
  const [columnType, setColumnType] = useState<Column['type']>('text')
  const [sidebar, setSidebar] = useState(false)
  const [error, setError] = useState(initial.error)
  const [saved, setSaved] = useState(Boolean(server))
  const [saveAttempt, setSaveAttempt] = useState(0)
  const saveQueue = useRef(Promise.resolve())
  const [activeCell, setActiveCell] = useState<string | null>(null)
  const [newCell, setNewCell] = useState<string | null>(null)
  const stopResizing = useRef<(() => void) | null>(null)
  useEffect(() => () => stopResizing.current?.(), [])
  const sheet = workspace.sheets.find(s => s.id === active) ?? workspace.sheets[0]
  const statusColumn = sheet.columns.find(c => c.type === 'status')
  useEffect(() => {
    if (initial.error) return
    if (!server) {
      try {
        localRepository.save(workspace)
        setSaved(true)
        setError('')
      } catch {
        setError('ブラウザに保存できませんでした。CSVでデータを退避してください。')
        setSaved(false)
      }
      return
    }
    let current = true
    saveQueue.current = saveQueue.current.then(async () => {
      if (!current) return
      try {
        await server.save(workspace)
        if (current) {
          setSaved(true)
          setError('')
        }
      } catch (error) {
        if (!current) return
        setSaved(false)
        setError(error instanceof WorkspaceConflict
          ? '別の端末またはタブで更新されました。必要な編集内容を控えてから、ページを再読み込みしてください。'
          : serverSaveError)
      }
    })
    return () => { current = false }
  }, [workspace, initial.error, server, saveAttempt])
  const update = (fn: (s: Sheet) => Sheet) => { setSaved(false); setWorkspace(w => ({ ...w, sheets: w.sheets.map(s => s.id === sheet.id ? fn(s) : s) })) }
  const resizeColumn = (event: React.MouseEvent, column: Column) => {
    if (event.button !== 0) return
    event.preventDefault()
    stopResizing.current?.()
    const startX = event.clientX
    const startWidth = columnWidth(column, sheet.mainColumnId)
    const oldCursor = document.body.style.cursor, oldSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'; document.body.style.userSelect = 'none'
    const move = (e: MouseEvent) => {
      const width = Math.max(MIN_COLUMN_WIDTH, Math.round(startWidth + e.clientX - startX))
      update(s => ({ ...s, columns: s.columns.map(c => c.id === column.id ? { ...c, width } : c) }))
    }
    const stop = () => {
      window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', stop)
      document.body.style.cursor = oldCursor; document.body.style.userSelect = oldSelect
      stopResizing.current = null
    }
    stopResizing.current = stop
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', stop)
  }
  const cell = (rowId: string, colId: string, value: string) => update(s => ({ ...s, rows: s.rows.map(r => r.id === rowId ? { ...r, cells: { ...r.cells, [colId]: value } } : r) }))
  const outline = visibleRows(sheet, query, filter, sort)
  const rows = outline.map(item => item.row)
  const focusedRowId = activeCell?.split(':')[0]
  const targetId = selected.size === 1 ? [...selected][0] : selected.size === 0 ? focusedRowId : undefined
  const target = sheet.rows.find(r => r.id === targetId)
  const hierarchyEditable = !query && !filter && !sort && Boolean(target && rows.some(r => r.id === target.id))
  const indent = (direction: 'in' | 'out', rowId = targetId) => {
    if (!hierarchyEditable || !rowId) return
    update(s => ({ ...s, rows: changeIndent(s.rows, rowId, direction) }))
  }
  const navigateCell = (rowIndex: number, columnId: string, key: string, backwards: boolean) => {
    if (key === 'Insert' || (key === 'Enter' && !backwards && rowIndex === rows.length - 1)) {
      const reference = rows[rowIndex]
      if (!reference) return
      const id = uid()
      update(s => {
        const index = s.rows.findIndex(r => r.id === reference.id)
        if (index < 0) return s
        const next = [...s.rows]
        next.splice(key === 'Insert' ? index : index + 1, 0, { id, parentId: reference.parentId, collapsed: false, cells: Object.fromEntries(s.columns.map(c => [c.id, c.type === 'status' ? statuses[0] : ''])) })
        return { ...s, rows: next }
      })
      setQuery(''); setFilter(''); setSort(''); setSelected(new Set())
      const cellKey = `${id}:${columnId}`
      setNewCell(cellKey); setActiveCell(cellKey)
      return
    }
    setNewCell(null)
    let col = sheet.columns.findIndex(c => c.id === columnId)
    let row = rowIndex
    if (key === 'Tab') {
      const offset = row * sheet.columns.length + col + (backwards ? -1 : 1)
      if (offset < 0 || offset >= rows.length * sheet.columns.length) return
      row = Math.floor(offset / sheet.columns.length); col = offset % sheet.columns.length
    } else if (key === 'ArrowLeft') col--
    else if (key === 'ArrowRight') col++
    else if (key === 'ArrowUp' || (key === 'Enter' && backwards)) row--
    else row++
    if (rows[row] && sheet.columns[col]) setActiveCell(`${rows[row].id}:${sheet.columns[col].id}`)
  }
  const switchSheet = (id: string) => { setActive(id); setQuery(''); setFilter(''); setSort(''); setSelected(new Set()); setPanel(null); setActiveCell(null) }
  const addRow = () => { const id = uid(); update(s => ({ ...s, rows: [...s.rows, { id, parentId: null, collapsed: false, cells: Object.fromEntries(s.columns.map(c => [c.id, c.type === 'status' ? '未着手' : ''])) }] })); setQuery(''); setFilter(''); setSort(''); setActiveCell(`${id}:${sheet.mainColumnId}`) }
  const exportCSV = () => { const url = URL.createObjectURL(new Blob([toCSV(sheet.columns, rows)], { type: 'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = `${sheet.name}.csv`; a.click(); URL.revokeObjectURL(url); setPanel(null) }
  const completed = statusColumn ? sheet.rows.filter(r => r.cells[statusColumn.id] === '完了').length : 0
  return <div className={`app ${sidebar ? '' : 'collapsed'}`}>
    <aside className="sidebar">
      <a className="brand" href="#" onClick={e => e.preventDefault()}><span className="brand-mark"><Table2 size={22} /></span>Table Note<span className="beta">BETA</span></a>
      <button className="workspace-switch" onClick={() => setSidebar(false)}><span className="avatar">M</span><span>マイワークスペース<small>Personal workspace</small></span><PanelLeftClose size={16} /></button>
      <button className="quick-search" onClick={() => document.getElementById('table-search')?.focus()}><Search size={16} />ノートを検索<span>⌕</span></button>
      <div className="nav-label">ワークスペース<button aria-label="シートを追加" onClick={() => { setName(''); setPanel('sheet') }}><Plus size={15} /></button></div>
      <nav>{workspace.sheets.map(s => <button key={s.id} className={`nav-item ${s.id === sheet.id ? 'active' : ''}`} onClick={() => switchSheet(s.id)}><SheetIcon name={s.icon} /><span>{s.name}</span><span className="nav-count">{s.rows.length}</span></button>)}</nav>
      <button className="new-sheet" onClick={() => { setName(''); setPanel('sheet') }}><Plus size={16} />新しいシート</button>
      <div className="sidebar-bottom"><div className="profile"><span className="avatar">M</span><span>マイワークスペース<small>{server ? 'サーバーに保存' : 'ローカルに保存'}</small></span><span className="online-dot" /></div></div>
    </aside>
    <main>
      <header className="topbar"><div>{!sidebar && <button aria-label="サイドバーを開く" onClick={() => setSidebar(true)}><LayoutGrid size={17} /></button>}<span className="breadcrumb">ワークスペース</span><ChevronRight size={13} /><SheetIcon name={sheet.icon} size={14} /><span>{sheet.name}</span></div><span className="save-state"><span className={error ? 'error-dot' : 'online-dot'} />{error ? '保存を確認してください' : saved ? 'すべて保存済み' : '保存中…'}</span></header>
      <div className="page">
        {error && <div className="error-banner" role="alert">{error} {error === serverSaveError && <button className="tool" onClick={() => setSaveAttempt(attempt => attempt + 1)}>保存を再試行</button>}</div>}
        <div className="page-heading"><Table2 size={17} /><input aria-label="シート名" className="sheet-title" value={sheet.name} maxLength={80} onChange={e => update(s => ({ ...s, name: e.target.value }))} /><input className="description" aria-label="シートの説明" placeholder="シートの説明" value={sheet.description} onChange={e => update(s => ({ ...s, description: e.target.value }))} /><button className="icon-button" aria-label="シートのメニュー" onClick={() => setPanel(panel === 'menu' ? null : 'menu')}><MoreHorizontal size={19} /></button></div>
        <div className="toolbar"><div className="toolbar-left"><button className="tool" aria-label="インデントを増やす" title="前の同階層の行の子にする（Ctrl＋]）" disabled={!hierarchyEditable || !targetId || !previousSibling(sheet.rows, targetId)} onClick={() => indent('in')}><IndentIncrease size={15} />インデント</button><button className="tool" aria-label="インデントを減らす" title="1階層上に戻す（Ctrl＋[）" disabled={!hierarchyEditable || !target?.parentId} onClick={() => indent('out')}><IndentDecrease size={15} />戻す</button><button className={filter ? 'tool active-tool' : 'tool'} onClick={() => setPanel(panel === 'filter' ? null : 'filter')}><ListFilter size={15} />フィルター{filter && <span className="filter-dot" />}</button><button className={`tool ${sort ? 'active-tool' : ''}`} onClick={() => setSort(sort === '' ? 'asc' : sort === 'asc' ? 'desc' : '')}>{sort === 'asc' ? <ArrowUp size={15} /> : sort === 'desc' ? <ArrowDown size={15} /> : <ArrowUpDown size={15} />}並べ替え</button>{selected.size > 0 && <button className="tool danger" onClick={() => { update(s => ({ ...s, rows: deleteRows(s.rows, selected) })); setSelected(new Set()) }}><Trash2 size={14} />{selected.size}行を削除</button>}</div><div className="toolbar-right"><label className="search"><Search size={15} /><input id="table-search" placeholder="シート内を検索" value={query} onChange={e => setQuery(e.target.value)} />{query && <button aria-label="検索をクリア" onClick={() => setQuery('')}><X size={13} /></button>}</label><button className="primary" onClick={addRow}><Plus size={16} />行を追加</button></div></div>
        {panel === 'filter' && <div className="filter-panel"><span>ステータス</span><select aria-label="ステータスで絞り込む" value={filter} disabled={!statusColumn} onChange={e => setFilter(e.target.value)}><option value="">すべて</option>{statuses.map(s => <option key={s}>{s}</option>)}</select>{!statusColumn && <small>ステータス列を追加すると利用できます。</small>}<button className="tool" onClick={() => { setFilter(''); setPanel(null) }}>クリア</button></div>}
        <div className="table-wrap"><table style={{ width: 96 + sheet.columns.reduce((total, column) => total + columnWidth(column, sheet.mainColumnId), 0) }}><colgroup><col style={{ width: 28 }} /><col style={{ width: 36 }} />{sheet.columns.map(c => <col key={c.id} style={{ width: columnWidth(c, sheet.mainColumnId) }} />)}<col style={{ width: 32 }} /></colgroup><thead><tr><th className="check-cell"><input type="checkbox" aria-label="表示中の行をすべて選択" checked={rows.length > 0 && rows.every(r => selected.has(r.id))} onChange={e => setSelected(e.target.checked ? new Set(rows.map(r => r.id)) : new Set())} /></th><th className="row-number">#</th>{sheet.columns.map(c => <th key={c.id} className={`${c.id === sheet.mainColumnId ? 'title-column' : c.type === 'date' ? 'date-column' : ''} ${activeCell && rows.some(r => `${r.id}:${c.id}` === activeCell) ? 'active-column' : ''}`}><span className="column-type">{c.id === sheet.mainColumnId ? '↳' : c.type === 'status' ? '◉' : c.type === 'date' ? '▦' : 'Aa'}</span><input title={c.id === sheet.mainColumnId ? 'メイン列：行の親子関係を表示します' : c.name} aria-label={`列名: ${c.name}${c.id === sheet.mainColumnId ? '（メイン列）' : ''}`} value={c.name} onChange={e => update(s => ({ ...s, columns: s.columns.map(col => col.id === c.id ? { ...col, name: e.target.value } : col) }))} /><ChevronDown size={12} /><span className="column-resize" role="separator" aria-label={`${c.name}の列幅を変更`} aria-orientation="vertical" onMouseDown={e => resizeColumn(e, c)} /></th>)}<th className="add-column"><button aria-label="列を追加" onClick={() => { setName(''); setPanel('column') }}><Plus size={16} /></button></th></tr></thead><tbody>{outline.map(({ row: r, depth, hasChildren }, index) => <tr key={r.id} className={selected.has(r.id) ? 'selected-row' : ''}><td className="check-cell"><input type="checkbox" aria-label={`${index + 1}行目を選択`} checked={selected.has(r.id)} onChange={e => setSelected(prev => { const next = new Set(prev); if (e.target.checked) next.add(r.id); else next.delete(r.id); return next })} /></td><td className={`row-number ${focusedRowId === r.id ? 'active-row-number' : ''}`}>{index + 1}</td>{sheet.columns.map(c => { const key = `${r.id}:${c.id}`; const value = r.cells[c.id] ?? ''; return <GridCell key={c.id} column={c} value={value} label={`${index + 1}行目 ${c.name}`} active={activeCell === key} autoEdit={newCell === key} entry={!activeCell && index === 0 && c.id === sheet.columns[0].id} main={c.id === sheet.mainColumnId} depth={depth} hasChildren={hasChildren} expanded={Boolean(query || filter) || !r.collapsed} canToggle={!query && !filter} onSelect={() => { if (newCell !== key) setNewCell(null); setActiveCell(key) }} onCommit={value => cell(r.id, c.id, value)} onToggle={() => update(s => ({ ...s, rows: s.rows.map(row => row.id === r.id ? { ...row, collapsed: !row.collapsed } : row) }))} onIndent={direction => { if (selected.size === 0 || (selected.size === 1 && selected.has(r.id))) indent(direction, r.id) }} onNavigate={(key, backwards) => navigateCell(index, c.id, key, backwards)} /> })}<td /></tr>)}</tbody></table>{rows.length === 0 && <div className="empty"><Table2 size={28} /><h3>{query || filter ? '一致する行がありません' : 'ここから、はじめましょう'}</h3><p>{query || filter ? '検索やフィルターの条件を変えてみてください。' : '行を追加して、最初のアイデアを書き留めましょう。'}</p></div>}<button className="add-row" onClick={addRow}><Plus size={15} />新しい行を追加</button></div>
        <div className="table-footer"><span>{rows.length} 件のレコード{selected.size > 0 && ` · ${selected.size} 件選択中`}</span><span><CheckCheck size={13} />{completed} 件完了<span className="footer-separator">|</span>F2：編集 · Ctrl＋[ / ]：階層を変更</span></div>
        <nav className="sheet-tabs" aria-label="シート">{workspace.sheets.map(s => <button key={s.id} className={`sheet-tab ${s.id === sheet.id ? 'active' : ''}`} aria-current={s.id === sheet.id ? 'page' : undefined} onClick={() => switchSheet(s.id)}><SheetIcon name={s.icon} size={14} /><span>{s.name}</span><span className="sheet-tab-count">{s.rows.length}</span></button>)}<button className="sheet-tab-add" aria-label="シートを追加" onClick={() => { setName(''); setPanel('sheet') }}><Plus size={17} /></button></nav>
      </div>
    </main>
    {panel === 'menu' && <div className="menu-popover"><button onClick={exportCSV}><Download size={16} />表示中の行をCSVで書き出す</button><button onClick={() => setPanel(null)}><X size={16} />閉じる</button></div>}
    {(panel === 'sheet' || panel === 'column') && <div className="modal-backdrop" onClick={() => setPanel(null)}><form className="modal" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); if (!name.trim()) return; if (panel === 'sheet') { const next = createSheet(name.trim()); setWorkspace(w => ({ ...w, sheets: [...w.sheets, next] })); switchSheet(next.id) } else { update(s => ({ ...s, columns: [...s.columns, { id: uid(), name: name.trim(), type: columnType }] })); setPanel(null) } }}><div className="modal-heading"><h2>{panel === 'sheet' ? '新しいシート' : '列を追加'}</h2><button type="button" aria-label="閉じる" onClick={() => setPanel(null)}><X size={18} /></button></div><p>{panel === 'sheet' ? '新しいアイデアのための、まっさらな場所。' : '管理したい情報に合わせて、列を増やしましょう。'}</p><label>名前<input autoFocus required maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder={panel === 'sheet' ? '例：旅の計画' : '例：担当者'} /></label>{panel === 'column' && <label>データの種類<select value={columnType} onChange={e => setColumnType(e.target.value as Column['type'])}><option value="text">テキスト</option><option value="status">ステータス</option><option value="date">日付</option></select></label>}<button className="primary" type="submit"><Check size={16} />作成する</button></form></div>}
  </div>
}
