// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import GridCell from './GridCell'

afterEach(cleanup)
function setup(type: 'text' | 'date' | 'status' | 'duration' = 'text', options = ['Not started', 'Done']) {
  const onCommit = vi.fn(), onNavigate = vi.fn(), onIndent = vi.fn()
  render(<table><tbody><tr><GridCell column={{ id: 'title', name: 'Title', type }} options={options} value={type === 'status' ? 'Not started' : type === 'duration' ? '90' : '元の値'} label="Row 1 Title" active entry main depth={0} hasChildren={false} expanded={false} canToggle onSelect={() => {}} onCommit={onCommit} onToggle={() => {}} onNavigate={onNavigate} onIndent={onIndent} /></tr></tbody></table>)
  return { td: screen.getByRole('cell'), onCommit, onNavigate, onIndent }
}
describe('cell selection and editing', () => {
  it('inserts a line break at the selection with Alt+Enter and commits the multiline value with Enter', () => {
    const { td, onCommit, onNavigate } = setup()
    fireEvent.keyDown(td, { key: 'F2' })
    const editor = screen.getByRole('textbox') as HTMLTextAreaElement
    fireEvent.change(editor, { target: { value: 'first replace second' } })
    editor.setSelectionRange(5, 14)
    fireEvent.keyDown(editor, { key: 'Enter', altKey: true })
    expect(editor.value).toBe('first\nsecond')
    expect(editor.selectionStart).toBe(6)
    expect(onCommit).not.toHaveBeenCalled()
    expect(onNavigate).not.toHaveBeenCalled()
    fireEvent.keyDown(editor, { key: 'Enter' })
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('first\nsecond')
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith('Enter', false)
  })

  it('offers no choices when no list is configured and preserves a stored value', () => {
    const { td, onCommit } = setup('status', [])
    fireEvent.keyDown(td, { key: 'F2' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(td.textContent).toContain('Not started')
    expect(onCommit).not.toHaveBeenCalled()
  })
  it.each(['Delete', 'Backspace'])('clears the selected cell with %s without entering edit mode', key => {
    const { td, onCommit, onNavigate } = setup()
    expect(fireEvent.keyDown(td, { key })).toBe(false)
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('')
    expect(onNavigate).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(document.activeElement).toBe(td)
  })
  it.each(['Delete', 'Backspace'])('leaves %s to the editor while editing', key => {
    const { td, onCommit } = setup()
    fireEvent.keyDown(td, { key: 'F2' })
    expect(fireEvent.keyDown(screen.getByRole('textbox'), { key })).toBe(true)
    expect(onCommit).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).not.toBeNull()
  })
  it('clears status values and ignores deletion during IME composition', () => {
    const { td, onCommit } = setup('status')
    fireEvent.keyDown(td, { key: 'Backspace', isComposing: true })
    expect(onCommit).not.toHaveBeenCalled()
    fireEvent.keyDown(td, { key: 'Delete' })
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('')
  })
  it('selects with a single click and does not expose an editor or change the value', () => {
    const { td, onCommit } = setup()
    fireEvent.click(td)
    expect(document.activeElement).toBe(td)
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.keyDown(td, { key: 'a' })
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('a')
    expect(onCommit).not.toHaveBeenCalled()
  })
  it('starts editing with F2 and commits with Enter before navigating down', () => {
    const { td, onCommit, onNavigate } = setup()
    fireEvent.keyDown(td, { key: 'F2' })
    const editor = screen.getByRole('textbox')
    expect(document.activeElement).toBe(editor)
    fireEvent.change(editor, { target: { value: '変更した値' } })
    expect(onCommit).not.toHaveBeenCalled()
    fireEvent.keyDown(editor, { key: 'Enter' })
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('変更した値')
    expect(onNavigate).toHaveBeenCalledWith('Enter', false)
    expect(screen.queryByRole('textbox')).toBeNull()
  })
  it('discards draft changes with Escape and returns focus to the selected cell', () => {
    const { td, onCommit } = setup()
    fireEvent.keyDown(td, { key: 'F2' })
    const editor = screen.getByRole('textbox')
    fireEvent.change(editor, { target: { value: '取り消す値' } })
    fireEvent.keyDown(editor, { key: 'Escape' })
    expect(onCommit).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(document.activeElement).toBe(td)
    expect(td.textContent).toContain('元の値')
  })
  it('commits when focus leaves the cell', () => {
    const { td, onCommit } = setup()
    fireEvent.keyDown(td, { key: 'F2' })
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Save値' } })
    fireEvent.blur(screen.getByRole('textbox'), { relatedTarget: document.body })
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('Save値')
  })
  it('navigates in selection mode but leaves arrow keys to the editor in edit mode', () => {
    const { td, onNavigate } = setup()
    fireEvent.keyDown(td, { key: 'ArrowRight' })
    expect(onNavigate).toHaveBeenCalledWith('ArrowRight', false)
    onNavigate.mockClear()
    fireEvent.keyDown(td, { key: 'F2' })
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'ArrowLeft' })
    expect(onNavigate).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', isComposing: true })
    expect(screen.queryByRole('textbox')).not.toBeNull()
  })
  it('keeps hierarchy shortcuts available in selection mode', () => {
    const { td, onIndent } = setup()
    fireEvent.keyDown(td, { key: ']', ctrlKey: true })
    fireEvent.keyDown(td, { key: '[', ctrlKey: true })
    expect(onIndent.mock.calls).toEqual([['in'], ['out']])
  })
  it('opens the status editor only after F2 and supports cancellation', () => {
    const { td, onCommit } = setup('status')
    fireEvent.click(td)
    fireEvent.keyDown(td, { key: 'a' })
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.keyDown(td, { key: 'F2' })
    const editor = screen.getByRole('listbox')
    fireEvent.change(editor, { target: { value: 'Done' } })
    fireEvent.keyDown(editor, { key: 'Escape' })
    expect(onCommit).not.toHaveBeenCalled()
    expect(td.textContent).toContain('Not started')
  })
  it('allows double-click editing and commits on Shift+Tab', () => {
    const { td, onCommit, onNavigate } = setup()
    fireEvent.doubleClick(td)
    const editor = screen.getByRole('textbox')
    fireEvent.change(editor, { target: { value: '次へ' } })
    fireEvent.keyDown(editor, { key: 'Tab', shiftKey: true })
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('次へ')
    expect(onNavigate).toHaveBeenCalledWith('Tab', true)
  })
})

