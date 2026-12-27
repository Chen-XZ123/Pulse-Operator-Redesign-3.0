# Classroom Tool 2026-09-01 教师最新意见裁决

> 状态：当前产品与开发权威；2026-08-14 由项目方确认按老师最新意见执行
> 适用目标：2026-09-01 Classroom Tool MVP
> 上游输入：[`incoming-teacher-scope-2026-09-01.md`](incoming-teacher-scope-2026-09-01.md) 与项目方同次转述的老师后续意见

## 1. 来源优先级

老师后续逐项意见晚于附件正文。两者冲突时，以项目方转述的后续意见为准；附件中未被推翻的权限、三种参与模式、通用问卷和 200 人验收继续有效。

本文件自确认起取代 [`teacher-scope-conflict-audit-2026-08-14.md`](teacher-scope-conflict-audit-2026-08-14.md) 的“待裁决”状态，并作为审批登记、ADR、Slice、追踪和视觉实现映射的上游来源。旧文档和视觉稿只保留历史证据，不得继续把九项功能或 Assignment 写成 2026-09-01 完成门槛。

## 2. 2026-09-01 MVP 闭环

当前交付闭环固定为：

```text
Admin/Teacher 创建并开放 Class Session
→ 大屏展示每 10 秒轮换的 QR
→ Student 扫码并完成认证
→ Student 主动确认签到
→ 学生设备显示服务端已记录的签到成功状态
→ Admin/Teacher 启动可配置 Exit Pulse
→ Student 提交，教师查看获准结果/导出
→ 关闭 Exit Pulse 并完成 Class Session
→ 按权限查看、导出和删除
```

2026-09-01 MVP 只上架 Exit Pulse，不把其他 Activity 或 Session Tool 作为当前交付 Gate。通用 Activity/Survey 边界仍需保证后续扩展不推倒，但不得为了未来功能提前实现当前闭环不需要的专属页面、状态或算法。

## 3. 权限和界面模式

- 产品模式为 `Admin`、`Teacher`、`Student`；课堂大屏是只读授权界面，不是用户角色。
- 2026-09-01 MVP 中 Admin 与 Teacher 使用同一 Operator Web 和同一权限集合，不建设独立超级后台或独立管理员控制台。
- 共享权限包括课程、课堂、Roster、Exit Pulse、获准数据、导出、纠正和删除；身份来源和课程资格仍由服务端授权，不允许前端角色选择器自我提权。
- 当前 API、Schema、导航和权限矩阵不实现 `Authorized Investigator`、调查案件或来源 telemetry。只保留一条未来架构原则：若学校另行批准非 Anonymous 调查用途，调查职责必须与日常 Admin/Teacher 分离；任何未来职责都不得查询 Anonymous 来源。

## 4. 参与模式

活动在开放前选择并锁定一种模式，且与大屏/公开展示策略分离：

| 模式 | 身份关联 | 默认展示 |
|---|---|---|
| `Identified` | 系统和获准 Admin/Teacher 保留 Account/Roster 关联 | 不等于公开姓名；是否显示真实姓名由独立展示策略决定 |
| `Pseudonymous` | 系统和获准 Admin/Teacher 保留真实身份映射 | 同学只看到学生选择的 Display Name |
| `Anonymous` | 业务提交不建立可按学生查询的身份关联 | 只显示匿名内容或班级汇总 |

当前文档中的 `Named / Confidential / Pseudonymous / Strict Anonymous` 不再作为产品 UI 术语。实现必须在迁移 ADR 中明确旧语义到新语义的映射，尤其不能把旧 Pseudonymous 的“教师不可日常查询”静默改写成新 Pseudonymous 的“教师保留映射”。

## 5. Exit Pulse 与通用问卷

- Exit Pulse 不再是写死的一道固定题，而是通用 Survey 能力在结课场景中的模板/用途。
- Admin/Teacher 可以创建和修改问题、答案选项、必答/选答、开放与截止时间、参与模式和结果可见性。
- MVP 支持单选、多选、量表、排序和自由文本。
- 结果可见性支持教师私有、班级汇总、审核后公开；默认教师私有。
- Exit Pulse 的问卷配置在打开时形成不可变快照；开放后不得静默改题或改变参与模式。
- 每场 Class Session 最多创建一个 Exit Pulse；G1 必须实际运行它，但产品允许教师未创建时直接完成课堂。
- 2026-09-01 只上架 Exit Pulse；Baseline Survey、Live Poll/Voting 和 Learning Difficulty Signal 以后复用同一 Survey Core，但不是本次 Gate。

## 6. 入口、认证和签到

