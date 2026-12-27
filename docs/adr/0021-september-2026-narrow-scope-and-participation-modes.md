# ADR-0021：2026-09-01 窄范围、三种参与模式与延期边界

> 状态：已接受；老师最新意见已由项目方确认执行
> 日期：2026-08-14
> 决策人：项目方依据老师最新反馈确认

## 背景

2026-08-14 基线曾把七个 Activity、两个 Session Tool 和 Assignment 作为完整 MVP 目标，并保留 T-C01–T-C08 等待老师复核。老师后续意见将 2026-09-01 课堂闭环缩窄为 Exit Pulse，推迟 Digital Hand Raise 和 Assignment，并修改 Timer、身份展示和 QR 入口要求。该意见晚于同次附件正文；项目方确认冲突时以后续意见为准。

## 决策驱动因素

- 在 2026-09-01 前形成可真实演练的完整课堂闭环，而不是同时铺开九项专属功能；
- 保留成熟产品的正式架构边界，避免缩范围导致临时数据库、协议或状态机；
- 让身份关联与公开展示分离，避免“实名”被误解为必须公开姓名；
- 将老师尚未理解或仍需课程调研的功能移出当前 Gate，避免文档先替老师作决定。

## 决策

1. 当前 MVP 只上架可配置 Exit Pulse；其他六个 Activity、两个 Session Tool 和 Assignment 全部延期。
2. Admin 与 Teacher 在当前 MVP 映射到同一个 Operator Web 和权限集合；不建设独立管理员控制台。当前 API、Schema、导航和权限矩阵不实现 Authorized Investigator、调查案件或来源 telemetry；只保留“未来若另行批准调查用途，调查职责必须与日常 Operator 隔离”的原则，且任何未来职责都不得查询 Anonymous 来源。
3. 产品参与模式改为 `Identified / Pseudonymous / Anonymous`，并与结果展示策略分离：
   - Identified 保留身份关联，但默认不等于公开姓名；
   - Pseudonymous 保留真实身份映射，同伴只见 Display Name；
   - Anonymous 不建立可按学生查询的业务关联。
4. 每场 Class Session 最多一个 Exit Pulse；它使用可配置 Survey Core，支持单选、多选、量表、排序和自由文本，配置、参与模式和可见性在开放时冻结。到期才可 locked，最终投影成功后才可 closed；G1 必须运行该闭环，但产品允许未创建时完成课堂。
5. Timer 唯一运行中控制为可重复的 `+1 分钟`；无暂停、继续、重置、提前结束、自定义或其他固定加时。
6. 大屏 QR 每 10 秒更新；服务端只接受当前及前两个桶，兑换后签发最长 5 分钟、绑定课堂与浏览器流程 nonce 的 JoinFlowHandle。认证后仍由学生显式 Check-In，active 前记 present、active 后迟到入口开放时记 late，成功后设备显示服务端签到事实。
7. Speed Networking 的后续边界为 Identified、默认隐藏姓名、无个人排名；Digital Hand Raise 后续优先进入 Classroom Social Feed；Answer Wall 返回需求澄清。
8. `WorkMode = individual | project_team` 与课程级 ProjectTeam 只保留未来术语，等待 Assignment 教学调研，不进入当前 Schema。

## 后果

- CT-S00–CT-S05、CT-S07、CT-S15、CT-S16 和 CT-S19 构成当前开发主线；CT-S06、CT-S08–CT-S14、CT-S17–CT-S18 延期。
- T-C01–T-C08 作为老师复核门全部关闭，不再阻断当前 MVP；延期项不是“已实现但未上架”。
- ADR-0006、0008、0013、0014 的领域边界可保留，但其当前 MVP 状态被本 ADR 取代。
- ADR-0009 的旧 Pseudonymous 产品语义被本 ADR 取代；其受控调查技术只作历史候选。未来若有独立且经学校批准的非 Anonymous 调查用途，必须另立 ADR、Slice 和 Gate，不能从当前文档直接恢复。
- 冻结视觉系统不重开，但 Timer、Catalog、Speed Networking、Exit Pulse 和 Assignment 的旧内容映射必须更新。

## 验证与回滚

- 无上下文读者应能只凭本 ADR 回答当前唯一 Activity、角色映射、三种模式、Timer、QR、签到和延期功能。
- 200 人验收按老师提供的成功率、延迟、零丢失/重复、隔离、90 分钟与真机门槛执行。
- 若未来恢复任一延期能力，按其既有 ADR 和最新领域要求建立新的 Slice/Gate；不得直接恢复旧“九项完整 MVP”声明。

## 需要回写的文档

- `docs/mvp/approval-register.md`
- `docs/mvp/product-brief.md`
- `docs/mvp/implementation-plan.md`
- `docs/mvp/traceability-matrix.md`
- `docs/mvp/user-flows-and-state.md`
- `docs/mvp/domain-model-and-data.md`
- `docs/mvp/product-api-contract.md`
- `docs/mvp/testing-and-acceptance.md`
- `design-state.md`
