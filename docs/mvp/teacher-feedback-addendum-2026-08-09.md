# Classroom Tool MVP 教师反馈结构化摘要与项目方澄清（2026-08-09，历史）

> 状态：历史输入；不是逐字原件。T-C01–T-C08 已由 2026-09-01 老师最新 Scope 关闭，本文件不得作为当前开发范围。
> 当前裁决：[`teacher-confirmed-scope-resolution-2026-08-14.md`](teacher-confirmed-scope-resolution-2026-08-14.md) 与 [`ADR-0021`](../adr/0021-september-2026-narrow-scope-and-participation-modes.md)。下文保留当时形成决定的证据链，出现冲突时以上述当前裁决为准。
> 来源性质：老师反馈结构化摘要 + 项目方后续解释，不是老师逐字书面原件
> 继承规则：本文件辅助解释 `MVP-range.docx`；老师原始要求、摘要内容和项目方选择必须按下文来源标签区分。

## 来源说明

- 下方“老师反馈目录”是对后续沟通的结构化整理；当前仓库没有与本文件逐字对应的老师原始书面附件，因此不能把目录或后续细化表述成老师逐字批准；
- `MVP-range.docx` 中可直接定位的内容标为“老师原始要求”；从后续沟通整理的方向标为“老师反馈摘要”；
- 本文件中的具体状态机、阈值、角色分工、文件规则和技术解释，除非能追溯到老师原始材料，否则属于“项目方已确认”或“技术 ADR”；
- 在当时基线中，T-C01–T-C08 是项目方已提出并接受、仍待潘剑韬老师复核的口径；当前状态已由 2026-09-01 Scope 关闭，相关历史决定仍不得写成老师逐字批准；
- 产品代码、容量、安全、恢复和真实课堂证据均尚未产生。批准与证据状态以 [`approval-register.md`](approval-register.md) 和 [`traceability-matrix.md`](traceability-matrix.md) 为准。

## 教师反馈目录

1. Anonymous 默认展示名使用 `Anonymous` 前缀，学生可添加后缀；活动不采集姓名和学号，但极端纪律场景下允许通过 telemetry 追溯来源；
2. 调研正式身份绑定 WeCom、扫码签到和成功后自动进入微信小程序学生端的可行性；
3. Lobby 支持同步等待，例如等待参与者进入后再开始；
4. Classroom activities、surveys 和 games 以列表展示；MVP 可使用静态列表，未来支持按课程排队；
5. 所有课堂 games 和 activities 均可在签到后启动；
6. 角色包括教师、学生，以及 MVP 后实现的 administrator；
7. MVP 在移动 Web 与微信小程序之间只实现一种学生端；
8. 单课堂支持 200 人同时在线；
9. MVP 增加极简交作业模块，首版只需文件上传；
10. Exit Pulse 保持极简，避免和其他 survey/feedback 模块混淆；
11. 领域对象应以通用 activity 模型容纳后续活动；
12. Timer 等基础能力应设计为可复用模块。

## 项目方已确认的澄清与设计解释

### F01：学生界面匿名与系统可追溯边界

- 学生界面使用 `Anonymous-<后缀>`；系统生成 `Anonymous` 前缀，学生只能添加或修改后缀；
- 课堂活动业务记录不采集姓名、学号或直接花名册映射；
- 内部领域术语使用“可追溯匿名（Pseudonymous）”，不得把它表述为严格不可追溯；
- 只有严重纪律或安全事件调查，才能由非任课教师的授权管理员依照受控审批访问 telemetry；普通教师没有该能力；
- 所有追溯必须记录申请目的、审批、访问者、证据和结果，并接受人工复核与申诉；telemetry 不得直接触发自动处分；
- 文档不使用“为了开除学生”的产品表述，而使用“经批准的严重纪律或安全事件调查”；
- 严格不可追溯的 Anonymous 保留为独立模式，但不是本轮 MVP 默认模式。

决策记录：[`ADR-0009`](../adr/0009-pseudonymous-mode-and-exceptional-reidentification.md)。

### F02/F07：正式身份接入与 MVP 唯一学生端

- MVP 只建设一套响应式 Web 学生端，不实现微信小程序，也不建设网页到小程序的跨端登录交接；
- 正式课堂优先在企业微信内打开移动 Web，通过 WeCom OAuth 获取 `CorpID + UserID`，由服务端使用学校批准的映射确认课程花名册身份；
- 课堂二维码只携带服务端签发的短期、不透明 join ticket；扫码或 OAuth callback 只建立 Account 会话，不消费票据或写入签到；学生阅读用途说明后显式执行 Check-In，后端才同时验证身份、课程资格、票据和会话/入口状态并幂等写入；
- Check-In 成功后在同一 Web 客户端进入 active waiting；若已有合资格 Activity，再按当前投影路由到对应 Lobby；
- 普通浏览器运行同一套响应式 Web：开发、自动化测试和内部演练可使用预置合成 Account 与每身份独立 PIN，Account 预置指定 Course 的 CourseTeacher/RosterMember 成员资格，禁止角色选择器或名单自选身份；Account 不携带全局 Teacher/Student 角色。生产构建/配置不能启用该入口。正式课堂异常回退只能使用学校另行批准的临时凭证，不复用内部 PIN，也不构成第二套学生端；
- 正式启用前由学校确认企业微信成员覆盖、`CorpID + UserID`—花名册映射、可信域名、应用权限、停用传播和异常支持责任；
- 微信小程序推迟到 MVP 后，只有真实使用证据证明企业微信 Web 无法满足需求时再单独评估。

官方可行性证据：[`WeCom 正式身份、扫码签到与微信小程序进入链路可行性研究`](../research/wecom-classroom-identity-feasibility.md)。决策记录：[`ADR-0010`](../adr/0010-wecom-mobile-web-as-mvp-student-client.md)。

### F03：Activity Lobby 同步规则

- 每次教师启动一个 Activity Instance 后，已签到学生自动进入该活动的 Lobby；
- 学生对本 Activity Instance 确认一次 Display Name，并通过明确的 Ready 操作表示已准备；开始时锁定已进入者，允许的迟到者在任何 Activity 写入前确认并立即锁定；同一 Instance 的全部 Round 复用该快照；
- 教师看到“已签到人数 / 已进入人数 / 已 Ready 人数”和未就绪数量，不显示需要教师逐名处理的强制队列；
- 活动由教师手动开始，不以花名册全员或全部已签到学生 Ready 作为硬启动条件，避免请假、迟到、掉线或身份同步异常阻塞课堂；
- 活动开始后，迟到或重连学生可以在活动仍开放时加入；是否允许提交由该活动的服务端截止时间和资格规则决定；
- Lobby 的 Ready 只表达本轮准备状态，不等同签到、出勤、参与评分或活动提交。

