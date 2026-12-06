// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from './App'
import { localRepository } from './repository'
import { parseWorkspace } from './workspace'
import type { Workspace } from './data'
import { createCodeDemo } from './codeDemo'

afterEach(() => { cleanup(); window.history.replaceState(null, '', '/'); vi.restoreAllMocks() })

function setup(path = '/', extend?: (workspace: Workspace) => void) {
  const workspace: Workspace = { version: 1, sheets: [{ id: 'sheet', name: 'Test', description: '', icon: 'table', mainColumnId: 'title', columns: [{ id: 'title', name: 'Title', type: 'text' }], rows: [
    { id: 'parent', parentId: null, collapsed: false, cells: { title: 'Parent' } },
    { id: 'child', parentId: 'parent', collapsed: false, cells: { title: 'Child' } },
    { id: 'last', parentId: 'parent', collapsed: false, cells: { title: 'Last' } },
  ] }] }
  extend?.(workspace)
  window.history.replaceState(null, '', path)
  vi.spyOn(localRepository, 'load').mockReturnValue(workspace)
  const save = vi.spyOn(localRepository, 'save').mockImplementation(() => {})
  render(<App />)
  if (path === '/') {
    fireEvent.click(screen.getByRole('button', { name: 'My Workspace 1 sheet' }))
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace items' })).getByRole('button', { name: 'Test' }))
  }
  const cell = (label: string) => screen.getByRole('cell', { name: new RegExp(label) })
  const savedRows = () => save.mock.lastCall![0].sheets[0].rows
  return { cell, savedRows }
}

describe('table selection and column order', () => {
  function setupTwoColumns() {
    return setup('/', workspace => {
      const sheet = workspace.sheets[0]
      sheet.columns.push({ id: 'notes', name: 'Notes', type: 'text' })
      sheet.rows[0].cells.notes = 'Keep with parent'
    })
  }

  it('selects a rectangle by dragging or extending with the keyboard', () => {
    const { cell } = setupTwoColumns()
    const first = cell('Row 1 Title')
    const opposite = cell('Row 2 Notes')
    const count = () => document.querySelectorAll('.range-cell').length

    fireEvent.mouseDown(first, { button: 0 })
    fireEvent.mouseOver(opposite, { buttons: 1 })
    fireEvent.mouseUp(window)
    expect(count()).toBe(4)
    expect(opposite.classList.contains('range-cell')).toBe(true)
    fireEvent.keyDown(opposite, { key: 'Escape' })
    expect(count()).toBe(0)

    fireEvent.click(first)
    fireEvent.keyDown(first, { key: 'ArrowRight', shiftKey: true })
    fireEvent.keyDown(cell('Row 1 Notes'), { key: 'ArrowDown', shiftKey: true })
    expect(count()).toBe(4)
    fireEvent.keyDown(opposite, { key: 'ArrowDown' })
    expect(count()).toBe(0)
  })

  it('saves a dragged column in its new position while keeping values and the outline column', () => {
    setupTwoColumns()
    const target = screen.getByRole('columnheader', { name: 'Column: Title' })
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ left: 10, width: 100 } as DOMRect)
    const dataTransfer = { setData: vi.fn() }
    fireEvent.dragStart(screen.getByTitle('Drag to move Notes'), { dataTransfer })
    const drop = new MouseEvent('drop', { bubbles: true, clientX: 25 })
    fireEvent(target, drop)
    const sheet = vi.mocked(localRepository.save).mock.lastCall![0].sheets[0]
    expect(sheet.columns.map(column => column.id)).toEqual(['notes', 'title'])
    expect(sheet.mainColumnId).toBe('title')
    expect(sheet.rows[0].cells).toEqual({ title: 'Parent', notes: 'Keep with parent' })
  })

  it('drags an outline row and its descendants together among siblings', () => {
    const { cell, savedRows } = setup('/', workspace => {
      workspace.sheets[0].rows.push({ id: 'grandchild', parentId: 'child', collapsed: false, cells: { title: 'Nested' } })
    })
    const source = screen.getByRole('button', { name: 'Select row 2' })
    expect(source.getAttribute('draggable')).toBe('true')
    const target = cell('Last').closest('tr')!
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ top: 10, height: 20 } as DOMRect)
    fireEvent.dragStart(source, { dataTransfer: { setData: vi.fn() } })
    fireEvent(target, new MouseEvent('drop', { bubbles: true, clientY: 25 }))
    expect(savedRows().map(row => [row.id, row.parentId])).toEqual([
      ['parent', null], ['last', 'parent'], ['child', 'parent'], ['grandchild', 'child'],
    ])
  })
})

