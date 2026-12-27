# 模型网关 API 与领域契约

> 状态：PoC 实现契约；生产协议仍须用固定版本客户端验证
> 日期：2026-08-05
> 约定：文中的“必须”“不得”是验收要求；未指定编程语言、框架、数据库或编排系统

本文是监管网关的 PoC/生产接口契约，不定义 Classroom Tool 的课堂活动 MVP。教学平台产品 MVP 以 [docs/MVP-range.docx](../MVP-range.docx) 为基准；课堂活动是否产生模型请求、保存参与记录或进入学习评价，必须另行经过数据规则批准。

## 1. 契约范围

本文规定课程监管网关对 AI Coding 工具暴露的推理接口、对现有课程平台暴露的控制接口，以及身份、策略、事件、额度和错误的共同语义。New API 管理接口和供应商私有接口不属于学生接口契约。

所有公开对象从第一版开始包含 `course_id`。即使当前只有一门活动课程，也不得依赖“系统里只有一门课”省略课程边界。

## 2. 入口和认证

### 2.1 推理入口

| 入口 | 客户端 | 凭证 | 网络 |
|---|---|---|---|
| 内部推理入口 | 在线 IDE 中的 Codex CLI、Claude Code | 15 分钟在线工作负载凭证 | 校内服务网络 |
| Cursor 试验入口 | Cursor 后端转发的已验证功能 | 每生唯一、每周轮换的 Cursor 试验凭证 | 受限公网 HTTPS |

两种凭证均为高熵不透明随机串，服务端只保存哈希。凭证至少绑定：`credential_id`、`course_id`、`student_id`、入口类型、允许协议、签发时间、过期时间和状态。学生身份不得由客户端 Header 自报；网关根据凭证解析身份。

推荐通用 Header：

| Header | 方向 | 语义 |
|---|---|---|
| `Authorization: Bearer <credential>` | 客户端 → 网关 | 课程网关凭证；Anthropic `x-api-key` 兼容入口可接受同一凭证 |
| `X-Request-ID` | 双向 | 客户端可提供合法 UUID；否则由网关生成；全链路唯一 |
| `X-Course-Tool` | 客户端 → 网关 | 启动辅助程序注入的工具与固定版本提示；只能用于观测，授权以服务端配置为准 |
| `X-Course-Policy-Version` | 网关 → 客户端 | 本次决策使用的策略版本；不包含规则细节 |

网关转发给 New API 时移除学生凭证和身份 Header，改用 New API A/B 课程服务 Token；不得把 `student_id`、学校账号或命中证据放进上游 Header、模型正文或 New API 日志扩展字段。

### 2.2 控制入口

控制接口由现有课程平台的后端调用，不能由浏览器直接携带管理员长效密钥调用。学生页面通过自己的 HttpOnly 会话访问本人数据；管理动作使用学校身份、角色、重新认证/MFA（适用时）和 CSRF 防护。

本文用 `/course-api/v1` 表示逻辑路由，不要求独立域名或特定框架。

课程平台和监管网关不共享数据库。课程平台是身份、课程、花名册和产品角色的规范数据源；网关只持有完成授权与执行所需的最小投影。所有同步写入必须包含 `course_id`、源对象 ID、单调递增的源版本和幂等键，网关返回已应用版本；乱序、重复或无法验证的更新不得覆盖较新状态。

课程平台发起暂停、恢复、额度调整、策略发布等管理意图时，网关必须根据服务身份、操作者声明、角色、重新认证状态和目标对象当前状态重新授权，并记录实际执行结果。课程平台页面只有收到网关的成功回执后才能显示为已生效。

### 2.3 平台会话到工作负载凭证

学校 SSO 只建立课程平台会话，不能直接作为推理凭证。在线 IDE 中 Codex CLI 和 Claude Code 的启动流程为：

1. 学生通过学校统一身份登录课程平台，平台验证课程资格并发起 Sandbox 启动；
2. 课程平台后端为已创建的 `sandbox_instance_id` 调用网关控制 API，申请一次性启动授权；
3. 网关根据最新执行投影检查课程、学生、工具和入口，签发有效期不超过 60 秒、仅能使用一次的启动授权；
4. 启动授权只通过 Sandbox 的受信启动通道交给辅助程序，不写入项目文件、持久卷、镜像、普通日志或网页 JavaScript；
5. 辅助程序携带启动授权、`sandbox_instance_id` 和工具标识向网关换取 15 分钟工作负载凭证；
6. 网关在换取时再次检查学生状态、访问时段和工具作用域，原子消费启动授权后签发工作负载凭证；重放同一授权必须失败。

