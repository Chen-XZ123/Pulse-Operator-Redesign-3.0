# ADR-0022：恢复首课高频互动并保持有界交付

> 状态：项目方已接受；老师/学校正式准入待后续演示与确认
> 日期：2026-08-25
> 决策人：项目方在本地产品验收后确认

## 背景

ADR-0021 为保证 2026-09-01 闭环，将 Speed Networking、Digital Hand Raise、Learning Difficulty Signal 和 Live Poll/Voting 延期。应用随后已交付动态签到、Exit Pulse、实时恢复、导出和对象存储的 Identified/Pseudonymous 本地演示。项目方现有约 70 小时，希望第一节课即可使用更丰富的高频互动，同时避免恢复全部历史 backlog。

## 决策驱动因素

- 第一节课需要 Speed Networking；
- 教师需要减少签到和重复建问卷的操作负担；
- 已交付 Survey Core、Outbox、SSE、generated client 和三端 Web，可复用而不重建通用 Activity 平台；
- 70 小时必须保留最终集成和真实缺陷修复时间；
- 不能把低概率生产硬化重新变成每个功能的前置门。

## 决策

1. 以 [`first-class-interaction-scope-addendum-2026-08-25.md`](../mvp/first-class-interaction-scope-addendum-2026-08-25.md) 为本轮项目方授权。
2. CT-S06、CT-S08、CT-S10、CT-S12 从 Deferred 改为本地首课试点 Planned；其余 CT-S09、CT-S11、CT-S13、CT-S14、CT-S17、CT-S18 保持 Deferred。
3. 不建立通用无约束 Activity JSON 平台：Live Poll 和 Learning Difficulty Signal 复用 Survey Core；Hand Raise 保持独立 Session Tool；Speed Networking 保留专属 Connection 事实。
4. Exit Pulse 的“每堂课最多一个”和完成门保持不变；Live Poll 使用独立 Instance 类型，不成为 Exit Pulse，也不阻断 ClassSession 完成。
5. `active + 30 minutes` 是迟到签到的服务端自动关闭规则。移除正常教师手动关闭，但保留安全撤销入口。
6. Speed Networking 采用 Identified + 短码双向确认；默认聚合和大屏隐藏姓名，无个人排名。
7. 四个 Goal 串行进入本地 main；每个 Goal 只有一个写代码 worker，使用 focused deterministic Gate 和一次新鲜只读 review。累计 root verify/smoke 只在 Goal 4 运行一次。

## 后果

- ADR-0021 仍约束角色、Anonymous、Assignment、QR、显式签到、Timer 和展示裁剪；只对本 ADR 列出的 Deferred Slice 局部取代。
- ADR-0011 的“当前仅 Exit Pulse”限制对 Live Poll/Speed Networking 局部放宽，但同一时刻可接收学生输入的课堂 Activity 必须保持唯一，避免学生入口歧义。
- ADR-0008 的历史独立 Hand Raise 状态可作为护栏，但不恢复旧 `Named` 产品术语，也不建设完整 Social Feed。
- Scope Guard 必须按 Goal 逐项精确放行；未授权 backlog 继续 fail-closed。
- 本轮通过不等于 G4、正式生产、学校批准或老师最终验收。

## 验证与回滚

- 文档 Gate 证明 ADR、实施计划、追踪矩阵、测试和 UI 路径一致；
- 产品 Gate 证明 Course-local authorization、幂等、自动截止、双端确认、实时恢复和三端展示裁剪；
- 回滚单个 Goal 时先停用其入口，再按提交逆序 revert；保留已确认事实，用 additive migration/forward correction 处理持久化变更。

## 需要回写的文档

- `docs/MVP-documentation-map.md`
- `docs/adr/README.md`
- `docs/mvp/approval-register.md`
- `docs/mvp/product-brief.md`
- `docs/mvp/implementation-plan.md`
- `docs/mvp/traceability-matrix.md`
- `docs/mvp/testing-and-acceptance.md`
- `docs/mvp/ui-information-architecture.md`
