import assert from 'node:assert/strict'
import { test } from 'node:test'
import { composeTradingTeam, renderRoleAssignment } from './compose.mts'
import { tradingRoles, defaultAnalystIds } from './catalog.mts'

test('seven API-default analysts and eight downstream seats', () => {
  assert.equal(defaultAnalystIds.length,7)
  assert.equal(tradingRoles.length,15)
  const rows = composeTradingTeam(tradingRoles,defaultAnalystIds)[0].insert
  assert.equal(rows.length,16)
  const delegation = rows[0].config.plugins
  assert.equal(delegation.length,15)
  assert.ok(delegation.every(row => row.config.provider === 'spawn' && row.config.agentPreset &&
    row.config.maxDepth === 1 && !('allowedAgentPresets' in row.config)))
})

test('only selected analyst seats get DSH presets / tools; downstream seats remain', () => {
  const rows = composeTradingTeam(tradingRoles,['market_analyst'])[0].insert
  const names = rows[0].config.plugins.map(row => row.id)
  assert.equal(names.length,9)
  assert.ok(names.includes('ta_delegate_market_analyst'))
  assert.ok(names.includes('ta_delegate_risk_judge'))
  assert.ok(!names.includes('ta_delegate_news_analyst'))
  assert.ok(!rows.some(row => row.id === 'ta-social_media_analyst'))
  assert.throws(() => composeTradingTeam(tradingRoles,[]))
  assert.throws(() => composeTradingTeam(tradingRoles,['trader']))
})

test('standalone role task pins evidence and excludes unassigned input fields', () => {
  const role = tradingRoles.find(row => row.id === 'market_analyst')
  assert.ok(role)
  const digest = '1'.repeat(64)
  const result = renderRoleAssignment(role,digest,{trade_date:'2026-12-01',otherTeamDraft:'do not include'})
  assert.ok(result.includes(digest) && result.includes('market_analyst') && result.includes('market_report'))
  assert.ok(result.includes('2026-12-01') && result.includes('market_analyst.py'))
  assert.ok(!result.includes('otherTeamDraft') && !result.includes('do not include'))
  assert.throws(() => renderRoleAssignment(role,'unverified',{}))
})

test('projects flat or nested declared leaves and optional values without walking prototypes', () => {
  const role = {...tradingRoles[0], reads:['market_context.flow', 'focus_areas?', 'risk.secret'] }
  const inherited = Object.create({secret:'prototype secret'})
  const render = (state: Readonly<Record<string,unknown>>) => renderRoleAssignment(role,'a'.repeat(64),state)
  const output = render({market_context:{flow:'known inflow',ignored:'other-team draft'},focus_areas:['history'],risk:inherited})
  assert.match(output, /"market_context.flow":"known inflow"/)
  assert.match(output, /"focus_areas":\["history"\]/)
  assert.doesNotMatch(output, /other-team draft|prototype secret/)
  assert.match(render({'market_context.flow':'flat'}), /"market_context.flow":"flat"/)
  assert.throws(() => render({'market_context.flow':'flat',market_context:{flow:'nested'}}), /Ambiguous/)
  assert.throws(() => renderRoleAssignment({...role,reads:['market_context.__proto__.secret']},'a'.repeat(64),{}), /Unsafe/)
})
