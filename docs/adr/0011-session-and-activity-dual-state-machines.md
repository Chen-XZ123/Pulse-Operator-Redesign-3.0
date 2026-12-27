# ADR-0011：Class Session 与 Activity Instance 使用双层状态机

> 状态：双层状态模型已接受；当前 Activity 类型与基数受 ADR-0021 限定
> 日期：2026-08-09；2026-08-14 收窄当前创建规则
> 决策人：产品负责人（依据教师反馈确认）

## 当前规范决定

Class Session 管理 `draft → check_in_open → active → completed`；Activity Instance 独立管理 `lobby → open → locked → closed`。两层状态机仍是当前正式领域边界，但 ADR-0021 对 2026-09-01 MVP 增加以下强制限制：

- 当前唯一可创建的 Activity Definition 是可配置 Exit Pulse；其他 Activity 和 Session Tool 全部延期；
- 每场 Class Session 最多创建一个 Exit Pulse，由数据库唯一约束保证；不得重复启动同一种活动，也不得从多项 Catalog 中任意选择；
- 相同幂等请求返回原 Exit Pulse Instance，不同请求在实例已存在时稳定返回 `exit_pulse_already_exists`；
- Exit Pulse 的 Participation Mode、配置和结果可见性在进入 `open` 时冻结；
- `open` 只能在服务端 `now >= closes_at` 后幂等转为 `locked`，Operator 不能提前结束；最终投影成功后才可 `closed`；
- 产品允许一场课堂未创建 Exit Pulse 就完成，但这种路径不满足 G1 课堂闭环演示。

## 完成 Class Session

`complete_session` 只在 Class Session 为 `active` 且其唯一可选 Exit Pulse 不存在或已经 `closed` 时成功。`lobby`、`open` 和 `locked` 都是尚未收口状态；完成课堂不得隐式关闭 Activity。

完成命令在一个数据库事务中关闭迟到入口、撤销 DisplayGrant，并生成初始 Frozen Result `revision 1`。Class Session 进入 `completed` 后继续禁止改变 Session/Activity 生命周期；后续获准的 Attendance Correction 只能追加新的结果修订，不能重开课堂或覆盖 revision 1。

## 历史通用模型的地位

早期版本允许教师从静态 Activity Catalog 任意启动活动、重复启动相同 Definition，并在同一时刻最多保留一个 Lobby/Open 实例。这一通用模型说明了成熟产品可以继续复用双层状态机，但其“任意启动”和“重复启动”语义已被 ADR-0021 取代，不是当前 OpenAPI、Schema、导航或测试的实现授权。

未来恢复任何延期 Activity 或一场多 Activity 时，必须通过新 Slice/Gate 明确实例基数、并发规则、完成条件和迁移；不得只删除唯一约束或重新启用旧 Catalog。

## 后果

- 学生端、大屏和恢复逻辑仍必须同时识别 Class Session 与当前 Exit Pulse Instance；
- 当前无需实现通用多 Activity 调度、队列或重复 Definition 启动；
- 模块接口可以保留未来扩展点，但当前持久化 Schema、OpenAPI、种子和导航只使用 SurveyDefinition/ExitPulseInstance；不得以泛化 `ActivityDefinition`/`ActivityInstance` 表或 Feature Flag 预建延期类型；
- 若误创建第二个 Exit Pulse 或延期 Activity，必须事务失败且不产生 Outbox/SSE；Catalog 下架不能代替数据库约束。

## 验证与回滚

- 并发创建测试必须证明一场 Class Session 最多一个 Exit Pulse；
- 状态机测试必须覆盖不存在、lobby、open、locked、closed 时 `complete_session` 的确定结果；
- 契约与导航检查必须证明当前构建不暴露其他 Activity；
- 若唯一约束或状态前置条件失败，停止创建新 Activity，不通过人工删除重复实例修复课堂。

## 需要回写的文档

- `docs/mvp/user-flows-and-state.md`
- `docs/mvp/domain-model-and-data.md`
- `docs/mvp/product-api-contract.md`
- `docs/mvp/testing-and-acceptance.md`
- `docs/mvp/implementation-plan.md`
