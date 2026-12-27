# ADR-0020：S3 ExportArtifact、导出与临时对象生命周期

> 状态：项目方已接受；当前只用于 Survey ExportArtifact，Assignment/Snapshot 延期，删除与备份仍受 ADR-0005 约束
> 日期：2026-08-13；2026-08-14 按 ADR-0021 收窄现行对象语义
> 决策人：教学平台开发负责人

## 背景

当前 Exit Pulse 的 Survey 导出文件不适合存入 PostgreSQL，也不能以宿主机任意目录形成成熟产品边界。首版使用 MinIO，但应用只依赖 S3 API，以便未来迁移学校或云对象存储。当前 Schema 和 OpenAPI 只定义 Survey `ExportArtifact`；Assignment、Sandbox Snapshot 和 Speed List 已由 ADR-0021 延期，未来的 `AssignmentArtifact` 必须通过新的版本化协议引入，不是当前 `ExportArtifact` 的可选类型。

## 决策驱动因素

- 单个 `ExportArtifact` 对象上限 100 MB，文件字节与业务事务元数据分离；
- 生成、写入或校验失败不能产生成功 `ExportArtifact`，也不能覆盖旧导出；
- 导出必须绑定 Frozen Result Revision 且不覆盖旧版；
- 删除、下载失效、备份和未来存储迁移需要稳定协议。

## 备选方案

- **MinIO/S3 API（采用）**：适合单机 Compose，并保留外置 S3 迁移边界；
- **宿主机文件卷**：简单但权限、备份、多副本和迁移需要重做，拒绝作为应用接口；
- **外部托管 S3**：成熟但当前学校/云条件未确定，保留为后续物理实现；
- **数据库 BLOB**：放大数据库备份和 I/O，不适合 100 MB 文件，拒绝。

## 决策

- MinIO 提供首版 S3 API。PostgreSQL 当前只保存 Survey `ExportArtifact` 元数据：服务端对象键、大小、媒体类型、hash、manifest、状态、Frozen Result Revision 和留存信息；不建立泛化 `Artifact` 表或当前 `AssignmentArtifact` 接口；
- 对象键由服务端生成，使用不可猜测内部标识，不包含姓名、学号、原始文件名或可推断课程路径；原始文件名仅作为经过裁剪的下载元数据；
- 每次导出先写隔离的临时对象前缀。对象键必须携带服务端生成的 Export Attempt ID；对象元数据记录创建时间、规则版本和最小校验状态，但不得包含姓名、学号或可猜测业务路径。只有文件完整生成并通过大小、媒体类型、hash、manifest、安全和一致性检查后，PostgreSQL 事务才能把该 `ExportArtifact` 标记为可下载并原子关联最终对象键；
- 失败、超限、hash 不符或恶意文件进入失败状态并清理临时对象，不生成可下载 `ExportArtifact`，也不覆盖旧导出；清理任务可重试且可观测。即使对象写入成功而 PostgreSQL 从未提交 Export Attempt/Outbox，临时前缀的存储生命周期策略和周期性 sweep 也必须按对象创建时间回收超龄对象；
- 每次 XLSX/CSV 生成新对象并引用明确 Frozen Result Revision。新纠正产生新导出，不能原地覆盖或把旧文件伪装成最新版；
- 下载使用短期授权或后端授权流，强制 `Content-Disposition: attachment`，不内联执行、渲染或预览；授权到期、源数据删除或资格撤销后拒绝；
- 删除 Class Session 或 `ExportArtifact` 时，同一删除工作流覆盖关系引用、最终/临时对象、缓存和下载授权；ADR-0005 要求在线失效后进入 `pending_backup_cleanup`，在 24 小时 Clean Backup Epoch 中生成并验证新的 PostgreSQL + MinIO 一致恢复点，销毁全部可能含已删数据的旧备份集及密钥后才完成；
- MinIO 数据与 PostgreSQL 分别备份，但备份清单必须记录可对应的恢复点、版本和完整性校验。恢复不得产生数据库引用不存在对象或对象无权威引用的静默成功；
- 迁移学校/云 S3 时只替换端点、凭证、桶策略和运行拓扑，不改变对象生命周期、领域元数据或 API。

周期性一致性审计必须双向执行：从 PostgreSQL 检查每个有效 `ExportArtifact` 引用的对象存在、大小和 hash；从 S3 最终前缀检查每个对象都有权威 `ExportArtifact` 引用，并从临时前缀检查 Export Attempt ID、创建时间和允许存活窗口。审计只能报告或通过幂等清理任务处理孤儿对象，不能因发现缺失对象而静默把数据库状态标成成功，也不能删除仍被有效或保留期内 Export Attempt 引用的对象。

## 开发 Slice 落点

- CT-S16 建立 MinIO/S3、隔离临时前缀、Survey `ExportArtifact` 元数据、原子就绪状态、下载授权、生命周期规则、周期 sweep 和双向一致性审计；
- Frozen Result Revision 的通用信封和初始修订由 CT-S04 建立，Exit Pulse 由 CT-S05/CT-S07 提供投影适配；CT-S15 只消费已存在的修订，依赖 CT-S16，并通过本 ADR 的 S3 边界生成和授权下载 Survey 导出；
- 延期 CT-S17 在未来恢复 Assignment 后才定义版本化 `AssignmentArtifact` 协议并交付手工单文件提交；它可复用 S3 低层协议，但不复用当前 `ExportArtifact` 表/端点；
- 延期 CT-S18 在未来增加 Sandbox 配对、Workspace Snapshot、manifest/hash 和跨系统清理回执，并继承已获准的 `AssignmentArtifact` 成功语义；
- CT-S19 完成正式删除、PostgreSQL/MinIO 联合恢复、备份清单、孤儿对象处置告警和容量证据。

## 后果与故障行为

- S3 不可用时导出生成和下载明确失败/排队，已有数据库业务状态不伪装为文件成功；
- 数据库事务失败但临时对象已写入时，优先由 Export Attempt/Outbox 清理任务回收；若数据库从未留下记录，则由临时前缀生命周期和周期 sweep 回收。对象写入成功不等于 `ExportArtifact` 导出成功；
- MinIO 和 PostgreSQL 是同一主机故障域，必须完成联合恢复演练；首版不宣称存储高可用。

## 验证与演进

- 断流、超限、hash/manifest 错误、恶意类型和事务失败测试；
- 旧导出保持、临时对象重试清理、无数据库 Export Attempt 的超龄孤儿对象回收、重复回执幂等测试；
- 下载授权、附件头、越权、删除后失效和旧导出版本测试；
- PostgreSQL 引用到 S3 对象、S3 对象到 PostgreSQL 引用的双向一致性审计，以及 PostgreSQL + MinIO 备份清单和空机恢复；
- 使用第二个 S3 兼容实现做契约测试，证明不依赖 MinIO 私有接口。

## 需要回写的文档

- `docs/mvp/technical-architecture.md`
- `docs/mvp/domain-model-and-data.md`
- `docs/mvp/product-api-contract.md`
- `docs/mvp/testing-and-acceptance.md`
- `docs/adr/0005-session-deletion-and-audit-boundary.md`
