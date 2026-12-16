import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextRiskRole, riskJudgeId, riskOutcome, riskRoles, riskSeatIds, settleRiskJudgment } from './risk.mts';

test('all risk seats and judge are distinct and have no data tools', () => {
  assert.deepEqual(riskRoles.map(role => role.id), [...riskSeatIds, riskJudgeId]);
  assert.ok(riskRoles.every(role => role.dataTools.length === 0));
});

test('three legacy seats in fixed order before judge; optional second circle', () => {
  for (let index = 0; index < riskSeatIds.length; index++) {
    assert.equal(nextRiskRole(riskSeatIds.slice(0, index)), riskSeatIds[index]);
  }
  assert.equal(nextRiskRole(riskSeatIds), riskJudgeId);
  assert.equal(nextRiskRole(riskSeatIds, 2), riskSeatIds[0]);
  assert.equal(nextRiskRole([...riskSeatIds, ...riskSeatIds], 2), riskJudgeId);
  assert.throws(() => nextRiskRole([riskSeatIds[1]]), /out-of-order/);
  assert.throws(() => nextRiskRole([...riskSeatIds, riskSeatIds[0]]), /too many/);
  assert.throws(() => nextRiskRole([], 0), /invalid/);
});

test('one revision, no approval on exhaustion, raw decision text cannot pass', () => {
  assert.deepEqual(riskOutcome('revise', 1), { status: 'revision_required', approved: false, nextRevision: 2 });
  assert.deepEqual(riskOutcome('revise', 2), { status: 'revision_exhausted', approved: false });
  assert.deepEqual(riskOutcome('reject', 1), { status: 'rejected', approved: false });
  assert.deepEqual(riskOutcome('pass', 2), { status: 'approved_for_research', approved: true });
  assert.throws(() => riskOutcome('old final_trade_decision says pass', 2), /invalid structured/);
  assert.throws(() => riskOutcome('pass', 3), /invalid risk proposal revision/);
});

test('judge cannot complete a partial circle, apply a prior verdict, or read old decision text', () => {
  const proposalRef = { runId: 'run', evidenceVersion: 'frozen-1', revision: 2 };
  assert.throws(() => settleRiskJudgment({ proposalRef, verdict: 'pass' }, proposalRef, []), /incomplete/);
  assert.throws(() => settleRiskJudgment({
    proposalRef: { ...proposalRef, revision: 1 }, verdict: 'pass',
  }, proposalRef, riskSeatIds));
  assert.throws(() => settleRiskJudgment({ proposalRef, final_trade_decision: 'pass' }, proposalRef, riskSeatIds), /invalid/);
  assert.deepEqual(settleRiskJudgment({ proposalRef, verdict: 'revise' }, proposalRef, riskSeatIds),
    { status: 'revision_exhausted', approved: false });
});
