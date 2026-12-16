import assert from 'node:assert/strict'

const readOnly = ['team_task_get', 'team_task_list']
const publicFields = new Set([
  'id', 'revision', 'subject', 'description', 'status', 'ownerId', 'ownerName',
  'blockedBy', 'writeScopes', 'ready', 'writeScopeWarnings',
])

export function assertNoPrivateDrafts(value, drafts) {
  const serialized = JSON.stringify(value)
  for (const draft of drafts) for (const field of ['canary', 'claim', 'counterexample']) {
    assert.ok(typeof draft[field] === 'string' && draft[field].length > 0, 'invalid fixture draft')
    assert.ok(!serialized.includes(draft[field]), 'private synthetic draft field appeared outside its seat: ' + field)
  }
}

/** Check the actual model-bound messages, not just the input builder's arguments. */
export function assertInitialRoleEvidence(request, evidence, digest, own, peer) {
  const candidates = []
  for (const message of request.messages) {
    const blocks = typeof message.content === 'string' ? [message.content] : message.content
    for (const block of Array.isArray(blocks) ? blocks : []) {
      const text = typeof block === 'string' ? block : block.type === 'text' ? block.text : undefined
      if (typeof text !== 'string') continue
      let envelope
      try { envelope = JSON.parse(text) } catch { continue }
      if (envelope && typeof envelope === 'object' && Object.hasOwn(envelope, 'evidence')) candidates.push(envelope)
    }
  }
  assert.equal(candidates.length, 1, 'expected one model-bound evidence envelope')
  assert.deepEqual(candidates[0], { evidence, digest, role: own.role, privateMarker: own.canary })
  assertNoPrivateDrafts(request.messages, [peer])
}

export function assertReadOnlySeat(ctx, seat, request) {
  assert.deepEqual(ctx.tools.getAll(seat).map(tool => tool.name).sort(), readOnly)
  assert.deepEqual(request.tools.map(tool => tool.name).sort(), readOnly)
}

/** Check native view fields as well as the expected shared subject/description.
 * No artifact is supposed to travel through this shared board.
 */
export function assertPublicBoard(tasks, digest, drafts) {
  assert.deepEqual(tasks.map(task => task.subject).sort(), ['Challenge', 'Independent review', 'Interpretation'])
  for (const task of tasks) {
    assert.ok(Object.keys(task).every(key => publicFields.has(key)), 'unexpected native board field')
    assert.equal(task.description, 'SYNTH metadata ' + digest)
    assert.deepEqual(task.writeScopes, [])
    assert.deepEqual(task.writeScopeWarnings, [])
  }
  assertNoPrivateDrafts(tasks, drafts)
}
