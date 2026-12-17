export const MAX_PACKET_BYTES=48_000
export type Snapshot={symbol:string;asOf:string;version:string;importedAt:string;source:'operator'|'import';coverage:Record<string,'available'|'missing'>;hasChart:boolean}
export type DataView={configured:boolean;sourceConfigured:boolean;latest:Snapshot|null;snapshots:readonly Snapshot[];lastAttempt:null|{at:string;status:string;code?:string};schedule:{enabled:false;status:'disabled'|'unavailable';time:string;timezone:'Asia/Shanghai';days:'trading-days'}}
export type DataAction={action:'sync'}|{action:'import';packet:unknown}|{action:'schedule';time:string;timezone:'Asia/Shanghai';days:'trading-days';enabled:false}
const messages:Record<string,string>={DATA_NOT_CONFIGURED:'宿主未配置数据存储。',SOURCE_NOT_CONFIGURED:'宿主未配置可同步的本地源。',INVALID_PACKET:'快照未通过校验，请检查授权 JSON 格式。',SOURCE_UNAVAILABLE:'配置的本地源无法读取。',SCHEDULE_UNAVAILABLE:'宿主没有采集服务，无法启用定时采集。',INVALID_INPUT:'提交内容无效。',DATA_UNAVAILABLE:'暂无法读取宿主数据目录。',OWNER_REQUIRED:'当前会话无权访问数据管理。',UNAUTHORIZED:'当前会话无权访问数据管理。'}
export class DataRefusal extends Error {constructor(code:string){super(messages[code]??'宿主未确认这次操作。')}}
const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const str=(v:unknown):v is string=>typeof v==='string'
const statuses=['saved','unchanged','failed','queued','running']
export function parseDataView(raw:unknown):DataView {
  const v=obj(raw), schedule=obj(v?.schedule)
  if(!v||v.ok!==true||typeof v.configured!=='boolean'||typeof v.sourceConfigured!=='boolean'||
    schedule?.enabled!==false||!str(schedule.time)||!/^\d{2}:\d{2}$/.test(schedule.time)||
    schedule.timezone!=='Asia/Shanghai'||schedule.days!=='trading-days'||(schedule.status!=='disabled'&&schedule.status!=='unavailable'))throw new Error('宿主返回了无法核实的数据状态。')
  function snapshot(rawSnapshot:unknown):Snapshot|null {
    const s=obj(rawSnapshot), coverage=obj(s?.coverage)
    if(!s||!str(s.symbol)||!str(s.asOf)||!str(s.version)||!str(s.importedAt)||!Number.isFinite(Date.parse(s.importedAt))||(s.source!=='operator'&&s.source!=='import')||typeof s.hasChart!=='boolean'||!coverage)return null
    return {symbol:s.symbol,asOf:s.asOf,version:s.version,importedAt:s.importedAt,source:s.source,coverage:Object.fromEntries(Object.entries(coverage).filter((row):row is [string,'available'|'missing']=>row[1]==='available'||row[1]==='missing')),hasChart:s.hasChart}
  }
  const latest=snapshot(v.latest)
  if(v.latest!==null&&!latest)throw new Error('宿主返回了无法核实的快照。')
  const a=obj(v.lastAttempt)
  const lastAttempt=a&&str(a.at)&&Number.isFinite(Date.parse(a.at))&&str(a.status)&&statuses.includes(a.status)?{at:a.at,status:a.status,code:str(a.code)?a.code:undefined}:null
  return {configured:v.configured,sourceConfigured:v.sourceConfigured,latest,snapshots:Array.isArray(v.snapshots)?v.snapshots.flatMap(item=>snapshot(item)??[]):[],lastAttempt,schedule:{enabled:false,status:schedule.status,time:schedule.time,timezone:schedule.timezone,days:schedule.days}}
}
export function createDataClient(request:typeof fetch=(url,options)=>fetch(url,options)){
  async function call(action?:DataAction) {
    const response=await request('/api/tradingagents/data',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12_000),...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:{})})
    const raw=obj(await response.json())
    if(raw?.ok===false)throw new DataRefusal(str(raw.code)?raw.code:'')
    if(!response.ok)throw new Error('宿主未确认这次操作。')
    return parseDataView(raw)
  }
  return {read:()=>call(),act:(input:DataAction)=>call(input)}
}

const coreCoverage = new Map([
  ['market',['market','market_analyst','daily']],
  ['fundamentals',['fundamentals','fundamentals_analyst','financials']],
  ['news',['news','news_analyst']],
  ['smart_money',['smart_money','smart_money_analyst','fund_flow','capital_flow']],
])
type CoverageState='available'|'missing'|'undeclared'
export function coverageRows(latest:Snapshot|null|undefined):readonly [string,CoverageState][] {
  const declared=new Map(Object.entries(latest?.coverage??{}))
  const rows:[string,CoverageState][]=[]
  for(const [key,aliases] of coreCoverage){
    const values=aliases.flatMap(alias=>{const value=declared.get(alias);declared.delete(alias);return value?[value]:[]})
    const value=values[0]??(key==='market'&&latest?.hasChart?'available':'undeclared')
    rows.push([key,value])
  }
  return [...rows,...declared]
}
