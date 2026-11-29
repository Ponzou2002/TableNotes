// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import App from './App'
import { localRepository } from './repository'
import { parseWorkspace } from './workspace'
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
  fireEvent.click(screen.getByRole('button', { name: 'マイワークスペース 1 シート' }))
  const cell = (label: string) => screen.getByRole('cell', { name: new RegExp(label) })
  const savedRows = () => save.mock.lastCall![0].sheets[0].rows
  return { cell, savedRows }
}

describe('workspace organization', () => {
  it('renames and deletes the original workspace from home without affecting another workspace', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'ワークスペース一覧' }))
    fireEvent.click(screen.getByRole('button', { name: 'ワークスペースを作成' }))
    fireEvent.change(screen.getByLabelText('名前'), { target: { value: '個人用' } })
    fireEvent.click(screen.getByRole('button', { name: '作成する' }))
    fireEvent.click(screen.getByRole('button', { name: 'マイワークスペースのメニュー' }))
    fireEvent.click(screen.getByRole('button', { name: '名前を変更' }))
    fireEvent.change(screen.getByLabelText('名前'), { target: { value: '仕事用' } })
    fireEvent.click(screen.getByRole('button', { name: '保存する' }))
    const persisted = () => parseWorkspace(vi.mocked(localRepository.save).mock.lastCall![0])
    expect(persisted().defaultWorkspaceName).toBe('仕事用')
    expect(persisted().sheets[0].name).toBe('Test')

    fireEvent.click(screen.getByRole('button', { name: '仕事用のメニュー' }))
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    const remove = screen.getByRole('button', { name: 'ワークスペースを削除' })
    fireEvent.click(remove)
    expect(persisted().sheets).toHaveLength(1)
    fireEvent.click(remove)
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(persisted()).toMatchObject({ defaultWorkspaceDeleted: true, sheets: [], workspaces: [{ name: '個人用' }] })
    expect(screen.queryByRole('button', { name: /仕事用/ })).toBeNull()
    expect(screen.getByRole('button', { name: /個人用.*0 シート/ })).toBeTruthy()
  })

  it('switches home views and keeps new workspaces separate from existing sheets', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'ワークスペース一覧' }))
    const listView = screen.getByRole('button', { name: 'リスト' })
    fireEvent.click(listView)
    expect(listView.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'ワークスペースを作成' }))
    fireEvent.change(screen.getByLabelText('名前'), { target: { value: '個人用' } })
    fireEvent.click(screen.getByRole('button', { name: '作成する' }))
    fireEvent.click(screen.getByRole('button', { name: /個人用.*0 シート/ }))
    expect(screen.getByText('シートがありません')).toBeTruthy()
    const persisted = parseWorkspace(vi.mocked(localRepository.save).mock.lastCall![0])
    expect(persisted.sheets[0].name).toBe('Test')
    expect(persisted.workspaces?.[0]).toMatchObject({ name: '個人用', sheets: [] })
  })

  it('creates a subfolder from its parent menu and moves a sheet there and back by drag and drop', () => {
    setup()
    const createFolder = (name: string) => {
      fireEvent.change(screen.getByLabelText('名前'), { target: { value: name } })
      fireEvent.click(screen.getByRole('button', { name: '作成する' }))
    }
    fireEvent.click(screen.getByRole('button', { name: 'フォルダを作成' }))
    createFolder('親')
    fireEvent.click(screen.getByRole('button', { name: '親のメニュー' }))
    fireEvent.click(within(screen.getByRole('navigation', { name: 'ワークスペースの項目' })).getByRole('button', { name: 'フォルダを作成' }))
    createFolder('子')

    const tree = screen.getByRole('navigation', { name: 'ワークスペースの項目' })
    const values = new Map<string, string>()
    const dataTransfer = {
      setData: (type: string, value: string) => values.set(type, value),
      getData: (type: string) => values.get(type) ?? '',
      get types() { return [...values.keys()] },
    }
    const moveTo = (target: HTMLElement) => {
      fireEvent.dragStart(within(tree).getByRole('button', { name: 'Test' }), { dataTransfer })
      fireEvent.dragOver(target, { dataTransfer })
      fireEvent.drop(target, { dataTransfer })
    }
    const loadSaved = () => parseWorkspace(vi.mocked(localRepository.save).mock.lastCall![0])
    moveTo(within(tree).getByRole('button', { name: '子' }))
    const [parent, child] = loadSaved().folders!
    expect(child.parentId).toBe(parent.id)
    expect(loadSaved().sheets[0].folderId).toBe(child.id)
    moveTo(screen.getByText('ワークスペース直下'))
    expect(loadSaved().sheets[0].folderId).toBeUndefined()
  })

  it('deletes a folder with its sheets, preserves other sheets, and saves an empty workspace', () => {
    setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const create = (title: string) => {
      fireEvent.change(screen.getByLabelText('名前'), { target: { value: title } })
      fireEvent.click(screen.getByRole('button', { name: '作成する' }))
    }
    fireEvent.click(screen.getByRole('button', { name: 'フォルダを作成' }))
    create('仕事')
    const save = vi.mocked(localRepository.save)
    const folder = save.mock.lastCall![0].folders![0]
    fireEvent.click(screen.getByRole('button', { name: 'シートを作成' }))
    fireEvent.change(screen.getByLabelText('作成先'), { target: { value: folder.id } })
    create('タスク')
    expect(parseWorkspace(save.mock.lastCall![0]).sheets[1].folderId).toBe(folder.id)
    fireEvent.click(screen.getByRole('button', { name: '仕事のメニュー' }))
    fireEvent.click(screen.getByRole('button', { name: 'フォルダを削除' }))
    expect(parseWorkspace(save.mock.lastCall![0]).folders).toEqual([])
    expect(parseWorkspace(save.mock.lastCall![0]).sheets.map(sheet => sheet.name)).toEqual(['Test'])
    expect((screen.getByLabelText('シート名') as HTMLInputElement).value).toBe('Test')
    fireEvent.click(screen.getByRole('button', { name: 'Testのシートメニュー' }))
    fireEvent.click(screen.getByRole('button', { name: 'シートを削除' }))
    expect(screen.getByText('シートがありません')).toBeTruthy()
    expect(parseWorkspace(save.mock.lastCall![0]).sheets).toEqual([])
  })
})

