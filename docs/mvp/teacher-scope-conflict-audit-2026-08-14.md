# 2026-09-01 教师 Scope 与当前 Classroom Tool 基线冲突审计

> 日期：2026-08-14
> 状态：历史冲突审计；P0 已由 [`teacher-confirmed-scope-resolution-2026-08-14.md`](teacher-confirmed-scope-resolution-2026-08-14.md) 和 ADR-0021 关闭。下文保留裁决前分析，不得作为当前阻断清单。
> 输入 A：[`incoming-teacher-scope-2026-09-01.md`](incoming-teacher-scope-2026-09-01.md)
> 输入 B：项目方在同次对话中转述的老师反馈
> 对照基线：2026-08-14 MVP 文档、ADR、CT-S00–CT-S19 与已冻结视觉基线

## 1. 当时结论（已被后续裁决关闭）

视觉语言本身没有被老师反馈推翻，可冻结色彩、字体、布局、密度、响应式、状态层级、可访问性和组件语法。不能同时冻结页面清单和业务文案，因为最新反馈会移除、推迟或改写若干界面。

当前不能直接宣布新的 MVP 范围已经一致：输入 A 仍要求七个 Activity 和两个 Session Tool，输入 B 却表示课堂闭环缩窄、Digital Hand Raise 推迟；输入 A 要求可配置问卷，当前基线把 Exit Pulse 定义为固定一题；输入 A 的三种参与模式也与当前 ADR 的隐私语义不同。这些不是措辞差异，而会改变 Schema、权限、API、Slice 和验收。

可以继续 CT-S00、CT-S01、CT-S03 及 CT-S02 中不依赖最终角色命名的 Account、IdentityBinding、Course/RosterMember 和服务端 Session 基础。Activity 身份模式、问卷 Schema、Speed Networking 展示、Timer API 和最终 Gate 应在下表的 P0 项关闭后再冻结。

## 2. 差异矩阵

