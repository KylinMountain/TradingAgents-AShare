import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createResearchService, mountResearchRoute } from './research-host.mjs'

const chart={symbol:'600000.SH',asOf:'2026-01-05',source:'SYNTH only',adjustment:'unadjusted',
  bars:[{date:'2026-01-05',open:12,close:13,high:14,low:11,volume:1300}]}
const servicePreview=(ctx,config)=>createResearchService(ctx,config).chart('600000.SH','2026-01-05')
const request={requestId:'test-research-0001',symbol:'600000.SH',asOf:'2026-01-05',question:'What is actually observed?'}
async function fixture(t, flags={}) {
  const dir=await mkdtemp(join(tmpdir(),'ta-host-test-'))
  t.after(async()=>{const fs=await import('node:fs/promises');await fs.rm(dir,{recursive:true,force:true})})
  const evidenceFile=join(dir,'pack.json')
  await writeFile(evidenceFile,JSON.stringify({symbol:request.symbol,asOf:request.asOf,version:'immutable-pack-1',
    items:[{id:'source1',summary:'Synthetic fixture; not real market data.'}],chart:flags.chart}))
  const order=[], tasks=[]
  const root={model:{current:()=>({provider:'local-fixed',model:'fixture'})}}
  const ctx={
    agentDefaultModel:{currentSelection:root.model.current},llm:{listProviders:()=>[{id:'local-fixed'}]},
    get:()=>({describe:async()=>({configured:!flags.missingCredential})}),
    sessionController:{
      async create(p){order.push(['create',p]);return {sessionId:p.sessionId,agentPreset:p.agentPreset}},
      async prompt(p){order.push(['prompt',p]);if(flags.promptUnconfirmed)throw Error('lost receipt');return {accepted:true}},
    },
    agents:{get:()=>root},
    agentTeams:{
      async setEnabled(actor,on){assert.equal(actor,root);assert.equal(on,true);order.push(['enable'])},
      async createTask(actor,task){
        assert.equal(actor,root);order.push(['task',task]);const row={...task,id:'task-'+(tasks.length+1),status:'pending',revision:1}
        tasks.push(row);return row
      },
      isEnabled:()=>true,listTasks:()=>tasks,
    },
  }
  const config={evidenceFile,receiptDirectory:join(dir,'receipts'),allowedProvider:'local-fixed',allowedModel:'fixture',credentialRef:'TA_LOCAL_READY'}
  return {ctx,config,order,service:createResearchService(ctx,config)}
}
test('gates model and evidence before native side effects',async t=>{
  const {service,order}=await fixture(t,{missingCredential:true})
  assert.equal((await service.start(request)).code,'AUTHORIZED_MODEL_UNAVAILABLE')
  assert.equal((await service.start({...request,symbol:'600001.SH'})).code,'EVIDENCE_UNAVAILABLE')
  assert.equal((await service.start({...request,ownerId:'forged'})).code,'INVALID_INPUT')
  assert.deepEqual(order,[])
})
test('one request reserves one native root, admits the prompt, preserves native dependencies',async t=>{
  const {service,order,ctx,config}=await fixture(t)
  const a=await service.start(request)
  assert.equal(a.ok,true)
  assert.equal(a.receipt.status,'queued')
  assert.match(a.receipt.evidenceVersion,/^[a-f0-9]{64}$/)
  assert.deepEqual(order.map(row=>row[0]),['create','enable','task','task','task','task','prompt'])
  assert.equal(order[0][1].agentPreset,'ta-coordinator')
  assert.equal(order[6][1].sessionId,a.receipt.rootSessionId)
  assert.equal(order[6][1].requestId,request.requestId)
  assert.deepEqual(order.slice(2,6).map(row=>row[1].blockedBy),[[],['task-1'],['task-2'],['task-3']])
  const reopened=createResearchService(ctx,config)
  assert.deepEqual(await reopened.start(request),a)
  assert.equal((await reopened.start({...request,question:'different'})).code,'REQUEST_ID_CONFLICT')
  const view=await reopened.read(a.receipt.runId)
  assert.equal(view.report,null)
  assert.equal(view.researchQuestion,request.question)
  assert.deepEqual(view.timeline.map(event=>event.kind),['reserved','native_root_ready','queued'])
  assert.ok(view.timeline.every(event=>new Date(event.at).toISOString()===event.at))
  assert.ok(!(await service.list()).some(item=>'researchQuestion' in item))
  assert.ok(!('researchQuestion' in await service.recover(request.requestId)))
  assert.ok(view.tasks.every(task=>!('description' in task)&&!('owner' in task)))
  assert.equal(order.length,7)
})
test('legacy queued rows with no subject require reconciliation and no replay',async t=>{
  const {service,order,config}=await fixture(t)
  const {receipt}=await service.start(request)
  const path=join(config.receiptDirectory,receipt.runId+'.json')
  const row=JSON.parse(await readFile(path,'utf8'))
  delete row.researchQuestion;delete row.subjectFingerprint;delete row.timeline
  await writeFile(path,JSON.stringify(row))
  const view=await service.read(receipt.runId)
  assert.equal(view.status,'reconciliation_needed')
  assert.equal(view.researchQuestion,undefined)
  assert.deepEqual(view.timeline,[])
  assert.equal((await service.start(request)).code,'START_RECONCILIATION_NEEDED')
  assert.equal(order.filter(item=>item[0]==='prompt').length,1)
})
test('uncertain native enqueue never auto-replays after reopening',async t=>{
  const {service,order,ctx,config}=await fixture(t,{promptUnconfirmed:true})
  const a=await service.start(request)
  assert.equal(a.code,'START_RECONCILIATION_NEEDED')
  assert.equal(a.retrySafe,false)
  assert.deepEqual(await createResearchService(ctx,config).start(request),a)
  assert.equal(order.filter(row=>row[0]==='prompt').length,1)
})
test('chart preview is side-effect free, owner-only, and never a fallback or future price',async t=>{
  const {ctx,config,service,order}=await fixture(t,{chart,missingCredential:true})
  assert.deepEqual(await service.chart(request.symbol,request.asOf),chart)
  assert.equal(await service.chart(request.symbol,'2026-01-06'),null)
  assert.equal(await service.chart(request.symbol,'2026-02-30'),undefined)
  let route;ctx.webServer={register(r){route=r}}
  mountResearchRoute(ctx,config)
  const res={writeHead(status){this.status=status},end(body){this.body=JSON.parse(body)}}
  const req={method:'GET',url:'/api/tradingagents/research?symbol=600000.SH&asOf=2026-01-05'}
  await route.handler(req,res,{principal:{kind:'guest'}})
  assert.equal(res.status,403)
  await route.handler(req,res,{principal:{kind:'owner'}})
  assert.equal(res.status,200);assert.deepEqual(res.body,{ok:true,chart})
  for(const bars of [[{...chart.bars[0],date:'2026-01-06'}],
    [{...chart.bars[0],low:100}], [...chart.bars,...chart.bars]]){
    await writeFile(config.evidenceFile,JSON.stringify({symbol:request.symbol,asOf:request.asOf,version:'immutable-pack-1',
      items:[{id:'source1',summary:'Test'}],chart:{...chart,bars}}))
    await route.handler(req,res,{principal:{kind:'owner'}})
    assert.deepEqual(res.body,{ok:true,chart:null})
  }
  assert.deepEqual(order,[])
})
test('native HTTP route demands an admitted owner peer before parsing input',async ()=>{
  let route
  mountResearchRoute({webServer:{register(r){route=r;return ()=>{}}}},{})
  assert.equal(route.auth,'required')
  const res={writeHead(status){this.status=status},end(body){this.body=JSON.parse(body)}}
  await route.handler({method:'POST'},res,{principal:{kind:'guest'}})
  assert.equal(res.status,403);assert.equal(res.body.code,'OWNER_REQUIRED')
})

