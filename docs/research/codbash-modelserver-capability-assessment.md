# codbash 与 ModelServer 现有能力评估

> 研究日期：2026-07-29
> codbash 代码基线：`main` 的 `4781e00d073a00744dff0b144698db22fad408ec`
> 研究范围：课程监管网关所需的会话管理、协议代理、流式拦截、审计、学生身份、Key 生命周期与用量控制。ModelServer 仅依据用户提供的控制台截图及可找到的第一方资料判断。

> 2026-08-05 后续决策：本报告关于 codbash 的结论不变；上游架构已改为“监管网关 → 自建 New API → ModelServer/其他供应商”。ModelServer 作为普通 Channel，学生不再与 ModelServer Key 一一映射。后续取得的接口证据见[ModelServer 接口契约证据](./modelserver-interface-contract-evidence.md)。

## 结论

**不应以 codbash 为课程监管网关的代码底座。** codbash 的核心工作方式是事后读取学生电脑上各 AI coding 工具已经写入的 JSONL、JSON 或 SQLite 会话文件，再提供搜索、回放、恢复、转换和成本分析。它不处在 AI 工具到模型供应商的网络路径上，因此无法在请求出境前检查内容，也无法在模型流式输出过程中停止供应。[1][2][3]

codbash 有两类值得复用的资产：

1. 将 Claude Code、Codex CLI、Cursor 等本地会话格式解析为统一展示结构的经验、解析器思路和测试样例；
2. 会话搜索、回放、handoff、成本展示等教师端/事后分析产品交互。

这些资产适合被**抽取或参考实现**，而不是通过在 codbash 的本地单用户 HTTP server 中间件上继续堆叠监管功能。首版仍需要新建一个服务端、多用户、默认拒绝绕过的监管网关；自建 New API 负责供应商聚合，ModelServer 是其中一个普通 Channel。

本报告初稿当时只能确认 ModelServer 控制台具有项目级 API Key 管理入口和按 Key 展示的请求/Token 统计。后续浏览器接口证据已经确认创建、列表、更新/revoke 和删除的基本 REST 动作，但机器认证、稳定契约、Key 级硬额度和禁用传播仍未获得平台方正式承诺。由于 Quota 与 Denied Models 位于 Member 层，课程最终不采用“一名学生一把 ModelServer Key”，学生额度和暂停由监管网关执行。

## 能力对照

| 能力 | codbash 现状 | ModelServer 已确认 | 对监管网关的含义 |
|---|---|---|---|
| 会话发现与展示 | 读取本机工具日志；支持预览、全文搜索、回放、恢复、导出和格式转换 | 控制台有 Requests、Traces 入口，但字段与内容未知 | 可参考 codbash 的事后会话解析和教师端体验；在线会话必须由网关独立生成权威记录 |
| OpenAI 协议代理 | 没有通用代理；只有“生成会话标题”功能会主动调用一个 OpenAI Chat Completions 风格端点 | 未确认 | 网关必须实现所选工具实际使用的 OpenAI 协议面 |
| Anthropic Messages 代理 | 没有 | 未确认 | Claude Code 兼容性需另行验证并实现 |
| 模型流式传输 | 没有模型响应的 SSE/流式透传；WebSocket 用于浏览器终端，不是模型代理 | 未确认 | 网关必须实现逐事件解析、缓冲检测、终止上游连接和协议正确的错误收尾 |
| 请求/响应拦截 | 没有；读取的是调用完成后落盘的日志 | 未确认 | 监管策略引擎和出境前检查必须新增 |
| 审计 | 能展示本地历史；服务端 stdout 记录自身 `/api/*` 调用，不是可信的模型调用审计 | Requests、Traces、Usage 导航存在；实际字段、留存和导出未知 | 网关需产生服务端权威、访问受控的最小化事件记录，并与上游用量对账 |
| 学生身份与授权 | 面向本机单用户；主服务默认监听 loopback；GitHub 登录只服务云同步/榜单等附属功能，不构成课程多用户授权层 | 截图只显示项目和项目 Key，不显示学生身份模型 | 网关需新增课程账号、短期凭证、学生状态和活动上下文 |
| Key 生命周期 | 不管理模型供应 Key；会把可选标题模型的 URL/API Key 存进本机配置 | 可见 Create Key、active 状态和每 Key 统计 | 上游 Key 永不下发；管理 API 能力需要供应方确认，否则先设计人工流程或只在网关做硬控制 |
| 用量/额度 | 从工具日志中的 token 字段估算或计算成本；不是调用前额度执行 | 可见每 Key Requests、Tokens、Last Used | 截图没有证明“额度上限”可配置；网关必须有独立硬额度和预留/结算逻辑 |
| 多用户服务安全 | 不具备课程多租户边界 | 未确认 | 不可直接暴露 codbash server 给全班使用 |

