import type { Workspace, WorkspaceContents } from './data.ts'
function valid(value: unknown): value is WorkspaceContents {
  if (!value || typeof value !== 'object') return false
  const w = value as Workspace
  return Array.isArray(w.sheets) && w.sheets.every(s => s && typeof s.id === 'string' && typeof s.name === 'string' && typeof s.description === 'string' && typeof s.icon === 'string' && Array.isArray(s.columns) && s.columns.length > 0 && s.columns.every(c => typeof c.id === 'string' && typeof c.name === 'string' && ['text', 'status', 'checkbox', 'thread', 'date'].includes(c.type) && (c.width === undefined || (typeof c.width === 'number' && Number.isFinite(c.width) && c.width >= 80))) && Array.isArray(s.rows) && s.rows.every(r => typeof r.id === 'string' && r.cells && typeof r.cells === 'object' && Object.values(r.cells).every(v => typeof v === 'string')))
}
export function parseWorkspace(parsed: unknown): Workspace {
  if (!parsed || (parsed as Workspace).version !== 1) throw new Error('保存データの形式を読み取れませんでした。')
  const workspace = parsed as Workspace
  validateContents(workspace)
  if (workspace.defaultWorkspaceName !== undefined && typeof workspace.defaultWorkspaceName !== 'string') {
    throw new Error('ワークスペース名が不正です。')
  }
  if (workspace.defaultWorkspaceDeleted !== undefined &&
      (workspace.defaultWorkspaceDeleted !== true || workspace.sheets.length || workspace.folders?.length || workspace.lists?.length)) {
    throw new Error('削除済みワークスペースの形式が不正です。')
  }
  if (workspace.workspaces !== undefined) {
    if (!Array.isArray(workspace.workspaces)) throw new Error('ワークスペース一覧が不正です。')
    const ids = new Set([''])
    for (const item of workspace.workspaces) {
      if (!item || typeof item.id !== 'string' || typeof item.name !== 'string' || ids.has(item.id)) {
        throw new Error('ワークスペースの形式が不正です。')
      }
      ids.add(item.id)
      validateContents(item)
    }
  }
  return workspace
}

function validateContents(contents: WorkspaceContents) {
  if (!valid(contents)) throw new Error('保存データの形式を読み取れませんでした。')
  const lists = contents.lists === undefined ? [] : contents.lists
  if (!Array.isArray(lists) || lists.some(list => !list || typeof list.id !== 'string' || !list.id ||
      typeof list.name !== 'string' || !Array.isArray(list.options) ||
      list.options.some(option => typeof option !== 'string' || !option.trim()) ||
      new Set(list.options).size !== list.options.length)) {
    throw new Error('ドロップダウンリストの形式が不正です。')
  }
  const listIds = new Set(lists.map(list => list.id))
  if (listIds.size !== lists.length) throw new Error('リストIDが重複しています。')
  const folders = contents.folders === undefined ? [] : contents.folders
  if (!Array.isArray(folders) || folders.some(folder => !folder || typeof folder.id !== 'string' || typeof folder.name !== 'string')) {
    throw new Error('フォルダの形式が不正です。')
  }
  const foldersById = new Map(folders.map(folder => [folder.id, folder]))
  if (foldersById.size !== folders.length) throw new Error('フォルダIDが重複しています。')
  for (const folder of folders) {
    const visited = new Set([folder.id])
    let parentId = folder.parentId
    while (parentId !== undefined) {
      const parent = foldersById.get(parentId)
      if (!parent || visited.has(parentId)) throw new Error('フォルダの階層が不正です。')
      visited.add(parentId)
      parentId = parent.parentId
    }
  }
  // Older workspaces have neither a main-column marker nor hierarchy fields.
  for (const sheet of contents.sheets) {
    if (sheet.columns.some(c => c.listId !== undefined && (c.type !== 'status' || !listIds.has(c.listId)))) {
      throw new Error('列のドロップダウンリストが不正です。')
    }
    if (sheet.folderId !== undefined && !foldersById.has(sheet.folderId)) throw new Error('シートのフォルダが不正です。')
    sheet.mainColumnId ??= sheet.columns[0].id
    if (!sheet.columns.some(c => c.id === sheet.mainColumnId)) throw new Error('メイン列が不正です。')
    const byId = new Map(sheet.rows.map(r => [r.id, r]))
    if (byId.size !== sheet.rows.length) throw new Error('行IDが重複しています。')
    for (const row of sheet.rows) {
      row.parentId ??= null
      row.collapsed ??= false
      if (typeof row.collapsed !== 'boolean' || (row.parentId !== null && typeof row.parentId !== 'string')) throw new Error('階層データが不正です。')
    }
    for (const row of sheet.rows) {
      const visited = new Set([row.id])
      let parentId = row.parentId
      while (parentId !== null) {
        const parent = byId.get(parentId)
        if (!parent || visited.has(parentId)) throw new Error('親子関係が不正です。')
        visited.add(parentId)
        parentId = parent.parentId
      }
    }
  }
}