### F04：MVP 静态 Activity Catalog

- 教师在签到后的课堂控制台看到静态 Activity Catalog，按 `Classroom Activities`、`Surveys`、`Games` 三组展示；
- 当时计划只显示已达到可启动验收的项目，不用不可点击的卡片展示未来功能；这不表示当时已有产品代码；
- 每项显示名称、简短用途、身份模式、默认时长和当前是否可启动；
- 教师点击项目后创建一个 Activity Instance，并让符合资格的学生进入该活动 Lobby；
- MVP 不实现活动排队、课前预编排、收藏或按课程自定义列表；这些属于未来能力。

### F05：签到后的双层状态机

- `ClassSession` 生命周期收敛为 `draft → check_in_open → active → completed`；签到锁定后进入 `active`；
- 每个 `ActivityInstance` 独立经历 `lobby → open → locked → closed`；
- ClassSession 进入 `active` 后，教师可以从 Activity Catalog 任意选择活动，不再使用 Networking → Exit Pulse 的固定顺序；
- 同一种 Activity Definition 可以在一场课堂中启动多次，每次形成独立 Activity Instance；
- MVP 同一时间最多只有一个 Activity Instance 处于 `lobby` 或 `open`，避免学生路由、大屏、Timer 和恢复冲突；
- 当前活动关闭后才能启动下一项；只有全部 Activity Instance 已 `closed`（或从未创建）时，教师才可以确认完成 ClassSession；`locked` 不能跳过，完成命令不得隐式关闭 Activity；
- Exit Pulse 是可选 Survey，不是完成课堂的强制阶段；
- 迟到学生在仍有效的迟到入口显式 Check-In 后，由服务端原子校验身份、课程资格、Join Ticket 和会话/入口状态并幂等记为 `late`；教师不得代签到。随后学生可以加入仍处于 Lobby/Open 且本人有资格进入的活动，提交仍受该实例资格、Display Name 前置确认和服务端截止约束。

决策记录：[`ADR-0011`](../adr/0011-session-and-activity-dual-state-machines.md)。

### F06：产品角色与匿名追溯职责

- MVP 产品角色只实现 `Teacher` 和 `Student`；课堂大屏是只读产品入口，不是用户角色；
- `Classroom Administrator` 是 Post-MVP 角色，负责课程配置、WeCom/花名册接入、Activity Catalog 启停、留存配置和运行审计；
- Classroom Administrator 默认不能查询 Pseudonymous 活动来源；只有额外获得 `Authorized Investigator` 权限的管理员才能处理 Exceptional Re-identification；
- 教师或纪律负责人提交具体调查申请；一名独立 Authorized Investigator 审核即可，申请人不得审核自己的申请；
- 审核通过后，同一名 Authorized Investigator 可以执行受限查询，不要求第二名审核员；
- 查询必须绑定具体事件、原因、Activity Instance/Anonymous Label，并记录申请、审核、条件、操作者、结果和后续处置；
- 不提供匿名参与者浏览、任意搜索或批量导出；追溯结果不能自动触发处分，仍需人工复核和申诉程序；
- Classroom Administrator 与监管网关的课程管理员属于不同领域角色，权限不得自动继承。

决策记录：[`ADR-0012`](../adr/0012-classroom-administrator-and-investigator-capability.md)。

### F08：单课堂 200 名学生并发

- 一个 Class Session 支持 200 名学生客户端同时在线，另加 1 个教师控制端和至少 1 个课堂大屏；
- 200 名学生可以在同一场课堂完成 WeCom 身份验证、签到、进入 Activity Lobby、接收活动切换，并向同一个 Activity Instance 提交响应；
- 容量目标不表示 200 个班级同时运行，不表示多个 Activity Instance 并行开放，也不包含 200 名学生同时上传大文件；
- 200 人压测的硬门槛是无业务记录丢失、重复、越权或错误状态，教师操作后所有在线客户端最终收敛到同一服务端状态；
- 峰值延迟、实时传播和断线恢复的 p95 数值在首次容量压测形成基线后批准，不在缺少实现和环境基线时编造。

### F09-A：Assignment 是 Course-level 异步模块

- MVP 增加独立的 Course-level `Assignment` 模块，不把交作业建模为 Activity Instance；
- 学生从同一套 Web 学生端的作业列表进入，不需要当堂签到、Activity Lobby 或课堂 Timer；
- Assignment 与课堂活动共享 Course、RosterMember、身份、权限、文件存储和留存边界，但使用自己的发布、截止和提交生命周期；
- MVP 只处理文件提交，不包含评分、AI 评价、批注、查重或修订教学流程；
- 作业文件的数量、替换、截止、下载和大小规则继续在 F09-B 收敛。

决策记录：[`ADR-0013`](../adr/0013-assignment-is-course-level-not-classroom-activity.md)。

### F09-B1：一个当前提交文件

- 每名学生对每个 Assignment 最多有一个当前 Assignment Submission 文件；
- 在允许提交的时间内可以重复上传；新文件必须先完成服务端校验和安全检查，成功后才原子替换当前文件；
- 教师和学生只读取当前版本；系统不提供旧文件浏览、恢复或下载；
- 旧版本只保留文件名、大小、服务端接收时间和替换事实等最小审计元数据，不保留旧文件内容；
- 需要提交多个文件时，由学生在本地打包为一个 ZIP，不建设多附件管理。

### F09-B2：软截止与统一关闭

- Assignment 设置服务端权威 `due_at`；截止前成功提交标记为 `on_time`；
- `due_at` 后仍允许学生上传或替换当前文件，系统自动标记为 `late`，无需教师逐名开通延期；
- Assignment 由教师统一关闭；关闭后所有学生都不能上传或替换；
- MVP 不实现逐名延期、逐名豁免或学生申请延期工作流；
- 教师如需恢复提交，只能重新开放整个 Assignment，并填写原因；重开操作和前后状态进入审计；
- 学生端明确显示截止时间、当前 `on_time/late` 状态和 Assignment 是否已关闭。

