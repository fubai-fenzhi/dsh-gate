---
name: gate
description: 往 gates.json 加一道门（或改判据），并给 gate_check 写可回放的用例；只改配置不改代码。
whenToUse: 发现一类错误反复出现、想用确定性检查拦住；或要调整已有门的判据/报错。
---

# 给 dsh-gate 加一道门

## 步骤
1. 打开 `coordination/gates.json`（插件默认模板在包内 `gates.json`，工作区文件优先）。
2. 在 `gates` 下加一个门，结构如下：
```json
"my_gate": {
  "description": "这道门拦什么（一句话）",
  "rules": [
    { "code": "E_XXX", "path": "a.b", "check": "nonEmpty", "message": "缺什么" }
  ]
}
```
3. 可用 check：`nonEmpty`（非空串/数组/对象）、`equals`（字符串比较，需 `value`）、`askedOrConfirmed`（`{asked>0}` 或 `confirmed:true`）。
4. 用 CLI 回放：
```
node bin/gate-check.mjs --gate my_gate --payload '<json>'
```
5. 必须给「失败样本」和「通过样本」各一条，贴进验收记录；失败样本应输出对应 `code`。

## 判据
- 干净 payload 通过（PASS/exit 0）；
- 缺字段的 payload 失败（FAIL/exit 2），且报出对应 code；
- 用例写进 `test/gate.test.mjs`，不许只手工跑一次。

## 注意
- 门只做**确定性检查**，不做语义判断（语义交给人和 LLM）。
- 一次只加一道门；不要改已有门的 code（会破坏历史审计）。
- 金额/数量类判据必须写清口径（单位、时间窗）。
