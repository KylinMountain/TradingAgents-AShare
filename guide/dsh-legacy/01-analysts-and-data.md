# 行情、舆情、新闻、基本面：旧链路与 TS 迁移边界

基准：TradingAgents-AShare `63b25eda444377366ab6e4e265228454c51713f3`。源码静态审计，未调用行情、模型或实盘。下述行号对应该提交。

## 入口、分派与产物

- `api/main.py:604–615,2850`：`POST /v1/analyze` 的请求默认七个分析师：market/social/news/fundamentals/macro/smart_money/volume_price。本页盘前四席和 Macro；Smart Money 与 VPA 见独立附页。 `api/main.py:1783–1801,1828–1859` 建图注入共享 DataCollector、请求多周期取第一个；query 分支实际先 collect 再运行周期图，`api/main.py:556–560` 的周期选席函数原样返回选中席位，不按周期筛；非 query 路径也会在 `2088–2120` 直接建状态运行原图。另见 `tradingagents/graph/trading_graph.py:59,119,151,330–340` 的默认选席、共享 collector 依赖、构图与池生命周期。裸 `setup_graph` 默认是六席（不含 volume_price），不能拿来替代 API 请求默认。
- `graph/setup.py:108–155` 注入各分析师自己的 factory（quick LLM + collector），`185–224` 从 START 并行 fan-out，四席结束均走各自 Done，再由所有**当前已选席位**的 Done 汇入 Bull Researcher，不是任取一个先到就晋级。
- 它们都读取 `company_of_interest`、`trade_date`，可读 `user_intent.focus_areas/specific_questions`；周期在角色内固定不取用户周期。工具结果先在 Python 内取出并拼进 System/HumanMessage，随后 `llm.astream`，可选 tracker 流式发字，**不 bind tools，也不新增 `state.messages`**。构图虽然另挂 `ToolNode`，`graph/conditional_logic.py:15–45` 只看共享 messages 最后一条的 tool_calls；这是旧条件分支，不代表这些角色在当前路径自主选数据工具，也不应原样复制这个隐式路由。
- 每席写一份全文报告和一条 `analyst_traces`（agent/horizon/window/key_finding/verdict/confidence），非数据来源收据。`agents/utils/agent_states.py:18–27` 从隐藏 VERDICT 注释取 direction；可解析默认置信度“中”，失败回“中性/低”，不是验证过的概率或报告质量。

## 各席实际输入输出

路径前缀为 `tradingagents/agents/analysts/`。

| 席位及 factory | 缓存命中：真正交给模型 | 缓存未命中：实际直取 | 输出 |
|---|---|---|---|
| `market_analyst.py:12–22,26–87,92–121`，market / `market_system_message` | 固定 short，池的 stock_data、十项指标和名义窗口；指标为 50/200 SMA、10 EMA、RSI、MACD、布林中/上下轨、ATR、VWMA | 日期向前 14 个自然日到 trade_date，请求 `get_stock_data(symbol,start_date,end_date)`；同窗逐个 `get_indicators(symbol,indicator,curr_date,look_back_days)` 并发；函数有 90 日分支但当前固定 short 不走 | `market_report`、走势 verdict trace |
| `social_media_analyst.py:10–85`，social / `social_system_message` | 固定 short，池的 news、zt_pool、hot_stocks；并无帖子作者、时间线或情绪标签流 | 7 个自然日 `get_news(ticker,start_date,end_date)`、`get_zt_pool(date)`、`get_hot_stocks_xq()`；后者无日期 | `sentiment_report`，trace 固定写 7 天，不能作为实际命中池的时窗证明 |
| `news_analyst.py:10–86`，news / `news_system_message` | 固定 short，池的 news、global_news 和名义窗口（若未注记回落显示 14 天）；未取池的 insider_transactions | 14 个自然日 `get_news`、`get_global_news(curr_date,look_back_days,limit=10)`；固定 short 不走代码里的 30 日分支 | `news_report`、新闻 verdict trace |
| `fundamentals_analyst.py:10–79`，fundamentals / `fundamentals_system_message` | 固定 medium，池的 fundamentals、balance_sheet、cashflow、income_statement | `get_fundamentals(ticker,curr_date)`，三张表均 `(ticker,freq="quarterly",curr_date)`，并发；这个参数不是公告截至日期的保证 | `fundamentals_report`，trace 标“财报周期” |
| `macro_analyst.py:10–84`，macro / `macro_system_message` | 固定 medium，池的 fund_flow_board + 个股 news；并非 CPI、利率或全球宏观数据库 | `get_board_fund_flow()` + 最近 7 自然日 `get_news(ticker,start_date,end_date)`，并发。AKShare 板块榜用“即时”且无日期（`cn_akshare_provider.py:892–914`），不可拿它作历史宏观截面 | `macro_report`、trace 窗口“板块数据”；并入同一全部入选分析师屏障 |

