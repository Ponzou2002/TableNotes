import { fork, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const [mode, ...args] = process.argv.slice(2)
const codeDemo = mode === 'code-demo'
const viteEntry = fileURLToPath(new URL('./node_modules/vite/bin/vite.js', import.meta.url))
const api = fork(fileURLToPath(new URL('./server.mjs', import.meta.url)), {
  env: { ...process.env, TABLE_NOTE_API_PORT: '0', ...(codeDemo ? {
    TABLE_NOTE_DB: fileURLToPath(new URL('./data/code-prototype.db', import.meta.url)), TABLE_NOTE_CODE_DEMO: '1',
  } : {}) },
})
let vite
let stopping = false

function stop(code) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  api.kill()
  vite?.kill()
}

api.once('message', port => {
  if (stopping) return
  api.disconnect()
  const command = mode === 'preview' ? ['preview'] : []
  vite = spawn(process.execPath, [viteEntry, ...command, '--host', '127.0.0.1', ...(codeDemo ? ['--port', '5174', '--strictPort'] : []), ...args], {
    env: { ...process.env, TABLE_NOTE_API_PORT: String(port) },
    stdio: 'inherit',
  })
  vite.on('error', error => {
    console.error(error)
    stop(1)
  })
  vite.on('exit', code => stop(code ?? 1))
})

api.on('error', error => {
  console.error(error)
  stop(1)
})
api.on('exit', code => stop(code || 1))
process.on('SIGINT', () => stop(130))
process.on('SIGTERM', () => stop(143))
