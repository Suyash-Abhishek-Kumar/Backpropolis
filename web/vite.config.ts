import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, runnerImport, type Plugin } from 'vite'
import type { PageInfo } from './src/site/pages'

/** Writes an HTML file for every page, so each address works when opened directly. */
function pages(): Plugin {
  let out = ''
  const safe = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  return {
    name: 'pages',
    apply: 'build',
    configResolved(config) { out = resolve(config.root, config.build.outDir) },
    async closeBundle() {
      const { NOT_FOUND, PAGES } = (await runnerImport<typeof import('./src/site/pages')>('./src/site/pages.ts')).module
      const html = readFileSync(join(out, 'index.html'), 'utf8')
      const fill = (p: PageInfo) => html
        .replace(/<title>.*<\/title>/, () => `<title>${safe(p.title)}</title>`)
        .replace('name="description" content=""', () => `name="description" content="${safe(p.about)}"`)
      for (const p of PAGES) {
        mkdirSync(join(out, p.path), { recursive: true })
        writeFileSync(join(out, p.path, 'index.html'), fill(p))
      }
      writeFileSync(join(out, '404.html'), fill(NOT_FOUND))
    },
  }
}

// GitHub Pages serves the site from a folder: BASE_PATH=/Backpropolis/
export default defineConfig({ plugins: [react(), pages()], base: process.env.BASE_PATH ?? '/' })
