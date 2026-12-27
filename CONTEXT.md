> 团队入口更新（2026-11-12）：当前开发起点见 [团队开发基线](DEVELOPMENT-BASELINE.md)。下文保留历史阶段与权威规则；其中进度和“当前”描述不代表最新应用状态。

# Vibe Coding 课程平台

本上下文描述课程平台中受控模型访问、课堂活动和学习评价所共享的核心语言。

## 四个实施板块

**自建模型中转站（供应聚合层）**:
基于开源项目 `QuantumNous/new-api` 部署、由课程自主管理并面向模型供应商的聚合服务，拥有供应商连接、上游凭证、模型映射和课程级成本事实。它不拥有学生身份、学生处罚或课程策略。
_Avoid_: 监管网关、ModelServer、学生中转站

**New API 实现基线**:
自建模型中转站实际部署所使用的 `QuantumNous/new-api` 固定版本及其接口行为，是监管层对接中转站时必须核验的实现事实。历史研究版本和旧监管网关 PoC 都不能替代当前部署基线。当前候选版本尚未固定；必须以实际部署的 commit/tag、镜像 digest、本地修改、迁移、认证和黑盒契约清单关闭。
_Avoid_: New API `latest`、旧网关兼容基线、Classroom Tool 产品 API

**学生 Vibe Coding Sandbox**:
为单个学生运行 AI Coding 工具、学生代码和工作区的隔离执行环境。它消费课程授权但不决定学生额度、监管规则或供应商路由。
_Avoid_: 教学平台、监管网关、共享终端

**教学平台系统**:
面向学生、教师和管理员的课程控制面，拥有学校身份接入、花名册、角色工作流和页面呈现。它发起管理意图，但不转发或检查模型正文。
_Avoid_: 模型网关、在线 IDE、监管引擎

**监管网关层**:
位于 AI Coding 工具与自建模型中转站之间的学生级执行面，拥有模型协议接入、学生授权、额度、策略处置和监管审计。它不保管供应商长期凭证，也不运行学生代码。
_Avoid_: 中转站、Sandbox、教学平台后端

**课程规范数据**:
由教学平台拥有的学校身份引用、课程、花名册、角色和已批准配置，是课程管理事实的唯一来源。监管网关不能反向维护第二套花名册。
_Avoid_: 网关账号、共享数据库、监管记录

**网关执行投影**:
监管网关从课程规范数据同步的最小、带版本运行时视图，只用于授权、额度和策略执行。教学平台表达管理意图，只有网关回执成功后才表示运行时已经生效。
_Avoid_: 课程主数据、数据副本、页面状态

**Classroom Tool 产品 MVP**:
面向 Vibe Coding 课堂的签到与反馈工具。2026-09-01 当前范围只交付“动态 QR / WeCom OAuth / 显式签到 → 可配置 Exit Pulse → 完成、导出、删除”；其他 Activity、Session Tool、Assignment 和 AI 评价均延期。它帮助教师获得可行动的班级信号，但不把课堂活动变成监控或学习评价。
_Avoid_: 监管网关 PoC、作业提交系统、自动评价系统、完整课程管理平台

**主教学负责人（潘剑韬老师）**:
Classroom Tool 教学设计、功能范围和教学适用性的最终裁决者；当教学意见不一致时负责关闭决定。
_Avoid_: 泛称课程负责人、多人无限期共同审批

**教学评审人（朱令纬老师）**:
参与需求与教学设计评审并记录意见或异议，但不取代主教学负责人的最终教学裁决。
_Avoid_: 第二主负责人、额外否决层

**教学平台开发负责人**:
负责 Classroom Tool、监管层及其系统联动，并拥有 Classroom Tool 侧契约和产品语义；跨系统接口僵局按 MVP 验收目标关闭范围。
_Avoid_: 泛称产品负责人、所有系统实现负责人

**Sandbox 与中转站开发负责人**:
负责 Vibe Coding Sandbox、自用模型中转站及其对接能力，并拥有这些系统的内部实现。
_Avoid_: 教学平台开发负责人、跨系统产品范围最终裁决者

**学校**:
为真实课堂提供 WeCom、花名册和正式数据治理要求，并决定真实课堂准入的外部主体。
_Avoid_: 日常功能设计者、算法选型人、开发团队

**文档与契约中心**:
承载 Classroom Tool 产品基线、领域语言、决策和跨系统协议的共同来源，不拥有教学平台、监管基础设施或 Sandbox 的应用实现。
_Avoid_: 教学平台代码仓库、监管基础设施代码仓库、共享运行时

**Activity Instance Display Name**:
学生对每个 Activity Instance 确认一次、并由该 Instance 全部 Round 复用的名称快照。开始时锁定已进入者；允许迟到加入时，迟到者必须在任何 Activity 写入前确认并立即锁定。新 Instance 必须重新确认；它是展示层，不是身份凭证或永久昵称。
_Avoid_: 每个 Round 重复确认、登录姓名、永久昵称、身份凭证、花名册姓名

**Participation Identity Mode**:
Exit Pulse 的身份关联语义，取 `Identified / Pseudonymous / Anonymous`，并与结果可见性分离。Identified 保留课程身份关联；Pseudonymous 允许获准 Admin/Teacher 访问受控映射而同伴只见 Display Name；Anonymous 的业务内容无可按学生查询的身份关联。
_Avoid_: Named/Confidential/Strict Anonymous 新接口术语、把 Pseudonymous 当成无系统映射、把隐藏姓名等同 Anonymous、用结果公开范围代替身份模式

