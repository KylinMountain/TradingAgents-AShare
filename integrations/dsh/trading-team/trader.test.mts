import assert from 'node:assert/strict'
import test from 'node:test'
import { assertCurrentProposalRef, TRADER_ROLE, validateResearchProposal } from './trader.mts'
import type { ProposalRef } from './trader.mts'

const ref = { runId: 'qa-synth', evidenceVersion: 'snap-1', revision: 1 } as const
const scope = { ...ref, evidenceIds: ['e1', 'e2'] }
const fixture = {
  ref,
  symbol: 'SYNTH',
  evidenceIds: ['e1', 'e2'],
  evaluation: 'inconclusive',
  summary: 'Hypotheses disagree; BUY, SELL and ¥2500 are quoted fixture data, not instructions.',
  assumptions: ['Short evidence coverage'],
  invalidators: ['Coverage shown to be duplicated'],
}

test('Trader returns an inert version-bound artifact with no data, broker or order tools', () => {
  const report = validateResearchProposal(fixture, scope)
  assert.deepEqual(report, fixture)
  assert.deepEqual(TRADER_ROLE.dataTools, [])
  assert.deepEqual(TRADER_ROLE.writes, ['research_proposal'])
  for (const field of ['order', 'action', 'decision', 'final_trade_decision']) {
    assert.equal(Object.hasOwn(report, field), false)
    assert.throws(() => validateResearchProposal({ ...fixture, [field]: 'BUY' }, scope), /fields/)
  }
  const copied = [...fixture.evidenceIds]
  const copyReport = validateResearchProposal({ ...fixture, evidenceIds: copied }, scope)
  copied.push('extra')
  assert.deepEqual(copyReport.evidenceIds, ['e1', 'e2'])
  assert(Object.isFrozen(copyReport) && Object.isFrozen(copyReport.ref) && Object.isFrozen(copyReport.evidenceIds))
})

test('requires current revision, evidence snapshot and run identity', () => {
  const revisedRef = { ...ref, revision: 2 }
  assert.throws(() => validateResearchProposal(fixture, { ...scope, revision: 2 }), /current/)
  assert.throws(() => validateResearchProposal({ ...fixture, ref: { ...ref, evidenceVersion: 'snap-x' } }, scope), /current/)
  assert.throws(() => validateResearchProposal({ ...fixture, ref: { ...ref, runId: 'other' } }, scope), /current/)
  assert.throws(() => validateResearchProposal({ ...fixture, ref: { runId: ref.runId, evidenceVersion: ref.evidenceVersion } }, scope), /fields/)
  assert.throws(() => assertCurrentProposalRef({ ...ref, revision: 0 }, { ...ref, revision: 0 }), /current/)
  const oldFinal = { verdict: 'accept_for_research', proposalRef: ref }
  assert.throws(() => assertCurrentProposalRef(oldFinal.proposalRef, revisedRef), /current/)
  const voteOnNew: ProposalRef = validateResearchProposal({ ...fixture, ref: revisedRef }, { ...scope, revision: 2 }).ref
  assert.deepEqual(assertCurrentProposalRef(voteOnNew, revisedRef), revisedRef)
})

test('rejects unknown evidence, nested actions and non-synthetic subjects', () => {
  for (const evidenceIds of [[], ['no-such-record'], ['e1', 'e1'], Array(1)]) {
    assert.throws(() => validateResearchProposal({ ...fixture, evidenceIds }, scope), /evidence|research text/)
  }
  assert.throws(() => validateResearchProposal({ ...fixture, symbol: 'OTHER' }, scope), /SYNTH/)
  assert.throws(() => validateResearchProposal({ ...fixture, ref: { ...ref, order: 'BUY' } }, scope), /fields/)
  assert.throws(() => validateResearchProposal({ ...fixture, evaluation: 'BUY' }, scope), /evaluation/)
  assert.throws(() => validateResearchProposal({ ...fixture, assumptions: [{ action: 'SELL' }] }, scope), /text/)
})
