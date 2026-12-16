import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Socket } from 'node:net'

import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import {
  assertInitialRoleEvidence, assertNoPrivateDrafts, assertPublicBoard, assertReadOnlySeat,
} from './team-e2e-boundary.mjs'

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
const draftReplies=drafts.map(draft=>JSON.stringify({...draft,evidenceSha256:digest}))
const reviewReply='fixed-reply-review'
const coordinatorReply='fixed-reply-coordinator-ack'
const turnKey=(sessionId,turn)=>JSON.stringify([sessionId,turn])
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
  const releases=new Map()
  const turns=[]
  const childIds=drafts.map(()=>randomUUID())
  const expected=new Map([
    [turnKey(childIds[0],1),{reply:draftReplies[0],hold:true}],
    [turnKey(childIds[1],1),{reply:draftReplies[1],hold:true}],
    [turnKey(childIds[1],2),{reply:reviewReply,hold:true}],
    [turnKey(rootId,1),{reply:coordinatorReply,hold:false}],
  ])
  const activeTurns=new Map()
  const requests=new Map()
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
      const sessionId=options.sessionId
      const turn=activeTurns.get(sessionId)
      const key=turnKey(sessionId,turn)
      const step=expected.get(key)
      assert.ok(step && turn!==undefined,'unexpected native Session/turn')
      assert.ok(!requests.has(key),'fixture expects exactly one model request per native turn')
      requests.set(key,options)
      calls.push(options)
      if(step.hold) await new Promise(resolve=>releases.set(key,resolve))
      yield* answer(step.reply)
    },
  }
  ctx.llm.registerAdapter([route],adapter)
  ctx.on('session/event',(session,event)=>{
    if(event.type==='turn/start') activeTurns.set(session.id,event.data.turn)
    if(event.type==='turn/end') {
      turns.push({sessionId:session.id,turn:event.data.turn,reason:event.data.reason.kind})
      activeTurns.delete(session.id)
    }
  },{global:true})
  setTimeout(()=>run(ctx,calls,turns,releases,childIds,requests).catch(err=>{console.error(err);process.exitCode=1}),40)
}

function taskMetadata(task) {
  return {id:task.id,subject:task.subject,revision:task.revision,status:task.status,
    ownerId:task.ownerId ?? null,blockedBy:[...task.blockedBy].sort(),ready:task.ready}
}
function reportBoardMetadata(agent,tasks) {
  const metadata=tasks.map(task=>{
    assert.equal(task.description,'SYNTH metadata '+digest)
    return {...taskMetadata(task),evidenceSha256:digest}
  }).sort((a,b)=>a.id.localeCompare(b.id))
  // Project only identifiers and metadata; the runner consumes this line, not
  // a persisted receipt or exported transcript.
  console.log('TA_BOARD_META '+JSON.stringify({rootId:agent.id,tasks:metadata}))
}