**Anonymous Label**:
Pseudonymous 活动中向同伴展示的本次 Display Name。它不是身份凭证，也不证明业务内容属于 Anonymous 模式。
_Avoid_: 花名册姓名、永久昵称、匿名身份凭证、Anonymous 业务隔离证明

**MVP Student Channel**:
MVP 唯一的响应式 Web 学生端，正式课堂优先在企业微信内使用，普通浏览器作为内部演练或异常回退。
_Avoid_: 微信小程序、两套学生端、企微网页跳转小程序

**Account**:
Classroom Tool 中可被认证的登录主体，用于回答“当前是谁”。它本身不永久携带 Teacher 或 Student 角色，能否访问某门 Course 必须由该 Course 的成员资格决定。
_Avoid_: TeacherAccount、StudentAccount、全局教师角色、课程成员资格

**IdentityBinding**:
一个外部或内部认证主体与一个 Account 的唯一当前关联。一个 Account 可以拥有多个 IdentityBinding，但姓名、学号和 Display Name 都不能自行建立或合并这种关联。
_Avoid_: CourseMembership、姓名匹配、自动账号合并、认证凭据

**退出登录（Sign-out）**:
结束当前设备上的当前登录会话，不改变 Account、IdentityBinding、课程成员资格或既有业务记录。
_Avoid_: 停用、撤销课程资格、账号关闭、注销

**停用（Disable）**:
可恢复地禁止继续使用某个 Account 或 IdentityBinding。Account 停用影响全部课程；IdentityBinding 停用只阻止该认证主体继续登录，不删除任何业务记录。
_Avoid_: 退出登录、撤销课程资格、账号关闭、数据删除

**撤销课程资格（Revoke Membership）**:
结束 Account 在指定 Course 中的 CourseTeacher 或 RosterMember 资格，不影响该 Account 在其他课程中的资格，也不删除既有课堂和作业事实。
_Avoid_: Account 停用、退出登录、删除学生历史数据

**账号关闭（Account Closure）**:
永久关闭一个 Account，使其不再恢复为原登录主体，并转入正式的数据保留、匿名化或删除流程。它不等于立即抹除所有历史事实。
_Avoid_: 退出登录、临时停用、撤销单门课程资格、立即删除

**CourseTeacher**:
Account 在某门 Course 中获得的教师成员资格，用于授予该课程内的教师能力。同一 Account 在其他 Course 中不因这项资格自动成为教师。
_Avoid_: TeacherAccount、全局教师、跨课程管理员

**RosterMember**:
Account 在某门 Course 中获得的学生花名册资格，承载该课程的规范学生身份与资格状态。同一 Account 在其他 Course 中可以没有资格或拥有不同角色。
_Avoid_: StudentAccount、全局学生角色、登录主体

**课程级花名册覆盖（Course Roster Override）**:
CourseTeacher 对本课程 RosterMember 字段所作的可审计修正，用于课堂运行但不改写学校权威身份数据。学校同步与覆盖冲突时必须显式提示并由受控流程解决。
_Avoid_: 修改 WeCom 身份、覆盖学校主数据、Account 编辑、静默同步胜出

**教师事实纠正（Teacher Correction）**:
CourseTeacher 使用本人身份和明确原因，对产品允许修正的既有课堂事实建立可审计更正。它保留原值且不能伪装成学生签到、回答或提交。
_Avoid_: 冒充学生、代学生提交、覆盖原始证据、通用数据编辑

**课后窄纠正（Post-Completion Correction）**:
Class Session 完成后，获准 Admin/Teacher 对 Attendance 等明确允许字段追加的受限事实纠正。当前范围不允许补交或修改 Exit Pulse Response；延期 Activity 的纠正规则不进入当前实现。
_Avoid_: 通用历史编辑、补交回答、重开 Exit Pulse、覆盖学生原始提交、预建延期功能裁决入口

**冻结结果版本（Frozen Result Revision）**:
Class Session 在 Exit Pulse 已 closed 或从未创建时完成，并从当时获准的签到与 Exit Pulse 事实原子产生 `revision 1`；后续获准纠正以 `expected_revision` 产生不可变的 `revision n + 1`。后续导出明确引用修订号；它不是学生响应版本或事件重放快照。
_Avoid_: locked Exit Pulse 直接完成课堂、active 中提前冻结、覆盖旧结果、Response 版本、课堂状态重演、无版本导出

**提前离场（Left Early）**:
CourseTeacher 通过 Attendance Correction 记录的本场出勤结果。MVP 不提供学生自助离场动作；关闭页面、断网、退出登录或租约失效都不会自动形成提前离场。
_Avoid_: 在线状态、学生退出按钮、断线推断、纪律事实

**内部演练身份**:
只在开发、自动化测试和内部演练中使用的合成 Account 及其预置 CourseTeacher/RosterMember 课程成员资格，不代表真实学校成员，也不能作为正式课堂异常回退凭证。
_Avoid_: 正式学生账号、WeCom 身份、生产回退账号、角色选择器

**Classroom Join Ticket**:
单个 Class Session 的入口凭证族；动态 QR、短链接和访问码只是课堂定位方式。它不携带学生身份，也不单独构成签到事实。动态 QR 使用 Rotating Join Token，兑换后以 Join Flow Handle 跨越 OAuth 跳转。
_Avoid_: 每生二维码、签到凭证、学生身份、永久入口令牌、OAuth 成功即签到

