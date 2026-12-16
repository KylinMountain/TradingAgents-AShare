import assert from 'node:assert/strict'
import { test } from 'node:test'
import { missingConfigResearchRounds, nextResearchRole, researchRoles } from './research.mts'

test('regular defaults: two Bull/Bear pairs, one manager, then done', () => {
  assert.equal(nextResearchRole({ count: 0, currentSpeaker: '' }), 'bull_researcher')
  assert.equal(nextResearchRole({ count: 1, currentSpeaker: 'Bull' }), 'bear_researcher')
  assert.equal(nextResearchRole({ count: 2, currentSpeaker: 'Bear' }), 'bull_researcher')
  assert.equal(nextResearchRole({ count: 3, currentSpeaker: 'Bull' }), 'bear_researcher')
  assert.equal(nextResearchRole({ count: 4, currentSpeaker: 'Bear' }), 'research_manager')
  assert.equal(nextResearchRole({ count: 4, currentSpeaker: 'Bear', adjudicated: true }), null)
})

test('missing graph config fallback: one pair, then manager', () => {
  assert.equal(nextResearchRole({ count: 2, currentSpeaker: 'Bear' }, missingConfigResearchRounds), 'research_manager')
})

test('zero max preserves mandatory Bull from legacy fan-in', () => {
  assert.equal(nextResearchRole({ count: 0, currentSpeaker: '' }, 0), 'bull_researcher')
  assert.equal(nextResearchRole({ count: 1, currentSpeaker: 'Bull' }, 0), 'research_manager')
  assert.equal(nextResearchRole({ count: 1, currentSpeaker: 'Bull', adjudicated: true }, 0), null)
})

test('malformed or premature terminal states fail closed', () => {
  assert.throws(() => nextResearchRole({ count: 2, currentSpeaker: 'Bull' }), /Inconsistent/)
  assert.throws(() => nextResearchRole({ count: 1, currentSpeaker: 'Bull', adjudicated: true }), /Inconsistent/)
  assert.throws(() => nextResearchRole({ count: 5, currentSpeaker: 'Bull' }), /Inconsistent/)
  assert.throws(() => nextResearchRole({ count: -1, currentSpeaker: '' }), RangeError)
  assert.throws(() => nextResearchRole({ count: 0, currentSpeaker: '' }, NaN), RangeError)
})

test('no market tools or distinct initial/rebuttal phantom seats', () => {
  const [bull, bear, manager] = researchRoles
  assert.deepEqual(researchRoles.map(role => [role.id, role.dataTools]), [
    ['bull_researcher', []], ['bear_researcher', []], ['research_manager', []],
  ])
  assert.ok(bull.reads.includes('bull_memory.recommendation?'))
  assert.ok(bear.reads.includes('bear_memory.recommendation?'))
  assert.ok(manager.writes.includes('investment_plan'))
  assert.ok(!manager.reads.some(field => /^market_report|^news_report|^fundamentals_report/.test(field)))
})
