import { createHash } from 'node:crypto'
import { defaultAnalystIds } from './catalog.mts'
import { nextResearchRole } from './research.mts'
import { nextRiskRole, riskJudgeId, riskOutcome } from './risk.mts'
import { validateResearchProposal, type ResearchProposal } from './trader.mts'

export type EvidenceItem = Readonly<{ id: string; summary: string }>
export type EvidenceRequest = Readonly<{ ownerId: string; runId: string; symbol: string; asOf: string }>
export type EvidencePort = Readonly<{
  /** Must authorize as owner and return publication-safe summaries, never session credentials. */
  read(request: EvidenceRequest): Promise<Readonly<{ version: string; items: readonly EvidenceItem[] }>>
}>
export type RunInput = Readonly<{ runId: string; symbol: string; asOf: string; selected?: readonly string[] }>
type Stage = 'analyst' | 'research' | 'trader' | 'risk'
type Status = 'in_progress' | 'revision_required' | 'approved_for_research' | 'revision_exhausted' | 'rejected'

export type Assignment = Readonly<{
  runId: string; evidenceVersion: string; role: string; stage: Stage; slot: number; revision: number; key: string
}>
type ReportText = Readonly<{ text: string; evidenceIds: readonly string[]; limitations?: readonly string[] }>
type Report = ReportText & Readonly<{ kind: 'report' }>
type Judgment = ReportText & Readonly<{ kind: 'judgment'; verdict: 'pass' | 'revise' | 'reject' }>
type Product = Report | Judgment | Readonly<{ kind: 'proposal'; proposal: ResearchProposal }>
type Receipt = Readonly<{ assignment: Assignment; product: Product }>
export type RunProducts = Readonly<EvidenceRequest & {
  evidenceVersion: string; evidence: readonly EvidenceItem[]; selected: readonly string[]; receipts: readonly Receipt[]
}>
export type RunView = Readonly<{
  runId:string; symbol:string; asOf:string; evidenceVersion:string; evidence:readonly EvidenceItem[];
  status:Status; stage:Stage | 'complete'; pendingRoles:readonly string[];
  reports: Readonly<{kind:'not_published'} | {kind:'published'; judgment:Judgment; researchPlan:Report}>
}>

const ID = /^[A-Za-z0-9_-]{1,128}$/
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= max
const obj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const exact = (v: Record<string, unknown>, keys: readonly string[]) =>
  Reflect.ownKeys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k))

export async function openRun(ownerId: string, input: RunInput, port?: EvidencePort): Promise<RunProducts> {
  if (!port) throw new Error('Authorized evidence adapter unavailable')
  if (!text(ownerId, 128) || !text(input.runId, 128) || !ID.test(input.runId)
    || !text(input.symbol, 32) || !/^[A-Za-z0-9._-]+$/.test(input.symbol)
    || !/^\d{4}-\d{2}-\d{2}$/.test(input.asOf)
    || !Number.isFinite(Date.parse(input.asOf)) || new Date(input.asOf).toISOString().slice(0, 10) !== input.asOf) {
    throw new Error('Invalid authorized run identity')
  }
  const selected = [...(input.selected ?? defaultAnalystIds)]
  if (![4,7].includes(selected.length) || new Set(selected).size !== selected.length
    || selected.some(role => !defaultAnalystIds.includes(role))) throw new Error('Select four or seven distinct enabled analysts')
  const request = Object.freeze({ ownerId, runId: input.runId, symbol: input.symbol, asOf: input.asOf })
  const source = await port.read(request)
  if (!obj(source) || !text(source.version, 128) || !Array.isArray(source.items) ||
    !source.items.length || source.items.length > 64) throw new Error('Missing authorized frozen evidence')
  const seen = new Set<string>()
  const evidence = Object.freeze(source.items.map(item => {
    if (!obj(item) || !exact(item, ['id', 'summary']) || !text(item.id, 128) || !ID.test(item.id)
      || !text(item.summary, 4096) || seen.has(item.id)) throw new Error('Invalid evidence item')
    seen.add(item.id)
    return Object.freeze({id:item.id, summary:item.summary})
  }))
  const evidenceVersion = createHash('sha256').update(JSON.stringify([input.symbol, input.asOf, source.version, evidence])).digest('hex')
  return Object.freeze({ ...request, evidenceVersion, evidence, selected: Object.freeze(selected), receipts: Object.freeze([]) })
}

function assignment(run: RunProducts, role: string, stage: Stage, slot: number, revision: number): Assignment {
  return Object.freeze({runId:run.runId,evidenceVersion:run.evidenceVersion,role,stage,slot,revision,key:`${stage}:${revision}:${slot}:${role}`})
}

