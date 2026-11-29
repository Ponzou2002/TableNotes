import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { openServerWorkspace } from './serverRepository'
import './styles.css'

const root = ReactDOM.createRoot(document.getElementById('root')!)
root.render(<main className="page" role="status">ワークスペースを読み込み中…</main>)
openServerWorkspace().then(server => {
  root.render(<React.StrictMode><App server={server} /></React.StrictMode>)
}).catch(() => {
  root.render(<main className="page"><div className="error-banner" role="alert">ワークスペースを読み込めませんでした。</div><button className="tool" onClick={() => location.reload()}>再読み込み</button></main>)
})
