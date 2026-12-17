export type RunPin = Readonly<{
  runId: string
  rootSessionId: string
  /** Locally issued read generation, not a native Team projection revision. */
  selectionEpoch: number
}>

export type BoardFrame = Readonly<{
  rootSessionId: string
  selectionEpoch: number
  /** agentTeam from the already-authorized DSH session projection snapshot. */
  projection: unknown
}>

type TaskStatus = 'pending' | 'in_progress' | 'completed'
type TaskRow = Readonly<{ id: string; title: string; status: TaskStatus; revision: number }>
type Evidence = Readonly<{ id: string; summary: string }>
type Report = Readonly<{ kind: 'unsupported' } | { kind: 'synth'; summary: string }>

export type PanelRun = Readonly<{
  kind: 'unavailable' | 'synth' | 'native'
  runId: string | null
  symbol: string | null
  asOf: string | null
  sourceBadge: string
  tasks: readonly TaskRow[]
  evidence: readonly Evidence[]
  report: Report
}>

const fixtureBase = { symbol: 'SYNTH', asOf: '2026-01-05' } as const
export const fixturePins = [
  { runId: 'demo-baseline', rootSessionId: 'demo-root-baseline', selectionEpoch: 1 },
  { runId: 'demo-audit', rootSessionId: 'demo-root-audit', selectionEpoch: 1 },
] as const satisfies readonly RunPin[]

const fixtureContent = [
  {
    evidence: [{ id: 'baseline-count', summary: '合成计数高于基准，但样本仅有一期。' }],
    report: { kind: 'synth', summary: '可描述该期差值，不足以判断趋势。' },
  },
  {
    evidence: [{ id: 'audit-duplicates', summary: '合成复核提示可能重复计数，未取得更正样本。' }],
    report: { kind: 'synth', summary: '差值未通过独立校验，暂不做方向判断。' },
  },
] as const
const statuses = new Set(['pending', 'in_progress', 'completed'])
const taskTitles = new Set(['Interpretation', 'Challenge', 'Independent review'])
const safeId = /^[a-zA-Z0-9_-]{1,128}$/

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function boardRows(projection: unknown): readonly TaskRow[] | undefined {
  const board = record(projection)
  if (board?.enabled !== true || board.failure != null || !Array.isArray(board.tasks)) return undefined
  const tasks: TaskRow[] = []
  const seen = new Set<string>()
  for (const value of board.tasks) {
    const task = record(value)
    if (!task || typeof task.id !== 'string' || !/^task-[1-9][0-9]{0,15}$/.test(task.id)
      || seen.has(task.id) || typeof task.revision !== 'number'
      || !Number.isSafeInteger(task.revision) || task.revision < 0) return undefined
    if (task.status === 'deleted') continue
    if (typeof task.status !== 'string' || !statuses.has(task.status)) return undefined
    seen.add(task.id)
    // Free-form titles, descriptions, owners and artifact content are not
    // part of the panel contract. Only recognized static phase labels survive.
    const title = typeof task.subject === 'string' && taskTitles.has(task.subject)
      ? task.subject : '任务 ' + task.id.slice('task-'.length)
    tasks.push({ id: task.id, title, revision: task.revision, status: task.status as TaskStatus })
  }
  return tasks
}

function unavailable(runId: string | null): PanelRun {
  return {
    kind: 'unavailable', runId, symbol: null, asOf: null,
    sourceBadge: 'Live adapter unavailable', tasks: [], evidence: [],
    report: { kind: 'unsupported' },
  }
}

/** Pure read projection: callers scope access before calling. A changed pin
 * invalidates prior read generations; a stale frame is not a demo fallback.
 */
export function presentRun(pin?: RunPin, frame?: BoardFrame): PanelRun {
  if (!pin || !safeId.test(pin.runId) || !safeId.test(pin.rootSessionId)
    || !Number.isSafeInteger(pin.selectionEpoch) || pin.selectionEpoch < 0) return unavailable(null)
  const { runId } = pin
  if (frame) {
    if (frame.rootSessionId !== pin.rootSessionId || frame.selectionEpoch !== pin.selectionEpoch) return unavailable(runId)
    const tasks = boardRows(frame.projection)
    if (!tasks) return unavailable(runId)
    return {
      kind: 'native', runId, symbol: null, asOf: null,
      sourceBadge: 'DSH Team · Live report adapter unavailable', tasks, evidence: [],
      report: { kind: 'unsupported' },
    }
  }
  const fixtureIndex = fixturePins.findIndex(f => f.runId === runId && f.rootSessionId === pin.rootSessionId)
  if (fixtureIndex < 0) return unavailable(runId)
  const { evidence, report } = fixtureContent[fixtureIndex]
  return { kind: 'synth', runId, ...fixtureBase, sourceBadge: 'SYNTH', tasks: [], evidence, report }
}