function derive(run: RunProducts): { status: Status; pending: readonly Assignment[]; stage: RunView['stage'] } {
  const waiting = (stage:Stage, pending:readonly Assignment[], status:Status='in_progress') => ({stage,pending,status})
  const get = (stage:Stage, revision=1) => run.receipts.filter(r => r.assignment.stage === stage && r.assignment.revision === revision)
  const analysts = new Set(get('analyst').map(r => r.assignment.role))
  if (analysts.size !== run.selected.length) return waiting('analyst',
    run.selected.map((role,i) => assignment(run,role,'analyst',i,1)).filter(a => !analysts.has(a.role)))
  const research = get('research')
  const last = research.at(-1)?.assignment.role
  if (last !== 'research_manager') {
    const role = nextResearchRole({count:research.length,currentSpeaker:!last ? '' : last === 'bull_researcher' ? 'Bull' : 'Bear'})
    if (!role) throw new Error('Research manager receipt missing')
    return waiting('research',[assignment(run,role,'research',research.length,1)])
  }
  for (const revision of [1,2]) {
    if (!get('trader',revision).length) return waiting('trader',[assignment(run,'trader','trader',0,revision)],revision===2?'revision_required':'in_progress')
    const risk = get('risk',revision)
    const judgment = risk.at(-1)?.product
    if (judgment?.kind === 'judgment') {
      const outcome = riskOutcome(judgment.verdict,revision)
      if (outcome.status === 'revision_required') continue
      return {stage:'complete',pending:[],status:outcome.status}
    }
    const role = nextRiskRole(risk.map(r => r.assignment.role))
    return waiting('risk',[assignment(run,role,'risk',risk.length,revision)])
  }
  throw new Error('Invalid proposal lifecycle')
}

export function nextAssignments(run: RunProducts): readonly Assignment[] {
  return derive(run).pending
}

function normalize(run: RunProducts, a: Assignment, product: unknown): Product {
  if (!obj(product)) throw new Error('Missing role product')
  const allowedIds = run.evidence.map(item => item.id)
  if (a.role === 'trader') {
    if (!exact(product,['kind','proposal']) || product.kind !== 'proposal') throw new Error('Expected typed Trader proposal')
    return Object.freeze({kind:'proposal',proposal:validateResearchProposal(product.proposal,{
      runId:run.runId,evidenceVersion:run.evidenceVersion,revision:a.revision,symbol:run.symbol,evidenceIds:allowedIds,
    })})
  }
  const judge = a.role === riskJudgeId
  const keys = judge ? ['kind','text','evidenceIds','verdict'] : ['kind','text','evidenceIds']
  const hasLimitations = Object.hasOwn(product,'limitations')
  if(hasLimitations) keys.push('limitations')
  if (!exact(product,keys)
    || product.kind !== (judge ? 'judgment' : 'report')
    || !text(product.text,4096) || !Array.isArray(product.evidenceIds) || product.evidenceIds.length < 1 || product.evidenceIds.length > 16
    || new Set(product.evidenceIds).size !== product.evidenceIds.length
    || !product.evidenceIds.every(id => allowedIds.includes(id))) throw new Error('Invalid role product or evidence references')
  let limitations: readonly string[] | undefined
  if(hasLimitations){
    const proposed=product.limitations
    if(!Array.isArray(proposed)||proposed.length>3||!proposed.every(item=>text(item,256)))
      throw new Error('Invalid role limitations')
    limitations=Object.freeze([...proposed])
  }
  const report = {text:product.text,evidenceIds:Object.freeze([...product.evidenceIds]),...(limitations===undefined?{}:{limitations})}
  if (!judge) return Object.freeze({kind:'report',...report})
  const {verdict} = product
  if (verdict !== 'pass' && verdict !== 'revise' && verdict !== 'reject') throw new Error('Invalid risk verdict')
  return Object.freeze({kind:'judgment',verdict,...report})
}

/** Host passes the assignment associated with the admitted DSH activation,
 * never an identity supplied by the model. Pure; accepted products are immutable.
 */
export function acceptProduct(run: RunProducts, requested: Assignment, product: unknown): RunProducts {
  const existing = run.receipts.find(r => r.assignment.key === requested.key)
  const a = existing?.assignment ?? nextAssignments(run).find(next => next.key === requested.key)
  if (!a || a.runId !== requested.runId || a.evidenceVersion !== requested.evidenceVersion
    || a.role !== requested.role || a.stage !== requested.stage || a.slot !== requested.slot || a.revision !== requested.revision) {
    throw new Error('Unexpected DSH assignment for current run')
  }
  const validated = normalize(run,a,product)
  if (existing) {
    if (JSON.stringify(existing.product) !== JSON.stringify(validated)) throw new Error('Conflicting role product replay')
    return run
  }
  return Object.freeze({...run,receipts:Object.freeze([...run.receipts,Object.freeze({assignment:a,product:validated})])})
}

export function readRunProducts(authorizedOwnerId: string, runId: string, run: RunProducts): RunView {
  if (authorizedOwnerId !== run.ownerId || runId !== run.runId) throw new Error('Run unavailable')
  const hint = derive(run)
  let reports:RunView['reports'] = {kind:'not_published'}
  if (hint.status === 'approved_for_research') {
    const judgment = run.receipts.at(-1)?.product
    const researchPlan = run.receipts.find(r => r.assignment.role === 'research_manager')?.product
    if (judgment?.kind !== 'judgment' || researchPlan?.kind !== 'report') throw new Error('Final report receipts missing')
    reports = {kind:'published',judgment,researchPlan}
  }
  const {symbol,asOf,evidenceVersion,evidence} = run
  return {runId,symbol,asOf,evidenceVersion,evidence,status:hint.status,stage:hint.stage,pendingRoles:hint.pending.map(a=>a.role),reports}
}
