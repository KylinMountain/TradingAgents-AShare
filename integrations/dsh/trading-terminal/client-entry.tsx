import React, { useSyncExternalStore } from 'react'
import TradingTerminal from './TradingTerminal'
import { presentRun } from '../trading-team/panel-read.mts'

export const inject = ['slots', 'sessions']
const panelId = 'tradingagents-terminal'
// The demo is explicitly pinned to its synthetic native root. This bundle does
// not enumerate other boards, request cold sessions, or bind arbitrary TA runs.
const fixtureRoot = 'ta-synthetic-team-root'
const pin = {rootSessionId:fixtureRoot,runId:fixtureRoot,selectionEpoch:0}
type SessionProjectionSnapshot = {
  byId?: Record<string,unknown>
  projectionsBySession?: Record<string,{ values?: { agentTeam?: unknown } }>
}
type SessionSource = {
  subscribe(listener: () => void): () => void
  getSnapshot(): SessionProjectionSnapshot
}
type ClientContext = {
  sessions: {list:SessionSource}
  slots: {
    inject(name: string, activate: () => unknown): unknown
    register(options: {name:string,key?:string,id?:string,label?:()=>string,order?:number}, component: React.ComponentType): unknown
  }
}
function NativePanel({source}:{source:SessionSource}) {
  const snapshot=useSyncExternalStore(
    listener=>source.subscribe(listener),()=>source.getSnapshot(),
  )
  const authorized = snapshot?.byId && Object.hasOwn(snapshot.byId,fixtureRoot)
  const projection = authorized ? snapshot.projectionsBySession?.[fixtureRoot]?.values?.agentTeam : undefined
  const view = projection === undefined ? undefined : presentRun(pin,{...pin,projection})
  return <TradingTerminal readView={view?.kind==='native' ? view : undefined} />
}

function ReviewIcon() {
  return <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="1.8">
    <path d="M3 3v18h18M6 16l4-5 4 3 6-8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}
export function apply(ctx: ClientContext) {
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main', key: panelId,
  }, () => <NativePanel source={ctx.sessions.list} />))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: panelId, label: () => 'TradingAgents', order: 25,
  }, ReviewIcon))
}
