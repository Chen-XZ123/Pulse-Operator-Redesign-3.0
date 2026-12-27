# Classroom Tool MVP 技术架构

> 状态：技术栈由 ADR-0002/0018/0019/0020 确认；交付范围由 ADR-0021 缩为动态签到 + Survey Core/Exit Pulse

## 1. 架构目标

- 200 Student + 1 Admin/Teacher + 1 Display 使用同一权威课堂状态；
- 扫码、认证、签到、Survey 截止和身份模式由服务端强制；
- Redis/SSE/BullMQ 丢失不丢业务事实；
- Anonymous 内容无可查询身份关联；
- 当前缩范围不引入以后必推倒的数据库、队列、文件或 API 临时实现。

## 2. 上下文

```text
Student Web ───────┐
Operator Web ──────┼→ Nginx → Next.js Web / NestJS-Fastify API
Display Web ───────┘                         ├→ PostgreSQL
WeCom ─→ Identity                            ├→ Redis / SSE
                                             ├→ Outbox / BullMQ Worker
                                             └→ MinIO/S3（Survey Export）
```

Classroom Tool 当前不调用 Sandbox、监管网关、New API 或模型服务。Assignment/Snapshot 与其他 Activity 均为 backlog。

## 3. 技术栈

- React + Next.js + TypeScript：Operator、Student、Display 三入口；
- NestJS + Fastify：独立 API 与模块化单体；
- pnpm + Turborepo：Web/API/worker/shared-contracts；
- PostgreSQL + Drizzle/显式 SQL：业务、会话、幂等、Outbox 权威；
- Redis + BullMQ：可丢失缓存、通知和任务执行；
- SSE：只发送 Projection Invalidation，业务命令只走 HTTP；
- MinIO/S3 API：Survey Export 对象；
- Nginx：TLS、路由、静态资源和 SSE 代理；
- OpenAPI-first：生成 Web 客户端；
- OpenTelemetry：结构化日志、指标和追踪标准接口。

## 4. 模块

| 模块 | 当前职责 |
|---|---|
| Identity & Authorization | Account、IdentityBinding、CourseMembership、ServerSession、course_operator/roster_member |
| Class Session | 状态、动态入口、Check-In、Attendance、DisplayGrant、完成和删除 |
| Survey Core | Definition、Question/Option、五种题型、配置快照、身份模式、Response、Result |
| Anonymous Eligibility | 认证资格、一人一次约束、盲签响应；不接触回答或解盲 capability |
| Anonymous Content | 无 Cookie capability 验证、nullifier、内容 Attempt/Response/receipt/Outbox；不解析身份 |
| Timing | `opens_at/closes_at`、自动锁定、唯一 `+1 分钟` |
| Frozen Result & Export | revision 1、身份裁剪导出、S3 对象/下载授权 |
| Realtime | SSE 失效通知、REST 恢复 |
| Worker/Outbox | 到期锁定、导出、删除、恢复扫描 |
| Observability | 白名单日志、指标、trace、告警 |

不创建 Speed Networking、Hand Raise、Answer Wall、Competition、Assignment、Snapshot 或 ProjectTeam 模块占位端点。

## 5. 动态 QR 与签到

QR 使用服务端签名的 10 秒时间桶 Token。API 接受当前及宽限时间桶，验证后签发短期 JoinFlowHandle；Token 不要求每 10 秒写数据库。OAuth callback 只建立 Account Session。Student 随后显式发送幂等 Check-In，事务验证 Membership、入口和 Session 状态并写 Attendance/SessionParticipant。成功响应携带 `present/late + recorded_at`。

已签到恢复使用 Account + Membership + SessionParticipant，不依赖原 QR。访问码使用独立可撤销表示。

## 6. Survey、身份模式与 Timer

Survey Open 在一个事务中冻结题目、选项、校验、参与模式、可见性和截止。题型内容采用显式 Schema/约束。

