# 课程第 2–4 周互动能力说明

> 状态：2026-09-01 老师最新 Scope 回写；当前获准开发范围只含可配置 Exit Pulse。其余章节已移入 backlog，不是当前开发规格。
> 权威上游：[`teacher-confirmed-scope-resolution-2026-08-14.md`](teacher-confirmed-scope-resolution-2026-08-14.md)、[`ADR-0021`](../adr/0021-september-2026-narrow-scope-and-participation-modes.md)

## 1. 当前开发规格：可配置 Exit Pulse

Exit Pulse 是当前 Catalog 唯一可启动的 Activity Definition。它复用 Survey Core，但本次只服务课堂结束前的反馈闭环，不扩张为课程级问卷平台。

每场 Class Session 最多创建一个 Exit Pulse。教师在 Class Session 为 `active` 时创建并打开；Open 命令冻结：

- 题目顺序、题干、选项、校验和必答/选答；
- `opens_at`、`closes_at`；
- `Identified / Pseudonymous / Anonymous` 参与模式；
- `teacher_private / class_aggregate / moderated_publish` 结果可见性。

题型白名单：single choice、multiple choice、scale、ranking、free text。

每名合资格学生对每道题最多有一份当前有效响应。Identified/Pseudonymous 是否允许 Open 期间修改由冻结配置决定；Anonymous 按 ADR-0003 只允许一次完整提交且提交后不可改答。写命令使用 Attempt/幂等键；重复请求不得产生重复响应。请求结果不明时，Identified/Pseudonymous 查询同一 Attempt，Anonymous 使用同一 capability/content Attempt 和内容重放取回 opaque receipt；不得创建新提交。

Timer 以 PostgreSQL 的 `closes_at` 为权威。教师唯一运行中控制是可重复点击的 `+1 分钟`；每次明确点击使用新的幂等键，网络重试复用原键。不存在暂停、继续、重置、提前结束、自定义时长或其他固定加时。

到期后 Instance 才能进入 `locked`，最终投影成功后才能从 locked 进入 `closed`；Operator 不能提前锁定或关闭。Class Session 只能在 Exit Pulse 已 `closed` 或从未创建时完成；完成命令原子生成不可变 Frozen Result Revision 1。完成后的获准 Attendance Correction 生成新修订。导出必须引用明确修订号并生成新对象，不覆盖旧导出。

## 2. 参与模式与展示

- `Identified`：业务响应保留 Account/RosterMember 关联；结果是否显示姓名由独立展示策略决定。
- `Pseudonymous`：系统与获准 Admin/Teacher 保留身份映射；同伴与公开投影只见本次 Display Name。
- `Anonymous`：Eligibility Domain 盲签一次性 capability，Content Domain 无 Cookie 接收回答；两域不得共享连接键、请求/trace ID 或精确时间，业务内容不得提供按学生查询的身份关联。

模式必须在学生填写前明确告知，并由 Open 命令与题目、截止时间和结果可见性一起原子冻结；Open 后即使尚无任何响应，也不得修改。参与模式不等于结果发布范围；即使是 Identified，也不能自动向全班公开逐人回答。

## 3. 最小验收

| ID | 核心行为 |
|---|---|
| CT-MVP-PULSE-001 | 五种题型、配置冻结、必答/选答和服务端校验 |
| CT-MVP-PULSE-002 | Identified/Pseudonymous/Anonymous 的存储、查询、日志和导出边界 |
| CT-MVP-PULSE-003 | 幂等提交、结果不明恢复、截止拒收和 SSE 丢失后的 REST 恢复 |
| CT-MVP-PULSE-004 | 只存在可重复幂等 `+1 分钟`，无其他 Timer 控制 |
| CT-MVP-PULSE-005 | locked/closed、完成时 Frozen Result Revision 1、版本化导出与删除 |

所有用例还必须覆盖越权、重复、断线、Redis 清空、worker 延迟、敏感内容不进入日志，以及 Anonymous 无身份查询路径。

## 4. 延期能力

以下能力保留历史研究和领域边界，但不进入当前 OpenAPI、数据库 Schema、导航、Catalog、Gate 或实现任务：

- Speed Networking：未来采用 Identified；默认对同伴、大屏和聚合视图隐藏姓名；不做个人排名或 Top Performers；
- Digital Hand Raise：未来优先作为 Classroom Social Feed 的组成能力重新设计；
- Random Student Selection；
- Learning Difficulty Signal；
- Anonymous Questions；
- Live Poll/Voting 的其他课堂用途；
- Answer Wall：现有说明未获老师理解，必须先用具体教学示例重新做需求澄清；
- Speed List / 拼手速；
- Assignment、文件上传、Sandbox、Workspace Snapshot、ProjectTeam 和自动/AI 评价。

延期不是“代码已实现但暂不上架”。未来恢复任一能力时，须先重开对应需求、ADR、Slice 和 Gate，再将版本化契约加入当前基线。
