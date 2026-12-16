# TA–DSH P1：本地双团队演示

只跑虚构的 `SYNTH`。日期是测试输入，数据不是历史行情，不涉及真实标的、账号、券商、下单或收费服务。现有网站、API、定时任务和线上数据库均不切换。

## 运行

从 P1 代码所在 checkout 根目录运行，使用本地 Python 3 和全新的临时数据库：

```sh
run_dir="$(mktemp -d)"
python3 -m tradingagents.dsh_research \
  --evidence tests/fixtures/dsh_research/synth-two-teams.json \
  --db "$run_dir/research.sqlite3" --demo synth-two-teams
```

用同一个数据库、证据文件和 run ID 再跑一次。另开一个临时库或更换 run ID 才是新一轮。不要把 `--db` 指到旧站点的库。

## 看什么

- 解读团队和质疑团队各自基于同一份冻结证据。fixture 中上涨放量是待检验的解释；尾盘可能重复计量和同业没有印证是潜在反例。离线 demo 用固定台词展示两队与主管的记录结构（\`report.result_data.conflict\` / \`resolution\`），不做逐条语义分析。报告的 \`decision\`、\`final_trade_decision\` 和 \`investment_plan\` 都应为 \`null\`。
- 回放通过：相同输入/同一 run ID 恢复同一份已落盘报告，角色产物和终态不重复写入；不同证据不得冒用同一 run ID。比较持久化证据、角色输出和报告，不以控制台时间戳或日志字节一致为准。
- `--demo` 是离线 fixture 回放。它证明业务流程和本地持久化，不证明真实 DSH、模型、订阅费用或实盘效果。真实 DSH 验证必须单独标注目标、版本、实际收据以及未验证的边界。

架构与切换边界见 [ADR](adr/dsh-research-p1.md)。

真实 DSH 的验证目标是让安装的 DSH 加载扩展，并实际调用 `ta_evidence_status`、`ta_record_role`、`ta_finalize`，以隔离库中的可核验记录为准。仅启动 CLI 或列出工具，只证明加载，不算两队真实跑完；若没有已明确授权且成本可确认的后端，停在零模型验证，不回退其他模型，不声称真实团队闭环。

## 真实 DSH 的团队隔离验收（尚未通过）

`ta_*` 只给 coordinator profile。两队子会话只接收同一份冻结证据，初稿输入不得附带另一队的意见，也不得继承任何 `ta_*`；组内编辑或复核可接本队初稿。角色返回自然语言结果，由 coordinator 调工具写入并汇总。当前扩展没有按角色鉴权，`ta_evidence_status` 可返回两个团队已写入的阶段；如果子会话能调用它，隔离就失败。

用 DSH 的工具清单（如 `getAll`）先确认 coordinator 可见三件工具、每个子 profile 均不可见 `ta_*`；再核查实际派发记录：两队初稿收到相同证据摘要/指纹，且没有另一队意见；记录工具调用者和角色产物。当前 smoke 不证明这些隔离条件，也不证明多个角色真实调用模型跑通。