async function run(ctx,calls,turns,releases,childIds,requests) {
  const requestFor=(sessionId,turn)=>requests.get(turnKey(sessionId,turn))
  const release=(sessionId,turn)=>{
    const resume=releases.get(turnKey(sessionId,turn))
    assert.ok(resume,'fixture did not reach expected native Session/turn')
    resume()
  }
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
      assertPublicBoard(tasks,digest,drafts)
      reportBoardMetadata(handle.agent,tasks)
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
      assert.equal(completed.id,task.id)
      assert.equal(completed.revision,task.revision+1)
      assert.equal(completed.status,'completed')
      assert.equal(completed.ownerId,task.ownerId,'coordinator close preserves the claimant')
      return completed
    }
    const claim=async(actor,task)=>{
      const claimed=await update(actor,task,'claim')
      assert.equal(claimed.id,task.id)
      assert.equal(claimed.revision,task.revision+1)
      assert.equal(claimed.status,'in_progress')
      assert.equal(claimed.ownerId,actor.id)
      return claimed
    }
    const assertRejectedUnchanged=async(actor,requestTask,action,code)=>{
      const before=taskMetadata(ctx.agentTeams.getTask(root,requestTask.id))
      await assert.rejects(update(actor,requestTask,action),{code})
      assert.deepEqual(taskMetadata(ctx.agentTeams.getTask(root,requestTask.id)),before)
    }
    const taskA=await create('Interpretation')
    const taskB=await create('Challenge')
    const review=await create('Independent review',[taskA.id,taskB.id])
    const children=[]
    // Deliberately reach the Bear provider first; fixture identity must not depend on arrival order.
    for(const i of [1,0]) {
      const preset=['ta-bull_researcher','ta-bear_researcher'][i]
      const child=await ctx.subagents.startActivation({
        parent:root,provider:'spawn',childId:childIds[i],agentPreset:preset,name:i===0?'interpretation':'challenge',label:preset,
        prompt:blocks(JSON.stringify({evidence,digest,role:drafts[i].role,privateMarker:markers[i]})),delivery:'caller',signal,
      })
      assert.equal(child.childId,childIds[i])
      children[i]=child
      if(i===1) await waitFor(()=>requestFor(childIds[i],1))
    }
    await waitFor(()=>childIds.every(id=>requestFor(id,1)))
    const [a,b]=children.map(child=>ctx.agents.get(child.childId))
    assert.ok(a && b,'native children remain available to the root')
    for(const seat of [a,b]) {
      const call=await ctx.tools.execute({agent:seat,signal,calls:[
        {type:'tool-call',id:'board-probe',name:'team_task_list',arguments:'{}'},
      ]})
      assert.equal(call.results.length,1)
      assert.ok(!call.results[0].result.isError)
      assert.ok(JSON.stringify(call).includes(digest))
      assertNoPrivateDrafts(call,drafts)
      const denied=await ctx.tools.execute({agent:seat,signal,calls:[
        {type:'tool-call',id:'private-draft-probe',name:'read_peer_draft',arguments:'{}'},
        {type:'tool-call',id:'private-write-probe',name:'team_task_update',arguments:'{}'},
      ]})
      assert.equal(denied.results.length,2)
      assert.ok(denied.results.every(entry=>entry.result.isError && JSON.stringify(entry).includes('UNKNOWN_TOOL')))
    }
    for(let i=0;i<2;i++){
      const request=requestFor(childIds[i],1)
      assertInitialRoleEvidence(request,evidence,digest,drafts[i],drafts[1-i])
      assertReadOnlySeat(ctx,[a,b][i],request)
    }
    const aClaim=await claim(a,taskA)
    await assertRejectedUnchanged(a,taskA,'complete','TEAM_TASK_STALE_REVISION')
    await assertRejectedUnchanged(b,review,'claim','TEAM_TASK_BLOCKED')
    const bClaim=await claim(b,taskB)
    childIds.forEach(id=>release(id,1))
    const initial=await Promise.all(children.map(child=>child.result))
    assert.ok(initial.every((result,i)=>result.stopReason==='completed' && JSON.stringify(JSON.parse(result.output[0].text))===draftReplies[i]))
    assert.equal(ctx.agentTeams.getTask(root,review.id).ready,false)
    await assertRejectedUnchanged(a,aClaim,'complete','UNAUTHORIZED')
    await closeValidated(aClaim)
    const partiallyReady=ctx.agentTeams.getTask(root,review.id)
    assert.equal(partiallyReady.ready,false,'both dependencies must complete')
    assert.deepEqual([...partiallyReady.blockedBy].sort(),[taskA.id,taskB.id].sort())
    await assertRejectedUnchanged(root,partiallyReady,'claim','TEAM_TASK_BLOCKED')
    await closeValidated(bClaim)
    assert.equal(ctx.agentTeams.getTask(root,review.id).ready,true)
    await sleep(100)
    assert.equal(calls.length,2)
    assert.equal(turns.length,2)
    await ctx.subagents.sendMessage(root,children[1].childId,blocks('Review the SYNTH summary for '+digest),{signal})
    await waitFor(()=>requestFor(childIds[1],2))
    const reviewer=ctx.agents.get(children[1].childId)
    assert.ok(reviewer && reviewer!==b,'expected the same Session to bind a fresh native Agent')
    assertReadOnlySeat(ctx,reviewer,requestFor(childIds[1],2))
    assertNoPrivateDrafts(requestFor(childIds[1],2).messages,[drafts[0]])
    const reviewClaim=await claim(reviewer,review)
    assert.equal(ctx.agentTeams.getTask(root,review.id).status,'in_progress')
    release(childIds[1],2)
    await waitFor(()=>turns.some(turn=>turn.sessionId===rootId && turn.turn===1))
    assert.equal(calls.length,4)
    assert.deepEqual(turns.map(turn=>turn.reason),Array(4).fill('completed'))
    assert.deepEqual(turns.map(({sessionId,turn})=>turnKey(sessionId,turn)).sort(),
      [turnKey(childIds[0],1),turnKey(childIds[1],1),turnKey(childIds[1],2),turnKey(rootId,1)].sort())
    assert.ok(JSON.stringify(requestFor(rootId,1).messages).includes(reviewReply),'coordinator must receive native review result before closing')
    const completed=await closeValidated(reviewClaim)
    assert.equal(completed.status,'completed')
    const tasks=ctx.agentTeams.listTasks(root)
    assertPublicBoard(tasks,digest,drafts)
    assert.equal(networkAttempts,0)
    reportBoardMetadata(root,tasks)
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
