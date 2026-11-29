import { useEffect, useRef, useState, type RefObject } from 'react'
import { MessageCircle, Send, X } from 'lucide-react'
import type { ThreadPost } from './data'

const postTime = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' })

export default function ThreadPanel({ rowLabel, posts, composer, onClose, onPost }: {
  rowLabel: string
  posts: readonly ThreadPost[]
  composer: RefObject<HTMLTextAreaElement | null>
  onClose(): void
  onPost(text: string): void
}) {
  const [draft, setDraft] = useState('')
  const history = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (history.current) history.current.scrollTop = history.current.scrollHeight
  }, [posts.length])

  const send = () => {
    const text = draft.trim()
    if (!text) return
    onPost(text)
    setDraft('')
    composer.current?.focus()
  }
  return <aside className="thread-panel" aria-label="Row thread" onKeyDown={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      event.preventDefault()
      onClose()
    }
  }}>
    <header className="thread-heading">
      <div><h2><MessageCircle size={17} />Thread</h2><p title={rowLabel}>{rowLabel}</p></div>
      <button className="tool" aria-label="Close thread" onClick={onClose}><X size={17} /></button>
    </header>
    <div className="thread-history" role="log" aria-label="Thread posts" ref={history}>
      {posts.length === 0 && <p className="thread-empty">No posts yet</p>}
      {posts.map(post => <article key={post.id} className="thread-post">
        <time dateTime={post.createdAt}>{postTime.format(new Date(post.createdAt))}</time>
        <p>{post.text}</p>
      </article>)}
    </div>
    <form className="thread-composer" onSubmit={event => { event.preventDefault(); send() }}>
      <textarea ref={composer} autoFocus rows={3} aria-label="Write a post" placeholder="Write a post…" value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.altKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
          event.preventDefault()
          send()
        }
      }} />
      <button className="primary" type="submit" disabled={!draft.trim()}><Send size={14} />Send</button>
    </form>
  </aside>
}
