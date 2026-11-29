import { useRef, useState } from 'react'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import type { DropdownList } from './data'

export default function DropdownListEditor({ list, returnToColumn, onClose, onChange }: {
  list: DropdownList
  returnToColumn: boolean
  onClose(): void
  onChange(change: Partial<Pick<DropdownList, 'name' | 'options'>>): void
}) {
  const [name, setName] = useState(list.name)
  const [option, setOption] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const saveName = () => {
    const next = name.trim() || list.name
    setName(next)
    if (next !== list.name) onChange({ name: next })
  }
  const add = (event: React.FormEvent) => {
    event.preventDefault()
    const text = option.trim()
    if (!text || list.options.includes(text)) return
    onChange({ options: [...list.options, text] })
    setOption('')
    input.current?.focus()
  }
  return <section className="dropdown-editor" aria-label="選択肢リストの編集" onKeyDown={event => {
    if (!returnToColumn || event.key !== 'Escape' || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    onClose()
  }}>
    <button className="tool" aria-keyshortcuts={returnToColumn ? 'Escape' : undefined} onClick={onClose}><ArrowLeft size={16} />{returnToColumn ? '列の編集に戻る' : 'シートに戻る'}{returnToColumn && <kbd aria-hidden="true">Esc</kbd>}</button>
    <label className="list-title">リスト名<input value={name} onChange={event => setName(event.target.value)} onBlur={saveName} maxLength={80} onKeyDown={event => {
      if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); input.current?.focus() }
    }} /></label>
    <form onSubmit={add}>
      <table className="dropdown-options">
        <thead><tr><th scope="col">選択肢</th></tr></thead>
        <tbody>
          {list.options.map(text => <tr key={text}><td><div>
            <span>{text}</span>
            <button type="button" className="tool danger" aria-label={`「${text}」を削除`} onClick={() => onChange({ options: list.options.filter(value => value !== text) })}><Trash2 size={15} /></button>
          </div></td></tr>)}
          <tr><td><div>
            <input autoFocus ref={input} aria-label="新しい選択肢" value={option} onChange={event => setOption(event.target.value)} />
            <button type="submit" className="tool" disabled={!option.trim() || list.options.includes(option.trim())}><Plus size={15} />追加</button>
          </div></td></tr>
        </tbody>
      </table>
    </form>
  </section>
}
