import React, { useEffect, useRef, useState } from 'react'
import { terminalCss } from './terminal-css'
import { historyDisplayState } from './client-api'

const stages = [
  { id: 'analyst', name: '分析台' },
  { id: 'research', name: '研究辩论' },
  { id: 'trader', name: '交易方案' },
  { id: 'risk', name: '风控与裁决' },
] as const
const stageIndex = (stage: string) => stage === 'complete' ? stages.length : stages.findIndex(s => s.id === stage)
const stageNames = Object.fromEntries(stages.map(s => [s.id, s.name]))
const nativeTitles:Record<string,string>={analyst:'Analysis',research:'Research',trader:'Proposal',risk:'Risk review'}
const statusNames: Record<string,string> = {
  accepted:'已接收', queued:'已受理 · 等待执行', starting:'提交待核实', completed:'已完成', pending:'待执行', waiting:'等待任务', running:'进行中', unavailable:'状态待核实', in_progress:'进行中', revision_required:'待修订', approved_for_research:'研究复核通过',
  revision_exhausted:'修订次数已用尽', rejected:'研究复核未通过', failed:'运行失败', cancelled:'已取消',
  timed_out:'运行超时', interrupted:'运行中断', reconciliation_needed:'待核对宿主回执',
}
const isActive = (status: string) => ['accepted','queued','starting','waiting','running','unavailable','in_progress','revision_required'].includes(status)
const statusLabel = (status: string) => statusNames[status] ?? '状态待核实'
const errorText = (err: unknown) => err instanceof Error ? err.message : '未收到宿主确认'

export type TerminalReceipt = Readonly<{runId:string; rootSessionId:string; messageId?:string; status?:string}>
export type TerminalRunSummary = Readonly<{runId:string; rootSessionId?:string; symbol?:string; asOf?:string; status:string}>
export type TerminalEvidence = Readonly<{id:string; summary:string}>
export type TerminalProduct = Readonly<{
  stage:'analyst'|'research'|'trader'|'risk'; title:string; text:string;
  evidenceIds:readonly string[]; role?:string; revision?:number;
}>
export type TerminalRun = TerminalRunSummary & Readonly<{
  stage:string; outcome?:string; evidenceVersion?:string; pendingRoles?:readonly string[];
  evidence?:readonly TerminalEvidence[]; products?:readonly TerminalProduct[]; tasks?:readonly {id:string; title:string; status:string; revision:number}[];
  reports?: {kind:'published'; judgment:{verdict:string; text:string; evidenceIds:readonly string[]}} | {kind:'not_published'};
}>
export type TerminalHost = {
  submit(input: {symbol:string; asOf:string; question:string; requestId:string}): Promise<TerminalReceipt>;
  list(): Promise<readonly TerminalRunSummary[]>;
  recover(requestId:string): Promise<TerminalReceipt|null>;
  read(runId:string): Promise<TerminalRun | null>;
}

const pendingIdKey = 'tradingagents.dsh.terminal.selected-run.v2'
const readSelected = () => { try { return window.sessionStorage.getItem(pendingIdKey) } catch { return null } }
const saveSelected = (runId: string | null) => {
  try { if (runId) window.sessionStorage.setItem(pendingIdKey,runId); else window.sessionStorage.removeItem(pendingIdKey) } catch { /* optional local navigation state */ }
}

