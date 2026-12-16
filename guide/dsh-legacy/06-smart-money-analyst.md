# 06 · Smart Money：资金面分析席

源码基线 `63b25eda444377366ab6e4e265228454c51713f3`，仅静态查验；没有调用行情商、生产服务或真实模型。

- **入口与职责**：`api/main.py:604–615,2850` 请求默认七席包含 `smart_money`；`tradingagents/graph/setup.py:143–148,184–225` 给 quick LLM 和共享 DataCollector，注册显示名 Smart Money Analyst，按所选席位并行 fan-out，Done 全部齐才到 Bull。它是实际席位，不是仅被领域工具文件命名的 Game Theory 席。
- **输入与时域**：`tradingagents/agents/analysts/smart_money_analyst.py:17–35` 读取标的日期和用户 focus/questions，内部固定 short。池命中读取 `fund_flow_individual`、`lhb`、`indicators.vwma`；资金及龙虎榜来自 collector 的直接任务，VWMA 从共享 K 线本地计算（`graph/data_collector.py:276–285,313–351`），不是每次调用角色自选工具。
- **直取与标签陷阱**：上游池不存在时三路并行，通过 `tool.invoke` 放线程中：个股资金流仅 symbol，无日期；龙虎榜传 symbol/date；成交量回退请求的是 `indicator="volume"` 和 20 天，不是 VWMA，尽管提示统一写 VWMA（`smart_money_analyst.py:10–15,36–64`）。池的 `vwma` 也不能当原始成交量。近 5 日标题不是调用条件；AkShare 实现取接口当前返回的最后 5 行（`cn_akshare_provider.py:916–930`），不可冒充历史 as-of。龙虎榜按请求日拉全市场并在存在“代码”列时筛标的，空市场/未上榜/盘中未更新/异常分别有文本（同文件 932–956）。没有字段能证明实时“主力真实意图”或北向资金；那类文本只是分析解释。
- **可达与失败**：`graph/trading_graph.py:227–234` 另挂同名三工具的 ToolNode，但 `smart_money_analyst.py:52–87` 先拼证据再单次 `llm.astream`，没 bind tools、没返回 messages；`graph/conditional_logic.py:55–61` 旧 ToolNode 边只看最后一条共享消息的 tool_calls，挂载不等于此席动态用工具。直取异常转“调用失败”文本；已有池缺项仍可“无数据”，模型流本身无席位级重试或 fallback。输出为 `smart_money_report`/一条 `analyst_traces`（`data_window="近期可用"`），非源数据收据或准确时点证明。经理读取此报告作为直接提示来源（`agents/managers/research_manager.py:25–47`），报告投影保留字段（`graph/trading_graph.py:352–368`）。
- **移植收口**：原生 DSH 负责角色执行，TS 只给资金面只读证据视图及窗口检查。固定 SYNTH/short，种类明确区分资金流、龙虎榜、VWMA、原始量。缺失或无合法截至时间的材料标成 gap；不把最新资金流伪贴旧日，不能用缺证反推出中性。此次 Node 测试是纯数据筛选，不证明已对接生产 provider、模型或数据工具。
