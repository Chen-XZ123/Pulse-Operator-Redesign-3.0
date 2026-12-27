# ADR-0007：学习困难信号的历史聚合方案

> 状态：已延期；ADR-0021 取代当前范围和旧 Pseudonymous 语义
> 日期：2026-08-08；2026-08-14 按窄范围封存
> 决策人：未来恢复时重新确认

> **规范性取代说明**：Learning Difficulty Signal 不属于 2026-09-01 MVP。旧方案把学生界面 “Anonymous” 映射成 ADR-0009 的旧 Pseudonymous 语义，不能继续用于设计、Schema、API、告知或测试。当前三种模式只有 `Identified / Pseudonymous / Anonymous`，定义以 ADR-0021、ADR-0003 和 ADR-0004 为准。

## 历史背景

早期老师材料提出“太快了”“没听懂”“需要一个例子”等学习困难信号，希望低摩擦地帮助教师调整课堂。项目曾选择独立的聚合型活动，并考虑让每名学生保留一个可替换的当前信号。老师最新 MVP 范围只保留 Exit Pulse，因此该决定现已成为未来 discovery 素材，而不是当前实现授权。

## 历史候选行为（非规范性）

未来若重新讨论，可以重新验证以下候选：

1. 固定选项而非强制自由文本；
2. 每名参与者在开放期只有一个当前信号，再次选择替换而非累计；
3. 教师只看班级数量和趋势，不出现逐人处理队列；
4. 大屏只在满足公开结果门槛后显示聚合；
5. 信号不进入出勤、参与评分、能力判断或长期学生画像；
6. 数字举手、匿名提问和学习困难信号保持不同的数据用途。

这些行为和过去对 Pseudonymous 的选择均未被当前范围接受。尤其不能再使用“界面写 Anonymous、内部实际 Pseudonymous”的做法。

## 恢复条件

恢复该能力必须建立新 Slice/Gate，并重新决定：

- 它是独立 Activity、Social Feed 能力还是 Exit Pulse 配置；
- 采用 Identified、Pseudonymous 还是 Anonymous，以及结果可见性；
- 若采用 Pseudonymous，获准 Admin/Teacher 读取映射的目的、入口与审计；
- 若采用 Anonymous，是否能在“替换当前信号”的需求下仍满足 ADR-0003 的不可连接协议；
- 聚合门槛、留存、删除、课堂响应方式与 200 人容量。

未完成上述决定前，不得创建 Catalog 条目、Schema、Endpoint、导航、视觉 handoff 或当前测试；也不得复用 ADR-0009 的受控调查 telemetry 作为默认实现。

## 当前后果

- 当前唯一 Activity 仍为可配置 Exit Pulse；
- CT-S10 整体延期，不计入当前主线进度；
- 旧学习信号原型只能保留为历史素材；
- 如已有误建入口，应从 Catalog 和发布构建下架，不迁移或采集真实学生数据。

## 需要回写的文档

- `docs/mvp/approval-register.md`
- `docs/mvp/product-brief.md`
- `docs/mvp/implementation-plan.md`
- `docs/mvp/traceability-matrix.md`
- `docs/mvp/ui-information-architecture.md`