- Identified：Response 可关联 RosterMember；默认公共投影隐藏姓名；
- Pseudonymous：受控映射保留，同伴只见 Display Name；
- Anonymous：按 ADR-0003 使用 Eligibility Domain 盲签一次性 capability 和独立 Anonymous Content Domain；两域不共享 token、Attempt、request/trace ID 或精确时间，Response/Attempt/Outbox/log/trace/export 无可逆身份连接键。当前 Anonymous 一次完整提交后不可改答。

Timer 只允许幂等 `+1 分钟`。每次明确点击使用新键，事务基于当前 `closes_at` 增加 60 秒；重放同一键返回同一结果。无暂停、继续、重置、提前结束或其他加时。

## 7. 事务与恢复

Identified/Pseudonymous 等常规写命令在单个 PostgreSQL 事务中完成授权、状态/版本、幂等、业务写入和 Outbox。Anonymous 明确拆成认证资格签发事务与无身份内容事务；两个域不得使用跨域事务、同步回调或连接表，但各自事务仍原子保存本域幂等与必要 Outbox。Outbox Relay 幂等投递 BullMQ，worker 通过领域命令回写。Redis/BullMQ 丢失后从未投递 Outbox、未完成任务和数据库截止事实恢复。

SSE 只发送 `projection + version`。首次连接、重连、版本跳跃或轮询降级重读 REST 快照。Nginx 关闭 SSE 缓冲并配置长连接。

## 8. 存储与删除

PostgreSQL 保存业务权威；S3 保存导出字节，数据库保存对象元数据/引用。对象键由服务端生成且不含姓名、学号或原始标题。每次导出生成新对象并引用 FrozenResultRevision，不覆盖旧对象。

ClassSession 删除覆盖入口、Attendance、Survey、Result、Revision、导出、授权、缓存、日志和受控备份。Deletion Intent Journal、在线立即失效、Clean Backup Epoch 和恢复前重放按 ADR-0005。

## 9. 部署

最终 Compose 角色保持：

```text
nginx web api worker outbox-relay postgres redis minio otel-collector
```

渐进启用：

- CT-S00：nginx/web/api/postgres；
- CT-S03：redis/worker/outbox-relay；
- CT-S16：minio；
- CT-S19：otel-collector 与正式告警。

允许单机主机级单点，但不允许 SQLite、内存业务状态、自建简易队列或宿主机随意文件目录。

## 10. 安全

- HttpOnly/Secure/SameSite Cookie、CSRF、防 IDOR、速率限制；
- Anonymous Content 使用独立无 Cookie 入口；Nginx/API 移除并拒绝身份 header、上游 trace/request ID，路由级日志不得保存 IP、User-Agent、body、capability、nullifier、Attempt 或 receipt；
- 每个请求重新校验 Course 权限；Admin/Teacher 共用权限不等于全局超级用户；
- DisplayGrant 单场、短期、可撤销，不使用 Operator Session；
- 日志字段白名单，不记录完整 QR/Access Code、PIN、Response 正文或 Anonymous 连接键；
- 无资格入口使用裁剪错误，避免课程/成员枚举；
- 合成账号只在非生产启用；生产回退凭证由学校另批。

## 11. 容量与观测

关键指标：动态 Token 兑换、Check-In 成功/延迟、Survey confirmed/unknown/rejected、Timer 版本冲突、SSE 重连、Outbox backlog、导出、删除、Anonymous 隔离告警和资源水位。

最低目标：签到至少 99%，非预期失败低于 1%，提交 p95 低于 1.5 秒，Display 3 秒内更新，已确认事实零丢失/重复，泄露为零，连续 90 分钟无漂移/耗尽；另完成 20–30 真机和校园网确认。

## 12. 工作区边界

当前仓库继续作为文档/ADR/契约中心；正式 Classroom Tool 在独立 Git 工作区实现。监管层、Sandbox 和 New API 使用另一工作区，只通过未来版本化契约联动。当前 MVP 不依赖它们。
