# ADR：双研究团队共用 DSH 执行底座

状态：P1，隔离验证；不切换旧系统。

## 决策

业务拓扑不等于运行时拓扑。解读团队由 evidence_analyst 与 evidence_editor 组成，质疑团队由 counter_analyst 与 risk_reviewer 组成。两支团队独立形成初始判断，不把另一队的草稿作为输入，也不共享可变会话状态。给两队同一份冻结 evidence；团队内可审查自己的初稿。supervisor 在两队结果齐备后归纳报告，保留冲突及未解决事项，不把多数票写成事实。先顺序验证也可以，独立性由输入和会话隔离决定，不靠并行来证明。

DSH 是两支团队和主管共同的执行底座：角色调用交给 DSH，不用 TA 再造一个 agent harness。TA 业务层拥有团队划分、证据冻结、角色输入输出合同、run ID 及报告验收；执行层拥有会话和模型调用。SQLite 仅作 P1 业务记录，不当作第二套 harness；离线 fixture 提供可重复的回放验证，不能用来代替真实调用收据。

## 后续可换边界

只在角色执行边界替换 DSH，未来若确有必要可接 Codex 或 Claude Code；本阶段不实现、不安装、不引入额外后台、不自动降级到其他 provider。新执行器必须保留相同的角色输入/输出、会话隔离和可追踪收据，并先通过同一套离线与真实链路验收。旧 TA Web、API、调度和交易相关能力不迁移、不接入。旧系统仍可独立运行；移除 P1 的 checkout 和演示数据库不需回滚线上服务。

## 上游参考

- [TA 固定基线的角色定义](https://github.com/KylinMountain/TradingAgents-AShare/tree/63b25eda444377366ab6e4e265228454c51713f3/tradingagents/agents)：借用分析、反方和管理的职责划分，不复用交易与风险执行路径。
- [DeepSeek Harness 固定源码 d87fa15](https://github.com/deepseek-ai/deepseek-harness/tree/d87fa15ef2c744cab21b4684eb7bd3d882c36a39)（0.3.0-rc.3）。本地候选 CLI 为 0.3.0-rc.2，须与源码参考版本分开记录，不能把本地 smoke 记为 rc.3 验证。扩展入口 `integrations/dsh/index.mjs`，工具目标 `ta_evidence_status`（读取冻结证据状态）、`ta_record_role`（记录角色结果）、`ta_finalize`（收口报告）；适配层以参数数组调用 Python 入口，不拼 shell 命令。
