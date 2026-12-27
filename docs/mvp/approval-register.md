# Classroom Tool MVP 决策与审批登记

> 2026-09-12 并行开工准备：[三线交接包](../parallel/2026-09-12/README.md) 固定 A 老师控制权、B 模板与归档、C 授课工作台的共同代码基线、边界和验收。TA 老师新设计已收到，用户明确暂不实施，覆盖下文此前的“等待老师反馈”状态。


> 2026-09-12 后续决策：[统一授课工作台、模板分组与归档管理](teaching-console-template-archive-2026-09-12.md) 已由项目方确认。模板仅在归档后再次确认才能永久删除；课堂本轮只增加归档与恢复。TA Werewolf 等待老师反馈。本次仅文档更新，尚未实施。


> 2026-09-12 局部需求更新：[老师控制权与 TA Werewolf 冻结决策](teacher-control-ta-werewolf-2026-09-12.md) 是本次计时、重开与游戏范围的优先依据，替代下文相冲突的旧计时限制；TA 游戏仅保留项目方方案，现等待老师反馈，暂不实施；不替代其他范围。需求已确认不等于实现、运行验证或学校批准，细节建议与未决项见该文 C 节。


> 文档状态：2026-08-14 老师最新意见回写后的开发基线；产品代码与运行证据尚未产生
> 维护规则：老师原始要求、老师反馈摘要、项目方确认、老师批准、技术 ADR 和实现验证分层登记，任何一层不得替代另一层。

> 2026-08-25 增补：项目方在本地演示后授权首课互动开发，详见 [`first-class-interaction-scope-addendum-2026-08-25.md`](first-class-interaction-scope-addendum-2026-08-25.md) 与 ADR-0022。该授权不改写老师原始意见，也不代表学校准入。

## 1. 老师最新意见已确认的产品基线

- 2026-09-01 MVP 只交付“动态 QR/认证/显式签到 → 可配置 Exit Pulse → 完成、查看/导出、删除”的课堂闭环；其他六个 Activity、两个 Session Tool 和 Assignment 均不构成本次 Gate；
- Classroom Tool 仍是当前教学平台中的课堂模块，直接拥有 Course、RosterMember、Class Session、Survey/Activity 和签到事实；Assignment 领域边界保留但本次延期；
- 产品模式为 Admin、Teacher、Student；课堂大屏是只读授权界面。Admin 与 Teacher 在本次 MVP 使用同一个 Operator Web 和同一权限集合，不建设独立超级后台或管理员控制台；
- 学生端只做一套响应式 Web；正式课堂优先在企业微信内使用 WeCom OAuth，普通浏览器用于内部演练或学校批准的异常回退；
- 单个 Class Session 支持 200 名学生同时在线，另加 1 个 Admin/Teacher 客户端和 1 个只读大屏；
- 大屏 QR 每 10 秒更新；服务端接受当前及前两个 10 秒桶（实际兑换年龄为 20–30 秒），兑换后签发 5 分钟 JoinFlowHandle 供 OAuth/Check-In 跨桶完成。扫码只定位课堂、认证只确定 Account，学生主动 Check-In 成功后设备明确显示服务端签到时间；
- 每场 Class Session 最多创建一个 Exit Pulse；它是通用可配置 Survey 的结课用途，不再是固定一题；支持单选、多选、量表、排序和自由文本，以及必答/选答、开放/截止、参与模式和教师私有/班级汇总/审核后公开；
- 活动参与模式采用 Identified、Pseudonymous、Anonymous，并与展示策略分离；Anonymous 业务提交不得建立可按学生查询的关联；
- Timer 不支持暂停、继续、重置、自定义时长、提前结束或 `+3/+5/+10`；唯一运行中控制为可重复点击、每次幂等增加一分钟的 `+1 分钟`；
- 历史复盘只允许获准 Admin/Teacher 查看已完成课堂的基本信息、签到汇总、Exit Pulse 冻结结果、必要纠正和导出；不建设过程时间轴、状态重演、学生操作轨迹或课堂录像；
- Class Session 只能在唯一 Exit Pulse 已 `closed`（或从未创建）时完成；`complete_session` 原子冻结当前获准事实并生成不可变 revision 1。完成后的获准 Attendance Correction 必须携带 `expected_revision` 并生成不可变 revision n+1；
- Speed Networking 延期：未来采用 Identified，系统保留实名关联，但同伴、大屏和默认聚合视图隐藏姓名，不启用个人排名；
- Digital Hand Raise 延期，未来优先作为 Classroom Social Feed 的组成能力重新设计；Random Student Selection、Learning Difficulty Signal、Anonymous Questions、Live Poll/Voting、Answer Wall 和 Speed List 同时进入 backlog；
- Answer Wall 当前“不够清楚”，既有候选分组路线不得写成老师已接受；后续先用具体示例重新确认；
- Assignment、文件上传、Sandbox、Snapshot、Artifact、自动评分、AI 作业评价和学生画像全部延期，过渡期使用现有作业渠道；
- 保留 `WorkMode = individual | project_team` 与课程级 ProjectTeam 的未来领域边界，但在计算机科学导论课程调研完成前不加入本次数据库和 UI；
- 正式上线默认按获批留存矩阵保留，Admin/Teacher 可按权限提前删除；内部演练可完成后立即删除；
- 完整 MVP 的开发验收止于 G4“真实试点准入申请就绪”，不声称学校已经批准；试点发现 P0/P1 时必须撤回受影响 Gate 并重新验收。