**Rotating Join Token**:
按 10 秒时间桶派生并签名的动态 QR 入口表示；服务端只接受当前及前两个桶，形成实际 20–30 秒兑换年龄，不为每次轮换写一行数据库记录。
_Avoid_: 每 10 秒数据库轮询写入、长期二维码、OAuth 回调参数、签到事实

**Join Flow Handle**:
Rotating Join Token 或其他有效入口兑换后签发、最长 5 分钟并绑定 ClassSession 与浏览器流程 nonce 的短期句柄，使 WeCom OAuth、用途说明和显式 Check-In 可以安全跨越 QR 时间桶。它不能替代 Account、课程资格或签到命令。
_Avoid_: 复用原二维码完成 OAuth、长期会话、AttendanceRecord、绕过课程资格

**课堂恢复资格（Session Resume Eligibility）**:
已成功 Check-In 的 SessionParticipant 依据当前有效 Account、Course Membership 和课堂状态恢复同一 Class Session 的资格。它不再依赖最初使用的 Join Ticket，因此入口轮换或撤销不会清退已签到学生。
_Avoid_: 永久课堂访问、忽略账号停用、重复签到、Join Ticket 复用

**课堂访问码（Classroom Access Code）**:
Join Ticket 的 8 位去混淆大写字母/数字手工输入表示，展示为 `XXXX-XXXX`。它只用于定位课堂入口，不是身份、签到凭证或 URL 中的高熵 Ticket。
_Avoid_: 学生密码、课程 PIN、可自定义口令、短链接 Token

**迟到入口（Late Check-In Entry）**:
Class Session 进入 active 后仍允许合资格 RosterMember 主动签到的 Join Ticket 状态；成功签到自动形成 late 出勤事实，直到教师关闭入口或课堂完成。
_Avoid_: 人工补签、开放 Activity、无期限课程入口、自动缺勤判定

**入口信息裁剪（Entry Disclosure Shaping）**:
按调用方是否认证及是否具有当前 Course 资格，限制 Join Ticket 错误页面可透露的课堂信息。无资格者统一得到模糊无效结果，合资格成员只得到可操作状态，授权教师才看到精确排错原因。
_Avoid_: 课程枚举、向陌生人显示课程名、向学生暴露内部错误、成员资格探测

**DisplayGrant**:
教师为单个 Class Session 签发的短期只读课堂大屏授权，只允许读取该场课堂获准公开的状态和结果投影。它不是产品角色，也不继承教师会话或 Course 级长期权限。
_Avoid_: 教师 Cookie、Course 令牌、永久大屏账号、公开分享链接

**Activity Lobby**:
当前指 Exit Pulse 从创建到 `open` 前的配置/告知状态。Operator 可检查题目、截止、参与模式和结果可见性，学生只读取必要告知；当前不含 Team 或全员 Ready 门槛。
_Avoid_: 签到页、花名册全员屏障、Team、参与评分

**Activity Ready（延期）**:
学生在 Lobby 中表达“已准备进入本轮”的临时状态。它不等同签到、活动提交或参与评价。
当前 Exit Pulse 不建该字段；未来恢复需由新 Slice/Gate 证明用途。
_Avoid_: 当前 Schema、签到成功、完成活动、参与分数

**ParticipantLease（延期）**:
一个 RosterMember 在单个 Activity Instance 中当前唯一的学生写入设备租约。多个设备可以读取课堂状态，但只有持有租约的设备可执行 Ready、Team 和响应写入；短暂断线不会释放租约，显式接管使旧设备立即只读。
它不是当前 Exit Pulse Schema；本轮以 Attempt/幂等和资格约束解决重复写入，未来引入设备接管时再立契约。
_Avoid_: 当前 Schema、登录会话、签到事实、设备身份、永久设备绑定

**未提交 Activity 草稿（Unsubmitted Activity Draft）**:
学生在当前设备、当前 Activity Instance 中已经输入或选择，但尚未由服务端确认接收为正式 Activity Response 的内容。它不是业务事实，默认不上传、不同步到其他设备，也不包括结果不明的已发起提交。
_Avoid_: Activity Response、AssignmentArtifact、Sandbox Workspace、按键轨迹、云草稿

**Activity Catalog**:
教师在签到后可选择启动的获准上架课堂能力清单。2026-08-25 首课试点只放行 Exit Pulse、Speed Networking、Live Poll 和 Learning Difficulty Signal；其他延期能力不得以禁用卡片、隐藏路由或占位接口进入当前产品。Catalog 不承担课程编排。
_Avoid_: 活动队列、课程计划、功能路线图、把 backlog 显示为即将上线

**Activity Definition**:
产品获准从 Catalog 上架和启动的一种课堂互动类型。“获准”只是范围决定，不证明代码已实现；课程题目和某次运行都不是新的 Definition。
_Avoid_: Activity Instance、课程题目、活动运行记录

**Activity Template**:
基于某个 Definition 的 Course 范围可复用题目与配置组合。当前 SurveyDefinition 承担 Exit Pulse、Live Poll 和 Learning Difficulty Signal 的模板内容；模板不是运行事实，修改后不改变已 Open 的 Instance snapshot。
_Avoid_: Activity Definition、Activity Instance、MVP 静态 Catalog 项

