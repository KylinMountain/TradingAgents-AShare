import { spawn } from 'node:child_process'
import { isAbsolute } from 'node:path'

export const name = 'ta-offline-research'
export const inject = ['tools']

const string = { type: 'string' }
const object = (properties) => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) })
const roles = {
  evidence_analyst: 'interpretation', evidence_editor: 'interpretation',
  counter_analyst: 'challenge', risk_reviewer: 'challenge',
}
const resultSchema = (supervisor) => object({
  text: string, evidence_ids: { type: 'array', items: string },
  ...(supervisor ? { conflict: string, resolution: string } : {}),
})
const base = { run_id: string }
const write = { ...base, evidence_sha256: string }
function valid(schema, value) {
  if (schema.enum && !schema.enum.includes(value)) return false
  if (schema.type === 'string') return typeof value === 'string'
  if (schema.type === 'array') return Array.isArray(value) && value.every(x => valid(schema.items, x))
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === schema.required.length
    && schema.required.every(k => Object.hasOwn(value,k) && valid(schema.properties[k], value[k]))
}

function run(config, request, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('TA research cancelled'))
    const child = spawn(config.python, ['-m', 'tradingagents.dsh_research', '--evidence', config.evidence, '--db', config.db], {
      cwd: config.project, env: { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8' }, signal, stdio: ['pipe', 'pipe', 'ignore'],
    })
    let stdout = '', failure
    const timer = setTimeout(() => { failure = new Error('TA research timed out'); child.kill('SIGKILL') }, 10_000)
    child.once('error', e => { failure ??= e })
    child.stdin.on('error', e => { failure ??= e })
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      if (failure) return
      stdout += chunk
      if (stdout.length > 1_048_576) {
        failure = new Error('TA research response exceeded limit')
        child.kill('SIGKILL')
      }
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      if (failure || code !== 0) return reject(failure ?? new Error('TA research rejected the request; check status or local diagnostics'))
      try {
        const result = JSON.parse(stdout)
        if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Expected object')
        resolve(result)
      } catch { reject(new Error('TA research returned an invalid response')) }
    })
    child.stdin.end(JSON.stringify(request))
  })
}

export function apply(ctx, config) {
  for (const key of ['project', 'python', 'evidence', 'db'])
    if (typeof config?.[key] !== 'string' || !isAbsolute(config[key])) throw new Error('TA offline research requires absolute ' + key)
  config = { ...config }
  function register(suffix, description, properties, request) {
    const parameters = object(properties)
    ctx.tools.register({
      name: 'ta_' + suffix, description, parameters,
      output: { schema: { type: 'object', additionalProperties: true }, render: (_, value) => [{ type: 'text', text: JSON.stringify(value) }] },
      async execute(args, exec) {
        if (!valid(parameters, args)) throw new Error('Invalid TA research arguments')
        const input = request(args)
        if (Buffer.byteLength(JSON.stringify(input)) > 8_192) throw new Error('TA research request exceeded 8 KiB')
        return run(config, input, exec?.signal)
      },
    })
  }
  register('evidence_status', 'Read synthetic evidence and recorded stages. Coordinator only: give each delegated role only the pinned evidence and its own assignment.', base,
    args => ({ ...args, op: 'status' }))
  register('record_role', 'Record one returned interpretation or challenge role, preserving evidence identity.', {
    ...write, role: { type: 'string', enum: Object.keys(roles) }, result: resultSchema(false),
  }, args => ({ ...args, op: 'record_role', team_id: roles[args.role] }))
  register('finalize', 'Record supervisor synthesis with an explicit conflict and its resolution.', {
    ...write, result: resultSchema(true),
  }, args => ({ ...args, op: 'record_role', role: 'supervisor', team_id: 'management' }))
}
