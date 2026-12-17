import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { composeTradingTeam } from '../trading-team/compose.mts'
import { tradingRoles, defaultAnalystIds } from '../trading-team/catalog.mts'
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

const teamPatch = composeTradingTeam(tradingRoles, defaultAnalystIds)
for (const preset of teamPatch[0].insert) {
  const coordinator = preset.id === 'ta-coordinator'
  preset.config.plugins.push({
    id: 'ta-research-scope', name: manifest.name + '/research-scope',
    config: coordinator ? {role:'coordinator',delegationTools:[]} : {role:'seat'},
  })
}
writeFileSync(join(cwd, 'lib/cordis.patch.yml'), JSON.stringify([
  { insert: [{id:'tradingagents-terminal', name:manifest.name}] },
  ...teamPatch,
],null,2)+'\n')
const hostDomain = spawnSync(process.env.ESBUILD || 'esbuild', [
  '../trading-team/run-products.mts', '--bundle', '--format=esm', '--platform=node',
  '--target=node24', '--outfile=lib/run-products.mjs',
], { cwd, encoding: 'utf8' })
if (hostDomain.error) throw hostDomain.error
if (hostDomain.status !== 0) throw new Error(hostDomain.stderr)
