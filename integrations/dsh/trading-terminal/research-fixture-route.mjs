/** Test-only adapter; omitted from the packed terminal. No provider I/O. */
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { appendFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
export const inject=['llm']
const provider='ta-fixed-offline'
const model='local-fixture'
const info={provider,id:model,name:model,context:{contextWindow:32768}}
function content(message) {
  return Array.isArray(message?.content) ? message.content : []
}
function auditPayload(messages) {
  for(const message of messages)for(const block of content(message)){
    if(block.type!=='text')continue
    for(const line of block.text.split('\n')){
      if(!line.startsWith('{'))continue
      try {
        const value=JSON.parse(line)
        if(value?.assignment || value?.rootSessionId&&value?.runId)return value
      }catch{}
    }
  }
}
function rejectedEvidence(payload,marker) {
  const evidenceIds=payload.evidence.map(item=>item.id).slice(0,1)
  const {assignment,symbol}=payload
  if(assignment.role==='trader')return {kind:'proposal',proposal:{
    ref:{runId:assignment.runId,evidenceVersion:assignment.evidenceVersion,revision:assignment.revision},
    symbol,evidenceIds,evaluation:'inconclusive',summary:'SYNTH: evidence insufficient. '+marker,assumptions:[],invalidators:[],
  }}
  const limitations=['SYNTH missing comparison: '+marker]
  if(assignment.role==='risk_judge')return {kind:'judgment',verdict:assignment.revision===1&&process.env.TA_FIXED_TEST_REVISE==='1'?'revise':'reject',text:'SYNTH: no independent confirmation. '+marker,evidenceIds,limitations}
  return {kind:'report',text:'SYNTH fixed role product: '+assignment.role+' '+marker,evidenceIds,limitations}
}
export function apply(ctx) {
  const adapter={
    providerInfo:id=>({id,name:id}),providerRetryPolicy:()=>undefined,imageRequestPricing:()=>undefined,
    listModels:async()=>[info],resolveModel:async()=>info,
    async prepareCall(p,m) {
      assert.equal(p,provider);assert.equal(m,model)
      return {model:info,stream:options=>this.stream(options)}
    },
    async *stream(options) {
      assert.equal(options.provider,provider);assert.equal(options.model,model)
      const payload=auditPayload(options.messages)
      assert.ok(payload,'Not an authorized fixture research prompt')
      let block
      let finish='stop'
      if(payload.assignment){
        const {assignment:{runId,evidenceVersion,role,revision,key:assignmentKey},subject}=payload
        assert.equal(subject?.kind,'user_research_subject')
        assert.equal(subject.runId,runId)
        assert.equal(subject.evidenceVersion,evidenceVersion)
        assert.equal(typeof subject.researchQuestion,'string')
        assert.ok(subject.researchQuestion.trim())
        const rootSessionId=subject.rootSessionId
        assert.match(rootSessionId,/^[0-9a-f-]{36}$/)
        const questionDigest=createHash('sha256').update(subject.researchQuestion).digest('hex')
        const audit=process.env.TA_TEST_AUDIT_JSONL
        if(audit){
          assert.ok(isAbsolute(audit))
          await appendFile(audit,JSON.stringify({runId,rootSessionId,role,revision,assignmentKey,evidenceVersion,questionDigest})+'\n',{mode:0o600})
        }
        // Let the actual Host claim the task using the still-live child.
        await new Promise(resolve=>setTimeout(resolve,Math.max(30,Math.min(1500,Number(process.env.TA_FIXED_AUDIT_DELAY)||30))))
        block={type:'text',text:JSON.stringify(rejectedEvidence(payload,'question-sha256:'+questionDigest))}
      }else{
        const tail=JSON.stringify(options.messages.at(-1))
        const settled=tail.includes('settled')
        const failed=tail.includes('"isError":true')||tail.includes('Execution failed')||tail.includes('requires reconciliation')
        if(settled||failed)block={type:'text',text:'SYNTH adapter stopped after native tool receipt.'}
        else{
          assert.ok(options.tools.some(tool=>tool.name==='ta_research_step'))
          block={type:'tool-call',id:randomUUID(),name:'ta_research_step',arguments:JSON.stringify({runId:payload.runId})}
          finish='tool-calls'
        }
      }
      yield {type:'block-start',index:0,blockType:block.type}
      yield {type:'block-end',index:0,block}
      yield {type:'finish',reason:{kind:finish}}
    },
  }
  ctx.llm.registerAdapter([provider],adapter)
}