**Exit Pulse**:
教师在 active Class Session 中配置并启动的课堂结束反馈 Survey。支持单选、多选、量表、排序和自由文本，Open 时冻结题目、校验、截止、Participation Identity Mode 与结果可见性。每场仍最多一个；它与 Live Poll/Learning Difficulty Signal 是不同用途。
_Avoid_: 固定一题、把其他 Survey Instance 当 Exit Pulse、把 OAuth/签到当作回答

**Survey Definition**:
可复用的题目与配置定义；当前获准用途是 Exit Pulse、Live Poll 和 Learning Difficulty Signal。问题数量不固定、题型可重复；修改 Definition 不改变已经 Open 的 Survey Configuration Snapshot。
_Avoid_: Activity Instance、任意无约束 JSON、未授权 Survey 用途自动进入 Catalog

**Exit Pulse Instance**:
Survey Definition 在一个 Class Session 中的唯一结课运行快照；每场最多一个，按 `lobby/open/locked/closed` 变化。Open 后不可修改题目、选项、校验、截止、身份模式或结果可见性。
_Avoid_: Class Session、固定一题、可重开旧实例、配置随 Definition 漂移

**Activity Instance**:
教师从 Catalog 启动某项课堂能力的一次独立运行，拥有自己的 Lobby、模式、响应和结果。首课试点特化为 ExitPulseInstance、LivePollInstance、LearningSignalInstance 和 SpeedNetworkingInstance；同一时刻最多一个 Activity 接收新的学生输入。
_Avoid_: Exit Pulse 重复启动、活动类型、课程会话、同时开放多个学生输入 Activity

**Networking Connection**:
单个 SpeedNetworkingInstance 中，两名合资格 RosterMember 通过课堂绑定短码双向确认后形成的唯一无向连接。它是 Identified 业务事实，但默认聚合和 Classroom Display 不显示姓名、连接边或个人次数。
_Avoid_: 好友关系、长期社交图、单端声明、团队、排名、焦点/切屏监控

**Hand Raise Item**:
active ClassSession 中某个 RosterMember 的唯一当前举手队列项。学生可举手或撤回，Course Operator 可 acknowledge、serve 或 clear；它不属于 Survey Response、Attendance、评分或画像。
_Avoid_: 问卷回答、匿名问题、学习困难信号、参与分数、Display 个人名单

**Activity Round（延期）**:
Activity Instance 内有顺序的响应阶段，可表达主轮/修复轮或前测/后测。一个 Instance 至少有一轮，同一时刻最多一轮接收响应。
当前 Exit Pulse 不创建 Round 表或端点。
_Avoid_: 当前 Schema、Activity Instance、Class Session、Catalog 项目

**Reveal Policy**:
Activity 结果何时以及向谁可见的规则，与 Instance/Round 生命周期分开。
_Avoid_: Activity 状态、Round 状态、教师审核流程

**Publication State**:
需要教师主动发布的结果是否已经发布。它不表示 Activity 是否开放、锁定或关闭。
_Avoid_: Activity Lifecycle、Reveal Policy、多阶段审批状态

**Activity Response（通用未来边界）**:
Activity 共用的可靠接收概念；当前实现使用题型专属 SurveyResponse 并直接关联 ExitPulseInstance，不创建通用 Round 响应表。它不等于无约束答案 JSON 或必然可识别学生。
_Avoid_: 当前泛化表、通用答案 JSON、学生身份默认字段

**Effective Response**:
当前 Definition 认可并用于结果计算的响应，不包括本地草稿、校验失败或未确认请求。
_Avoid_: 任意提交尝试、客户端草稿、完整编辑历史

**Competition Strategy（延期）**:
竞赛型 Activity Instance 在启动时锁定的计分口径。它只服务显式竞赛，不是通用参与评分。
_Avoid_: 原始按键数、通用参与分、事后任意换规则

**Competition Unit（延期）**:
Speed List 团队排行榜中的一个锁定 Activity Team，不按成员人数拆分或折算得分；2–4 人 Team 在同一榜单按相同 Competition Strategy 计分，人数只作为教师复核信息。
_Avoid_: 人均分、团队人数归一化、学生个人竞赛分、正式项目组

**Shared Rank（延期）**:
两个或多个 Competition Unit 在当前 Strategy 的主得分相同时拥有同一名次；除 `first-valid-answer` 本身以服务端接收时间作为主判据外，时间只作证据，不用于拆分同分。
_Avoid_: 时间次级破同分、教师指定并列赢家、客户端时间排名、随机破同分

**Competition Validation State（延期）**:
Speed List Entry 的语义有效性，只取 `pending_review/valid/invalid`；它与是否重复、所属类别及 Team 是否取消资格相互独立。
_Avoid_: 把 duplicate 当作无效、用类别代替有效性、把 Team 取消资格写进答案状态

**Competition Duplicate Relation（延期）**:
一条语义有效的 Speed List Entry 与已计数规范答案之间的重复关系；重复答案仍是有效证据，但不增加有效唯一数。
_Avoid_: duplicate 验证状态、删除重复原始答案、用覆盖方式改写旧关系

**Competition Dictionary Snapshot（延期）**:
由教师在 Activity Definition 中配置、并在 Activity Instance 启动时冻结的类别与别名映射版本。服务端规范化固定为 `Unicode NFKC → 去首尾 Unicode 空白 → 连续 Unicode 空白折叠为 U+0020 → Unicode Default Case Folding`，并记录规则/Unicode 数据版本；内部标点、连字符、斜杠、加号、数字和版本信息保留。未命中的答案保持未分类或 `pending_review`，锁定后的合并/拆分只能追加 Competition Review 并重算投影。
_Avoid_: 跨课堂自动学习、运行中静默改字典、模糊算法自动归并、覆盖原始答案或旧字典版本

