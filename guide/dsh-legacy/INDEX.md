# TradingAgents-AShare 旧运行图审计索引

基准是 [main@63b25eda](https://github.com/KylinMountain/TradingAgents-AShare/commit/63b25eda444377366ab6e4e265228454c51713f3)。以下是源码可达性，未运行线上任务或实际模型。TS 一列是迁移目标，不是宣布已迁移。

| 旧角色（默认 API 均接入） | 目标团队/归属 | 旧源详查 | TS 兼容重点 |
| --- | --- | --- | --- |
| Market Analyst | 证据 / 行情 | [01](01-analysts-and-data.md) | 窗口、指标及原始证据出处 |
| Social Media Analyst | 证据 / 舆情 | [01](01-analysts-and-data.md) | 实际使用新闻、涨停池和热榜，不能伪称帖文流 |
| News Analyst | 证据 / 新闻 | [01](01-analysts-and-data.md) | 标的新闻与全球新闻分开，记录时间截面 |
| Fundamentals Analyst | 证据 / 基本面 | [01](01-analysts-and-data.md) | 财报发布日期和样本日期不能混用 |
| Macro Analyst | 证据 / 宏观 | [01](01-analysts-and-data.md) | 标明历史与当下来源，不把实时榜单冒充历史 |
| Smart Money Analyst | 证据 / 资金 | [06](06-smart-money-analyst.md) | 资金分类与缺证标注 |
| Volume Price Analyst | 证据 / 量价 | [07](07-volume-price-analyst.md) | API 默认可达；独立 GraphSetup 默认未选 |
| Bull Researcher | 投研辩论 / 支持 | [02](02-investment-debate.md) | 首发与反驳是同一席，保留轮次对应的 claim |
| Bear Researcher | 投研辩论 / 反证 | [02](02-investment-debate.md) | 独立反证并引用对应反方前提 |
| Research Manager | 投研辩论 / 裁决 | [02](02-investment-debate.md) | 合并及保留未决项；区别于 Risk Judge |
| Trader | 研究方案 / 版本改写 | [03](03-trader-proposal.md) | 在当前研究域写方案，不连接执行/券商 |
| Aggressive Analyst | 风险三席 / 承险 | [04](04-risk-review.md) | 首席，仓位和订单字段不迁为可执行操作 |
| Conservative Analyst | 风险三席 / 反方 | [04](04-risk-review.md) | 条件、证伪和失效模式 |
| Neutral Analyst | 风险三席 / 中立 | [04](04-risk-review.md) | 同轮输入，保留未决分歧 |
| Risk Judge | 风控收口 / 裁决 | [04](04-risk-review.md) | Portfolio Manager 是事件显示名；有界打回方案版本，不产生订单 |

[00](00-entry-state-routing.md) 对照入口、实际状态和图的 fan-out/fan-in、流程时限与恢复。工具和 Done 节点不是 Agent；意图抽取、结构化提取、通知及反思不是这张默认执行图新增席位。调用者显式裁剪选席时未选 Analyst 不可达；短中周期和不同显示别名不构成新 Agent。

## 互审记录与移植门槛

核心五篇按环形交叉复核，补查了选席与周期、投资与风险轮次默认值、方案与实际执行的边界。随后补入默认可达的 Macro、Smart Money、Volume Price 源码盘点；不将附录视作已完成独立二次复核。这些文档不代表运行回放或模型成功。后续验收须分别证明：原生 DSH 真实注册与执行、独立团队上下文、版本化状态移交、无预算凭据时停止和报告契约；旧网站、API、调度器、数据库及券商不需要为原型切换。
