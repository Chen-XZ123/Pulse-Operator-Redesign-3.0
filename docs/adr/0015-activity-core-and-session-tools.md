# ADR-0015：当前 Survey Core 与延期课堂能力分类

> 状态：当前边界已由 ADR-0021 收窄；只实现 Survey Core/Exit Pulse，旧 Round、Team 与 Session Tool 模型非当前规范
> 日期：2026-08-10；2026-08-14 完成窄范围迁移
> 决策人：产品负责人

## 背景

早期方案用 `ActivityDefinition → ActivityInstance → ActivityRound`、并行 Session Tool 和临时 Team 统一七个 Activity 与两个课堂工具。2026-09-01 范围只保留可配置 Exit Pulse；若仍把旧通用模型写成当前规范，实现者会预建 Round、Team、举手、随机点名和多项 Catalog。

## 当前决定

1. 当前唯一可启动 Definition 是 Exit Pulse 所使用的 SurveyDefinition；每场 ClassSession 最多一个 ExitPulseInstance；
2. 当前运行关系为 `SurveyDefinition → ExitPulseInstance → SurveyQuestion/Option Snapshot → SurveyAttempt/SurveyResponse → SurveyResultProjection`，不创建 ActivityRound；
3. ExitPulseInstance 只使用 `lobby → open → locked → closed`。结果可见性/发布策略与生命周期分离，但不能因此引入多活动 Launcher；
4. 当前响应使用题型专属 Survey Schema 与 ADR-0003 三模式边界，不建立包含未来类型的无约束 ActivityResponse 表；
5. Attendance/Check-In 属于 ClassSession；Assignment 属于 Course 但已延期；当前没有 Session Tool；
6. Digital Hand Raise、Random Student Selection、Networking、其他 Survey 用途、Answer Wall、Speed List、ActivityRound、ActivityTeam、Ready、ParticipantLease 和 WorkMode 都不进入当前 Catalog、OpenAPI、Schema、导航、worker 或 Gate。

ADR-0016 的模块化单体可以保留 Survey Core、Timing、Response Intake、Result/Publication 等稳定职责，但“稳定端口”不等于为延期对象创建字段、接口或空模块。

## 历史分类如何保留

未来恢复新的课堂能力时，可以把以下旧原则作为 discovery 输入，而不能直接实现：

- 明确区分 ClassSession、Activity/Survey Instance、Session Tool 与 Course-level Assignment；
- 生命周期与结果发布策略分离；
- 类型专属内容不塞入无约束 JSON；
- 临时 ActivityTeam 与课程级 ProjectTeam 分离；
- 不保存完整学生点击流，也不把可见性策略冒充身份模式。

任何新 ActivityRound、Team 或 Session Tool 都必须通过新的范围变更、ADR、Slice/Gate 和数据/隐私验收。旧 2–4 人 Team、短码、自助补组、个人兜底、竞争单位和重复启动规则全部属于历史候选，没有当前批准状态。

## 后果与验证

- CT-S05 只迁移 Survey/Exit Pulse 表和端点；
- 构建、OpenAPI、迁移和导航检查必须证明没有 Round、Team、Session Tool 或其他 Activity 占位；
- ClassSession 完成只检查唯一 Exit Pulse 已 closed 或从未创建，不遍历通用 Activity 清单；
- 未来扩展不得改变现有 Exit Pulse API、三模式、Timer、Frozen Revision 或导出语义。

## 需要回写的文档

- `CONTEXT.md`
- `docs/mvp/domain-model-and-data.md`
- `docs/mvp/product-api-contract.md`
- `docs/mvp/implementation-plan.md`
- `docs/mvp/traceability-matrix.md`
