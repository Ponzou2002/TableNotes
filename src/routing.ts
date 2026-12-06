export type ItemRoute = { kind: 'sheet' | 'list' | 'rules'; id: string }
type Route =
  | { kind: 'home' | 'invalid' }
  | { kind: 'workspace'; workspaceId: string; item?: ItemRoute }

// Escape IDs that would collide with the default workspace or URL dot segments.
function encodeId(id: string) {
  return encodeURIComponent(id === '' || id === '.' || id === '..' || id === 'default' || id.startsWith('~') ? '~' + id : id)
}

function decodeId(segment: string) {
  const value = decodeURIComponent(segment)
  const id = value.startsWith('~') ? value.slice(1) : value
  if (decodeURIComponent(encodeId(id)) !== value) throw new Error('Invalid ID segment')
  return id
}

export function workspacePath(workspaceId: string, item?: ItemRoute) {
  const base = '/workspaces/' + (workspaceId === '' ? 'default' : encodeId(workspaceId))
  return item ? base + '/' + (item.kind === 'list' ? 'lists' : 'sheets') + '/' + encodeId(item.id) + (item.kind === 'rules' ? '/rules' : '') : base
}

export function parsePath(path: string): Route {
  if (path === '/') return { kind: 'home' }
  const match = /^\/workspaces\/([^/]+)(?:\/(sheets|lists)\/([^/]+)(\/rules)?)?\/?$/.exec(path)
  if (!match) return { kind: 'invalid' }
  try {
    const [, workspace, collection, id, rules] = match
    const workspaceId = workspace === 'default' ? '' : decodeId(workspace)
    if (workspace !== 'default' && workspaceId === '') return { kind: 'invalid' }
    if (rules && collection !== 'sheets') return { kind: 'invalid' }
    const item: ItemRoute | undefined = collection ? { kind: rules ? 'rules' : collection === 'sheets' ? 'sheet' : 'list', id: decodeId(id) } : undefined
    return { kind: 'workspace', workspaceId, item }
  } catch {
    return { kind: 'invalid' }
  }
}
