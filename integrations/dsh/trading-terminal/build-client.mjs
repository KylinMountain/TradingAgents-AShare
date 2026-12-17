import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const cwd = fileURLToPath(new URL('.', import.meta.url))
const manifest = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'))
const output = spawnSync(process.env.ESBUILD || 'esbuild', [
  'client-entry.tsx', '--bundle', '--format=cjs', '--platform=browser',
  '--target=es2022', '--jsx=automatic', '--external:react', '--external:react/jsx-runtime',
], { cwd, encoding: 'utf8' })
if (output.error) throw output.error
if (output.status !== 0) throw new Error(output.stderr)
mkdirSync(join(cwd, 'lib'), { recursive: true })
writeFileSync(join(cwd, 'lib/client.js'),
  'window.__ModuleLoader__.load({id:' + JSON.stringify(manifest.name)
  + ',factory:require=>{const module={exports:{}};const exports=module.exports;\n'
  + output.stdout + '\nreturn module.exports},meta:()=>({})});\n')
