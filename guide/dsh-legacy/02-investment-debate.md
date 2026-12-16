# 02 · 投资辩论：多头 / 空头 / 投研经理

基准：TradingAgents-AShare `63b25eda444377366ab6e4e265228454c51713f3`。这是源码可达性与状态盘点，不是线上部署或真实模型运行证明。下文路径和行号以该提交为准。

## 真入口、轮次与终止

- API query 路径为选定周期构建图（`api/main.py:556–560` 的周期选席函数原样返回用户选席），各图各自初始化状态，然后实际 `astream` 图（`api/main.py:1851–1889,1899–1903`）；非 query 流式路径走单图（同文件 2088–2120）；回测另从 `api/services/backtest_service.py:134–139` 调 `graph.propagate`。静态调用链表明三席不是只存在于 README 的概念。周期图共享已采集数据，不因此共享多空辩论状态。
- `tradingagents/graph/setup.py:157–167,190–198,200–245`：全部选中分析师的 Done 节点 fan-in 后固定由 Bull 首发；Bull 与 Bear 串行交替，经理在规定次数后只出一次裁决，随后进入 Trader。没有 Trade/风险阶段回到投资经理的边；Risk Judge 的返工边指向 Trader（同文件 271–278）。
- `tradingagents/graph/propagation.py:62–80` 初始 count=0，两边历史/裁决为空，claims 集为空，带默认 round goal。每个席位成功更新一次 count；`graph/conditional_logic.py:71–80` 在完成席位后检查 `count >= 2 * max_debate_rounds`，否则按 current_speaker 切换。默认配置 `default_config.py:22` 是 2（环境可覆盖），而 `graph/trading_graph.py:123` 读取缺省为 1。普通默认基线是 Bull①→Bear①→Bull②→Bear②→经理；没有「论点解决就提前停止」。配置为 0 的代码边界不是完全关闭辩论：第一席已经被 fan-in 调用，随后即到经理。进入 DSH 要明确是拒绝非正整数、还是兼容该边界；不要抄过时的注释当默认值。

## 三席输入、产物与失败

| 席位 | 构造与职责 | 确认读取 | 回写与证据 |
|---|---|---|---|
| Bull Researcher | `agents/researchers/bull_researcher.py:15–58`；quick LLM，最强支持论证，再回应空头攻击 | market、sentiment、news、fundamentals、可选 volume-price；horizon、user intent 的 focus areas/questions；全历史、上一发言、claims/focus/unresolved、round summary/goal；从独立 bull memory 检索最多 2 条 recommendation | 该文件 60–97：流式 tracker；本席与公共历史、current response/speaker、count、INV claims 及索引/摘要更新。没有调用行情工具。 |
| Bear Researcher | `agents/researchers/bear_researcher.py:15–58`；quick LLM，主动反证多头关键前提 | 同类输入，独立 bear memory，`agent_type=bear`，首轮提示攻击核心多头 claim | 同文件 60–97，写 bear history；协议相同，但 stance=bearish 与 speaker=Bear，不能用复述多头代替。 |
| Research Manager | `agents/managers/research_manager.py:15–50`；deep LLM，收敛分歧、形成传给 Trader 的研究计划 | 直接入 prompt：history、sentiment、smart-money、volume-price、claims/unresolved、round summary 与 judge memory 结果。market/news/fundamentals 只和 sentiment 拼成 memory 检索输入，**不是直接 prompt 栏位**；未调用 horizon context helper。 | 同文件 75–124 发最终 verdict 流；126–147 把模型全文存为 `investment_plan` 与内部 `judge_decision/current_response`；保留各边历史、claims、count，不另加一轮、没有结构化解析经理输出。也没有下单能力。 |