describe('duration cells', () => {
  it.each([
    ['150', '150'], ['１５０', '150'], ['1:45', '105'],
    ['１：４５', '105'], ['1：４５', '105'], ['2h 30m', '150'], ['30m', '30'],
  ])('stores %s as %s minutes', (input, minutes) => {
    const { td, onCommit, onNavigate } = setup('duration')
    expect(td.textContent).toBe('1h 30m')
    fireEvent.keyDown(td, { key: 'F2' })
    const editor = screen.getByRole('textbox') as HTMLInputElement
    expect(editor.value).toBe('1h 30m')
    fireEvent.change(editor, { target: { value: input } })
    fireEvent.keyDown(editor, { key: 'Enter' })
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(minutes)
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith('Enter', false)
  })

  it('keeps invalid keyboard edits open for correction', () => {
    const { td, onCommit, onNavigate } = setup('duration')
    fireEvent.keyDown(td, { key: '１' })
    const editor = screen.getByRole('textbox') as HTMLInputElement
    expect(editor.value).toBe('１')
    fireEvent.change(editor, { target: { value: '1:60' } })
    fireEvent.keyDown(editor, { key: 'Enter' })
    expect(editor.getAttribute('aria-invalid')).toBe('true')
    expect(onCommit).not.toHaveBeenCalled()
    expect(onNavigate).not.toHaveBeenCalled()
  })
})
