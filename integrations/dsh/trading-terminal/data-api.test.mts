import assert from 'node:assert/strict'
import test from 'node:test'
import {coverageRows,createDataClient,DataRefusal,parseDataView} from './data-api.ts'
const state={ok:true,configured:true,sourceConfigured:true,
  latest:{symbol:'600000.SH',asOf:'2026-01-05',version:'TEST-DATA',importedAt:'2026-01-05T00:00:00Z',source:'import',coverage:{news:'missing'},hasChart:false,path:'/discarded',secret:'discarded'},
  snapshots:[],lastAttempt:{at:'2026-01-05T00:00:00Z',status:'unchanged'},schedule:{enabled:false,status:'disabled',time:'18:00',timezone:'Asia/Shanghai',days:'trading-days'}}
const json=(value:unknown)=>new Response(JSON.stringify(value))
test('reads a real-shaped data summary without exposing local paths or credentials',()=>{
  const result=parseDataView(state)
  assert.equal(result.latest?.coverage.news,'missing')
  assert.equal(result.lastAttempt?.status,'unchanged')
  assert.ok(!JSON.stringify(result).includes('discarded'))
  assert.equal(parseDataView({...state,schedule:{...state.schedule,enabled:true}}).schedule,null)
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

test('old schedule data cannot hide the catalog; statuses distinguish historical duplicate',()=>{
  const result=parseDataView({...state,schedule:{...state.schedule,timezone:'America/Chicago'},lastAttempt:{...state.lastAttempt,status:'historical_duplicate'}})
  assert.equal(result.schedule,null)
  assert.equal(result.latest?.version,'TEST-DATA')
  assert.equal(result.lastAttempt?.status,'historical_duplicate')
})

test('plain HTTP and typed owner refusals are distinct from temporary unavailability',async()=>{
  for(const reply of [new Response('Unauthorized',{status:401}),new Response('Forbidden',{status:403}),json({ok:false,code:'OWNER_REQUIRED'})]){
    await assert.rejects(createDataClient(async()=>reply).read(),(reason:unknown)=>reason instanceof DataRefusal&&reason.denied)
  }
  await assert.rejects(createDataClient(async()=>json({ok:false,code:'DATA_UNAVAILABLE'})).read(),(reason:unknown)=>reason instanceof DataRefusal&&!reason.denied)
  await assert.rejects(createDataClient(async()=>json({ok:false,code:'DATA_CAPACITY'})).act({action:'sync'}),/128 份.*已有快照保留/)
})

test('historical duplicate identifies the active same-key snapshot rather than global latest',()=>{
  const matchedSha256='a'.repeat(64), activeSha256='b'.repeat(64)
  const matched={...state.latest,version:'OLD',sha256:matchedSha256}
  const active={...state.latest,version:'ACTIVE',sha256:activeSha256}
  const latest={...state.latest,symbol:'000001.SZ',version:'OTHER'}
  const lastAttempt={...state.lastAttempt,status:'historical_duplicate',matchedSha256,activeSha256}
  const result=parseDataView({...state,latest,snapshots:[latest,active,matched],lastAttempt})
  assert.equal(result.latest?.version,'OTHER')
  assert.deepEqual(result.lastAttempt?.activeSnapshot,{symbol:active.symbol,asOf:active.asOf,version:'ACTIVE'})
  assert.ok(!JSON.stringify(result).includes(activeSha256))
  assert.equal(parseDataView({...state,snapshots:[latest,matched],lastAttempt}).lastAttempt?.activeSnapshot,undefined)
})