## codbash 源码评估

### 1. 产品与部署模型

官方 README 将 codbash 定义为 AI coding session 的“control room”：搜索、回放、恢复和管理 Claude Code、Codex、Cursor 等工具的会话，并在内置终端中启动 agent。数据来源明确指向用户主目录中的现有工具文件，例如 `~/.claude/`、`~/.codex/` 和 `~/.cursor/projects/*/agent-transcripts/`；README 同时明确写明“Everything runs on localhost”。[1]

架构文档进一步说明它是一个零依赖 Node.js 单进程应用，浏览器通过 `localhost:3847` 访问本机 server；`data.js` 负责扫描工具自己的会话存储并把结果拼成统一的 session 视图。[2] 这意味着其采集具有以下固有性质：

- **事后性**：只有工具把内容写入本机存储后才能读取；
- **非权威性**：掌控设备的学生可以删除、修改或不产生这些文件；
- **不完整性**：不同工具和版本的落盘格式、截断策略和 token 信息不同；
- **单机性**：本地路径、SQLite 和进程扫描都围绕当前 OS 用户设计。

这些性质不适合作为“所有课程额度必须经过”的强制执行点，但适合补充教师端的事后导入能力。

### 2. 会话管理的复用价值

codbash 当前对课程指定工具的覆盖较好：

- Claude Code：读取 `~/.claude/` 的历史与项目 JSONL；
- Codex CLI：扫描 `~/.codex/` 会话与 rollout JSONL；
- Cursor：读取 `agent-transcripts`，并兼容全局或 workspace SQLite/JSON 存储。

README 的能力表确认三者均有 session preview、search、live status 和 handoff；Claude/Codex 另支持格式转换。[1] 源码中的解析逻辑还会统一 `role`、文本内容、时间、项目路径、模型和部分 token/tool 信息。[3]

可复用建议：

- 将解析器当作**非权威导入适配器**，用于教师授权后的历史补录、数据迁移或与网关日志对照；
- 借鉴它的统一 session/message 投影视图，但为监管系统重新定义完整且版本化的事件 schema；
- 借鉴搜索、回放、handoff 和成本分析交互，不直接复用本地 server 的安全边界；
- 若复制源码，固定到已审阅 commit，并保留 MIT 许可证和版权声明。[4]

不应直接复用为监管数据源的原因：

- 源码的若干 detail loader 为 UI 性能会截断单条文本或返回消息数量；这不是合规审计所需的无损事件存储。[3]
- 本地历史可由设备所有者变更，不能作为暂停凭证或人工复核的唯一证据；
- agent 版本升级可随时改变私有落盘格式，需要持续兼容维护。

### 3. 协议代理能力

codbash **没有**将 OpenAI、Anthropic 或 Cursor 的实时模型请求转发给上游的通用 endpoint。它所谓的“convert”是已落盘 session 在 Claude/Codex/Qwen 文件格式之间的转换，不是网络协议转换。[1][2]

`server.js` 中唯一明显的模型 HTTP 调用是为会话生成标题：代码组装 `messages` 和 `max_tokens`，向配置 URL 下的 `/chat/completions` 发出一次 Bearer 请求，并在 `end` 事件后整体解析 JSON。[3] 这段代码只能证明一个简单的 OpenAI Chat Completions 风格客户端，不具备：

- OpenAI Responses API 的输入、输出事件和工具调用语义；
- Anthropic Messages 的 headers、content blocks、tool use 和 SSE 事件语义；
- 任一协议的透明流式透传、断流、重试和 usage 汇总；
- 请求前检查、输出分块检查或策略处置；
- 课程模型目录、学生额度预留以及 New API 的供应商 Channel 选路。

