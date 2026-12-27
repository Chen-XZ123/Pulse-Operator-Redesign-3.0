# Classroom Tool 产品 API 契约

> 状态：2026-08-14 窄范围逻辑契约；CT-S00 建立 OpenAPI 治理与生成链，各业务 Slice 冻结其拥有的精确 HTTP 路径和 Schema

## 1. 调用方与授权

- Admin/Teacher 共用 `course_operator` 能力集合和 Operator Web；标签本身不授权。
- Student 只能以当前 Account 和 Course/RosterMember 资格访问本人入口、签到和 Exit Pulse。
- Classroom Display 只使用单场 DisplayGrant 读取获准投影。
- 当前 API 不定义 Authorized Investigator、案件或 Anonymous 来源调查调用方。
- 所有业务写命令走 HTTP，SSE 只发送投影失效通知。常规命令使用服务端 Cookie Session、CSRF、防重放和幂等；Anonymous 内容提交是 ADR-0003 规定的无 Cookie 独立边界，只接受盲签 capability，不能解析普通登录会话。

## 2. 动态入口、认证与签到

### 2.1 Operator 命令

- 创建/开放/关闭 ClassSession Check-In；
- 获取当前 Launch Package：10 秒 QR 表示、短链接、访问码和服务器时间；
- 主动撤销 JoinTicketFamily 或 DisplayGrant；
- 读取聚合签到状态，不提供代学生 Check-In。

### 2.2 动态 QR 兑换

QR 携带签名时间桶 Token。兑换命令：

- 只接受服务端当前桶及前两个 10 秒桶；更早和未来桶拒绝；
- 验证 ClassSession 和入口状态；
- 返回最长 5 分钟、绑定 ClassSession 与浏览器流程 nonce 的 JoinFlowHandle，不写 Attendance；
- Token 过期返回稳定 `join_token_expired`，客户端提示重新扫描；
- 同一有效 Token 的并发兑换不能产生越权或跨课堂句柄。

### 2.3 OAuth 与 Check-In

OAuth callback 只建立 Account ServerSession，不消费出勤资格。Check-In 命令同时接收当前 Account、JoinFlowHandle/获准回退入口和幂等键，在一个事务中：

1. 验证 IdentityBinding、CourseMembership/RosterMember；
2. 验证入口、ClassSession 和 Check-In 状态；
3. 按 `ClassSession + RosterMember` 创建或读取 AttendanceRecord；
4. ClassSession 进入 active 前写 `present`；active 后仅在迟到入口仍开放时写 `late`；返回服务端 `recorded_at`；
5. 建立/恢复 SessionParticipant；
6. 写入 Outbox 投影失效事件。

学生 UI 只有收到 confirmed 响应或随后读取到同一权威事实时才能显示“已签到”。

## 3. Class Session

Operator 逻辑命令：

- create / update draft
- open / close check-in
- activate
- complete
- append Attendance Correction
- delete

`activate` 是从 check_in_open 到 active 的单向命令。active 阶段的迟到入口由 JoinTicketFamily/entry 状态独立控制；关闭迟到入口不改变 ClassSession 状态，也不允许重新打开已完成课堂。

`complete` 使用 `expected_version`，要求该场唯一 ExitPulseInstance 已 closed 或从未创建，并原子生成 FrozenResultRevision 1。completed 后的 Attendance Correction 必须携带 `expected_revision`，追加纠正事实并原子生成 revision n+1；不得覆盖旧 Attendance 或旧修订。删除遵循 ADR-0005 的 Journal 与在线立即失效。

## 4. Survey Definition 与 Exit Pulse Instance

### 4.1 Survey Definition

Operator 可以创建/修改 SurveyDefinition、题目和选项。题型：

- single_choice
- multiple_choice
- scale
- ranking
- free_text

修改命令校验顺序、必答、选项唯一性、scale 边界、文本上限和并发版本。Definition 修改不影响已经冻结的 Instance。