### F09-B3：Sandbox Snapshot 作为主要提交路径

- MVP 的主要提交路径是学生主动选择本人 Sandbox 项目并点击“从 Sandbox 提交”；
- Sandbox 拥有可编辑 Workspace，并负责生成不可变 `WorkspaceSnapshot`；Assignment 只保存当前 `SubmissionArtifact` 引用、manifest/hash、回执和提交状态；
- Snapshot 在服务器侧生成统一 ZIP，不经过学生手机，也不允许 Classroom Tool 任意浏览未提交工作区；
- 手工上传单文件保留为异常回退；`sandbox_snapshot` 和 `manual_upload` 最终都形成一个当前 SubmissionArtifact；
- 重新提交时先生成并验证新 Snapshot，再原子替换当前 Artifact；旧 Snapshot 内容按 F09-B1 删除，只保留最小替换审计元数据；
- Snapshot 默认排除 `.env`、认证缓存、模型访问凭证、依赖目录、虚拟环境、构建缓存、临时文件和超限文件；源码勘察已完成，产品级强制排除类别见 F09-B8，具体 patterns 在详细设计中版本化；
- 教师只能访问已提交 Artifact，不能通过 Assignment 查看学生未提交的 Workspace；下载使用短期授权；
- 2026-08-10 标签外 Sandbox 源码与运行勘察当时观察到：每名 Sandbox 用户似乎拥有独立 Docker named volume `vibe-workspace-<sandbox_user_id>` 并挂载到 `/workspace`，且特定停止/销毁操作保留 volume、明确清空或彻底删除账号才删除。该外部证据未进入当前 Git 标签，不能作为现行实现已确认事实；CT-S18 前须用实际候选源码 commit、镜像 digest、本地修改和运行证据重新验证；
- 若上述资源模型经重验仍成立，Snapshot 可以在服务器侧从该用户的 named volume 生成，不依赖容器持续运行，也不需要学生经手机中转文件；历史源码当时尚无 Snapshot API。后续 F09-B5–B12 已固定轻量配对/换绑、流式转交、来源范围、强制排除、Attempt 状态、一致性和有界排队；Artifact 物理边界已由 ADR-0020 固定为 Classroom Tool 管理的 MinIO/S3 API，CT-S18 仍需细化内部接口、排除 patterns、对象键/临时前缀、授权 TTL 和清理回执；
- Snapshot 成功落入 Assignment Artifact 存储前不得删除或改写 Workspace；清空 Sandbox Workspace 与删除已提交 Artifact 是两个独立操作，必须分别授权和审计。
- 现有 `vibe-base:v2` 镜像提供 `tar`、`find` 和 `sha256sum`，但不提供 `zip`；MVP 不在学生容器内执行打包，而由无网络、只读挂载 Workspace、丢弃 Linux capabilities 的独立 Snapshot Helper 生成统一 ZIP、manifest 和 SHA-256；
- 镜像内 Codex/Claude 配置位于 `/root` 而非 `/workspace` volume，默认不会进入 Snapshot；仍须防止学生自行写入 Workspace 的 `.env`、认证文件、缓存、依赖和符号链接导致秘密泄漏或越界读取；
- 学生容器当前以 root 运行，code-server 自身使用 `--auth none`；其 8080 端口只能通过已认证的平台反向代理和学生独立网络访问，不得直接映射至公网。这是现有 Sandbox 的安全约束，不改变 Assignment 的教师可见范围。

决策记录：[`ADR-0014`](../adr/0014-sandbox-snapshot-as-primary-assignment-submission.md)。

### F09-B4：手工上传文件类型

- 手工上传作为 Sandbox Snapshot 的异常回退，仍遵循每名学生对每个 Assignment 只有一个当前 Submission Artifact；
- MVP 接受单个 `.zip`、`.pdf`、`.docx`、`.pptx`、`.md`、`.txt` 或 `.ipynb` 文件；Markdown 可以直接提交，不要求再次压缩；项目方已确认不接受 `.mp3/.wav/.m4a`，项目 ZIP 中的媒体资源不预览、播放或转写；
- 多文件项目或不在白名单中的源码项目由学生打包成一个 `.zip`；MVP 不接收可执行文件，也不根据扩展名在服务器上执行、渲染或预览提交内容；
- 服务端同时校验扩展名、文件签名或可安全识别的内容类型；下载统一使用附件方式，不以内联网页内容执行；
- 手工上传与 Sandbox Snapshot 的单个 Submission Artifact 均以 100 MB 为硬上限；上传和系统间转交必须流式处理，不把整个文件载入应用内存；
- 100 MB 不表示支持 200 名学生同时上传满额文件；服务端限制并发大文件上传并监控 Artifact 存储容量，新 Artifact 校验成功并原子替换后及时删除旧内容。

### F09-B5：Classroom Tool 与现有 Sandbox 的轻量账号配对

- MVP 保留现有 Sandbox 的独立用户名/密码和会话，不在本阶段改造为企微 SSO、自动开户或密码同步；
- 已登录 Classroom Tool 的学生生成短期、一次性配对码，并在自己已登录的 Sandbox 中输入一次；Sandbox 只把当前已认证的内部 `sandbox_user_id` 与该配对请求确认给 Classroom Tool；
- Classroom Tool 保存课程花名册成员与 Sandbox 内部账号之间的受控绑定，后续“从 Sandbox 提交”使用该绑定，不以姓名、Display Name 或可修改用户名临时匹配；
- 配对码只允许建立绑定，不能登录任一系统、读取 Workspace、提交 Artifact 或绕过课程资格；成功使用或到期后立即失效；
- 教师不负责逐名建立映射，两个系统不共享密码、Cookie、数据库或 Docker Volume。完整企微单点登录和自动开户可在后续替换配对流程，不改变 Assignment Submission 语义；
- 误绑定后的本人重配、管理员支持和审计细节进入接口与安全设计，不在粗颗粒 MVP 文档中预设页面流程。

决策记录：[`ADR-0014`](../adr/0014-sandbox-snapshot-as-primary-assignment-submission.md)。

### F09-B6：Snapshot 直接流式转交 Classroom Tool

