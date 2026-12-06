import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, Check, CheckCheck, ChevronDown, ChevronRight, Download, Folder, IndentIncrease, IndentDecrease, LayoutGrid, LayoutTemplate, List, ListFilter, MessageCircle, MoreHorizontal, PanelLeftClose, Plus, Search, Table2, Trash2, X } from 'lucide-react'
import { cellValue, columnTypes, createSheet, seed, uid, type Column, type Row, type Sheet, type Workspace, type WorkspaceContents } from './data'
import { sumChildDurations } from './duration'
import { localRepository, toCSV } from './repository'
import { WorkspaceConflict } from './serverRepository'
import GridCell from './GridCell'
import CodePanel from './CodePanel'
import RulesTable from './RulesTable'
import { evaluateCode } from './evaluateCode'
import { normalizeCode, type SheetCode } from './codeRules'
import DropdownListEditor from './DropdownListEditor'
import ThreadPanel from './ThreadPanel'
import { parsePath, workspacePath, type ItemRoute } from './routing'
import { changeIndent, deleteRows, moveSibling, previousSibling, visibleRows } from './hierarchy'

const emptySheet: Sheet = { id: '', name: '', description: '', icon: 'table', mainColumnId: '', columns: [], rows: [] }
const emptyCode: SheetCode = { blocks: [], outputModes: {} }
function normalizeWorkspaceCode(workspace: Workspace): Workspace {
  let changed = false
  const normalizeSheets = (sheets: Sheet[]) => sheets.map(sheet => {
    if (!sheet.code) return sheet
    const code = normalizeCode(sheet.code)
    if (code === sheet.code) return sheet
    changed = true
    return { ...sheet, code }
  })
  const sheets = normalizeSheets(workspace.sheets)
  const workspaces = workspace.workspaces?.map(item => ({ ...item, sheets: normalizeSheets(item.sheets) }))
  return changed ? { ...workspace, sheets, workspaces } : workspace
}
const defaultWorkspaceName = 'My Workspace'
const sheetDragType = 'application/x-table-note-sheet'
const MIN_COLUMN_WIDTH = 80
const columnWidth = (column: Column, mainColumnId: string) => column.width ?? (column.id === mainColumnId ? 250 : column.type === 'date' ? 135 : 150)
const serverSaveError = 'Could not save to the server.'
type ServerWorkspace = { workspace: Workspace; save(workspace: Workspace): Promise<void> }
export default function App({ server }: { server?: ServerWorkspace }) {
  const [initial] = useState(() => { try { return { workspace: normalizeWorkspaceCode(server?.workspace ?? localRepository.load()), error: '' } } catch { return { workspace: seed(), error: 'Could not load saved data. Autosave is paused to protect your data.' } } })
  const [savedWorkspace, setDocument] = useState<Workspace>(initial.workspace)
  const [path, setPath] = useState(() => window.location.pathname)
  const route = parsePath(path)
  const workspaceId = route.kind === 'workspace' ? route.workspaceId : null
  const item = route.kind === 'workspace' ? route.item : undefined
  const [homeView, setHomeView] = useState<'icons' | 'list'>('icons')
  const namedWorkspace = savedWorkspace.workspaces?.find(item => item.id === workspaceId)
  const workspaceExists = workspaceId === '' ? !savedWorkspace.defaultWorkspaceDeleted : Boolean(namedWorkspace)
  const workspace: WorkspaceContents = namedWorkspace ?? (workspaceExists ? savedWorkspace : { sheets: [] })
  const primaryName = savedWorkspace.defaultWorkspaceName ?? defaultWorkspaceName
  const workspaceName = namedWorkspace?.name ?? primaryName
  const setWorkspace = (update: (current: WorkspaceContents) => WorkspaceContents) => {
    setDocument(current => workspaceId
      ? { ...current, workspaces: current.workspaces?.map(item => item.id === workspaceId ? { ...item, ...update(item) } : item) }
      : { ...current, ...update(current) })
  }
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState<'' | 'asc' | 'desc'>('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [panel, setPanel] = useState<'workspace' | 'rename-workspace' | 'sheet' | 'folder' | 'column' | 'filter' | 'menu' | 'code' | null>(null)
  const [workspaceMenu, setWorkspaceMenu] = useState<string | null>(null)
  const [renamingWorkspace, setRenamingWorkspace] = useState('')
  const [name, setName] = useState('')
  const [createIn, setCreateIn] = useState('')
  const [closedFolders, setClosedFolders] = useState<Set<string>>(new Set())
  const [treeMenu, setTreeMenu] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [columnType, setColumnType] = useState<Column['type']>('text')
  const [sumChildren, setSumChildren] = useState(false)
  const [columnListId, setColumnListId] = useState('')
  const [listConfirmed, setListConfirmed] = useState(false)
  const [listOrigin, setListOrigin] = useState<{ path: string; fromColumn: boolean } | null>(null)
  const [threadRowId, setThreadRowId] = useState<string | null>(null)
  const threadTrigger = useRef<HTMLElement | null>(null)
  const threadComposer = useRef<HTMLTextAreaElement>(null)
  const [originalColumnType, setOriginalColumnType] = useState<Column['type'] | null>(null)
  const columnNameInput = useRef<HTMLInputElement>(null)
  const columnTypeInput = useRef<HTMLButtonElement>(null)
  const columnListInput = useRef<HTMLSelectElement>(null)
  const restoreListFocus = useRef(false)
  const createListButton = useRef<HTMLButtonElement>(null)
  const saveColumnButton = useRef<HTMLButtonElement>(null)
  const [editingColumn, setEditingColumn] = useState<string | null>(null)
  const [headerColumn, setHeaderColumn] = useState<string | null>(null)
  const draggedColumn = useRef<string | null>(null)
  const [columnDrop, setColumnDrop] = useState<{ id: string; after: boolean } | null>(null)
  const draggedRow = useRef<Row | null>(null)
  const [rowDrop, setRowDrop] = useState<{ id: string; after: boolean } | null>(null)
  const headers = useRef(new Map<string, HTMLTableCellElement>())
  const [sidebar, setSidebar] = useState(true)
  const [error, setError] = useState(initial.error)
  const [saved, setSaved] = useState(Boolean(server))
  const [saveAttempt, setSaveAttempt] = useState(0)
  const saveQueue = useRef(Promise.resolve())
  const [activeCell, setActiveCell] = useState<string | null>(null)
  const [rangeAnchor, setRangeAnchor] = useState<string | null>(null)
  const rangeDrag = useRef<string | null>(null)
  const [newCell, setNewCell] = useState<string | null>(null)
  const stopResizing = useRef<(() => void) | null>(null)
  useEffect(() => () => stopResizing.current?.(), [])
  useEffect(() => {
    const stop = () => { rangeDrag.current = null }
    window.addEventListener('mouseup', stop)
    window.addEventListener('blur', stop)
    return () => {
      window.removeEventListener('mouseup', stop)
      window.removeEventListener('blur', stop)
    }
  }, [])
  const isRulesView = item?.kind === 'rules'
  const matchingSheets = item?.kind === 'sheet' || isRulesView ? workspace.sheets.filter(s => s.id === item.id) : []
  const selectedSheet = matchingSheets.length === 1 ? matchingSheets[0] : undefined
  const sheet = selectedSheet ?? emptySheet
  const durationTotals = useMemo(() => new Map(sheet.columns
    .filter(column => column.type === 'duration' && column.sumChildren)
    .map(column => [column.id, sumChildDurations(sheet.rows, column.id)])), [sheet.columns, sheet.rows])
  const code = useMemo(() => evaluateCode(sheet, (row, column) => durationTotals.get(column.id)?.get(row.id) ?? cellValue(row, column)), [sheet, durationTotals])
  const displayedValue = (row: Row, column: Column) => code.values.get(row.id)?.get(column.id) ??
    (code.modes.has(column.id) ? '' : durationTotals.get(column.id)?.get(row.id) ?? cellValue(row, column))
  const sheetIsEmpty = sheet.rows.length === 0
  const firstRow = useMemo<Row>(() => ({ id: uid(), parentId: null, collapsed: false, cells: {} }), [workspaceId, sheet.id, sheetIsEmpty])
  const showFirstRow = Boolean(selectedSheet) && sheetIsEmpty && !query && !filter
  const threadRow = sheet.rows.find(row => row.id === threadRowId) ?? (showFirstRow && firstRow.id === threadRowId ? firstRow : undefined)
  const folders = workspace.folders ?? []
  const lists = workspace.lists ?? []
  const openedList = item?.kind === 'list' ? lists.find(list => list.id === item.id) : undefined
  const routeError = route.kind === 'invalid' ? 'Page not found.'
    : route.kind !== 'workspace' ? ''
    : !workspaceExists ? 'Workspace not found.'
    : (item?.kind === 'sheet' || isRulesView) && !selectedSheet ? 'Sheet not found.'
    : item?.kind === 'list' && !openedList ? 'Dropdown list not found.'
    : ''
  const optionsFor = (column: Column) => lists.find(list => list.id === column.listId)?.options ?? []
  const editableTypes: ReadonlyArray<{ value: Column['type']; label: string }> =
    sheet.columns.some(c => c.id === editingColumn && c.type === 'date')
      ? [...columnTypes, { value: 'date', label: 'Date (legacy)' }]
      : columnTypes
  const statusColumn = sheet.columns.find(c => c.type === 'status')
  useEffect(() => {
    if (headerColumn && panel === null && !openedList) headers.current.get(headerColumn)?.focus()
  }, [headerColumn, panel, openedList])
  useEffect(() => {
    if (panel !== 'column' || !restoreListFocus.current) return
    restoreListFocus.current = false
    columnListInput.current?.focus()
  }, [panel])
  useEffect(() => {
    if (initial.error) return
    if (!server) {
      try {
        localRepository.save(savedWorkspace)
        setSaved(true)
        setError('')
      } catch {
        setError('Could not save to this browser. Export a CSV to keep a copy.')
        setSaved(false)
      }
      return
    }
    let current = true
    saveQueue.current = saveQueue.current.then(async () => {
      if (!current) return
      try {
        await server.save(savedWorkspace)
        if (current) {
          setSaved(true)
          setError('')
        }
      } catch (error) {
        if (!current) return
        setSaved(false)
        setError(error instanceof WorkspaceConflict
          ? 'This workspace was updated in another tab or on another device. Copy any unsaved changes, then reload.'
          : serverSaveError)
      }
    })
    return () => { current = false }
  }, [savedWorkspace, initial.error, server, saveAttempt])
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
  const updateRow = (rowId: string, change: (row: Row) => Row) => update(s => {
    if (rowId === firstRow.id && s.rows.length === 0) {
      return { ...s, rows: [change(firstRow)] }
    }
    return { ...s, rows: s.rows.map(r => r.id === rowId ? change(r) : r) }
  })
  const cell = (rowId: string, colId: string, value: string) => updateRow(rowId, row => ({ ...row, cells: { ...row.cells, [colId]: value } }))
  const postToRow = (rowId: string, text: string) => {
    const post = { id: uid(), text, createdAt: new Date().toISOString() }
    updateRow(rowId, row => ({ ...row, posts: [...(row.posts ?? []), post] }))
  }
  const closeThread = () => {
    setThreadRowId(null)
    threadTrigger.current?.focus()
    threadTrigger.current = null
  }
  const openThread = (rowId: string, trigger: HTMLElement) => {
    threadTrigger.current = trigger
    if (threadRowId === rowId) threadComposer.current?.focus()
    else setThreadRowId(rowId)
  }
  const outline = showFirstRow ? [{ row: firstRow, depth: 0, hasChildren: false }] : visibleRows(sheet, query, filter, sort)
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
    const extending = backwards && key.startsWith('Arrow')
    if (!extending) setRangeAnchor(null)
    if (key === 'PageUp') {
      setNewCell(null)
      setHeaderColumn(columnId)
      return
    }
    if (showFirstRow && (key === 'Insert' || key === 'Enter')) {
      if (key === 'Insert') {
        update(s => s.rows.length ? s : { ...s, rows: [firstRow] })
        setActiveCell(`${firstRow.id}:${columnId}`)
        setNewCell(`${firstRow.id}:${columnId}`)
      }
      return
    }
    if (key === 'Insert' || (key === 'Enter' && !backwards && rowIndex === rows.length - 1)) {
      const reference = rows[rowIndex]
      if (!reference) return
      const above = key === 'Insert' ? rows[rowIndex - 1] : undefined
      const id = uid()
      update(s => {
        const index = s.rows.findIndex(r => r.id === (above ?? reference).id)
        if (index < 0) return s
        const next = [...s.rows]
        next.splice(key === 'Insert' && !above ? index : index + 1, 0, { id, parentId: (above ?? reference).parentId, collapsed: false, cells: Object.fromEntries(s.columns.map(c => [c.id, ''])) })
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
    if (rows[row] && sheet.columns[col]) {
      if (extending) setRangeAnchor(anchor => anchor ?? `${rows[rowIndex].id}:${columnId}`)
      setActiveCell(`${rows[row].id}:${sheet.columns[col].id}`)
    }
  }
  const rangePosition = (key: string | null) => {
    const [rowId, columnId] = key?.split(':') ?? []
    return { row: rows.findIndex(row => row.id === rowId), column: sheet.columns.findIndex(column => column.id === columnId) }
  }
  const rangeStart = rangePosition(rangeAnchor)
  const rangeEnd = rangePosition(activeCell)
  const hasRange = !headerColumn && rangeAnchor !== activeCell &&
    Math.min(rangeStart.row, rangeStart.column, rangeEnd.row, rangeEnd.column) >= 0
  const canReorderRows = !showFirstRow && !query && !filter && !sort
  let rowDropIndex = rowDrop ? outline.findIndex(({ row }) => row.id === rowDrop.id) : -1
  if (rowDrop?.after && rowDropIndex >= 0) {
    const depth = outline[rowDropIndex].depth
    while (outline[rowDropIndex + 1]?.depth > depth) rowDropIndex++
  }
  const stopRowDrag = () => { draggedRow.current = null; setRowDrop(null) }
  const resetItemUI = useCallback(() => {
    stopResizing.current?.()
    setQuery('')
    setFilter('')
    setSort('')
    setSelected(new Set())
    setPanel(null)
    setTreeMenu(null)
    setDropTarget(null)
    setListOrigin(null)
    setOriginalColumnType(null)
    restoreListFocus.current = false
    setThreadRowId(null)
    threadTrigger.current = null
    setHeaderColumn(null)
    setActiveCell(null)
    setRangeAnchor(null)
    rangeDrag.current = null
    setNewCell(null)
  }, [])
  useEffect(() => {
    const onPopState = () => {
      resetItemUI()
      setWorkspaceMenu(null)
      setClosedFolders(new Set())
      setSidebar(true)
      setPath(window.location.pathname)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [resetItemUI])
  const navigate = (next: string, replace = false) => {
    if (next === window.location.pathname) return
    if (replace) window.history.replaceState(null, '', next)
    else window.history.pushState(null, '', next)
    resetItemUI()
    setPath(next)
  }
  const navigateInWorkspace = (target?: ItemRoute, replace = false) => {
    if (workspaceId !== null) navigate(workspacePath(workspaceId, target), replace)
  }
  const switchSheet = (id: string) => navigateInWorkspace({ kind: 'sheet', id })
  const afterSheetDeletion = (next?: Sheet) =>
    navigateInWorkspace(next && { kind: 'sheet', id: next.id }, true)
  const openColumn = (column?: Column) => {
    setEditingColumn(column?.id ?? null)
    setName(column?.name ?? '')
    setColumnType(column?.type ?? 'text')
    setSumChildren(column?.sumChildren ?? false)
    setOriginalColumnType(null)
    setColumnListId(column?.listId ?? '')
    setListConfirmed(false)
    if (column) setHeaderColumn(column.id)
    setPanel('column')
  }
  const deleteColumn = (column: Column) => {
    if (sheet.columns.length <= 1) return
    if (!window.confirm(`Delete column “${column.name}” and all its cell values?`)) return

    const index = sheet.columns.findIndex(item => item.id === column.id)
    const columns = sheet.columns.filter(item => item.id !== column.id)
    const nextColumn = columns[index] ?? columns[columns.length - 1]
    update(current => ({
      ...current,
      columns,
      mainColumnId: current.mainColumnId === column.id ? columns[0].id : current.mainColumnId,
      rows: current.rows.map(row => {
        if (!Object.hasOwn(row.cells, column.id)) return row
        const cells = { ...row.cells }
        delete cells[column.id]
        return { ...row, cells }
      }),
    }))
    if (statusColumn?.id === column.id) setFilter('')
    setNewCell(null)
    setHeaderColumn(nextColumn.id)
    setPanel(null)
  }
  const openList = (id: string, fromColumn = false) => {
    const origin = listOrigin ?? { path, fromColumn }
    navigateInWorkspace({ kind: 'list', id })
    setListOrigin(origin)
    setPanel(null)
    setTreeMenu(null)
  }
  const origin = listOrigin && parsePath(listOrigin.path)
  const originItem = origin && origin.kind === 'workspace' ? origin.item : undefined
  const listReturnsToSheet = originItem?.kind === 'sheet' && workspace.sheets.some(s => s.id === originItem.id)
  const closeList = (replace = false) => {
    if (listOrigin && listReturnsToSheet) {
      navigate(listOrigin.path, replace)
      if (listOrigin.fromColumn) {
        restoreListFocus.current = true
        setPanel('column')
      }
    } else {
      navigateInWorkspace(undefined, replace)
      setSidebar(true)
    }
  }
  const createList = (fromColumn = false) => {
    const list = { id: uid(), name: (fromColumn && name.trim()) || 'New list', options: [] }
    setSaved(false)
    setWorkspace(w => ({ ...w, lists: [...(w.lists ?? []), list] }))
    if (fromColumn) {
      setColumnListId(list.id)
      setListConfirmed(true)
    }
    openList(list.id, fromColumn)
  }
  const navigateHeader = (event: React.KeyboardEvent, column: Column, index: number) => {
    switch (event.key) {
      case 'F2':
      case 'Enter':
        event.preventDefault()
        openColumn(column)
        break
      case 'Delete':
        event.preventDefault()
        deleteColumn(column)
        break
      case 'ArrowLeft':
      case 'ArrowRight': {
        event.preventDefault()
        const next = sheet.columns[index + (event.key === 'ArrowLeft' ? -1 : 1)]
        if (next) setHeaderColumn(next.id)
        break
      }
      case 'ArrowDown':
      case 'PageDown': {
        const row = rows.find(r => r.id === focusedRowId) ?? rows[0]
        if (!row) break
        event.preventDefault()
        setActiveCell(`${row.id}:${column.id}`)
        setHeaderColumn(null)
        break
      }
    }
  }
  const openWorkspace = (id: string | null) => {
    navigate(id === null ? '/' : workspacePath(id))
    setWorkspaceMenu(null)
    setSidebar(true)
    setClosedFolders(new Set())
  }
  const openCreate = (kind: 'workspace' | 'sheet' | 'folder', folderId = '') => {
    setName('')
    setCreateIn(folderId)
    setTreeMenu(null)
    setWorkspaceMenu(null)
    setPanel(kind)
  }
  const renameWorkspace = (id: string, title: string) => {
    setRenamingWorkspace(id)
    setName(title)
    setWorkspaceMenu(null)
    setPanel('rename-workspace')
  }
  const deleteWorkspace = (id: string, title: string) => {
    if (!window.confirm(`Delete “${title}”? Its folders, sheets, and dropdown lists will also be deleted.`)) return
    setWorkspaceMenu(null)
    setSaved(false)
    setDocument(current => id
      ? { ...current, workspaces: current.workspaces?.filter(item => item.id !== id) }
      : { ...current, defaultWorkspaceName: undefined, defaultWorkspaceDeleted: true, sheets: [], folders: [], lists: [] })
  }
  const toggleFolder = (id: string) => setClosedFolders(previous => {
    const next = new Set(previous)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const deleteFolder = (id: string, folderName: string) => {
    const removed = new Set([id])
    const pending = [id]
    for (const parentId of pending) {
      for (const child of folders.filter(folder => folder.parentId === parentId)) {
        removed.add(child.id)
        pending.push(child.id)
      }
    }
    const isInside = (s: Sheet) => Boolean(s.folderId && removed.has(s.folderId))
    const count = workspace.sheets.filter(isInside).length
    const contents = removed.size > 1 || count ? ` Its subfolders and sheets will also be deleted.` : ''
    if (!window.confirm(`Delete folder “${folderName}”?${contents}`)) return
    const remaining = workspace.sheets.filter(s => !isInside(s))
    setSaved(false)
    setTreeMenu(null)
    setWorkspace(w => ({
      ...w,
      folders: w.folders?.filter(folder => !removed.has(folder.id)),
      sheets: remaining,
    }))
    if (selectedSheet && isInside(selectedSheet)) afterSheetDeletion(remaining[0])
  }
  const deleteSheet = (target: Sheet) => {
    if (!window.confirm(`Delete sheet “${target.name}”? Its rows and columns will also be deleted.`)) return
    const remaining = workspace.sheets.filter(s => s.id !== target.id)
    const index = workspace.sheets.indexOf(target)
    setSaved(false)
    setTreeMenu(null)
    setWorkspace(w => ({ ...w, sheets: remaining }))
    if (selectedSheet === target) afterSheetDeletion(remaining[index] ?? remaining.at(-1))
  }
  const deleteList = (id: string, title: string) => {
    const used = workspace.sheets.some(s => s.columns.some(column => column.listId === id))
    const linked = used ? ' Columns using this list will be unlinked. Existing cell values will be kept.' : ''
    if (!window.confirm(`Delete dropdown list “${title}”?${linked}`)) return
    setSaved(false)
    setTreeMenu(null)
    setWorkspace(w => ({
      ...w,
      lists: w.lists?.filter(list => list.id !== id),
      sheets: w.sheets.map(s => s.columns.some(column => column.listId === id)
        ? { ...s, columns: s.columns.map(column => column.listId === id ? { ...column, listId: undefined } : column) }
        : s),
    }))
    if (columnListId === id) {
      setColumnListId('')
      setListConfirmed(false)
    }
    if (statusColumn?.listId === id) setFilter('')
    if (openedList?.id === id) closeList(true)
  }
  const treeMenuButton = (key: string, label: string) =>
    <button type="button" className="tool" title={label} aria-label={label} aria-expanded={treeMenu === key} onClick={() => setTreeMenu(treeMenu === key ? null : key)}><MoreHorizontal size={16} /></button>
  const treeActions = (key: string, actions: React.ReactNode) => treeMenu === key &&
    <div className="folder-menu" onKeyDown={event => { if (event.key === 'Escape') setTreeMenu(null) }}>{actions}</div>
  const submitCreate = (event: React.FormEvent) => {
    event.preventDefault()
    const title = name.trim()
    if (!title) return
    setSaved(false)
    if (panel === 'workspace') {
      const item = { id: uid(), name: title, sheets: [] }
      setDocument(current => ({ ...current, workspaces: [...(current.workspaces ?? []), item] }))
    } else if (panel === 'rename-workspace') {
      setDocument(current => renamingWorkspace
        ? { ...current, workspaces: current.workspaces?.map(item => item.id === renamingWorkspace ? { ...item, name: title } : item) }
        : { ...current, defaultWorkspaceName: title })
    } else if (panel === 'folder') {
      const folder = { id: uid(), name: title, parentId: createIn || undefined }
      if (folder.parentId && closedFolders.has(folder.parentId)) toggleFolder(folder.parentId)
      setWorkspace(w => ({ ...w, folders: [...(w.folders ?? []), folder] }))
    } else if (panel === 'sheet') {
      const next = { ...createSheet(title), folderId: createIn || undefined }
      if (next.folderId && closedFolders.has(next.folderId)) toggleFolder(next.folderId)
      setWorkspace(w => ({ ...w, sheets: [...w.sheets, next] }))
      switchSheet(next.id)
    } else if (editingColumn) {
      const listId = columnType === 'status' ? columnListId || undefined : undefined
      update(s => ({ ...s, columns: s.columns.map(c => c.id === editingColumn ? { ...c, name: title, type: columnType, listId, sumChildren: columnType === 'duration' && sumChildren || undefined } : c) }))
      if (editingColumn === statusColumn?.id && (columnType !== 'status' || listId !== statusColumn.listId)) setFilter('')
    } else {
      const column = { id: uid(), name: title, type: columnType, listId: columnType === 'status' ? columnListId || undefined : undefined, sumChildren: columnType === 'duration' && sumChildren || undefined }
      update(s => ({ ...s, columns: [...s.columns, column] }))
    }
    setPanel(null)
  }
  const dropProps = (folderId = '') => ({
    onDragOver(event: React.DragEvent) {
      if (!event.dataTransfer.types.includes(sheetDragType)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      setDropTarget(folderId)
    },
    onDragLeave(event: React.DragEvent) {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
        setDropTarget(previous => previous === folderId ? null : previous)
      }
    },
    onDrop(event: React.DragEvent) {
      const id = event.dataTransfer.getData(sheetDragType)
      if (!id) return
      event.preventDefault()
      setDropTarget(null)
      const source = workspace.sheets.find(s => s.id === id)
      if (!source || (source.folderId ?? '') === folderId) return
      const folder = folderId || undefined
      setSaved(false)
      setWorkspace(w => ({ ...w, sheets: w.sheets.map(s => s.id === id ? { ...s, folderId: folder } : s) }))
      if (folder && closedFolders.has(folder)) toggleFolder(folder)
    },
  })
  const renderTree = (parentId?: string): React.ReactNode => <>
    {folders.filter(folder => folder.parentId === parentId).map(folder => {
      const open = !closedFolders.has(folder.id)
      const menuKey = `folder:${folder.id}`
      return <div key={folder.id}>
        <div className={`folder-row ${dropTarget === folder.id ? 'drop-target' : ''}`} {...dropProps(folder.id)}>
          <button className="nav-item" aria-expanded={open} onClick={() => toggleFolder(folder.id)}>
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}<Folder size={16} /><span>{folder.name}</span>
          </button>
          {treeMenuButton(menuKey, `Options for ${folder.name}`)}
        </div>
        {treeActions(menuKey, <>
          <button className="tool" onClick={() => openCreate('folder', folder.id)}><Folder size={14} />Create folder</button>
          <button className="tool" onClick={() => openCreate('sheet', folder.id)}><Table2 size={14} />Create sheet</button>
          <button className="tool danger" onClick={() => deleteFolder(folder.id, folder.name)}><Trash2 size={14} />Delete folder</button>
        </>)}
        {open && <div className="folder-sheets">{renderTree(folder.id)}</div>}
      </div>
    })}
    {workspace.sheets.filter(s => s.folderId === parentId).map(s => (
      <div key={s.id}>
        <div className="folder-row">
          <button draggable className={`nav-item ${s.id === selectedSheet?.id ? 'active' : ''}`} aria-current={s.id === selectedSheet?.id ? 'page' : undefined} onClick={() => switchSheet(s.id)} onDragStart={event => {
            event.dataTransfer.setData(sheetDragType, s.id)
            event.dataTransfer.effectAllowed = 'move'
          }} onDragEnd={() => setDropTarget(null)}><Table2 size={16} /><span>{s.name}</span></button>
          {treeMenuButton(`sheet:${s.id}`, `Sheet options for ${s.name}`)}
        </div>
        {treeActions(`sheet:${s.id}`, <button className="tool danger" onClick={() => deleteSheet(s)}><Trash2 size={14} />Delete sheet</button>)}
      </div>
    ))}
  </>
  const addRow = () => {
    const row = sheetIsEmpty ? firstRow : {
      id: uid(), parentId: null, collapsed: false,
      cells: Object.fromEntries(sheet.columns.map(c => [c.id, ''])),
    }
    update(s => ({ ...s, rows: [...s.rows, row] }))
    setQuery('')
    setFilter('')
    setSort('')
    setHeaderColumn(null)
    setActiveCell(`${row.id}:${sheet.mainColumnId}`)
  }
  const exportCSV = () => {
    const exportRows = showFirstRow ? [] : rows.map(row => ({
      cells: Object.fromEntries(sheet.columns.map(column => [column.id, displayedValue(row, column)])),
    }))
    const url = URL.createObjectURL(new Blob([toCSV(sheet.columns, exportRows)], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${sheet.name}.csv`
    link.click()
    URL.revokeObjectURL(url)
    setPanel(null)
  }
  // Keep counting completed rows in workspaces created with the Japanese sample data.
  const completed = statusColumn ? sheet.rows.filter(r => ['Done', '完了'].includes(r.cells[statusColumn.id])).length : 0
  const rowCount = showFirstRow ? 0 : rows.length
  const threadLabel = threadRow && (threadRow.cells[sheet.mainColumnId]?.trim() || `Row ${Math.max(1, sheet.rows.indexOf(threadRow) + 1)}`)
  const primaryItem = savedWorkspace.defaultWorkspaceDeleted ? [] : [{ id: '', name: primaryName, sheets: savedWorkspace.sheets }]
  const workspaceItems = [...primaryItem, ...(savedWorkspace.workspaces ?? [])]
  const saveError = error && <div className="error-banner" role="alert">{error} {error === serverSaveError && <button className="tool" onClick={() => setSaveAttempt(attempt => attempt + 1)}>Retry saving</button>}</div>
  if (routeError) return <main className="page">
    {saveError}
    <h1 role="alert">{routeError}</h1>
    {workspaceExists && <button className="tool" onClick={() => openWorkspace(workspaceId)}>Back to workspace</button>}
    <button className="tool" onClick={() => openWorkspace(null)}>All workspaces</button>
  </main>

  return <>
    {workspaceId === null ? <main className="workspace-home">
      <header className="home-header">
        <div className="brand"><Table2 size={22} />Table Note</div>
      </header>
      {saveError}
      <section className="home-content" aria-labelledby="workspace-heading">
        <div className="home-toolbar">
          <h1 id="workspace-heading">Workspaces</h1>
          <div className="home-controls">
            <div className="view-toggle" role="group" aria-label="View">
              <button type="button" aria-pressed={homeView === 'icons'} onClick={() => setHomeView('icons')}><LayoutGrid size={16} />Icons</button>
              <button type="button" aria-pressed={homeView === 'list'} onClick={() => setHomeView('list')}><List size={16} />List</button>
            </div>
            <button className="primary" onClick={() => openCreate('workspace')}><Plus size={16} />Create workspace</button>
          </div>
        </div>
        <ul className={`workspace-list ${homeView}`}>
          {workspaceItems.map(item => <li key={item.id}>
            <button className="workspace-entry" aria-label={`${item.name} ${item.sheets.length} ${item.sheets.length === 1 ? 'sheet' : 'sheets'}`} onClick={() => openWorkspace(item.id)}>
              <LayoutTemplate size={homeView === 'icons' ? 46 : 20} /><span>{item.name}</span>
              <small>{item.sheets.length} Sheets</small>
            </button>
            <button className="tool workspace-options" aria-label={`Options for ${item.name}`} aria-expanded={workspaceMenu === item.id} onClick={() => setWorkspaceMenu(workspaceMenu === item.id ? null : item.id)}><MoreHorizontal size={18} /></button>
            {workspaceMenu === item.id && <div className="workspace-options-menu" onKeyDown={event => { if (event.key === 'Escape') setWorkspaceMenu(null) }}>
              <button className="tool" onClick={() => renameWorkspace(item.id, item.name)}>Rename</button>
              <button className="tool danger" onClick={() => deleteWorkspace(item.id, item.name)}><Trash2 size={14} />Delete workspace</button>
            </div>}
          </li>)}
        </ul>
        {workspaceItems.length === 0 && <p className="home-empty">No workspaces yet</p>}
      </section>
    </main> : <div className={`app ${sidebar ? '' : 'collapsed'}`}>
    <aside className="sidebar">
      <button className="tool workspace-back" onClick={() => openWorkspace(null)}><ArrowLeft size={15} />All workspaces</button>
      <button className="workspace-switch" aria-label="Close sidebar" onClick={() => setSidebar(false)}><LayoutTemplate size={17} /><span>{workspaceName}</span><PanelLeftClose size={16} /></button>
      <div className={`nav-label workspace-root ${dropTarget === '' ? 'drop-target' : ''}`} title="Drop a sheet here to move it out of a folder" {...dropProps()}>Workspace root</div>
      <div className="workspace-actions">
        <button className="tool" onClick={() => openCreate('folder')}><Folder size={15} />Create folder</button>
        <button className="tool" onClick={() => openCreate('sheet')}><Table2 size={15} />Create sheet</button>
      </div>
      <nav aria-label="Workspace items">{renderTree()}</nav>
      <section className="sidebar-lists" aria-labelledby="list-heading">
        <div className="nav-label"><span id="list-heading">Dropdown lists</span>
          <button className="tool" aria-label="Create dropdown list" title="Create dropdown list" onClick={() => createList(Boolean(listOrigin?.fromColumn))}><Plus size={15} /></button>
        </div>
        <nav aria-label="Dropdown lists">{lists.map(list => <div key={list.id}>
          <div className="folder-row">
            <button className={`nav-item ${openedList?.id === list.id ? 'active' : ''}`} aria-current={openedList?.id === list.id ? 'page' : undefined} onClick={() => openList(list.id, Boolean(listOrigin?.fromColumn))}><List size={15} /><span>{list.name}</span></button>
            {treeMenuButton(`list:${list.id}`, `List options for ${list.name}`)}
          </div>
          {treeActions(`list:${list.id}`, <button className="tool danger" onClick={() => deleteList(list.id, list.name)}><Trash2 size={14} />Delete dropdown list</button>)}
        </div>)}</nav>
      </section>
    </aside>
    <main>
      <header className="topbar"><div>{!sidebar && <button aria-label="Open sidebar" onClick={() => setSidebar(true)}><LayoutGrid size={17} />{workspaceName}</button>}{selectedSheet && <><Table2 size={14} /><span>{sheet.name}</span></>}</div><span className="save-state"><span className={error ? 'error-dot' : 'online-dot'} />{error ? 'Check save status' : saved ? 'All changes saved' : 'Saving…'}</span></header>
      <div className={`sheet-layout${panel === 'code' ? ' code-open' : ''}`}>
      <div className="page" key={path}>
        {saveError}
        {openedList ? <DropdownListEditor key={openedList.id} list={openedList} returnToColumn={listReturnsToSheet && Boolean(listOrigin?.fromColumn)} returnToSheet={listReturnsToSheet}
          onClose={() => closeList()}
          onChange={change => {
            setSaved(false)
            if (change.options && statusColumn?.listId === openedList.id && !change.options.includes(filter)) setFilter('')
            setWorkspace(w => ({ ...w, lists: w.lists?.map(list => list.id === openedList.id ? { ...list, ...change } : list) }))
          }}
        /> : selectedSheet && isRulesView ? <RulesTable sheet={sheet} back={() => switchSheet(sheet.id)} setEnabled={(id, enabled) => update(current => {
          const settings = current.code ?? emptyCode
          return { ...current, code: { ...settings, blocks: settings.blocks.map(block => block.id === id ? { ...block, enabled } : block) } }
        })} /> : selectedSheet ? <>
        <div className="page-heading"><Table2 size={17} /><input aria-label="Sheet name" className="sheet-title" value={sheet.name} maxLength={80} onChange={e => update(s => ({ ...s, name: e.target.value }))} /><input className="description" aria-label="Sheet description" placeholder="Sheet description" value={sheet.description} onChange={e => update(s => ({ ...s, description: e.target.value }))} /><button className="icon-button" aria-label="Sheet options" onClick={() => setPanel(panel === 'menu' ? null : 'menu')}><MoreHorizontal size={19} /></button></div>
        <div className="toolbar"><div className="toolbar-left"><button className="tool" aria-label="Indent row" title="Indent under the previous sibling (Ctrl+])" disabled={!hierarchyEditable || !targetId || !previousSibling(sheet.rows, targetId)} onClick={() => indent('in')}><IndentIncrease size={15} />Indent</button><button className="tool" aria-label="Outdent row" title="Outdent one level (Ctrl+[)" disabled={!hierarchyEditable || !target?.parentId} onClick={() => indent('out')}><IndentDecrease size={15} />Outdent</button><button className={filter ? 'tool active-tool' : 'tool'} onClick={() => setPanel(panel === 'filter' ? null : 'filter')}><ListFilter size={15} />Filter{filter && <span className="filter-dot" />}</button><button className={`tool ${sort ? 'active-tool' : ''}`} onClick={() => setSort(sort === '' ? 'asc' : sort === 'asc' ? 'desc' : '')}>{sort === 'asc' ? <ArrowUp size={15} /> : sort === 'desc' ? <ArrowDown size={15} /> : <ArrowUpDown size={15} />}Sort</button>{selected.size > 0 && <button className="tool danger" onClick={() => { update(s => ({ ...s, rows: deleteRows(s.rows, selected) })); setSelected(new Set()) }}><Trash2 size={14} />Delete {selected.size} {selected.size === 1 ? 'row' : 'rows'}</button>}<button type="button" className={panel === 'code' ? 'tool active-tool' : 'tool'} aria-expanded={panel === 'code'} onClick={() => setPanel(panel === 'code' ? null : 'code')}>Code</button><button type="button" className="tool" onClick={() => navigateInWorkspace({ kind: 'rules', id: sheet.id })}>Rules</button></div><div className="toolbar-right"><label className="search"><Search size={15} /><input id="table-search" placeholder="Search this sheet" value={query} onChange={e => setQuery(e.target.value)} />{query && <button aria-label="Clear search" onClick={() => setQuery('')}><X size={13} /></button>}</label><button className="primary" onClick={addRow}><Plus size={16} />Add row</button></div></div>
        {panel === 'filter' && <div className="filter-panel"><span>{statusColumn?.name ?? 'Status'}</span><select aria-label="Filter by dropdown value" value={filter} disabled={!statusColumn} onChange={e => setFilter(e.target.value)}><option value="">All</option>{statusColumn && optionsFor(statusColumn).map(option => <option key={option}>{option}</option>)}</select>{!statusColumn && <small>Add a dropdown column to use filters.</small>}<button className="tool" onClick={() => { setFilter(''); setPanel(null) }}>Clear</button></div>}
        <div className="table-wrap">
          <table style={{ width: 78 + sheet.columns.reduce((total, column) => total + columnWidth(column, sheet.mainColumnId), 0) }}>
            <colgroup>
              <col style={{ width: 18 }} />
              <col style={{ width: 28 }} />
              {sheet.columns.map(c => <col key={c.id} style={{ width: columnWidth(c, sheet.mainColumnId) }} />)}
              <col style={{ width: 32 }} />
            </colgroup>
            <thead><tr>
              <th className="row-gutter">
                {rows.length > 0 && !showFirstRow && <button
                  aria-label="Select all visible rows"
                  aria-pressed={rows.every(r => selected.has(r.id))}
                  onClick={() => setSelected(previous => {
                    const next = new Set(previous)
                    const allSelected = rows.every(row => next.has(row.id))
                    for (const row of rows) {
                      if (allSelected) next.delete(row.id)
                      else next.add(row.id)
                    }
                    return next
                  })}
                />}
              </th>
              <th className="thread-gutter" aria-label="Threads"><MessageCircle size={13} /></th>
              {sheet.columns.map((c, index) => <th
                key={c.id}
                ref={element => { if (element) headers.current.set(c.id, element); else headers.current.delete(c.id) }}
                tabIndex={headerColumn === c.id || (!rows.length && index === 0) ? 0 : -1}
                aria-label={`Column: ${c.name}`}
                className={`column-header ${headerColumn === c.id || activeCell?.endsWith(`:${c.id}`) ? 'active-column' : ''} ${columnDrop?.id === c.id ? (columnDrop.after ? 'column-drop-after' : 'column-drop-before') : ''}`}
                onFocus={() => setHeaderColumn(c.id)}
                onKeyDown={event => navigateHeader(event, c, index)}
                onDragOver={event => {
                  if (!draggedColumn.current) return
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'move'
                  const bounds = event.currentTarget.getBoundingClientRect()
                  setColumnDrop(draggedColumn.current === c.id ? null : { id: c.id, after: event.clientX >= bounds.left + bounds.width / 2 })
                }}
                onDragLeave={event => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setColumnDrop(null)
                }}
                onDrop={event => {
                  const sourceId = draggedColumn.current
                  if (!sourceId) return
                  event.preventDefault()
                  draggedColumn.current = null
                  setColumnDrop(null)
                  if (sourceId === c.id) return
                  const bounds = event.currentTarget.getBoundingClientRect()
                  const after = event.clientX >= bounds.left + bounds.width / 2
                  update(current => {
                    const source = current.columns.find(column => column.id === sourceId)
                    const columns = current.columns.filter(column => column.id !== sourceId)
                    const target = columns.findIndex(column => column.id === c.id)
                    if (!source || target < 0) return current
                    columns.splice(target + Number(after), 0, source)
                    return { ...current, columns }
                  })
                }}
              >
                <span className="column-drag" draggable title={`Drag to move ${c.name}`} onDragStart={event => {
                  draggedColumn.current = c.id
                  event.dataTransfer.setData('text/plain', c.name)
                  event.dataTransfer.effectAllowed = 'move'
                }} onDragEnd={() => { draggedColumn.current = null; setColumnDrop(null) }}>⋮⋮</span>
                <span className="column-type" aria-hidden="true">{{ text: 'Aa', status: '▾', checkbox: '☑', thread: '▤', date: '▦', duration: '◷' }[c.type]}</span>
                <button className="column-name" tabIndex={-1} title={`Edit ${c.name} (F2)`} onClick={() => openColumn(c)}>{c.name}</button>
                <span className="column-resize" role="separator" aria-label={`Resize ${c.name} column`} aria-orientation="vertical" onMouseDown={e => resizeColumn(e, c)} />
              </th>)}
              <th className="add-column"><button aria-label="Add column" onClick={() => openColumn()}><Plus size={16} /></button></th>
            </tr></thead>
            <tbody>{outline.map(({ row: r, depth, hasChildren }, index) => <tr key={r.id}
              className={`${selected.has(r.id) ? 'selected-row' : ''} ${rowDropIndex === index ? (rowDrop?.after ? 'row-drop-after' : 'row-drop-before') : ''}`}
              onDragOver={event => {
                const source = draggedRow.current
                if (!source) return
                if (!canReorderRows || source.id === r.id || source.parentId !== r.parentId) { setRowDrop(null); return }
                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'
                const bounds = event.currentTarget.getBoundingClientRect()
                setRowDrop({ id: r.id, after: event.clientY >= bounds.top + bounds.height / 2 })
              }}
              onDragLeave={event => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setRowDrop(target => target?.id === r.id ? null : target)
              }}
              onDrop={event => {
                const source = draggedRow.current
                if (!source) return
                event.preventDefault()
                stopRowDrag()
                if (!canReorderRows || source.id === r.id || source.parentId !== r.parentId) return
                const bounds = event.currentTarget.getBoundingClientRect()
                const after = event.clientY >= bounds.top + bounds.height / 2
                update(current => ({ ...current, rows: moveSibling(current.rows, source.id, r.id, after) }))
              }}>
              <td className="row-gutter">
                {!showFirstRow && <button
                  aria-label={`Select row ${index + 1}`}
                  aria-pressed={selected.has(r.id)}
                  draggable={canReorderRows}
                  title={canReorderRows ? 'Click to select or drag to move row' : 'Select row'}
                  onDragStart={event => {
                    draggedRow.current = r
                    setRangeAnchor(null)
                    event.dataTransfer.setData('text/plain', r.id)
                    event.dataTransfer.effectAllowed = 'move'
                  }}
                  onDragEnd={stopRowDrag}
                  onClick={() => setSelected(previous => {
                    const next = new Set(previous)
                    if (next.has(r.id)) next.delete(r.id)
                    else next.add(r.id)
                    return next
                  })}
                />}
              </td>
              <td className="thread-gutter">
                <button type="button" title="Open thread" aria-label={`Open thread for row ${index + 1}`} aria-expanded={threadRowId === r.id}
                  className={r.posts?.length ? 'has-posts' : undefined} onClick={event => {
                    if (threadRowId === r.id) closeThread()
                    else openThread(r.id, event.currentTarget)
                  }}
                ><MessageCircle size={14} /></button>
              </td>
              {sheet.columns.map((c, columnIndex) => {
                const key = `${r.id}:${c.id}`
                const total = durationTotals.get(c.id)?.get(r.id)
                return <GridCell key={c.id} column={c} options={c.type === 'status' ? optionsFor(c) : undefined} value={displayedValue(r, c)} calculated={total !== undefined && !code.modes.has(c.id)} label={`Row ${index + 1} ${c.name}`}
                  codeMode={code.modes.get(c.id)} manualValue={r.cells[c.id]} codeFormat={code.styles.get(r.id)?.get(c.id)}
                  active={!headerColumn && activeCell === key} autoEdit={newCell === key}
                  inRange={hasRange && index >= Math.min(rangeStart.row, rangeEnd.row) && index <= Math.max(rangeStart.row, rangeEnd.row) &&
                    columnIndex >= Math.min(rangeStart.column, rangeEnd.column) && columnIndex <= Math.max(rangeStart.column, rangeEnd.column)}
                  onRangeStart={extend => {
                    const anchor = extend ? rangeAnchor ?? activeCell ?? key : key
                    rangeDrag.current = anchor
                    setRangeAnchor(extend ? anchor : null)
                    setActiveCell(key)
                  }}
                  onRangeEnter={() => {
                    if (!rangeDrag.current) return
                    setRangeAnchor(rangeDrag.current)
                    setActiveCell(key)
                  }}
                  onRangeClear={() => setRangeAnchor(null)}
                  entry={!activeCell && index === 0 && c.id === sheet.columns[0].id}
                  autoFocus={showFirstRow && !activeCell && !headerColumn && index === 0 && c.id === sheet.columns[0].id}
                  main={c.id === sheet.mainColumnId} depth={depth} hasChildren={hasChildren}
                  expanded={Boolean(query || filter) || !r.collapsed} canToggle={!query && !filter}
                  onSelect={() => { if (newCell !== key) setNewCell(null); setHeaderColumn(null); setActiveCell(key) }}
                  onOpenThread={trigger => openThread(r.id, trigger)}
                  onCommit={value => cell(r.id, c.id, value)}
                  onToggle={() => update(s => ({ ...s, rows: s.rows.map(row => row.id === r.id ? { ...row, collapsed: !row.collapsed } : row) }))}
                  onIndent={direction => { if (selected.size === 0 || (selected.size === 1 && selected.has(r.id))) indent(direction, r.id) }}
                  onNavigate={(key, backwards) => navigateCell(index, c.id, key, backwards)}
                />
              })}
              <td />
            </tr>)}</tbody>
          </table>
          {rows.length === 0 && <div className="empty"><p>No matching rows</p></div>}
          <button className="add-row" onClick={addRow}><Plus size={15} />Add new row</button>
        </div>
        <div className="table-footer"><span>{rowCount} {rowCount === 1 ? 'row' : 'rows'}{selected.size > 0 && ` · ${selected.size} selected`}</span><span><CheckCheck size={13} />{completed} complete<span className="footer-separator">|</span>F2: Edit · Page Up: Column header</span></div>
        <nav className="sheet-tabs" aria-label="Sheets">{workspace.sheets.map(s => <button key={s.id} className={`sheet-tab ${s.id === selectedSheet?.id ? 'active' : ''}`} aria-current={s.id === selectedSheet?.id ? 'page' : undefined} onClick={() => switchSheet(s.id)}><Table2 size={14} /><span>{s.name}</span><span className="sheet-tab-count">{s.rows.length}</span></button>)}<button className="sheet-tab-add" title="Add sheet" aria-label="Add sheet" onClick={() => openCreate('sheet', sheet.folderId)}><Plus size={17} /></button></nav>
        </> : <div className="empty"><Table2 size={28} /><h1>{workspaceName}</h1><p>{workspace.sheets.length ? 'Select a sheet from the sidebar.' : 'No sheets yet'}</p><button className="primary" onClick={() => openCreate('sheet')}>Create sheet</button></div>}
      </div>
      {selectedSheet && !isRulesView && panel === 'code' && <CodePanel columns={sheet.columns} code={sheet.code ?? emptyCode} errors={code.errors}
        change={code => update(current => ({ ...current, code }))} close={() => setPanel(null)} />}
      {threadRow && threadLabel && !openedList && !isRulesView && panel !== 'code' && <ThreadPanel key={threadRow.id} rowLabel={threadLabel}
        posts={threadRow.posts ?? []} composer={threadComposer} onClose={closeThread} onPost={text => postToRow(threadRow.id, text)} />}
      </div>
    </main>
    </div>}
    {panel === 'menu' && <div className="menu-popover"><button onClick={exportCSV}><Download size={16} />Export visible rows as CSV</button><button className="danger" onClick={() => deleteSheet(sheet)}><Trash2 size={16} />Delete sheet</button><button onClick={() => setPanel(null)}><X size={16} />Close</button></div>}
    {(panel === 'workspace' || panel === 'rename-workspace' || panel === 'sheet' || panel === 'folder' || panel === 'column') && (
      <div className="modal-backdrop" onClick={() => setPanel(null)}>
        <form className="modal" role="dialog" aria-modal="true" aria-labelledby="create-title" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') setPanel(null) }} onKeyDownCapture={event => {
          if (panel !== 'column' || event.key !== 'Enter' || !event.ctrlKey || event.nativeEvent.isComposing || event.keyCode === 229) return
          event.preventDefault()
          event.stopPropagation()
          event.currentTarget.requestSubmit()
        }} onSubmit={submitCreate}>
          <div className="modal-heading"><h2 id="create-title">{{ workspace: 'New workspace', 'rename-workspace': 'Rename workspace', sheet: 'New sheet', folder: 'New folder', column: editingColumn ? 'Edit column' : 'Add column' }[panel]}</h2><button type="button" aria-label="Close" onClick={() => setPanel(null)}><X size={18} /></button></div>
          <label>Name<input ref={columnNameInput} autoFocus required maxLength={80} value={name} onChange={e => setName(e.target.value)} onKeyDown={event => {
            if (panel === 'column' && (event.key === 'Enter' || event.key === 'ArrowDown') && !event.nativeEvent.isComposing && event.keyCode !== 229) {
              event.preventDefault()
              columnTypeInput.current?.focus()
            }
          }} /></label>
          {panel === 'sheet' && folders.length > 0 && <label>Location<select value={createIn} onChange={e => setCreateIn(e.target.value)}><option value="">Workspace root</option>{folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></label>}
          {panel === 'column' && <div className="column-type-field">
            <span id="column-type-label">Column type</span>
            <button type="button" className="tool column-type-button" ref={columnTypeInput} aria-labelledby="column-type-label column-type-value"
              aria-expanded={originalColumnType !== null} title="Press F2 to edit the column type" onClick={() => setOriginalColumnType(columnType)}
              onKeyDown={event => {
                if (event.key === 'F2') {
                  event.preventDefault()
                  setOriginalColumnType(columnType)
                } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                  event.preventDefault()
                  if (event.key === 'ArrowUp') columnNameInput.current?.focus()
                  else (columnListInput.current ?? saveColumnButton.current)?.focus()
                }
              }}>
              <span id="column-type-value">{editableTypes.find(type => type.value === columnType)?.label}</span><ChevronDown size={14} />
            </button>
            {originalColumnType !== null && <select aria-label="Column type options" autoFocus size={editableTypes.length} value={columnType}
              onChange={event => setColumnType(event.target.value as Column['type'])} onBlur={() => setOriginalColumnType(null)}
              onKeyDown={event => {
                if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                  event.preventDefault()
                  const index = editableTypes.findIndex(type => type.value === columnType)
                  const next = editableTypes[index + (event.key === 'ArrowDown' ? 1 : -1)]
                  if (next) setColumnType(next.value)
                } else if (['Enter', 'Escape', 'F2'].includes(event.key)) {
                  event.preventDefault()
                  event.stopPropagation()
                  if (event.key === 'Escape') setColumnType(originalColumnType)
                  const next = (event.key === 'Enter' && columnListInput.current) || columnTypeInput.current
                  setOriginalColumnType(null)
                  next?.focus()
                }
              }}>
              {editableTypes.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
            </select>}
          </div>}
          {panel === 'column' && columnType === 'duration' && <label>
            <span><input type="checkbox" checked={sumChildren} onChange={event => setSumChildren(event.target.checked)} /> Sum child durations</span>
          </label>}
          {panel === 'column' && columnType === 'status' && <>
            <label>List source<select ref={columnListInput} value={columnListId} onChange={event => {
              setColumnListId(event.target.value)
              setListConfirmed(false)
            }} onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault()
                setListConfirmed(true)
              } else if (event.key === 'F2') {
                event.preventDefault()
                setListConfirmed(false)
              } else if (event.key === 'ArrowDown' && listConfirmed) {
                event.preventDefault()
                setListConfirmed(false)
                createListButton.current?.focus()
              }
            }}>
              <option value="">No list selected</option>
              {lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}
            </select></label>
            <div className="column-list-actions">
              <button type="button" className="tool" ref={createListButton} onClick={() => createList(true)} onKeyDown={event => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault()
                  const next = event.key === 'ArrowDown' ? saveColumnButton.current : columnListInput.current
                  next?.focus()
                }
              }}><Plus size={15} />Create a new list</button>
              {columnListId && <button type="button" className="tool" onClick={() => openList(columnListId, true)}>Edit options</button>}
            </div>
          </>}
          {panel === 'column' && columnType === 'thread' && <p>Shows the latest post from each row’s thread. This column is read-only.</p>}
          {panel === 'column' && editingColumn && <button type="button" className="tool danger delete-column"
            disabled={sheet.columns.length <= 1}
            title={sheet.columns.length <= 1 ? 'A sheet needs at least one column' : undefined}
            onClick={() => {
              const column = sheet.columns.find(item => item.id === editingColumn)
              if (column) deleteColumn(column)
            }}
          ><Trash2 size={15} />Delete column</button>}
          <button ref={saveColumnButton} className="primary" type="submit"><Check size={16} />{panel === 'rename-workspace' || (panel === 'column' && editingColumn) ? 'Save' : 'Create'}</button>
        </form>
      </div>
    )}
  </>
}
