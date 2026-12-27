# ADR-0002：Classroom Tool MVP 技术栈与部署拓扑

> 状态：项目方已接受；部署恢复与容量证据待产生
> 日期：2026-08-13
> 决策人：教学平台开发负责人

## 背景

Classroom Tool 当前形成 Operator/Student/Display 三端、模块化 Survey Runtime 和单场 200 名学生的产品边界。Assignment/Sandbox 已由 ADR-0021 延期，但未来仍复用本 ADR 的稳定技术边界。MVP 是成熟产品的第一阶段，不是一次性原型：首版可以部署在一台自管 Linux 主机上，但不能采用成熟阶段必然推倒的数据库、文件、任务、认证或实时方案。

## 决策驱动因素

- 两名主要开发者需要降低跨语言、跨仓库和部署维护成本；
- 服务端必须权威执行状态、截止、授权、幂等和纠错；
- 单机 MVP 与未来多副本/托管基础设施应共享领域、API、存储和任务语义；
- 浏览器断线或实时通知丢失不能丢失业务事实；
- 当前 Survey ExportArtifact 以及未来另行定义的 AssignmentArtifact/Snapshot 需要正式对象存储边界；
- 正式试点前必须能压测、观测、备份和恢复。

## 备选方案

1. **采用的全栈 TypeScript 模块化单体**：React/Next.js + 独立 NestJS/Fastify API，统一语言和契约工具，同时保持 Web 与领域后端进程分离。
2. **React + FastAPI**：运行时校验和 Python 数据处理成熟，但形成两套语言/工具链；旧 FastAPI 监管 PoC 已弃用，不能构成选型依据。
3. **Vue + Node.js**：与 Sandbox 技术方向相近，但两个系统不共享源码或数据库，栈相同的收益有限。
4. **Next.js 承担完整后端**：组件少，但会把复杂事务、SSE、领域状态和 worker 混入 Web 层，拒绝。
5. **首版 Kubernetes**：支持高可用但超过两人团队的 MVP 运维需要；保留为未来部署形态。

## 决策

### 应用与工程

- 使用 TypeScript；教师、学生和大屏 Web 使用 React + Next.js；
- 领域 API 使用独立 NestJS + Fastify 进程；Next.js Route Handlers 不拥有领域事务、SSE 或后台任务；
- 新 Classroom Tool 仓库使用 pnpm + Turborepo，至少分为 Web、API、worker 和共享生成契约，可独立构建与部署；
- API 采用 OpenAPI-first。Web 使用生成客户端；Sandbox 等跨系统消费者只依赖版本化 HTTP/文件协议，不依赖共享内部源码。

### 数据、实时、任务与文件

- PostgreSQL 是唯一业务真相；Drizzle 管理 Schema/迁移，复杂约束、索引、事务和锁使用版本化显式 SQL；
- 所有业务写入使用 HTTP 命令。SSE 只发送带版本的 Projection Invalidation，客户端通过读取 API 恢复权威状态；
- Redis + BullMQ 执行成熟任务基线，并以 Transactional Outbox 解决 PostgreSQL 事务与队列投递的一致性；Redis 不保存不可替代的业务真相；
- MinIO 是首版 S3 实现，应用只依赖 S3 API；PostgreSQL 不保存 ExportArtifact 文件字节。未来 AssignmentArtifact 只可复用 S3 协议，不复用当前表/API；
- 登录会话以 PostgreSQL 为权威，Redis 只缓存会话/授权投影并广播主动失效；不把长期课程角色固化进不可撤销 JWT；
- 结构化日志、指标和追踪通过 OpenTelemetry SDK/Collector 输出，不让业务模块绑定具体观测后端。

### 部署与入口

首版以自管 Linux 单机 Docker Compose 部署，允许整台主机成为单点故障域，但每个组件采用成熟产品类型和稳定协议。逻辑角色固定为：

```text
nginx
web
api
worker
outbox-relay
postgres
redis
minio
otel-collector
```

`worker` 与 `outbox-relay` 可以使用同一镜像，但必须以不同进程角色启动。Nginx 负责 TLS、域名/路径路由、静态入口与 SSE 禁用缓冲/长连接配置，不保存业务会话。PostgreSQL、Redis、MinIO、内部管理端口和 OTel Collector 默认不暴露公网。

上述清单是成熟产品第一阶段的**最终 Compose 逻辑拓扑**，不是创建新工程时必须同时启用的前置条件。组件按开发 Slice 渐进启用：

- CT-S00 启用 `nginx`、`web`、`api`、`postgres`，并建立结构化日志与 OpenTelemetry SDK 接口；
- CT-S03 启用 `redis`、`worker`、`outbox-relay`，落实任务恢复和 SSE 投影失效通知；
- CT-S16 启用 `minio`，落实当前 Survey ExportArtifact 生命周期；未来对象类型通过新版本契约复用 S3 适配器；
- CT-S19 启用 `otel-collector` 及正式告警输出并完成运行硬化。

渐进启用只调整物理组件进入开发和验收的时间，不允许用进程内临时状态、宿主机目录或不可恢复的直接入队替代最终边界，也不改变领域模型、OpenAPI、Outbox、S3 或 SSE 语义。

### 明确拒绝

- SQLite、纯内存业务状态或宿主机随意文件目录作为正式持久化；
- WebSocket 作为全局基础协议；只有出现终端流、协同编辑等真实双向需求时另建 ADR；
- 首版即拆微服务或 Kubernetes；
- 在 API 请求生命周期内执行导出、删除或未来 Snapshot 等长任务；
- 让 Nginx、Redis、BullMQ 或 SSE 成为业务真相。

## 后果与故障行为

- 首版 Compose 仍有主机级单点，必须用备份恢复、固定镜像和运行手册控制；这不等于已经具备高可用；
- Redis/BullMQ 丢失后由 PostgreSQL Outbox、未完成任务和领域截止时间恢复，不丢业务事实；
- SSE 丢失或断线后由 REST 权威快照恢复；
- 后续迁移多副本、Kubernetes、托管 PostgreSQL/Redis/S3 只改变运行拓扑和容量参数，不改变领域/API/S3/任务语义。

## 验证与演进

- Compose 冷启动、升级、单组件重启、整机恢复和回滚演练；
- 单场 200 名学生外加教师/大屏的 HTTP、SSE、数据库连接与队列容量测试；
- Redis 清空、SSE 中断、Outbox Relay/worker 崩溃、MinIO/数据库暂不可用的故障注入；
- 固定 pnpm lockfile、基础镜像 digest、迁移版本和 OpenAPI 版本；
- 达到主机高可用需求时另建部署 ADR，不修改本 ADR 的应用协议与权威边界。

## 需要回写的文档

- `docs/adr/README.md`
- `docs/MVP-documentation-map.md`
- `docs/mvp/technical-architecture.md`
- `docs/mvp/implementation-plan.md`
- `docs/mvp/approval-register.md`
- `docs/mvp/traceability-matrix.md`
