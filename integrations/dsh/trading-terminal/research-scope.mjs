export const name='ta-research-scope'
export const inject=['tools']
const read=['team_task_list','team_task_get']
const control=[...read,'ta_research_step']
export function apply(ctx,config={}) {
  const allowed=new Set(config.role==='coordinator' ? [...control,...(config.delegationTools??[])] : read)
  // Native final pre-dispatch guard stays fail-closed for newly mounted tools.
  ctx.tools.guard(execution=>allowed.has(execution.name)?undefined:'Tool is outside the TA research preset')
}
