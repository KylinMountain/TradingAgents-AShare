// Smoke-only read capabilities for child presets. Host assertions exercise board
// writes under exact live child identities, not through a model-facing writer.
export const inject=['tools']
export function apply(ctx) {
  ctx.tools.restrict({deny:[
    'team_task_create','team_task_update','send_message','list_agents','wait_agent','interrupt_agent',
  ]})
}
