# ADR-0018：PostgreSQL 持久化、事务与会话权威

> 状态：项目方已接受；Schema、索引与并发压测待实现
> 日期：2026-08-13
> 决策人：教学平台开发负责人

## 背景

Classroom Tool 的状态、截止、幂等、一次资格、完成态窄纠正和会话撤销都需要可审计的强一致性边界。MVP 是成熟版本第一阶段，不能用 SQLite、内存会话或只依赖 Redis 的角色声明作为临时实现。

## 决策驱动因素

- 除 ADR-0003 明确拆分的 Anonymous 资格签发/内容提交外，一个领域命令在其所属数据域内原子完成授权或能力验证、状态/版本检查、幂等、业务写入和任务意图；
- Redis 丢失后仍能恢复会话、授权和任务；
- 支持 200 人集中签到/提交、唯一资格和并发状态转换；
- 支持前向兼容迁移和未来多 API/worker 副本。

## 备选方案

- **PostgreSQL + Drizzle/SQL（采用）**：事务、约束、锁和迁移可审计；
- **Prisma**：开发体验成熟，但复杂 SQL/锁仍需下沉，未选；
- **SQLite**：单机简单，但并发、迁移和成熟部署不匹配，拒绝；
- **Redis 会话权威/JWT 角色权威**：撤销、审计和恢复依赖易失状态，拒绝。

## 决策

- PostgreSQL 保存领域状态、幂等记录、Transactional Outbox、任务业务状态、服务端会话和必要审计；
- Drizzle 管理类型化 Schema 与迁移；复杂唯一/检查约束、部分索引、行锁和 PostgreSQL 原生能力使用受版本管理的显式 SQL；
- Identified/Pseudonymous 领域写命令在单一事务中完成：读取当前 Account/IdentityBinding/Course Membership，验证状态与预期版本，消费幂等键，写业务事实，并追加必要审计和 Outbox。Anonymous 严格使用 ADR-0003 的资格签发事务与无身份内容事务，禁止把认证授权和 Response 写入合并成一个事务；
- ClassSession、ExitPulseInstance 和 FrozenResultRevision 使用单调版本进行乐观并发控制；Attendance、每场唯一 Exit Pulse、响应幂等和 Anonymous capability nullifier 等不变量由数据库唯一约束保证；争用强的任务领取或状态切换使用行锁；
- active 阶段的 Attendance 纠正必须与 `complete_session` 争用同一个 ClassSession 串行化点：事务先锁定 ClassSession 行（或以同一 `command_version` 执行等价 CAS），再按固定顺序读取/修改纠正事实和结果投影，最后重新校验 Session 状态。若纠正先提交，完成命令必须读取它并纳入 `revision 1`；若完成先提交，原 active 纠正事务必须在写入任何事实前因状态已变为 `completed` 而整体拒绝，调用方重新读取当前修订并以完成态命令、`expected_revision` 和新的幂等尝试重试。不得出现 revision 1 已提交后仍有不生成 `revision n + 1` 的 active 纠正落库；
- 服务端登录会话以 PostgreSQL 为权威，至少保存 Account、建立会话的 IdentityBinding、创建/到期/撤销时间和授权撤销版本；Redis 缓存会话/授权投影并广播主动失效，缓存未命中回源数据库；
- Cookie 只携带不可预测会话标识，不携带长期角色权威；不使用不可立即撤销的课程角色 JWT；
- Pseudonymous 保留由获准 Admin/Teacher 读取的受控身份映射，普通查询、公开投影和导出按权限裁剪。Anonymous 的 Eligibility Domain 与 Anonymous Content Domain 使用独立 Schema/访问模块、数据库角色和查询能力，并由 ADR-0003 约束；当前不再使用 `Strict Anonymous` 历史术语；
- 迁移采用扩展—回填—切换—收缩。应用至少兼容部署窗口内的新旧 Schema；收缩操作须在旧版本退出和备份验证后执行。

## 后果与故障行为

- PostgreSQL 不可用时拒绝业务写入，客户端不能临时决定状态或截止；
- Redis 清空不会删除登录会话或课程资格，重新回源后恢复缓存；主动失效广播失败时，敏感命令和 SSE 重连仍查询当前撤销版本；
- 事务回滚同时撤销业务状态和 Outbox 意图，不出现“状态已变但任务意图未保存”；
- 需要持续审计慢查询、索引膨胀、连接池、锁等待和迁移时长。

## 验证与演进

- 并发签到、每场唯一 Exit Pulse、三种参与模式响应幂等、Anonymous 盲签资格/内容隔离、ExportArtifact 引用和完成态纠正测试；
- Redis 清空/不可用、旧授权缓存、IdentityBinding/Account/Membership 撤销测试；
- 前向/回滚迁移演练和数据库备份恢复；
- 200 人峰值下验证连接池、锁等待、p95 和无重复/状态分叉；
- 未来托管 PostgreSQL 或多副本不改变事务和会话语义。

## 需要回写的文档

- `docs/mvp/technical-architecture.md`
- `docs/mvp/domain-model-and-data.md`
- `docs/mvp/testing-and-acceptance.md`
- `docs/mvp/traceability-matrix.md`
