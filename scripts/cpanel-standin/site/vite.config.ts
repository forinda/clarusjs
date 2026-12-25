import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import cpanel, { cpanelStorage } from '@clarusjs/deploy/cpanel'

export default defineConfig({ plugins: [clarusjs(), cpanel(), cpanelStorage()] })
