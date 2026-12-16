import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { composeTradingTeam } from './compose.mts'
import { tradingRoles, defaultAnalystIds } from './catalog.mts'
import { evidence,bullDraft,bearDraft } from './team-e2e-fixture.mts'
const [dsh]=process.argv.slice(2)
if(!dsh) throw Error('Usage: node team-e2e.mts /absolute/dsh')
const home=mkdtempSync(join(tmpdir(),'ta-team-e2e-'))
const fixtureDir=mkdtempSync(join(tmpdir(),'ta-team-e2e-host-'))
const fixture=join(fixtureDir,'host-fixture.json')
writeFileSync(fixture,JSON.stringify({evidence,drafts:[bullDraft,bearDraft]}),{mode:0o600})
const workspace=join(home,'workspace')
mkdirSync(workspace)
const profile=join(home,'profiles','ta-e2e')
mkdirSync(profile,{recursive:true})
writeFileSync(join(profile,'package.json'),JSON.stringify({name:'ta-e2e',private:true,dsh:{profile:{bundles:[]}}}))
const pkg=(id:string)=>({id,name:'@deepseek-ai/dsh-'+id})
const seats=['bull_researcher','bear_researcher']
const [coordinator,...children]=composeTradingTeam(tradingRoles,defaultAnalystIds)[0].insert
const scope=fileURLToPath(new URL('team-e2e-scope.mjs',import.meta.url))
const teamRows=[
  {...coordinator,config:{...coordinator.config,
    plugins:coordinator.config.plugins.filter(row=>seats.some(seat=>row.id==='ta_delegate_'+seat))}},
  ...children.filter(row=>seats.some(seat=>row.id==='ta-'+seat))
    .map(row=>({...row,config:{...row.config,plugins:[{id:'child-read-scope',name:scope}]}})),
]
assert.equal(teamRows.length,3)
writeFileSync(join(profile,'cordis.patch.yml'),JSON.stringify([{insert:[
  {...pkg('session-persistence-jsonl'),config:{root:join(home,'sessions')}},
  pkg('session-data-persisted'),pkg('session-store'),{...pkg('session-query-sqlite'),config:{path:':memory:',openAt:'never'}},pkg('session-projection'),pkg('system-prompt'),
  pkg('tools'),pkg('tool-registry-native'),pkg('agent'),pkg('agent-loop'),pkg('llm'),pkg('mcp-resources'),pkg('jobs-local'),
  pkg('sandbox-local'),{...pkg('sandbox-policy'),config:{mode:'read-only',workspaceRoot:workspace}},
  pkg('fs-sandbox'),pkg('working-directory'),pkg('subagent'),pkg('subagent-spawn-in-process'),
  {...pkg('agent-preset-registry'),config:{default:'ta-coordinator'}},
  {...pkg('agent-team'),config:{defaultEnabled:true}},pkg('tool-agent-team'),pkg('tool-subagent-control'),
  {id:'timer',name:'@deepseek-ai/cordis-plugin-timer'},
  {id:'probe',name:fileURLToPath(new URL('team-e2e-probe.mjs',import.meta.url))},
]},{insert:teamRows}]))
function boot(phase:string) {
  const result=spawnSync(resolve(dsh),['--profile','ta-e2e'],{
  cwd:workspace,env:{HOME:home,DSH_HOME:home,XDG_CONFIG_HOME:home,XDG_DATA_HOME:home,PATH:'/usr/bin:/bin',TA_E2E_FIXTURE:fixture,TA_E2E_PHASE:phase},
  encoding:'utf8',timeout:20_000,
})
  if(result.error) throw result.error
  assert.equal(result.status,0,result.stderr + result.stdout)
  return result
}
try {
  const result=boot('create')
  assert.match(result.stdout,/TA TEAM E2E PASS/,result.stderr + result.stdout)
  console.log(result.stdout.trim())
  const restored=boot('restore')
  assert.match(restored.stdout,/TA TEAM RESTART PASS/,restored.stderr + restored.stdout)
  console.log(restored.stdout.trim())
} finally {
  unlinkSync(fixture)
  rmdirSync(fixtureDir)
}
