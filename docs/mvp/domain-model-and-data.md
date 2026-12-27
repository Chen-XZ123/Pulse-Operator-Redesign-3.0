# Classroom Tool 领域模型与数据边界

> 状态：2026-08-25 首课互动增补；在既有课堂、签到、Survey Core 与 Exit Pulse 上增加有界互动对象

## 1. 核心对象

### 1.1 身份与权限

- **Account**：已认证登录主体，不内嵌可自选全局角色。
- **IdentityBinding**：WeCom/非生产认证主体到 Account 的唯一当前绑定。
- **Course**：课程边界。
- **CourseMembership**：Account 在 Course 中的授权事实；MVP 将 Admin/Teacher 映射到相同 `course_operator` 能力集合，Student 映射为 `roster_member`。
- **RosterMember**：学生在单个 Course 的成员资格与花名册事实。
- **ServerSession**：PostgreSQL 权威的登录会话；Redis 只缓存。
- **AuthorizedInvestigator（历史/延期）**：旧 Pseudonymous 调查方案中的校级职责，不属于当前 Operator API、Schema 或 Anonymous 来源查询路径。

### 1.2 课堂与入口

- **ClassSession**：`draft/check_in_open/active/completed`；进入 active 时固定 `late_check_in_closes_at = activated_at + 30 minutes`，到点关闭入口但不新增或回退 ClassSession 状态。
- **JoinTicketFamily**：单场课堂的入口族，支持主动撤销。
- **RotatingJoinToken**：按 10 秒时间桶签名的 QR 表示；只接受服务端当前及前两个桶，不持久化为每 10 秒一行记录。
- **JoinFlowHandle**：有效扫码兑换后签发、最长 5 分钟并绑定 ClassSession 与浏览器流程 nonce 的短期句柄，让 OAuth/Check-In 可跨 QR 时间桶完成。
- **ClassroomAccessCode**：较稳定、可撤销的手工/无障碍回退表示。
- **AttendanceRecord**：RosterMember 在 ClassSession 的当前出勤事实；active 前成功 Check-In 为 `present`，active 后仅在迟到入口开放时为 `late`，并保存服务端时间与必要纠正链。
- **SessionParticipant**：成功 Check-In 后的课堂参与资格，用于恢复；不依赖原 QR。
- **DisplayGrant**：单场课堂的短期只读大屏授权。

### 1.3 Survey Core 与 Exit Pulse

- **SurveyDefinition**：Course 范围可复用问卷定义；获准用途为 Exit Pulse、Live Poll 和 Learning Difficulty Signal。
- **SurveyQuestion**：题目、类型、必答/选答与显示顺序。
- **SurveyOption**：选择题/排序题的稳定选项。
- **ExitPulseInstance**：SurveyDefinition 在 ClassSession 中的唯一结课运行快照；每场最多一个，状态为 `lobby/open/locked/closed`。
- **SurveyConfigurationSnapshot**：Open 时冻结的问题、选项、校验、`opens_at/closes_at`、参与模式和结果可见性。
- **SurveyAttempt**：Identified/Pseudonymous 的一次逻辑提交尝试及 `pending/confirmed/unknown/rejected` 接收状态；幂等键避免重复。Anonymous 使用独立 AnonymousContentAttempt。
- **SurveyResponse**：已确认业务响应；内容采用题型专属表/约束，不使用无约束 JSON 作为唯一权威。
- **AnonymousEligibilityIssuance**：Eligibility Domain 中的资格签发事实，只含 RosterMember、公开 Activity scope、盲化请求 digest 与可重放盲签响应；不含未盲化 capability、内容 Attempt/Response 或内容回执。
- **AnonymousContentAttempt**：Anonymous Content Domain 中的无身份内容尝试，只含公开 scope、capability nullifier、随机内容 Attempt、Response、opaque receipt 与内容 Outbox；不含 Account/RosterMember、资格侧键或精确逐条时间。
- **SurveyResultProjection**：按身份和可见性策略生成的教师私有、班级汇总或审核后公开投影。
- **FrozenResultRevision**：ClassSession 完成时生成的不可变签到/Exit Pulse 结果修订。
- **ExportArtifact**：明确引用 FrozenResultRevision 的导出元数据；若生成文件，字节遵循 S3 API 边界。

### 1.4 首课互动

- **SpeedNetworkingInstance**：active ClassSession 中一次 Identified 自由交流活动。
- **NetworkingPairCode**：绑定 Instance 与发起 RosterMember 的短期伙伴确认码，不是课堂入口或登录凭证。
- **NetworkingConfirmation**：某端对伙伴码的幂等确认事实；双方确认后收敛为唯一 Connection。
- **NetworkingConnection**：两名 RosterMember 在单个 Instance 中的唯一无向连接；默认投影不公开姓名或个人次数。
- **LivePollInstance**：复用 SurveyDefinition/Snapshot/Attempt/Response/Projection 的课堂即时问卷；不受 Exit Pulse 每场唯一约束。
- **LearningSignalInstance**：使用预置 SurveyDefinition 的聚合学习困难信号；不输出个人选择。
- **HandRaiseItem**：单个 RosterMember 在 active ClassSession 中的唯一当前队列项，可 raised/acknowledged/served/cleared 或由学生撤回。

## 2. 题型

MVP Survey Core 支持：

- `single_choice`
- `multiple_choice`
- `scale`
- `ranking`
- `free_text`

每种题型有明确校验，不允许客户端提交配置快照中不存在的 option、越界 scale、重复 ranking 项或超长文本。开放后修改 SurveyDefinition 不影响已有 Instance。

## 3. 参与模式

