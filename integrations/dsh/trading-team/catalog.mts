import { analystRoles } from './analysts.mts'
import { researchRoles } from './research.mts'
import { volumePriceRoles } from './volume-price.mts'
import { SMART_MONEY_ROLE } from './smart-money.mts'
import { TRADER_ROLE } from './trader.mts'
import { riskRoles } from './risk.mts'
import type { RoleSpec } from './contract.mts'

export const tradingRoles: readonly RoleSpec[] = [
  ...analystRoles, SMART_MONEY_ROLE, ...volumePriceRoles,
  ...researchRoles, TRADER_ROLE, ...riskRoles,
]

export const defaultAnalystIds = tradingRoles.filter(role => role.team === 'analyst').map(role => role.id)
