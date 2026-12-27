# ADR-0019：SSE、BullMQ 与 Transactional Outbox

> 状态：项目方已接受；故障恢复与容量证据待实现
> 日期：2026-08-13
> 决策人：教学平台开发负责人

## 背景

三类 Web 客户端需要及时感知课堂状态，但业务真相必须由服务端事务决定。自动锁定、Exit Pulse 导出、删除和清理又需要可重试的成熟任务系统。MVP 与成熟版使用相同边界，因此从首版采用 SSE、Redis/BullMQ 和 Transactional Outbox；延期的 Snapshot 未来复用此边界。

## 决策驱动因素

- 通知丢失不能丢业务或让客户端状态成为权威；
- PostgreSQL 提交与 BullMQ 入队之间必须可恢复；
- Timer 的公平截止不能依赖队列任务准点运行；
- 后续横向扩容不应更换实时和任务语义。

## 备选方案

- **SSE + Redis/BullMQ + Outbox（采用）**：单向通知满足产品，任务设施成熟；
- **SSE + PostgreSQL 自建任务表**：组件少，但成熟版可能重做任务运维，未选；
- **WebSocket + BullMQ**：双向能力没有当前产品收益，却增加连接写入、顺序和鉴权复杂度，拒绝作为全局协议。

## 决策

### HTTP 与 SSE

- HTTP 是唯一业务写入协议。Identified/Pseudonymous 等常规命令包含幂等键、预期版本和必要的 Cookie Session、CSRF/授权校验；ADR-0003 的 Anonymous Content 命令是明确例外：仍走 HTTP，但必须使用独立无 Cookie 入口，只接受盲签 capability，并拒绝 Cookie、Authorization、身份 header 与上游 trace/request ID；
- SSE 只发送最小 Projection Invalidation，例如 `course_id/session_id/projection/version`，不发送原始敏感响应，也不作为可靠事件历史；
- 客户端首次连接、重连、检测版本跳跃或进入轮询降级时读取 REST 权威快照；
- SSE 建连/重连验证当前 Account、IdentityBinding、Course Membership 或 DisplayGrant。撤销事件用于尽快断连，但下一次读取仍以权威授权为准；
- Redis Pub/Sub 只做跨 API 实例低延迟通知，不承担持久化或可靠回放。

### Outbox 与 BullMQ

- 产生后台工作的业务事务同时写入 PostgreSQL Outbox；禁止只在事务提交后直接 `queue.add()` 而没有恢复记录；
- Outbox Relay 使用稳定事件 ID 幂等写入 BullMQ，再以可恢复状态记录投递；进程崩溃可安全重复；
- BullMQ Job ID 由稳定业务键/事件 ID 派生。Anonymous 内容任务只能使用内容域随机 Outbox 事件 ID 或不可连接的内容对象引用，禁止使用 capability、nullifier、content Attempt、receipt、资格侧键或身份键派生 Job ID。worker 所调用的领域命令必须幂等，结果和任务业务状态仍写回 PostgreSQL；
- worker 处理自动锁定、Survey 导出、删除和临时清理。延期的 Snapshot 编排未来复用同一任务语义；教师不承担逐名恢复队列；
- BullMQ 配置有界并发、分类重试、指数/分段退避、最大尝试次数和失败终态；达到失败阈值产生人工运维告警，但不得让运维绕过领域命令改库；
- `closes_at` 是 Timer 公平权威。即使到期 job 延迟，Response Intake 仍按服务端完整接收时间拒绝超时响应；Anonymous 只在事务内使用该时钟裁决，不持久化或返回逐条精确提交时间。worker 最终调用与教师锁定相同的幂等领域命令。

### 恢复

- Redis/BullMQ 丢失或重建后，扫描未投递 Outbox、PostgreSQL 中未完成业务任务和已到 `closes_at` 未锁定对象，重新建立 job；
- SSE/Redis 通知不可用时客户端使用带退避的读取轮询，授权和截止语义不变；
- worker、relay 和 API 可以独立重启和扩容，不共享进程内业务状态。

### 开发 Slice 落点

- CT-S01 建立幂等记录、事务模板、Outbox Schema、任务业务状态和 worker 接口；此时不要求 Redis/BullMQ 已物理启用；
- CT-S03 启用 Redis、BullMQ、outbox-relay 与 worker 独立进程，完成 Projection Invalidation、REST 恢复、队列重建和 Redis 清空恢复；
- CT-S05 将上述基线用于 Survey Runtime、Response、Result Projection、仅可重复幂等 `+1 分钟` 与服务端截止恢复；Core/Timing 只是模块职责，不形成额外 Slice ID，也不另建 Activity 专用实时或任务语义；
- CT-S19 完成故障注入、200 人容量、正式监控告警、恢复水位与运行手册，产生真实试点所需证据。

这些 Slice 只描述渐进交付顺序，不改变 HTTP 是唯一业务写入协议、PostgreSQL 是任务恢复权威、Redis/BullMQ 可丢失后重建的决定。

## 后果

- 首版多一个 Redis 和 Outbox Relay 运行角色，并需要处理 PostgreSQL/BullMQ 的最终投递；
- Outbox 状态、队列积压、job 延迟、重试/失败、SSE 连接和重连成为必须监控的正式指标；
- WebSocket 只在出现终端流、协同编辑或其他真实双向流需求时通过新 ADR 引入。

## 验证与演进

- 事务提交后 relay 崩溃、入队后未标记、worker 执行中崩溃的重复恢复测试；
- Redis 清空、Pub/Sub 中断、SSE 断线/版本跳跃、轮询降级测试；
- 到期 job 延迟仍拒绝迟到响应，自动/教师锁定最多一次；
- 200 人连接、广播风暴、Nginx SSE 缓冲/超时和慢客户端测试；
- 多 API/worker 副本不得改变协议与任务幂等语义。

## 需要回写的文档

- `docs/mvp/technical-architecture.md`
- `docs/mvp/product-api-contract.md`
- `docs/mvp/testing-and-acceptance.md`
- `docs/mvp/implementation-plan.md`
