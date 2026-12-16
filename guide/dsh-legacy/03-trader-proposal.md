# 03 · Trader：研究提案，不是交易执行

旧线源码冻结于 `63b25eda444377366ab6e4e265228454c51713f3`，下文路径/行号均以该提交为准。结论来自代码审阅；没有调用真实模型、行情商、券商，也没有执行或修改旧线。

## 真实入口与职责

- `tradingagents/graph/setup.py:157–175,190–198,244–278`：Research Manager 用深度模型产出 `investment_plan` 后，走 **Research Manager → Trader → Aggressive Analyst**。工厂给 Trader 注入 quick-thinking LLM 和独立 trader memory；Trader 是固定图节点，不是用户可直接调用的 broker tool。Risk Judge 的条件边可能把流程送回 Trader。
- `tradingagents/agents/trader/trader.py:15–58`：构造一条 system prompt 和一条 user prompt。可见内容包括标的、研究经理的判断、上一版 Trader 提案、标的/市场/用户约束摘要、风控反馈和经验文本。market、sentiment、news、fundamentals 四份原始报告在此节点用于检索记忆；并未在这个 user 模板逐份直接插入。不能把 Macro/资金/量价分析视作 Trader 直接读取的字段；它们可随研究经理方案间接到达。
- `tradingagents/agents/utils/context_utils.py:190–233`：Trader 获完整度更高的用户摘要，可能含可用资金、当前持仓、成本、最大容忍亏损、约束和附注。该状态是建议上下文，不是登录授权、账户 ID、余额查询或券商会话。旧代码给模型的用户数据不应直接复用为新 MVP 的必填字段。
- `tradingagents/agents/trader/trader.py:26–38`；`tradingagents/agents/utils/memory.py:15–25,57–92`；`tradingagents/graph/trading_graph.py:105–113`：记忆使用每个图实例的 trader memory，用四类报告拼接做 BM25，最多取 2 条 recommendation；无数据时回退 “No past memories found.”。不是 embedding、行情端点或模型工具。Trader 不写记忆；独立反思方法可把提案及后验回报写回该记忆（`tradingagents/graph/reflection.py:65–73`），不等同于正常 Trader 调用必写。
- `tradingagents/agents/trader/trader.py:60–85`：每次节点调用只发起一个 `llm.astream(messages)`，没有 `bind_tools`、`ToolNode`、订单 API 或成交回执。流式事件标签为 Trader / `trader_investment_plan`；完成才写 `messages=[AIMessage(...)]`、`trader_investment_plan`、`sender`。模型输出在旧节点只是字符串，没有强制机读 schema、交易方向校验或约束满足验证。

## 提案、风控裁决、最终报告分开

| 工件 | 作者与含义 | 旧路径 |
|---|---|---|
| `investment_plan` | Research Manager 对投资辩论的研究总结 | `setup.py:164–166,244`，`graph/trading_graph.py:359` |
| `trader_investment_plan` | Trader 的建议文本；风控三席接到的是这份提案 | `trader.py:69–83`，`agents/risk_mgmt/{aggressive,conservative,neutral}_debator.py:33` |
| `final_trade_decision` | Risk Judge/Portfolio Manager 的裁决文本，**不是** Trader 写入，也不是执行许可 | `agents/managers/risk_manager.py:20–27,62–75,98–114` |

旧中英文模板语义不完全一致：中文要求锚定研究经理方向，只有 Risk Judge 要求 revise 才可调整，并要求仓位/入场/止损等；英文要求具体 Buy/Sell/Hold 和不同持仓情境处理（`prompts/zh.py:328–329`；`prompts/en.py:225–226`）。这是 prompt 指令，不是代码执行，也不代表两种语言都硬验方向。机读 `VERDICT` 与中文“执行投资方案”、英文 `FINAL TRANSACTION PROPOSAL` 都在文本域内。

证据落点：API 把三份工件分别投影（`api/main.py:1183–1185,1992–2005`）；单周期用 **final** 文本抽取标签（`api/main.py:2243`；`graph/signal_processing.py:18–46`，规则未识别可能多一次 quick LLM，空文本回 HOLD）。持久化提案/裁决为不同字段，但旧报告的目标价和止损价可从 Trader 提案回退提取（`api/services/report_service.py:201–250,426–427`）。旧 debug 日志另用 `trader_investment_decision` 键（`graph/trading_graph.py:438,453–455`），别误当 API 字段或成交状态。UI 的阶段流式事件也是进度，不是成交/审计证据（`api/main.py:1469–1494`）。

