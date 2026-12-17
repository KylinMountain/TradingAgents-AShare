import * as domain from './lib/run-products.mjs'
import { mountResearchRoute } from './research-host.mjs'

export const name = 'tradingagents-terminal-host'
export const inject = ['webServer','sessionController','agentTeams','agents','agentDefaultModel','llm','tools','subagents']
export function apply(ctx,config) {
  ctx.effect(() => mountResearchRoute(ctx,config,domain))
}
