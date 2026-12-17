import assert from 'node:assert/strict'
import test from 'node:test'
import { createTerminalHost, TerminalRequestError, historyDisplayState } from './client-api.ts'

const req={requestId:'req-one',symbol:'LOCAL',asOf:'2026-01-05',question:'Test question'}
const first={runId:'run-one',rootSessionId:'root-one',requestId:'req-one',status:'accepted'}
const read = (value:unknown)=>new Response(JSON.stringify(value))

test('submits only once; follows authorized exact identity instead of symbol/date', async ()=>{
  const calls: {url:string; method?:string}[]=[]
  const api=createTerminalHost(async(url,init)=>{
    calls.push({url:String(url),method:init?.method})
    assert.equal(init?.credentials,'same-origin')
    if(init?.method==='POST'){assert.deepEqual(JSON.parse(String(init.body)),req);return read({ok:true,receipt:first})}
    if(String(url).endsWith('?runId=run-one'))return read({ok:true,view:{...first,status:'in_progress',stage:'research',evidence:[{id:'E1',summary:'Approved summary'}]}})
    return read({ok:true,runs:[first,{...first,runId:'run-two'}]})
  })
  const receipt=await api.submit(req)
  assert.equal(receipt.rootSessionId,'root-one')
  assert.deepEqual((await api.list()).map(row=>row.runId),['run-one','run-two'])
  assert.equal((await api.read('run-one'))?.stage,'research')
  assert.equal(calls.filter(call=>call.method==='POST').length,1)
})

test('ambiguous request performs no replay; lookup by the original key',async()=>{
  const calls: string[]=[]
  const api=createTerminalHost(async(url,init)=>{
    calls.push(String(url))
    if(init?.method==='POST')throw Error('network lost')
    return read({ok:true,receipt:first})
  })
  await assert.rejects(api.submit(req),/network lost/)
  assert.equal((await api.recover(req.requestId))?.runId,'run-one')
  assert.deepEqual(calls,['/api/tradingagents/research','/api/tradingagents/research?requestId=req-one'])
})

test('explicit refusal is retryable only with host flag; mismatched read is rejected',async()=>{
  const api=createTerminalHost(async(_url,init)=>init?.method==='POST'?read({ok:false,code:'NO_MODEL',retrySafe:true})
    :read({ok:true,view:{runId:'different',status:'in_progress'}}))
  await assert.rejects(api.submit(req),(err:unknown)=>err instanceof TerminalRequestError&&err.retrySafe)
  await assert.rejects(api.read('run-one'),/无法核实/)
})

test('shows only explicitly published phase products with known authorized evidence IDs',async()=>{
  const product={kind:'published',stage:'research',title:'研究计划',text:'已验内容',evidenceIds:['E1']}
  const api=createTerminalHost(async()=>read({ok:true,view:{
    runId:'run-one', status:'in_progress',stage:'risk',evidence:[{id:'E1',summary:'可读证据'}],
    products:[product,{...product,kind:'draft',text:'私稿'},{...product,evidenceIds:['OTHER']}],
  }}))
  assert.deepEqual((await api.read('run-one'))?.products?.map(item=>item.text),['已验内容'])
})

test('decoded host list and read promote only matching fresh history status',async()=>{
  const queued={runId:'r1',rootSessionId:'root1',status:'queued'}
  const api=createTerminalHost(async(url)=>String(url).endsWith('?runId=r1')
    ?read({ok:true,view:{...queued,status:'completed',outcome:'rejected'}})
    :read({ok:true,runs:[queued,{...queued,runId:'r2',rootSessionId:''},{...queued,runId:'r3',rootSessionId:17}]}))
  const [row,emptyRoot,invalidRoot]=await api.list()
  const completed=await api.read('r1')
  assert.ok(completed)
  assert.equal(row.rootSessionId,'root1')
  assert.equal(emptyRoot.rootSessionId,undefined)
  assert.equal(invalidRoot.rootSessionId,undefined)
  assert.deepEqual(historyDisplayState(row,completed,true),{status:'rejected',isReceipt:false})
  assert.deepEqual(historyDisplayState(row,completed,false),{status:'queued',isReceipt:true})
  assert.deepEqual(historyDisplayState(row,{...completed,runId:'r2'},true),{status:'queued',isReceipt:true})
  assert.deepEqual(historyDisplayState(row,{...completed,rootSessionId:'root2'},true),{status:'queued',isReceipt:true})
})

test('reads only run-scoped authorized market series, selected seats and native timeline',async()=>{
  const view={...first,symbol:'000001.SZ',asOf:'2026-01-05',researchQuestion:'What can we verify?',status:'running',stage:'analyst',
    chart:{symbol:'000001.SZ',asOf:'2026-01-05',source:'TEST_DATA',adjustment:'unadjusted',bars:[{date:'2026-01-05',open:2,high:3,low:1,close:2,volume:7}]},
    analysts:[{role:'smart_money_analyst',taskId:'t1',status:'in_progress',revision:3}],
    timeline:[{id:'1',kind:'role_claimed',at:'2026-01-05T00:00:00Z',taskId:'t1'},{id:'2',kind:'queued',at:'bad-time'}]}
  const get=async(raw:unknown)=>createTerminalHost(async()=>read({ok:true,view:raw})).read('run-one')
  const run=await get(view)
  assert.equal(run?.chart?.source,'TEST_DATA')
  assert.equal(run?.researchQuestion,view.researchQuestion)
  assert.deepEqual(run?.analysts,view.analysts)
  assert.equal(run?.timeline?.length,1)
  assert.equal((await get({...view,chart:{...view.chart,asOf:'2026-01-04'}}))?.chart,null)
  assert.equal((await get({...view,chart:{...view.chart,bars:[{...view.chart.bars[0],date:'2026-01-06'}]}}))?.chart,null)
})

test('final reply requires settled status, canonical published products and matching evidence',async()=>{
  const synthesis={kind:'published',stage:'research',role:'research_manager',title:'Research',text:'Verified synthesis',revision:1,evidenceIds:['E1']}
  const risk={...synthesis,stage:'risk',role:'risk_judge',title:'Risk',text:'Verified judgment'}
  const view={...first,status:'completed',stage:'complete',outcome:'rejected',evidence:[{id:'E1',summary:'Authorized'}],
    products:[synthesis,risk],report:{kind:'published',outcome:'rejected',synthesis,risk}}
  const get=async(raw:unknown)=>createTerminalHost(async()=>read({ok:true,view:raw})).read('run-one')
  assert.equal((await get(view))?.report?.risk.text,risk.text)
  for(const next of [{status:'running'},{products:[synthesis]},{outcome:'approved_for_research'},
    {report:{...view.report,risk:{...risk,evidenceIds:['UNAUTHORIZED']}}}]){
    assert.equal((await get({...view,...next}))?.report,null)
  }
})

test('renders only explicitly supplied, bounded publication limitations',async()=>{
  const published={kind:'published',stage:'analyst',role:'smart_money_analyst',title:'Research',text:'Published text',taskId:'seat1',evidenceIds:['E1']}
  const view={...first,status:'running',evidence:[{id:'E1',summary:'Authorized'}],
    products:[{...published,limitations:['Source identity unconfirmed']},{...published,limitations:[17]},{...published,limitations:['a'.repeat(257)]},published]}
  const api=createTerminalHost(async()=>read({ok:true,view}))
  const run=await api.read('run-one')
  assert.deepEqual(run?.products?.map(p=>p.limitations),[['Source identity unconfirmed'],undefined,undefined,undefined])
  assert.equal(run?.products?.[0]?.taskId,'seat1')
})
