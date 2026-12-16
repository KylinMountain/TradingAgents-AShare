# 04 · 风险辩论三席与风险裁决

源码基线：`63b25eda444377366ab6e4e265228454c51713f3`（以下导航路径相对此提交；不是新插件行为）。风险组有三席与一位裁决角色，四个节点均接入，不是仅有提示词的休眠角色。“Portfolio Manager”是风险裁决流式事件中的名称；英文 research manager 提示词也用 portfolio manager 称谓，但两者是不同节点，不增加额外角色。Trader 是风险组上游和打回接收方。

| 节点 | 源码定位 | 输入重点和产物 |
|---|---|---|
| Aggressive Analyst | `tradingagents/agents/risk_mgmt/aggressive_debator.py:14–91` | 首席，评估上行/承险论证；读保守和中立最新发言，写自己的历史和最新发言。 |
| Conservative Analyst | `tradingagents/agents/risk_mgmt/conservative_debator.py:14–95` | 审视下行、损失与前提；读激进和中立最新发言，写自己的历史和最新发言。 |
| Neutral Analyst | `tradingagents/agents/risk_mgmt/neutral_debator.py:14–95` | 比较两边假设、保留条件；读激进和保守最新发言，写自己的历史和最新发言。 |
| Risk Judge / Portfolio Manager | `tradingagents/agents/managers/risk_manager.py:15–114` | 读完整历史、claims、未决 IDs、轮次摘要、Trader 方案、risk context、最多两条历史 memory；输出裁决和反馈。 |

## 真实执行、输入与持久化

- `tradingagents/graph/setup.py:167–175,194–198,244–277`：三席用 quick LLM，裁决用 deep LLM。Research Manager → Trader → Aggressive → Conservative → Neutral，继续按三席循环。每次席位回复计一次发言，三次为一圈；`conditional_logic.py:82–102` 在 `count >= 3 * max_risk_discuss_rounds` 转裁决，默认 1 圈（`trading_graph.py:124`）。风险发言以 `count // 3 + 1` 标圈，裁决用 `round_num=-1`。无基于观点一致度的提前终止。
- 三席共同读取 Trader 的 `trader_investment_plan` 和四个上游分析报告 `market_report`、`sentiment_report`、`news_report`、`fundamentals_report`，POV 通过各自提示词传入。不调用独立行情、交易工具或 memory。裁决将四份报告拼成 memory 检索键（`risk_manager.py:29–47`）；其风险/用户上下文来自 `build_agent_context_view(state, "risk")`，不等同于直接把四份报告全文再次插入裁决 prompt。
- `propagation.py:81–92` 初始化辩论和 feedback。三席流式 LLM 文本与 `RISK_STATE` 后缀经 `agents/utils/debate_utils.py:159–269` 写 `history`、各席 history/latest、`latest_speaker`、`count`，并维护 `RISK-n` claim、最多三段自由文本 evidence、responded/resolved/unresolved、open/focus IDs、摘要和目标；已知 ID 才能修改，legacy 不核验证据原始来源。标签缺失或 JSON 解不出会退成空 payload，正文仍追加、计数仍增加，不能当作已核验；无 next focus 时从集合取未解决/未关闭项，顺序不保证稳定。
- 裁决解析 `RISK_JUDGE`，结构化 `pass|revise|reject`、hard/soft constraints、execution preconditions、de-risk triggers 和原因；缺标记/未知 verdict 按 reject 并附解析失败说明（`debate_utils.py:36–64`）。这不等于所有错误都能处理：未见节点级流式错误恢复，且合法 JSON 的错误字段类型不一定能被正确解析。原状态将清理后裁决正文写到 `judge_decision` 与 `final_trade_decision`；同名字段不是券商操作收据。
- `revise` 先累加 retry_count，再在 `retry_count <= max_retries` 时回 Trader；默认最多一次重写，加首次共两轮方案。Trader 用反馈改写方案并重置辩论状态（`tradingagents/agents/trader/trader.py:69–83`），保留 retry 元数据；pass、reject 或重试耗尽结束，不把耗尽当 pass。legacy 的 reset 不是审计保留机制；新插件应以方案版本保存旧发言和裁决。

## TS 原生 DSH 移植合同（目标，非已实现）

1. 风险组拿冻结证据/上游报告引用与版本化研究方案，保留三席发言次序和独立输出；同组轮次允许看已有组内发言，不能与另一业务团队的独立初稿策略混淆。裁决在三席完成且输入版本一致之后才运行。
2. DSH 承担每个角色的实际会话和执行。业务 TS 控制合法转移与预算，按 run/plan revision/seat/round 记录结构化收据，避免重复写；引用必须落到冻结证据 ID 或明确标记缺证，不复制自由文本引用或 confidence 默认值作为真值。聚焦候选排序可重放；只读收据不补造缺失发言。
3. 输出保存各席原观点、反证、约束、未决 claim 与裁决原因。裁决严格校验 schema，失败/超时显式阻断而非升格；有界打回版本与上一版绑定。这里的 verdict 只针对研究方案质量与证据完整性，不给买卖、仓位、下单或账户动作，也不把旧的 `final_trade_decision` 当对外输出。
