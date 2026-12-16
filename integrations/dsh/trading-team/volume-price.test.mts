import assert from 'node:assert/strict'
import { test } from 'node:test'
import { volumePriceRoles } from './volume-price.mts'

test('VPA has a distinct report and reads frozen K-line and derived evidence, not live tools', () => {
  const [role] = volumePriceRoles
  assert.equal(volumePriceRoles.length, 1)
  assert.equal(role.id, 'volume_price_analyst')
  assert.deepEqual(role.writes, ['volume_price_report', 'analyst_traces'])
  assert.ok(role.reads.includes('data_pool.stock_data'))
  assert.ok(role.reads.includes('data_pool.vpa_indicators'))
  assert.deepEqual(role.dataTools, [])
  assert.ok(role.inputConstraints.some(rule => rule.includes('14-day') && rule.includes('not a filter')))
  assert.ok(role.inputConstraints.some(rule => rule.includes('25 usable OHLCV bars')))
})
