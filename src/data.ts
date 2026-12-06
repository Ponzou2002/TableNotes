import type { SheetCode } from './codeRules'

export type ColumnType = 'text' | 'status' | 'checkbox' | 'thread' | 'date' | 'duration'
export type Column = { id: string; name: string; type: ColumnType; width?: number; listId?: string; sumChildren?: boolean }
export const columnTypes = [
  { value: 'text', label: 'Text' },
  { value: 'status', label: 'Dropdown list' },
  { value: 'checkbox', label: 'Checkbox' },
  { value: 'thread', label: 'Latest post' },
  { value: 'duration', label: 'Duration' },
] as const
export type ThreadPost = { id: string; text: string; createdAt: string }
export type Row = { id: string; cells: Record<string, string>; parentId: string | null; collapsed: boolean; posts?: ThreadPost[] }
export function cellValue(row: Row, column: Column) {
  return column.type === 'thread' ? row.posts?.at(-1)?.text ?? '' : row.cells[column.id] ?? ''
}
export type Sheet = { id: string; name: string; description: string; icon: string; folderId?: string; mainColumnId: string; columns: Column[]; rows: Row[]; code?: SheetCode }
export type WorkspaceFolder = { id: string; name: string; parentId?: string }
export type DropdownList = { id: string; name: string; options: string[] }
export type WorkspaceContents = { sheets: Sheet[]; folders?: WorkspaceFolder[]; lists?: DropdownList[] }
export type NamedWorkspace = WorkspaceContents & { id: string; name: string }
export type Workspace = WorkspaceContents & {
  version: 1
  defaultWorkspaceName?: string
  defaultWorkspaceDeleted?: true
  workspaces?: NamedWorkspace[]
}
export const uid = () => crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
export function createSheet(name: string, icon = 'table'): Sheet {
  return { id: uid(), name, icon, mainColumnId: 'title', description: '', columns: [{ id: 'title', name: 'Title', type: 'text' }], rows: [] }
}
export function seed(): Workspace {
  const columns: Column[] = [{ id: 'title', name: 'Title', type: 'text' }, { id: 'status', name: 'Status', type: 'status' }, { id: 'category', name: 'Category', type: 'text' }, { id: 'date', name: 'Date', type: 'date' }, { id: 'note', name: 'Notes', type: 'text' }]
  const entries = [
    ['Collect new ideas', 'In progress', 'Ideas', '2026-10-20', 'Jot down ideas as they come.'],
    ['Make a reading list', 'Not started', 'Personal', '2026-10-21', 'Design, architecture, and a little fiction.'],
    ['Visit local coffee shops', 'Not started', 'Personal', '2026-10-24', 'Try the place I have been meaning to visit.'],
    ['Find website design references', 'In review', 'Design', '2026-10-22', 'Look at spacing and typography.'],
    ['Run a team retrospective', 'Done', 'Work', '2026-10-19', 'What went well and what to try next.'],
    ['List things to make someday', 'In progress', 'Ideas', '', 'Tools that make everyday tasks more enjoyable.'],
    ['Plan a trip', 'Not started', 'Personal', '', 'The Seto Inland Sea islands and Kyoto in autumn.'],
    ['Save favorite quotes', 'Done', 'Inspiration', '2026-10-18', 'Writing things down can help you see them differently.'],
  ]
  return { version: 1, sheets: [{ id: uid(), name: 'Idea notebook', mainColumnId: 'title', icon: 'sparkles', description: 'A place to collect ideas for future projects.', columns, rows: entries.map(values => ({ id: uid(), parentId: null, collapsed: false, cells: Object.fromEntries(columns.map((col, i) => [col.id, values[i]])) })) }, { ...createSheet('Projects', 'folder'), description: 'Track your projects.' }, { ...createSheet('Reading list', 'book'), description: 'Keep track of books you want to read.' }] }
}

