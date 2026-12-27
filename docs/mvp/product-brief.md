# Classroom Tool 产品 MVP Brief

> 状态：2026-09-01 老师窄范围基线 + 2026-08-25 项目方首课互动增补
> 主要读者：潘剑韬老师、朱令纬老师、两名开发负责人
> 当前上游：[`teacher-confirmed-scope-resolution-2026-08-14.md`](teacher-confirmed-scope-resolution-2026-08-14.md)、[`first-class-interaction-scope-addendum-2026-08-25.md`](first-class-interaction-scope-addendum-2026-08-25.md)、[`ADR-0021`](../adr/0021-september-2026-narrow-scope-and-participation-modes.md) 与 [`ADR-0022`](../adr/0022-first-class-interaction-pilot-scope.md)

## 1. 产品目标

Classroom Tool 是当前教学平台中的课堂模块。2026-09-01 MVP 只证明一个可靠闭环：200 名学生通过动态 QR 和企业微信进入课堂，主动确认签到，完成一份可配置 Exit Pulse；Admin/Teacher 能查看获准结果、导出、完成课堂并按权限删除。MVP 不把打开链接或登录冒充签到，不把匿名内容重新关联，也不依赖一次性原型架构。

成熟产品仍可在相同 Course、Roster、ClassSession、Survey/Activity、HTTP、PostgreSQL、Outbox、SSE 和对象存储边界上增加其他课堂活动与 Assignment；当前缩范围不改变正式技术架构。

2026-08-25 项目方在本地演示后追加一个有界首课互动包：签到自动关闭、可复用 Survey 模板、Speed Networking、Live Poll、Learning Difficulty Signal 和 Digital Hand Raise。该增补用于本地试点和后续老师演示，不代表老师或学校已批准扩展范围或正式上线。

## 2. 用户、权限与渠道

| 模式/入口         | MVP 定位                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Admin / Teacher   | 共用一个 Operator Web 和相同权限集合，管理课程、Roster、课堂、Exit Pulse、结果、导出、纠正和删除；不建设独立管理员控制台 |
| Student           | 一套响应式 Web；正式课堂优先在企业微信内认证，普通浏览器用于内部演练或学校批准的回退                                     |
| Classroom Display | 独立只读 Web，只消费 DisplayGrant 允许的 QR、状态和公开投影；不是用户角色                                                |

Admin/Teacher 标签不能让前端自行提权，服务端仍按 Account、IdentityBinding、Course Membership 和能力授权。当前产品不实现 Authorized Investigator、案件或 Anonymous 来源查询能力。

## 3. 2026-09-01 产品结构

```text
Course
├─ Roster / Identity
└─ Class Session
   ├─ Dynamic Join QR / Check-In
   └─ Survey Runtime
      └─ Exit Pulse Instance → Lobby → Open → Locked → Closed
```

`ClassSession` 使用 `draft → check_in_open → active → completed`。`ExitPulseInstance` 使用 `lobby → open → locked → closed`；Open 命令原子冻结配置。课堂只有在 Exit Pulse 已 closed 或从未创建时才能 completed，并在事务中生成 Frozen Result revision 1。

## 4. 核心 User Flow

```text
Admin/Teacher 创建并开放课堂
→ 大屏显示每 10 秒更新的 QR、短链接和回退访问码
→ Student 扫码，完成 WeCom OAuth
→ 页面显示课程/课堂与数据用途
→ Student 点击“确认签到”
→ 服务端幂等写入 present/late
→ 学生设备显示“已签到/已记录迟到签到 + 服务端时间”
→ 等待或进入 Exit Pulse Lobby
→ Admin/Teacher 冻结配置并打开 Exit Pulse
→ Student 提交并获得 confirmed/unknown/rejected 明确状态
→ 截止自动锁定，Admin/Teacher 查看或审核后公开获准结果
→ 关闭 Exit Pulse，完成课堂，导出或删除
```

扫码只说明“进入哪堂课”，OAuth 只说明“当前是谁”，Check-In 才是出勤事实。动态 QR 在 10 秒轮换时接受 20–30 秒兑换宽限；扫码在窗口内兑换后，OAuth 和 Check-In 不再依赖原 QR。

## 5. Exit Pulse 与 Survey Core

Exit Pulse 是通用 Survey Core 的结课用途，不是写死的一道固定题。Admin/Teacher 可以：

- 创建和修改问题及答案选项；
- 使用单选、多选、量表、排序和自由文本；
- 设置必答/选答、开放时间和截止时间；
- 选择 Identified、Pseudonymous 或 Anonymous；
- 设置教师私有、班级汇总或审核后公开；
- 查看提交数量并从指定 Frozen Result Revision 导出获准结果。

