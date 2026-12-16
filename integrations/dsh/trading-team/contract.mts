/** Model-free business declarations. DSH owns agent/session execution. */
export type RoleSpec = Readonly<{
  id: string
  team: string
  phase: string
  reads: readonly string[]
  writes: readonly string[]
  dataTools: readonly string[]
  inputConstraints: readonly string[]
  sourceRefs: readonly string[]
}>
