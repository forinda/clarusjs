import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import { clarusjsDevtools } from '../../src/index.ts'

export default defineConfig({ plugins: [clarusjs({ routes: { '/admin/*': 'server' } }), clarusjsDevtools()] })
