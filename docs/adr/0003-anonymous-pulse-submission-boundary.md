# ADR-0003：Anonymous Exit Pulse 一人一次与内容不可连接协议

> 状态：项目方已接受；实现、安全审计与不可连接证据待产生
> 日期：2026-08-07；2026-08-14 按 ADR-0021 重写并接受
> 决策人：项目方
> 权威关系：本 ADR 实现 ADR-0021 的 `Anonymous` 模式；`Pseudonymous` 不使用本协议

## 背景

ADR-0021 将当前参与模式固定为 `Identified / Pseudonymous / Anonymous`。其中，`Pseudonymous` 保留可由获准 Admin/Teacher 读取的受控身份映射；`Anonymous` 则要求 Response、Attempt、Outbox、日志、trace 和导出均不得连接学生身份。

当前 MVP 的 Exit Pulse 还要求每名合资格学生在一个 Activity Instance 中最多成功提交一次，并且必须安全处理刷新、多标签页、重复请求、响应丢失和进程崩溃。单一认证接口即使不保存外键，仍会在同一请求、事务、日志或精确时间中同时观察账号和回答，不能满足该边界。

本 ADR 接受一套可进入实现的协议；它不宣称代码、安全测试或真实试点证据已经产生。

## 决策驱动因素与威胁边界

- 资格必须由已认证的 Course Membership 原子消费，不能靠客户端自报；
- 内容写入边界不得接收或派生 Account、IdentityBinding、RosterMember、Attendance、ParticipantLease 或认证会话；
- 资格记录与内容记录不得共享可查询的 token、Attempt ID、Response ID、请求 ID 或精确时间；
- PostgreSQL 提交成功但 HTTP 响应丢失时，客户端必须能确认原提交，不能领取第二份资格；
- Redis、BullMQ、SSE、日志、追踪、导出与备份不得重新形成身份到回答的旁路；
- 本协议防止产品数据和获准运维查询直接连接身份与内容；它不声称能够抵御已完全控制客户端与主机、同时记录原始网络流量的攻击者。真实试点仍需完成独立威胁建模和部署审计。

## 备选方案

### A：认证请求中同事务写资格和内容

实现简单，但同一请求和事务同时拥有身份与回答；即使拆成两张表，也可通过请求 ID、WAL 顺序或时间重建映射。拒绝。

### B：服务端生成普通 opaque token

身份域可以记录 token 或其 hash，内容域消费同一 token，两个域仍可直接连接。拒绝。

### C：资格域盲签一次性能力，内容域独立消费（采用）

客户端生成高熵秘密，并以标准的、经过审查的 partially blind signature 方案让资格域对其盲签。公开关联数据只包含整场参与者共同的 Activity 范围、配置修订、用途、有效期和签名密钥版本，不得包含账号、每人不同的序号、签发时间或每人不同的密钥；资格域从未看到未盲化秘密，内容域从未看到学生身份。

协议和线格式只依赖“可验证的盲签一次性能力”这一边界。实现不得自创密码算法；具体标准套件、库版本、测试向量和密钥托管方式必须在 CT-S01/CT-S05 安全评审中固定。若没有可审计实现，`Anonymous` 入口保持关闭，不能退化为普通 token。

## 决策

### 1. 两个数据域及禁止连接项

实现必须建立两个独立访问模块和 PostgreSQL schema；应用角色、查询能力、日志策略和备份清单分别授权：

- **Eligibility Domain**：可以保存 Account/RosterMember、Activity scope、资格是否已签发、客户端盲化请求的 digest 和可重放的盲签响应；不得保存未盲化 capability、content nullifier、Content Attempt、Response、回答 digest 或内容回执。
- **Anonymous Content Domain**：可以保存公开 scope、capability nullifier、Content Attempt、Response、内容 digest、opaque receipt 和内容 Outbox；不得保存 Account、IdentityBinding、RosterMember、Attendance、Display Name、Session cookie、JoinFlowHandle 或资格域幂等键。

任何表、物化视图、缓存键、事件、Outbox payload、日志或 trace span 都不得同时携带身份侧字段和内容侧字段。两个域不得用同一个事务、分布式事务、同步回调或补偿表完成“领取资格并写回答”。管理员 SQL 与产品 API 均不得提供跨域 join。

