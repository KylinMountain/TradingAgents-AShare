import type { RoleSpec } from './contract.mts'

export const SMART_MONEY_ROLE = {
  id: 'smart_money_analyst',
  team: 'analyst',
  phase: 'analysis',
  reads: ['frozen_evidence', 'trade_date', 'user_intent.focus_areas?', 'user_intent.specific_questions?'],
  writes: ['smart_money_report', 'analyst_traces'],
  dataTools: [],
  inputConstraints: [
    'Analyze only the shared frozen SYNTH snapshot through a short-term view.',
    'Distinguish fund flow, event-day leaderboard, volume-weighted moving average and raw volume.',
    'Unknown as-of timestamps and missing evidence are gaps; latest-only fund flow is not historical evidence.',
    'Interpret observed metrics as evidence, not certainty about investor intent or any trade instruction.',
  ],
  sourceRefs: [
    'tradingagents/agents/analysts/smart_money_analyst.py:10-89',
    'tradingagents/graph/setup.py:143-148,184-225',
    'tradingagents/graph/data_collector.py:276-285,313-351',
    'tradingagents/dataflows/providers/cn_akshare_provider.py:916-956',
  ],
} as const satisfies RoleSpec

export type SmartMoneyKind = 'individual_fund_flow' | 'leaderboard' | 'vwma' | 'raw_volume'
export type SmartMoneyEvidence = Readonly<{
  id: string
  kind: SmartMoneyKind
  observedOn: string | null
  availableOn: string | null
  text: string
}>

const kinds: readonly SmartMoneyKind[] = ['individual_fund_flow', 'leaderboard', 'vwma', 'raw_volume']
const isoDate = (date: unknown): date is string => {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const parsed = new Date(date)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
}

/** Select read-only, point-in-time references. Does not fetch, reinterpret or execute evidence. */
export function selectSmartMoneyEvidence(
  snapshot: Readonly<{symbol: 'SYNTH'; asOf: string; evidence: readonly SmartMoneyEvidence[]}>,
) {
  const { symbol, asOf } = snapshot
  if (symbol !== 'SYNTH' || !isoDate(asOf)) throw new Error('Expected a dated SYNTH snapshot')
  const eligible: SmartMoneyEvidence[] = []
  const omittedIds: string[] = []
  const seen = new Set<string>()
  for (const e of snapshot.evidence) {
    if (typeof e.id !== 'string' || !e.id.trim() || seen.has(e.id) || !kinds.includes(e.kind)) {
      throw new Error('Invalid or duplicate smart money evidence')
    }
    seen.add(e.id)
    if (!isoDate(e.observedOn) || !isoDate(e.availableOn)
      || e.observedOn > e.availableOn || e.availableOn > asOf
      || (e.kind === 'leaderboard' && e.observedOn !== asOf)
      || typeof e.text !== 'string' || !e.text.trim()) {
      omittedIds.push(e.id)
      continue
    }
    eligible.push(Object.freeze({
      id: e.id, kind: e.kind, observedOn: e.observedOn, availableOn: e.availableOn, text: e.text,
    }))
  }
  return Object.freeze({
    symbol, asOf, horizon: 'short' as const,
    evidence: Object.freeze(eligible),
    omittedIds: Object.freeze(omittedIds),
  })
}
