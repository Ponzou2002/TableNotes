import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
declare const process: { env: { TABLE_NOTE_API_PORT?: string } }

const proxy = { '/api': `http://127.0.0.1:${process.env.TABLE_NOTE_API_PORT ?? '3001'}` }
export default defineConfig({ plugins: [react()], server: { proxy }, preview: { proxy } })