**Competition Evidence（延期）**:
为解释竞赛排名而保留的目的受限答案验证与裁决记录。它不是学生点击流或完整行为历史。
_Avoid_: 行为监控日志、Activity Event 全量历史、匿名来源调查 telemetry

**Answer Wall Candidate Group（延期）**:
确定性规则根据当前 Activity Instance 冻结的教师关键词、别名和字面词项配置生成的可解释分组建议。它不是已发布结果；冲突或未命中答案留待分组，只有教师确认后的 AnswerWallCluster/AnswerWallView 才是可发布投影。
_Avoid_: 自动发布、强制最近组、模型/Embedding 输出、跨系统发送答案、把最大组当作正确答案

**Deletion Batch Proof**:
业务数据硬删除后写入独立安全域的不可反查批次证明，只含删除软件版本、UTC 自然日、各存储类型成功/失败数量、随机任务 ID 的 HMAC 指纹、执行结果和重试次数；保存 365 天。它不支持按课程、Session、Assignment、教师或学生反查，也不是产品墓碑。
_Avoid_: 会话 ID、标题、对象键、学生引用、精确业务时间线、产品查询接口、可逆映射

**Deletion Security Audit**:
删除成功后保留在独立安全域 90 天的最小操作者审计，只含操作者 Account、删除操作类型、授权结果、UTC 自然周和稳定结果码；不含目标业务标识，也不与 Deletion Batch Proof 共用任务指纹或可连接键。
_Avoid_: ClassSession/Assignment/ExportArtifact/AssignmentArtifact ID、标题、对象键、任务 ID、内容摘要、教师/支持查询、与批次证明连接

**Clean Backup Epoch**:
线上数据失效后，为完成永久删除而在 24 小时内生成并验证新的 PostgreSQL + MinIO 一致恢复点，再销毁所有可能含已删数据的旧备份集及其加密密钥的换代过程。多个删除可合并进入同一 Epoch；完成前删除保持 `pending_backup_cleanup`。
_Avoid_: 等待自然到期、恢复抑制墓碑、旧备份继续可恢复、备份不可用时宣称完成

**Deletion Intent Journal**:
删除命令获确认前写入独立加密控制域的临时目标关联意图，用于主机故障恢复和 Clean Backup Epoch 前重放。它只在删除未完成期间存在，永久删除完成后必须清除，不是长期墓碑或产品审计。
_Avoid_: 长期目标清单、产品查询、完成后保留、未持久化便执行删除

**Activity Event**:
必要白名单中的课堂事实，用于恢复关键状态或审计影响公平/可见性的操作。它不是学生行为轨迹或来源调查记录。
_Avoid_: 点击流、原始通信日志、完整事件溯源、telemetry 调查记录

**Transactional Outbox**:
与领域写入处于同一事务的待投递事实，用于可靠触发异步工作。队列投递失败时可从它恢复；它不是业务事件总线或完整事件历史。
_Avoid_: 事务提交后无恢复记录的直接入队、Activity Event 全量历史、Redis 业务真相

**Projection Invalidation**:
通知客户端某个受控结果投影已有新版本、应重新读取权威快照的最小信号。它本身不携带完整业务结果，也不保证可靠回放。
_Avoid_: 业务响应、可靠事件日志、客户端状态真相、原始学生内容

**ExportArtifact**:
当前 Survey 导出的权威元数据，明确引用 Frozen Result Revision；生成文件的字节由服务端生成键并按 S3 API 存储。对象写入完成不等于 ExportArtifact 已进入成功状态；Assignment/Snapshot 不复用当前表或接口。
_Avoid_: 泛化 Artifact 表、AssignmentArtifact、Sandbox Workspace、数据库 BLOB、宿主机任意文件路径、对象上传完成即业务成功

**Participation Mode**:
历史文档中表示个人或临时 Activity Team 的旧术语。当前新接口不得再用它表示身份模式；未来工作方式统一另建 `WorkMode = individual | project_team`，但不进入本次 Schema。
_Avoid_: Participation Identity Mode、结果展示范围、当前数据库字段、把临时 Activity Team 等同课程 ProjectTeam

**WorkMode（延期）**:
未来 Assignment 或其他明确业务中表示 `individual | project_team` 的工作方式。它与 Participation Identity Mode、结果可见性和临时 Activity Team 相互独立；当前 MVP 不建字段。
_Avoid_: 当前 Schema、身份模式、匿名模式、单次 Activity Lobby 组队

**ProjectTeam（延期）**:
未来课程级、可跨多个工作项复用的项目小组。成员、生命周期、共同提交和退出规则等待计算机科学导论课程调研，不得由当前 MVP 预设。
_Avoid_: 当前 Course/Roster 字段、Activity Team、随机分组、把团队 Display Name 当身份

**Activity Team（延期）**:
学生在 Lobby 通过短码自助组成、只属于一个 Activity Instance 的临时小组。它不由系统随机或教师逐人分配，也不是课程正式项目组。
_Avoid_: Project Team、随机分组、教师分配、Speed Networking 关系边

