import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createResearchService, mountResearchRoute } from './research-host.mjs'

const request={requestId:'test-research-0001',symbol:'600000.SH',asOf:'2026-01-05',question:'What is actually observed?'}
async function fixture(t, flags={}) {
  const dir=await mkdtemp(join(tmpdir(),'ta-host-test-'))
  t.after(async()=>{const fs=await import('node:fs/promises');await fs.rm(dir,{recursive:true,force:true})})
  const evidenceFile=join(dir,'pack.json')
  await writeFile(evidenceFile,JSON.stringify({symbol:request.symbol,asOf:request.asOf,version:'immutable-pack-1',
    items:[{id:'source1',summary:'Synthetic fixture; not real market data.'}]}))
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
  assert.ok(view.tasks.every(task=>!('description' in task)&&!('owner' in task)))
  assert.equal(order.length,7)
})
test('uncertain native enqueue never auto-replays after reopening',async t=>{
  const {service,order,ctx,config}=await fixture(t,{promptUnconfirmed:true})
  const a=await service.start(request)
  assert.equal(a.code,'START_RECONCILIATION_NEEDED')
  assert.equal(a.retrySafe,false)
  assert.deepEqual(await createResearchService(ctx,config).start(request),a)
  assert.equal(order.filter(row=>row[0]==='prompt').length,1)
})
test('native HTTP route demands an admitted owner peer before parsing input',async ()=>{
  let route
  mountResearchRoute({webServer:{register(r){route=r;return ()=>{}}}},{})
  assert.equal(route.auth,'required')
  const res={writeHead(status){this.status=status},end(body){this.body=JSON.parse(body)}}
  await route.handler({method:'POST'},res,{principal:{kind:'guest'}})
  assert.equal(res.status,403);assert.equal(res.body.code,'OWNER_REQUIRED')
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
  ctx.subagents={
    async startActivation(spec){
      assert.equal(spec.parent,root);assert.equal(spec.provider,'spawn');assert.equal(spec.delivery,'caller')
      const packet=JSON.parse(spec.prompt[0].text.split('\n').at(-1))
      const {assignment,symbol}=packet
      assert.equal(spec.agentPreset,'ta-'+assignment.role)
      started.push(assignment)
      const child={id:spec.childId}
      live.set(child.id,child)
      const evidenceIds=['source1']
      const product=assignment.role==='trader'?{kind:'proposal',proposal:{
        ref:{runId:assignment.runId,evidenceVersion:assignment.evidenceVersion,revision:assignment.revision},symbol,evidenceIds,
        evaluation:'inconclusive',summary:'No conclusion.',assumptions:[],invalidators:[],
      }}:assignment.role==='risk_judge'?{kind:'judgment',verdict:'reject',text:'Insufficient evidence.',evidenceIds}:
        {kind:'report',text:'Report from '+assignment.role,evidenceIds}
      return {childId:child.id,get result(){
        live.delete(child.id)
        return Promise.resolve({stopReason:'completed',output:[{type:'text',text:JSON.stringify(product)}]})
      },async dispose(){live.delete(child.id)}}
    },
  }
  const service=createResearchService(ctx,config,{domain})
  const {receipt}=await service.start(request)
  await assert.rejects(service.step(receipt.runId,{id:root.id},new AbortController().signal),/Unavailable research root/)
  assert.equal((await service.read(receipt.runId)).status,'queued')
  let next
  do{next=await service.step(receipt.runId,root,new AbortController().signal)}while(next.status==='accepted')
  const view=await service.read(receipt.runId)
  assert.equal(view.status,'completed')
  assert.equal(view.outcome,'rejected')
  assert.deepEqual(new Set(view.products.map(p=>p.stage)),new Set(['analyst','research','trader','risk']))
  assert.equal(view.products.length,started.length)
  assert.ok(view.tasks.every(task=>task.status==='completed'))
  assert.ok(view.products.every(item=>item.kind==='published'&&item.evidenceIds[0]==='source1'))
  assert.deepEqual(await createResearchService(ctx,config,{domain}).recover(request.requestId),
    {...receipt,status:'completed'})
})
