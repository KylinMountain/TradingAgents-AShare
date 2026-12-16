import type { RoleSpec } from './contract.mts'

const debateContext = [
  'investment_debate_state.history',
  'investment_debate_state.current_response',
  'investment_debate_state.claims',
  'investment_debate_state.focus_claim_ids',
  'investment_debate_state.unresolved_claim_ids',
  'investment_debate_state.round_summary',
  'investment_debate_state.round_goal',
  'investment_debate_state.count',
] as const

const evidenceReports = [
  'market_report', 'sentiment_report', 'news_report', 'fundamentals_report',
  'volume_price_report?',
] as const

const participantWrites = [
  'investment_debate_state.history',
  'investment_debate_state.current_speaker',
  'investment_debate_state.current_response',
  'investment_debate_state.count',
  'investment_debate_state.claims',
  'investment_debate_state.focus_claim_ids',
  'investment_debate_state.open_claim_ids',
  'investment_debate_state.resolved_claim_ids',
  'investment_debate_state.unresolved_claim_ids',
  'investment_debate_state.round_summary',
  'investment_debate_state.round_goal',
  'investment_debate_state.claim_counter',
] as const

const participantReads = [
  ...evidenceReports, ...debateContext, 'horizon',
  'user_intent.focus_areas?', 'user_intent.specific_questions?',
] as const

const config = {
  team: 'research',
  phase: 'investment_debate',
  dataTools: [],
} as const

export const researchRoles = [
  {
    ...config,
    id: 'bull_researcher',
    reads: [...participantReads, 'bull_memory.recommendation?'],
    writes: [...participantWrites, 'investment_debate_state.bull_history'],
    inputConstraints: [
      'Use immutable evidence at the run horizon; no provider or market tool calls.',
      'Give the strongest supported affirmative claim; later turns address the opposing claim.',
      'Any historical recommendation is optional, side-specific context, not primary evidence.',
      'Reference only supplied evidence IDs and verified prior claim IDs.',
    ],
    sourceRefs: [
      'tradingagents/agents/researchers/bull_researcher.py:15-97',
      'tradingagents/graph/setup.py:157-166,221-244',
    ],
  },
  {
    ...config,
    id: 'bear_researcher',
    reads: [...participantReads, 'bear_memory.recommendation?'],
    writes: [...participantWrites, 'investment_debate_state.bear_history'],
    inputConstraints: [
      'Use the same immutable evidence at the same horizon; no provider or market tool calls.',
      'Independently challenge the strongest affirmative claim and surface disconfirming evidence.',
      'Any historical recommendation is optional, side-specific context, not primary evidence.',
      'Reference only supplied evidence IDs and verified prior claim IDs.',
    ],
    sourceRefs: [
      'tradingagents/agents/researchers/bear_researcher.py:15-97',
      'tradingagents/graph/setup.py:157-166,221-244',
    ],
  },
  {
    ...config,
    id: 'research_manager',
    reads: [
      'investment_debate_state.history',
      'investment_debate_state.claims',
      'investment_debate_state.unresolved_claim_ids',
      'investment_debate_state.round_summary',
      'sentiment_report', 'smart_money_report?', 'volume_price_report?',
      'invest_judge_memory.recommendation?',
    ],
    writes: [
      'investment_debate_state.judge_decision',
      'investment_debate_state.current_response',
      'investment_plan',
    ],
    inputConstraints: [
      'Read both sides from one evidence version; explicitly preserve disagreement and remaining uncertainty.',
      'Synthesize research only: do not issue or execute a trade.',
      'Legacy market/news/fundamentals are memory query inputs only, not direct manager prompt slots.',
    ],
    sourceRefs: [
      'tradingagents/agents/managers/research_manager.py:15-50,119-147',
      'tradingagents/graph/setup.py:164-166,221-244',
    ],
  },
] as const satisfies readonly RoleSpec[]

export const defaultResearchRounds = 2
export const missingConfigResearchRounds = 1

export type ResearchRoleId = typeof researchRoles[number]['id']

export type ResearchProgress = Readonly<{
  count: number
  currentSpeaker: '' | 'Bull' | 'Bear'
  adjudicated?: boolean
}>

/** A domain hint only; DSH owns execution, concurrency and sessions. */
export function nextResearchRole(state: ResearchProgress, maxRounds = defaultResearchRounds): ResearchRoleId | null {
  if (!Number.isSafeInteger(maxRounds) || maxRounds < 0 || maxRounds > Number.MAX_SAFE_INTEGER / 2) {
    throw new RangeError('Invalid maximum debate rounds')
  }
  if (!Number.isSafeInteger(state.count) || state.count < 0) {
    throw new RangeError('Invalid debate count')
  }
  const speaker = state.count === 0 ? '' : state.count % 2 === 1 ? 'Bull' : 'Bear'
  const maxTurns = Math.max(1, maxRounds * 2)
  if (state.currentSpeaker !== speaker || state.count > maxTurns || (state.adjudicated && state.count !== maxTurns)) {
    throw new Error('Inconsistent investment debate progress')
  }
  if (state.adjudicated) return null
  // LangGraph's fan-in runs Bull before evaluating the count, even for maxRounds=0.
  if (state.count === 0) return 'bull_researcher'
  if (state.count === maxTurns) return 'research_manager'
  return speaker === 'Bull' ? 'bear_researcher' : 'bull_researcher'
}
