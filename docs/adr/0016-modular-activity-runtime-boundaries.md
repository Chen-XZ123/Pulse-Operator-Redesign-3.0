# ADR-0016：Activity Runtime 采用模块化单体与明确状态所有权

> 状态：模块边界保留；ADR-0021 已关闭当前 Timer 与 Survey 导出契约，Competition 延期
> 日期：2026-08-11
> 决策人：教学平台开发负责人

## 决定

Classroom Tool 在独立 NestJS/Fastify API 内保持模块化单体，不按 Activity 拆微服务。当前稳定责任为 `Survey Core`、`Participation Identity`、`Timing`、`Response Intake`、`Result & Publication`；唯一 Exit Pulse Launcher 属于应用入口，Operator、Student 和 Display 属于交付适配器。当前不实现多项 Catalog。身份/隐私、必要审计、幂等、断线恢复和权限是横切约束。

Next.js 只承担 Web 交付层。PostgreSQL/Drizzle 是事务与状态权威；SSE 只发送 Projection Invalidation；自动锁定、导出和删除通过 ADR-0019 的 Outbox/BullMQ worker 执行。NestJS 模块、worker 进程和共享契约包是物理组织，不构成微服务拆分。

## 当前 CT-S05 落点

- CT-S05 交付 Exit Pulse 所需的 SurveyDefinition、唯一 ExitPulseInstance、Lobby、Response Intake、Result Projection 和 Timing 端口；Core/Timing 是同一 Slice 内的模块职责，不形成额外 Slice ID；
- 唯一运行中控制是可重复、幂等的 `+1 分钟`：每次明确点击使用新幂等键，网络重试复用原键，PostgreSQL 事务基于当前 `closes_at` 原子增加一分钟；
- 不提供暂停、继续、重置、提前结束、自定义时长或 `+3/+5/+10`；自动锁定延迟不能放宽服务端截止。

## Frozen Result 与导出

Frozen Result Revision 是 Class Session 完成与完成态窄纠正的核心一致性能力，不依赖延期的 Competition。CT-S04 建立通用 Revision 信封、初始 `revision 1`、并发控制和 Attendance 适配；CT-S05/CT-S07 增加 Exit Pulse 冻结投影。`complete_session` 只在 Exit Pulse 已 `closed` 或从未创建时生成 revision 1；完成后的获准纠正携带 `expected_revision` 并生成不可变 `n + 1`，旧修订不可覆盖。

CT-S15 只消费既有 Frozen Result Revision，通过 CT-S16 的 S3 基础生成 Exit Pulse/Survey 导出，并继承身份裁剪、权限、到期和删除失效。T-C01 已关闭为 Speed List/Competition 导出随功能延期；逐 Speed List Instance CSV 与 Competition 工作表只保留为未来格式边界，不进入当前 Schema、API 或 Gate。

## 延期 Competition 边界

Speed List/Competition 的策略、Shared Rank、验证/重复关系、团队单位、字典快照和人工裁决历史规则仍可作为未来研究输入，但 CT-S14 已延期。当前实现不得创建 Competition 表、端点、Catalog 卡片、导出格式或计分 worker。恢复时必须通过新的范围变更和 Gate 重新确认，而不是直接按历史细则开发。

## 后果与验证

- 新 Activity 可以在未来复用稳定端口，但不能因通用 Core 存在而自动进入 Catalog；
- 同一业务命令在 API/worker 重试下最多生效一次；
- Timer、Response、Result 和 Publication 各有明确状态所有者；
- 模块边界可通过依赖规则、OpenAPI、数据库迁移和集成测试验证；
- 延期模块不存在也必须由构建、导航、Schema 与 OpenAPI 负面检查证明。
