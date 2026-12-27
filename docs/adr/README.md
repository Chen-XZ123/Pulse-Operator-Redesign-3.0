# Architecture Decision Records

> 状态：索引已维护；各 ADR 按“已接受/发布阻断/外部依赖”管理
> 用途：记录会影响多份文档、难以轻易回滚或需要明确取舍的产品/技术决策。

当前可用于开发的 ADR 版本以 [`../DOCUMENTATION-BASELINE.md`](../DOCUMENTATION-BASELINE.md) 规定的 Git commit 与注释标签为准；`archive/superseded/` 内的 ADR 副本或上交包只属于历史证据，不参与当前决策解释。

## ADR 索引

| ID                                                                    | 决策                                                    | 状态                                                                                    | 影响范围                                                                            |
| --------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [0001](0001-separate-regulatory-gateway-and-new-api.md)               | 将课程监管网关与 New API 分离                           | 分层边界已接受；现行 New API 版本清单未固定，旧 `rc.23` 仅为历史研究                    | 监管网关、供应层、部署、凭证                                                        |
| [0002](0002-classroom-tool-technology-stack-and-deployment.md)        | Classroom Tool MVP 的技术栈与部署拓扑                   | 项目方已接受；部署/容量证据待产生                                                       | Web、API、数据库、实时、任务、存储、部署                                            |
| [0003](0003-anonymous-pulse-submission-boundary.md)                   | Anonymous Exit Pulse 一人一次与内容不可连接协议         | 项目方已接受；实现、安全审计与不可连接证据待产生                                        | 资格盲签、匿名内容、幂等、日志、故障恢复                                            |
| [0004](0004-display-name-round-semantics.md)                          | Display Name 的 Activity Instance 模型与锁定时点        | 粒度决定已接受；三模式与当前实例数量受 ADR-0021 限定                                    | 用户流程、参与模式、UI、API                                                         |
| [0005](0005-session-deletion-and-audit-boundary.md)                   | 会话永久删除、最低安全审计与 Clean Backup Epoch         | 项目方决策已关闭；G1 无决定阻断，Journal/Clean Epoch/恢复证据与学校批准阻断 CT-S19/G4   | 隐私、存储、运行、验收                                                              |
| [0006](0006-answer-wall-clustering-implementation.md)                 | 答题墙聚类的历史候选边界                                | 整体延期；不得部分实现 CT-S13，恢复需新 ADR/Slice/Gate                                  | 未来 discovery、规则/模型、人工复核                                                 |
| [0007](0007-anonymous-aggregate-learning-signals.md)                  | 学习困难信号的历史聚合方案                              | 整体延期；ADR-0021 取代当前范围与旧 Pseudonymous 语义                                   | 未来 discovery、聚合信号、隐私                                                      |
| [0008](0008-named-hand-raise-separation.md)                           | 数字举手的历史独立能力边界                              | 延期；旧 Named/独立 Session Tool 方案非当前规范，未来 Social Feed 需新 ADR              | 举手队列、隐私、教师响应、评价隔离                                                  |
| [0009](0009-pseudonymous-mode-and-exceptional-reidentification.md)    | 旧 Pseudonymous 例外追溯方案                            | 已取代；当前 Pseudonymous/Anonymous 由 ADR-0021/0003 定义，调查技术仅作候选             | 历史 telemetry、调查权限、告知                                                      |
| [0010](0010-wecom-mobile-web-as-mvp-student-client.md)                | MVP 学生端采用企业微信内响应式 Web，认证后显式 Check-In | 已接受；ADR-0021 增加 10 秒 QR 与成功回执                                               | 学生端、身份接入、签到入口、学校外部依赖                                            |
| [0011](0011-session-and-activity-dual-state-machines.md)              | Class Session 与 Activity Instance 使用双层状态机       | 双层模型已接受；当前仅零或一个 Exit Pulse，禁止多 Activity/重复启动                     | 会话、Exit Pulse、完成条件、学生路由与大屏                                          |
| [0012](0012-classroom-administrator-and-investigator-capability.md)   | Operator 权限与调查能力隔离                             | Admin/Teacher 共用 Operator；旧调查方案不进入当前实现，Anonymous 无重新识别例外         | 产品角色、未来调查约束、权限负面检查                                                |
| [0013](0013-assignment-is-course-level-not-classroom-activity.md)     | Assignment 属于 Course，不属于 Classroom Activity       | 领域边界保留；ADR-0021 将实现移出当前 MVP                                               | 作业导航、领域归属、文件存储、权限与留存                                            |
| [0014](0014-sandbox-snapshot-as-primary-assignment-submission.md)     | Assignment 主要提交 Sandbox Workspace Snapshot          | 延期；T-C02 已按 ADR-0021 关闭为 backlog                                                | Sandbox、作业 Artifact、身份、下载、删除与秘密排除                                  |
| [0015](0015-activity-core-and-session-tools.md)                       | 当前 Survey Core 与延期课堂能力分类                     | 当前只授权开发 Survey Core/Exit Pulse；旧 Round、Team、Session Tool 模型非当前规范      | Survey、Exit Pulse、未来 Activity 分类、负面范围检查                                |
| [0016](0016-modular-activity-runtime-boundaries.md)                   | Activity Runtime 采用模块化单体与明确状态所有权         | Core 保留；当前 Timing 固定为重复 `+1 分钟`，Competition/专属导出延期                   | Activity Core、Participation、Timing、Response、Result、Competition、交付层         |
| [0017](0017-documentation-hub-and-separate-development-workspaces.md) | 文档与契约中心、单一文档基线及两个独立开发工作区        | 已接受                                                                                  | 仓库职责、版本锚点、代码所有权、CI/部署、跨系统契约、后续迁移                       |
| [0018](0018-postgresql-persistence-transactions-and-sessions.md)      | PostgreSQL 持久化、事务与会话权威                       | 项目方已接受；Schema/索引压测待实现                                                     | 事务、幂等、并发、会话、迁移                                                        |
| [0019](0019-sse-bullmq-and-transactional-outbox.md)                   | SSE、BullMQ 与 Transactional Outbox                     | 项目方已接受；故障/容量证据待实现                                                       | 实时通知、任务、恢复、Timer                                                         |
| [0020](0020-s3-artifact-export-and-temporary-object-lifecycle.md)     | S3 ExportArtifact、导出与临时对象生命周期               | 项目方已接受；当前用于 Survey 导出，Assignment/Snapshot 延期，删除/备份受 ADR-0005 约束 | 导出、未来 Assignment/Snapshot、下载、备份                                          |
| [0021](0021-september-2026-narrow-scope-and-participation-modes.md)   | 2026-09-01 窄范围、三种参与模式与延期边界               | 已接受；老师最新意见已确认执行                                                          | Exit Pulse、权限、匿名、Timer、QR、延期范围                                         |
| [0022](0022-first-class-interaction-pilot-scope.md)                   | 恢复首课高频互动并保持有界交付                          | 项目方已接受；老师/学校正式准入待确认                                                   | 自动签到关闭、Survey 模板、Speed Networking、Live Poll、Learning Signal、Hand Raise |

