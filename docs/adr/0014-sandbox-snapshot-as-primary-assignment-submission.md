# ADR-0014：Assignment 主要提交 Sandbox Workspace Snapshot

> 状态：延期；ADR-0021 已将 Assignment/Snapshot 移出 2026-09-01 MVP
> 日期：2026-08-10
> 决策人：教学平台开发负责人（历史边界保留；当前范围由 ADR-0021 取代）

## 当前范围影响

T-C02 已关闭为“Assignment、手工上传和 Sandbox Snapshot 全部延期”。CT-S17、CT-S18 与 G3 当前不适用，不阻断 G1/G4，也不能计入完成项。当前工程不得创建 Assignment、SandboxBinding、SnapshotAttempt、SubmissionArtifact 的 Schema、API、导航、任务或占位入口。

以下内容仅是未来恢复 Assignment/Sandbox 时不得静默破坏的候选边界。恢复前必须完成计算机科学导论课程的作业模式调研，更新产品 Brief、ADR-0021、Slice/Gate 与跨系统契约，并重新验证实际 Sandbox 版本和容量。

## 未来候选决定

- 学生可从本人课程 Sandbox 主动创建不可变 Workspace Snapshot，手工单文件上传作为异常回退；
- Sandbox 拥有可编辑 Workspace 和 Snapshot 生成，Classroom Tool 只拥有已成功提交的 Artifact；教师不能浏览未提交 Workspace；
- 学生在两个系统分别登录后，以短期一次性配对码建立 RosterMember 与 Sandbox 内部账号绑定；两个系统不共享密码、Cookie、数据库或 Volume，不用姓名/Display Name 自动匹配；
- Classroom Tool 为学生、Assignment 和单次 Attempt 签发短期内部授权；Sandbox Helper 将 ZIP/manifest/hash 流式写入 S3 临时对象；
- 只有大小、hash、manifest、安全和一致性检查全部成功后，PostgreSQL 事务才原子设置或替换当前 Artifact；中途失败不改变原提交；
- Snapshot Attempt 使用 `preparing → transferring → validating → succeeded`，处理中状态可进入 `failed`，不设置部分成功或教师修复半成品；
- 物理编排复用 ADR-0019 的 PostgreSQL Outbox + BullMQ，字节生命周期复用 ADR-0020 的 MinIO/S3 边界；Redis、队列或对象存储故障不能伪装为提交成功。

## Workspace 与安全边界

- 来源只能是 `/workspace` 根目录或一个直接子目录，不允许任意路径、多目录拼接、`..`、绝对路径或跟随符号链接；
- 强制排除秘密/认证材料、可重建依赖和缓存、`.git` 内部、日志/临时文件、特殊文件和编译生成的可执行二进制；学生不能关闭规则；
- 预检和 manifest 记录规则版本、纳入文件与排除原因；强制排除后仍超过 100 MB 时整次失败，不截断；
- Helper 在读取前后比较规范来源、文件集合和指纹；变化时以 `workspace_changed` 失败，不停止容器、不修改 Workspace 或既有 Artifact；
- 每名学生对同一 Assignment 只有一个处理中 Attempt；服务端使用有界并发和队列，满载时明确返回 `system_busy`，开始排队时间不替代成功提交时间；
- 换绑只有完整成功后才原子替换旧绑定，处理中 Attempt 禁止换绑，既有成功 Artifact 不随账号换绑迁移或删除。

## 证据要求

2026-08-10 外部勘察对 named volume `/workspace` 的观察只证明当时方案可能可行，不是当前 Sandbox 实现证据。未来 CT-S18 启动前必须固定候选 Sandbox 的 commit/tag、镜像 digest、配置和接口，验证 Volume 生命周期、权限隔离、秘密排除、流式限额、幂等、失败清理、账号换绑和容量。若实际实现不同，应修订本 ADR，不能靠共享 Volume 或人工逐名操作绕过边界。
