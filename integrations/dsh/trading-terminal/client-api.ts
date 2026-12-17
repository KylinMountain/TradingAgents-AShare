import type { TerminalHost, TerminalReceipt, TerminalRun, TerminalProduct } from './TradingTerminal'

const endpoint = '/api/tradingagents/research'
const messages: Record<string,string> = {
  BAD_REQUEST:'提交内容未通过校验，请检查标的、日期和问题。',
  INVALID_INPUT:'请核对 A 股代码、数据日期和研究问题。',
  OWNER_REQUIRED:'只有获授权的宿主会话可以发起或读取投研。',
  RECEIPT_STORE_UNCONFIGURED:'当前宿主未启用投研运行存储。',
  EVIDENCE_UNAVAILABLE:'宿主没有这只标的、这一日期的已授权证据。',
  AUTHORIZED_MODEL_UNAVAILABLE:'宿主未准备好已授权的研究模型，未发起运行。',
  START_RECONCILIATION_NEEDED:'宿主已保留提交记录，但还不能确认运行是否进入队列。',
  UNAUTHORIZED:'当前宿主会话未获访问授权。',
  FORBIDDEN:'当前宿主会话未获访问授权。',
  NO_MODEL:'宿主尚无已授权的研究模型路线。',
  UNAVAILABLE:'宿主投研服务暂不可用。',
  NOT_FOUND:'宿主没有可读取的此运行。',
}
export class TerminalRequestError extends Error {
  readonly code:string
  readonly retrySafe:boolean
  constructor(code:string,retrySafe:boolean) {
    super(messages[code]||'未收到可确认的宿主回执。')
    this.code=code;this.retrySafe=retrySafe
  }
}

type Submission = {symbol:string;asOf:string;question:string;requestId:string}
const nonempty=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=250
const object=(value:unknown):Record<string,unknown>|null=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null
const stringValue=(value:unknown)=>typeof value==='string'?value:undefined
const strings=(value:unknown):string[]=>Array.isArray(value)?value.filter((item):item is string=>typeof item==='string'):[]
function parseRun(raw: unknown, runId:string):TerminalRun{
  const v=object(raw)
  if(!v||v.runId!==runId||typeof v.status!=='string')throw Error('宿主返回了无法核实的运行信息。')
  const evidence=Array.isArray(v.evidence)?v.evidence.flatMap(item=>{
    const e=object(item)
    return e&&nonempty(e.id)&&typeof e.summary==='string'?[{id:e.id,summary:e.summary}]:[]
  }):[]
  const exactEvidenceIds=new Set(evidence.map(item=>item.id))
  const products=Array.isArray(v.products)?v.products.flatMap(item=>{
    const row=object(item)
    if(!row||row.kind!=='published'||typeof row.title!=='string'||!row.title.trim()||
      typeof row.text!=='string'||!row.text.trim()||
      !['analyst','research','trader','risk'].includes(String(row.stage)))return []
    const references=strings(row.evidenceIds)
    if(!references.length||references.some(id=>!exactEvidenceIds.has(id)))return []
    const revision=typeof row.revision==='number'&&Number.isSafeInteger(row.revision)&&row.revision>0?row.revision:undefined
    return [{stage:row.stage as TerminalProduct['stage'],title:row.title,text:row.text,
      evidenceIds:[...new Set(references)],role:stringValue(row.role),revision}]
  }):[]
  const reports=object(v.reports)
  const judgment=object(reports?.judgment)
  const tasks=Array.isArray(v.tasks)?v.tasks.flatMap(item=>{
    const t=object(item)
    return t&&nonempty(t.id)&&typeof t.title==='string'&&typeof t.status==='string'&&typeof t.revision==='number'?
      [{id:t.id,title:t.title,status:t.status,revision:t.revision}]:[]
  }):[]
  return {runId,rootSessionId:stringValue(v.rootSessionId),symbol:stringValue(v.symbol),asOf:stringValue(v.asOf),status:v.status,outcome:stringValue(v.outcome),stage:stringValue(v.stage)??'unknown',
    evidenceVersion:stringValue(v.evidenceVersion),pendingRoles:strings(v.pendingRoles),evidence,products,tasks,
    reports:reports?.kind==='published'&&judgment&&typeof judgment.text==='string'&&typeof judgment.verdict==='string'
      ?{kind:'published',judgment:{verdict:judgment.verdict,text:judgment.text,evidenceIds:strings(judgment.evidenceIds)}}
      :{kind:'not_published'},
  }
}

