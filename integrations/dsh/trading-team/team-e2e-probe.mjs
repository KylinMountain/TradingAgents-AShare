import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Socket } from 'node:net'

import { createHash } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

export const inject=['agents','llm','agentTeams','subagents','tools','agentPresets']
const route='ta-offline-fixture'
const model='fixed-turns'
const rootId='ta-synthetic-team-root'
const {evidence,drafts}=JSON.parse(readFileSync(process.env.TA_E2E_FIXTURE,'utf8'))
const digest=createHash('sha256').update(JSON.stringify(evidence)).digest('hex')
const markers=drafts.map(draft=>draft.canary)
let networkAttempts=0
const denyNetwork=()=>{ networkAttempts++; throw Error('E2E network tripwire') }
globalThis.fetch=denyNetwork
Socket.prototype.connect=denyNetwork
const signal=new AbortController().signal
const blocks=text=>[{type:'text',text}]
const draftCalls=[...drafts.map(draft=>JSON.stringify({...draft,evidenceSha256:digest})), 'fixed-reply-review','fixed-reply-coordinator-ack']
function answer(text) {
  return [
    {type:'block-start',index:0,blockType:'text'},
    {type:'text-delta',index:0,text},
    {type:'block-end',index:0,block:{type:'text',text}},
    {type:'finish',reason:{kind:'stop'}},
  ]
}
export function apply(ctx) {
  const calls=[]
  const releases=[]
  const turns=[]
  const info=(provider,id)=>({provider,id,name:id,context:{contextWindow:32768}})
  const adapter={
    providerInfo:id=>({id,name:id}),providerRetryPolicy:()=>undefined,imageRequestPricing:()=>undefined,
    listModels:async provider=>[info(provider,model)],resolveModel:async (provider,id)=>info(provider,id),
    async prepareCall(provider,id) {
      assert.equal(provider,route); assert.equal(id,model)
      return {model:info(provider,id),stream:options=>this.stream(options)}
    },
    async *stream(options) {
      assert.notEqual(process.env.TA_E2E_PHASE,'restore','restoring must not call the model')
      const n=calls.push(options)
      assert.ok(n<=draftCalls.length, 'unexpected model dispatch')
      if(n<4) await new Promise(resolve=>releases.push(resolve))
      yield* answer(draftCalls[n-1])
    },
  }
  ctx.llm.registerAdapter([route],adapter)
  ctx.on('session/event',(session,event)=>{
    if(event.type==="turn/end") turns.push({sessionId:session.id,reason:event.data.reason.kind})
  },{global:true})
  setTimeout(()=>run(ctx,calls,turns,releases).catch(err=>{console.error(err);process.exitCode=1}),40)
}