**Activity Team Join Code（延期）**:
只允许合资格 Lobby 参与者加入当前 Activity Team 的短码，Activity 开始后失效。它不是课堂入口或身份凭证。
_Avoid_: Classroom Join Ticket、课程邀请码、附近的人、团队永久口令

**Unmatched Pool（延期）**:
Team Activity Lobby 中供未成组学生查看同模式 Display Name、开放补位 Team 和名额的临时自助空间。它不形成社交关系、评价或长期记录。
_Avoid_: 教师分组队列、随机分组、公开未成组名单、社交网络

**Individual Fallback（延期）**:
Team Activity 中未成组或迟到学生使用的替代参与路径，由具体 Definition 声明。它不表示缺席、失败或低参与。
_Avoid_: 单人 Team、自动分组、负面参与标记、Team 排名成员

**Session Tool**:
可在 active ClassSession 中与当前 Activity 并行使用的轻量课堂能力。首课试点只实现 Digital Hand Raise，不建设完整 Classroom Social Feed；Random Student Selection 仍需重新开 Gate。
_Avoid_: Activity Instance、Assignment、签到事实、未授权工具入口

**Class Session**:
一堂课的运行容器，先显式签到，再进入可选 Exit Pulse 的 active 状态，最后由获准 Admin/Teacher 完成。完成要求 Exit Pulse 已 closed 或从未创建。
_Avoid_: OAuth 自动签到、固定多活动流水线、Exit Pulse Instance、开发 Slice

**历史复盘（Class Session Review）**:
获准 Admin/Teacher 对已完成 Class Session 的冻结结果视图，包括课堂基本信息、签到汇总、Exit Pulse 最终 Result Projection、必要纠错记录和获准导出。它不是按时间播放课堂过程或重建运行状态。
_Avoid_: 学生课堂历史中心、时间轴回放、状态重演、学生操作轨迹、完整事件历史、课堂录像

**Activity Lifecycle**:
单个 Activity Instance 从 Lobby 到运行、锁定和关闭的生命周期，与 Class Session 和 Round 分开。
_Avoid_: 课堂阶段、课程周次、并行活动

**Classroom Capacity**:
单个 Class Session 支持 200 名同时在线学生，另加教师端和课堂大屏。它不表示 200 个班级或全员同时上传满额文件。
_Avoid_: 系统总用户数、200 个班级、文件上传吞吐量

**Assignment**:
延期领域：Course 下独立于 Class Session 的异步提交任务。计算机科学导论课程调研完成前，不进入当前 MVP 的 Schema、API、导航或 Gate。
_Avoid_: 当前 MVP 能力、Classroom Activity、预建文件上传、默认假设个人提交

**Assignment Submission**:
RosterMember 对某个 Assignment 的延期提交关系及状态。未来的 AssignmentArtifact 只有完整校验成功后才能替换旧提交；它不是当前 ExportArtifact 的另一种类型。
_Avoid_: Activity Response、匿名上传、学习评价

**Workspace Snapshot**:
学生明确触发、由 Sandbox 从本人所选项目范围生成的不可变提交快照。它不是 Workspace 备份，也不授予 Classroom Tool 浏览未提交工作区的权限。
_Avoid_: Workspace 备份、实时工作区、教师远程浏览

**Snapshot Attempt**:
一次“从 Sandbox 提交”的可恢复处理过程。只有成功完成生成、转交和校验才形成 Assignment Submission，失败不替换已有 AssignmentArtifact。
_Avoid_: 部分提交、教师待审核提交、开始上传即算提交

**Sandbox Workspace**:
由现有 Sandbox 拥有、供学生持续编辑的个人工作区。它不是已提交作业，Classroom Tool 和教师不能把它当作可浏览的 AssignmentArtifact。
_Avoid_: AssignmentArtifact、教师共享目录、课堂附件库

**Sandbox Pairing**:
学生在两个系统分别登录后，用一次性配对码确认课程成员与本人 Sandbox 账号的当前关系。它不共享密码或会话，也不替代身份、课程资格或提交授权。
_Avoid_: 姓名匹配、Display Name 匹配、共享账号、教师逐名映射、企微 SSO

**AssignmentArtifact（延期）**:
未来 Assignment Submission 引用的不可变文件协议，可来自 Workspace Snapshot 或手工上传。它不是学生 Workspace 本身，也不进入当前 Schema、OpenAPI 或 `ExportArtifact` 表。
_Avoid_: Workspace、历史版本库、多附件集合

**Exceptional Re-identification（历史/延期）**:
旧 Pseudonymous telemetry 方案中的例外调查概念。当前 Pseudonymous 使用受控日常映射，Anonymous 没有重新识别例外；当前不建调查 API、Schema 或流程。
_Avoid_: 当前功能、教师查 Anonymous 学生、日常身份搜索、自动处分

**Pseudonymous Source Telemetry**:
旧 Pseudonymous 语义下设计的受限调查记录。新 Pseudonymous 已允许获准 Admin/Teacher 通过受控业务映射识别来源，因此本 telemetry 方案不自动进入当前实现；Anonymous 禁止用它恢复身份。若未来仍有独立安全调查需要，必须通过新 ADR 重新证明用途和数据最小化。
_Avoid_: 当前默认表、Anonymous 重新识别路径、回答正文、IP、User-Agent、设备指纹、按 Account 浏览全部回答

