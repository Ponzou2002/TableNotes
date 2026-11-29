import type { Workspace } from './data'
import { localRepository } from './repository'
import { parseWorkspace } from './workspace'

export class WorkspaceConflict extends Error {}

const endpoint = '/api/workspace'

async function write(workspace: Workspace, revision: number): Promise<number> {
  const response = await fetch(endpoint, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace, revision }),
  })
  if (response.status === 409) throw new WorkspaceConflict()
  if (!response.ok) throw new Error('Could not save workspace')
  return (await response.json()).revision
}

export async function openServerWorkspace() {
  const response = await fetch(endpoint)
  if (!response.ok) throw new Error('Could not load workspace')
  const data = await response.json()
  let revision: number = data.revision
  let workspace: Workspace
  if (revision === 0 && data.workspace === null) {
    workspace = localRepository.load()
    try {
      revision = await write(workspace, 0)
    } catch (error) {
      if (error instanceof WorkspaceConflict) return await openServerWorkspace()
      throw error
    }
  } else {
    workspace = parseWorkspace(data.workspace)
  }

  let persisted = workspace
  let pending: Workspace | undefined
  return {
    workspace,
    async save(next: Workspace) {
      // A previous request may have committed before the response was lost.
      if (pending) {
        revision = await write(pending, revision)
        persisted = pending
        pending = undefined
      }
      if (next === persisted) return
      pending = next
      revision = await write(next, revision)
      persisted = next
      pending = undefined
    },
  }
}