工作负载凭证不含 Refresh Token。需要续期时，辅助程序必须经仍然有效的平台会话重新走一次启动授权流程；平台会话失效、花名册资格取消或学生访问暂停后不得获得新凭证。Cursor 周凭证不使用此 Sandbox 流程，仍按单独的敏感操作和受限公网入口管理。

## 3. 推理 API

监管网关必须解析并保持各客户端协议的字段、事件顺序、错误类别、取消和 usage 语义。策略检查可以拒绝内容，但不得静默删除字段、改写工具参数或把一种协议的未知字段“猜测性转换”为另一种协议。New API 可以在内容放行后把课程模型映射到供应商私有协议；这种供应商适配不改变网关对客户端协议和监管结果的权威，每条映射必须通过固定版本黑盒测试。

| 方法与路径 | 用途 | PoC 要求 |
|---|---|---|
| `GET /v1/models` | 受课程、学生、入口和时段约束的模型目录 | Claude 可使用；其他工具可选；只返回课程模型 ID |
| `POST /v1/responses` | Codex Responses 推理与 SSE | 必须 |
| `POST /v1/responses/compact` | Codex 上下文压缩 | 必须 |
| `POST /v1/alpha/search` | Codex 使用的搜索兼容入口 | 必须；能力可由课程策略关闭 |
| `POST /v1/messages` | Claude Messages 推理与 SSE | 必须 |
| `POST /v1/messages/count_tokens` | Claude Token 估算 | 必须；受相同身份、模型与大小限制，不计监管事件 |
| `POST /v1/chat/completions` | Cursor/OpenAI 兼容试验及其他已批准工具 | 必须用于 Cursor PoC；不作为 Codex 替代协议 |

### 3.1 模型目录

模型目录返回稳定的课程 wire ID、显示名、协议能力、默认/高级层级和可用状态。Cursor 自定义 wire ID 必须使用 `course-*` 前缀，避免触发 Cursor 原生模型路由；界面显示名可以是实际模型名称。

目录不得暴露供应商 Channel、真实上游模型映射、New API 分组、供应商 Key 后缀或管理员成本配置。模型是否可见由 `course_id`、学生资格、当前访问时段、模型层级和境内/境外授权共同决定。

### 3.2 请求解析与覆盖

每个协议适配器必须把以下可发送内容标记来源并送入统一检测管线：

- system、developer、user、assistant 历史和 instructions；
- 文本、代码、文件内容和文本附件；
- tool definition、tool arguments、tool result；
- Responses items、Messages content blocks、Chat messages 中的等价内容；
- compact/search 等辅助端点实际发给模型或检索器的内容。

v1 不接受无法检查的图片、音频、视频和任意二进制。客户端请求含此类内容时，在任何上游调用前返回 `unsupported_uninspectable_input`。

请求正文大小、解码层数、压缩比、单字段大小和工具参数大小必须有界。规范化不得改变发送给模型的协议正文；检测使用规范化副本，转发使用已通过检查的原始结构。

### 3.3 流式响应

网关在协议层解析 SSE/流事件，以有界窗口重组文本和完整工具参数。只有通过增量秘密/个人信息检测与分段语义检测的内容才能释放。

- 跨 chunk 的命中必须可检测；
- tool-call arguments 完整检查前不得交给客户端；
- 命中时取消 New API/供应商请求，丢弃未释放缓冲，并发送一次符合原协议的终止错误；
- 学生取消或断开连接时向上游传播取消，并照实结算；
- 流开始后不得重试或切换 Channel。

输出侧缓冲是安全边界。实现必须用金标集和合成秘密证明不会在发现前泄露，不能只靠单元测试声明安全。

### 3.4 请求结果

推理请求只有以下顶层结果：

