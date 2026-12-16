import assert from 'node:assert/strict'
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { composeTradingTeam } from './compose.mts'
import { tradingRoles, defaultAnalystIds } from './catalog.mts'
import { evidence,bullDraft,bearDraft } from './team-e2e-fixture.mts'
const [dsh, option, ...extra] = process.argv.slice(2)
if (!dsh || (option !== undefined && option !== '--keep') || extra.length) {
  throw Error('Usage: node team-e2e.mts /absolute/dsh [--keep]')
}
function decodeBoard(stdout:string) {
  const metadataPrefix='TA_BOARD_META '
  const lines=stdout.trim().split(/\r?\n/)
  const metadata=lines.filter(line=>line.startsWith(metadataPrefix))
  assert.equal(metadata.length,1,'each runtime must report exactly one board snapshot')
  return {snapshot:JSON.parse(metadata[0]!.slice(metadataPrefix.length)),
    summary:lines.filter(line=>!line.startsWith(metadataPrefix)).join('\n')}
}
const tempRoot = realpathSync(tmpdir())
const markerName = '.ta-team-e2e-owned'
const marker = randomUUID()
const created: string[] = []

function makePrivateTemp(prefix: string) {
  const path = mkdtempSync(join(tempRoot, prefix))
  writeFileSync(join(path, markerName), marker, { flag: 'wx', mode: 0o600 })
  created.push(path)
  return path
}

function removePrivateTemp(path: string) {
  // Only recursively delete a directory minted by this invocation, never an
  // input HOME, a reused directory, or a path now pointing through a symlink.
  const markerPath = join(path, markerName)
  if (!created.includes(path) || dirname(path) !== tempRoot || realpathSync(path) !== path ||
      !lstatSync(path).isDirectory() || !lstatSync(markerPath).isFile() ||
      readFileSync(markerPath, 'utf8') !== marker) {
    throw Error('Refusing to clean an unverified temporary directory')
  }
  rmSync(path, { recursive: true })
}

let home: string | undefined
try {
  home = makePrivateTemp('ta-team-e2e-')
  const fixtureDir = makePrivateTemp('ta-team-e2e-host-')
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
  function boot(phase:string, sessionHome: string) {
    const result=spawnSync(resolve(dsh),['--profile','ta-e2e'],{
    cwd:workspace,env:{HOME:sessionHome,DSH_HOME:sessionHome,XDG_CONFIG_HOME:sessionHome,XDG_DATA_HOME:sessionHome,PATH:'/usr/bin:/bin',TA_E2E_FIXTURE:fixture,TA_E2E_PHASE:phase},
    encoding:'utf8',timeout:20_000,
  })
    if(result.error) throw result.error
    assert.equal(result.status,0,result.stderr + result.stdout)
    return result
  }
  const result=boot('create', home)
  assert.match(result.stdout,/TA TEAM E2E PASS/,result.stderr + result.stdout)
  const before=decodeBoard(result.stdout)
  const restored=boot('restore', home)
  assert.match(restored.stdout,/TA TEAM RESTART PASS/,restored.stderr + restored.stdout)
  const after=decodeBoard(restored.stdout)
  assert.deepEqual(after.snapshot,before.snapshot,'cold reopen changed native board metadata')
  console.log(before.summary)
  console.log(after.summary)
  console.log('TA TEAM BOARD METADATA PASS: ids, owner, revisions, dependencies, and evidence digest preserved')
} finally {
  const cleanupErrors: unknown[] = []
  for (const path of created.reverse()) {
    if (option === '--keep' && path === home) {
      console.error(`Retained synthetic DSH profile and session JSONL: ${path}`)
      continue
    }
    try { removePrivateTemp(path) } catch (error) { cleanupErrors.push(error) }
  }
  if (cleanupErrors.length) throw new AggregateError(cleanupErrors, 'Temporary DSH cleanup failed')
}
