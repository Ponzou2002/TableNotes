import { seed, type Workspace } from './data'
import { parseWorkspace } from './workspace'
const KEY = 'table-note.workspace.v1'
export interface WorkspaceRepository { load(): Workspace; save(workspace: Workspace): void }
export const localRepository: WorkspaceRepository = {
  load() {
    const raw = localStorage.getItem(KEY)
    return raw ? parseWorkspace(JSON.parse(raw)) : seed()
  },
  save(workspace) { localStorage.setItem(KEY, JSON.stringify(workspace)) },
}
export function toCSV(columns: { id: string; name: string }[], rows: { cells: Record<string, string> }[]) {
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`
  return '\uFEFF' + [columns.map(c => escape(c.name)).join(','), ...rows.map(r => columns.map(c => escape(r.cells[c.id] ?? '')).join(','))].join('\r\n')
}