| 结果 | 含义 | 是否形成学生监管事件 |
|---|---|---|
| `completed` | 协议正常完成并结算 | 否 |
| `cancelled_by_client` | 客户端取消或连接断开 | 否 |
| `blocked_by_policy` | 当前交互被策略阻断 | 是 |
| `suspended_by_policy` | 交互被阻断且学生进入复核暂停 | 是 |
| `quota_rejected` | 学生、课程池或 New API 总额度不足 | 否 |
| `system_rejected` | 检测、策略、额度、审计或依赖故障导致关闭式拒绝 | 否 |
| `upstream_failed` | New API 或供应商错误 | 否；供应商安全拒绝仅作上游元数据 |

## 4. 课程平台与网关控制 API

具体 JSON Schema 在实现前生成机器可读 OpenAPI；下表描述课程平台对浏览器提供的逻辑 API，以及必要时由平台后端调用的网关控制 API。浏览器路径可以由课程平台实现为页面后端接口，不能据此让浏览器直连网关管理面。

### 4.1 学生自助

| 方法与逻辑路径 | 作用 |
|---|---|
| `GET /course-api/v1/me/courses/{course_id}/model-access` | 查看本人时段、状态、可用积分、并发、模型层级和境外处理状态 |
| `POST /course-api/v1/me/courses/{course_id}/sandbox-launches` | 申请启动本人工作区；平台后端在 Sandbox 实例创建后申请一次性启动授权，响应不向网页 JavaScript 返回启动授权或工作负载凭证 |
| `POST /course-api/v1/me/courses/{course_id}/overseas-withdrawal` | 撤回境外处理；立即阻断新的境外 Channel 调用 |
| `GET /course-api/v1/me/regulatory-events/{event_id}` | 查看本人的类别、动作、请求 ID、时间和申诉状态；不返回规则表达式 |
| `POST /course-api/v1/me/regulatory-events/{event_id}/appeals` | 在事件后 7 天内提交申诉 |

Cursor 周凭证仅在管理员开启试验且学生满足条件时通过敏感操作流程生成或轮换；页面必须明确该凭证会提交给 Cursor 后端。

### 4.2 课堂操作员

| 方法与逻辑路径 | 作用与限制 |
|---|---|
| `POST /course-api/v1/courses/{course_id}/access-windows/{id}:open` | 在管理员配置的起止边界内提前开启 |
| `POST .../{id}:close` | 提前关闭；不能越权延长 |
| `PUT /course-api/v1/courses/{course_id}/students/{student_id}/quota` | 只在课程池与管理员上下限内调整 |
| `POST /course-api/v1/courses/{course_id}/students/{student_id}:pause` | 日常临时暂停，必须填写原因 |
| `POST .../{student_id}:release-cooldown` | 解除自动冷却；不得解除高风险复核暂停 |
| `POST /course-api/v1/courses/{course_id}:emergency-pause` | 紧急暂停全班；立即取消流并拒绝新请求 |

### 4.3 课程管理员

| 方法与逻辑路径 | 作用与限制 |
|---|---|
| `POST /course-api/v1/courses/{course_id}/roster:import` | 导入学校账号、姓名、分组；不接受密码 |
| `PUT /course-api/v1/courses/{course_id}/access-windows` | 配置时段、学生范围、模型和预算边界 |
| `POST /course-api/v1/policy-packs/{version}:approve` | 一名授权管理员批准；普通激活不得发生在访问时段内 |
| `POST /course-api/v1/policy-packs/{version}:rollback` | 紧急回滚可立即生效 |
| `POST /course-api/v1/regulatory-events/{id}:resolve` | 高风险恢复、继续暂停或永久吊销；必须填写理由 |
| `POST /course-api/v1/regulatory-events/{id}:view-evidence` | 读取字段级解密证据；必须重新认证、填原因并审计 |
| `PUT /course-api/v1/courses/{course_id}/budget` | 配置 10,000 美元绝对上限、同一上限内的安全余量、可分配课程积分、模型层级和周释放计划 |
| `POST /course-api/v1/courses/{course_id}:resume-after-emergency` | 仅课程管理员；修复和 canary 通过后恢复全班访问，必须填写原因并审计 |

New API Channel、Token 和供应商 Key 不通过上述学生域 API 自动管理。首版由管理员进入内网 New API 管理面人工操作，使用 MFA、变更原因和审计；不得让课程后端保存 Root Refresh Cookie 或模拟网页登录。

