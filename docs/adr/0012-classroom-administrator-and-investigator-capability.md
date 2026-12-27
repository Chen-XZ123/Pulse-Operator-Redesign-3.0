# ADR-0012：Operator 权限与调查能力隔离

> 状态：日常权限已由 ADR-0021 修订；旧 Pseudonymous 调查方案已由 ADR-0009 取代，当前不实现调查能力
> 日期：2026-08-09；2026-08-14 完成三模式迁移
> 决策人：产品负责人

## 当前规范边界

ADR-0021 将当前产品模式固定为 Admin、Teacher、Student。Admin 与 Teacher 共用 Operator Web 和课程内 `course_operator` 能力，不建设独立控制台、超级后台、角色选择器或教师自助提权入口。授权仍来自服务端 Course Membership；前端标签不能授予能力。

三种参与模式的当前含义是：

- Identified 的身份关联按获准用途读取；
- Pseudonymous 保留受控真实身份映射，获准 Admin/Teacher 不需要提升为调查员即可按当前权限读取；
- Anonymous 按 ADR-0003 不建立可按学生查询的内容关联，任何 Admin、Teacher、调查职责、支持或运维都没有重新识别例外。

因此，当前 OpenAPI、Schema、导航、后台任务和 Gate 不包含 `AuthorizedInvestigator`、`ReidentificationCase`、Pseudonymous Source Telemetry、调查控制台或案件命令。ADR-0009 中的旧 HMAC/加密匹配方案只作历史候选，不能据本 ADR 实现。

## 仍然保留的架构原则

若未来出现与当前 Pseudonymous 正常受控映射不同的、经学校批准的严重事件调查用途，必须另立 ADR 和 Slice/Gate，并满足：

1. 调查职责与日常 Operator 权限分离，申请人不能自审；
2. 目的、数据范围、告知、期限、申诉和删除边界单独批准；
3. 不提供任意浏览、按学生搜索或批量导出；
4. 不自动产生纪律处分，必须人工复核；
5. 永远不能把该机制扩张到 Anonymous 内容。

这些是未来方案的约束，不是当前功能授权或实现证据。

## 后果与验证

- 权限矩阵只出现课程内 Admin/Teacher `course_operator`、Student `roster_member` 和只读 DisplayGrant；
- 构建、OpenAPI、迁移和导航负面检查必须证明不存在调查角色、案件或来源 telemetry；
- Pseudonymous 映射权限与审计在普通受控产品路径测试；Anonymous 使用 ADR-0003 的不可连接测试；
- 若代码或旧迁移出现调查表/命令，应从当前构建中移除，不能标成“内部隐藏功能”。

## 需要回写的文档

- `CONTEXT.md`
- `docs/mvp/domain-model-and-data.md`
- `docs/mvp/privacy-consent-and-retention.md`
- `docs/mvp/product-api-contract.md`
- `docs/mvp/traceability-matrix.md`