ADR-0022 增加 Course 范围的模板列表、读取、创建、更新和复制用途。题目数量不固定但保存时至少一题，题型可以重复；模板 API 不引入第二套 JSON Schema。Live Poll/Learning Difficulty Signal 与 Exit Pulse 共用 Definition 结构，但创建各自 Instance。

### 4.2 Exit Pulse Instance

逻辑命令：

- create from SurveyDefinition
- update lobby configuration
- open
- add one minute
- close after locked review
- publish approved projection（仅配置允许时）

每个 ClassSession 最多一个 ExitPulseInstance，由数据库唯一约束强制；重复 create 的同一幂等请求返回原实例，不同请求返回稳定 `exit_pulse_already_exists`。Open 命令冻结题目/选项/校验、`opens_at/closes_at`、`Identified/Pseudonymous/Anonymous` 和结果可见性。不存在暂停、继续、重置、提前结束、自定义或其他固定加时命令。

当前 Anonymous 只允许一次完整提交且提交后不可改答；Open 配置若同时选择 Anonymous 和响应修改能力必须拒绝。需要可追溯改答时应在 Open 前选择 Identified/Pseudonymous，不能给 Anonymous 增加身份恢复例外。

`add_one_minute` 必须包含 `expected_version` 和 `Idempotency-Key`。服务端在事务中从当前 `closes_at` 增加 60 秒；同一键重放返回同一新截止，不再次增加。每次新的明确点击使用新键。

系统 `lock_due_instance` 只能在服务端 `now >= closes_at` 时把 open 幂等转换为 locked；Response Intake 无论 worker 是否已落状态，都按 `closes_at` 拒绝迟到响应。Operator 的 close 命令只接受 locked 且最终投影已成功的 Instance；open 不能提前 close。

## 5. Survey Response Intake

Identified/Pseudonymous 的 Student 提交携带：

- ExitPulseInstance / 配置版本；
- 题型专属答案；
- 一个逻辑 Attempt ID；
- Idempotency-Key；
- 参与资格证明。

服务端在一个事务中执行授权、Instance 状态/版本、截止、幂等、题型校验、资格检查、Response 写入和 Outbox 写入。返回：

- `confirmed`：稳定 Response receipt 和服务器接收时间；
- `rejected`：稳定原因，例如 locked、invalid_answer、not_eligible；
- 网络结果不明由客户端显示 `unknown`，并以 Attempt ID 查询同一次提交。

不得提供“unknown 后创建新 Attempt”的快捷分支。

Anonymous 不使用上述认证事务，而按 ADR-0003 固定为两个不能连接的数据域：

1. 已认证客户端先向 Eligibility Domain 发送盲化 capability 请求；资格事务只验证 Course/Roster/Instance、一人一次和签发幂等，不接收回答，也看不到解盲后的 capability；
2. 客户端随后向独立 Anonymous Content 入口发送公开 scope、解盲 capability、随机 `content_attempt_id` 与回答；该入口拒绝 Cookie、Authorization、身份 header、上游 trace/request ID 和资格侧幂等键；
3. Content Domain 在自己的事务中验证 capability、配置/状态/截止、nullifier 唯一性和内容幂等，并原子写入 Content Attempt、Response、内容 Outbox 与 opaque receipt；这些记录均不含身份或资格侧连接键；
4. 内容事务使用精确服务端时钟裁决截止，但 Anonymous 响应不返回或持久化逐条精确接收时间。`confirmed` 只返回 opaque receipt 与必要的配置/结果版本；若批准时间统计，只能使用不可与资格侧逐条对齐的粗粒度桶；
5. 结果不明时，客户端以同一 capability、`content_attempt_id` 和内容重放来取回原 receipt；不得按 Account 查询、补发资格或创建新内容 Attempt。

### 5.1 身份模式存储

