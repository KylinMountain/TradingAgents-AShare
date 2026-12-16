import assert from 'node:assert/strict'
import { test } from 'node:test'
import { workflowHint } from './workflow.mts'

const scope = { runId: 'replay', evidenceVersion: 'fixture-v1', revision: 1, evidenceIds: ['s1'] }
const ref = { runId: scope.runId, evidenceVersion: scope.evidenceVersion, revision: scope.revision }
const proposal = { ref, symbol: 'SYNTH', evidenceIds: ['s1'], evaluation: 'inconclusive',
  summary: 'Evidence is incomplete.', assumptions: ['An independent source exists.'], invalidators: ['Contradictory observation.'] }
const receipt = (role: string) => ({ role, runId: scope.runId, evidenceVersion: scope.evidenceVersion })

test('all selected analyst receipts gate Bull independently of arrival order', () => {
  const selected = ['market_analyst', 'news_analyst']
  const receipts = [receipt('news_analyst')]
  assert.throws(() => workflowHint(scope, { phase: 'analyst', selected: ['trader'], receipts: [receipt('trader')] }),
    /invalid analyst roster/)
  assert.throws(() => workflowHint(scope, { phase: 'analyst', selected, receipts: [receipt('news_analyst'), receipt('news_analyst')] }),
    /unexpected analyst receipt/)
  assert.deepEqual(workflowHint(scope, { phase: 'analyst', selected, receipts }),
    { status: 'pending', roleIds: ['market_analyst'] })
  assert.deepEqual(workflowHint(scope, { phase: 'analyst', selected, receipts: [...receipts, receipt('market_analyst')] }),
    { status: 'pending', roleIds: ['bull_researcher'] })
  assert.throws(() => workflowHint(scope, { phase: 'analyst', selected,
    receipts: [{ ...receipt('market_analyst'), evidenceVersion: 'superseded' }] }), /unexpected analyst receipt/)
})

test('research judgment hands off to Trader, risk needs the current proposal', () => {
  assert.deepEqual(workflowHint(scope, { phase: 'research', progress: { count: 4, currentSpeaker: 'Bear', adjudicated: true } }),
    { status: 'pending', roleIds: ['trader'] })
  assert.throws(() => workflowHint({ ...scope, revision: 2 }, { phase: 'risk', proposal, completed: [] }))
  assert.deepEqual(workflowHint(scope, { phase: 'risk', proposal, completed: [] }),
    { status: 'pending', roleIds: ['aggressive_analyst'] })
  const completed = ['aggressive_analyst', 'conservative_analyst', 'neutral_analyst']
    .map(role => ({ role, proposalRef: ref }))
  const revisedRef = { ...ref, revision: 2 }
  assert.throws(() => workflowHint({ ...scope, revision: 2 }, { phase: 'risk',
    proposal: { ...proposal, ref: revisedRef }, completed, verdict: { proposalRef: revisedRef, verdict: 'pass' } }))
  assert.deepEqual(workflowHint({ ...scope, revision: 2 }, { phase: 'risk',
    proposal: { ...proposal, ref: revisedRef }, completed: [] }), { status: 'pending', roleIds: ['aggressive_analyst'] })
  assert.deepEqual(workflowHint(scope, { phase: 'risk', proposal, completed, verdict: { proposalRef: ref, verdict: 'revise' } }),
    { status: 'revision_required', roleIds: ['trader'], revision: 2 })
})