- 学生在 Classroom Tool 点击“从 Sandbox 提交”后，由 Classroom Tool 为当前花名册成员、Assignment 和一次提交尝试签发短期一次性内部授权；该授权不允许浏览 Workspace 或用于其他 Assignment；
- Sandbox 根据已确认的账号配对调用 Snapshot Helper，只读生成统一 ZIP、manifest 和 SHA-256，并将内容直接流式转交 Classroom Tool 管理的 Artifact 存储，不把整个文件载入任一应用进程内存；
- Classroom Tool 拥有最终 Submission Artifact，Sandbox 在成功转交后不长期保存第二份 Snapshot，也不建立面向教师的 Snapshot 下载入口；
- Classroom Tool 只有在大小、hash、manifest 和规定的安全检查全部成功后，才原子设置或替换当前 Assignment Submission；中途断开、超限、校验失败或授权过期均不产生新提交，也不删除原有当前提交；
- 学生可以安全重试同一次失败的产品操作；具体幂等键、任务状态、流式协议和失败回执进入接口设计，但不能要求教师手工配对半成品；
- 两个系统不使用共享目录、共享数据库或 Classroom Tool 直接挂载 `vibe-workspace-*` Volume 作为转交路径。

决策记录：[`ADR-0014`](../adr/0014-sandbox-snapshot-as-primary-assignment-submission.md)。

### F09-B7：Snapshot 来源范围

- “从 Sandbox 提交”默认要求学生从 `/workspace` 的直接子目录中选择一个顶层项目目录；该选择是本次 Snapshot 的来源范围，不自动成为跨 Assignment 的永久默认；
- 为兼容当前直接在 `/workspace` 根目录开发的学生，界面另提供明确的“提交整个 Workspace”选项，但不默认替学生选中；
- MVP 不支持从多个目录拼接一次提交，也不提供任意文件/系统路径浏览器；来源只能是规范化后的 `/workspace` 根目录或其一个直接子目录；
- Snapshot Helper 不跟随符号链接，不允许 `..`、绝对路径或其他方式逃出已选范围；manifest 记录本次来源类型和相对项目名，不暴露宿主机 Volume 路径；
- 提交确认前向学生显示所选项目名、排除规则计算后的预计 Artifact 大小和排除文件数量，让学生在真正生成前发现选错目录或超限；
- 本小节只固定来源边界；默认强制排除规则和超限处理见 F09-B8。

决策记录：[`ADR-0014`](../adr/0014-sandbox-snapshot-as-primary-assignment-submission.md)。

### F09-B8：Snapshot 强制排除与超限处理

- Sandbox Snapshot 不采用源码扩展名白名单，而是在已确认的来源范围内纳入普通项目文件，并应用版本化、不可由学生覆盖的强制排除规则；手工上传仍使用 F09-B4 的文件类型白名单；
- 强制排除秘密与认证材料，包括 `.env`/`.env.*`（明确允许无秘密的 `.env.example`/`.env.sample`）、私钥、Token 配置、`.ssh`、`.aws`、`.codex`、`.claude` 等认证目录或文件；
- 强制排除可重建依赖、缓存和临时内容，例如 `node_modules`、`.venv`/`venv`、`__pycache__`、工具缓存、日志和编辑器临时文件；排除 `.git` 内部数据，但保留 `.gitignore` 等普通项目文件；
- 强制排除符号链接、socket/FIFO/device 等特殊文件及编译生成的可执行二进制；源码脚本不因具有执行位而自动排除；
- 不默认排除 `dist`、`build`、图片、课程数据文件或 Notebook，因为它们可能是明确的课程交付物；所有纳入内容仍不得被服务端执行或以内联方式渲染；
- 预检向学生显示实际排除路径和原因，manifest 保存排除规则版本、实际纳入文件及排除原因。学生不能为本次提交关闭规则；如需提供配置示例，应改用无秘密的示例文件；
- 应用强制排除后 Artifact 仍超过 100 MB 时，整次 Snapshot 明确失败并提示学生整理项目；系统不静默截断、随机省略或生成部分成功的提交，已有当前 Submission 不受影响；
- 具体 glob、大小计算和秘密文件名清单由详细技术设计版本化，但不得缩小上述产品类别或允许客户端自行传入排除规则。

决策记录：[`ADR-0014`](../adr/0014-sandbox-snapshot-as-primary-assignment-submission.md)。

### F09-B9：Snapshot Attempt 状态与有效提交

- 每次“从 Sandbox 提交”建立可恢复的 Snapshot Attempt，最小状态为 `preparing → transferring → validating → succeeded`，前三个阶段均可因明确原因进入终态 `failed`；
- `preparing` 完成配对、Assignment、来源范围、排除预检和 manifest 准备；`transferring` 表示 ZIP 正在流式转交；`validating` 完成硬上限、hash、manifest 和安全校验；
- 只有 `succeeded` 算作 Assignment 已提交，并在同一原子操作中设置或替换当前 Submission Artifact。`preparing/transferring/validating/failed` 都不能出现在教师的已提交名单中；
- `failed` 统一承载打包失败、断流、超限、校验失败、授权过期和任务超时等失败原因；MVP 不增加 `partial_success` 或 `pending_teacher_review`，也不要求教师修复中间任务；
- 学生可以使用 Attempt ID 在刷新或短暂断线后恢复当前进度/结果并安全重试；超时任务转为 `failed`，临时字节按规则清理且原当前提交保持不变；
- `on_time/late` 是 `succeeded` 后按服务端成功提交时间与 Assignment `due_at` 比较得到的属性，不是 Snapshot Attempt 状态。开始打包或传输不等于按时提交。

决策记录：[`ADR-0014`](../adr/0014-sandbox-snapshot-as-primary-assignment-submission.md)。

### F09-B10：运行中 Workspace 的一致性检查

- MVP 不要求学生在提交前停止 Sandbox 容器，也不由系统暂停容器或建立文件系统级快照；学生触发提交前收到“保存文件并暂时停止编辑”的简短提示；
- Helper 在开始打包前记录强制排除后的来源文件集合及一致性指纹，完成读取后对同一规范来源和同一排除规则版本再次检查；
- 若检测到纳入范围内文件新增、删除或变化，本次 Attempt 进入 `failed`，原因固定为 `workspace_changed`；生成中的 ZIP 不得进入验证成功或成为 Submission Artifact；
- `workspace_changed` 不停止 Sandbox、不改变 Workspace、不影响已有当前提交，也不进入教师恢复队列；学生保存并停止编辑后重新触发即可；
- manifest 和 Artifact hash 必须描述实际读取的字节；具体指纹由详细技术设计选择，但必须在并发修改无法证明一致时关闭式失败；
- 如果真实课堂验证显示正常保存行为导致不可接受的高失败率，再单独评估文件系统快照或短暂停写，不提前引入 MVP。

