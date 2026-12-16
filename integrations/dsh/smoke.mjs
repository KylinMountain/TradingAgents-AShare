// Registration and tool-body integration against installed DSH. No Agents/model adapters.
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'

const [dsh, project, python] = process.argv.slice(2)
if (!dsh || !project || !python) throw Error('Usage: node smoke.mjs /absolute/dsh /path/to/ta /absolute/python3')
const home = mkdtempSync(join(tmpdir(),'ta-dsh-native-'))
const profile = join(home,'profiles','ta-smoke')
mkdirSync(profile,{recursive:true})
const fixture = join(home,'fixture.json')
const probe = join(home,'probe.mjs')
writeFileSync(fixture,JSON.stringify({
  symbol:'SYNTH',trade_date:'2026-12-01',horizon:'short',observations:[{id:'obs1',text:'synthetic contrast'}],
}))
writeFileSync(probe, `
export const inject = ['tools']
export function apply(ctx) {
  setTimeout(async () => {
    const names = ctx.tools.getAll().map(x => x.name).sort().join()
    if (names !== 'ta_evidence_status,ta_finalize,ta_record_role') throw Error(names)
    const invoke = (name, args) => ctx.tools.getAll().find(x => x.name === name).execute(args, {})
    const run_id = 'smoke'
    const status = await invoke('ta_evidence_status', {run_id})
    if (status.mode !== 'synthetic_only' || status.evidence.symbol !== 'SYNTH') throw Error('Unexpected status')
    const evidence_sha256 = status.evidence_sha256
    const params = {run_id,evidence_sha256,result:{text:'synthetic response',evidence_ids:['obs1']}}
    await invoke('ta_record_role', {...params,role:'unknown'}).then(
      () => { throw Error('Invalid role was accepted') },
      e => { if (!e.message.includes('Invalid TA research arguments')) throw e },
    )
    await invoke('ta_record_role', {...params,evidence_sha256:'0'.repeat(64),role:'evidence_analyst'}).then(
      () => { throw Error('Mismatched evidence was accepted') },
      e => { if (!e.message.includes('rejected the request')) throw e },
    )
    for (const role of ['evidence_analyst','counter_analyst','evidence_editor','risk_reviewer']) {
      const recorded = await invoke('ta_record_role', {...params,role,result:{...params.result,text:role + ' fixture response'}})
      if (recorded.evidence_sha256 !== evidence_sha256 || !recorded.stages[role]) throw Error('Missing role receipt for ' + role)
    }
    const final = await invoke('ta_finalize', {...params,result:{...params.result,
      conflict:'interpretation and challenge differ',resolution:'retain both interpretations'}})
    if (final.report?.result_data?.conflict !== 'interpretation and challenge differ' || final.report.decision !== null) throw Error('Incorrect synthesis')
    console.log('TA native registration and synthetic workflow PASS')
  }, 25)
}
`)
const pkg = (id) => ({id,name:'@deepseek-ai/dsh-'+id})
writeFileSync(join(profile,'package.json'),JSON.stringify({
  name:'ta-smoke',private:true,dependencies:{},dsh:{profile:{bundles:[]}},
}))
writeFileSync(join(profile,'cordis.patch.yml'),JSON.stringify([{insert:[
  {...pkg('session-persistence-jsonl'),config:{root:join(home,'sessions')}},
  pkg('session-data-persisted'),{id:'session',name:'@deepseek-ai/dsh-session-store'},
  pkg('session-projection'),pkg('system-prompt'),pkg('tools'),pkg('tool-registry-native'),
  {id:'ta-offline-research',name:fileURLToPath(new URL('index.mjs',import.meta.url)),
    config:{project:resolve(project),python:resolve(python),evidence:fixture,db:join(home,'probe.sqlite')}},
  {id:'probe',name:probe},
]}]))
const out = spawnSync(resolve(dsh), ['--profile','ta-smoke'], {
  cwd: home, env:{HOME:home,DSH_HOME:home,XDG_CONFIG_HOME:home,XDG_DATA_HOME:home,PATH:'/usr/bin:/bin'},
  encoding:'utf8', timeout: 20_000,
})
if (out.error) throw out.error
assert.equal(out.status,0,out.stderr)
assert.match(out.stdout,/TA native registration and synthetic workflow PASS/,out.stderr)
console.log(out.stdout.trim())