async function run(ctx,calls,turns,releases) {
  assert.deepEqual(ctx.llm.listProviders().map(p=>p.id),[route])
  if(process.env.TA_E2E_PHASE==='restore') {
    const handle=await ctx.agents.resume({resumeSessionId:rootId,agentOptions:{provider:route,model}})
    try {
      assert.ok(ctx.agentTeams.isEnabled(handle.agent))
      const tasks=ctx.agentTeams.listTasks(handle.agent)
      assert.equal(tasks.length,3)
      assert.ok(tasks.every(task=>task.status==='completed'))
      assert.equal(calls.length,0)
      assert.equal(networkAttempts,0)
      console.log('TA TEAM RESTART PASS: same root task board, three completed tasks, zero model steps')
    } finally { await handle.dispose() }
    return
  }
  const handle=await ctx.agents.create({
    sessionId:rootId,agentPreset:'ta-coordinator',agentOptions:{provider:route,model},
    setup:async agentCtx=>{await ctx.agentPresets.mount(agentCtx,'ta-coordinator')},
  })
  try {
    const root=handle.agent
    assert.ok(ctx.agentTeams.isEnabled(root))
    const create=(subject,blockedBy)=>ctx.agentTeams.createTask(root,{subject,description:'SYNTH metadata ' + digest,blockedBy})
    const update=(actor,task,action)=>ctx.agentTeams.updateTask(actor,{taskId:task.id,expectedRevision:task.revision,action})
    const closeValidated=async task=>{
      const completed=await update(root,task,'complete')
      assert.equal(completed.ownerId,task.ownerId,'coordinator close preserves the claimant')
      return completed
    }
    const taskA=await create('Interpretation')
    const taskB=await create('Challenge')
    const review=await create('Independent review',[taskA.id,taskB.id])
    const children=[]
    for(const [i,preset] of ['ta-bull_researcher','ta-bear_researcher'].entries()) {
      const child=await ctx.subagents.startActivation({
        parent:root,provider:'spawn',agentPreset:preset,name:i===0?'interpretation':'challenge',label:preset,
        prompt:blocks(JSON.stringify({evidence,digest,role:drafts[i].role,privateMarker:markers[i]})),delivery:'caller',signal,
      })
      children.push(child)
    }
    await waitFor(()=>calls.length===2)
    const [a,b]=children.map(child=>ctx.agents.get(child.childId))
    assert.ok(a && b,'native children remain available to the root')
    for(const seat of [a,b]) {
      const call=await ctx.tools.execute({agent:seat,signal,calls:[
        {type:'tool-call',id:'board-probe',name:'team_task_list',arguments:'{}'},
      ]})
      assert.equal(call.results.length,1)
      assert.ok(!call.results[0].result.isError)
      assert.ok(JSON.stringify(call).includes(digest))
      assert.ok(markers.every(marker=>!JSON.stringify(call).includes(marker)))
      assert.deepEqual(ctx.tools.getAll(seat).map(t=>t.name).sort(),['team_task_get','team_task_list'])
      const denied=await ctx.tools.execute({agent:seat,signal,calls:[
        {type:'tool-call',id:'private-draft-probe',name:'read_peer_draft',arguments:'{}'},
        {type:'tool-call',id:'private-write-probe',name:'team_task_update',arguments:'{}'},
      ]})
      assert.equal(denied.results.length,2)
      assert.ok(denied.results.every(entry=>entry.result.isError && JSON.stringify(entry).includes('UNKNOWN_TOOL')))
    }
    for(let i=0;i<2;i++){
      const snapshot=JSON.stringify(calls[i].messages)
      assert.ok(snapshot.includes(digest) && snapshot.includes(markers[i]) && snapshot.includes(evidence.observations[0].text))
      assert.ok(!snapshot.includes(markers[1-i]))
      assert.deepEqual(calls[i].tools.map(tool=>tool.name).sort(),['team_task_get','team_task_list'])
    }
    const aClaim=await update(a,taskA,'claim')
    await assert.rejects(update(a,taskA,'complete'),err=>/stale|revision/i.test(err.message))
    await assert.rejects(update(b,review,'claim'),err=>/blocked|depend/i.test(err.message))
    const bClaim=await update(b,taskB,'claim')
    releases.slice(0,2).forEach(release=>release())
    const initial=await Promise.all(children.map(child=>child.result))
    assert.ok(initial.every((result,i)=>result.stopReason==='completed' && JSON.stringify(JSON.parse(result.output[0].text))===draftCalls[i]))
    assert.equal(ctx.agentTeams.getTask(root,review.id).ready,false)
    await assert.rejects(update(a,aClaim,'complete'),err=>err.code==='UNAUTHORIZED')
    assert.equal(ctx.agentTeams.getTask(root,taskA.id).status,'in_progress')
    await closeValidated(aClaim)
    await closeValidated(bClaim)
    assert.equal(ctx.agentTeams.getTask(root,review.id).ready,true)
    await sleep(100)
    assert.equal(calls.length,2)
    assert.equal(turns.length,2)
    await ctx.subagents.sendMessage(root,children[1].childId,blocks('Review the SYNTH summary for '+digest),{signal})
    await waitFor(()=>calls.length===3)
    const reviewer=ctx.agents.get(children[1].childId)
    assert.ok(reviewer)
    const reviewClaim=await update(reviewer,review,'claim')
    assert.equal(ctx.agentTeams.getTask(root,review.id).status,'in_progress')
    releases[2]()
    await waitFor(()=>turns.some(turn=>turn.sessionId===rootId))
    assert.equal(calls.length,4)
    assert.deepEqual(turns.map(turn=>turn.reason),Array(4).fill('completed'))
    assert.equal(turns[2].sessionId,children[1].childId)
    assert.equal(turns[3].sessionId,rootId)
    assert.ok(!JSON.stringify(calls[2].messages).includes(markers[0]))
    assert.ok(JSON.stringify(calls[3].messages).includes(draftCalls[2]),'coordinator must receive native review result before closing')
    const completed=await closeValidated(reviewClaim)
    assert.equal(completed.status,'completed')
    const publicBoard=JSON.stringify(ctx.agentTeams.listTasks(root))
    assert.ok(publicBoard.includes(digest))
    assert.ok(markers.every(marker=>!publicBoard.includes(marker)))
    assert.equal(networkAttempts,0)
    console.log('TA TEAM E2E PASS: two fixture children; one message-triggered review; dependency and CAS gates')
  } finally { releases.forEach(release=>release()); await handle.dispose() }
}

async function waitFor(check) {
  for(let i=0;i<100;i++) {
    if(check()) return
    await sleep(10)
  }
  throw Error('timed out waiting for native activity')
}