### 4.4 服务端网关控制

下列逻辑动作只允许课程平台后端以服务身份调用；具体资源路径和 JSON Schema 在 OpenAPI 阶段固定：

| 逻辑动作 | 必须满足的契约 |
|---|---|
| 同步课程、资格和角色投影 | 带源对象 ID、源版本和幂等键；不向网关发送姓名、学校密码或无关身份属性 |
| 发布访问时段、预算边界和已批准 Policy Pack | 网关校验版本、签名/摘要、角色与生效条件，返回实际应用版本 |
| 申请 `LaunchAuthorization` | 绑定 `course_id`、`student_id`、`sandbox_instance_id`、工具和内部入口；最长 60 秒且一次性 |
| 暂停、恢复、调额和执行申诉结论 | 携带操作者声明、重新认证状态、原因和幂等键；网关重新授权并返回动作结果 |
| 读取学生状态、汇总和事件最小视图 | 按操作者角色与课程限制字段；原始证据读取另走重新认证和原因审计 |

Sandbox 辅助程序使用独立的凭证换取入口提交 `LaunchAuthorization`。该入口只签发工作负载凭证，不接受课程配置或管理动作，也不能读取其他学生状态。

## 5. 领域对象和权威归属

“权威”分为规范数据源和运行时执行权威：课程平台决定管理对象及已批准配置是什么，监管网关决定这些配置是否已经被应用以及某次模型调用是否允许发生。网关投影不是第二套业务主数据。

| 对象 | 必要字段 | 规范数据源或执行权威 | 跨边界规则 |
|---|---|---|---|
| `Course` | `course_id`、生命周期、生产就绪状态、预算币种/上限 | 教学平台 | 网关只持有 `course_id`、可执行状态、预算边界和源版本的最小投影 |
| `CourseEnrollment` | `course_id`、`student_id`、学校账号引用、姓名、分组、资格状态 | 教学平台 | 网关不保存姓名和学校密码，只同步内部学生标识、资格、作用域和源版本 |
| `RoleAssignment` | 主体、课程、产品角色、有效期、状态 | 教学平台 | 管理调用携带可验证的操作者声明；网关按动作重新授权和审计 |
| `InstitutionOverseasAuthorization` | `course_id`、模式、法律/校内批准引用、供应商/Channel、数据类别、告知版本、生效/到期、状态 | 教学平台 | 网关只执行已验证、未过期的批准投影；缺失或过期时拒绝境外请求 |
| `StudentOverseasProcessing` | `course_id`、`student_id`、机构授权引用、状态、告知时间、撤回/重新授权记录 | 教学平台记录告知与选择；网关执行状态 | 撤回先由网关关闭式生效，再回写平台工作流状态 |
| `AccessWindow` | 适用范围、起止时间、模型层级、预算边界、状态 | 教学平台配置/批准；监管网关执行 | 网关拥有活动、关闭和应急暂停的运行时状态；页面以网关回执为准 |
| `LaunchAuthorization` | ID、课程、学生、Sandbox 实例、工具、签发/到期、消费状态 | 监管网关 | 最长 60 秒且一次性；只由平台后端申请并经受信启动通道交付 |
| `GatewayCredential` | ID、主体、入口、作用域、哈希、签发/到期、状态 | 监管网关 | 由启动授权换取；平台不保存凭证原值 |
| `StudentAccess` | 学生、课程、状态、原因、开始/结束、版本 | 监管网关 | 平台发起管理意图并展示结果；网关执行暂停、恢复、吊销和流取消 |
| `PolicyPack` | 版本、规则包摘要、模型 SHA、审批人、计划生效、状态 | 教学平台配置/批准；监管网关执行 | 网关只运行签名和摘要验证通过的活动制品，并拥有活动版本状态与决策结果 |
| `ReviewTask` / `Appeal` | 事件引用、发起人、受理人、理由、状态、结论 | 教学平台 | 网关提供事件最小视图，并执行经过重新授权的最终处置命令 |
| `InferenceRequest` | request ID、课程、学生引用、工具、协议、模型、状态、时间 | 监管网关 | 教学平台只能读取经角色和最小化约束的状态视图 |
| `QuotaAccount` | 课程/学生/模型层、已释放、已预留、已结算、版本 | 监管网关 | 平台配置上限和释放计划，网关原子执行并返回余额视图 |
| `QuotaReservation` | request ID、估算额、实际额、状态、对账原因 | 监管网关 | 不接受平台直接改写预留或结算状态 |
| `RegulatoryEvent` | 类别、级别、策略版本、最小证据引用、动作、网关处置状态 | 监管网关 | 平台拥有人工任务和申诉页面，不复制原始证据为另一份业务记录 |
| `UsageRecord` | request ID、协议模型、供应商映射引用、Token、成本、来源 | 监管网关账本；New API 提供对账事实 | 平台只读取汇总或本人视图，不参与原子结算 |
| `CourseServiceToken` | A/B 标识、New API Token 引用、状态、轮换时间 | New API；密钥材料在 Secret 系统 | 网关只在运行时读取，平台和学生不可见 |
| `ProviderChannel` | 供应商、地域组、上游模型、成本、状态、Key | New API | 平台和网关不能把它当作学生身份或处罚单位 |