**Classroom Administrator**:
历史角色名。当前产品模式为 Admin、Teacher、Student；本次 Admin 与 Teacher 共用 Operator Web 和同一权限集合，不形成独立控制台或超级后台。未来若权限分化，另立权限矩阵和 ADR。
_Avoid_: 独立管理控制台、监管网关课程管理员、当前额外权限层、默认 Anonymous 调查员

**Authorized Investigator（历史/延期）**:
旧 Pseudonymous 调查方案中的独立校级职责。当前 API/Schema 不实现该职责；它不拥有 Anonymous 重新识别能力。未来若有明确调查用途，必须按 ADR-0012 另立 ADR/Slice/Gate。
_Avoid_: 当前产品角色、管理员默认权限、任课教师提权、Anonymous 用户搜索

**Reidentification Case（历史/延期）**:
旧方案中的受限案件记录候选。当前不建表、不保留 90 天默认值，也不提供控制台、查询或任务；未来期限和流程必须重新获批。
_Avoid_: 当前 Schema、调查控制台、教师查询页、按 Account 反查、长期纪律档案

**公共结果门槛**:
某项 Activity 达到经批准的最低响应人数后，结果才可从教师私有视图进入公共展示。没有获批门槛时保持私密。
_Avoid_: 统计显著性门槛、自动公开人数、用教师手工判断代替系统门槛

**Survey 导出文件**:
获准 Admin/Teacher 从一场已完成 Class Session 的指定 Frozen Result Revision 生成的身份裁剪 Exit Pulse 导出。每次生成新的 ExportArtifact，不覆盖旧对象；精确 CSV/XLSX 线格式由 CT-S15 冻结。
_Avoid_: Speed List 工作表、AssignmentArtifact、数据备份、公共报告、重新识别 Anonymous 响应

**Speed List 证据导出（延期）**:
授权教师从已完成 Class Session 的指定 Frozen Result Revision 中，为每个已 `closed` 的 Speed List Activity Instance 单独生成的逐条答案 CSV，用于独立复核该次竞赛结果；`locked` 但未关闭的 Instance 尚无可引用的课堂修订，不可导出。它不合并多次运行，也不替代课堂导出工作簿。
_Avoid_: 整堂课 CSV、每名学生单独文件、ZIP 导出、排行榜截图

**学习困难信号（延期）**:
学生用固定选项表达当前课堂困难的历史 Activity 设想。未来恢复时需重新选择参与模式和结果可见性；聚合展示本身不能冒充 Anonymous。
_Avoid_: 当前 Catalog、学生预警名单、个人能力标签、把聚合等同 Anonymous

**数字举手（延期）**:
学生在课堂中向教师请求注意的未来 Identified 能力，优先作为 Classroom Social Feed 组成部分重新设计。它不等同出勤、参与评分或学习能力判断。
_Avoid_: 当前 Session Tool、Named 新术语、学习困难信号、参与评分、监控告警

**匿名提问（延期）**:
学生提交问题并参与投票的历史 Activity 设想。未来必须重新确认是 Pseudonymous 还是 Anonymous，并分别满足映射告知或 ADR-0003 边界；它不与数字举手或困难信号自动合并。
_Avoid_: 当前 Catalog、未决定就命名 Anonymous、公开问题墙、个人求助档案

**Random Student Selection（随机点名，延期）**:
教师从公开资格规则形成的候选集合中触发随机选择，并可说明理由后跳过或覆盖。它不按学号顺序，也不自动形成评价。
_Avoid_: 学号点名、固定顺序轮换、随机评分、不可覆盖的抽签

**监管网关 PoC**:
已弃用的探索性原型，曾使用模拟身份和合成数据验证认证、检查、额度、审计、Mock 上游、输出缓冲和暂停取消。它不迁移、不构成新监管基础设施的兼容基线；只有重新验证后的需求、证据和测试场景可以被新设计采用。
_Avoid_: 教学平台 MVP、新监管基础设施、可直接迁移的代码基线、生产实现

## 受控模型访问

**受控 AI 编程环境**:
课程为学生提供模型能力，并对课程资助的调用实施身份识别、用量限制、内容策略和审计的学习环境。它防范凭证泄露和常规挪用，但不承诺抵抗完全控制个人设备的学生蓄意破解。
_Avoid_: 绝对安全环境、防破解环境

**供应商 Channel**:
供应聚合层中一条面向特定供应商、地域组和模型集合的上游连接。ModelServer 与其他模型服务平台都按普通供应商 Channel 对待。
_Avoid_: 学生通道、课程身份

**课程监管网关**:
监管网关层中执行学生身份识别、访问授权、用量限制、内容策略、审计和干预的课程服务。
_Avoid_: 中转站、关键词过滤器

**课程访问凭证**:
授权特定学生在限定课程、有效期、模型和额度内访问课程监管网关的可撤销凭证。它不被当作能向学生永久保密的秘密。
_Avoid_: 上游 API Key、隐藏 Key

**上游凭证**:
仅由供应聚合层保管、用于调用模型供应商的长期秘密，不下发至学生或课程监管网关。它不与学生身份一一对应。
_Avoid_: 学生 Key、课程访问凭证

**课程服务凭证**:
课程监管网关用于调用供应聚合层的内部凭证，仅代表课程服务而不代表某名学生。学生暂停不影响它，轮换也不改变学生身份或额度。
_Avoid_: 学生凭证、供应商 Key