决策记录：[`ADR-0014`](../adr/0014-sandbox-snapshot-as-primary-assignment-submission.md)。

### F09-B11：Sandbox 误配与账号失效恢复

- 已登录学生可以在 Classroom Tool 主动选择“更换 Sandbox 账号”，生成新的短期一次性配对码，并在目标 Sandbox 账号已登录的状态下确认；
- 新配对必须完整成功后才原子替换旧绑定；配对失败、码过期或目标冲突时旧绑定继续有效，不能留下无绑定的中间状态；
- 同一课程内，一个 Sandbox 内部账号最多绑定一个 `RosterMember`；一个 `RosterMember` 同时只有一个当前 Sandbox 绑定，避免两名学生指向同一 Workspace；
- 存在 `preparing/transferring/validating` Snapshot Attempt 时禁止换绑，必须等待其进入 `succeeded/failed`，防止一次尝试跨两个 Workspace；
- 换绑只影响此后新建的 Snapshot Attempt，已经成功提交并由 Classroom Tool 持有的 Artifact 不迁移、不删除、不改写来源；
- Sandbox 账号被停用或删除时，Classroom Tool 将绑定标记为不可用并提示学生重新配对；不允许教师在界面手工输入或修改内部 `sandbox_user_id`；
- 换绑保留旧/新内部引用和最小原因审计，但不把 Sandbox 密码或会话交给 Classroom Tool。密码找回继续使用 Sandbox 现有管理流程，教师无需审批换绑。

决策记录：[`ADR-0014`](../adr/0014-sandbox-snapshot-as-primary-assignment-submission.md)。

### F09-B12：Snapshot 提交高峰与有界排队

- 单个学生对同一 Assignment 同时最多存在一个 `preparing/transferring/validating` Attempt；重复点击返回同一当前 Attempt，不创建并行打包或传输；
- Snapshot Helper、流式转交和 Artifact 写入使用服务端可配置并发上限，具体数值不在产品文档中预设，由现有服务器的 CPU、磁盘和网络压测确定；
- 并发槽位已满但有队列容量时，Attempt 保持 `preparing` 并向学生明确显示“等待处理”，获得槽位后自动继续，无需学生反复点击或教师逐个启动；
- 队列必须有硬上限；已满时 Attempt 以 `failed: system_busy` 结束，原提交不变，学生可使用安全重试。禁止无限排队、无限并发或依靠教师手工调度；
- `requested_at` 只用于进度、系统故障核查和容量观测，不提前占据提交时间；`on_time/late` 继续以 `succeeded_at` 与 `due_at` 比较；
- 100 MB 是单个 Artifact 硬上限，不构成 200 名学生同时上传满额文件的容量承诺。并发数、队列长度、等待时间和失败率必须在内部压测后写入运行配置与监控阈值。

决策记录：[`ADR-0014`](../adr/0014-sandbox-snapshot-as-primary-assignment-submission.md)。

### F10-A：极简 Exit Pulse 的固定内容

- Exit Pulse 是 Activity Catalog 中 `Surveys` 分组下的独立内置 Activity Definition，不与学习困难信号、通用 Survey Builder 或多问题 Exit Ticket 合并；
- 教师可在签到后的 active Class Session 中按需启动，默认时长 60 秒；它是可选活动，不是完成课堂的必经阶段；
- 学生端固定显示问题“今天这节课对你的学习有多大帮助？”；必填 1–5 分，其中 1 表示“帮助很小”、5 表示“非常有帮助”；
- 提供最多 200 字的可选短评，提示为“最希望老师下次保留或改进的一点是什么？”；
- MVP 不允许教师编辑该问题、增加题目或创建多问题问卷；通用 Survey 和多问题 Exit Ticket 不属于这个极简 Exit Pulse；
- 启动前必须选择学生界面 `Anonymous` 或 `Named`，并在学生填写前清楚告知；界面 `Anonymous` 按 F01 的 Pseudonymous 边界实现，收到首个响应后不得切换模式。

### F10-B：手动启动与可选班级回应

- Exit Pulse 只由教师在 active Class Session 中从 Surveys 列表手动启动，通常用于课堂结束前的 60 秒反馈；
- 它不会因 Timer 到点、签到结束或教师完成课堂而自动创建，也不能在 ClassSession 已 completed 后补启动；
- “课后反馈”仍表示教师可在课后查看已关闭实例结果，但经后续 MVP 完成态与学生历史边界确认，回应必须在 Exit Pulse 锁定后、Class Session 完成前决定并发布给当前等待页；学生在 completed 课堂外不收到自动问卷、回应通知或历史入口；
- 教师可在上述窗口可选发布一条班级级简短回应；系统只记录 `unpublished/published` 及发布时间，completed 后只读，不实现 `Reviewed/Response Shared/Action Planned/Closed` 四阶段工作流；
- 未发布回应不阻止关闭 Exit Pulse 或完成 ClassSession，MVP 不要求教师逐条回复学生短评。

### F10-C：一次确认提交

- 学生在提交前可编辑本人设备上的评分和短评草稿；
- 学生明确确认且服务端成功接受后，该 Activity Instance 中的 Exit Pulse 响应不能修改或撤回；
- 网络超时或断开导致结果不明时，客户端复用同一次提交尝试自动查询和幂等重试，不创建第二份响应；
- 开放期仍无法确认时保留原设备草稿并继续自动确认；实例锁定后如未成功则明确显示未提交，不生成教师逐名恢复或补录队列；
- 该响应不得进入出勤、参与评分、学生画像或自动评价。

### F10-D：教师私有结果

- Exit Pulse 开放期间，教师只看到已提交人数，不显示实时评分、平均分或短评，避免影响尚未提交的学生；
- Activity Instance 锁定后，教师可查看 1–5 分分布、平均分和短评列表；
- Named 模式按教师权限显示响应者课堂身份；学生界面 Anonymous 模式不显示姓名、学号或可直接关联花名册的信息，并遵循 F01 的受控例外追溯边界；
- MVP 不在课堂大屏展示 Exit Pulse 评分、平均分、原始短评或响应者信息，也不向学生开放全班结果；
- 教师对学生的可见输出仅为前述可选班级级简短回应；Exit Pulse 数据不得用于出勤、参与评分、学生画像或自动评价。

