> 团队入口更新（2026-11-12）：当前开发起点见 [团队开发基线](../DEVELOPMENT-BASELINE.md)。下文保留历史阶段与权威规则；其中进度和“当前”描述不代表最新应用状态。

# Vibe Coding 项目 MVP 文档地图

> 2026-09-12 并行开工准备：[三线交接包](parallel/2026-09-12/README.md) 固定 A 老师控制权、B 模板与归档、C 授课工作台的共同代码基线、边界和验收。TA 老师新设计已收到，用户明确暂不实施，覆盖下文此前的“等待老师反馈”状态。

> 2026-09-12 后续决策：[统一授课工作台、模板分组与归档管理](mvp/teaching-console-template-archive-2026-09-12.md) 已由项目方确认。模板仅在归档后再次确认才能永久删除；课堂本轮只增加归档与恢复。TA Werewolf 等待老师反馈。本次仅文档更新，尚未实施。

> 2026-09-12 局部需求更新：[老师控制权与 TA Werewolf 冻结决策](mvp/teacher-control-ta-werewolf-2026-09-12.md) 是本次计时、重开与游戏范围的优先依据，替代下文相冲突的旧计时限制；TA 游戏仅保留项目方方案，现等待老师反馈，暂不实施；不替代其他范围。需求已确认不等于实现、运行验证或学校批准，细节建议与未决项见该文 C 节。

> 状态：2026-08-25 首课互动增补已纳入项目方本地开发基线；由注释标签 `classroom-tool-docs-baseline-2026-08-25-first-class-interactions` 固定
> 目的：建立唯一开发文档入口，区分原始证据、项目方决定、老师复核、技术 ADR 和待实现验证；监管网关与研究材料作为独立附件。

## 1. 当前基线阅读顺序

1. [`DOCUMENTATION-BASELINE.md`](DOCUMENTATION-BASELINE.md)：三层文档权威、来源标签、Git 版本锚点和历史包规则；
2. [`mvp/teacher-confirmed-scope-resolution-2026-08-14.md`](mvp/teacher-confirmed-scope-resolution-2026-08-14.md)：2026-09-01 老师最新意见的执行裁决；
3. [`mvp/first-class-interaction-scope-addendum-2026-08-25.md`](mvp/first-class-interaction-scope-addendum-2026-08-25.md)：项目方在演示后的首课互动增量授权；
4. [`adr/0021-september-2026-narrow-scope-and-participation-modes.md`](adr/0021-september-2026-narrow-scope-and-participation-modes.md) 与 [`adr/0022-first-class-interaction-pilot-scope.md`](adr/0022-first-class-interaction-pilot-scope.md)：冻结基线及其局部增补；
5. [`mvp/submission-executive-summary.md`](mvp/submission-executive-summary.md)：当前闭环、主线 CT-S 与剩余外部条件；
6. [`mvp/approval-register.md`](mvp/approval-register.md)：已关闭决定、技术证据和外部依赖状态；
7. [`mvp/upstream-confirmed-baseline.md`](mvp/upstream-confirmed-baseline.md)：当前产品工作基线；
8. [`mvp/product-brief.md`](mvp/product-brief.md)：2026-09-01 MVP 与首课增补范围；
9. [`mvp/implementation-plan.md`](mvp/implementation-plan.md)：当前主线、恢复 Slice、Decision Gate 与退出证据；
10. [`mvp/traceability-matrix.md`](mvp/traceability-matrix.md)：需求、Slice、Gate、测试和实现证据状态；
11. 需要核对来源时再读 [`mvp/incoming-teacher-scope-2026-09-01.md`](mvp/incoming-teacher-scope-2026-09-01.md)、原始 [`MVP-range.docx`](MVP-range.docx) 与明确标为历史的旧摘要。

当前不生成 ZIP 发布包。`classroom-tool-docs-baseline-2026-08-25-first-class-interactions` 固定本轮项目方首课互动增补；旧标签与 2026-08-12 上交包继续作为历史证据，禁止覆盖或移动。

