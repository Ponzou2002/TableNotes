import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { openServerWorkspace } from './serverRepository'
import './styles.css'

const root = ReactDOM.createRoot(document.getElementById('root')!)
root.render(<main className="page" role="status">Loading workspace…</main>)
openServerWorkspace().then(server => {
  root.render(<React.StrictMode><App server={server} /></React.StrictMode>)
}).catch(() => {
  root.render(<main className="page"><div className="error-banner" role="alert">Could not load the workspace.</div><button className="tool" onClick={() => location.reload()}>Reload</button></main>)
})