test('limitations are optional, immutable, and bounded role output',async()=>{
  const domain=await import('../trading-team/run-products.mts')
  const run=await domain.openRun('test-owner',{runId:'run-limits',symbol:request.symbol,asOf:request.asOf},{
    read:async()=>({version:'fixture',items:[{id:'source1',summary:'Known evidence'}]}),
  })
  const assignment=domain.nextAssignments(run)[0]
  const input={kind:'report',text:'Observation',evidenceIds:['source1']}
  assert.ok(!('limitations' in domain.acceptProduct(run,assignment,input).receipts[0].product))
  const limitations=['No second source']
  const product=domain.acceptProduct(run,assignment,{...input,limitations}).receipts[0].product
  limitations[0]='changed'
  assert.deepEqual(product.limitations,['No second source'])
  assert.ok(Object.isFrozen(product.limitations))
  for(const bad of [null,'text',[''],[42],['x'.repeat(257)],['a','b','c','d']])
    assert.throws(()=>domain.acceptProduct(run,assignment,{...input,limitations:bad}),/Invalid role limitations/)
})

test('root stops until a same-root, claim-bound native role delivers each typed product',async t=>{
  const domain=await import('../trading-team/run-products.mts')
  const {ctx,config}=await fixture(t)
  const tasks=ctx.agentTeams.listTasks()
  const live=new Map()
  const create=ctx.sessionController.create
  const root=ctx.agents.get()
  ctx.agents.get=id=>live.get(id)
  ctx.sessionController.create=async p=>{root.id=p.sessionId;live.set(root.id,root);return create(p)}
  ctx.agentTeams.getTask=(_actor,id)=>tasks.find(task=>task.id===id)
  ctx.agentTeams.updateTask=async (actor,{taskId,expectedRevision,action})=>{
    assert.equal(live.get(actor.id),actor)
    const task=tasks.find(item=>item.id===taskId)
    assert.equal(task.revision,expectedRevision)
    if(action==='claim'){
      assert.ok(task.blockedBy.every(id=>tasks.find(other=>other.id===id).status==='completed'))
      assert.equal(task.status,'pending')
      task.status='in_progress'
      task.ownerId=actor.id
    }else{
      assert.equal(action,'complete')
      assert.equal(actor,root)
      assert.equal(task.status,'in_progress')
      task.status='completed'
    }
    task.revision++
    return {...task}
  }
  const started=[]
  let subject=request.question
  ctx.subagents={
    async startActivation(spec){
      assert.equal(spec.parent,root);assert.equal(spec.provider,'spawn');assert.equal(spec.delivery,'caller')
      const packet=JSON.parse(spec.prompt[0].text.split('\n').at(-1))
      const {assignment,symbol}=packet
      assert.equal(spec.agentPreset,'ta-'+assignment.role)
      assert.deepEqual(packet.subject,{kind:'user_research_subject',researchQuestion:subject,
        runId:assignment.runId,rootSessionId:spec.parent.id,evidenceVersion:assignment.evidenceVersion})
      assert.deepEqual(packet.evidence,[{id:'source1',summary:'Synthetic fixture; not real market data.'}])
      assert.ok(!('chart' in packet))
      started.push({...assignment,subject})
      const child={id:spec.childId}
      live.set(child.id,child)
      const evidenceIds=['source1']
      const product=assignment.role==='trader'?{kind:'proposal',proposal:{
        ref:{runId:assignment.runId,evidenceVersion:assignment.evidenceVersion,revision:assignment.revision},symbol,evidenceIds,
        evaluation:'inconclusive',summary:'No conclusion. '+subject,assumptions:[],invalidators:[],
      }}:assignment.role==='risk_judge'?{kind:'judgment',verdict:assignment.revision===1?'revise':'reject',text:'Insufficient evidence. '+subject,evidenceIds,limitations:['No confirming event: '+subject]}:
        {kind:'report',text:'Report from '+assignment.role+' '+subject,evidenceIds}
      return {childId:child.id,get result(){
        live.delete(child.id)
        return Promise.resolve({stopReason:'completed',output:[{type:'text',text:JSON.stringify(product)}]})
      },async dispose(){live.delete(child.id)}}
    },
  }
  const service=createResearchService(ctx,config,{domain})
  const {receipt}=await service.start(request)
  await assert.rejects(service.step(receipt.runId,{id:root.id},new AbortController().signal),/Unavailable research root/)
  const queued=await service.read(receipt.runId)
  assert.equal(queued.status,'queued')
  assert.deepEqual(queued.nativePhase,{stage:'analyst',taskId:'task-1',status:'pending',revision:1})
  let next
  do{next=await service.step(receipt.runId,root,new AbortController().signal)}while(next.status==='accepted')
  const view=await service.read(receipt.runId)
  assert.equal(view.status,'completed')
  assert.equal(view.outcome,'rejected')
  assert.equal(view.report.kind,'published')
  assert.equal(view.nativePhase,null)
  assert.equal(new Set(view.products.map(product=>product.id)).size,view.products.length)
  assert.ok(view.products.every(product=>view.tasks.some(task=>task.id===product.taskId&&task.status==='completed')))
  assert.equal(view.report.risk.revision,2)
  assert.deepEqual(view.report.risk.limitations,['No confirming event: '+subject])
  assert.ok(!('limitations' in view.report.synthesis))
  assert.equal(view.report.synthesis.role,'research_manager')
  assert.ok(view.analysts.every(item=>item.status==='completed'&&item.taskId&&item.revision===3))
  assert.ok(view.timeline.filter(e=>e.kind==='role_published').every(item=>item.revision===3))
  assert.ok(view.timeline.filter(e=>e.kind==='role_claimed').every(item=>item.revision===2))
  assert.ok(view.products.every(product=>product.text.endsWith(subject)))
  assert.deepEqual(new Set(view.products.map(p=>p.stage)),new Set(['analyst','research','trader','risk']))
  assert.equal(view.products.length,started.length)
  assert.ok(view.tasks.every(task=>task.status==='completed'))
  assert.ok(view.products.every(item=>item.kind==='published'&&item.evidenceIds[0]==='source1'))
  const judge=tasks.find(item=>item.id===view.report.risk.taskId)
  judge.status='in_progress'
  const unconfirmed=await service.read(receipt.runId)
  assert.notEqual(unconfirmed.status,'completed')
  assert.equal(unconfirmed.report,null)
  assert.ok(!unconfirmed.products.some(item=>item.id===view.report.risk.id))
  judge.status='completed'
  assert.deepEqual(await createResearchService(ctx,config,{domain}).recover(request.requestId),
    {...receipt,status:'completed'})
  subject='  Second question, verbatim  '
  const another=await service.start({...request,requestId:'test-research-0002',question:subject})
  assert.notEqual(another.receipt.runId,receipt.runId)
  assert.notEqual(another.receipt.rootSessionId,receipt.rootSessionId)
  assert.equal(another.receipt.evidenceVersion,receipt.evidenceVersion)
  do{next=await service.step(another.receipt.runId,root,new AbortController().signal)}while(next.status==='accepted')
  const second=await service.read(another.receipt.runId)
  assert.equal(second.researchQuestion,subject)
  assert.equal(second.products.length,view.products.length)
  assert.ok(second.report.products.every(product=>product.text.endsWith(subject)&&!product.text.includes(request.question)))
  assert.ok(started.filter(item=>item.runId===another.receipt.runId).every(item=>item.subject===subject))
})