export function TradingTerminal({host}: {host?: TerminalHost}) {
  const [symbol,setSymbol]=useState('')
  const [question,setQuestion]=useState('')
  const [asOf,setAsOf]=useState('')
  const [runs,setRuns]=useState<readonly TerminalRunSummary[]>([])
  const [runId,setRunId]=useState<string|null>(readSelected)
  const [run,setRun]=useState<TerminalRun|null>(null)
  const [receipt,setReceipt]=useState<TerminalReceipt|null>(null)
  const [selected,setSelected]=useState<string|null>(null)
  const [listError,setListError]=useState('')
  const [runError,setRunError]=useState('')
  const [submitError,setSubmitError]=useState('')
  const [busy,setBusy]=useState(false)
  const [uncertain,setUncertain]=useState<string|null>(()=>{try{return window.sessionStorage.getItem(pendingIdKey+'.uncertain')}catch{return null}})
  const [readEpoch,setReadEpoch]=useState(0)
  const [lastSync,setLastSync]=useState<string|null>(null)
  const [drawer,setDrawer]=useState<'history'|'evidence'|null>(null)
  const [drawerKind,setDrawerKind]=useState<'history'|'evidence'>('history')
  const [evidenceId,setEvidenceId]=useState<string|null>(null)
  const [compose,setCompose]=useState(false)
  const composeTrigger=useRef<HTMLButtonElement>(null)
  const firstField=useRef<HTMLInputElement>(null)
  const feedback=useRef<HTMLDivElement>(null)
  const drawerClose=useRef<HTMLButtonElement>(null)
  const inputLocked=useRef(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const opener=useRef<HTMLButtonElement|null>(null)
  const selectedRun=run?.runId===runId ? run : null

  useEffect(()=>{
    if(!host)return
    let active=true
    let timer:number|undefined
    async function update(){
      try{
        const values=await host!.list()
        if(!active)return
        setRuns(values);setListError('')
      }catch(err){if(active)setListError(errorText(err))}
      if(active)timer=window.setTimeout(update,5000)
    }
    void update()
    return ()=>{active=false;window.clearTimeout(timer)}
  },[host,readEpoch])

  useEffect(()=>{
    saveSelected(runId)
    setRun(null);setSelected(null);setEvidenceId(null);setLastSync(null);setRunError('')
    if(!host||!runId)return
    const requested=runId
    let active=true
    let timer:number|undefined
    async function update(){
      try{
        const value=await host!.read(requested)
        if(!active)return
        if(value&&value.runId!==requested)throw Error('宿主返回了其他运行的结果，未显示。')
        setRun(value);setLastSync(new Date().toLocaleTimeString());setRunError(value?'':'暂未读到这次运行；可以再次回查。')
        if(active&&(!value||isActive(value.status)))timer=window.setTimeout(update,2000)
      }catch(err){
        if(active){setRunError(errorText(err));timer=window.setTimeout(update,5000)}
      }
    }
    void update()
    return ()=>{active=false;window.clearTimeout(timer)}
  },[host,runId,readEpoch])

  useEffect(()=>{
    if(drawer && !dialog.current?.open){dialog.current?.showModal();drawerClose.current?.focus()}
    else if(!drawer && dialog.current?.open)dialog.current.close()
  },[drawer])
  useEffect(()=>{if(compose)firstField.current?.focus()},[compose])
  useEffect(()=>{if(submitError)feedback.current?.focus()},[submitError])

  function closeCompose(){setCompose(false);composeTrigger.current?.focus()}
  function openDrawer(kind:'history'|'evidence',trigger:HTMLButtonElement,id:string|null=null){
    opener.current=trigger;setEvidenceId(id);setDrawerKind(kind);setDrawer(kind)
  }

  function clearUncertain(){
    setUncertain(null)
    try{window.sessionStorage.removeItem(pendingIdKey+'.uncertain')}catch{/* optional local storage */}
  }
  async function recover(){
    if(!host||!uncertain||inputLocked.current)return
    inputLocked.current=true;setBusy(true)
    try{
      const value=await host.recover(uncertain)
      if(!value){setSubmitError('宿主还未返回这次提交的记录。没有重提。');return}
      clearUncertain();setSubmitError('');setReceipt(value);setRunId(value.runId);setReadEpoch(x=>x+1);if(compose)closeCompose()
    }catch(err){setSubmitError(errorText(err))}
    finally{inputLocked.current=false;setBusy(false)}
  }
  async function submit(event:React.FormEvent){
    event.preventDefault()
    if(!host||inputLocked.current||uncertain||!symbol.trim()||!asOf||!question.trim())return
    inputLocked.current=true;setBusy(true);setSubmitError('')
    const requestId=crypto.randomUUID()
    try{window.sessionStorage.setItem(pendingIdKey+'.uncertain',requestId)}catch{/* optional local storage */}
    try{
      const value=await host.submit({symbol:symbol.trim().toUpperCase(),asOf,question:question.trim(),requestId})
      if(!value||typeof value.runId!=='string'||!value.runId.trim())throw Error('未收到有效运行编号')
      clearUncertain();setReceipt(value);setRunId(value.runId);setReadEpoch(x=>x+1);if(compose)closeCompose()
    }catch(err){
      const retrySafe=!!(err&&typeof err==='object'&&'retrySafe' in err&&err.retrySafe===true)
      setSubmitError(errorText(err));if(retrySafe)clearUncertain();else setUncertain(requestId)
    }finally{inputLocked.current=false;setBusy(false)}
  }

  const focusedStage=selected??(selectedRun?.stage==='complete'?'risk':selectedRun?.stage==='unknown'?null:selectedRun?.stage)??null
  const progress=selectedRun?stageIndex(selectedRun.stage):-1
  const focusedIndex=focusedStage?stageIndex(focusedStage):-1
  const phaseProducts=selectedRun?.products?.filter(product=>product.stage===focusedStage)??[]
  const final=selectedRun?.stage==='complete'&&selectedRun.status==='completed'
  const riskProduct=final?selectedRun.products?.filter(product=>product.stage==='risk'&&product.role==='risk_judge').at(-1):null
  const judgment=selectedRun?.reports?.kind==='published'?selectedRun.reports.judgment:riskProduct
  const synthesis=judgment?selectedRun?.products?.filter(product=>product.stage==='research'&&product.role==='research_manager').at(-1):null
  const selectedSummary=runs.find(item=>item.runId===runId)
  const verifiedRunId=selectedRun?.runId??selectedSummary?.runId??(receipt?.runId===runId?runId:null)
  const compactSymbol=selectedRun?.symbol||selectedSummary?.symbol||'投研工作台'
  const detail=drawerKind==='evidence'?selectedRun?.evidence?.find(item=>item.id===evidenceId):null
  function evidenceLinks(ids:readonly string[]){
    return <div className="row">{ids.flatMap(id=>{
      const evidence=selectedRun?.evidence?.find(item=>item.id===id)
      return evidence?[<button key={id} data-evidence-id={id} onClick={event=>openDrawer('evidence',event.currentTarget,evidence.id)}>{id}</button>]:[]
    })}</div>
  }

  return <div className="ta-terminal">
    <style>{terminalCss}</style>
    <header className="command-bar">
      <b className="logo" aria-hidden="true">↗</b><div className="brand"><strong>TradingAgents</strong><span>DSH Teams · 投研工作台</span></div>
      <div className="toolbar">
        <button ref={composeTrigger} className="primary" aria-controls="ta-compose" aria-expanded={compose} onClick={()=>compose?closeCompose():setCompose(true)}>{compose?'收起新研究':'＋ 新研究'}</button>
        <button aria-haspopup="dialog" onClick={event=>openDrawer('history',event.currentTarget)}>运行历史</button>
      </div>
    </header>
    <main><div className="work">
      <section className="composer" id="ta-compose" data-expanded={compose} inert={!compose} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();closeCompose()}}}>
        <div className="composer-clip"><form onSubmit={submit}>
          <label>标的<input ref={firstField} value={symbol} onChange={event=>setSymbol(event.target.value)} required maxLength={24} placeholder="例如 000001.SZ" /></label>
          <label>数据截至<input type="date" value={asOf} onChange={event=>setAsOf(event.target.value)} required /></label>
          <label>研究问题<textarea value={question} onChange={event=>setQuestion(event.target.value)} required maxLength={500} placeholder="你希望核实什么？" /></label>
          <button className="primary" disabled={!host||busy||!!uncertain}>{busy?'正在向宿主提交…':'发起研究'}</button>
        </form>{!host && <p role="status" className="muted">宿主投研服务未连接，不能发起研究。</p>}</div>
      </section>
      {(uncertain||submitError) && <div ref={feedback} tabIndex={-1} role="alert" className="panel alert"><strong>{uncertain?'提交结果尚未确认':'未能提交研究'}</strong>{submitError&&<p>{submitError}</p>}<p>{uncertain?'没有自动重提。先查看运行历史，确认宿主是否已经接收。':'宿主确认未接收，可修正后手动提交。'}</p>{uncertain&&<button onClick={()=>void recover()} disabled={busy||!host}>回查这次提交</button>}</div>}
      <section className="panel overview" data-run-id={verifiedRunId??undefined} data-root-session-id={selectedRun?.rootSessionId??(receipt?.runId===runId?receipt?.rootSessionId:undefined)}>
        <p className="eyebrow">投研终端 <span aria-hidden="true">/</span> 运行概览</p><div className="row"><h1>{compactSymbol}</h1>{selectedRun&&<span className="badge" role="status" data-status={selectedRun.status}>{runError?'上次确认：':''}{statusLabel(selectedRun.outcome??selectedRun.status)}</span>}</div>
        {verifiedRunId&&<p className="muted">运行 {verifiedRunId}{selectedRun?.asOf?' · 数据截至 '+selectedRun.asOf:''}{selectedRun?.evidenceVersion?' · 证据版本 '+selectedRun.evidenceVersion:''}</p>}
        {!runId&&<p className="muted">打开运行历史，或从上方发起新研究。</p>}
        {runId&&!selectedRun&&!runError&&<p role="status">正在读取宿主记录…</p>}
        {receipt?.runId===runId&&!selectedRun&&<p role="status">已收到运行编号，正在等待读回。</p>}
        {runError&&<p role="status" className="muted">回读中断：{runError} {lastSync?' · 上次成功 '+lastSync:''}。不会重新提交。</p>}
        <div className="chart-empty"><strong>行情图</strong><p>{!runId?'选择运行后查看行情。':!selectedRun?'尚未收到此运行的行情回执。':'本次运行未提供经授权的行情。'}</p></div>
      </section>
      <section className="panel route"><h2>协作工作流</h2>
        <div className="steps" style={{'--step':Math.max(focusedIndex,0)} as React.CSSProperties} data-has-focus={focusedIndex>=0}>{stages.map((stage,i)=><button key={stage.id} data-stage={stage.id} aria-pressed={stage.id===focusedStage} onClick={()=>setSelected(stage.id)} disabled={!selectedRun}>
          <span className="step-number" aria-hidden="true">0{i+1}</span>{stage.name}<small>{selectedRun?.tasks?.find(task=>task.title===nativeTitles[stage.id])?.status ? statusLabel(selectedRun.tasks.find(task=>task.title===nativeTitles[stage.id])!.status) : progress<0?'待宿主确认':i===progress?'当前环节':i>progress?'等待上游':'已推进'}</small>
        </button>)}</div>
        <div className="result"><div className="stage-content" key={focusedStage??'none'}>
          <h3>{focusedStage?stageNames[focusedStage]:'研究状态'}</h3>
          {focusedIndex>progress&&progress>=0 ? <p>等待上游回执，当前没有此环节结果。</p> :
            focusedIndex===progress&&selectedRun?.pendingRoles?.length ? <p>尚待：{selectedRun.pendingRoles.join('、')}</p> :
            <p>{selectedRun?'阶段信息来自宿主回执。':'尚未收到运行回执。'}</p>}
          {phaseProducts.length>0?<div className="phase-products">{phaseProducts.map((product,i)=><article key={i} className="product">
            <h3>{product.title}</h3>
            {(product.role||product.revision!==undefined)&&<p className="muted">{[product.role,product.revision!==undefined?'修订 '+product.revision:undefined].filter(Boolean).join(' · ')}</p>}
            <p className="report">{product.text}</p>{evidenceLinks(product.evidenceIds)}
          </article>)}</div> : selectedRun&&focusedStage&&focusedIndex<=progress&&<p className="muted">尚无此环节可公开的已验证材料。</p>}
        </div></div>
      </section>
      {selectedRun&&!!selectedRun.tasks?.length&&<section className="panel"><h2>宿主任务</h2><ul className="task-list">{selectedRun.tasks.map(task=><li key={task.id}>{task.title} · {statusLabel(task.status)}</li>)}</ul></section>}
      {selectedRun&&<section className="panel"><h2>研究结果</h2>
        {judgment?<div className="phase-products">
          {synthesis&&<article className="product"><h3>研究综合</h3><p className="report">{synthesis.text}</p>{evidenceLinks(synthesis.evidenceIds)}</article>}
          <article className="product"><h3>风险复核{selectedRun.outcome?' · '+statusLabel(selectedRun.outcome):''}</h3>
            <p className="report">{judgment.text}</p>{evidenceLinks(judgment.evidenceIds)}
          </article></div> :
          <p>{isActive(selectedRun.status)?'研究尚未发布，不能当作完整结论。':'没有可展示的已发布研究报告。'}</p>}
      </section>}
      {selectedRun&&<section className="panel"><h2>证据索引</h2>
        {selectedRun.evidence?.length?<div className="row">{selectedRun.evidence.map(evidence=><button key={evidence.id} data-evidence-id={evidence.id} onClick={event=>openDrawer('evidence',event.currentTarget,evidence.id)}>{evidence.id}</button>)}</div>:<p className="muted">此运行暂无已授权的证据摘要。</p>}
      </section>}
      <footer>仅展示授权的投研结果，不提供交易执行。</footer>
    </div></main>
    <dialog className="inspect" ref={dialog} aria-labelledby="ta-drawer-title" onClose={()=>opener.current?.focus()} onCancel={event=>{event.preventDefault();setDrawer(null)}}>
      <div className="drawer-head"><h2 id="ta-drawer-title">{drawerKind==='history'?'运行历史':'证据详情'}</h2><button ref={drawerClose} onClick={()=>setDrawer(null)}>关闭</button></div>
      {drawerKind==='history'? <>
        <div className="row history-tools"><p className="muted">从宿主查看研究回执</p><button onClick={()=>setReadEpoch(x=>x+1)} disabled={!host}>刷新</button></div>
        {listError && <p role="status" className="muted">运行历史暂不可用：{listError}</p>}
        {runs.map(item=>{
          const state=historyDisplayState(item,selectedRun,!runError)
          return <button className="run" data-run-id={item.runId} key={item.runId} aria-pressed={item.runId===runId} onClick={()=>{setRunId(item.runId);setDrawer(null)}}>
            <strong>{item.symbol||item.runId}</strong> <span>{state.isReceipt?'上次回执：':''}{statusLabel(state.status)}</span><small>{[item.runId,item.asOf].filter(Boolean).join(' · ')}</small>
          </button>
        })}
        {!runs.length&&!listError&&<p className="muted">{host?'暂未收到宿主的运行列表。':'宿主投研服务未连接。'}</p>}
      </>:<>{detail?<><h3>{detail.id}</h3><p className="report">{detail.summary}</p></>:<p className="muted">此回执中没有可展示的证据摘要。</p>}</>}
    </dialog>
  </div>
}

export default TradingTerminal