身份映射、用量账本、监管事件和安全日志不能合并成一张“会话记录表”。

## 6. 状态机

### 6.1 课程与访问时段

```text
CourseLifecycle: draft → poc → ready → active → closed

ProductionReadiness: pending → approved
                     pending/approved → blocked
                     blocked → approved 仅在全部生产门槛重新验收后

AccessWindow: scheduled → open → closed
                       ↘ emergency_paused
emergency_paused → open 仅由课程管理员显式恢复
```

`ProductionReadiness=blocked` 只禁止 `ready/active`、真实学校身份和真实学生数据，不禁止 `CourseLifecycle=poc` 使用模拟身份、公开/合成数据继续修复和验证。如果 PoC 本身出现 fail-open、泄漏或其他安全不变量失效，PoC 的 `AccessWindow` 仍必须进入 `emergency_paused`，修复后由课程管理员恢复。`active` 只表示课程配置有效；学生仍需位于 `open` 时段。系统不得因时钟、缓存或节点故障把 `scheduled/closed/emergency_paused` 解释为开放。

### 6.2 凭证

```text
issued → active → expired
             ├→ revoked
             └→ rotated → revoked
```

被吊销、过期或被轮换的凭证不得恢复为 active。在线凭证没有 Refresh Token；辅助程序在门户会话仍有效且学生状态允许时重新申请新凭证。

### 6.3 学生访问

```text
eligible → active
active → cooldown → active                 （课堂操作员可提前解除）
active/cooldown → suspended_review          （高风险或重复冷却）
suspended_review → active                   （课程管理员）
suspended_review → permanently_revoked      （课程管理员）
permanently_revoked → active                 （仅申诉逆转/纠错；签发新凭证）
```

全班应急暂停、时段关闭和系统故障是请求条件，不改变学生违规状态。境外处理是独立维度：

```text
OverseasProcessing: unavailable → authorized → withdrawn
```

只有有效 `InstitutionOverseasAuthorization` 存在时，学生级 `StudentOverseasProcessing` 才能进入 `authorized`；学生撤回后立即进入 `withdrawn` 并拒绝新的境外请求，境内模型仍按 `StudentAccess` 状态使用。恢复境外权限必须按届时法律批准的重新授权流程产生新记录，不能把 `withdrawn` 自动改回 `authorized`，也不能用一个 `disabled` 布尔值混合学生处罚与境外处理选择。

任何进入 `cooldown`、`suspended_review` 或 `permanently_revoked` 的动作都必须在 5 秒内拒绝新请求并取消该学生的活动流。课堂操作员可以解除 `cooldown`；只有课程管理员可以恢复 `suspended_review`。`permanently_revoked` 表示不随时间或普通操作自动恢复；只有申诉逆转或纠错可以恢复学生访问，并且必须签发新凭证，任何角色都不能把旧的 revoked/expired 凭证重新激活。

### 6.4 推理请求与额度

```text
received
  → authenticated
  → inspected
  → quota_reserved
  → upstream_started
  → streaming
  → completed

任一上游前状态 → rejected
upstream_started/streaming → cancelled | failed | blocked

Reservation: pending → reserved → settled
                         ├→ released
                         └→ reconciliation_required → settled
```

