import type { Workspace, WorkspaceContents } from './data.ts'
import { validCode } from './codeRules.ts'
function valid(value: unknown): value is WorkspaceContents {
  if (!value || typeof value !== 'object') return false
  const w = value as Workspace
  return Array.isArray(w.sheets) && w.sheets.every(s => s && typeof s.id === 'string' && typeof s.name === 'string' && typeof s.description === 'string' && typeof s.icon === 'string' && Array.isArray(s.columns) && s.columns.length > 0 && s.columns.every(c => typeof c.id === 'string' && typeof c.name === 'string' && ['text', 'status', 'checkbox', 'thread', 'date', 'duration'].includes(c.type) && (c.width === undefined || (typeof c.width === 'number' && Number.isFinite(c.width) && c.width >= 80))) && Array.isArray(s.rows) && s.rows.every(r => typeof r.id === 'string' && r.cells && typeof r.cells === 'object' && Object.values(r.cells).every(v => typeof v === 'string')))
}
export function parseWorkspace(parsed: unknown): Workspace {
  if (!parsed || (parsed as Workspace).version !== 1) throw new Error('Invalid saved data.')
  const workspace = parsed as Workspace
  validateContents(workspace)
  if (workspace.defaultWorkspaceName !== undefined && typeof workspace.defaultWorkspaceName !== 'string') {
    throw new Error('Invalid workspace name.')
  }
  if (workspace.defaultWorkspaceDeleted !== undefined &&
      (workspace.defaultWorkspaceDeleted !== true || workspace.sheets.length || workspace.folders?.length || workspace.lists?.length)) {
    throw new Error('Invalid deleted workspace.')
  }
  if (workspace.workspaces !== undefined) {
    if (!Array.isArray(workspace.workspaces)) throw new Error('Invalid workspace list.')
    const ids = new Set([''])
    for (const item of workspace.workspaces) {
      if (!item || typeof item.id !== 'string' || typeof item.name !== 'string' || ids.has(item.id)) {
        throw new Error('Invalid workspace.')
      }
      ids.add(item.id)
      validateContents(item)
    }
  }
  return workspace
}

function validateContents(contents: WorkspaceContents) {
  if (!valid(contents)) throw new Error('Invalid saved data.')
  const lists = contents.lists === undefined ? [] : contents.lists
  if (!Array.isArray(lists) || lists.some(list => !list || typeof list.id !== 'string' || !list.id ||
      typeof list.name !== 'string' || !Array.isArray(list.options) ||
      list.options.some(option => typeof option !== 'string' || !option.trim()) ||
      new Set(list.options).size !== list.options.length)) {
    throw new Error('Invalid dropdown list.')
  }
  const listIds = new Set(lists.map(list => list.id))
  if (listIds.size !== lists.length) throw new Error('Duplicate list IDs.')
  const folders = contents.folders === undefined ? [] : contents.folders
  if (!Array.isArray(folders) || folders.some(folder => !folder || typeof folder.id !== 'string' || typeof folder.name !== 'string')) {
    throw new Error('Invalid folder.')
  }
  const foldersById = new Map(folders.map(folder => [folder.id, folder]))
  if (foldersById.size !== folders.length) throw new Error('Duplicate folder IDs.')
  for (const folder of folders) {
    const visited = new Set([folder.id])
    let parentId = folder.parentId
    while (parentId !== undefined) {
      const parent = foldersById.get(parentId)
      if (!parent || visited.has(parentId)) throw new Error('Invalid folder hierarchy.')
      visited.add(parentId)
      parentId = parent.parentId
    }
  }
  // Older workspaces have neither a main-column marker nor hierarchy fields.
  for (const sheet of contents.sheets) {
    if (sheet.code !== undefined && !validCode(sheet.code)) throw new Error('Invalid sheet code.')
    if (sheet.columns.some(c => c.listId !== undefined && (c.type !== 'status' || !listIds.has(c.listId)))) {
      throw new Error('Invalid dropdown list reference.')
    }
    if (sheet.folderId !== undefined && !foldersById.has(sheet.folderId)) throw new Error('Invalid sheet folder.')
    sheet.mainColumnId ??= sheet.columns[0].id
    if (!sheet.columns.some(c => c.id === sheet.mainColumnId)) throw new Error('Invalid main column.')
    const byId = new Map(sheet.rows.map(r => [r.id, r]))
    if (byId.size !== sheet.rows.length) throw new Error('Duplicate row IDs.')
    for (const row of sheet.rows) {
      if (row.posts !== undefined) {
        if (!Array.isArray(row.posts) || row.posts.some(post => !post || typeof post.id !== 'string' || !post.id ||
            typeof post.text !== 'string' || !post.text.trim() ||
            typeof post.createdAt !== 'string' || !Number.isFinite(Date.parse(post.createdAt))) ||
            new Set(row.posts.map(post => post.id)).size !== row.posts.length) {
          throw new Error('Invalid thread posts.')
        }
      }
      row.parentId ??= null
      row.collapsed ??= false
      if (typeof row.collapsed !== 'boolean' || (row.parentId !== null && typeof row.parentId !== 'string')) throw new Error('Invalid row hierarchy.')
    }
    for (const row of sheet.rows) {
      const visited = new Set([row.id])
      let parentId = row.parentId
      while (parentId !== null) {
        const parent = byId.get(parentId)
        if (!parent || visited.has(parentId)) throw new Error('Invalid parent-child relationship.')
        visited.add(parentId)
        parentId = parent.parentId
      }
    }
  }
}
