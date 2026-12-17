import type { RoleSpec } from './contract.mts'

export const TRADER_ROLE = {
  id: 'trader',
  team: 'proposal',
  phase: 'proposal',
  reads: ['frozen_evidence', 'investment_plan', 'prior_proposal', 'risk_feedback'],
  writes: ['research_proposal'],
  dataTools: [],
  inputConstraints: [
    'Use frozen SYNTH evidence and the investment manager artifact; identify assumptions and invalidators.',
    'Use the supplied run ID, evidence version and proposal revision; a revision must consume the matching prior feedback.',
    'Return a research artifact only. Do not submit or encode an executable instruction, order or account action.',
  ],
  sourceRefs: [
    'tradingagents/graph/setup.py:157-175,244-278',
    'tradingagents/agents/trader/trader.py:15-85',
    'tradingagents/agents/managers/risk_manager.py:98-113',
  ],
} as const satisfies RoleSpec

export type ProposalRef = Readonly<{ runId: string; evidenceVersion: string; revision: number }>
export type ProposalScope = ProposalRef & Readonly<{ evidenceIds: readonly string[]; symbol?: string }>
export type ResearchProposal = Readonly<{
  ref: ProposalRef
  symbol: string
  evidenceIds: readonly string[]
  evaluation: 'supported' | 'challenged' | 'inconclusive'
  summary: string
  assumptions: readonly string[]
  invalidators: readonly string[]
}>

const refKeys = ['runId', 'evidenceVersion', 'revision']
const proposalKeys = ['ref', 'symbol', 'evidenceIds', 'evaluation', 'summary', 'assumptions', 'invalidators']
const limitedText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max

function requireRecord(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new Error('Expected a research object')
  }
  const obj = input as Record<string, unknown>
  const ownKeys = Reflect.ownKeys(obj)
  if (ownKeys.length !== keys.length || keys.some(key => !Object.hasOwn(obj, key))) {
    throw new Error('Unexpected or missing research fields')
  }
  return obj
}

function requireTexts(input: unknown, maxItems: number, maxText: number): string[] {
  if (!Array.isArray(input) || input.length > maxItems) throw new Error('Invalid research list')
  const texts = Array.from(input)
  if (!texts.every(item => limitedText(item, maxText))) throw new Error('Invalid research text')
  return texts as string[]
}

/** The coordinator supplies current state; a model receipt never advances the revision itself. */
export function assertCurrentProposalRef(input: unknown, current: ProposalRef): ProposalRef {
  const candidate = requireRecord(input, refKeys)
  if (!limitedText(candidate.runId, 128) || !limitedText(candidate.evidenceVersion, 128)
    || typeof candidate.revision !== 'number' || !Number.isSafeInteger(candidate.revision) || candidate.revision < 1
    || candidate.runId !== current.runId || candidate.evidenceVersion !== current.evidenceVersion
    || candidate.revision !== current.revision) {
    throw new Error('Proposal reference does not match the current run, evidence and revision')
  }
  return Object.freeze({
    runId: candidate.runId, evidenceVersion: candidate.evidenceVersion, revision: candidate.revision,
  })
}

/**
 * Validate a typed inert artifact. Text is not parsed for actions, tools or decisions;
 * unknown/extra fields are rejected, including nested ref fields and action payloads.
 */
export function validateResearchProposal(input: unknown, scope: ProposalScope): ResearchProposal {
  const proposal = requireRecord(input, proposalKeys)
  const ref = assertCurrentProposalRef(proposal.ref, scope)
  const symbol = scope.symbol ?? 'SYNTH'
  if (!limitedText(symbol, 32) || proposal.symbol !== symbol) {
    throw new Error(scope.symbol === undefined ? 'First-stage proposals allow only SYNTH' : 'Proposal symbol does not match the frozen run')
  }
  const { evaluation, summary } = proposal
  if (evaluation !== 'supported' && evaluation !== 'challenged' && evaluation !== 'inconclusive') {
    throw new Error('Invalid research evaluation')
  }
  if (!limitedText(summary, 2_048)) throw new Error('Invalid proposal summary')
  const evidenceIds = requireTexts(proposal.evidenceIds, 16, 128)
  const allowed = new Set(scope.evidenceIds)
  if (evidenceIds.length === 0 || evidenceIds.some(id => !allowed.has(id))
    || new Set(evidenceIds).size !== evidenceIds.length) {
    throw new Error('Proposal requires unique references to frozen evidence')
  }
  const assumptions = requireTexts(proposal.assumptions, 8, 512)
  const invalidators = requireTexts(proposal.invalidators, 8, 512)
  return Object.freeze({
    ref, symbol, evaluation, summary,
    evidenceIds: Object.freeze(evidenceIds),
    assumptions: Object.freeze(assumptions),
    invalidators: Object.freeze(invalidators),
  })
}
