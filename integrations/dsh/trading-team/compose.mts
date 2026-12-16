import type { RoleSpec } from './contract.mts'

const presetId = (roleId: string) => 'ta-' + roleId
const delegateName = (roleId: string) => 'ta_delegate_' + roleId
export const coordinatorPreset = 'ta-coordinator'

/** Generate DSH Cordis bundle patch rows, not a task runner. Use an isolated offline profile.
 * Keep all TA business tools out of the deployment-wide scope.
 * Children's dataTools describe input provenance; they do not enable live tools.
 */
export function composeTradingTeam(roles: readonly RoleSpec[], selectedAnalysts: readonly string[]) {
  const byId = new Map(roles.map(role => [role.id, role]))
  if (roles.some(role => !/^[a-z][a-z0-9_]*$/.test(role.id) || role.id === 'coordinator') || byId.size !== roles.length)
    throw new Error('Invalid or duplicate TA role ID')
  const selected = new Set(selectedAnalysts)
  if (!selected.size || selected.size !== selectedAnalysts.length || selectedAnalysts.some(id => byId.get(id)?.team !== 'analyst'))
    throw new Error('Select one or more distinct known analyst IDs')
  const active = roles.filter(role => role.team !== 'analyst' || selected.has(role.id))
  const delegation = active.map(role => ({
    id: delegateName(role.id),
    name: '@deepseek-ai/dsh-tool-subagent',
    config: {provider:'spawn', toolName:delegateName(role.id), agentPreset:presetId(role.id), maxDepth:1,
      modelSelection:false, modelDiscovery:false},
  }))
  const rolesAsPresets = active.map(role => ({
    id: presetId(role.id), name: '@deepseek-ai/dsh-agent-preset',
    config: {id:presetId(role.id), plugins:[]},
  }))
  return [{
    insert: [
      {id:'ta-coordinator', name:'@deepseek-ai/dsh-agent-preset',
        config:{id:coordinatorPreset,plugins:delegation}},
      ...rolesAsPresets,
    ],
  }]
}

const invalidSegment = new Set(['__proto__', 'prototype', 'constructor'])

function readOwn(record: unknown, key: string): { value: unknown } | undefined {
  if (record === null || typeof record !== 'object' || Array.isArray(record)) return undefined
  const field = Object.getOwnPropertyDescriptor(record, key)
  if (!field) return undefined
  if (!Object.hasOwn(field, 'value')) throw new Error('Assignment inputs must be data properties')
  return { value: field.value }
}

function projectRoleInputs(role: RoleSpec, state: Readonly<Record<string, unknown>>) {
  const entries = new Map<string, unknown>()
  for (const declaration of role.reads) {
    const key = declaration.endsWith('?') ? declaration.slice(0, -1) : declaration
    const segments = key.split('.')
    if (segments.some(segment => !/^[a-zA-Z0-9_]+$/.test(segment) || invalidSegment.has(segment)))
      throw new Error('Unsafe role input path')
    const flat = readOwn(state, key)
    let nested = segments.length > 1 ? { value: state } as { value: unknown } | undefined : undefined
    for (const segment of segments) {
      if (!nested) break
      nested = readOwn(nested.value, segment)
    }
    if (flat && nested) throw new Error('Ambiguous flat and nested assignment input: ' + key)
    const field = flat ?? nested
    if (field) entries.set(key, field.value)
  }
  return Object.fromEntries(entries)
}

/** Prepare a standalone task. Projection is field-level, not an authorization boundary. */
export function renderRoleAssignment(
  role: RoleSpec, evidenceSha256: string, state: Readonly<Record<string, unknown>>,
): string {
  if (!/^[0-9a-f]{64}$/.test(evidenceSha256)) throw new Error('Expected pinned SHA-256')
  const allowedInputs = projectRoleInputs(role,state)
  return [
    `Role: ${role.id} (${role.team}/${role.phase})`,
    `Evidence SHA-256: ${evidenceSha256}`,
    `Read only assigned fields: ${role.reads.join(', ')}`,
    `Return only assigned fields: ${role.writes.join(', ')}`,
    ...role.inputConstraints,
    'Use only the supplied synthetic evidence. Do not perform external actions.',
    'Report missing evidence or interruption explicitly; do not claim completion.',
    `Legacy role definition (not market evidence): ${role.sourceRefs.join('; ')}`,
    `Assigned input JSON: ${JSON.stringify(allowedInputs)}`,
  ].join('\n')
}