## 2. 两条交付线

| 交付线                  | 本轮地位         | 内容                                                                     |
| ----------------------- | ---------------- | ------------------------------------------------------------------------ |
| Classroom Tool 产品 MVP | 当前开发文档主线 | 动态 QR/WeCom、显式签到、可配置 Exit Pulse、完成/导出/删除、200 人和治理 |
| 监管网关 PoC            | 独立外部能力     | 模型准入、协议、凭证、额度、策略、审计和供应商中转                       |

两者不共享完成定义。课堂活动不自动进入监管事件库；网关代码/测试通过也不代表 Classroom Tool 已实现。

本仓库作为两条交付线的文档与契约中心，不再新增应用实现。Classroom Tool 是教学平台产品中的课堂模块，直接拥有 Course、RosterMember、ClassSession、Attendance 和 Survey 事实；Assignment 领域边界保留但当前延期。应用代码在独立 Git 仓库实现，MVP 不另建“教学平台 → Classroom Tool”课程/花名册同步系统。未来若物理拆分并改变数据所有权，另立 ADR。监管层—Sandbox—自用中转站使用另一个开发工作区，并只通过版本化契约联动。当前遗留监管网关 PoC 已弃用，不迁移、不作为兼容基线。

## 3. Classroom Tool 主文档