describe('sheet code', () => {
  it('manages enabled rules separately and edits names and results beside a long sheet', () => {
    const path = '/workspaces/default/sheets/code-playground'
    const { cell } = setup(path, workspace => {
      Object.assign(workspace, createCodeDemo())
      const sheet = workspace.sheets[0]
      sheet.rows.push(...Array.from({ length: 60 }, (_, index) => ({
        id: `extra-${index}`, parentId: null, collapsed: false, cells: { title: `Extra ${index}`, minutes: '30' },
      })))
    })
    fireEvent.click(screen.getByRole('button', { name: 'Code' }))
    const code = screen.getByRole('region', { name: 'Sheet code' })
    expect(code.parentElement?.querySelector('.page .table-wrap')).toBeTruthy()
    expect(cell('Extra 59')).toBeTruthy()
    const first = within(code).getAllByRole('article')[0]
    const name = within(first).getByRole('textbox', { name: 'Rule name' })
    fireEvent.change(name, { target: { value: 'Child formatting' } })
    expect(within(first).getByRole('heading', { name: 'Child formatting' })).toBeTruthy()
    fireEvent.click(within(first).getByRole('button', { name: 'Use automatic name' }))
    expect(within(first).getByRole('heading', { name: '【DESIGN】 Indent level' })).toBeTruthy()
    fireEvent.change(name, { target: { value: 'Child formatting' } })
    fireEvent.change(within(first).getByRole('textbox', { name: 'Comparison value' }), { target: { value: '2' } })
    expect(cell('Row 2 Task').classList.contains('code-formatted')).toBe(false)
    fireEvent.change(within(first).getByRole('textbox', { name: 'Comparison value' }), { target: { value: '1' } })
    expect(cell('Row 2 Task').classList.contains('code-formatted')).toBe(true)
    fireEvent.click(within(first).getByRole('button', { name: 'Collapse rule 1' }))
    expect(within(first).queryByRole('textbox', { name: 'Comparison value' })).toBeNull()
    expect(cell('Row 2 Task').classList.contains('code-formatted')).toBe(true)
    const active = within(first).getByRole('button', { name: 'Disable rule 1' })
    expect(active.getAttribute('aria-description')).toBe('Enabled')
    fireEvent.click(active)
    const inactive = within(first).getByRole('button', { name: 'Enable rule 1' })
    expect(inactive.getAttribute('aria-description')).toBe('Disabled')
    expect(cell('Row 2 Task').classList.contains('code-formatted')).toBe(false)
    fireEvent.click(inactive)

    fireEvent.click(screen.getByRole('button', { name: 'Rules' }))
    expect(window.location.pathname).toBe(`${path}/rules`)
    const rules = screen.getByRole('table', { name: 'Rules' })
    const formatting = within(rules).getByRole('checkbox', { name: 'Enable Child formatting' }) as HTMLInputElement
    expect(formatting.checked).toBe(true)
    fireEvent.click(formatting)
    fireEvent.click(within(rules).getByRole('checkbox', { name: 'Enable 【VALUE】 Estimate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back to sheet' }))
    expect(cell('Row 2 Task').classList.contains('code-formatted')).toBe(false)
    expect(cell('Row 1 Double estimate: blank').getAttribute('title')).toBeNull()
    const persisted = parseWorkspace(JSON.parse(JSON.stringify(vi.mocked(localRepository.save).mock.lastCall![0])))
    expect(persisted.sheets[0].code?.blocks[0]).toMatchObject({ name: 'Child formatting', enabled: false, collapsed: true,
      results: [{ kind: 'format-group', settings: [{ property: 'backgroundColor' }, { property: 'bold' }] }] })
  })

  it('persists edited blocks and zero overrides while recomputing read-only values', () => {
    const { cell, savedRows } = setup('/workspaces/default/sheets/code-playground', workspace => Object.assign(workspace, createCodeDemo()))
    fireEvent.click(screen.getByRole('button', { name: 'Code' }))
    const panel = screen.getByRole('region', { name: 'Sheet code' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Add block' }))
    expect(within(panel).getByRole('button', { name: 'Disable rule 6' }).getAttribute('aria-description')).toBe('Not runnable: choose a format setting')
    const draft = within(panel).getAllByRole('article')[5]
    expect(within(draft).getByRole('group', { name: 'Results' })).toBeTruthy()
    expect(within(draft).queryByRole('button', { name: 'Add formatting' })).toBeNull()
    const format = within(draft).getByRole('group', { name: 'Result 1' })
    expect((within(format).getByRole('combobox', { name: 'Apply to' }) as HTMLSelectElement).value).toBe('row')
    expect(within(format).queryByRole('textbox', { name: 'Background color (RGB hex)' })).toBeNull()
    fireEvent.click(within(format).getByRole('button', { name: 'Edit result settings' }))
    fireEvent.click(within(format).getByRole('button', { name: 'Edit background color' }))
    const accent = 'Background color: Accent'
    document.documentElement.style.setProperty('--accent', '#00E5FF')
    try {
      expect(within(within(format).getByRole('group', { name: 'Background color palette' })).getAllByRole('button')).toHaveLength(6)
      fireEvent.click(within(format).getByRole('button', { name: accent }))
      const color = within(format).getByRole('textbox', { name: 'Background color (RGB hex)' }) as HTMLInputElement
      expect(color.value).toBe('#00E5FF')
      fireEvent.change(color, { target: { value: '#BBEEFF' } })
      const bold = within(format).getByRole('button', { name: 'Bold' })
      expect(bold.getAttribute('aria-description')).toBe('Unchanged')
      fireEvent.click(bold)
      expect(bold.getAttribute('aria-pressed')).toBe('true')
      expect(cell('Row 1 Task').style.getPropertyValue('--code-bg')).toBe('#BBEEFF')
      expect(cell('Row 1 Task').style.getPropertyValue('--code-bold')).toBe('700')
      fireEvent.click(bold)
      expect(cell('Row 1 Task').style.getPropertyValue('--code-bold')).toBe('400')
      fireEvent.click(within(format).getByRole('button', { name: 'Reset text styles' }))
      expect(bold.getAttribute('aria-description')).toBe('Unchanged')
      expect(cell('Row 1 Task').style.getPropertyValue('--code-bg')).toBe('#BBEEFF')
    } finally { document.documentElement.style.removeProperty('--accent') }
    fireEvent.click(within(format).getByRole('button', { name: 'Close color editor' }))
    expect(within(format).queryByRole('textbox', { name: 'Background color (RGB hex)' })).toBeNull()
    fireEvent.click(within(draft).getByRole('button', { name: 'Add result' }))
    const second = within(draft).getByRole('group', { name: 'Result 2' })
    fireEvent.change(within(second).getByRole('combobox', { name: 'Result type' }), { target: { value: 'value' } })
    expect(within(second).getByRole('checkbox', { name: 'Use ELSE value' })).toBeTruthy()
    expect(cell('Row 1 Task').style.getPropertyValue('--code-bg')).toBe('#BBEEFF')
    fireEvent.click(within(panel).getByRole('button', { name: 'Move rule 6 up' }))
    expect(within(panel).getAllByRole('article')).toHaveLength(6)
    expect(cell('Row 1 Double estimate: 2h 0m').getAttribute('title')).toBe('Calculated only')
    fireEvent.keyDown(cell('Row 1 Double estimate'), { key: 'F2' })
    expect(screen.queryByRole('textbox', { name: 'Edit Row 1 Double estimate' })).toBeNull()
    fireEvent.keyDown(cell('Row 1 With buffer'), { key: '0' })
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Edit Row 1 With buffer' }), { key: 'Tab' })
    expect(savedRows()[0].cells.buffer).toBe('0')
    fireEvent.keyDown(cell('Row 1 Estimate'), { key: '9' })
    const editor = screen.getByRole('textbox', { name: 'Edit Row 1 Estimate' })
    fireEvent.change(editor, { target: { value: '90' } })
    fireEvent.keyDown(editor, { key: 'Tab' })
    expect(cell('Row 1 Double estimate: 3h 0m')).toBeTruthy()
    expect(cell('Row 1 With buffer: 0m')).toBeTruthy()
    expect(savedRows()[0].cells.double).toBeUndefined()

    const persisted = parseWorkspace(JSON.parse(JSON.stringify(vi.mocked(localRepository.save).mock.lastCall![0])))
    cleanup()
    vi.mocked(localRepository.load).mockReturnValue(persisted)
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Code' }))
    expect(within(screen.getByRole('region', { name: 'Sheet code' })).getAllByRole('article')).toHaveLength(6)
    expect(cell('Row 1 With buffer: 0m')).toBeTruthy()
    fireEvent.keyDown(cell('Row 1 With buffer'), { key: 'Delete' })
    expect(cell('Row 1 With buffer: 3h 15m')).toBeTruthy()
  })
})

describe('workspace organization', () => {
  it('renames and deletes the original workspace from home without affecting another workspace', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'All workspaces' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create workspace' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '個人用' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    fireEvent.click(screen.getByRole('button', { name: 'Options for My Workspace' }))
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Work用' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const persisted = () => parseWorkspace(vi.mocked(localRepository.save).mock.lastCall![0])
    expect(persisted().defaultWorkspaceName).toBe('Work用')
    expect(persisted().sheets[0].name).toBe('Test')

    fireEvent.click(screen.getByRole('button', { name: 'Options for Work用' }))
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    const remove = screen.getByRole('button', { name: 'Delete workspace' })
    fireEvent.click(remove)
    expect(persisted().sheets).toHaveLength(1)
    fireEvent.click(remove)
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(persisted()).toMatchObject({ defaultWorkspaceDeleted: true, sheets: [], workspaces: [{ name: '個人用' }] })
    expect(screen.queryByRole('button', { name: /Work用/ })).toBeNull()
    expect(screen.getByRole('button', { name: /個人用.*0 sheets/ })).toBeTruthy()
  })

  it('switches home views and keeps new workspaces separate from existing sheets', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'All workspaces' }))
    const listView = screen.getByRole('button', { name: 'List' })
    fireEvent.click(listView)
    expect(listView.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Create workspace' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '個人用' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    fireEvent.click(screen.getByRole('button', { name: /個人用.*0 sheets/ }))
    expect(screen.getByText('No sheets yet')).toBeTruthy()
    const persisted = parseWorkspace(vi.mocked(localRepository.save).mock.lastCall![0])
    expect(persisted.sheets[0].name).toBe('Test')
    expect(persisted.workspaces?.[0]).toMatchObject({ name: '個人用', sheets: [] })
  })

  it('creates a subfolder from its parent menu and moves a sheet there and back by drag and drop', () => {
    setup()
    const createFolder = (name: string) => {
      fireEvent.change(screen.getByLabelText('Name'), { target: { value: name } })
      fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    }
    fireEvent.click(screen.getByRole('button', { name: 'Create folder' }))
    createFolder('親')
    fireEvent.click(screen.getByRole('button', { name: 'Options for 親' }))
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace items' })).getByRole('button', { name: 'Create folder' }))
    createFolder('子')

    const tree = screen.getByRole('navigation', { name: 'Workspace items' })
    const values = new Map<string, string>()
    const dataTransfer = {
      setData: (type: string, value: string) => values.set(type, value),
      getData: (type: string) => values.get(type) ?? '',
      get types() { return [...values.keys()] },
    }
    const moveTo = (target: HTMLElement) => {
      fireEvent.dragStart(within(tree).getByRole('button', { name: 'Renamed' }), { dataTransfer })
      fireEvent.dragOver(target, { dataTransfer })
      fireEvent.drop(target, { dataTransfer })
    }
    const loadSaved = () => parseWorkspace(vi.mocked(localRepository.save).mock.lastCall![0])
    const originalPath = window.location.pathname
    fireEvent.change(screen.getByLabelText('Sheet name'), { target: { value: 'Renamed' } })
    expect(window.location.pathname).toBe(originalPath)
    moveTo(within(tree).getByRole('button', { name: '子' }))
    const [parent, child] = loadSaved().folders!
    expect(child.parentId).toBe(parent.id)
    expect(loadSaved().sheets[0].folderId).toBe(child.id)
    moveTo(screen.getByText('Workspace root'))
    expect(loadSaved().sheets[0].folderId).toBeUndefined()
    expect(window.location.pathname).toBe(originalPath)
  })

  it('deletes a folder with its sheets, preserves other sheets, and saves an empty workspace', () => {
    setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const create = (title: string) => {
      fireEvent.change(screen.getByLabelText('Name'), { target: { value: title } })
      fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    }
    fireEvent.click(screen.getByRole('button', { name: 'Create folder' }))
    create('Work')
    const save = vi.mocked(localRepository.save)
    const folder = save.mock.lastCall![0].folders![0]
    fireEvent.click(screen.getByRole('button', { name: 'Create sheet' }))
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: folder.id } })
    create('タスク')
    expect(parseWorkspace(save.mock.lastCall![0]).sheets[1].folderId).toBe(folder.id)
    expect(window.location.pathname).toBe('/workspaces/default/sheets/' + save.mock.lastCall![0].sheets[1].id)
    fireEvent.click(screen.getByRole('button', { name: 'Options for Work' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete folder' }))
    expect(parseWorkspace(save.mock.lastCall![0]).folders).toEqual([])
    expect(parseWorkspace(save.mock.lastCall![0]).sheets.map(sheet => sheet.name)).toEqual(['Test'])
    expect((screen.getByLabelText('Sheet name') as HTMLInputElement).value).toBe('Test')
    fireEvent.click(screen.getByRole('button', { name: 'Sheet options for Test' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete sheet' }))
    expect(screen.getByText('No sheets yet')).toBeTruthy()
    expect(parseWorkspace(save.mock.lastCall![0]).sheets).toEqual([])
    expect(window.location.pathname).toBe('/workspaces/default')
  })
})

describe('keyboard-first sheet editing', () => {
  it('deletes a column and its values, keeps the outline, and protects the last column', () => {
    const { cell } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Add column' }))
    const name = screen.getByLabelText('Name')
    fireEvent.change(name, { target: { value: 'Notes' } })
    fireEvent.keyDown(name, { key: 'Enter', ctrlKey: true })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const first = cell('Parent')
    fireEvent.click(first)
    fireEvent.keyDown(first, { key: 'PageUp' })
    fireEvent.keyDown(document.activeElement!, { key: 'Delete' })
    expect(confirm).toHaveBeenCalledOnce()
    const saved = parseWorkspace(vi.mocked(localRepository.save).mock.lastCall![0]).sheets[0]
    expect(saved.columns.map(column => column.name)).toEqual(['Notes'])
    expect(saved.mainColumnId).toBe(saved.columns[0].id)
    expect(saved.rows[1]).toMatchObject({ id: 'child', parentId: 'parent', cells: {} })
    expect(saved.rows.every(row => !Object.hasOwn(row.cells, 'title'))).toBe(true)
    const nextHeader = screen.getByRole('columnheader', { name: 'Column: Notes' })
    expect(document.activeElement).toBe(nextHeader)
    fireEvent.keyDown(nextHeader, { key: 'F2' })
    expect((screen.getByRole('button', { name: 'Delete column' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('moves from the column name to its type and creates and reuses a separate list of text choices', () => {
    const { cell } = setup()
    const first = cell('Row 1 Title')
    fireEvent.click(first)
    fireEvent.keyDown(first, { key: 'PageUp' })
    fireEvent.keyDown(document.activeElement!, { key: 'F2' })
    const name = screen.getByLabelText('Name')
    fireEvent.change(name, { target: { value: '優先度' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    const type = screen.getByRole('button', { name: 'Column type Text' })
    expect(document.activeElement).toBe(type)
    fireEvent.keyDown(type, { key: 'F2' })
    const typeChoices = screen.getByRole('listbox', { name: 'Column type options' }) as HTMLSelectElement
    expect(document.activeElement).toBe(typeChoices)
    fireEvent.keyDown(typeChoices, { key: 'ArrowDown' })
    expect(typeChoices.value).toBe('status')
    fireEvent.keyDown(typeChoices, { key: 'ArrowUp' })
    expect(typeChoices.value).toBe('text')
    fireEvent.keyDown(typeChoices, { key: 'ArrowDown' })
    fireEvent.keyDown(typeChoices, { key: 'Enter' })
    expect(document.activeElement).toBe(screen.getByLabelText('List source'))
    expect(within(screen.getByLabelText('List source')).getAllByRole('option').map(item => item.textContent)).toEqual(['No list selected'])
    fireEvent.click(screen.getByRole('button', { name: 'Create a new list' }))
    const editor = screen.getByRole('region', { name: 'Edit dropdown list' })
    expect(within(editor).getAllByRole('columnheader')).toHaveLength(1)
    const option = within(editor).getByLabelText('New option')
    const add = (value: string) => {
      fireEvent.change(option, { target: { value } })
      fireEvent.submit(option.closest('form')!)
    }
    add('高')
    add('中')
    fireEvent.click(within(editor).getByRole('button', { name: 'Delete “中”' }))
    fireEvent.keyDown(option, { key: 'Escape' })
    const saved = () => parseWorkspace(vi.mocked(localRepository.save).mock.lastCall![0])
    expect((screen.getByLabelText('List source') as HTMLSelectElement).value).toBe(saved().lists![0].id)
    const list = screen.getByLabelText('List source')
    expect(document.activeElement).toBe(list)
    fireEvent.keyDown(list, { key: 'Enter' })
    fireEvent.keyDown(list, { key: 'ArrowDown' })
    const newList = screen.getByRole('button', { name: 'Create a new list' })
    expect(document.activeElement).toBe(newList)
    fireEvent.keyDown(newList, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(document.activeElement!)
    expect(saved().lists![0]).toMatchObject({ name: '優先度', options: ['高'] })
    expect(saved().sheets[0].columns[0].listId).toBe(saved().lists![0].id)
    const priority = cell('Row 1 優先度')
    fireEvent.click(priority)
    fireEvent.keyDown(priority, { key: 'F2' })
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map(item => item.textContent)).toEqual(['高'])
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'List options for 優先度' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete dropdown list' }))
    expect(saved().lists).toEqual([])
    expect(saved().sheets[0].columns[0].listId).toBeUndefined()
    expect(saved().sheets[0].rows[0].cells.title).toBe('Parent')
  })

  it('creates a column with Ctrl+Enter from the name field', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Add column' }))
    const name = screen.getByLabelText('Name')
    fireEvent.change(name, { target: { value: 'Notes' } })
    fireEvent.keyDown(name, { key: 'Enter', ctrlKey: true })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('columnheader', { name: 'Column: Notes' })).toBeTruthy()
  })

  it('accepts typing in the first row and changes a column through its keyboard-focused header', () => {
    setup()
    const tree = screen.getByRole('navigation', { name: 'Workspace items' })
    fireEvent.click(within(tree.parentElement!).getByRole('button', { name: 'Create sheet' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '新規' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))

    const savedSheet = () => parseWorkspace(vi.mocked(localRepository.save).mock.lastCall![0]).sheets[1]
    expect(savedSheet().rows).toHaveLength(0)
    expect(savedSheet().columns).toMatchObject([{ id: 'title', type: 'text' }])
    const first = screen.getByRole('cell', { name: 'Row 1 Title: blank' })
    expect(document.activeElement).toBe(first)
    fireEvent.keyDown(first, { key: 'A' })
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Edit Row 1 Title' }), { key: 'F2' })
    expect(savedSheet().rows[0].cells.title).toBe('A')

    fireEvent.keyDown(first, { key: 'PageUp' })
    const header = screen.getByRole('columnheader', { name: 'Column: Title' })
    expect(document.activeElement).toBe(header)
    fireEvent.keyDown(header, { key: 'F2' })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '済' } })
    fireEvent.keyDown(screen.getByRole('button', { name: 'Column type Text' }), { key: 'F2' })
    fireEvent.change(screen.getByRole('listbox', { name: 'Column type options' }), { target: { value: 'checkbox' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(document.activeElement).toBe(header)
    fireEvent.keyDown(header, { key: 'PageDown' })
    fireEvent.keyDown(document.activeElement!, { key: ' ' })
    expect(savedSheet().rows[0].cells.title).toBe('true')
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    const rowSelection = screen.getByRole('button', { name: 'Select row 1' })
    fireEvent.click(rowSelection)
    expect(rowSelection.getAttribute('aria-pressed')).toBe('true')
    expect(savedSheet().rows[0].cells.title).toBe('true')
  })
})

describe('row keyboard operations', () => {
  it('moves Enter to an existing row and adds an editable sibling at the end', () => {
    const { cell, savedRows } = setup()
    fireEvent.click(cell('Parent'))
    fireEvent.keyDown(cell('Parent'), { key: 'Enter' })
    expect(document.activeElement).toBe(cell('Child'))
    expect(savedRows()).toHaveLength(3)
    fireEvent.click(cell('Last'))
    fireEvent.keyDown(cell('Last'), { key: 'Enter' })
    const editor = within(screen.getByRole('row', { name: /Row 4/ })).getByRole('textbox')
    expect(document.activeElement).toBe(editor)
    fireEvent.change(editor, { target: { value: 'New' } })
    fireEvent.keyDown(editor, { key: 'Tab' })
    expect(savedRows().map(r => [r.cells.title, r.parentId])).toEqual([['Parent', null], ['Child', 'parent'], ['Last', 'parent'], ['New', 'parent']])
  })
  it('matches the previous visible row when inserting at a hierarchy boundary', () => {
    const { cell, savedRows } = setup()
    fireEvent.click(cell('Child'))
    fireEvent.keyDown(cell('Child'), { key: 'Insert' })
    const editor = within(screen.getByRole('row', { name: /Row 4/ })).getByRole('textbox')
    expect(document.activeElement).toBe(editor)
    expect(savedRows().map(r => [r.cells.title, r.parentId])).toEqual([['Parent', null], ['', null], ['Child', 'parent'], ['Last', 'parent']])
  })
  it('changes hierarchy while preserving an unfinished cell edit', () => {
    const { cell, savedRows } = setup()
    fireEvent.click(cell('Last'))
    fireEvent.keyDown(cell('Last'), { key: 'F2' })
    const editor = screen.getByRole('textbox', { name: 'Edit Row 3 Title' }) as HTMLTextAreaElement
    fireEvent.change(editor, { target: { value: 'In progress' } })
    fireEvent.keyDown(editor, { key: ']', ctrlKey: true })
    expect(savedRows().find(row => row.id === 'last')).toMatchObject({ parentId: 'child', cells: { title: 'Last' } })
    expect(editor.value).toBe('In progress')
    fireEvent.keyDown(editor, { key: '[', ctrlKey: true })
    fireEvent.keyDown(editor, { key: 'Tab' })
    expect(savedRows().find(row => row.id === 'last')).toMatchObject({ parentId: 'parent', cells: { title: 'In progress' } })
  })
})

describe('row threads', () => {
  it('saves posts per row and displays only the latest post in a read-only column', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Add column' }))
    const name = screen.getByLabelText('Name')
    fireEvent.change(name, { target: { value: 'Updates' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    fireEvent.keyDown(document.activeElement!, { key: 'F2' })
    const types = screen.getByRole('listbox', { name: 'Column type options' })
    fireEvent.change(types, { target: { value: 'thread' } })
    fireEvent.keyDown(types, { key: 'Enter', ctrlKey: true })
    const first = screen.getByRole('button', { name: 'Open thread for row 1' })
    fireEvent.click(first)
    const thread = screen.getByRole('complementary', { name: 'Row thread' })
    const composer = within(thread).getByRole('textbox', { name: 'Write a post' })
    expect(document.activeElement).toBe(composer)
    for (const text of ['Started the task', 'Finished the task']) {
      fireEvent.change(composer, { target: { value: text } })
      fireEvent.keyDown(composer, { key: 'Enter' })
    }
    const saved = parseWorkspace(vi.mocked(localRepository.save).mock.lastCall![0]).sheets[0]
    expect(saved.rows[0].posts?.map(post => post.text)).toEqual(['Started the task', 'Finished the task'])
    expect(saved.rows[1].posts).toBeUndefined()
    expect(within(thread).getByRole('log').textContent).toContain('Started the task')
    const latest = screen.getByRole('cell', { name: 'Row 1 Updates: Finished the task (read-only)' })
    fireEvent.keyDown(composer, { key: 'Escape' })
    expect(document.activeElement).toBe(first)
    fireEvent.click(latest)
    fireEvent.keyDown(latest, { key: 'F2' })
    const reopenedComposer = screen.getByRole('textbox', { name: 'Write a post' })
    expect(document.activeElement).toBe(reopenedComposer)
    expect(screen.getByRole('log').textContent).toContain('Finished the task')
    fireEvent.keyDown(reopenedComposer, { key: 'Escape' })
    expect(document.activeElement).toBe(latest)
    fireEvent.keyDown(latest, { key: 'Delete' })
    expect(screen.getByRole('cell', { name: 'Row 1 Updates: Finished the task (read-only)' })).toBe(latest)
    expect(screen.queryByRole('textbox', { name: 'Edit Row 1 Updates' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open thread for row 2' }))
    expect(screen.getByText('No posts yet')).toBeTruthy()
  })
})

describe('column resizing', () => {
  it('updates the dragged column live, enforces the minimum, and saves its width', () => {
    const { savedRows } = setup()
    const handle = screen.getByRole('separator', { name: 'Resize Title column' })
    const columnIndex = handle.closest('th')!.cellIndex
    const header = handle.closest('th')!
    const table = header.closest('table')!
    fireEvent.mouseDown(handle, { button: 0, clientX: 250 })
    fireEvent.mouseMove(window, { clientX: 310 })
    expect((table.querySelectorAll('col')[columnIndex] as HTMLElement).style.width).toBe('310px')
    fireEvent.mouseMove(window, { clientX: 0 })
    fireEvent.mouseUp(window)
    expect((table.querySelectorAll('col')[columnIndex] as HTMLElement).style.width).toBe('80px')
    expect(vi.mocked(localRepository.save).mock.lastCall![0].sheets[0].columns[0].width).toBe(80)
    expect(savedRows()).toHaveLength(3)
  })
})


describe('URL routing', () => {
  const extend = (workspace: Workspace) => {
    workspace.lists = [{ id: 'choices', name: 'Choices', options: ['One'] }]
    workspace.workspaces = [{ id: 'default', name: 'Additional', sheets: [
      { ...workspace.sheets[0], id: 'additional-sheet', name: 'Additional sheet' },
    ] }]
  }

  it('opens an additional workspace sheet directly and restores it on remount', () => {
    setup('/workspaces/~default/sheets/additional-sheet', extend)
    const name = () => screen.getByLabelText<HTMLInputElement>('Sheet name').value
    expect(name()).toBe('Additional sheet')
    cleanup()
    render(<App />)
    expect(name()).toBe('Additional sheet')
    expect(window.location.pathname).toBe('/workspaces/~default/sheets/additional-sheet')
  })

  it('uses history for workspace, sheet, and list navigation without saving on transitions', async () => {
    setup('/', extend)
    const save = vi.mocked(localRepository.save)
    const saveCount = save.mock.calls.length
    fireEvent.change(screen.getByPlaceholderText('Search this sheet'), { target: { value: 'Parent' } })
    const list = () => screen.getByRole('region', { name: 'Edit dropdown list' })
    fireEvent.click(screen.getByRole('button', { name: 'Choices' }))
    expect(window.location.pathname).toBe('/workspaces/default/lists/choices')
    expect(list()).toBeTruthy()

    window.history.back()
    await waitFor(() => expect(screen.getByPlaceholderText<HTMLInputElement>('Search this sheet').value).toBe(''))
    expect(window.location.pathname).toBe('/workspaces/default/sheets/sheet')
    window.history.back()
    await waitFor(() => expect(screen.getByText('Select a sheet from the sidebar.')).toBeTruthy())
    expect(window.location.pathname).toBe('/workspaces/default')
    window.history.forward()
    await waitFor(() => expect(screen.getByLabelText('Sheet name')).toBeTruthy())
    window.history.forward()
    await waitFor(() => expect(list()).toBeTruthy())
    expect(save.mock.calls).toHaveLength(saveCount)
  })

  it('opens a dropdown list directly, keeps its URL on rename, and leaves it after deletion', () => {
    const path = '/workspaces/default/lists/choices'
    setup(path, extend)
    const editor = screen.getByRole('region', { name: 'Edit dropdown list' })
    const name = within(editor).getByRole('textbox', { name: 'List name' })
    fireEvent.change(name, { target: { value: 'Renamed choices' } })
    fireEvent.blur(name)
    expect(window.location.pathname).toBe(path)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'List options for Renamed choices' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete dropdown list' }))
    expect(window.location.pathname).toBe('/workspaces/default')
    expect(screen.queryByRole('region', { name: 'Edit dropdown list' })).toBeNull()
  })

  it.each([
    ['/workspaces/missing', 'Workspace not found.'],
    ['/workspaces/default/sheets/missing', 'Sheet not found.'],
    ['/workspaces/default/sheets/additional-sheet', 'Sheet not found.'],
    ['/workspaces/~default/lists/choices', 'Dropdown list not found.'],
    ['/workspaces/default/lists/deleted', 'Dropdown list not found.'],
    ['/workspaces/default/sheets/%GG', 'Page not found.'],
    ['/workspaces/default/sheets/sheet/extra', 'Page not found.'],
  ])('shows an error and recovery for %s', (path, message) => {
    setup(path, extend)
    expect(screen.getByRole('alert').textContent).toBe(message)
    expect(screen.queryByLabelText('Sheet name')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'All workspaces' }))
    expect(window.location.pathname).toBe('/')
    expect(screen.getByRole('heading', { name: 'Workspaces' })).toBeTruthy()
  })

  it('rejects a deleted original workspace', () => {
    setup('/workspaces/default', workspace => {
      workspace.defaultWorkspaceDeleted = true
      workspace.sheets = []
    })
    expect(screen.getByRole('alert').textContent).toBe('Workspace not found.')
  })
})
