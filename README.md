# @fubai-fenzhi/dsh-gate

## 最近更新

- **0.1.3** · 2026-12-13 · `role_boundary` 增 `ownerOrTakeover`：`temporaryTakeover=true` + `handoff` 非空时代执行放行（D-058 例外）；owner 不再强制 handoff；测试 13/13。
- **0.1.2** · 2026-12-09 · 修 gates 文件解析：`DSH_GATES_FILE` > 配置 > 工作区（`workingDirectory` → `process.cwd()`）> 包内；`workingDirectory` 取不到时不再直接掉包内模板；CLI 加 `--gates`；包内模板补 `role_boundary` / `desc_risk`
- **0.1.1** · 2026-12-04 · README 加「最近更新」三行（外部一眼看到在动），无功能/接口变化
- **0.1.0** · 2026-12-04 · 首个发布：`gate_check` 工具 + align / video_publish 两道门 + grill-me / gate 两个技能
- **0.2.0（计划）** · 未发 · outbound / handoff 两道门 + `--list-gates` + 每条判据的失败回放用例

确定性**门禁**：把「不能出错」的检查做成配置驱动的门，agent 动手前后都能调用。规则写在 `gates.json`，**加门只改配置、不改代码**；门只做确定性判断，语义判断仍交给人/LLM。

> 只做检查，不发网络请求、不碰资金/账号。

## 装什么

- 一个工具 `gate_check({ gate, payload })` → `PASS/FAIL` + 每条规则的 code 与原因；每次调用写一行审计。
- 两个随包技能（装包后在技能清单里可见）：
  - `grill-me`：动手前对齐盘问（一次问一个关键决策，出共享理解清单）；
  - `gate`：怎么往 `gates.json` 加一道门 / 改判据。
- 默认门模板 `gates.json`：
  - `align`：动手前对齐（E_NO_OWNER / E_NO_DEADLINE / E_NO_CRITERIA / E_NO_SCOPE / E_ASKED_0）；
  - `video_publish`：视频发布前（E_NOT_AI 分区不是人工智能 / E_NO_VIDEOS 无视频文件信息）；
  - `desc_risk`：B 站简介风险词（E_NO_DESC 空简介 / E_DESC_RISK 命中导流词，用 `notMatches` 正则）；
  - `role_boundary`：越位门（E_NO_ACTOR / E_NO_PRODUCT / E_NO_OWNER / E_NOT_OWNER / E_NO_HANDOFF）。

## 两道门怎么用

工具（agent 侧）：
```json
{ "gate": "video_publish", "payload": { "human_type2": { "id": 1011 }, "videos": [{ "filename": "x" }] } }
```
CLI（本机/脚本）：
```bash
node bin/gate-check.mjs --gate align --payload-file payload.json
node bin/gate-check.mjs --gates coordination/gates.json --gate desc_risk --payload-file d.json
node bin/gate-check.mjs --self-test
```
- PASS → exit 0；FAIL → exit 2（失败项带 code）；配置/用法错 → exit 1。
- `gates.json` 解析顺序：`DSH_GATES_FILE` 环境变量 > 配置 `gatesFile` > 工作区 `coordination/gates.json`（`workingDirectory` 取不到退 `process.cwd()`）> 包内默认模板。**live 上 `workingDirectory` 可能为空，别再指望它兜底——要么放 `coordination/gates.json` 在 cwd，要么设 `DSH_GATES_FILE`。**
- 审计写 `coordination/gate-audit.jsonl`（可用 `auditFile` / `DSH_GATE_AUDIT_FILE` 覆盖；目录不存在时退包内）。

## `skill()` 能加载到什么

装包并重启后，技能清单会多出：
- `grill-me`（SKILL.md 在包内 `skills/grill-me/`）
- `gate`（包内 `skills/gate/`）

同名冲突：包内运行时注册的优先级高于 `~/.dsh/skills`（runtime rank 250 < user rank 400），同名时**包内生效**；skills 服务不可用时只 warn 跳过。

## 配置

| 键 | 默认 | 说明 |
|---|---|---|
| `gatesFile` | 工作区 `coordination/gates.json`，不存在则用包内模板 | 门规则文件（`DSH_GATES_FILE` 环境变量优先级更高） |
| `auditFile` | `coordination/gate-audit.jsonl` | 审计文件（`DSH_GATE_AUDIT_FILE` 可覆盖） |

## 边界

- 只判定、不执行动作，不自动修复；
- 不联网、不读凭据；
- 门是确定性检查，不能替代人审与语义审查。