| 文件                                                                                | 当前作用                                       | 状态                                                              |
| ----------------------------------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| `mvp/submission-executive-summary.md`                                               | 给评审方的一页式当前范围、依赖和确认项         | 2026-08-14 开发基线；证据待产生                                   |
| `mvp/approval-register.md`                                                          | 老师最新范围、技术关闭、实现证据和外部依赖     | T-C01–T-C08 已关闭；实现与学校准入待完成                          |
| `mvp/teacher-confirmed-scope-resolution-2026-08-14.md`                              | 最新意见的逐项执行口径                         | 当前产品范围权威                                                  |
| `mvp/first-class-interaction-scope-addendum-2026-08-25.md`                          | 演示后的首课高频互动增量                       | 项目方已确认；老师/学校正式准入待确认                             |
| `mvp/teacher-review-brief-2026-08-14.md`                                            | 旧宽范围教师审阅说明                           | 已被取代；仅作历史指引                                            |
| `mvp/teacher-review-brief-2026-08-14.docx`                                          | 旧宽范围导出版（现含独立作废封面和水印）       | 已被取代；禁止继续发送或开发使用                                  |
| `mvp/incoming-teacher-scope-2026-09-01.md`                                          | 收到的 2026-09-01 Scope 工作副本               | 输入证据；冲突以后续逐条意见为准                                  |
| `mvp/teacher-scope-conflict-audit-2026-08-14.md`                                    | 新旧范围、ADR/CT-S 与视觉基线冲突审计          | 历史审计；P0 已由当前裁决关闭                                     |
| `mvp/teacher-confirmation-brief-2026-08-12.md`                                      | 旧 T-C01–T-C08 复核材料                        | 已被最新 Scope 取代                                               |
| `mvp/product-brief.md`                                                              | 当前窄范围产品 MVP                             | 老师最新意见回写基线                                              |
| `../Classroom_Tool_MVP_PRD_CN.md`                                                   | 当前闭环的紧凑 PRD                             | 老师最新意见回写基线                                              |
| `mvp/user-flows-and-state.md`                                                       | Operator/Student/Display 与 Exit Pulse 流程    | 当前工作基线                                                      |
| `mvp/domain-model-and-data.md`                                                      | 签到、Survey Core、三种参与模式与延期对象      | 当前工作基线                                                      |
| `mvp/ui-information-architecture.md`                                                | Operator/Student/Display 当前页面与旧稿降级    | 当前工作基线                                                      |
| `designpowers/briefs/2026-08-14-classroom-tool-frontend.md`                         | 三端前端 Design Brief、用户、约束与成功标准    | 项目方已批准                                                      |
| `designpowers/personas/2026-08-14-classroom-tool-personas.md`                       | 主要、边缘与压力 Persona 及能力谱系            | 结构已批准；真实用户研究待开展                                    |
| `designpowers/strategy/2026-08-14-classroom-tool-frontend-strategy.md`              | 三端前端设计原则、体验策略与取舍               | 进行中；原则已批准                                                |
| `designpowers/taste/2026-08-14-classroom-tool-frontend-taste.md`                    | 前端视觉参考、审美原则、质量标准与反面边界     | 项目方已批准                                                      |
| `designpowers/system/2026-08-14-classroom-tool-design-system.md`                    | 三端视觉系统、布局、组件与动效基线             | 视觉基线已冻结；旧四张稿只保留结构参考，当前 React/真机证据待产生 |
| `designpowers/system/classroom-tool.tokens.json`                                    | 全局、语义与组件三层设计 token                 | 明亮主题设计基线                                                  |
| `designpowers/specs/2026-08-14-classroom-tool-responsive-state-interaction-spec.md` | 当前三端断点、权威状态与交互规格               | 已按窄范围重写；正式 React、接口状态和真机证据待产生              |
| `designpowers/content/2026-08-14-classroom-tool-high-risk-ui-copy.md`               | 高风险文案研究                                 | 仅复用与当前签到/恢复/删除一致的条目；其他为 backlog              |
| `designpowers/reviews/2026-08-14-classroom-tool-frontend-critique.md`               | 旧视觉批评记录                                 | 历史设计证据，不证明当前窄范围已完成视觉验收                      |
| `designpowers/prototypes/classroom-state-review/index.html`                         | 旧 Teacher/Networking/Assignment 本地原型      | 仅供结构参考；禁止按其中功能与 Timer 文案实现                     |
| `../design-state.md`                                                                | 后续前端设计工作的共享状态、决策日志和开放问题 | Active                                                            |
| `mvp/product-api-contract.md`                                                       | 粗颗粒逻辑 API 和跨系统契约                    | OpenAPI-first 已确认；规范文件与生成客户端待开发                  |
| `mvp/technical-architecture.md`                                                     | 模块化单体、签到/Survey、导出存储和非功能边界  | 技术栈已由 ADR-0002/0018/0019/0020/0021 确认；证据待实现          |
| `mvp/privacy-consent-and-retention.md`                                              | 身份模式、telemetry、留存和删除                | 设计基线；外部批准与证据待取得                                    |
| `mvp/testing-and-acceptance.md`                                                     | 分层 Gate、200 人、签到、Exit Pulse 和删除验收 | 测试设计已建立；证据待产生                                        |
| `mvp/implementation-plan.md`                                                        | 当前主线、延期 CT-S、依赖和退出证据            | CT-S00 可立即开始；延期 Slice 不进入当前 Gate                     |
| `mvp/operations-and-class-runbook.md`                                               | 开课、故障、停止和复盘                         | 设计基线；运行演练待执行                                          |
| `mvp/rollout-and-feedback.md`                                                       | 分阶段试点、指标和回退                         | 设计基线；真实试点未开始                                          |
| `mvp/weeks-2-4-feature-specs.md`                                                    | 当前 Exit Pulse 规则与延期能力清单             | 当前工作基线                                                      |
| `mvp/traceability-matrix.md`                                                        | 需求—Slice—Decision Gate—验收映射              | 实现与运行证据为空                                                |

## 4. 决策和证据