test('owner data catalog survives cold reopen and never changes admitted run evidence',async t=>{
  const {ctx,config,order}=await fixture(t,{chart})
  const calls=[]
  function mount(){
    let route
    ctx.webServer={register(r){if(r.path.endsWith('/data'))route=r}}
    mountResearchRoute(ctx,config)
    return async (payload,kind='owner')=>{
      const req={method:payload?'POST':'GET',headers:{'content-type':'application/json'},
        async *[Symbol.asyncIterator](){yield JSON.stringify(payload)}}
      const res={writeHead(status){this.status=status},end(str){this.body=JSON.parse(str)}}
      await route.handler(req,res,{principal:{kind}})
      calls.push(res.status);return res.body
    }
  }
  const api=mount()
  assert.equal((await api(null,'guest')).code,'OWNER_REQUIRED')
  assert.equal((await api()).schedule.status,'disabled')
  assert.equal((await api({action:'schedule',enabled:false,days:'trading-days',time:'18:00',timezone:'America/Chicago'})).code,'INVALID_INPUT')
  const admittedPacket={symbol:request.symbol,asOf:request.asOf,version:'immutable-pack-1',
    items:[{id:'source1',summary:'Synthetic fixture; not real market data.'}],chart}
  const extended={...admittedPacket,archiveLabel:'operator notes',
    items:admittedPacket.items.map(item=>({...item,originalLabel:'private metadata'}))}
  await writeFile(config.evidenceFile,JSON.stringify(extended))
  assert.deepEqual(await servicePreview(ctx,config),chart)
  assert.equal((await api({action:'import',packet:extended})).code,'INVALID_PACKET')
  assert.equal((await api({action:'import',packet:{...admittedPacket,asOf:'2099-01-05',chart:null}})).code,'INVALID_PACKET')
  assert.equal((await createResearchService(ctx,config).start({...request,asOf:'2099-01-05'})).code,'INVALID_INPUT')
  const first=await api({action:'sync'})
  assert.equal(first.snapshots.length,1)
  assert.equal(first.latest.source,'operator')
  assert.deepEqual(first.latest.coverage,{})
  assert.equal((await api({action:'sync'})).lastAttempt.status,'unchanged')
  assert.deepEqual(order,[])
  const service=createResearchService(ctx,config)
  const a=await service.start(request)
  const packet={symbol:request.symbol,asOf:request.asOf,version:'authorized-next',items:[{id:'new',summary:'Approved update'}],
    chart:{...chart,bars:[{date:chart.asOf,open:20,high:25,low:19,close:21,volume:90}]},
    coverage:{news:'missing'}}
  const changed=await api({action:'import',packet})
  assert.deepEqual(changed.latest.coverage,{news:'missing'})
  const historical=await api({action:'sync'})
  assert.deepEqual(historical.lastAttempt,{at:historical.lastAttempt.at,status:'historical_duplicate',
    matchedSha256:first.latest.sha256,activeSha256:changed.latest.sha256})
  assert.equal(historical.snapshots.length,2)
  assert.deepEqual(await service.chart(request.symbol,request.asOf),packet.chart)
  assert.equal((await api({action:'import',packet:{...packet,version:'renamed-pack'}})).lastAttempt.status,'unchanged')
  assert.equal((await api({action:'import',packet:{...packet,chart:{...packet.chart,bars:[]}}})).code,'INVALID_PACKET')
  const other={...packet,symbol:'000001.SZ',chart:null}
  await api({action:'import',packet:other})
  assert.equal((await api({action:'schedule',enabled:true})).code,'SCHEDULE_UNAVAILABLE')
  await api({action:'schedule',enabled:false,days:'trading-days',time:'17:45',timezone:'Asia/Shanghai'})
  assert.equal((await api()).snapshots.length,3)
  const cold=await mount()()
  assert.equal(cold.lastFailure.code,'INVALID_PACKET')
  assert.equal(cold.snapshots.length,3)
  assert.equal(cold.schedule.status,'unavailable')
  assert.equal(cold.schedule.time,'17:45')
  assert.ok(!('nextRun' in cold.schedule))
  assert.ok(!JSON.stringify(cold).includes(config.evidenceFile))
  assert.deepEqual(await service.chart(request.symbol,request.asOf),packet.chart)
  assert.deepEqual((await service.read(a.receipt.runId)).chart,chart)
  const b=await service.start({...request,requestId:'another-request-1'})
  assert.notEqual(a.receipt.evidenceVersion,b.receipt.evidenceVersion)
  assert.equal(order.filter(row=>row[0]==='prompt').length,2)
  const file=join(config.receiptDirectory,'data','catalog.json')
  const db=JSON.parse(await readFile(file,'utf8'))
  for(const schedule of [{time:'21:00',timezone:'America/Chicago',days:'trading-days'},{time:'oops'}]){
    await writeFile(file,JSON.stringify({...db,schedule}))
    const reopened=await mount()()
    assert.deepEqual(reopened.schedule,{time:'19:30',timezone:'Asia/Shanghai',days:'trading-days',enabled:false,status:'disabled'})
    assert.equal(reopened.latest.sha256,cold.latest.sha256)
  }
  await writeFile(file,JSON.stringify({...db,entries:Array.from({length:128},(_,i)=>({
    ...db.entries[0],metadata:{...db.entries[0].metadata,sha256:String(i).padStart(64,'0')},
  }))}))
  assert.equal((await api({action:'import',packet:{...packet,items:[{id:'extra',summary:'Capacity fixture'}]}})).code,'DATA_CAPACITY')
  assert.equal((await mount()()).snapshots.length,128)
})