`ParticipationIdentityMode` 与 `ResultVisibilityPolicy` 是两个字段，均在 Open 前冻结。

### 3.1 Identified

- SurveyResponse 可直接关联 RosterMember；
- 获准 Admin/Teacher 可按用途读取身份；
- 大屏、同伴和普通聚合默认不显示姓名；公开姓名需要未来显式策略，当前 Exit Pulse 不提供。

### 3.2 Pseudonymous

- 系统和获准 Admin/Teacher 保留 Response 到真实身份的受控映射；
- 同学只看到学生选择并冻结的 Display Name；
- 业务查询、导出和审计必须按权限裁剪，不得因大屏发布泄露映射。

### 3.3 Anonymous

- Response 内容域不保存 Account、RosterMember、AttendanceRecord、SessionParticipant 或可逆映射；
- 一人一次资格使用 ADR-0003 的盲签 capability；资格签发与内容提交位于独立 Schema/访问模块且无产品查询连接键；
- 日志、trace、Outbox、幂等记录和导出不得保存可把内容反查到学生的字段；
- 当前 Anonymous 只允许一次完整提交且不可改答；已保存 receipt 或完整重放元组可确认原提交，两者均不可用时不提供按身份恢复或补发；
- 系统只能给出班级汇总或匿名内容，不提供日常或调查重新识别路径。

旧 `Named/Confidential/Pseudonymous/Strict Anonymous` 是历史术语，不得进入新 UI 或新 OpenAPI。迁移实现应显式转换，不能按字符串重命名。

## 4. 关系

```text
Course
├─ CourseMembership ─ Account ─ IdentityBinding
├─ RosterMember ─ Account
└─ ClassSession
   ├─ JoinTicketFamily ─ RotatingJoinToken / JoinFlowHandle / AccessCode
   ├─ AttendanceRecord / SessionParticipant
   ├─ DisplayGrant
   └─ ExitPulseInstance ─ SurveyConfigurationSnapshot
      ├─ SurveyQuestion / SurveyOption snapshot
      ├─ Identified/Pseudonymous: SurveyAttempt → SurveyResponse
      ├─ Anonymous Eligibility Domain: AnonymousEligibilityIssuance
      ├─ Anonymous Content Domain: AnonymousContentAttempt → SurveyResponse
      └─ SurveyResultProjection

ClassSession completed → FrozenResultRevision → ExportArtifact
```

## 5. 状态与并发不变量

- 一个 RosterMember 在一个 ClassSession 最多一个当前 AttendanceRecord；重复 Check-In 返回同一事实。
- `present/late` 只按 Check-In 事务观察到的 ClassSession 状态裁决；客户端时间和之后关闭/修改入口不能改写原事实。
- QR 时间桶轮换不创建新 ClassSession，不使既有 SessionParticipant 失效。
- `(class_session_id, purpose=exit_pulse)` 唯一；一个 ExitPulseInstance 只有一个冻结配置版本，Open 后不可改身份模式、题目或可见性。
- `+1 分钟` 使用 Instance 版本与幂等键，在事务中更新 `closes_at`；同一请求重放不重复加时。
- SurveyResponse 只有服务端完整接收并通过校验后才 confirmed；截止后拒绝写入。
- open 只能在 `now >= closes_at` 后幂等转 locked；即使 worker 延迟，Response Intake 仍按截止拒收。closed 只能从 locked 且最终投影成功后进入。
- Anonymous EligibilityIssuance 与 ContentAttempt/Response 不共享 token、Attempt、request/trace ID、精确时间或业务连接键；两个事务各自在所属域原子提交。
- `complete_session` 与唯一 Instance close/Attendance Correction 争用同一 ClassSession 串行化点；唯一 Exit Pulse 已 closed 或从未创建时才生成 revision 1。completed 后 Attendance Correction 携带 expected_revision 并生成不可变 revision n+1。

## 6. 数据权威

| 事实                                                 | 权威                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------ |
| Account、Membership、Roster、Session、Attendance     | PostgreSQL                                                   |
| Survey 配置快照、Attempt、Response、Result、Revision | PostgreSQL；Anonymous 资格域与内容域使用独立 Schema/访问角色 |
| 登录/授权缓存、SSE 广播                              | Redis，可丢失并重建                                          |
| 延迟锁定、导出、删除任务                             | PostgreSQL 业务状态 + Outbox；BullMQ 仅执行                  |
| 导出文件字节                                         | S3 API；PostgreSQL 保存元数据与引用                          |

## 7. 留存与删除

ClassSession 删除覆盖入口、Attendance、SessionParticipant、DisplayGrant、Exit Pulse 配置快照、Attempt、Response、投影、Frozen Revision、导出对象/授权、缓存、相关日志与受控备份副本。删除证明与 Clean Backup Epoch 按 ADR-0005。

Anonymous 内容的删除不能留下可反查身份的产品墓碑。安全证明只保存不可连接的批次级事实。

## 8. 延期对象

ActivityRound、ParticipantLease、ActivityTeam、AnswerWallCluster、Competition、Assignment、SandboxBinding、SnapshotAttempt、AssignmentArtifact、ProjectTeam、WorkMode、AuthorizedInvestigator、ReidentificationCase 和 Pseudonymous Source Telemetry 均不是当前 Schema 的实现要求。NetworkingConnection 与 HandRaiseItem 只按 ADR-0022 的有界语义进入首课试点。当前 `ExportArtifact` 只服务 Survey 导出；其余延期对象的历史定义只作 backlog 参考。

`ActivityTeam` 与未来 `ProjectTeam` 必须保持不同：前者是单次课堂活动临时组，后者是课程级跨工作项稳定小组。Assignment 调研完成前不增加无消费者字段。
