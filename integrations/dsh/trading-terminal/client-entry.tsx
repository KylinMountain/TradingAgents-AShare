import React, { useState } from 'react'
import TradingTerminal from './TradingTerminal'
import { createTerminalHost } from './client-api'

export const inject = ['slots']
const panelId = 'tradingagents-terminal'
type ClientContext = {
  slots: {
    inject(name: string, activate: () => unknown): unknown
    register(options: {name:string;key?:string;id?:string;label?:()=>string;order?:number}, component: React.ComponentType): unknown
  }
}
function NativePanel() {
  const [host]=useState(createTerminalHost)
  return <TradingTerminal host={host} />
}
function ReviewIcon() {
  return <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="1.8">
    <path d="M3 3v18h18M6 16l4-5 4 3 6-8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}
export function apply(ctx: ClientContext) {
  ctx.slots.inject('main', () => ctx.slots.register({name:'main',key:panelId},NativePanel))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name:'sidebar.panellist',id:panelId,label:()=> 'TradingAgents',order:25,
  },ReviewIcon))
}
