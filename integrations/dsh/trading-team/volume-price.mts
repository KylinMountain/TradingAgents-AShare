import type { RoleSpec } from './contract.mts'

export const volumePriceRoles = [
  {
    id: 'volume_price_analyst',
    team: 'analyst',
    phase: 'analysis',
    reads: [
      'company_of_interest', 'trade_date',
      'user_intent.focus_areas?', 'user_intent.specific_questions?',
      'data_pool.stock_data', 'data_pool.vpa_indicators',
    ],
    writes: ['volume_price_report', 'analyst_traces'],
    dataTools: [],
    inputConstraints: [
      'Use the analyst-specific short lens with a pinned evidence snapshot.',
      'The 14-day legacy label is not a filter; preserve actual source and derived coverage separately.',
      'For the legacy 20-bar baseline the derived evidence requires at least 25 usable OHLCV bars.',
      'Missing data or computed data marked failed means report a gap, not a provider retry or a favorable verdict.',
    ],
    sourceRefs: [
      'tradingagents/agents/analysts/volume_price_analyst.py:9-63',
      'tradingagents/graph/data_collector.py:73-188,313-360,381-418',
      'tradingagents/graph/setup.py:150-155,184-225',
    ],
  },
] as const satisfies readonly RoleSpec[]
