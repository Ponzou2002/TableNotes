import { createServer } from 'node:http'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { parseWorkspace } from './src/workspace.ts'

const databasePath = resolve(process.env.TABLE_NOTE_DB || 'data/workspace.db')
mkdirSync(dirname(databasePath), { recursive: true })
const db = new DatabaseSync(databasePath)
db.exec(`
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS workspace (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    revision INTEGER NOT NULL,
    document TEXT NOT NULL
  );
`)
const read = db.prepare('SELECT revision, document FROM workspace WHERE id = 1')
const insert = db.prepare('INSERT OR IGNORE INTO workspace VALUES (1, 1, ?)')
if (process.env.TABLE_NOTE_CODE_DEMO === '1' && !read.get()) {
  const { createCodeDemo } = await import('./src/codeDemo.ts')
  insert.run(JSON.stringify(parseWorkspace(createCodeDemo())))
}
const update = db.prepare('UPDATE workspace SET revision = revision + 1, document = ? WHERE id = 1 AND revision = ?')
const bodyLimit = 10 * 1024 * 1024

function send(response, status, body) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  response.end(JSON.stringify(body))
}

createServer(async (request, response) => {
  if (request.url !== '/api/workspace') return send(response, 404, { error: 'Not found' })
  try {
    if (request.method === 'GET') {
      const row = read.get()
      return send(response, 200, row
        ? { revision: row.revision, workspace: JSON.parse(row.document) }
        : { revision: 0, workspace: null })
    }
    if (request.method !== 'PUT') {
      response.setHeader('Allow', 'GET, PUT')
      return send(response, 405, { error: 'Method not allowed' })
    }
    if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
      return send(response, 415, { error: 'JSON required' })
    }

    const chunks = []
    let size = 0
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      size += chunk.length
      if (size > bodyLimit) {
        send(response, 413, { error: 'Workspace is too large' })
        request.resume()
        return
      }
      chunks.push(chunk)
    }

    let revision, document
    try {
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      revision = payload.revision
      if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('Invalid revision')
      document = JSON.stringify(parseWorkspace(payload.workspace))
    } catch {
      return send(response, 400, { error: 'Invalid workspace' })
    }

    const result = revision === 0 ? insert.run(document) : update.run(document, revision)
    if (result.changes === 1) return send(response, 200, { revision: revision + 1 })

    const current = read.get()
    if (current?.revision === revision + 1 && current.document === document) {
      return send(response, 200, { revision: current.revision })
    }
    return send(response, 409, { error: 'Workspace has changed' })
  } catch (error) {
    console.error(error)
    if (!response.headersSent && !response.destroyed) {
      send(response, 500, { error: 'Could not access workspace' })
    }
  }
}).listen(Number(process.env.TABLE_NOTE_API_PORT ?? 3001), '127.0.0.1', function () {
  const { port } = this.address()
  console.log(`Table Note API listening on http://127.0.0.1:${port}`)
  process.send?.(port)
})