/** One same-origin request per submit. A lost receipt is never recreated by the browser. */
export function createTerminalHost(
  request: typeof fetch=(url,options)=>fetch(url,options),
):TerminalHost {
  async function call(url:string, options:RequestInit = {}) {
    const result=await request(url,{...options,credentials:'same-origin',signal:AbortSignal.timeout(12_000),cache:'no-store'})
    const raw=object(await result.json().catch(()=>null))
    if(!raw)throw new TerminalRequestError('INVALID_RECEIPT',false)
    return raw
  }
  return {
    async submit(input:Submission):Promise<TerminalReceipt> {
      const {requestId}=input
      const v=await call(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,requestId})})
      const r=object(v.receipt)
      if(r&&nonempty(r.runId)&&nonempty(r.rootSessionId)&&r.requestId===requestId){
        const receipt={runId:r.runId,rootSessionId:r.rootSessionId,requestId,
          messageId:stringValue(r.messageId),symbol:input.symbol,asOf:input.asOf,status:stringValue(r.status)??(v.ok===true?'accepted':'unavailable')}
        return {runId:receipt.runId,rootSessionId:receipt.rootSessionId,messageId:receipt.messageId,status:receipt.status}
      }
      throw new TerminalRequestError(stringValue(v.code)??'INVALID_RECEIPT',v.ok===false&&v.retrySafe===true)
    },
    async list(){
      const v=await call(endpoint)
      if(v.ok!==true||!Array.isArray(v.runs))throw new TerminalRequestError(stringValue(v.code)??'UNAVAILABLE',true)
      return v.runs.flatMap(item=>{
        const row=object(item)
        if(!row||!nonempty(row.runId))return []
        return [{runId:row.runId,rootSessionId:nonempty(row.rootSessionId)?row.rootSessionId:undefined,symbol:stringValue(row.symbol),asOf:stringValue(row.asOf),status:stringValue(row.status)??'unavailable'}]
      })
    },
    async recover(requestId:string){
      const v=await call(endpoint+'?'+new URLSearchParams({requestId}))
      if(v.ok!==true){if(v.code==='NOT_FOUND'||v.code==='RUN_NOT_FOUND')return null;throw new TerminalRequestError(stringValue(v.code)??'UNAVAILABLE',true)}
      const r=object(v.receipt)
      if(!r||!nonempty(r.runId)||!nonempty(r.rootSessionId)||r.requestId!==requestId)return null
      const receipt={runId:r.runId,rootSessionId:r.rootSessionId,requestId,messageId:stringValue(r.messageId),
        status:stringValue(r.status)??'unavailable',symbol:stringValue(r.symbol),asOf:stringValue(r.asOf)}
      return receipt
    },
    async read(runId:string){
      if(!nonempty(runId))return null
      const v=await call(endpoint+'?'+new URLSearchParams({runId}))
      if(v.ok!==true){if(v.code==='NOT_FOUND'||v.code==='RUN_NOT_FOUND')return null;throw new TerminalRequestError(stringValue(v.code)??'UNAVAILABLE',true)}
      return parseRun(v.view,runId)
    },
  }
}


/** The list is a receipt feed, not a live task state. */
export function historyDisplayState(
  summary: Readonly<{runId:string;rootSessionId?:string;status:string}>,
  detail: Readonly<{runId:string;rootSessionId?:string;status:string;outcome?:string}> | null,
  fresh: boolean,
): Readonly<{status:string;isReceipt:boolean}> {
  if (fresh && detail?.runId === summary.runId && detail.rootSessionId
    && detail.rootSessionId === summary.rootSessionId) return {status:detail.outcome??detail.status,isReceipt:false}
  return {status:summary.status,isReceipt:true}
}