Open 后，问题、选项、校验、参与模式和可见性形成不可变配置快照。Identified/Pseudonymous 提交结果不明时只查询同一次 Attempt，不创建新响应；Anonymous 可用已保存的 opaque receipt 查询，或用当前浏览器保存的完整重放元组（同一 capability、`content_attempt_id` 和相同内容）取回原 receipt。两种材料均不可用时，不提供按身份恢复或补发。默认结果教师私有。

## 6. 参与模式与展示策略

| 模式         | 服务端身份边界                            | 默认展示                                   |
| ------------ | ----------------------------------------- | ------------------------------------------ |
| Identified   | Survey Response 保留 Account/Roster 关联  | 真实姓名是否显示由独立策略决定，默认不公开 |
| Pseudonymous | 系统和获准 Admin/Teacher 保留真实身份映射 | 同学只看到学生选择的 Display Name          |
| Anonymous    | 业务提交不建立可按学生查询的身份关联      | 只显示匿名内容或班级汇总                   |

参与模式在 Open 前锁定，不能通过切换大屏或结果可见性改变身份存储语义。Anonymous 按 ADR-0003 使用 Eligibility Domain 盲签一次性 capability，再由无 Cookie Content Domain 独立写入回答；两个域不共享 token、Attempt、请求/trace ID 或精确时间。当前 Anonymous 一次完整提交后不可改答，日志、追踪和导出也不能旁路泄露身份。

## 7. Timer

- 服务端 `opens_at/closes_at` 是唯一权威，断线不延长；
- 无暂停、继续、重置、自定义时长或提前结束；
- 唯一运行中控制是 `+1 分钟`；每次明确点击原子增加一分钟，可以重复点击；
- 网络重试复用同一幂等键，不得重复加时；不同点击使用新键；
- 截止由数据库事实裁决，worker 延迟不能接收超时提交。

## 8. 历史、导出和删除

获准 Admin/Teacher 可查看已完成课堂的基本信息、签到汇总、Exit Pulse 冻结结果、必要纠正和指定修订导出；不提供过程时间轴、状态重演、学生操作轨迹或课堂录像。学生 completed 入口只显示完成提示，不提供课堂历史中心。

删除先写入 Deletion Intent Journal，线上入口、下载和授权立即失效；备份与恢复证明继续按 ADR-0005 关闭。当前没有 `AssignmentArtifact` 删除链。

## 9. 200 人验收

必须支持 200 个 Student 客户端、1 个 Admin/Teacher 客户端和 1 个只读大屏，并证明：

- 至少 99% 的学生成功进入并签到；
- 非预期请求失败率低于 1%；
- Survey 提交确认延迟 p95 低于 1.5 秒；
- 大屏在 3 秒内更新；
- 已确认签到和提交零丢失、零重复；
- 跨课堂泄露和 Anonymous 身份泄露为零；
- 连续运行 90 分钟无状态漂移或资源耗尽；
- 目标教室以 20–30 部真实手机测试企业微信、普通浏览器和校园 Wi-Fi，并另行确认校园网可承载约 200 台终端。

## 10. 明确延期

以下内容仍不属于本轮首课互动 Gate：

- Anonymous Questions、Answer Wall、Speed List；
- Random Student Selection；
- Assignment、文件上传、Sandbox 绑定、Workspace Snapshot、`AssignmentArtifact`；
- 自动评分、AI 作业评价、批注、查重、学生画像；
- 正式 ProjectTeam UI 和 Assignment WorkMode；
- 录音、转写、总结、微信小程序、教师 Copilot 和 Agent 功能。

Speed Networking、Learning Difficulty Signal、Live Poll/Voting 和 Digital Hand Raise 已由 ADR-0022 恢复为本地首课试点范围。Answer Wall 因老师认为当前说明不够清楚而继续返回需求澄清。Assignment 等计算机科学导论课程调研后再确定个人/项目小组、共同提交和评分流程。

## 11. 发布门槛

当前 MVP 的实现主线为 CT-S00–CT-S05、CT-S07、CT-S15、CT-S16 和 CT-S19。完整开发验收止于“真实试点准入申请就绪”：适用功能、WeCom/动态 QR、200 人容量、三种参与模式隔离、删除/恢复、可访问性、告警和运行手册证据均可追踪。它不代表学校已经批准实际试点；试点发现 P0/P1 时必须撤回受影响 Gate 并重新验收。