codbash 新版存在 WebSocket，但官方架构与 release notes 都把它用于 xterm.js 浏览器终端和 PTY 输入输出，而不是模型 stream。[2][5] 因而不能把“有 WebSocket”误判为“支持模型流式代理”。

### 4. 拦截、审计和身份能力

`server.js` 会把自身 `/api/*` 调用及响应耗时写到 stdout；session 内容来自本机日志文件。[3] 这不等同于监管审计：它没有统一的调用 ID、学生身份、活动 ID、政策版本、规则命中、处置结果、上游 usage、必要上下文保全与留存状态，也没有防篡改或集中访问控制。

主服务以 `127.0.0.1` 为默认监听地址，并面向本机浏览器。[2][3] 源码中的 GitHub Device Flow 是云同步、榜单等附属功能使用的身份，不能提供课程账号到学生额度和政策状态的授权关系。[3] 没有证据显示核心 session API 实现了适合 80–100 名学生的租户隔离或基于角色的权限控制。

### 5. 许可证与维护状态

- `package.json` 和 LICENSE 均声明 MIT License，允许使用、复制和修改，但分发的副本或重要部分必须保留版权和许可声明，并且软件按“现状”提供、无担保。[4][6]
- 截至研究日，GitHub API 显示仓库未归档，创建于 2026-04-03，最近 push 为 2026-07-24；`main` 指向 `4781e00…`，仓库约 257 stars、48 forks、13 个 open issues。[6]
- 最新非预发布 release 是 v7.15.0，发布于 2026-07-23；仓库有 active CI workflow。[5][7]

这说明项目近期活跃，但历史很短、主要维护者贡献占比高，而且近期 release notes 仍包含终端阻塞、session 删除和路径安全等修复。[5][8] 对“必须正确阻断内容”的安全关键网关而言，活跃度不等于生产成熟度；若复用解析代码，需要自有版本锁定、测试语料和安全审查。

## ModelServer 能力边界

### 截图可以确认的事实

用户提供的 2026-07-29 控制台截图显示：

- 控制台按 Project 组织；当前项目页面为 `API Keys`；
- 可点击 `Create Key`；Key 列表有 Name、Creator、Key（掩码）、Status、Requests、Tokens、Last Used、Created；
- 多把 Key 可同时处于 `active`；
- 每把 Key 有独立的 Requests 与 Tokens 数值；
- 项目侧栏存在 Overview、API Keys、Authorized Apps、Members、Requests、Traces、Usage、Models、Subscription、Extra Usage、Settings 等入口。

这些 UI 足以支持如下保守结论：**项目中可以存在多把 API Key，并且控制台至少展示按 Key 聚合的调用数、Token 数和最近使用时间。** 后续课程采用课程服务 Member 下少量 Key 做轮换和故障隔离，不把 Key 当作学生身份。

### 不能从截图推导的能力

下列能力全部仍为未知，不能因为页面名称或菜单存在就假设可用：

- 是否有受支持的管理 API/SDK，可自动创建、列举、禁用、恢复、轮换或销毁 Key；
- Key secret 是否仅创建时返回一次，列表/查询是否只返回掩码；
- 是否能给单把 Key 设置成本、Token、请求数、周期或模型级硬上限；
- 达到上限时是否原子拒绝，以及并发请求如何结算；
- 是否有 API 查询单 Key 的实时、最终一致或账期用量；
- `active` 状态是否可通过 API 修改，禁用传播需要多长时间；
- Requests/Traces 是否含提示词、响应正文、工具调用、错误和 usage，是否可导出；
- 数据留存位置、期限、管理员权限和删除能力；
- 支持哪些 OpenAI/Anthropic/Gemini API 路径、模型与流式事件；
- 是否支持响应中途取消并停止上游计费；
- 是否有 webhook、幂等键、请求 ID、速率限制、健康检查和 SLA；
- `Authorized Apps` 和 `Members` 的实际授权模型。

公开检索未找到能够可靠归属于截图中 `code.cs.ac.cn` 这套 ModelServer 的官方 API 文档或源码。因此本报告不把同名项目或相似商业网关的文档当作证据。

### 必须向 ModelServer 运营方索取或实测的最小清单

在把 ModelServer 纳入 New API Channel 前，应获得以下第一方材料或在测试项目中完成受控验证：