另挂的 ToolNode 清单在 `tradingagents/graph/trading_graph.py:186–219`：market=行情/指标，social=只有个股新闻（不含其直接调用的两个情绪工具），news=个股新闻/全球新闻/内部交易（最后一个不在实际提示输入），fundamentals=概况与三表。迁移以角色实际调用为准。各直取 `_safe` 把异常改成“调用失败”文本；缓存命中仍可含错误、超时或无数据文本，角色不会逐源重新抓取。模型流错误没有在四节点中统一转为可继续报告。

## 数据路由、时间截面和错误

1. `tradingagents/graph/data_collector.py:35–41,248–311,381–438`：按 ticker + trade_date 键去重，同键锁和 API 引用计数，单进程缓存；不是快照库或时点证据。请求 365 自然日 K 线、90 日个股/全球新闻（全球最多 30）、财务、龙虎榜、涨停池、雪球热门及其他共享字段。线程池最多 10，等待默认 300 秒，超时唱空字段以文本记录，不保证已启动抓取线程被取消。
2. `data_collector.py:313–351,407–418`：解析 K 线并用本地 StockStats 算最后一行指标；失败可为 N/A 或“无数据”。`get_window` **只复制和标记 14/90 天，不裁行**；常用池路径因此与角色直取窗口、全球新闻上限不同。这是行为差异，不能把窗口标签迁移成虚假的时间保证。
3. `tradingagents/agents/utils/{core_stock_tools,technical_indicators_tools,news_data_tools,fundamental_data_tools,game_theory_tools}.py` 做参数包装并委托 `tradingagents/dataflows/interface.py:88–175`。先按工具覆盖、再按类别，缺省 yfinance，按逗号配置顺序加注册表非占位提供者；跳过缺实现，对限流、未实现及其它异常降级；首个未抛异常返回获胜，**空/错误字符串也可能被记为 hit**，不能路由 trace 当数据已验证。没有运行真实 provider，不报告哪个实际命中。
4. 历史重放的反例：`dataflows/providers/cn_akshare_provider.py:975–985` 的雪球请求是“本周新增”，和传入历史 trade_date 无关；`493–530` 的概况/摘要也以最新可用列为主，不因收到了 curr_date 就可宣称逐公告时点。新闻等是否真正按日期过滤取决于选中的 provider 实现，不外推给全链。

## Native TS/DSH 对齐

- 分析团队四席描述、模型调用、会话、并行运行交 DSH 原生组装/子代理，不再复制 LangGraph 的节点、消息清理或 tool-call 路由。领域层只发不可变输入和收结构化产物，不编排 agent；同一 run 固定 `instrument + asOf + evidenceVersion`。角色的证据 view 各自限定，news 和 social 可以共享同一来源记录 ID 但保持不同分析，不把相同材料误算成两条独立证据。
- 只读 TS 证据工具声明固定 schema：`evidence_id/source/provider/requested_window/observed_at/available_at/outcome`；未知值标 unknown，保留 fallback 次序和实际样本区间。historical 模式禁把 latest-only 情绪/财报贴成历史点位；无可验证时间则 abstain/unsupported。聚合结果用 `report + evidence_ids + gaps + verdict`，区分空、降级、失败和真实中性；角色输出不能发交易动作或调任意 provider。
- 首期只用合成 fixture；测试市场缓存标签不等于时间过滤、新闻窗口差异、热点历史禁用、四席共享证据版本而不共享对抗稿、缺席不能推进。DSH registry 已有离线验证是工具注册/函数执行范围，不能冒认真实模型或四席行为已复刻。
