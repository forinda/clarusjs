import { defineConfig } from 'vite'
import clarusjs from '../../../src/vite/plugin.ts'

export default defineConfig({ plugins: [clarusjs({ routes: { '/account/*': 'server', '/app/*': 'client' }, fragments: true, collapseWhitespace: false, compress: true })] })