- `docs/adr/`：不可轻易逆转的产品/架构决策；
- 技术/范围 ADR 阅读顺序：[`ADR-0021`](adr/0021-september-2026-narrow-scope-and-participation-modes.md) 冻结范围 → [`ADR-0022`](adr/0022-first-class-interaction-pilot-scope.md) 首课试点增补 → [`ADR-0003`](adr/0003-anonymous-pulse-submission-boundary.md) Anonymous 双域写入 → [`ADR-0002`](adr/0002-classroom-tool-technology-stack-and-deployment.md) 总体栈与 Compose → [`ADR-0018`](adr/0018-postgresql-persistence-transactions-and-sessions.md) PostgreSQL/事务/会话 → [`ADR-0019`](adr/0019-sse-bullmq-and-transactional-outbox.md) SSE/Outbox/BullMQ → [`ADR-0020`](adr/0020-s3-artifact-export-and-temporary-object-lifecycle.md) MinIO/S3/导出 → [`ADR-0005`](adr/0005-session-deletion-and-audit-boundary.md) 删除与备份证明；
- `docs/adr/0017-documentation-hub-and-separate-development-workspaces.md`：文档中心与两个独立开发工作区边界；
- `docs/research/wecom-classroom-identity-feasibility.md`：WeCom/小程序可行性证据；
- `docs/research/sandbox-workspace-snapshot-feasibility-2026-08-10.md`：2026-08-10 Sandbox 外部勘察记录和 Snapshot 可行性假设；当前标签不能独立重放其中的源码或运行观察；
- `docs/research/new-api-regulatory-gateway-feasibility.md`：基于 `QuantumNous/new-api` 固定历史版本的中转站/监管层边界研究；它不是当前部署版本证明；
- `review-input/extracted-20260810/vibe-coding-class`：标签外的本地工作副本，不属于当前文档基线，也不构成当前验证证据；其中的历史观察必须在 CT-S18 前用可复现的当前 Sandbox 源码、运行证据和版本化契约重新验证；
- 监管网关的 architecture/specs/operations/testing/legal/platform/research 文档保持原目录，不打乱 Classroom Tool 阅读顺序。

自建模型中转站确定基于 [`QuantumNous/new-api`](https://github.com/QuantumNous/new-api) 部署，但当前候选版本尚未固定。监管基础设施进入开发前，必须从实际候选部署建立可复现清单：精确 commit/tag、镜像 digest、本地修改、数据库迁移、Relay/管理接口、认证方式和黑盒协议测试版本；不得使用 `latest`。用户提供的预期源码位置为 `/opt/new-api`，但 2026-08-14 本文档工作环境中该路径仍不存在，因此历史研究中的 `v1.0.0-rc.23` / `0ab020…` 只能标识调研对象，不能作为现行部署、PoC 或生产验收版本。

## 5. 权威与变更顺序

```text
老师原始 DOCX
  + 老师反馈结构化摘要
        ↓
当前产品工作基线 / 审批登记
        ↓
Product Brief / 内部演练 PRD
        ↓
领域 + 流程 + 隐私
        ↓
UI + API + 架构
        ↓
实施 + 运行 + 测试 + 追踪
```

结构化摘要不能自动覆盖老师原始 DOCX。2026-09-01 Scope 与老师后续逐条意见是更新来源；项目方已明确冲突时以后续逐条意见为准，并通过 ADR-0021 形成当前执行口径。T-C01–T-C08 已关闭，不再作为待老师复核门。技术 ADR 已接受仍不等于实现或运行验证完成。

## 6. 当前剩余工作

1. 独立 Classroom Tool 应用工作区锁定本标签后，按四个 Goal 串行推进；
2. 为各 CT ID 回写代码、测试和真实证据状态；
3. 完成首课累计验收后再决定是否恢复其他 backlog；
4. G4 前补齐正式 WeCom、参与模式隔离、删除、联合恢复、容量、可访问性、观测与运行责任证据，并取得学校外部准入。

当前产品范围已由老师窄范围基线和项目方首课增补分层冻结。若跨对话或交给其他开发者，必须记录精确标签/commit；未由 ADR-0022 恢复的 Slice 不得顺带开发。文档完成不代表实现、老师最终验收或真实学校试点就绪。旧监管网关 PoC 的测试通过也不代表新监管基础设施进度。
