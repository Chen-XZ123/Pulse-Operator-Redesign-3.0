# Classroom Tool 用户流程与状态机

> 状态：2026-08-25 首课互动增补；覆盖动态入场、自动签到关闭、四类首课互动与课堂收口

## 1. 角色与入口

- **Admin / Teacher**：共用 Operator Web 和同一权限集合；服务端按 Course 能力授权。
- **Student**：企业微信内响应式 Web；普通浏览器只用于内部演练或学校批准的回退。
- **Classroom Display**：DisplayGrant 授权的只读界面，不是用户角色。

## 2. Operator 主流程

```text
登录 → 创建/打开 Class Session
→ 开放 Check-In
→ 大屏显示每 10 秒轮换的 QR、短链接和访问码
→ 查看已签到人数
→ 进入 active
→ 系统固定 active 后 30 分钟自动关闭迟到签到
→ 按课堂需要启动 Speed Networking / Live Question / Learning Signal
→ 处理独立 Digital Hand Raise 队列
→ 创建/选择 Exit Pulse Survey 配置
→ 检查题目、参与模式、可见性和截止时间快照
→ 打开 Exit Pulse
→ 查看已进入和已提交数量
→ 必要时重复点击 +1 分钟
→ 到期自动 locked
→ 查看教师私有/班级汇总结果，或审核后公开
→ closed
→ 完成 Class Session 并生成 Frozen Result revision 1
→ 查看、导出或按权限删除
```

首课试点不提供 Random Selection、Anonymous Questions、Answer Wall、Speed List、Assignment、Timer 暂停/继续/重置、提前结束或自定义加时。

## 3. Student 主流程

```text
扫描当前 QR / 打开链接
→ 服务端只接受当前及前两个 10 秒桶并签发 5 分钟 JoinFlowHandle
→ 企业微信内完成 WeCom OAuth
→ 只建立 Account 登录会话，不写签到
→ 页面显示 Course、Class Session 与数据用途
→ 学生点击“确认签到”
→ Check-In 事务校验 Account、RosterMember、入口和课堂状态
→ 学生设备显示“已签到”或“已记录迟到签到”及服务端时间
→ 进入 active 等待页
→ 页面自动进入当前 Speed Networking / Live Question / Learning Signal
→ 可独立举手或撤回
→ Exit Pulse 打开后进入 Lobby/作答页
→ 阅读 Identified/Pseudonymous/Anonymous 与结果可见性告知
→ 提交并获得 confirmed / unknown / rejected 状态；Anonymous confirmed 仅返回无身份 opaque receipt，不返回逐条精确时间
→ locked 后查看获准结果或等待课堂完成
```

扫码只定位课堂，OAuth 只确认登录主体，Check-In 才建立出勤事实。页面预加载、打开错误链接或仅完成认证不得自动记签到。重复 Check-In 按 `ClassSession + RosterMember` 幂等返回同一事实。

## 4. 动态 QR 与恢复

- QR 每 10 秒显示新签名时间桶 Token；服务端只接受当前及前两个桶，更早和未来桶拒绝。
- 学生在有效窗口内兑换后获得最长 5 分钟、绑定课堂与浏览器流程 nonce 的句柄，OAuth 跳转跨桶不要求重新扫码。
- 旧 QR 不能建立新的流程，但不会清退已签到学生。
- 已签到恢复依据 Account、Course Membership 和 SessionParticipant，不依赖原 Join Ticket。
- 手工访问码提供可撤销、较稳定的无障碍/弱网回退，不与二维码同频强制轮换。

## 5. Exit Pulse 配置与参与模式

Admin/Teacher 在 Open 前配置问题、选项、必答/选答、截止、参与模式和结果可见性。支持单选、多选、量表、排序和自由文本。Open 时形成不可变配置快照；修改模板不改变已经 Open/Locked/Closed 的 Instance。

每场 ClassSession 最多创建一个 Exit Pulse。G1 的标准闭环必须运行它；教师也可以不创建而直接完成课堂，这只是产品允许的跳过路径，不算 G1 演示通过。