当前范围先读 ADR-0021，再读 ADR-0022 的首课试点局部增补；随后读 ADR-0003 Anonymous 写入协议、ADR-0011 状态机限制、ADR-0002 总体栈、ADR-0018 数据/事务和 ADR-0019 实时/任务。ADR-0005 关闭删除与备份证明。ADR-0020 的 S3 边界为当前 Survey Export 与未来 Assignment 保留；ADR-0006 不属于当前实现 Gate，ADR-0007 只作为 Learning Difficulty Signal 的历史隐私护栏。

## 状态

- **提议**：正在讨论，不能作为实现基线；
- **已接受**：团队决定采用，相关文档和实现必须回写；
- **项目方已接受**：项目方已经决定采用，但不等于老师已经批准，也不等于已经产生实现或运行证据；
- **待老师复核**：项目方口径与现有老师材料存在需确认的范围或语义差异，只阻断 ADR 或审批登记指定的 Slice/Gate；
- **待实现验证**：技术边界可以实施，但压测、恢复、安全或运行证据尚未产生；
- **已拒绝**：保留理由，避免重复讨论；
- **已取代**：链接到后续 ADR；
- **发布阻断**：相关功能进入真实试点前必须决定并验证。

## 最小模板

```markdown
# ADR-NNNN：决策标题

> 状态：提议
> 日期：YYYY-MM-DD
> 决策人：[待填写]

## 背景

## 决策驱动因素

## 备选方案

## 决策

## 后果

## 验证与回滚

## 需要回写的文档
```

ADR 只记录决策及其理由，不复制 PRD 或实现细节。接受 ADR 后，必须更新 `docs/MVP-documentation-map.md` 和 `docs/mvp/traceability-matrix.md`。