## 预算、修订及失败

- 初始 retry=0、max_retries=1（`graph/propagation.py:81–101`）。风控每个 verdict=revise 才递增 retry，并置 revision_required；条件边在递增后的 retry ≤ max 时再调 Trader（`risk_manager.py:98–114`；`graph/conditional_logic.py:94–102`）。正常默认最多 2 次 Trader 调用（初稿+1 重写），不是固定两次。因最后的 revise 仍可在预算耗尽时到 END，**图终止/字段已写不代表通过**；原实现也没有在重调 Trader 时清空现存 final 文本，消费流式状态不可把它当当前修订已通过。
- 重写收到上一版提案与 reason/hard/soft/preconditions/de-risk feedback，Trader 才清 revision_required 并重置风险辩论状态；旧的 retry_count 和 verdict 保留到新裁决（`trader.py:19–24,36–55,69–83`；`agents/utils/debate_utils.py:112–132`）。每个风险轮次是 Aggressive → Conservative → Neutral，累计单人发言达到 `3 * max_risk_discuss_rounds` 才到 Judge（`conditional_logic.py:82–92`；`setup.py:245–269`）。默认风险轮次为 1，可配置（`default_config.py:23`）；不等于供应商计费/超时上限。
- Trader 没有本角色内异常捕获、补偿、重试或空结果校验。部分 token 可先显示；流失败时不应视作已完成；单周期 API 外层标记 job/report failed（`trader.py:60–83`；`api/main.py:2332–2349`）。Risk Judge 对缺/无效 RISK_JUDGE 块将 verdict 设 reject，并可能保留原文且追加解析说明（`agents/utils/debate_utils.py:36–70`）；下游字符串抽取可能仍遇到方向词，不能反过来证明通过或授权。
- 席间对照：投资辩论是 Bull 先发，Bull/Bear 各次发言共同递增 count，`2 * max_debate_rounds` 是发言上限，不是 2 倍完整轮次；上限先于换人，应用 `DEFAULT_CONFIG` 的默认是 2（两对发言），只有未提供该配置时 graph/ConditionalLogic 缺省为 1（一对）；配置为 0 也会先运行一次 Bull，再到经理（`default_config.py:22`；`graph/trading_graph.py:122–125`；`graph/setup.py:221–243`；`graph/conditional_logic.py:71–80`；`agents/researchers/{bull,bear}_researcher.py:59–97`）。这里的旧图不是两队盲写；不能用它为新 DSH 的队间独立性背书。

## TypeScript / DSH 落地约束

保留角色与编排语义，不复制旧模板里的可执行措辞。Trader 映射为 `ResearchProposal`，按版本引用冻结 evidence IDs 和已审结的 research artifact；字段可为建议/相反证据/假设/成立与失效条件/不确定性。独立 `RiskReview` 引用对应 proposal 版本，给出 `accept_for_research | revise | reject | inconclusive` 与理由。样本缺证时允许 `inconclusive`，不把旧 HOLD 闸门复制过来。修订耗尽、超时、无效结构/证据或部分流失败应产生可查的试验状态，而不是自动通过或沿用上一次裁决。

角色不挂 broker、订单、交易账户、转账、命令执行或任意出站网权；模型返回的 BUY/SELL、金额、JSON 内伪工具请求一律只作资料或拒绝，不能路由成动作。引擎只消费验证过的结构与引用；模型出口和商业账户授权彼此独立。默认只用合成/脱敏旧件，不将旧用户资金、持仓、token、站库迁入，不调用旧站写 API，不承诺模型成本覆盖。

验收应观察：(1) 提案从未生成 final/订单字段；(2) 风控读到对应的提案版本，旧裁决不得用于新版本；(3) “ revise、断流、空结构、未知证据、修订耗尽”分别能复核；(4) 混入 BUY/SELL/金额的内容仍不执行；(5) 无 broker/交易工具注册，不写旧 API 或数据库。Fixture 证明编排，原生 DSH 工具调用证明接线；有额外授权且可确定成本后，另验真实模型多角色和权限，不用 mock 代替。