### 2. 资格签发

1. Activity 进入 `open` 且 Participation Mode 与配置修订冻结后，客户端在本机生成至少 256 bit 随机秘密、盲化因子和 `issuance_attempt_id`，先持久化到当前浏览器 origin 共享的受保护本地存储；这些值不得进入 URL、analytics 或普通日志。同一 origin 的多标签页必须通过 Web Locks 或等价原子机制共用一份签发状态，不能各自生成资格；缺少可验证的共享存储/锁时，Anonymous 提交保持不可用。
2. 客户端使用已认证会话向 Eligibility Domain 发送公开 scope、盲化后的 capability 请求和资格侧幂等键。服务端在一个事务中完成授权、Activity 状态/版本检查、资格唯一约束和盲签响应保存。
3. 唯一约束固定为“一名 RosterMember、一个 Activity Instance、一个 Anonymous 提交用途最多签发一次”。同一 `issuance_attempt_id` 和相同盲化请求的重试返回原盲签响应；资格已签发后换用新请求必须稳定返回 `anonymous_eligibility_already_issued`。
4. 客户端解盲得到 `AnonymousCapability`。Eligibility Domain 不得收到解盲后的值，也不得把签发事实表述为“已提交”。单人签发结果不得发布到 BullMQ、SSE 或内容域；只允许在 Eligibility Domain 内留存资格事实并输出聚合指标。

### 3. 内容提交与回执

1. Anonymous Content 入口是无认证、无 Cookie 的独立传输边界。Nginx 必须在转发前移除 `Cookie`、`Authorization`、身份 header、上游 `traceparent` 和可复用的身份请求 ID；API 对任何仍到达应用层的凭证稳定拒绝，且该路由不得执行普通会话解析。无效 scope、无效签名和不存在的 Activity 对外使用同一裁剪错误，避免枚举。
2. 客户端提交公开 scope、`AnonymousCapability`、随机 `content_attempt_id` 和回答。`content_attempt_id`、内容 digest 与 receipt 状态同样保存在 origin 共享记录并由多标签页串行更新。请求不得提交 Account、RosterMember、Display Name、JoinFlowHandle 或资格侧幂等键。
3. 内容服务验证盲签、scope、配置 revision、用途和过期时间，计算 `capability_nullifier = H(scope || capability_secret)`，并按服务端 `closes_at` 判定是否仍可首次写入。
4. 一个 PostgreSQL 事务完成 nullifier 唯一约束、Content Attempt 幂等检查、Response、内容 Outbox 和 opaque receipt 写入。Outbox 与 Response 同域，但不含 capability 原文、nullifier、receipt、学生身份或回答原文；只携带完成投影所需的匿名 Response 引用和版本。
5. 相同 nullifier、`content_attempt_id` 和内容 digest 的重复请求返回原 receipt；相同 nullifier 携带不同 Attempt 或内容时返回 `anonymous_capability_already_consumed`，不覆盖原回答。已提交请求的幂等查询优先于截止时间检查，因此提交成功后即使 Activity 已 locked，原请求仍能取回回执。
6. 只有收到服务端 receipt 后，学生端才显示“已提交”并清除草稿。若 receipt 仍在，状态查询只接受该内容侧 opaque receipt，不接受登录身份；若首次响应丢失或 receipt 单独丢失，客户端可使用本地已保存的完整重放元组（同一 capability、`content_attempt_id` 与相同回答）取回原 receipt。只有当 receipt 不在且完整重放元组也不可用时才无法确认；教师、Admin 和支持人员均不能按学生找回回答或重发资格。

### 4. 重复、崩溃与截止时的确定行为

