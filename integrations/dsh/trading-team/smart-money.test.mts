import assert from 'node:assert/strict'
import test from 'node:test'
import { SMART_MONEY_ROLE, selectSmartMoneyEvidence } from './smart-money.mts'
import type { SmartMoneyEvidence } from './smart-money.mts'

const asOf = '2026-12-01'
const volume = { id: 'v', kind: 'raw_volume', observedOn: asOf, availableOn: asOf, text: 'fixture' } as const
const vwma = { ...volume, id: 'w', kind: 'vwma' } as const
const dated = (evidence: readonly SmartMoneyEvidence[]) => ({ symbol: 'SYNTH' as const, asOf, evidence })

test('keeps raw volume distinct from VWMA in a frozen short-term view', () => {
  const input = [volume, vwma]
  const view = selectSmartMoneyEvidence(dated(input))
  assert.equal(view.horizon, 'short')
  assert.deepEqual(view.evidence.map(item => item.kind), ['raw_volume', 'vwma'])
  input.pop()
  assert.equal(view.evidence.length, 2)
  assert(Object.isFrozen(view) && Object.isFrozen(view.evidence[0]))
  assert.deepEqual(SMART_MONEY_ROLE.dataTools, [])
})

test('excludes current-only fund flow, invalid days and observations unavailable by as-of', () => {
  const view = selectSmartMoneyEvidence(dated([
    { ...volume, id: 'latest', kind: 'individual_fund_flow', availableOn: null },
    { ...volume, id: 'future', availableOn: '2026-12-02' },
    { ...volume, id: 'impossible', observedOn: '2026-02-30' },
    { ...volume, id: 'prior-leaderboard', kind: 'leaderboard', observedOn: '2026-11-30' },
    { ...volume, id: 'date-leaderboard', kind: 'leaderboard' },
  ]))
  assert.deepEqual(view.omittedIds, ['latest', 'future', 'impossible', 'prior-leaderboard'])
  assert.deepEqual(view.evidence.map(item => item.id), ['date-leaderboard'])
  assert.throws(() => selectSmartMoneyEvidence(dated([volume, volume])), /duplicate/)
})