| 主题 | 当前基线 | 新反馈/附件 | 判断 | 主要影响 |
|---|---|---|---|---|
| 视觉设计 | 设计评审 0 Critical / 0 Major，四张核心稿与三张高风险状态稿 | 要求先冻结视觉 | 对齐 | 冻结设计系统；范围变化只调整内容映射，不重新讨论审美方向 |
| MVP 功能集合 | 七个 Activity + Digital Hand Raise + Random Student Selection；T-C08 待老师复核 | 输入 A 仍列九项；输入 B 表示课堂闭环只留最后的 Exit Pulse | **P0 来源冲突** | T-C08、G1/G2/G4、CT-S06–CT-S14、Catalog 与教师简版 |
| Admin/Teacher 权限 | MVP 只有 Teacher/Student；Classroom Administrator 在 Post-MVP，Teacher 不能管理其他 Teacher | 输入 A 增加 Admin，且 Teacher 在 MVP 可与 Admin 同权限 | **P0 权限冲突** | ADR-0012、Course 权限、教师管理、删除/导出/数据管理页面与审计 |
| 参与模式 | `Named / Confidential / Pseudonymous / Strict Anonymous`；当前 Pseudonymous 不向任课教师提供日常来源映射 | 输入 A 为 `Identified / Pseudonymous / Anonymous`；其中 Pseudonymous 仍允许系统和教师保留真实映射，Anonymous 才不可查询 | **P0 语义冲突** | ADR-0003/0009、Response Schema、telemetry、告知、导出、调查权限和 200 人匿名边界测试 |
| Exit Pulse / 问卷 | Exit Pulse 是固定一题、可选启动、教师私有；Live Poll 等使用专属 Definition | 输入 A 要求通用可配置问卷，Exit Pulse 不得写死；输入 B 表示课堂闭环保留 Exit Pulse | **P0 产品冲突** | CT-S05-Core、CT-S07、CT-S10/12、Question/Option/Response Schema、教师配置 UI |
| Speed Networking 身份 | 当前学生按 Activity Display Name 参与，不向学生暴露花名册姓名；教师看班级聚合，大屏无实名 | 输入 A 要求 Identified、真实姓名参与且大屏隐藏；输入 B 表示实名但默认不显示姓名 | **P0 可见性未闭合** | CT-S06、ADR-0009/0015、Lobby/选择器、教师视图、学生互选、导出和隐私告知 |
| Digital Hand Raise | ADR-0008/0015 纳入 MVP Session Tool，CT-S08 无决定门 | 输入 A 纳入；输入 B 推迟，未来集成 Classroom Social Feed | **P0 来源冲突** | CT-S08、Catalog 外工具区、G4 范围；ADR-0008 可保留为未来领域边界 |
| Assignment | 当前为完整 MVP 支线 CT-S16→CT-S17→CT-S18，Snapshot 受 T-C02 | 输入 A 明确全部移入 backlog；输入 B 表示重要但可稍等，并继续向其他课程调研 | **明确范围冲突，倾向移出当前 MVP** | T-C02、G3、ADR-0013/0014/0020 状态、MinIO 启用时点、Assignment 页面与 Persona |
| Timer | 无暂停/继续/重置；固定 `+3/+5/+10`，并有提前结束 | 输入 B 要求只有可重复点击的固定 `+1` 加时 | **明确控制冲突** | T-C05、CT-S05-Timing、OpenAPI、教师运行态截图和验收；是否仍保留“提前结束”需补一句裁决 |
| 扫码、认证与签到 | 扫码定位课堂；OAuth 证明 Account；学生知情后独立 Check-In；服务端写入成功才显示已签到 | 输入 B 不理解“认证或扫码不等于签到”，并要求学生设备显示签到成功 | **流程不冲突，需要解释** | 保留 ADR-0010；学生端必须区分“已登录”“签到处理中”“已签到/迟到签到” |
| QR 每 10 秒轮换 | 当前 Join Ticket 可轮换/撤销，但未固定 10 秒 | 输入 B 请求每 10 秒轮换 | **可实现，需固定容错语义** | Join Ticket/Launch Package 契约、大屏、入口恢复、容量测试；不要求每 10 秒写数据库 |
| 个人/项目小组与工作模式 | Activity 只区分个人/临时 Activity Team；正式 Project Team 明确为 Post-MVP | 输入 B 要求个人、项目小组字段和工作模式；同时将 Assignment 暂缓并等待其他课程调研 | **P0 领域冲突/需求不足** | ADR-0015、Course/Assignment/Activity 所有权；须区分长期 ProjectTeam 与临时 ActivityTeam |
| Answer Wall | 确定性规则只给候选，教师最终编辑发布；T-C03/ADR-0006 尚未由潘剑韬老师接受 | 输入 A 基本一致，但输入 B 明确表示“不够清楚” | **未接受，继续阻断** | CT-S13 不应进入首批开发；需先给老师看更具体的输入—候选—人工修订—发布示例 |
| 200 人验收 | 200 学生 + 教师 + 大屏，含容量、重连、幂等、隔离和匿名边界 | 输入 A 给出 99%、<1%、p95 1.5s、大屏 3s、零丢失/重复、90 分钟及 20–30 真机 | 基本对齐并更具体 | 可直接吸收为 CT-S19/G4 的验收阈值，需区分合成负载和目标教室真机证据 |

## 3. “扫码或认证不等于签到”是什么意思

三个动作回答不同问题：

1. **扫码/打开链接**回答“想进入哪一场课堂”，QR 中的入口凭证不包含学生身份；
2. **WeCom OAuth/登录**回答“当前是谁”，但不知道学生是否已经阅读当前课堂、是否要参加以及入口是否仍开放；
3. **Check-In**才是写入出勤事实的业务命令，服务端同时校验 Account、课程成员资格、当前入口和课堂状态，并幂等写入 `present` 或 `late`。

这不是要求学生看不到结果。正确学生流程应为：

```text
扫码 → 登录/认证 → 显示课程与课堂 → 学生点击“确认签到”
→ 显示“正在确认签到”
→ 服务端成功后在学生设备明确显示“已签到，服务器记录时间 HH:mm:ss”
→ 进入课堂等待页
```

这样避免仅预览 QR、OAuth 回调、链接预加载或打开错误课堂时被自动记为出勤，也让迟到、无资格、入口关闭和重复请求有明确结果。如果项目方决定扫描并完成 OAuth 后自动签到，则必须明确撤销 ADR-0010 的知情确认边界，并重新定义误签到纠正与学生告知；不建议为了少一次点击合并三个语义。

## 4. QR 每 10 秒轮换的可行方案

可做，200 人规模下生成频率不是性能问题。建议轮换的是**未签到者使用的短期 QR 表示**，而不是反复创建/删除 Class Session 或清退已签到学生：

