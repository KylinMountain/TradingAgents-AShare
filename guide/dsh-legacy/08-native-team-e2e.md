# 08 · 原生 DSH Team 隔离验收

> 当前范围：本页保留原生 Team 的双会话夹具验收。它不是客户端工作流或移动端规格，不能据此把完整的 15 角色工作流解释为两个业务团队。

本页记录原生 Team 的双席合成冒烟与隔离边界。参考源码 d87fa15e 是 0.3.0-rc.3；本机可用 0.3.0-rc.2。源码推断不能代替本机 smoke 收据。只用 `SYNTH` 合成材料；不读真实行情、账号、交易接口或生产数据库。默认配置不启动 Team 试验。仅在明确 opt-in 的临时 profile 上运行；使用无真实模型的合成回执路径，不从登录态回退到其他 provider，也不修改现有网站/调度。

## 最小分层

- **证据与业务**：`integrations/dsh/trading-team/team-e2e-fixture.mts` 是驱动端的合成样例；协调者提取相同冻结 evidence 给两席，核对摘要、ID 和指纹，不把整个 fixture 文件放到 Team 工作目录。两份草稿各有不同 canary，仅各自私有路由和有权在两席完成后对照的协调者能看到。
- **DSH Team**：[固定官方源码 d87fa15e](https://github.com/deepseek-ai/deepseek-harness/tree/d87fa15ef2c744cab21b4684eb7bd3d882c36a39/packages/team)。`agent-team/src/types.ts`、`agent-team/src/index.ts` 定义和装配协作板；create 携带 subject、description、blockedBy，更新携带 taskId 与 expectedRevision。板上只放状态、依赖、证据引用和收据 ID，不写任何草稿、提示词内容或私有模型输出。DSH 私有子会话输入/完成交接与协作板分开，权限不能只靠提示词。这里的 root/coordinator 与 child/seat 是模型工具作用域，不是多租户隔离或对可信宿主插件的安全边界。板上状态更新不会自动唤醒子会话（官方 `docs/subsystems/agent-team.md:24–28`）；依赖满足后由协调者显式发送子消息。
- **验收驱动**：临时 Team profile 负责路由和只读边界检查。证据投递用独立的冻结视图；草稿不经共享磁盘或共享板。如果只证明 coordinator 能调用工具，不写成两个子会话已隔离。仓库的合成样例可以复现验收，但运行时不得把它复制进子会话可读的目录。临时 profile 显式设 `agent-team.defaultEnabled: true`；不能将此设置写进全局。若配置 `maxTasks`，它只限制板容量，不能当作写权限或隔离保证。

## 失败和恢复

1. 启动前确认 DSH 版本、临时 profile 在首个模型调用前明确启用、无真实模型路径，确认两个子会话没有读取别队草稿的文件、工具、会话历史或共享协作板路径。Team 初始化未持久化时拒绝创建 Agent，无法建立隔离边界也停止。
2. 同一证据给两队，两份草稿分别走私有完成路径。验收人员检查每队实际能看到的输入/文件/工具，以及完成前后共享板：自己的 canary 只出现在允许的私有路径，对方 canary 不出现；两队结果分别关联同一 evidence 指纹。失败不让协调者进入综合阶段。
3. 记录实际工具、调用者与 task/收据 ID（不写私稿）。中断后先读 Team 侧状态、依赖和 revision；只在能确认任务所有权与状态且不会覆盖新结果时推进。依赖未完成时不认领下游任务。子席的模型工具只读，只能使用 `team_task_get`、`team_task_list`。可信测试驱动用真实 child Agent 作调用者原生 CAS 认领；实际激活回执在内存校验通过后，由 root 按 task ID 和 expectedRevision 原生 CAS 完成，保留原 owner，不重分派。模型不自行 claim/complete；协作板不存私稿，也没有独立的业务回执队列；原生 DSH session JSONL 可能记录合成会话输入和回包。旧 revision 不覆盖新值。官方 `packages/team/agent-team/src/journal.ts:45–75` 先 append 再 flush；如得到 `TEAM_TASK_PERSISTENCE_UNCONFIRMED`，按 ID 和 revision 先读，不盲目重试。缺回执或不明结果留下待核验记录，不假造完成状态。完成后临时 profile 不继续运行。

## 本地复现与已证结果

用 Node 24，从仓库根目录运行（方括号内是可选参数，不要输入方括号）：

```sh
node integrations/dsh/trading-team/team-e2e.mts /absolute/path/to/dsh [--keep]
```

默认在两个进程都结束后清理本次生成的临时 profile、会话 JSONL 和宿主 fixture。仅 `--keep` 保留并打印临时 profile 路径（其中可能有合成会话内容）；宿主 fixture 始终清理。不要把真实或私密材料用于冒烟。

- **本机 rc.2 原生 Team 冒烟**：两个真实子会话运行已注册的固定回包 provider，无网络模型调用。两个实际输入包含同一 evidence 指纹且没有对方的私有标记；共享板不含草稿。两个子席的 `read_peer_draft` 和 `team_task_update` 执行探测均是原生 unknown-tool 拒绝。
- **任务就绪与唤醒**：可信驱动验证了依赖阻塞、旧 revision 拒绝，以及已退役 child 的实际原生 `UNAUTHORIZED` 拒绝。审核任务变成 ready 后观察 100ms 无新 turn；协调者明确调用 `ctx.subagents.sendMessage`，唤醒同一个 B 子会话做固定回包复核；复核回执通过内存校验后，root 才关闭任务。这个结果不是第三个独立研究席，也不证明模型能自主选择任务状态或完成业务全流程。
- **冷恢复对照**：集成冒烟 `544a835` 在第二个冷进程从 JSONL resume 同一 root，读回三项任务均完成，模型步数为零。另有独立实验读回首任务完成、下游 pending/ready。这只证明协作板状态可恢复，不等于私有子会话、未完成复核或模型回合也重启续跑。

工具作用域测试不等于文件 ACL、多租户隔离或对可信宿主代码的限制。没有真实行情、金融动作或真实模型访问。