- 扫码只确定 Class Session；认证只确定 Account；Check-In 才写入 `present/late` 出勤事实。
- 学生必须在看到课程/课堂信息后主动发送一次幂等 Check-In，不因打开页面、OAuth callback 或链接预加载自动签到。
- Check-In 成功后，学生设备明确显示“已签到”或“已记录迟到签到”及服务端记录时间，再进入等待页。Class Session 进入 `active` 前成功 Check-In 为 `present`；进入 `active` 后只有迟到入口仍开放时才能写 `late`。
- 大屏 QR 每 10 秒更新。服务端只接受当前及前两个 10 秒桶，形成实际 20–30 秒兑换年龄；更早和未来桶拒绝。兑换成功后签发最长 5 分钟、绑定课堂和浏览器流程 nonce 的 JoinFlowHandle，OAuth/Check-In 不再依赖原 QR 仍有效。
- 轮换 Token 使用签名时间桶或等价短期凭证，不要求每 10 秒写 PostgreSQL；已签到学生恢复课堂不依赖旧 QR。
- 手工访问码/无障碍回退保持独立可撤销入口，不能因动态 QR 排除弱网或无法快速扫码的学生。

## 7. Timer

- 不提供暂停、继续或重置。
- 唯一教师运行中时间控制是固定 `+1 分钟`；可以重复点击，每次基于服务端当前 `closes_at` 原子增加一分钟。
- 不提供 `+3/+5/+10`、自定义时长或提前结束。
- 重复请求必须使用幂等键，不能因网络重试多加一分钟；不同明确点击各自使用新幂等键。
- 截止正确性继续由 PostgreSQL `closes_at` 决定，不依赖浏览器 Timer 或 BullMQ 准点执行。

## 8. 延期能力

以下能力保留领域边界和历史设计，但不进入 2026-09-01 MVP Gate：

- Speed Networking：未来采用 `Identified`；系统保留真实身份关联，但学生同伴、课堂大屏和默认聚合视图不显示姓名，不启用个人排名或 Top Performers；具体教师实名查看入口在后续 Slice 冻结前确认。
- Digital Hand Raise：延期，未来优先作为 Classroom Social Feed 的组成能力重新设计；现有独立 Session Tool ADR 只作历史边界参考。
- Random Student Selection、Learning Difficulty Signal、Anonymous Questions、Live Poll/Voting、Answer Wall 和 Speed List：全部进入 backlog。
- Answer Wall：老师当前认为流程不够清楚；不得把 ADR-0006 或既有视觉概念写成已接受方案，后续先以具体输入—候选—教师修改—发布示例重新确认。
- Assignment、文件上传、Sandbox 配对、Workspace Snapshot、Artifact、自动评分、AI 作业评价和学生画像：全部延期；过渡期继续使用现有作业渠道。

Assignment 仍是重要后续模块。项目方将向计算机科学导论老师调研个人作业、项目小组、组长/成员变更、共同提交、个人贡献与评分方式，再决定正式模型。

## 9. 个人与项目小组

- 若未来恢复 `ActivityTeam`，该术语只表示单个 Activity Instance 内的临时小组，不能代表跨周项目小组；当前 Schema/API/Gate 不创建该对象。
- 保留未来 `WorkMode = individual | project_team` 和课程级 `ProjectTeam / ProjectTeamMember` 的术语边界。
- WorkMode 应属于具体工作项的配置快照，不是 Account 或 RosterMember 的永久属性。
- 在 Assignment/Project 调研完成前，不在 2026-09-01 数据库中加入无当前消费者的项目组字段，也不建设项目组 UI。

## 10. 200 人验收

2026-09-01 MVP 必须支持 200 个 Student 客户端、1 个 Admin/Teacher 客户端和 1 个只读大屏，并至少证明：

- 至少 99% 的学生成功进入并签到；
- 非预期请求失败率低于 1%；
- 提交确认延迟 p95 低于 1.5 秒；
- 大屏在 3 秒内更新；
- 已确认签到和 Survey 提交零丢失、零重复；
- 跨课堂泄露和 Anonymous 身份泄露为零；
- 连续运行 90 分钟无状态漂移或资源耗尽；
- 目标教室使用 20–30 部真实手机验证企业微信、普通浏览器和校园 Wi-Fi，并另行确认校园网可承载约 200 台终端。

## 11. 视觉冻结

设计 token、视觉语言、三端密度、响应式、状态层级、组件与可访问性原则保持冻结。以下旧稿只作结构或 backlog 参考：

- Teacher Activity Open：将 `+3/+5/+10` 和提前结束替换为单一 `+1 分钟`；Catalog 只显示 Exit Pulse；不显示 Digital Hand Raise。
- Student Speed Networking 与教师 Networking 状态：移入 backlog，并按 Identified + 默认隐藏姓名重新映射。
- Assignment 页面与 workspace_changed：移入 backlog。
- Exit Pulse：使用冻结设计系统补充可配置 Survey，而不是重新做视觉方向。

范围变更不重新开启颜色、字体、圆角、动效和整体构图偏好讨论。
