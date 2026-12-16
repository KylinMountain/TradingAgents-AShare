/** Pure next-role and handoff policy. DSH, not this module, owns execution and sessions. */
import { defaultAnalystIds } from './catalog.mts'
import { nextResearchRole, type ResearchProgress } from './research.mts'
import { nextRiskRole, riskJudgeId, settleRiskJudgment } from './risk.mts'
import { assertCurrentProposalRef, type ProposalRef, type ProposalScope, validateResearchProposal } from './trader.mts'

export type AnalystReceipt = Readonly<{ role: string; runId: string; evidenceVersion: string }>
export type RiskReceipt = Readonly<{ role: string; proposalRef: ProposalRef }>
export type WorkflowState =
  | Readonly<{ phase: 'analyst'; selected: readonly string[]; receipts: readonly AnalystReceipt[] }>
  | Readonly<{ phase: 'research'; progress: ResearchProgress; rounds?: number }>
  | Readonly<{ phase: 'risk'; proposal: unknown; completed: readonly RiskReceipt[]; verdict?: unknown; rounds?: number }>

export type WorkflowHint =
  | Readonly<{ status: 'pending'; roleIds: readonly string[] }>
  | Readonly<{ status: 'revision_required'; roleIds: readonly ['trader']; revision: 2 }>
  | Readonly<{ status: 'approved_for_research' | 'revision_exhausted' | 'rejected'; roleIds: readonly [] }>

/** Role IDs are a read-only caller hint, never tool invocation or permission to access data. */
export function workflowHint(scope: ProposalScope, state: WorkflowState): WorkflowHint {
  const { runId, evidenceVersion, revision } = scope
  assertCurrentProposalRef({ runId, evidenceVersion, revision }, { runId, evidenceVersion, revision })
  if (state.phase === 'analyst') {
    const selected = new Set(state.selected)
    if (selected.size === 0 || selected.size !== state.selected.length ||
        state.selected.some(role => !defaultAnalystIds.includes(role))) throw new Error('invalid analyst roster')
    const completed = new Set<string>()
    for (const receipt of state.receipts) {
      if (receipt.runId !== runId || receipt.evidenceVersion !== evidenceVersion ||
          !selected.has(receipt.role) || completed.has(receipt.role)) {
        throw new Error('unexpected analyst receipt')
      }
      completed.add(receipt.role)
    }
    const missing = state.selected.filter(role => !completed.has(role))
    return { status: 'pending', roleIds: missing.length ? missing : ['bull_researcher'] }
  }
  if (state.phase === 'research') {
    return { status: 'pending', roleIds: [nextResearchRole(state.progress, state.rounds) ?? 'trader'] }
  }
  const proposal = validateResearchProposal(state.proposal, scope)
  const completed = state.completed.map(receipt => {
    assertCurrentProposalRef(receipt.proposalRef, proposal.ref)
    return receipt.role
  })
  const next = nextRiskRole(completed, state.rounds)
  if (state.verdict === undefined) return { status: 'pending', roleIds: [next] }
  if (next !== riskJudgeId) throw new Error('cannot adjudicate before all risk seats')
  const outcome = settleRiskJudgment(state.verdict, proposal.ref, completed, state.rounds)
  if (outcome.status === 'revision_required') return { status: outcome.status, roleIds: ['trader'], revision: outcome.nextRevision }
  return { status: outcome.status, roleIds: [] }
}