| 故障点 | 恢复行为 |
|---|---|
| 资格事务未提交 | 原 `issuance_attempt_id` 重试，仍可签发一次 |
| 资格事务已提交、响应丢失 | 原盲化请求重试并返回已保存的同一盲签响应 |
| capability 已签发、内容尚未提交 | 原 capability 可在截止前重复提交；不得再签发 |
| 内容事务未提交 | 相同 `content_attempt_id` 和 capability 安全重试 |
| 内容事务已提交、响应丢失 | 使用本地 capability 与 `content_attempt_id` 重放相同请求，返回原 receipt |
| 相同 capability 并发提交 | 数据库 nullifier 唯一约束只允许一个内容事务成功 |
| 同一浏览器多标签页 | origin 共享状态与锁复用同一签发/内容 Attempt；数据库约束仍是最终防线 |
| 另一设备尝试再次领取 | 返回 `anonymous_eligibility_already_issued`；不透露是否已有内容，不跨设备恢复 |
| 截止前未形成内容提交且 Activity 已 locked | 稳定返回 `anonymous_submission_closed`；资格消耗不回滚、不人工补发 |
| Redis/BullMQ/SSE 丢失 | Response 与内容 Outbox 仍在 PostgreSQL；按 ADR-0019 恢复投影和通知 |
| receipt 不在且完整重放元组也不可用 | 无身份恢复路径；明确提示无法确认，不建立例外映射 |

### 5. 日志、trace、导出和可观测性

- Anonymous 路由不得记录请求/响应 body、capability、nullifier、Attempt ID、receipt、IP、User-Agent、Cookie、认证 header 或可与 Eligibility Domain 共用的请求 ID；错误只使用枚举码和聚合计数。
- 入口终止上游 trace，不导出逐请求 span；只输出按 Activity 状态、错误类别和时间桶聚合且不含身份的指标。短 TTL 的内存限流状态不得持久化、导出或进入审计事件。
- Content Attempt、Response 和 Outbox 使用随机、非递增标识；内容记录不保存可用于与资格签发逐条对齐的精确提交时间或稳定行序。若运行或教学统计确需时间，只保存经过批准的粗粒度时间桶，并在不可连接测试中验证。
- SSE 只发布 Activity/Result Projection 的版本失效通知，不发布 Attempt、receipt、内容、capability 或参与者引用。
- CSV/XLSX 仅包含经批准的回答字段和聚合结果；必须移除 nullifier、Attempt ID、receipt、精确时间、响应顺序、网络信息和所有身份字段。
- 删除、备份与恢复必须保持两个域的访问边界；ADR-0005 的删除证明不得新增身份到内容映射。

## 后果

- Anonymous 比 Pseudonymous 成本更高，且不支持按学生查找、撤回、改答、跨设备恢复或教师逐名修复；
- 签发成功不代表提交成功，学生端必须区分“资格已准备”“尚未确认提交”和“已提交”；
- Display Name、实名名单和受控 reidentification 不得用于 Anonymous；需要这些能力时必须在 Activity `open` 前选择 Identified 或 Pseudonymous；
- Activity 在 Anonymous 安全依赖不可用时只能禁止打开为 Anonymous，不能静默切换参与模式。

## 验证、发布门与回滚

进入真实学生试点前至少产生以下证据：

1. Schema/静态检查证明两个域没有禁用字段、外键、共享幂等键或跨域查询；
2. 标准盲签测试向量、库与密钥评审，并证明签发侧无法把样本 blind request 与已消费 capability 配对；
3. 多标签页、并发、响应丢失、进程崩溃、截止竞争和 Redis 清空测试，证明最多一条 Response 且可恢复原 receipt；
4. 对 Nginx、API、OTel、错误平台、数据库、Outbox、SSE、CSV/XLSX 和备份样本做字段白名单审计；
5. 以仅有普通 Admin/Teacher、运维只读账号和导出权限的无上下文测试，证明不存在按学生查询 Anonymous 内容的路径；
6. 200 人容量测试验证签发、提交和恢复，不通过降低匿名边界换性能。

任一不可连接、最多一次或幂等恢复测试失败时，立即禁止新 Activity 选择 Anonymous，保留 Identified/Pseudonymous 与已提交匿名内容的最小留存/删除流程；不得新增临时映射、人工恢复队列或普通 opaque token 作为降级。

## 需要回写的文档

- `docs/mvp/domain-model-and-data.md`
- `docs/mvp/privacy-consent-and-retention.md`
- `docs/mvp/product-api-contract.md`
- `docs/mvp/technical-architecture.md`
- `docs/mvp/testing-and-acceptance.md`
- `docs/mvp/implementation-plan.md`