## 1.1 已确认的技术基线

- MVP 是成熟产品的第一阶段：首版允许自管 Linux 单机 Docker Compose 的主机级单点，但领域、API、数据库、任务、文件和实时协议不采用后续必然推倒的临时实现；
- 技术栈为 TypeScript、React/Next.js、独立 NestJS/Fastify API、pnpm + Turborepo、OpenAPI-first；
- PostgreSQL + Drizzle/显式 SQL 是业务与服务端会话权威；Redis 只缓存/广播，不能承载不可替代事实；
- 浏览器实时采用 SSE Projection Invalidation，业务写入只走 HTTP；后台任务采用 Redis/BullMQ + Transactional Outbox；
- Exit Pulse 导出采用 MinIO/S3 API；Assignment Artifact 只保留未来边界。Nginx 负责入口/TLS/SSE 代理，OpenTelemetry 作为观测标准接口；
- ADR-0002/0018/0019/0020 已由项目方接受；部署恢复、Schema/索引、故障注入、对象删除/备份和 200 人容量仍须用实现证据关闭。

## 1.2 2026-08-25 项目方首课互动授权

- Goal 1：开课 30 分钟后自动关闭迟到签到、Student/Display 自动收敛、Course 范围 Exit Pulse 模板；
- Goal 2：CT-S06 Speed Networking，Identified、短码双向确认、无个人排名、大屏只见聚合；
- Goal 3：CT-S12 Live Question/Poll、CT-S10 Learning Difficulty Signal、CT-S08 Digital Hand Raise；
- Goal 4：首课累计功能与 200 人合成验收，不冒充 CT-S19/G4；
- CT-S09、CT-S11、CT-S13、CT-S14、CT-S17、CT-S18 继续延期；
- Anonymous、正式 WeCom、学校数据、正式恢复、90 分钟 soak、真机校园网和生产告警不进入本轮。

T-C06、T-C07、T-C08 的“延期”结论对原 2026-09-01 老师 Gate 仍是历史事实；ADR-0022 只记录项目方此后的本地首课试点开发授权。

## 2. 老师复核项关闭结果

| ID    | 关闭结果                                                           | 当前影响                                                       |
| ----- | ------------------------------------------------------------------ | -------------------------------------------------------------- |
| T-C01 | 当前 MVP 不交付 Speed List/Competition 导出                        | Competition 格式延期；CT-S15 保留并实现 Exit Pulse/Survey 导出 |
| T-C02 | Assignment 与 Sandbox 全部延期                                     | 仅 CT-S17–CT-S18 移出当前 Gate；CT-S16 保留给 Survey 导出对象  |
| T-C03 | Answer Wall 当前不够清楚，未接受                                   | CT-S13 延期；ADR-0006 不再阻断当前 MVP                         |
| T-C04 | 录音、转写和总结不进入当前 MVP                                     | 关闭，不阻断 G4                                                |
| T-C05 | 关闭为仅可重复 `+1 分钟`，无暂停/继续/重置/提前结束                | CT-S05 可按新契约开发                                          |
| T-C06 | Speed Networking 延期；未来不采集焦点/切屏监控                     | 不阻断当前 MVP                                                 |
| T-C07 | Speed Networking 延期；未来无个人排名/Top Performers，默认隐藏姓名 | 不阻断当前 MVP                                                 |
| T-C08 | 关闭为 2026-09-01 只上架可配置 Exit Pulse                          | 当前完整 MVP 范围已冻结；其他 Activity/Session Tool 延期       |

