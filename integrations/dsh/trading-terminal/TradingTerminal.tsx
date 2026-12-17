import React, { useEffect, useRef, useState } from 'react'
import { terminalCss } from './terminal-css'

const stages = [
  { name: '分析台', artifact: '分析报告', roles: 7, note: '样本记录到变化，缺独立去重记录。' },
  { name: '研究辩论', artifact: '研究经理计划', roles: 3, note: '多方建议复查；空方指出重复计数。研究经理保留争点。' },
  { name: '交易方案', artifact: 'Trader 研究提案', roles: 1, note: '取到更正记录后按同口径复查。只形成研究提案，不下单。' },
  { name: '风控与裁决', artifact: '风控意见与裁决', roles: 4, note: '三席复核后裁决。首次可打回方案重审。' },
] as const
type Run = { id: string; question: string; done: number; analysts: number; horizon: string; note: string }
const initial: Run[] = [
  { id: 'TA-017', question: '计数变化能否复核？', done: 4, analysts: 7, horizon: '短线', note: '缺去重记录，暂不下结论。' },
  { id: 'TA-012', question: '是否缺少独立观察？', done: 4, analysts: 4, horizon: '短线', note: '独立观察未收录，只确认覆盖不足。' },
]
const localKey = 'tradingagents.dsh.terminal.synth.v1'
function restoreDemo(): { id: string; runs: Run[] } {
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(localKey) ?? 'null')
    if (!stored || !Array.isArray(stored.runs)) return { id: initial[0].id, runs: initial }
    const generated = stored.runs.slice(0, 24).filter((r: Run) =>
      typeof r.id === 'string' && /^TA-\d{3,}$/.test(r.id) && !initial.some(i => i.id === r.id) &&
      Number.isInteger(r.done) && r.done >= 0 && r.done <= 4 && [4,7].includes(r.analysts) && ['短线','中线'].includes(r.horizon)
    ).map(({id, done, analysts, horizon}: Run) => ({
      id, done, analysts, horizon, question: '本地合成研究', note: '去重记录缺失，暂不下结论。',
    }))
    const runs = [...generated, ...initial]
    return { id: runs.some(r => r.id === stored.id) ? stored.id : initial[0].id, runs }
  } catch { return { id: initial[0].id, runs: initial } }
}
const citations = [
  ['冻结记录 · E01', '虚构样本计数高于基线。它记录变化，不证明原因。'],
  ['反证 · E02', '合成检查未排除重复记录。修正后的记录未提供。'],
] as const
export type TerminalReadView = { kind: string; runId?: string | null; sourceBadge?: string; tasks?: readonly { id: string; title: string; status: string; revision: number }[] }
function chartRows(period: string) {
  return Array.from({ length: 30 }, (_, i) => {
    const close = 99 + i * .22 + Math.sin(i * .47 + (period === 'day' ? 0 : .9)) * 6 + Math.cos(i * 1.8) * 1.6
    const open = close + Math.sin(i * 5.1 + 1) * 3
    return { close, open, hi: Math.max(open, close) + 1.2 + i % 5 / 2, lo: Math.min(open, close) - 1 - i % 3 / 2, vol: 16 + i * 37 % 64 }
  })
}
const x = (i: number) => 24 + i * 24
const y = (v: number) => 225 - (v - 81) * 7
export function TradingTerminal({ readView }: { readView?: TerminalReadView } = {}) {
  const [restoredDemo] = useState(restoreDemo)
  const [runs, setRuns] = useState(restoredDemo.runs)
  const [id, setId] = useState(restoredDemo.id)
  const [selected, setSelected] = useState(0)
  const [period, setPeriod] = useState('day')
  const [cursor, setCursor] = useState(29)
  const [offline, setOffline] = useState(false)
  const [restored, setRestored] = useState(false)
  const [question, setQuestion] = useState('')
  const [analysts, setAnalysts] = useState(7)
  const [horizon, setHorizon] = useState('短线')
  const [detail, setDetail] = useState<number | null>(null)
  const seq = useRef(Math.max(17, ...restoredDemo.runs.map(r => Number(r.id.slice(3)))) + 1)
  useEffect(() => {
    try { window.sessionStorage.setItem(localKey, JSON.stringify({ id, runs: runs.slice(0, 24).map(({id,done,analysts,horizon}) => ({id,done,analysts,horizon})) })) } catch { /* optional demo persistence */ }
  }, [id,runs])
  const closeButton = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const resumeButton = useRef<HTMLButtonElement>(null)
  const disconnectButton = useRef<HTMLButtonElement>(null)
  const transfer = useRef(false)
  useEffect(() => { if (detail !== null) closeButton.current?.focus(); else opener.current?.focus() }, [detail])
  useEffect(() => {
    if (transfer.current) (offline ? resumeButton : disconnectButton).current?.focus()
    transfer.current = false
  }, [offline])
  const run = runs.find(r => r.id === id)!
  const stage = stages[selected]!
  const rows = chartRows(period)
  const candle = rows[cursor]!
  const ready = selected < run.done
  const detailCopy = detail === 2 ? [stage.artifact, selected === 3 ? run.note : stage.note] : detail !== null ? citations[detail]! : null
  return <div className="ta-terminal">
    <style>{terminalCss}</style>
    <header><b className="logo">↗</b><strong>TradingAgents 投研终端</strong><span className="badge">离线演示</span><span className="space muted">DSH 面板</span></header>
    <main><aside className="panel left"><h2>◈ 智能分析</h2>
      <form onSubmit={event => {
        event.preventDefault()
        if (!question.trim() || offline) return
        const next = { id: 'TA-' + String(seq.current++).padStart(3, '0'), question: question.trim(), done: 0, analysts, horizon, note: '去重记录缺失，暂不下结论。' }
        setRuns(old => [next, ...old]); setId(next.id); setSelected(0); setRestored(false)
      }}>
        <label>标的<select aria-label="标的"><option>SYNTH</option></select></label>
        <label>研究周期<select value={horizon} onChange={e => setHorizon(e.target.value)}><option>短线</option><option>中线</option></select></label>
        <label>分析席<select value={analysts} onChange={e => setAnalysts(+e.target.value)}><option value={7}>全量 · 15 席</option><option value={4}>常用 · 12 席</option></select></label>
        <label>研究问题<textarea required maxLength={180} placeholder="最近的变化有独立证据吗？" value={question} onChange={e => setQuestion(e.target.value)} /></label>
        <button className="primary" disabled={offline}>发起合成分析</button>
      </form>
      <div className="sep" /><div className="row"><strong>本地历史</strong><small className="space">同标的 · 同日</small></div>
      {runs.map(r => <button key={r.id} className="run" disabled={offline} aria-pressed={id === r.id} onClick={() => { setId(r.id); setSelected(0); setRestored(false) }}>{r.id} · SYNTH<small>{r.question}</small></button>)}
    </aside>
    <div className="work">
      <section className="panel"><div className="row chartHead"><div className="row"><h1>SYNTH <small>K 线</small></h1><span className="badge">合成数据</span></div><div className="row" role="group" aria-label="K线周期">
        {['day','hour'].map(p => <button key={p} aria-pressed={period === p} onClick={() => { setPeriod(p); setCursor(29) }}>{p === 'day' ? '日线' : '60 分钟'}</button>)}
      </div></div>
      <div className="chartInfo">{period === 'day' ? '日线' : '60 分钟'} · 样本 {cursor + 1}　开 {candle.open.toFixed(2)}　高 {candle.hi.toFixed(2)}　低 {candle.lo.toFixed(2)}　收 {candle.close.toFixed(2)}</div>
      <div className="chart"><svg viewBox="0 0 800 285" preserveAspectRatio="none" tabIndex={0} role="group" aria-label="合成 K 线，左右键查看蜡烛"
        onPointerMove={e => { const rect = e.currentTarget.getBoundingClientRect(); setCursor(Math.max(0, Math.min(29, Math.round(((e.clientX - rect.left) / rect.width * 800 - 24) / 24)))) }}
        onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setCursor(i => Math.max(0, Math.min(29, i + (e.key === 'ArrowRight' ? 1 : -1)))) } }}>
        {[85,90,95,100,105,110,115].map(v => <g key={v}><line x1="0" x2="748" y1={y(v)} y2={y(v)} stroke="#26364e" /><text x="755" y={y(v)+4} className="ticks">{v}</text></g>)}
        {[0,5,10,15,20,25].map(i => <g key={i}><line x1={x(i)} x2={x(i)} y1="0" y2="263" stroke="#26364e" /><text className="ticks" x={x(i)-8} y="279">{period === 'day' ? 'D'+(i+1) : (9+i/5)+':00'}</text></g>)}
        {rows.map(({close,open,hi,lo,vol}, i) => {
          const fill = close >= open ? '#ef666b' : '#38c795'
          return <g key={i}><line x1={x(i)} x2={x(i)} y1={y(hi)} y2={y(lo)} stroke={fill} /><rect x={x(i)-5} y={Math.min(y(open),y(close))} width="10" height={Math.max(2,Math.abs(y(open)-y(close)))} fill={fill} /><rect x={x(i)-5} y={254-vol*.4} width="10" height={vol*.4} fill={fill} opacity=".55" /></g>
        })}
        <line x1={x(cursor)} x2={x(cursor)} y1="0" y2="258" stroke="#a4cfff" strokeDasharray="4 4"/><circle cx={x(cursor)} cy={y(candle.close)} r="4" fill="#d5ebff"/>
      </svg></div></section>
      <section className="panel route"><div className="row"><h2>协作工作流</h2><small>{run.id} · {run.horizon} · {run.analysts+8} 席</small><small className="space">样本日期 01-05</small></div>
      <div className="steps">{stages.map((s,i) => <button key={s.name} aria-pressed={selected === i} onClick={() => setSelected(i)}>{s.name}<small className={i < run.done ? 'done' : i === run.done ? 'active' : 'muted'}>{i < run.done ? '完成 · '+(i === 0 ? run.analysts : s.roles)+'/'+(i === 0 ? run.analysts : s.roles) : i === run.done ? i === 3 ? '待裁决复核' : '进行中' : '未开始'}</small></button>)}</div>
      <div className="result"><h3>{ready ? stage.artifact : stage.name}</h3><p>{ready ? selected === 3 ? run.note : stage.note : selected === run.done ? selected === 3 ? '三席已回，等待裁决。' : '尚未收齐本环节回执。' : '等待上游：'+stages[selected-1]!.artifact}</p>
      {ready && ['看证据','看反证','查看结果'].map((label,i) => <React.Fragment key={label}><button className="reflink" onClick={e => { opener.current=e.currentTarget; setDetail(i) }}>{label}</button>{' '}</React.Fragment>)}</div></section>
      <section className="panel session"><div className="row"><span className="status" role="status">{offline ? '回执未知 · 保留 '+run.id+'，不会自动重跑。' : restored ? '已恢复 '+run.id+'，未重跑。' : run.done===4 ? '已完成 · '+run.id : run.done===3 ? '待复核 · '+run.id : '模拟运行 · '+run.id}</span>
        {!offline && run.done < 4 && <button className="space" onClick={() => { setRuns(old => old.map(r => r.id===run.id ? {...r,done:r.done+1} : r)); setSelected(Math.min(run.done+1,3)); setRestored(false) }}>推进一步（模拟）</button>}
        {offline ? <button ref={resumeButton} onClick={() => { transfer.current=true; setOffline(false); setRestored(true) }}>恢复当前运行</button> : <button ref={disconnectButton} onClick={() => { transfer.current=true; setOffline(true) }}>模拟断线</button>}
      </div></section>
      {readView?.kind === 'native' && <section className="panel" aria-label="宿主只读任务"><h2>宿主只读任务</h2><small>未接入正式报告；与上方合成运行无关。</small>{readView.tasks?.map(task => <p key={task.id}>{task.title} · {task.status} · r{task.revision}</p>)}</section>}
      <footer>{readView ? (readView.sourceBadge || '宿主只读状态') + ' · ' + (readView.runId ?? '无可核实运行') + ' · 不驱动本地演示' : '仅合成样本'} · 不联网，不产生交易建议</footer>
    </div></main>
    {detailCopy && <><div className="shade" onClick={() => setDetail(null)} /><section className="inspect" role="dialog" aria-modal="true" aria-label={detailCopy[0]} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setDetail(null)}if(e.key==='Tab'){e.preventDefault();closeButton.current?.focus()}}}><button ref={closeButton} onClick={()=>setDetail(null)}>关闭</button><h2>{detailCopy[0]}</h2><p>{detailCopy[1]}</p><p className="muted">SYNTH · {run.id} · 合成证据 E04</p></section></>}
  </div>
}
export default TradingTerminal