### F11-A：通用 Activity 目录与对象边界

- 当时 MVP 的静态 Activity Catalog 目标清单如下；计划只展示已达到可启动验收的项目，不用禁用卡片展示未来能力；这不是已有实现证据：

| Catalog 分组 | Activity Definition | MVP 说明 |
|---|---|---|
| Classroom Activities | Speed Networking | 面对面交流、手工录入和双向连接确认 |
| Classroom Activities | Learning Difficulty Signal | “太快了 / 没听懂 / 需要例子”聚合信号轮次 |
| Classroom Activities | Anonymous Questions | 匿名问题、问题投票和独立教师队列 |
| Classroom Activities | Live Poll / Voting | 选择、排序、信心量表和前后测 |
| Classroom Activities | Answer Wall | 隐藏优先回答、揭示、讨论和修订；Clustering 是其结果阶段/模式，不是另一个 Catalog 项目 |
| Surveys | Exit Pulse | F10 已确认的固定一题极简活动 |
| Games | Speed List / 拼手速 | 限时录入、归一化去重、有效答案计分和可控排行榜 |

- 在当时模型中，`ActivityDefinition` 表示计划达到可启动验收的一种课堂能力；教师每次启动都会创建新的 `ActivityInstance`；
- 一个 Activity Instance 可包含一个或多个有顺序的 `ActivityRound`，用于表达主轮、可选修复轮、前后测、揭示、讨论或修订，不把每一轮伪装成新的 Catalog 项目；
- 老师 DOCX 中的 Beginner Answer Wall、Open Research Sprint、Architecture Canvas、Evidence Matrix、Discipline Challenge 和 Prompt-engineering Build Studio 属于未来 `ActivityTemplate/ActivityPreset`：它们复用少量 Activity Definition，不要求 MVP 为每个课程题目新建领域类型；
- 互动模拟、决策工具、学习体验和创意系统挑战银行同样属于未来模板内容，不进入 MVP 静态 Catalog；
- Digital Hand Raise 和 Random Student Selection 是可与当前 Activity 并行使用的 `SessionTool`，不创建占用“同一时间一个活动”名额的 Activity Instance；
- Attendance/Check-In 属于 ClassSession 能力，Assignment 属于 Course-level 异步模块；Launcher、Lobby、Timer、Display、Reveal 和 Leaderboard 是可复用模块或结果能力，都不是 Activity；
- TA 狼人杀和多问题 Exit Ticket 是 Post-MVP Definition，Second-Hop Secret Discovery 是 Post-MVP Assignment 模板，不在 MVP Catalog 展示。

### F11-B：Activity Instance 启动配置快照

- 教师创建 Activity Instance 时固定 Definition 版本、Catalog 类型、身份模式、参与模式、默认/最终时长、访问资格、结果揭示和适用的计分策略；
- Instance 创建后，Definition 或未来 Template 的修改不能改写当前运行或历史记录；重新生成 QR/链接也不能改变底层 Instance 数据；
- 身份模式必须在学生填写前可见，并在收到首个响应后锁定；缺少必填模式或访问规则时不能开放；
- 教师可按 Activity 规则提前结束或为全班统一延长，不能逐名偷偷改截止；运行期变更必须记录原值、新值、操作者、原因和服务端时间。

决策记录：[`ADR-0015`](../adr/0015-activity-core-and-session-tools.md)。

### F11-C：Activity Round 生命周期与结果展示分离

- `ActivityInstance` 使用 `lobby → open → locked → closed`；`ActivityRound` 使用 `pending → open → locked → completed`；
- 每个 Instance 至少包含一个 Round；简单活动只有一轮，多轮活动可表达 Networking 主轮/修复轮、Poll 前测/后测等由 Definition 预先声明的结构；教师不能在运行时临时创造 Definition 未定义的可选轮；
- 同一 Instance 同时最多只有一个 Round 接收学生响应；Instance 在轮次之间仍保持 `open`，因此 `ActivityInstance.open` 表示活动仍在进行，不等于此刻一定接收回答；
- 最后一项需要接收响应的 Round 锁定后，Instance 才进入 `locked`；最终揭示、教师审核或综合展示在 Instance 的 `locked` 阶段完成，之后教师关闭 Instance；
- 结果可见性不编码进 Instance/Round 状态。`RevealPolicy` 采用 `hidden_until_lock`、`counts_only_live`、`teacher_only`、`public_live` 或 `teacher_publish_after_lock`；教师发布只使用独立的 `PublicationState: unpublished/published`；
- Exit Pulse 开放期间为 `counts_only_live`、锁定后为 `teacher_only`；Answer Wall 默认锁定前隐藏并经教师审核后发布；Poll 可选择实时匿名计数或锁定后揭示；Speed List 可按定义启用实时排行榜或锁定后揭示；Speed Networking 只实时展示已批准的班级聚合网络指标。

决策记录：[`ADR-0015`](../adr/0015-activity-core-and-session-tools.md)。

### F11-D：Activity Response 粗颗粒数据边界

- 所有 Activity 共用逻辑上的 `ActivityResponse` 接收信封，用于关联 Instance/Round、记录服务端接收状态与时间、实现幂等确认，并引用类型专属响应对象；
- Networking、Exit Pulse、Poll、Answer Wall、Learning Difficulty Signal 和 Anonymous Questions 分别保留 `NetworkingRecord`、`ExitPulseResponse`、`PollResponse`、`AnswerWallEntry`、`LearningSignalSelection`、`AnonymousQuestion` 等专属对象、校验和教学规则；
- 通用信封不使用无约束通用 JSON 承载所有活动内容，也不默认保存 `student_id`；Named 可以按规则引用课程参与者，Pseudonymous/Anonymous 必须使用符合各自隔离要求的资格或参与引用，不能借共用结构重新关联花名册；
- 幂等键只解决同一次提交尝试的重复处理；“每人每轮一次”等资格规则仍由活动专属约束保证；信封和专属内容必须作为一个完整接收结果写入，不能留下可见的半成品；
- 这是供 MVP 文档和后续技术设计使用的逻辑边界，不预先承诺数据库拆表方式、消息队列、事务补偿或物理存储技术；200 人并发和匿名隔离仍须由详细设计与测试验证。

决策记录：[`ADR-0015`](../adr/0015-activity-core-and-session-tools.md)。

