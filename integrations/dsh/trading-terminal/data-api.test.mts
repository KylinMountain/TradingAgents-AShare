import assert from 'node:assert/strict'
import test from 'node:test'
import {coverageRows,createDataClient,parseDataView} from './data-api.ts'
const state={ok:true,configured:true,sourceConfigured:true,
  latest:{symbol:'600000.SH',asOf:'2026-01-05',version:'TEST-DATA',importedAt:'2026-01-05T00:00:00Z',source:'import',coverage:{news:'missing'},hasChart:false,path:'/discarded',secret:'discarded'},
  snapshots:[],lastAttempt:{at:'2026-01-05T00:00:00Z',status:'unchanged'},schedule:{enabled:false,status:'disabled',time:'18:00',timezone:'Asia/Shanghai',days:'trading-days'}}
const json=(value:unknown)=>new Response(JSON.stringify(value))
test('reads a real-shaped data summary without exposing local paths or credentials',()=>{
  const result=parseDataView(state)
  assert.equal(result.latest?.coverage.news,'missing')
  assert.equal(result.lastAttempt?.status,'unchanged')
  assert.ok(!JSON.stringify(result).includes('discarded'))
  assert.throws(()=>parseDataView({...state,schedule:{...state.schedule,enabled:true}}))
})
test('sends only packet bytes as parsed JSON and refuses unsupported scheduling',async()=>{
  const requests:unknown[]=[]
  const client=createDataClient(async(url,options)=>{
    assert.equal(url,'/api/tradingagents/data');assert.equal(options?.credentials,'same-origin')
    const body=options?.body?JSON.parse(String(options.body)):undefined
    requests.push(body)
    return body?.action==='schedule'?json({ok:false,code:'SCHEDULE_UNAVAILABLE'}):json(state)
  })
  await client.read()
  await client.act({action:'import',packet:{version:'TEST-DATA'}})
  const schedule={action:'schedule',time:'18:00',timezone:'Asia/Shanghai',days:'trading-days',enabled:false} as const
  await assert.rejects(client.act(schedule),/没有采集服务/)
  assert.deepEqual(requests,[undefined,{action:'import',packet:{version:'TEST-DATA'}},schedule])
})

test('core coverage separates unavailable declarations from undeclared categories',()=>{
  const latest=parseDataView(state).latest!
  assert.deepEqual(coverageRows(null),[['market','undeclared'],['fundamentals','undeclared'],['news','undeclared'],['smart_money','undeclared']])
  assert.deepEqual(coverageRows({...latest,hasChart:true,coverage:{fundamentals_analyst:'available',news:'missing',macro_analyst:'available'}}),
    [['market','available'],['fundamentals','available'],['news','missing'],['smart_money','undeclared'],['macro_analyst','available']])
  assert.deepEqual(coverageRows({...latest,coverage:{daily:'missing'}})[0],['market','missing'])
})
