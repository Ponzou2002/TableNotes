import { afterEach, describe, expect, it, vi } from 'vitest'
import { localRepository, toCSV } from './repository'
import { seed } from './data'
afterEach(() => vi.unstubAllGlobals())
describe('workspace persistence', () => {
  it('persists independent column widths per sheet and loads older columns without widths', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) })
    const workspace = seed()
    workspace.sheets[0].columns[0].width = 320
    workspace.sheets[1].columns[0].width = 120
    localRepository.save(workspace)
    const loaded = localRepository.load()
    expect(loaded.sheets[0].columns[0].width).toBe(320)
    expect(loaded.sheets[1].columns[0].width).toBe(120)
    expect(loaded.sheets[0].columns[1].width).toBeUndefined()
  })
  it('restores cell edits and newly added columns across loads', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) })
    const workspace = seed()
    workspace.sheets[0].columns.push({ id: 'owner', name: '担当者', type: 'text' })
    workspace.sheets[0].rows[0].cells.owner = '田中'
    localRepository.save(workspace)
    expect(localRepository.load()).toEqual(workspace)
  })
  it('rejects invalid stored data without overwriting it', () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { getItem: () => '{"version":1,"sheets":[{}]}', setItem })
    expect(() => localRepository.load()).toThrow()
    expect(setItem).not.toHaveBeenCalled()
  })
  it('migrates existing sheets without changing their cells', () => {
    const workspace = seed()
    const legacy = JSON.parse(JSON.stringify(workspace))
    for (const sheet of legacy.sheets) {
      delete sheet.mainColumnId
      for (const row of sheet.rows) { delete row.parentId; delete row.collapsed }
    }
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(legacy) })
    expect(localRepository.load()).toEqual(workspace)
  })
  it('restores hierarchy and collapsed state', () => {
    const workspace = seed()
    workspace.sheets[0].rows[1].parentId = workspace.sheets[0].rows[0].id
    workspace.sheets[0].rows[0].collapsed = true
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(workspace) })
    expect(localRepository.load()).toEqual(workspace)
  })
  it('rejects cyclic parent relationships', () => {
    const workspace = seed()
    const [a, b] = workspace.sheets[0].rows
    a.parentId = b.id; b.parentId = a.id
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(workspace) })
    expect(() => localRepository.load()).toThrow('Invalid parent-child relationship.')
  })
})
describe('CSV export', () => {
  it('preserves Japanese text, quotes, commas, and multiline cells', () => {
    expect(toCSV([{ id: 'note', name: 'メモ' }], [{ cells: { note: '引用 "A", B\n次の行' } }])).toBe('\uFEFF"メモ"\r\n"引用 ""A"", B\n次の行"')
  })
  it('exports missing cell values as empty fields', () => {
    expect(toCSV([{ id: 'new-column', name: '追加列' }], [{ cells: {} }])).toBe('\uFEFF"追加列"\r\n""')
  })
})