### F11-E：有效状态与必要事件白名单边界

- MVP 不采用完整事件溯源，也不为“以后可能分析”保存学生全部操作轨迹；Activity 以当前/最终有效业务状态和必要事件白名单支持恢复、确认与审计；
- 粗颗粒白名单只固定三类边界：Instance/Round 的关键状态变化、影响全班公平或结果可见性的教师操作、学生响应是否被服务端可靠接收的结果；具体事件名、字段、版本、保留期限和重放方式留待详细技术设计确认；
- “有效响应”表示当前活动规则认可、会参与相应结果计算的响应，不包括本地草稿、校验失败或未确认请求；一人一次、覆盖、修订、撤回和锁定后的最终值由每个 Activity Definition 在详细设计中分别规定；
- 默认不保留按键、页面停留、浏览轨迹、每次编辑、WebSocket 原始消息、IP、设备指纹或其他非必要原始操作；只有具体 Activity 存在明确教学或纠错目的并另行批准时，才可以声明有限版本历史；
- Pseudonymous/Anonymous 响应不得产生带课程身份的逐条 Activity Event；严重纪律或安全事件使用 F01 的独立受控 telemetry 流程，不能把 Activity Event 白名单扩张为日常重新识别数据；
- 运维日志不等于课堂业务记录；其最小字段、脱敏和短期保留期限由后续安全/运维设计单独确认。
- 老师上游对 Speed Mode 另有明确例外：Competition 必须为排行榜争议保留 append-only 比赛证据，每个提交条目记录服务端时间、验证状态、规范标签和重复关联，教师复核、取消资格、别名合并/拆分也保留追加式决定。该记录只服务本次比赛验证，不扩张为点击、停留、草稿等全平台行为日志，也不要求 Activity Core 采用完整事件溯源；

决策记录：[`ADR-0015`](../adr/0015-activity-core-and-session-tools.md)。

### F11-F：个人参与与学生自组临时小组

- `ParticipationMode` 在粗颗粒模型中只区分 `individual` 与 `team`；两人配对是人数为 2 的 Team，不再建立第三种 `pair` 模式，全班聚合属于结果视图而不是参与模式；
- 每个 Activity Definition 声明支持的 Participation Mode，教师启动时只从该 Definition 允许的模式中选择并形成 Instance 快照；
- `ActivityTeam` 只属于当前 Activity Instance，是学生按课堂实际座位自愿组成的临时小组，不等于 Course 正式项目组，也不跨活动自动沿用；
- MVP 不默认随机分组，也不要求教师逐名分配。Team 模式在 Lobby 提供学生自助创建和加入小组的流程，教师只查看已成组、未成组和 Ready 数量；
- 一名已进入 Lobby 的学生创建临时小组后，系统生成仅对当前 Instance/Team 有效的短加入码；身边同学输入短码加入。短码不携带姓名、学号或课程入口凭证，不能绕过签到、活动资格或人数上限；
- 学生可以在 Activity 开始前自行退出或改加入其他小组；Activity 开始时成员关系锁定，短码随即失效。系统不使用位置、蓝牙或“附近的人”自动发现；
- 仍未成组的学生在 Lobby 的“未成组池”中，只能看到同一 Team Activity Instance 内其他未成组学生的本 Instance Display Name，以及主动开放补位的小组短码和剩余名额；学生继续通过线下沟通和短码自行补组，MVP 不建设聊天、好友或复杂邀请功能；
- 未成组池遵循当前身份模式：Named 只显示本 Instance Display Name，未来 Pseudonymous Team 只能显示 `Anonymous-<后缀>`；未成组名单不显示在课堂大屏，也不保存为出勤、评价或长期参与记录；
- 小组达到 Definition 规定的最低人数后才视为已成组；教师端只显示已成组、组建中、未成组和 Ready 数量，存在未成组学生不构成系统硬启动门槛；
- Team 人数不是全产品统一常量：每个支持 Team 的 Activity Definition 固定默认 `min_members/max_members`，教师在 MVP 启动时无需逐次配置，Instance 保存该人数规则快照；
- MVP Speed List 默认每组 2–4 人：1 人不构成有效 Team并走个人兜底，第 5 人输入短码时收到“小组已满”提示；开始后以锁定成员数为准；
- Speed List 团队计分必须考虑锁定成员数，不能让 4 人组仅因人数天然压倒 2 人组；具体归一化公式和并列规则进入该 Activity 的详细设计与验收，不在通用模型中预设；
- Activity Team 创建时由系统按本 Instance 的创建顺序生成 `Team-01`、`Team-02` 等稳定名称；团队名称与短加入码分离，学生和教师在 MVP 均不能自定义或修改；
- 已解散 Team 的编号在同一 Instance 内不再复用；新 Instance 可以重新从 `Team-01` 开始。该名称只用于本次 Lobby、活动页面和允许的团队结果展示，不成为正式项目组名或跨活动学生画像；
- 教师开始活动时，已成组成员锁定；仍未达到最低人数的小组解散，其成员与未成组学生进入该 Definition 明确声明的个人兜底。活动开始后进入的迟到学生也不加入已锁定 Team，而使用相同兜底；
- MVP Speed List 的个人兜底使用相同题目、Timer、输入和有效性反馈，但个人答案不进入或影响团队去重、团队得分和排行榜；学生只看本人有效数，并可计入班级总参与人数。该状态不表示失败、缺席或低参与；
- Speed Networking 仍是个人记录与双向确认形成互动网络，不属于 Team 提交；Speed List 按老师上游支持 Named 的个人或团队玩法，其他 Definition 只启用其明确支持的模式；
- 团队结果如何形成由具体 Definition 决定：Speed List 可以汇总成员的有效条目，未来共同答案活动可以由 Team 拥有一份响应；通用模型不假设所有 Team Activity 都把成员提交简单相加；
- 未来无法提供个人版本的 Team Activity 必须单独定义替代参与路径，不能机械套用 Speed List 兜底。

决策记录：[`ADR-0015`](../adr/0015-activity-core-and-session-tools.md)。

### F12-A：可复用 Activity Runtime 模块颗粒度

