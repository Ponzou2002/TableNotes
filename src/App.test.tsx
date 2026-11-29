// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import App from './App'
import { localRepository } from './repository'
import type { Workspace } from './data'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

function setup() {
  const workspace: Workspace = { version: 1, sheets: [{ id: 'sheet', name: 'Test', description: '', icon: 'table', mainColumnId: 'title', columns: [{ id: 'title', name: 'Title', type: 'text' }], rows: [
    { id: 'parent', parentId: null, collapsed: false, cells: { title: 'Parent' } },
    { id: 'child', parentId: 'parent', collapsed: false, cells: { title: 'Child' } },
    { id: 'last', parentId: 'parent', collapsed: false, cells: { title: 'Last' } },
  ] }] }
  vi.spyOn(localRepository, 'load').mockReturnValue(workspace)
  const save = vi.spyOn(localRepository, 'save').mockImplementation(() => {})
  render(<App />)
  const cell = (label: string) => screen.getByRole('cell', { name: new RegExp(label) })
  const savedRows = () => save.mock.lastCall![0].sheets[0].rows
  return { cell, savedRows }
}

describe('row keyboard operations', () => {
  it('moves Enter to an existing row and adds an editable sibling at the end', () => {
    const { cell, savedRows } = setup()
    fireEvent.click(cell('Parent'))
    fireEvent.keyDown(cell('Parent'), { key: 'Enter' })
    expect(document.activeElement).toBe(cell('Child'))
    expect(savedRows()).toHaveLength(3)
    fireEvent.click(cell('Last'))
    fireEvent.keyDown(cell('Last'), { key: 'Enter' })
    const editor = within(screen.getByRole('row', { name: /4行目/ })).getByRole('textbox')
    expect(document.activeElement).toBe(editor)
    fireEvent.change(editor, { target: { value: 'New' } })
    fireEvent.keyDown(editor, { key: 'Tab' })
    expect(savedRows().map(r => [r.cells.title, r.parentId])).toEqual([['Parent', null], ['Child', 'parent'], ['Last', 'parent'], ['New', 'parent']])
  })
  it('inserts an editable sibling above the selected row without changing existing relationships', () => {
    const { cell, savedRows } = setup()
    fireEvent.click(cell('Child'))
    fireEvent.keyDown(cell('Child'), { key: 'Insert' })
    const editor = within(screen.getByRole('row', { name: /2行目/ })).getByRole('textbox')
    expect(document.activeElement).toBe(editor)
    expect(savedRows().map(r => [r.cells.title, r.parentId])).toEqual([['Parent', null], ['', 'parent'], ['Child', 'parent'], ['Last', 'parent']])
  })
})

describe('column resizing', () => {
  it('updates the dragged column live, enforces the minimum, and saves its width', () => {
    const { savedRows } = setup()
    const handle = screen.getByRole('separator', { name: 'Titleの列幅を変更' })
    const header = handle.closest('th')!
    const table = header.closest('table')!
    fireEvent.mouseDown(handle, { button: 0, clientX: 250 })
    fireEvent.mouseMove(window, { clientX: 310 })
    expect((table.querySelectorAll('col')[2] as HTMLElement).style.width).toBe('310px')
    fireEvent.mouseMove(window, { clientX: 0 })
    fireEvent.mouseUp(window)
    expect((table.querySelectorAll('col')[2] as HTMLElement).style.width).toBe('80px')
    expect(vi.mocked(localRepository.save).mock.lastCall![0].sheets[0].columns[0].width).toBe(80)
    expect(savedRows()).toHaveLength(3)
  })
})