- **提示与记忆不是席位**：`tradingagents/prompts/catalog.py:24` 配置选择提示版本，中文 `prompts/zh.py:88,119,149`、英文 `prompts/en.py:22,44,66`；horizon 辅助 `graph/intent_parser.py:68`。这三席都不接原始行情抓取工具，所读报告是上游产物。图在 `graph/trading_graph.py:109–113` 构造不同 memory；`agents/utils/memory.py:15–93` 是本地 BM25，查无记忆则空，不等价于强制联网或模型记忆。反思方法在 `graph/reflection.py:45–86` 消费对应历史/裁决，`graph/trading_graph.py:472–481` 显式调用这组方法；全仓 `git grep -n reflect_and_remember 63b25ed` 只找到方法定义；它们是可显式调用的事后入口，不是在正常辩论边上再加三席。周期新图各自新建 memory，不应据类名承诺跨周期持久复用。
- **旧证据粒度**：`agents/utils/debate_utils.py:8–21,173–246` 解析 `<!-- DEBATE_STATE: {...} -->` 注释中的 JSON，正文去标签后进历史（249–269），模型提供 responded/resolved/unresolved/next_focus 仅可引用已有 claim ID，新 claim 由代码分配 `INV-n`，evidence 仅模型自由文本（最多 3 条）、confidence 缺省 0.6，另存目标 claim IDs 与发言序号。不是原始数据来源认证，不可把旧自由文本包装成经验证的 evidence ID。fallback 无焦点时从 unresolved/open 集取至多 2 条（顺序来自集合，不能假定跨进程稳定）。
- **失败与展示分离**：缺失/坏 JSON 可退成正文、摘要及默认 goal，发言仍计数；并非自动重试或停图。解析只容忍外层 JSON 异常，不替代 payload 元素的 shape 校验（如 210–211 假定 new_claims 单元是对象）。LLM 流、格式和 reducer 的异常没有角色级 catch（两席的 ValueError/TypeError 只用于计算显示轮次）；可能已经展示 token 或结束消息，不能把展示等同于产物提交。经理无非空/结构化验收，空内容也可能投影；新实现应把这类结果标 failed/invalid，而不是作为成功报告。
- **输出链**：经理的 `investment_plan` 沿固定边交 Trader；内部辩论日志含历史、裁决、claims 与索引（`graph/trading_graph.py:419–436`），报告详情有 `investment_plan` 字段（`api/main.py:719–733`）。不要承诺报告 API 完整暴露所有内部 state。

## 其余席位与易误判

- `graph/setup.py:184–198` 除这 3 席，显式挂载 Trader、Aggressive、Neutral、Conservative、Risk Judge，即 8 个固定有独立节点的角色；还有选中的分析师。用目录发现可找到 `agents/analysts/{fundamentals,news,social_media,smart_money,volume_price,macro,market}_analyst.py`；真实显示名由选中键生成（如 social 生成 Social Analyst，产物是 sentiment_report），数据工具/Done 节点不额外算席。
- `api/main.py:719–733` 仍有 `game_theory_report`，但基准源码 `git grep -n create_game_theory 63b25ed -- tradingagents` 无 factory；固定节点表也无 Game Theory 独立席位。字段存在不等于有独立角色，是否由其他路径/前端保留另查。
- `api/main.py:535–538` 还保留 `Bull_Initial/Bull_Rebuttal/Bear_Initial/Bear_Rebuttal` 显示映射；基准全仓搜索只命中四个映射条目，真实图是复用同一对席，不把四个别名当四个独立发言者。
- Intent parser、DataCollector、SignalProcessor、Reflector 不在 `add_node` 角色表。本报告只确定投资辩论拓扑；它们可能提供有业务影响的旁路，不应冒称已经实现迁移。

## DSH TypeScript 保留项

1. **职责与信息边界**：两席共享同一冻结上游报告/周期与摘要哈希；Bull 建论，Bear 主动反驳，后续只注入已提交的对手发言、有效 claim、轮次 goal 和受控本席记忆。经理拿到双边已验产物而不是重复生成两边意见，产出结论、明确冲突、未解决项及依据。依旧先多后空且有界；并行独立首轮若引入，须视为新行为单独验证。
2. **域状态与输出**：TS 保留角色 ID、轮号、稳定且可 replay 的 claim ID、状态变化、反驳 targets/证据 IDs。审计记录原输入报告摘要与 evidence locator、快照版本和状态；将未知引用视为无效，不用自由文本代替引用。经理保留报告兼容 `investment_plan` 的语义，但不填交易动作，不声称已经上生产。
3. **引擎不复刻**：调度、并发、会话、取消交给 DSH；TS 只维护阶段数据契约、轮次和验证/投影，不复制 LangGraph checkpoint、模型 chain-of-thought 日志或网站 job。冻结合成 fixture 验收 2 轮顺序、同 ID replay、不合法 evidence/无效裁决、分歧保留；本轮源码审计不是原生 DSH 运行结果。
