import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixturePins, presentRun } from './panel-read.mts'

const pin = { runId: 'ds-run', rootSessionId: 'ds-root', selectionEpoch: 8 }
const frame = {
  rootSessionId: pin.rootSessionId, selectionEpoch: pin.selectionEpoch,
  projection: {
    enabled: true,
    tasks: [{ id: 'task-1', revision: 2, subject: 'Interpretation', description: 'reserved',
      ownerId: 'private-account', status: 'in_progress' }],
  },
}

test('two same-date, same-symbol demo runs stay distinct by pinned run and root', () => {
  const a = presentRun(fixturePins[0])
  const b = presentRun(fixturePins[1])
  assert.equal(a.kind, 'synth')
  assert.equal(a.symbol, b.symbol)
  assert.equal(a.asOf, b.asOf)
  assert.notEqual(a.runId, b.runId)
  assert.notDeepEqual(a.evidence, b.evidence)
  assert.notDeepEqual(a.report, b.report)
  assert.equal(presentRun({ ...fixturePins[0], rootSessionId: fixturePins[1].rootSessionId }).kind, 'unavailable')
})

test('native read exposes only allowlisted progress and does not claim a live report', () => {
  const result = presentRun(pin, frame)
  assert.equal(result.kind, 'native')
  assert.deepEqual(result.tasks, [{ id: 'task-1', revision: 2, title: 'Interpretation', status: 'in_progress' }])
  assert.deepEqual(result.report, { kind: 'unsupported' })
  assert.deepEqual(result.evidence, [])
  assert.doesNotMatch(JSON.stringify(result), /reserved|private-account/)
  const rawSubject = { ...frame, projection: { enabled: true, tasks: [{ ...frame.projection.tasks[0], subject: 'private note' }] } }
  assert.equal(presentRun(pin, rawSubject).tasks[0].title, '任务 1')
})

test('old generation, wrong root, absent/failed or malformed projections are not shown', () => {
  assert.equal(presentRun().kind, 'unavailable')
  assert.equal(presentRun(pin, { ...frame, selectionEpoch: 7 }).kind, 'unavailable')
  assert.equal(presentRun(pin, { ...frame, rootSessionId: 'other-root' }).kind, 'unavailable')
  assert.equal(presentRun(pin, { ...frame, projection: { enabled: false, tasks: [] } }).kind, 'unavailable')
  assert.equal(presentRun(pin, { ...frame, projection: { ...frame.projection, failure: 'failed' } }).kind, 'unavailable')
  assert.equal(presentRun(pin, { ...frame, projection: { ...frame.projection, tasks: [{}] } }).kind, 'unavailable')
  assert.equal(presentRun(fixturePins[0], frame).kind, 'unavailable')
})