请求只有在策略允许后才能进入 `quota_reserved`，只有原子预留成功后才能进入 `upstream_started`。缺失 usage 或结算写入失败必须进入 `reconciliation_required`，不能直接释放全部预留。

### 6.5 监管事件

```text
Gateway RegulatoryEvent: detected → action_applied → action_upheld | action_reversed
Platform ReviewTask:     open → in_review → decided_upheld | decided_reversed
Platform Appeal:         submitted → in_review → appeal_upheld | appeal_reversed
```

单次中风险只需在网关完成 `detected → action_applied`，不强制创建人工复核任务。教学平台可以根据事件级别创建 `ReviewTask`，学生也可以直接提交 `Appeal`；平台的工作流状态通过事件 ID 引用网关事件，不复制原始证据。最终决定由教学平台以经过重新授权的控制命令提交，只有网关成功执行后事件才进入 `action_upheld` 或 `action_reversed`。

`appeal_reversed` 的决定必须使网关撤销错误风险结论、补记纠错审计并恢复相应权限；若此前已永久吊销，则按 §6.3 签发新凭证。任何“系统检测器不可用”必须生成系统运行事件，不得生成 `RegulatoryEvent`。

### 6.6 Policy Pack

```text
Platform workflow: draft → evaluated → approved
Gateway runtime:   received → verified → scheduled → active → retired
                                                active → rolled_back
```

教学平台拥有草稿、评测结果和批准记录；监管网关只接收已经批准的制品，并在签名、摘要、模型 SHA 和生效条件验证通过后进入运行时状态。同一课程在任一时刻只有一个 active Policy Pack。发布动作原子更新生效版本；节点拿不到活动版本时关闭式拒绝。普通更新只在访问时段外激活，紧急回滚例外。

## 7. 额度、并发和对账契约

- 课程模型 API 对外成本绝对上限为 10,000 美元；Cursor 许可证独立核算；可分配学生积分为 New API 硬上限减去同一预算内的管理员安全余量；
- 每生推理并发上限 4，全课程上游推理并发硬上限 200；
- 周额度按管理员配置释放，默认/高级模型池比例不得硬编码；
- 预留必须用带版本的原子条件更新，拒绝额度竞争下的负余额；
- 成功、失败、取消、策略中止和首字节前一次重试都必须用同一个根 `request_id`，每次 upstream attempt 另有 `attempt_id`；
- 同模型重试最多一次且只能发生在首个响应字节前；
- 每日按 Asia/Shanghai 自然日、模型、地域组和请求时记录的统一美元价格/汇率快照汇总。差异率定义为 `abs(gateway_usd - new_api_usd) / max(new_api_usd, 1 USD)`；两侧都为零时按 0 计。差异率不得超过 1%，且包括阈值内差异在内的每一笔差异都有分类与工单；
- New API 总额度是第二硬上限，不能代替学生级原子预留。

## 8. 错误契约

所有错误都必须携带不含敏感内容的 `request_id`、稳定 `code`、学生可读 `message` 和 `retryable`。可公开的监管错误另含 `risk_category`、`action` 和 `appeal_url`，不得返回命中词、规则表达式、阈值或证据正文。

规范错误对象：

```json
{
  "error": {
    "request_id": "uuid",
    "code": "policy_interaction_blocked",
    "message": "本次请求未发送给模型。你可以使用请求编号申请复核。",
    "retryable": false,
    "risk_category": "restricted_data",
    "action": "interaction_blocked",
    "appeal_url": "/courses/.../appeals/..."
  }
}
```