| 模式         | 学生告知                                                | 业务边界                                  |
| ------------ | ------------------------------------------------------- | ----------------------------------------- |
| Identified   | 系统和获准 Operator 保留身份关联；姓名默认不公开        | Response 可关联 RosterMember              |
| Pseudonymous | 系统和获准 Operator 保留真实映射；同学只见 Display Name | 业务映射受权限控制                        |
| Anonymous    | 提交不与学生身份建立可查询关联                          | 资格消费与内容分离，日志/导出不得旁路关联 |

参与模式与展示策略分别冻结。把结果设为“教师私有”或“审核后公开”不能改变 Response 是否带身份关联。

Anonymous 只允许一次完整提交。已保存 opaque receipt 可查询原状态；首次响应丢失或 receipt 单独丢失时，当前浏览器使用完整重放元组（同一 capability、`content_attempt_id` 和相同内容）取回原 receipt。receipt 不在且重放元组也不可用时只能明确显示“无法确认”；不得按 Account 查询、跨设备恢复、补发资格、创建新内容 Attempt 或由教师逐名修复。

## 6. 状态机

### 6.1 Class Session

```text
draft → check_in_open → active → completed
```

- draft：入口只说明尚未开放。
- check_in_open：正常签到写 `present`。
- active：迟到入口在 `activated_at + 30 minutes` 前可继续 Check-In 并写 `late`；服务端到点自动关闭，关闭入口不改变 active 状态。
- completed：拒绝新的 Check-In 和 Survey 写入，只提供获准历史与删除入口。

`complete_session` 只在唯一 Exit Pulse Instance 已 `closed` 或从未创建时成功，并原子生成 revision 1。`locked` 仍待结果审核/关闭，不能被完成命令跳过。

### 6.2 Exit Pulse Instance

```text
lobby → open → locked → closed
```

- lobby：配置尚可修改，参与模式和可见性尚未冻结。
- open：接收符合快照的响应。
- locked：截止后不再接收新增或修改，结果待审核/发布/收口。
- closed：只能从 locked 在最终投影成功后进入，可被 Class Session 完成引用；Operator 不能提前 close。

## 7. Timer 与提交恢复

- 数据库 `opens_at/closes_at` 是唯一权威；客户端 Timer 仅展示服务端事实。
- `+1 分钟` 每次明确点击使用新幂等键；网络重试复用旧键。
- 不存在暂停、继续、重置、提前结束或其他加时选项。
- 首次加载、SSE 重连、版本跳跃和轮询降级都重新读取 REST 权威快照。
- Identified/Pseudonymous 提交请求超时后显示“正在确认刚才的提交”，只查询同一 Attempt；不得让学生新建重复 Response。
- Anonymous 请求超时后只可用当前浏览器保存的同一 capability、`content_attempt_id` 和相同内容重放；内容入口不接受 Account Session，也不返回逐条精确接收时间。
- 截止竞争按服务端完整接收时间裁决，worker 延迟不放宽截止。

## 8. 完成、导出和删除

Class Session 完成时冻结签到与 Exit Pulse 获准结果。完成后只允许获准 Attendance Correction，并要求 `expected_revision` 生成不可变 revision n+1；当前 MVP 没有 Networking/Competition 纠正。导出必须引用明确 Frozen Result Revision，按身份模式裁剪字段。

删除命令取得 Deletion Intent Journal 回执后才接受；入口、下载和在线授权立即失效，备份清理与恢复重放按 ADR-0005 执行。学生旧入口统一返回完成或不存在，不展示课堂历史内容。

## 9. 延期流程

ADR-0022 已恢复 Speed Networking、Live Poll、Learning Difficulty Signal 和 Digital Hand Raise 的有界首课流程。Anonymous Questions、Answer Wall、Speed List、Random Student Selection、Assignment 和 Sandbox 继续只作 backlog 研究；不得从历史九项目标直接恢复。
