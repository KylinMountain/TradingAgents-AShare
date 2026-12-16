import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { tradingRoles, defaultAnalystIds } from './catalog.mts'
import { composeTradingTeam, coordinatorPreset } from './compose.mts'

const [dsh] = process.argv.slice(2)
if (!dsh) throw Error('Usage: node native-smoke.mts <absolute path to DSH CLI>')
const home = mkdtempSync(join(tmpdir(), 'ta-dsh-team-'))
const profile = join(home,'profiles','ta-smoke')
mkdirSync(profile,{recursive:true})
writeFileSync(join(profile,'package.json'), JSON.stringify({name:'ta-smoke',private:true,dsh:{profile:{bundles:[]}}}))
const probe = join(home,'probe.mjs')
const selected = [...defaultAnalystIds]
const presetIds = tradingRoles.map(role => 'ta-' + role.id).sort()
writeFileSync(probe,`
import assert from 'node:assert/strict'
export const inject = ['tools','agentPresets','subagents']
export function apply(ctx) {
  setTimeout(() => {
    const comps = ctx.agentPresets.inspectCompositions()
    const coordinator = comps.find(row => row.id === ${JSON.stringify(coordinatorPreset)})
    assert.ok(coordinator)
    const children = comps.filter(row => row !== coordinator)
    assert.deepEqual(children.map(row => row.id).sort(),${JSON.stringify(presetIds)})
    assert.ok(children.every(row => row.modules.length === 0 && row.leakedServices.length === 0))
    assert.equal(coordinator.leakedServices.length,0)
    assert.equal(coordinator.modules.length,${presetIds.length})
    assert.ok(coordinator.modules.every(row => row.moduleName === '@deepseek-ai/dsh-tool-subagent'))
    assert.deepEqual(ctx.tools.getAll().map(tool => tool.name),[])
    console.log('TA native preset composition PASS: ${presetIds.length} declared roles; no global tools')
  },30)
}`)
const pkg = (id: string) => ({ id, name:'@deepseek-ai/dsh-'+id })
writeFileSync(join(profile,'cordis.patch.yml'),JSON.stringify([{insert:[
  {...pkg('session-persistence-jsonl'),config:{root:join(home,'sessions')}},
  pkg('session-data-persisted'),pkg('session-store'),pkg('session-projection'),pkg('system-prompt'),
  pkg('tools'),pkg('tool-registry-native'),pkg('agent'),
  pkg('sandbox-local'),{...pkg('sandbox-policy'),config:{mode:'read-only',workspaceRoot:home}},
  pkg('fs-sandbox'),pkg('working-directory'),pkg('subagent'),pkg('subagent-spawn-in-process'),
  {...pkg('agent-preset-registry'),config:{default:coordinatorPreset}},{id:'probe',name:probe},
]}, ...composeTradingTeam(tradingRoles,selected)]))
const out = spawnSync(resolve(dsh),['--profile','ta-smoke'],{
  cwd:home,env:{HOME:home,DSH_HOME:home,XDG_CONFIG_HOME:home,XDG_DATA_HOME:home,PATH:'/usr/bin:/bin'},
  encoding:'utf8',timeout:20_000,
})
if (out.error) throw out.error
assert.equal(out.status,0,out.stderr)
assert.match(out.stdout,/TA native preset composition PASS/,out.stderr)
console.log(out.stdout.trim())
