import { build } from 'esbuild'
import { copyFile } from 'node:fs/promises'
await build({
  entryPoints: ['src/main.jsx'],
  outfile: 'dist/app.js',
  bundle: true,
  minify: true,
  jsx: 'automatic',
  target: 'es2022',
  legalComments: 'inline',
})
await copyFile('index.html','dist/index.html')