- 服务端为同一 Class Session 按 10 秒时间桶签发 HMAC/签名短期入口，QR 每 10 秒刷新；
- 每个码建议允许 20–30 秒兑换窗口，接受当前和前一个/两个时间桶，避免相机识别、弱网和 OAuth 跳转刚好跨桶时失败；
- 扫码一旦在窗口内兑换，服务端发放一次短期流程句柄，后续 OAuth 和确认签到不再要求原 QR 仍在屏幕上；
- 已签到学生通过 Account、RosterMember 和 SessionParticipant 恢复，不依赖旧 QR；
- 访问码/无障碍回退可以使用独立、较稳定且可主动撤销的表示，不能因动态 QR 让无法快速扫码的学生失去入口；
- Token 可由服务端按时间桶计算或短期缓存，无需每 10 秒写 PostgreSQL；容量测试应覆盖 200 人同一轮换窗口集中兑换、跨桶弱网和重复扫描。

若安全目标只是避免课后复用，30–60 秒轮换更宽容；若老师明确要求 10 秒，可以按上述宽限窗口实现。视觉大屏只替换 QR 图形和“二维码每 10 秒更新”文字，不需要重新设计整个页面。

## 5. 个人、项目小组与工作模式

当前 `ActivityTeam` 是单个 Activity Instance 内的临时现场小组，不能冒充跨周项目组。若老师需要课程作业的稳定项目组，应新增不同领域概念：

```text
Course
└─ ProjectTeam（稳定、课程级、可跨 Assignment）
   └─ ProjectTeamMember

WorkMode = individual | project_team
```

`WorkMode` 应属于具体可交付工作（通常是 Assignment 或项目任务）的配置快照，而不是 Account 的永久属性。一个学生可能在同一课程里对作业 A 个人完成、对项目 B 按项目组完成。由于 Assignment 已倾向移出本次 MVP，建议当前只保留命名与未来扩展边界，不在 CT-S02 或 ActivityTeam 表中提前增加无消费者字段。待计算机科学导论老师说明组队形成、换组、组长、共同提交、个人贡献和评分方式后，再为 Assignment/Project 立专项 ADR。

## 6. 对已冻结视觉稿的影响

冻结的是设计系统和交互原则，不是错误业务内容。以下参考仍有效：大学蓝/暖白视觉语言、三端密度、44px 触控、权威事实优先、单一主操作、响应式断点、网络恢复和失败状态层级。

以下界面只能作为**结构参考**，不能原样进入实现：

- 教师 Activity Open 的 `+3/+5/+10` 必须等待 `+1` 与“提前结束”最终口径；
- 教师 Catalog 的七项和 Digital Hand Raise 工具入口必须等待最终 MVP 集合；
- Speed Networking Lobby 的 Display Name/实名展示必须等待可见性矩阵；
- Exit Pulse 固定一题稿必须等待“固定题还是通用问卷模板”；
- Assignment 页面保留为 backlog 视觉参考，不进入当前 MVP 工程 handoff；
- Answer Wall 在老师认为流程不清楚前不得仅凭视觉稿宣称可开发。

这不要求重新进行色彩、字体、圆角、密度或整体构图偏好问答。产品口径关闭后，只需要按冻结组件替换内容和控制。

## 7. 建议的裁决顺序

1. **范围源优先级**：确认“九项范围”还是“课堂闭环窄范围”代表 2026-09-01 最终 Gate；
2. **参与模式语义**：用“谁能从哪张表查询到 Account”关闭 Identified/Pseudonymous/Anonymous 映射；
3. **Exit Pulse**：确认固定一题、可配置单问卷模板，还是完整通用 Survey Builder；
4. **Speed Networking 可见性**：分别确认系统、教师、学生本人、其他学生和大屏是否看到实名/Display Name；
5. **Timer**：确认重复 `+1`，以及是否保留提前结束；
6. **角色**：确认 Admin 是独立产品角色、与 Teacher 同权限的标签，还是教学平台内部配置职责；
7. **ProjectTeam**：等待课程调研后再决定是否只为 Assignment 建模；
8. **Answer Wall**：用一页具体示例重新确认，不继续抽象讨论算法。

Assignment 与 Digital Hand Raise 可以先从当前 MVP Gate 移到 backlog，不需要推翻其领域 ADR；ADR 状态应改为“边界保留、当前交付延期”，避免未来重新发明不兼容模型。
