# 00｜旧版入口、状态与路由

基线：[TradingAgents-AShare main @ 63b25eda](https://github.com/KylinMountain/TradingAgents-AShare/commit/63b25eda444377366ab6e4e265228454c51713f3)。以下为静态调用路径核验；并非线上运行、券商交易或实际模型实验。

## 入口与可达性

| 入口 | 实际路径与兼容点 |
| --- | --- |
| Web 分析 / 聊天 | [App.tsx#L56-L64][web] 挂载 Analysis 和 Reports；[api/main.py#L3193-L3254][chat] 流式聊天先分配 job ID、在后台提取标的/意图，再构建同一个 AnalyzeRequest。不要把预解析的提取器算成图里的分析员。 |
| REST 分析 | [api/main.py#L2850-L2948][api] 鉴权和合并用户上下文；每次提交分配新 UUID，结果、状态、事件各自校验归属（legacy 记录没有 owner 时检查不拒绝）。未见分析取消端点或请求幂等键。 |
| 定时/手动触发 | [scheduler/main.py#L178-L248][scheduler] 调同一 _run_job，有并发槽、运行记录、报告推送；[启动恢复#L335-L377][recovery] 可对旧 running 标记补记或置 stale，不能据此推断 Agent 从节点续跑。通知是旧调度副作用，不进入新 TS 研究插件的默认路径。 |
| API/脚本/回测 | [pyproject.toml#L39-L45][scripts] 声明 API 和 scheduler，以及指向此提交不存在的 cli.main 的遗留 CLI；[LICENSE#L13-L19][license] 明示旧 CLI 已从版本移除。Python graph 暴露同步 propagate 和独立 async helper；[回测 API#L3550-L3604][backtest] 是独立入口，不等同实盘。兼容测试应分别覆盖实际 API/调度，不用 stale CLI 伪装已验证。 |

## 运行图：默认 API 可达 15 角色

- [请求默认名单#L603-L615][request] 选七个分析槽：Market、Social、News、Fundamentals、Macro、Smart Money、Volume Price。GraphSetup 独立调用自己的默认名单少 Volume Price，[工厂及分支#L85-L155][roster] 仍支持它；不要把 README 的 14 角色当成 API 的实际默认数。未选分析员在该图不可达。普通运行可达另外八个角色：Bull、Bear、Research Manager、Trader、Aggressive、Conservative、Neutral、Risk Judge（产品 UI 对应 Portfolio Manager，不是第九个角色）。tools 和 Done 是辅助节点，不是 Agent。
- [setup.py#L184-L225][fan] START 扇出全部选中分析员。每个分析员条件分支看共享 messages 的尾项是否有 tool_calls，必要时走自己的 ToolNode 回到自己；各 Done 经**全选中成员的完成屏障**才进入 Bull。TS 不能用“最先完成者触发主持人”代替屏障；也不要复制共享尾消息这个隐式路由，建议用每角色自己的回执。
- [setup.py#L227-L281][debate] Bull 先发，Bull/Bear 轮流，计数达到 2 × max_debate_rounds → Research Manager → Trader → Aggressive、Conservative、Neutral 循环，计数达到 3 × max_risk_discuss_rounds → Risk Judge。Judge 按 revision_required 和 retry_count/max_retries 决定是否回 Trader 或 END；[谓词#L71-L102][predicates] 仅负责路由，计数实际写入及风险重审见 04。这里的 Trader 是产出方案的节点，不是券商执行。
- [api/main.py#L1783-L1836][horizon] 旧代码块名叫 DualHorizon，但在进入前已把多个 horizons 裁成第一个（空列表默认 short）。query 路径采集一次再按 horizon 初始化/stream，从 [gather#L1975-L1987][gather] 的结构本身不能推断实际会跑两轮。_get_horizon_analysts 保留原名单，并不按窗口筛选。[无 query 流式路径#L2088-L2118][simple] 使用 job_id 作为 checkpoint thread；query 路径为 job_id_horizon。

## 状态归属、预算与失败

| 状态面 | 留什么 / P1 重构不该混淆什么 |
| --- | --- |
| AgentState | [agent_states.py#L147-L184][state] 除共享 MessagesState 外，结构含 instrument/market/user/workflow 上下文、七份报告、带 count 的多空/风控及反馈、两种方案、最终建议；analyst_traces 用加法聚合。[propagation.py#L30-L126][propagation] 初始化每轮字段并设置 LangGraph recursion_limit。TS 应保留可容纳领域语义的结构化证据/回执，不能把所有内容只存为一段对话。 |
| 模型/工具时序 | [trading_graph.py#L65-L125][graph] 区分 quick/deep 模型，五个记忆对象随 graph 创建，可传入共享 DataCollector，并初始化进程级 MemorySaver；[setup.py#L157-L175][factories] 经理和 Judge 用 deep，其余这些节点用 quick。MemorySaver 是进程内 checkpoint，非持久化工作凭据；数据采集缓存又与 Agent 状态是两个边界。 |
| Job/SSE/报告 | [api/job_store.py#L1-L81][store] JobStore 管进度和有界事件；[api/main.py#L1949-L1959][partial] query 路径会边发布报告分片边保存中间状态；[api/main.py#L2018-L2077][persistQuery]、[L2285-L2359][persistSimple] 最终先落报告再更新 completed、发 job.completed。失败会尽量标记已保存报告失败，不应宣称已发表的 SSE、供应商调用或报告中间写入可整体回滚。 |
| 时间/失败预算 | [api/main.py#L353-L354][defaults] job 软/硬默认分别 1800/7200 秒；[执行器#L1560-L1681][runner] 软超时标 overtime 并可继续，硬超时取消 coroutine、记录失败，已交给后台线程的调用不一定随之停止。图递归/辩论轮次是控制流边界，不能冒充可确认的 token/账单上限。_run_job_inner 清理共享采集引用。未看到请求级事务回滚、重启后 agent 检查点续跑或用户 cancel 的保证。 |

迁移验收顺序：先对照 01–04 补齐角色输入、工具、失败语义，再做 TS 原生团队插件。等全部入选分析角色各有独立证据回执、辩论轮序和 Judge 反馈可复现，再验证报告/SSE 兼容及取消/付费边界；未证前旧网站、报告库、调度入口保持不变。

[web]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/frontend/src/App.tsx#L56-L64
[chat]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/api/main.py#L3193-L3254
[api]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/api/main.py#L2850-L2948
[scheduler]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/scheduler/main.py#L178-L248
[recovery]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/scheduler/main.py#L335-L377
[scripts]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/pyproject.toml#L39-L45
[license]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/LICENSE#L13-L19
[backtest]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/api/main.py#L3550-L3604
[request]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/api/main.py#L603-L615
[roster]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/tradingagents/graph/setup.py#L85-L155
[fan]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/tradingagents/graph/setup.py#L184-L225
[debate]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/tradingagents/graph/setup.py#L227-L281
[predicates]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/tradingagents/graph/conditional_logic.py#L71-L102
[horizon]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/api/main.py#L1783-L1836
[gather]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/api/main.py#L1975-L1987
[simple]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/api/main.py#L2088-L2118
[state]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/tradingagents/agents/utils/agent_states.py#L147-L184
[propagation]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/tradingagents/graph/propagation.py#L30-L126
[graph]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/tradingagents/graph/trading_graph.py#L65-L125
[factories]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/tradingagents/graph/setup.py#L157-L175
[store]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/api/job_store.py#L1-L81
[partial]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/api/main.py#L1949-L1959
[persistQuery]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/api/main.py#L2018-L2077
[persistSimple]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/api/main.py#L2285-L2359
[defaults]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/api/main.py#L353-L354
[runner]: https://github.com/KylinMountain/TradingAgents-AShare/blob/63b25eda/api/main.py#L1560-L1681