test('manual sync independently accepts only the configured local daily export',async t=>{
  const {ctx,config,order}=await fixture(t)
  const metadata={...chart};delete metadata.bars
  const packet={symbol:request.symbol,asOf:request.asOf,version:'legacy-local-01',
    items:[{id:'source1',summary:'Synthetic authorized local copy'}],chart:metadata}
  const path=join(config.receiptDirectory,'..','daily.csv')
  config.legacyChartCsvFile=path
  await writeFile(config.evidenceFile,JSON.stringify(packet))
  const header='Date,Open,High,Low,Close,Volume'
  const good=header+'\n2026-01-05,12,14,11,13,1300'
  await writeFile(path,good)
  let route
  ctx.webServer={register(r){if(r.path.endsWith('/data'))route=r}}
  mountResearchRoute(ctx,config)
  async function send(payload){
    const req={method:payload?'POST':'GET',headers:{'content-type':'application/json'},
      async *[Symbol.asyncIterator](){yield JSON.stringify(payload)}}
    const res={writeHead(){},end(str){this.body=JSON.parse(str)}}
    await route.handler(req,res,{principal:{kind:'owner'}})
    return res.body
  }
  const first=await send({action:'sync'})
  assert.ok(first.latest.hasChart)
  assert.equal(first.snapshots.length,1)
  const service=createResearchService(ctx,config)
  assert.deepEqual(await service.chart(request.symbol,request.asOf),chart)
  assert.equal((await send({action:'sync',path:'/somewhere/else'})).code,'INVALID_INPUT')
  for(const wrong of [good+'\n2026-01-05,12,14,11,13,1300',
    header+'\n2026-01-06,12,14,11,13,1300',
    header+'\n2026-01-05,12,10,11,13,1300']){
    await writeFile(path,wrong)
    assert.equal((await send({action:'sync'})).code,'INVALID_PACKET')
    assert.equal((await send()).latest.sha256,first.latest.sha256)
    assert.deepEqual(await service.chart(request.symbol,request.asOf),chart)
  }
  assert.deepEqual(order,[])
})