- Identified：Response 按获准用途关联 RosterMember；
- Pseudonymous：Response 关联受控 pseudonym 映射，普通公开投影不含真实身份；
- Anonymous：资格签发和 Response 内容按 ADR-0003 分域；Content Attempt/Response/幂等/Outbox/日志/trace/导出不得包含 Account/RosterMember、资格侧键或可逆连接键。

Anonymous 的“一人一次”不能通过把 Account ID hash 后直接写到 Response 行实现。

## 6. Result、导出与大屏

Operator 读取按权限裁剪的数量、教师私有结果、班级汇总和待发布投影。大屏只读取 DisplayGrant 允许的投影，不访问原始 Response。

导出命令必须指定 FrozenResultRevision；生成任务通过 Outbox/BullMQ，文件引用遵循 S3 API。导出字段按参与模式裁剪，Anonymous 不得包含身份、加入顺序、精确网络字段或可连接审计键。

## 7. SSE 与恢复

SSE 事件只包含 `course/session/projection + version` 等失效通知。客户端在首次连接、重连、版本跳跃或轮询降级时重新读取 REST 快照。每次建连重新验证 Account/Membership 或 DisplayGrant。

Redis 丢失不丢业务事实；API 从 PostgreSQL 重建授权/会话投影，Outbox Relay 恢复未投递任务。

## 8. 稳定错误

至少包括：

- unauthenticated / forbidden / membership_inactive
- join_token_expired / join_flow_invalid / check_in_closed
- already_checked_in
- instance_not_open / instance_locked / stale_version
- exit_pulse_already_exists / close_before_due / result_projection_not_ready
- invalid_question / invalid_option / invalid_answer
- submission_unknown / attempt_not_found
- anonymous_eligibility_already_issued / anonymous_capability_already_consumed / anonymous_submission_closed
- display_grant_expired
- deletion_pending

错误响应不得向无资格者泄露 Course/ClassSession 是否存在。

## 9. 延期契约

ADR-0022 已授权 CT-S06 Speed Networking、CT-S08 Digital Hand Raise、CT-S10 Learning Difficulty Signal 和 CT-S12 Live Poll/Voting 在各自 Goal 中以 source-first OpenAPI 引入。本文不预设最终 operationId；应用 Spec 必须先冻结 Course/ClassSession scope、Idempotency-Key、expected_version、错误码和 generated-client consumer。

Random Student Selection、Anonymous Questions、Answer Wall、Speed List、Assignment、Sandbox、Snapshot、Assignment Artifact 和 ProjectTeam 的旧逻辑契约仍不进入 OpenAPI。当前 `ExportArtifact` 只服务 Survey 导出。

## 10. 分 Slice 契约产物

- **CT-S00**：建立 OpenAPI source of truth、生成客户端、兼容性检查、通用错误信封、`Idempotency-Key`/`expected_version` 规则和版本治理；不预建延期功能端点，也不假装已冻结尚未实现的业务 Schema；
- **CT-S02**：冻结 Account/Session/Course Membership 权限矩阵与认证契约；
- **CT-S03**：冻结 SSE Projection Invalidation 事件 Schema 与 REST 恢复约定；
- **CT-S04**：冻结动态 QR 时间桶/宽限测试向量、OAuth/显式 Check-In、ClassSession 和 DisplayGrant 契约；
- **CT-S05**：冻结 Survey/Exit Pulse、三种参与模式与响应负面契约。ADR-0003 的公开 scope、盲签 capability 套件/库、签发/内容分域、无 Cookie 内容入口和 opaque receipt 线格式必须在 Anonymous endpoint 合入前通过安全评审；
- **CT-S15/CT-S16**：冻结 FrozenResultRevision、ExportArtifact、生成任务和短期下载授权契约。
- **CT-S06**：冻结短期伙伴确认码、双端确认、唯一 Connection、聚合 snapshot 和 SSE scope；
- **CT-S08/10/12**：分别冻结 Hand Raise 队列、Learning Signal 预置 Survey、Live Poll 多 Instance 与三端 snapshot；不得用一个通用无约束 Activity payload 代替专属契约。
