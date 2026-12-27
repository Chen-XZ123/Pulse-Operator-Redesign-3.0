# ADR-0004：Display Name 的 Activity Instance 与锁定语义

> 状态：粒度决定已接受；参与模式和当前实例数量受 ADR-0021 限定
> 日期：2026-08-07；2026-08-14 完成三模式迁移
> 决策人：产品负责人确认（2026-08-08）
> 权威关系：ADR-0021 取代本文旧 `Named / Confidential / Pseudonymous / Strict Anonymous` 四模式；当前只允许 `Identified / Pseudonymous / Anonymous`

## 当前规范边界

Display Name 是单个 Activity Instance 内的展示标签，不是身份凭证、花名册姓名或永久昵称。本 ADR 只决定 Display Name 的作用粒度和冻结时点，不授权增加 Activity Definition、重复启动 Activity 或公开姓名。

当前模式含义如下：

- `Identified`：保留身份关联；是否向同伴或大屏显示姓名由独立结果可见性策略决定，默认不因“可识别”而公开姓名；
- `Pseudonymous`：保留真实身份映射，获准 Admin/Teacher 可以在受控产品权限内读取映射，同伴和大屏只看到本 Instance 的 Display Name；
- `Anonymous`：按 ADR-0003 不建立可按学生查询的内容关联。Anonymous 内容域不得创建或引用身份绑定的 `DisplayNameConfirmation`；如结果需要区分回答，只能使用内容域生成、不可反查且不由学生声明的临时响应标签。

## 背景

早期材料把“一次活动启动”简称为“每轮”。ADR-0015 后来引入 `ActivityInstance → ActivityRound` 的嵌套模型，使原 Round 级字面键可能被误解为 Instance 内每个响应 Round 都要再次确认。需要确定唯一权威粒度，同时避免旧四模式在 ADR-0021 之后继续进入实现。

## 备选方案

### A：每场 Class Session 一次

学生进入课堂后确认一个名字并由所有活动复用。认知简单，但会把不同 Activity 的展示上下文和留存边界绑定在一起。

### B：每个 Activity Instance 一次（采用）

只有确实需要参与者展示标签的 Activity 才建立独立确认；Instance 离开 Lobby/进入 Open 时冻结。

### C：每次重新进入页面都可修改

会破坏结果投影、教师纠错和大屏稳定标签，拒绝。

## 决策

采用 B，并按 Participation Mode 限制存储：

- Identified/Pseudonymous 可将 `DisplayNameConfirmation` 绑定到 `(activity_instance_id, mode_appropriate_participant_ref)`；Anonymous 禁止创建该身份绑定记录；
- 学生在 Instance Lobby 中可编辑并明确确认；Instance 进入 `open` 时冻结已进入参与者的快照；若未来某个 Definition 明确允许迟到参与者在 `open` 中加入，必须在该学生任何 Activity 写命令前确认一次并立即冻结自己的 Instance 快照；
- 同一 Instance 内的 Activity Round 复用这一快照，不为每个 Round 重建确认事实；
- 未来若经新 Slice/Gate 恢复其他 Activity，新建另一个 Instance 时才重新确认，可以从获准偏好预填，但不能复制上一 Instance 的确认事实；
- `DisplayNameConfirmation` 是展示标签的业务真相；`ActivityParticipant` 只能引用该确认或保存不可独立修改的派生投影；
- Pseudonymous 的身份映射只能由获准 Admin/Teacher 通过受控权限读取，不能从 Display Name、普通导出或大屏反查；
- 纠错不改写历史 Display Name，只在授权范围内修正规范关联；
- 大屏不得把 Display Name 当作稳定外部标识，也不得因 Identified 自动公开花名册姓名。

## ADR-0021 对当前 MVP 的额外限制

2026-09-01 MVP 每场 Class Session 最多创建一个 Exit Pulse，其他 Activity 全部延期。因此，本 ADR 中关于“另一个 Instance”或迟到加入的通用规则只是未来兼容边界，不构成当前 Catalog、OpenAPI、Schema、导航或测试范围。当前 Exit Pulse 若不展示逐条参与者标签，可以完全不创建 Display Name。

## 后果与验证

- 前端必须把 Participation Mode 与结果可见性分开呈现，不能用“实名/匿名显示”一个开关同时控制二者；
- 测试必须证明 Pseudonymous 映射对同伴/大屏隐藏、对获准 Admin/Teacher 可控可读；
- 测试必须证明 Anonymous Response/Attempt/Outbox/导出没有 `DisplayNameConfirmation`、participant reference 或身份字段；
- 若 Display Name 或映射权限测试失败，相关模式不得进入 Catalog，不能通过改文案掩盖数据关联。

## 需要回写的文档

- `docs/mvp/user-flows-and-state.md`
- `docs/mvp/domain-model-and-data.md`
- `docs/mvp/ui-information-architecture.md`
- `docs/mvp/product-api-contract.md`
- `Classroom_Tool_MVP_PRD_CN.md`