**受监管模型交互**:
所有经课程监管网关发送或接收的模型内容，包括用户与历史消息、系统消息、代码与附件、工具结果及模型输出。本地 IDE 操作和绕过课程监管网关的网络行为不属于其范围。
_Avoid_: 学生搜索、单条提示词

**课程支持工具**:
经课程验证、能够通过标准接口或专用适配器将课程资助的模型调用接入课程监管网关的 AI 编程工具。未列入支持范围的工具不获得课程模型额度。
_Avoid_: 所有 AI 工具、允许工具

**目标接入工具**:
课程希望验证能否接入监管网关、但尚未通过兼容性和旁路测试的 AI 编程工具。首批目标为 Cursor、Codex CLI 和 Claude Code。
_Avoid_: 课程支持工具、已兼容工具

**首版模型访问容量**:
监管网关和模型供应链按最多 100 名活跃学生规划；它与 Classroom Tool 单场课堂 200 名学生的产品容量是两个独立验收边界。持续生成并发和短时模型请求峰值需通过独立容量决策与压测确定。
_Avoid_: 全校规模、无限并发

**ProductionReadiness（生产就绪状态）**:
表示一门课程是否已满足真实身份、真实数据和正式模型供应的全部上线门槛，与课程能否继续进行模拟身份和合成数据 PoC 分开。
_Avoid_: 课程停用、PoC 状态

**境外处理状态**:
特定学生在特定课程中是否可使用获机构批准的境外模型路径，以及是否已经撤回的独立状态。它不与学生监管处罚状态合并。
_Avoid_: 学生封禁、境外模型开关

**Policy Pack（课程策略包）**:
将获批准的合规要求、课程规则、检测版本和处置映射组成的版本化集合，由有权课程管理员批准。它不以单个关键词或开发者的临时判断代替，也不产生法律结论。
_Avoid_: 敏感词表、法律判断器、临时规则

**监管处置**:
课程监管网关依据生效政策采取的分级动作，包括记录、阻断当前交互、暂停课程访问凭证和经人工复核后恢复或吊销。单个普通关键词命中不等同于永久停止学生全部模型使用。
_Avoid_: 封号、关键词命中

**监管告知**:
学生首次使用课程访问凭证前确认知悉的监管说明，公开检查范围、记录目的、可能处置、访问人员、保存期限和复核渠道，但不披露可用于规避的具体检测规则。
_Avoid_: 用户协议、公开敏感词表

**监管事件记录**:
为执行处置、人工复核和申诉而保存的最小记录。普通交互仅保留监管元数据，命中交互才保留判断所需的内容和有限上下文；学习评价记录不属于该记录。
_Avoid_: 完整对话历史、学习档案

**风险信号**:
确定性规则或课程控制的上下文分类器对受监管模型交互给出的规则类别、置信度及证据；它是策略引擎的输入，不是法律结论或最终处置。
_Avoid_: 违法判定、封禁结果

**学生模型额度**:
限制特定学生在课程中可消耗模型资源的硬边界，以课程积分计量，并结合请求速率、并发数和单次输出限制。课程监管网关是学生模型额度的唯一权威。
_Avoid_: Token 统计、余额提醒

**课程供应预算**:
课程可向全部模型供应商消耗的总成本边界，与每名学生的课程积分分开管理。供应聚合层的课程账户是第二道总额保护，但不分配学生额度。
_Avoid_: 学生余额、Cursor 许可证预算

## 监管角色

**课程管理员**:
首版中合并系统配置与政策负责权限的课程角色，管理总预算、课程策略包和最终事件复核，并设主负责人和备份。其规则修改、原文访问、恢复与吊销操作必须记录原因并进入审计。
_Avoid_: 系统管理员、政策负责人

**课堂操作员**:
由教师或 TA 担任的日常课堂角色，可以开关课堂访问、查看用量、在总预算内调整学生额度、临时暂停学生并提交复核，但不能永久吊销学生或修改基础监管政策。
_Avoid_: 课程管理员、助教账号

**受控模型学生**:
使用本人课程身份和短期网关凭证调用课程模型的学习者，只能查看本人的额度、访问状态、阻断说明和复核结果。
_Avoid_: ModelServer Member、API 用户

**模型访问时段**:
由课程管理员配置的课堂或作业时间窗口，限定哪些学生、模型和预算可以使用。课堂操作员可以在管理员边界内提前开启或关闭，并可紧急暂停全班调用，但不能越权延长时段。
_Avoid_: 课程会话、全天开放

**课程模型花名册**:
由课程管理员通过 CSV 导入的学校账号与课程成员清单，是学生身份、课程资格和额度归属的来源。花名册不包含学校密码或其他现有认证秘密。
_Avoid_: ModelServer Members、账号密码表

**学校统一身份**:
学校提供的认证接口，是学生登录课程模型服务的唯一身份认证来源；课程模型花名册决定已认证学校账号是否具有课程资格。课程平台不保存或验证学校密码。
_Avoid_: 课程 PIN、CSV 密码

**监管故障关闭**:
监管网关无法完成身份、额度、政策或审计检查时拒绝产生新的上游调用；恢复后自动继续服务，故障拒绝不构成学生违规或凭证停用。
_Avoid_: 学生封禁、永久停服

**数据泄露风险**:
受监管模型交互包含凭证、个人信息、未公开代码或其他不应发送至海外模型的数据的风险。它与内容主题风险分别检测和处置，不被标记为违法内容。
_Avoid_: 敏感话题、违规搜索