| HTTP | 稳定 code | 条件 | 是否可自动重试 |
|---:|---|---|---|
| 400 | `invalid_protocol_request` | 协议或字段无效 | 否 |
| 400 | `unsupported_uninspectable_input` | v1 不可检查二进制 | 否 |
| 401 | `credential_invalid` / `credential_expired` | 凭证无效/过期 | 仅过期后重新取证再试 |
| 403 | `access_window_closed` | 不在访问时段 | 否 |
| 403 | `student_access_paused` | 冷却、复核暂停或永久吊销 | 否 |
| 403 | `overseas_processing_not_authorized` | 境外调用无机构授权或已撤回 | 否 |
| 403 | `policy_interaction_blocked` | 当前交互中风险/不可发送 | 否 |
| 403 | `policy_review_suspension` | 高风险或升级规则触发 | 否 |
| 503 | `policy_version_unavailable` | 活动 Policy Pack 不存在、签名/摘要校验失败或策略存储无法返回指定版本 | 服务恢复后可试，但不绕过 |
| 429 | `student_concurrency_exceeded` | 每生并发超过 4 | 是，遵守 `Retry-After` |
| 429 | `course_capacity_exceeded` | 全课程达到 200 | 是，遵守 `Retry-After` |
| 429 | `quota_exhausted` | 学生或课程池不足 | 否，直到新额度释放 |
| 503 | `safety_service_unavailable` | 已取得有效 Policy Pack 后，DLP、分类器或策略引擎执行失败 | 是，服务恢复后 |
| 503 | `quota_service_unavailable` | 无法原子预留/结算 | 是，服务恢复后 |
| 503 | `audit_service_unavailable` | 无法形成要求的审计 | 是，服务恢复后 |
| 502/503 | `upstream_unavailable` | New API/同模型供应商不可用 | 由网关执行唯一一次前置重试；客户端不应叠加重试 |
| 504 | `upstream_timeout` | 首字节或流空闲超时 | 仅未开始流时按策略重试 |

OpenAI 与 Anthropic 入口可以包裹成各自要求的错误外形，但 `code`、HTTP 状态、`request_id` 和可重试语义必须一致。

## 9. 数据与审计契约

普通请求不得把 prompt、response、文件、tool arguments 或 tool results 写入数据库、APM span、结构化日志或错误日志。每个正常请求只保留：课程/学生的内部引用、工具、协议、课程模型、策略版本、时间、状态、延迟、Token、成本、attempt 和 request ID。

每个 `RegulatoryEvent` 的全部证据正文（所有触发片段与必要上下文合计）在序列化和加密前按 UTF-8 计算最多 8 KiB；结构化元数据不计入该上限，但不得借元数据字段保存正文。秘密不保存原值，只保存规则 ID、位置、掩码片段和 HMAC 指纹。事件正文使用字段级加密，解密动作必须记录管理员、原因、时间和事件 ID。

每次推理在上游调用前必须持久化不含正文的准入审计：request ID、课程/学生内部引用、活动 Policy Pack、授权和额度预留结果。该写入失败时返回 `audit_service_unavailable`，不得调用上游。流开始后的安全处置或结算审计失败时，网关取消相关流，并对受同一审计依赖影响的整门课程/环境停止新上游调用，触发系统事件和待对账；若该依赖跨课程共享，则影响范围扩大到所有使用它的课程。只有隔离出健康审计分区并经 canary 验证后才缩小暂停范围；这类失败不形成学生风险事件。

PoC 合成数据保留 7 天。生产保留期由外部批准的分类矩阵提供；没有矩阵时启动检查失败。学习评价不得读取监管事件库或用量日志来重建普通会话。

## 10. 不变量

任何实现都必须持续证明以下不变量：

1. 未通过监管检查的请求不会到达 New API；未通过输出检查的缓冲不会到达学生或工具；
2. 学生凭证不能直接调用 New API、ModelServer 或供应商；
3. 学生暂停只在监管网关执行并在 5 秒内对所有节点生效；
4. New API 不决定学生风险、处罚或恢复；
5. 监管、额度或审计失败不会产生未监管调用，也不会累计学生风险；
6. 境内与境外 Channel 组不互相故障切换；
7. 每笔供应商成本都有唯一根 request ID 和可解释的额度状态；
8. 普通交互不保存全文，监管事件不超过证据上限；
9. 任何全局暂停都会取消既有流并拒绝新请求；
10. 所有真实学生对象都带 `course_id`，不能跨课程复用权限或额度。
11. 单生暂停、冷却和永久吊销也会在 5 秒内取消该学生的既有流；全局暂停只有课程管理员可以恢复。

## 11. 相关文档

- [总体设计](../architecture/controlled-ai-coding-platform-design.md)
- [部署与运行手册](../operations/model-gateway-deployment-runbook.md)
- [PoC 与生产发布验收](../testing/model-gateway-poc-release-acceptance.md)
