import type { RoleSpec } from './contract.mts';
import { assertCurrentProposalRef, type ProposalRef } from "./trader.mts";

export const riskSeatIds = ['aggressive_analyst', 'conservative_analyst', 'neutral_analyst'] as const;
export const riskJudgeId = 'risk_judge';
export type RiskSeatId = typeof riskSeatIds[number];
export type RiskVerdict = 'pass' | 'revise' | 'reject';
const commonReads = ['evidence', 'analysis_reports', 'research_proposal', 'risk_seat_results'] as const;
const commonConstraints = [
  'Use frozen evidence and the current proposal revision only.',
  'Cite frozen evidence IDs or surface a gap. No trades, positions, or account actions.',
] as const;

export const riskRoles = [
  {
    id: riskSeatIds[0], team: 'risk', phase: 'risk',
    reads: commonReads, writes: ['aggressive_result'], dataTools: [],
    inputConstraints: [...commonConstraints, 'Test the strongest supporting argument and its assumptions.'],
    sourceRefs: ['tradingagents/agents/risk_mgmt/aggressive_debator.py:14-91'],
  },
  {
    id: riskSeatIds[1], team: 'risk', phase: 'risk',
    reads: commonReads, writes: ['conservative_result'], dataTools: [],
    inputConstraints: [...commonConstraints, 'Challenge evidence quality and identify the downside counterexample.'],
    sourceRefs: ['tradingagents/agents/risk_mgmt/conservative_debator.py:14-95'],
  },
  {
    id: riskSeatIds[2], team: 'risk', phase: 'risk',
    reads: commonReads, writes: ['neutral_result'], dataTools: [],
    inputConstraints: [...commonConstraints, 'Compare both arguments and preserve unresolved differences.'],
    sourceRefs: ['tradingagents/agents/risk_mgmt/neutral_debator.py:14-95'],
  },
  {
    id: riskJudgeId, team: 'risk', phase: 'synthesis',
    reads: commonReads, writes: ['risk_judgment'], dataTools: [],
    inputConstraints: [...commonConstraints, 'Review complete seat results; issue a structured research-quality judgment.'],
    sourceRefs: ['tradingagents/agents/managers/risk_manager.py:15-114', 'tradingagents/graph/conditional_logic.py:82-102'],
  },
] as const satisfies readonly RoleSpec[];

/** Validate an ordered, current-revision prefix; only a complete cycle reaches the judge. */
export function nextRiskRole(completed: readonly string[], rounds = 1): RiskSeatId | typeof riskJudgeId {
  if (!Number.isSafeInteger(rounds) || rounds < 1 || rounds > Math.floor(Number.MAX_SAFE_INTEGER / riskSeatIds.length)) {
    throw new RangeError('invalid risk round count');
  }
  const total = rounds * riskSeatIds.length;
  if (completed.length > total) throw new Error('too many risk seat results');
  for (let index = 0; index < completed.length; index++) {
    if (completed[index] !== riskSeatIds[index % riskSeatIds.length]) {
      throw new Error('out-of-order risk seat result');
    }
  }
  return completed.length === total ? riskJudgeId : riskSeatIds[completed.length % riskSeatIds.length]!;
}

export type RiskOutcome =
  | { status: 'approved_for_research'; approved: true }
  | { status: 'revision_required'; approved: false; nextRevision: 2 }
  | { status: 'revision_exhausted' | 'rejected'; approved: false };

export function riskOutcome(verdict: unknown, revision: number): RiskOutcome {
  if (revision !== 1 && revision !== 2) throw new RangeError('invalid risk proposal revision');
  if (verdict === 'pass') return { status: 'approved_for_research', approved: true };
  if (verdict === 'reject') return { status: 'rejected', approved: false };
  if (verdict === 'revise') {
    return revision === 1
      ? { status: 'revision_required', approved: false, nextRevision: 2 }
      : { status: 'revision_exhausted', approved: false };
  }
  throw new Error('invalid structured risk verdict');
}

/** Coordinator entry: a typed verdict belongs only to the current research proposal. */
export function settleRiskJudgment(
  input: unknown,
  current: ProposalRef,
  completed: readonly string[],
  rounds = 1,
): RiskOutcome {
  if (nextRiskRole(completed, rounds) !== riskJudgeId) throw new Error('risk seats are incomplete');
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new Error('missing structured risk judgment');
  }
  const { proposalRef, verdict } = input as Record<string, unknown>;
  assertCurrentProposalRef(proposalRef, current);
  return riskOutcome(verdict, current.revision);
}