老师决定门不再阻断 CT-S00–CT-S05、CT-S07、CT-S15、CT-S16 和 CT-S19。当前剩余阻断来自实现依赖、学校治理和运行证据，而不是 T-C01–T-C08。

## 3. 按 Slice / 真实试点时点关闭的技术事项

本表不是 CT-S00 的统一前置门。每项只在“阻断范围”所列的 endpoint、Slice 或 Gate 前关闭；其余主线可按依赖继续。

| 项目                                          | 负责方                                         | 关闭证据                                                                                                                                               | 阻断范围                                                                                       |
| --------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| ADR-0002/0018/0019/0020 实现证据              | 教学平台开发负责人                             | Compose 部署/恢复、Schema/索引、Outbox/Redis/SSE 故障、S3 生命周期、OTel 与容量报告                                                                    | CT-S19/G4；不阻断 CT-S00 建仓                                                                  |
| ADR-0003 与三种模式隔离实现                   | 教学平台开发负责人；学校批准真实课堂治理边界   | 盲签套件/库与测试向量、Eligibility/Content 双域、无 Cookie 入口、三种模式存储/查询/导出矩阵、Anonymous 零身份关联测试、Pseudonymous 日常权限与最小审计 | Anonymous endpoint 合入前须完成技术评审；真实学生 Survey 与 CT-S19/G4 还需实现、安全和学校证据 |
| ADR-0005：删除、最低审计与 Clean Backup Epoch | 教学平台开发负责人；学校批准正式期限和证明标准 | 项目方已关闭业务硬删除、两类不可连接记录、90/365 天留存、月度 HMAC，以及线上立即失效 + ≤24h Clean Backup Epoch + 恢复前重放 Journal；G1 只待功能测试   | 无项目方决定阻断 G1；Journal/Clean Epoch/恢复运行证据和学校批准阻断 CT-S19/G4；不阻断主体开发  |
| 动态 QR 与 WeCom 实际环境                     | 教学平台开发负责人；学校                       | 10 秒轮换、20–30 秒兑换宽限、OAuth 跨桶、显式签到、恢复和 200 人集中扫码证据                                                                           | CT-S04/G1 与 CT-S19/G4                                                                         |

已关闭的工程组织边界：ADR-0017 已确认当前仓库为文档与契约中心；Classroom Tool 与监管基础设施使用两个独立 Git 仓库/开发工作区。现有监管网关 PoC 因与实际 Sandbox/中转站能力错位而弃用，不迁移、不作为兼容基线；后续开发对话负责归档或删除旧代码并创建新工程，不属于本次文档对话的代码工作。

ADR-0003 已接受 Anonymous 双域盲签协议，ADR-0004/0009 已完成三模式迁移；实现与安全证据尚未产生。ADR-0006、0008、0013、0014 只保留历史/未来领域边界，对应能力已移出 2026-09-01 MVP。

## 4. 外部依赖

- 学校提供企业微信应用、可信域名、成员覆盖、`CorpID + UserID`—花名册映射和停用传播；
- 学校/法律批准正式数据分类、最长保留期限、备份清理 SLA 和删除证明标准；
- 达到 G4 后，实际真实试点由潘剑韬老师主责教学运行、朱令纬老师参与评审，两名开发负责人分别支持所拥有系统，并与学校确认排期、最终准入和事故升级路径；尚未排期不改变开发完成状态，试点结果另行报告；
- 公共结果具体人数门槛由潘剑韬老师确定并满足学校治理要求；未确定时系统默认私密。

## 5. 不属于本次审批

监管网关 PoC 的生产就绪、供应商接入、模型额度与策略，以及微信小程序、其他 Activity、Session Tool、Assignment、自动评分、学生画像和独立 Administrator UI 均不属于本次 Classroom Tool MVP 范围审批。