describe('keyboard-first sheet editing', () => {
  it('moves from the column name to its type and creates and reuses a separate list of text choices', () => {
    const { cell } = setup()
    const first = cell('1行目 Title')
    fireEvent.click(first)
    fireEvent.keyDown(first, { key: 'PageUp' })
    fireEvent.keyDown(document.activeElement!, { key: 'F2' })
    const name = screen.getByLabelText('名前')
    fireEvent.change(name, { target: { value: '優先度' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    const type = screen.getByRole('button', { name: '列タイプ テキスト' })
    expect(document.activeElement).toBe(type)
    fireEvent.keyDown(type, { key: 'F2' })
    const typeChoices = screen.getByRole('listbox', { name: '列タイプの選択肢' }) as HTMLSelectElement
    expect(document.activeElement).toBe(typeChoices)
    fireEvent.keyDown(typeChoices, { key: 'ArrowDown' })
    expect(typeChoices.value).toBe('status')
    fireEvent.keyDown(typeChoices, { key: 'ArrowUp' })
    expect(typeChoices.value).toBe('text')
    fireEvent.keyDown(typeChoices, { key: 'ArrowDown' })
    fireEvent.keyDown(typeChoices, { key: 'Enter' })
    expect(document.activeElement).toBe(screen.getByLabelText('使用するリスト'))
    expect(within(screen.getByLabelText('使用するリスト')).getAllByRole('option').map(item => item.textContent)).toEqual(['リスト未選択'])
    fireEvent.click(screen.getByRole('button', { name: '新しいリストを作成' }))
    const editor = screen.getByRole('region', { name: '選択肢リストの編集' })
    expect(within(editor).getAllByRole('columnheader')).toHaveLength(1)
    const option = within(editor).getByLabelText('新しい選択肢')
    const add = (value: string) => {
      fireEvent.change(option, { target: { value } })
      fireEvent.submit(option.closest('form')!)
    }
    add('高')
    add('中')
    fireEvent.click(within(editor).getByRole('button', { name: '「中」を削除' }))
    fireEvent.keyDown(option, { key: 'Escape' })
    const saved = () => parseWorkspace(vi.mocked(localRepository.save).mock.lastCall![0])
    expect((screen.getByLabelText('使用するリスト') as HTMLSelectElement).value).toBe(saved().lists![0].id)
    const list = screen.getByLabelText('使用するリスト')
    expect(document.activeElement).toBe(list)
    fireEvent.keyDown(list, { key: 'Enter' })
    fireEvent.keyDown(list, { key: 'ArrowDown' })
    const newList = screen.getByRole('button', { name: '新しいリストを作成' })
    expect(document.activeElement).toBe(newList)
    fireEvent.keyDown(newList, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '保存する' }))
    fireEvent.click(document.activeElement!)
    expect(saved().lists![0]).toMatchObject({ name: '優先度', options: ['高'] })
    expect(saved().sheets[0].columns[0].listId).toBe(saved().lists![0].id)
    const priority = cell('1行目 優先度')
    fireEvent.click(priority)
    fireEvent.keyDown(priority, { key: 'F2' })
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map(item => item.textContent)).toEqual(['高'])
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: '優先度のリストメニュー' }))
    fireEvent.click(screen.getByRole('button', { name: '選択肢リストを削除' }))
    expect(saved().lists).toEqual([])
    expect(saved().sheets[0].columns[0].listId).toBeUndefined()
    expect(saved().sheets[0].rows[0].cells.title).toBe('Parent')
  })

  it('creates a column with Ctrl+Enter from the name field', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: '列を追加' }))
    const name = screen.getByLabelText('名前')
    fireEvent.change(name, { target: { value: 'メモ' } })
    fireEvent.keyDown(name, { key: 'Enter', ctrlKey: true })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('columnheader', { name: '列名: メモ' })).toBeTruthy()
  })

  it('accepts typing in the first row and changes a column through its keyboard-focused header', () => {
    setup()
    const tree = screen.getByRole('navigation', { name: 'ワークスペースの項目' })
    fireEvent.click(within(tree.parentElement!).getByRole('button', { name: 'シートを作成' }))
    fireEvent.change(screen.getByLabelText('名前'), { target: { value: '新規' } })
    fireEvent.click(screen.getByRole('button', { name: '作成する' }))

    const savedSheet = () => parseWorkspace(vi.mocked(localRepository.save).mock.lastCall![0]).sheets[1]
    expect(savedSheet().rows).toHaveLength(0)
    expect(savedSheet().columns).toMatchObject([{ id: 'title', type: 'text' }])
    const first = screen.getByRole('cell', { name: '1行目 タイトル: 空欄' })
    expect(document.activeElement).toBe(first)
    fireEvent.keyDown(first, { key: 'A' })
    fireEvent.keyDown(screen.getByRole('textbox', { name: '1行目 タイトルを編集' }), { key: 'F2' })
    expect(savedSheet().rows[0].cells.title).toBe('A')

    fireEvent.keyDown(first, { key: 'PageUp' })
    const header = screen.getByRole('columnheader', { name: '列名: タイトル' })
    expect(document.activeElement).toBe(header)
    fireEvent.keyDown(header, { key: 'F2' })
    fireEvent.change(screen.getByLabelText('名前'), { target: { value: '済' } })
    fireEvent.keyDown(screen.getByRole('button', { name: '列タイプ テキスト' }), { key: 'F2' })
    fireEvent.change(screen.getByRole('listbox', { name: '列タイプの選択肢' }), { target: { value: 'checkbox' } })
    fireEvent.click(screen.getByRole('button', { name: '保存する' }))
    expect(document.activeElement).toBe(header)
    fireEvent.keyDown(header, { key: 'PageDown' })
    fireEvent.keyDown(document.activeElement!, { key: ' ' })
    expect(savedSheet().rows[0].cells.title).toBe('true')
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    const rowSelection = screen.getByRole('button', { name: '1行目を選択' })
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