1. 模型调用 API 文档：base URL、Chat Completions、Responses、Anthropic Messages、SSE/tool calls、取消语义和错误码；
2. 管理 API 文档：管理员认证、Create/List/Get/Disable/Enable/Delete Key；
3. 额度 API 文档：单位、周期、模型过滤、硬上限、并发结算和 reset 行为；
4. 用量 API 文档：按 Key/请求查询、usage 延迟、唯一 request ID 和账单对账；
5. 安全与数据说明：secret 展示规则、日志正文范围、留存、地域、RBAC 和审计；
6. 限流与可用性：每 Key/项目 RPM、TPM、并发、超时、重试、禁用生效时间和课堂峰值支持；
7. 在隔离测试 Key 上做自动化契约测试，并确认禁用后旧连接和新请求的行为。

即使平台不提供稳定的机器管理认证，首版仍可由管理员人工维护少量课程服务 Key。ModelServer 层不承担实时学生级控制；学生身份、额度与暂停始终以监管网关为权威。只有 ModelServer Key 泄露、异常或轮换时才禁用对应 Key。

## Build vs. reuse 决策

### 建议复用

- codbash 的 Claude Code、Codex CLI、Cursor session 格式知识；
- 经审查后的解析函数或测试 fixture，用于非权威的历史导入；
- 搜索、回放、handoff、项目归组和成本分析的产品设计；
- MIT 许可下的局部代码，但必须固定版本、保留许可证并补齐自有测试。

### 建议新建

- 面向 OpenAI/Anthropic 实际协议的在线监管网关；
- 学生登录和短期网关凭证、课程/活动上下文、RBAC；
- 请求规范化、请求预检、响应分块检测、策略引擎和分级处置；
- 学生级硬额度预留/结算、速率与并发限制、全班总预算；
- 服务端权威的最小化审计事件、人工复核与恢复；
- New API 课程服务 Token 的 A/B 轮换、供应商 Channel/Key 运维与跨层用量对账；
- 适配 Cursor、Codex CLI、Claude Code 的协议契约测试和 80–100 人课堂负载测试。

### 推荐的组件边界

```text
在线 IDE：Codex CLI / Claude Code
Cursor IDE → Cursor 后端（条件试验）
        │  学生课程网关凭证
        ▼
课程监管网关（新建、服务端）
  ├─ 工具协议适配
  ├─ 身份 / 活动 / 额度
  ├─ 请求与输出检测
  ├─ 策略处置
  └─ 权威审计事件
        │  New API A/B 课程服务 Token
        ▼
New API（自建供应聚合与课程级预算层）
        │
        ├─ ModelServer（普通 Channel）
        └─ 其他批准供应商 Channel
        ▼
模型供应商

codbash 解析器（可选、非权威）
  └─ 导入本地历史 → 教师端补充视图 / 对账
```

这一路径保留了 codbash 最有价值的“多工具会话理解”能力，同时不让一个事后、本地、单用户的工具承担它并未设计承担的在线合规边界。

## 来源

1. [codbash README（固定 commit）](https://github.com/vakovalskii/codbash/blob/4781e00d073a00744dff0b144698db22fad408ec/README.md)
2. [codbash Architecture（固定 commit）](https://github.com/vakovalskii/codbash/blob/4781e00d073a00744dff0b144698db22fad408ec/docs/ARCHITECTURE.md)
3. [codbash `src/server.js` 与 `src/data.js`（固定 commit）](https://github.com/vakovalskii/codbash/tree/4781e00d073a00744dff0b144698db22fad408ec/src)
4. [codbash MIT LICENSE（固定 commit）](https://github.com/vakovalskii/codbash/blob/4781e00d073a00744dff0b144698db22fad408ec/LICENSE)
5. [codbash v7.15.0 官方 release](https://github.com/vakovalskii/codbash/releases/tag/v7.15.0)
6. [GitHub 官方仓库元数据 API](https://api.github.com/repos/vakovalskii/codbash)
7. [GitHub 官方 Actions workflows API](https://api.github.com/repos/vakovalskii/codbash/actions/workflows)
8. [codbash v7.14.5 官方 release](https://github.com/vakovalskii/codbash/releases/tag/v7.14.5)
9. ModelServer 项目控制台截图（用户在本次讨论中提供，截图日期 2026-07-29；未发现可引用的公开官方文档）。