- 老师要求的“Timer 等基础能力做成模块”在 MVP 中落实为模块化单体内部的领域边界、稳定契约和共享 UI 组件，不拆成独立部署的微服务；
- `Activity Core` 拥有 Definition、Instance、Round、启动快照和双层生命周期，是状态转换的唯一编排者；
- `Participation` 拥有活动资格投影、身份/参与模式、Lobby、Ready、Activity Team、未成组池和个人兜底，但不拥有 Course 花名册；
- `Timing` 拥有服务端权威开放/截止时间、剩余时间、统一加时和到期事实；它不自行推进 Instance/Round，而把到期事实交给 Activity Core 使用同一领域命令完成转换；
- `Response Intake` 拥有通用接收信封、幂等确认、截止校验和类型处理器分派；具体答案语义与“一人一次/覆盖/修订”等规则仍由各 Definition 的专属对象负责；
- `Result & Publication` 拥有类型专属聚合、受众结果投影、Reveal Policy 和 Publication State；它不把原始响应直接暴露给教师端、学生端或大屏；
- `Competition` 是可选能力，只为显式声明支持的 Definition 提供归一化、去重、计分、排行榜、冻结和并列规则，不成为所有 Activity 的强制依赖；
- Activity Catalog/Launcher 是 Activity Core 之上的教师应用入口；教师端、学生端和课堂大屏是读取命令结果与受控投影的交付适配器，均不拥有业务真相；
- 身份/隐私、必要审计、幂等和断线恢复是所有模块共同遵守的横切约束，不能由单个页面临时实现；
- 本阶段固定模块责任和状态所有权，不固定代码包名、数据库拆表、框架、进程或服务部署边界。

决策记录：[`ADR-0016`](../adr/0016-modular-activity-runtime-boundaries.md)。

### F12-B：共享 Timing 产品边界

- 直接继承老师 DOCX：服务端以 UTC 保存 `opened_at/closes_at`，客户端倒计时只负责显示；只有 `server_received_at ≤ closes_at` 的请求可以被接收，逾期请求返回锁定状态并在学生设备保留未提交草稿；
- 教师可以使用 Definition 预设或自定义时长；学生端、教师端和大屏在适用时同步显示 60、30、10、0 秒提示，短于某个提示点的活动只显示实际经过的提示；
- 断线、刷新或重连不改变截止时间；任何通道恢复后都从服务端时间事实重建显示；
- 项目方已于 2026-08-12 确认不支持暂停/继续/重置。全班加时使用 `+3/+5/+10 分钟`固定选项，可重复且无累计硬上限；提前结束显示当前接收数并二次确认；需要重跑时新建 Instance 并只有限预填。老师 DOCX 原文列出 start/pause/resume/reset，因此该简化仍列为 T-C05，不能在老师复核前写成已批准上游；
- Timing 只产生到期事实，不自行修改 Instance/Round。自动到期和教师提前结束都调用 Activity Core 的同一合法锁定命令；
- 锁定后禁止新提交和编辑，冻结已接收响应范围，完成规定的验证，再按 Reveal Policy 生成结果；
- 自定义时长的上下限、提示音/振动与无障碍呈现属于 UI 和详细技术设计，不改变上述产品边界。

决策记录：[`ADR-0016`](../adr/0016-modular-activity-runtime-boundaries.md)。

### F12-C：Competition 最小产品边界（老师明确项）

- 直接继承老师 DOCX，Speed List/拼手速在 MVP 支持 `first-valid-answer`、`most-valid-unique-answers` 和 `category-coverage` 三种计分变体，不把其中两种降为 Post-MVP；每次启动由 Definition 允许集合中选择并保存到 Instance 快照；
- `most-valid-unique-answers` 是老师建议的默认变体。默认排名先按有效且去重后的答案数降序，再按达到该最终数量所需最后一条有效答案的服务端时间升序；
- 每条竞赛答案保存原始答案以及目的受限的服务端时间、验证状态、规范标签和重复关联。大小写、标点、别名、提供商前缀及系列/版本关系的归一化规则属于 Speed List 详细设计，但不能用原始按键数计分；
- 排行榜支持三种启动快照：实时显示名次、实时只显示数量不显示名称、关闭前完全隐藏；关闭后的揭示仍服从 Activity 的身份模式与 Reveal Policy，最多展示获准的 Classroom Display Name，不暴露学生标识；
- 教师可以冻结排行榜、人工复核模糊条目、取消资格及执行别名合并/拆分。上述裁决采用追加式 Competition Evidence，保留争议排名的前后依据，不覆盖或删除历史决定；
- Team 模式复用 F11 已确认的临时 Activity Team、锁定成员和个人兜底边界。团队人数归一化公式、并列细节、类别字典、别名字典和具体有效状态进入 Speed List 详细设计与验收；
- 竞赛接收继续遵守 Response Intake 的幂等、服务端截止和正常快速输入保护；限流不得把正常快速作答直接判为无效，离线草稿和重连不得改变服务端截止或排名时间；
- 老师原文要求 Competition 可导出且写明 CSV；项目方已于 2026-08-12 确认同时提供整堂课 XLSX 与逐 Speed List Instance 的 UTF-8 BOM 逐条证据 CSV，不提供 ZIP。2026-08-14 一致性修订明确：正式导出只从已完成 Class Session 的指定 Frozen Result Revision 生成；该修订中每个已 `closed` Instance 各一个 CSV，`locked` 但未关闭时不可导出。两种格式使用同一冻结投影并继承同一权限、身份裁剪、到期和删除规则；CSV 每行对应一条答案并含验证、重复、类别、复核、策略和最终名次。该双格式边界列为 T-C01，仍待老师复核。

决策记录：[`ADR-0016`](../adr/0016-modular-activity-runtime-boundaries.md)。

## 后续详细设计与文档回写

F09 的 Assignment/Sandbox、F11 的通用 Activity、F12 的模块/Timing/Competition 产品边界已经由项目方收敛，并于 2026-08-11 回写领域、API、流程、UI、架构、隐私、测试和实施文档。项目方于 2026-08-12 完成前七项（T-C01 至 T-C07）提案确认，并在 2026-08-13 增加 T-C08 完整 MVP 功能集合与最终 Gate：T-C01 双格式导出、T-C02 Snapshot 完整 MVP Gate、T-C03 聚类裁决/降级、T-C04 录音后移、T-C05 Timer 简化、T-C06 零焦点事件/草稿清除、T-C07 无个人 recognition/班级级修复、T-C08 七个 Activity Definition 与两个 Session Tool 的完整 MVP 目标。八项均仍待老师复核，不能写成老师已批准。其余剩余事项属于详细技术设计、外部批准或实现验证。
