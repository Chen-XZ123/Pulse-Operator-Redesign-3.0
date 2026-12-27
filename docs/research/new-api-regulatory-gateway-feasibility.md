# 基于 New API 构建课程模型中转层的可行性研究

> 调研日期：2026-08-05
> 调研对象：`QuantumNous/new-api` `v1.0.0-rc.23`，固定 commit [`0ab02020603d22e5613bc4cf46bfab06f8567769`](https://github.com/QuantumNous/new-api/commit/0ab02020603d22e5613bc4cf46bfab06f8567769)
> 课程场景：约 80–100 名学生；首批正式候选为 Codex CLI、Claude Code，Cursor 为有条件试验；课程侧需要统一身份、额度、访问时段、请求/响应监管、暂停与复核；上游可能来自多家模型服务商。
> 本文是技术可行性研究，不是法律意见或上线安全审计。
> 现行部署说明：项目方已确认自建中转站基于 `QuantumNous/new-api` 部署；本文固定的版本是 2026-08-05 历史研究对象，不自动等于当前部署版本。用户提供的预期源码位置为 `/opt/new-api`，但 2026-08-12 当前文档环境中该路径不存在，后续必须从实际部署源码重新提取接口基线。

## 结论

这个方案可行，但应该把 New API 放在**课程监管网关之后，作为供应商聚合、协议转换、路由和成本核算层**，不要把课程监管逻辑直接写进 New API。

推荐链路：

```text
在线 IDE 中的 Codex CLI / Claude Code
        ↓ 15 分钟课程工作负载凭证
Cursor IDE → Cursor 后端
        ↓ 每生唯一的公网入口周凭证（条件试验）
课程监管网关
  ├─ 访问时段、学生额度和模型白名单
  ├─ 请求预检与数据泄露防护
  ├─ 流式响应检查与中止
  ├─ 阻断、暂停、复核和监管审计
  └─ 只保存监管所需的最小数据
        ↓ 仅服务端持有的 New API Token
自建 New API
  ├─ 多供应商 Channel 与上游 Key
  ├─ OpenAI Responses / Anthropic Messages
  ├─ 路由、重试、模型映射和成本核算
  └─ 课程级上游预算保护
        ↓
多个经批准的模型服务商
  ├─ ModelServer（普通 Channel）
  └─ 其他境内或境外 Channel
```

New API 能显著减少“同时适配多家供应商”的工作量，但**不能替代课程监管网关**。其当前版本具备输入侧敏感词匹配，却没有已验证的本地语境分类、分级政策、课程活动例外、输出侧流式检测、学生申诉与监管证据最小化等能力。

建议先做一个两周左右的隔离 PoC。只有 Codex CLI、Claude Code、并发额度、流式中止和日志最小化全部通过，才能进入课程模型供应监管试点。这里的“课程 MVP”指监管网关/模型接入 PoC，不等同于教学平台产品 MVP；后者以 [docs/MVP-range.docx](../MVP-range.docx) 为基准。

## “New API”具体指哪个项目

“New API”是通用名称，网络上存在同名项目和部署实例。本文只评估当前官方仓库 [`QuantumNous/new-api`](https://github.com/QuantumNous/new-api)。仓库自称“下一代大模型网关与 AI 资产管理系统”，并说明它基于 One API 开发；官方文档入口也由该仓库 README 给出。[README（固定版本）](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/README.en.md)

本次选择 2026-08-01 发布的 [`v1.0.0-rc.23`](https://github.com/QuantumNous/new-api/releases/tag/v1.0.0-rc.23)，而不是不断变化的 `main` 或 `latest` 镜像。后续 PoC 和生产环境也应固定镜像 digest 或 commit，不能直接跟随 `latest`。

首版不 fork New API。PoC/生产都关闭其内置敏感词检查和 Debug 请求体日志：前者避免出现第二个政策权威，后者避免普通提示词、代码和回答进入运行日志。ModelServer 不再作为单独的身份/额度层设计，只作为 New API 中一个普通 Channel。

## 已从一手来源确认的能力

### 1. 多供应商聚合与路由：适合作为中转底座

New API 的 Channel 数据模型包含供应商类型、上游 Key、Base URL、可用模型、分组、优先级、权重、状态、模型映射、参数覆盖和 Header 覆盖；还支持一个 Channel 下多把 Key 以及轮询或随机选 Key。[`model/channel.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/model/channel.go)

管理路由提供 Channel 的增删改查、启停、测试、模型发现和多 Key 管理，并在 Admin 鉴权之上增加权限检查；查看完整上游 Key 还要求 Root 权限、二次安全校验和限流。[`router/channel-router.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/router/channel-router.go)

这意味着它能承担：

- 对接多家供应商并集中保管上游 Key；
- 按模型、分组、优先级和权重选路；
- 上游故障重试、Channel 自动禁用和 Key 轮换；
- 模型名映射、请求参数覆盖及供应商差异适配。

但是否支持某一家具体供应商，仍取决于该 Channel 适配器和供应商实际接口，不能仅凭“OpenAI 兼容”宣传认定。

### 2. Codex CLI 所需的 OpenAI Responses 路由存在

固定版本明确注册了 `POST /v1/responses`、`POST /v1/responses/compact` 和 Codex 使用的 `POST /v1/alpha/search`，并走 Token 鉴权、模型级限流、Channel 分发与统一 Relay。[`router/relay-router.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/router/relay-router.go)

Responses 处理器会解析 Responses 请求、做模型映射、调用 Channel 适配器、处理响应并结算用量。[`relay/responses_handler.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/relay/responses_handler.go)

因此可以确认**存在 Responses API 实现**；不能直接确认“Codex CLI 全功能兼容”。官方 README 同时将部分 OpenAI Compatible 与 Responses 之间的格式互转标为仍在开发，说明跨协议转换不能视为无损。[README 的 API format/format conversion 说明](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/README.en.md)

### 3. Claude Code 所需的 Anthropic Messages 路由存在

固定版本注册了 `POST /v1/messages`，并交给 Claude 专用处理器；该处理器识别 SSE `text/event-stream`，支持请求转换、系统提示处理、上游调用、流式/非流式响应处理与用量结算。[`router/relay-router.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/router/relay-router.go)；[`relay/claude_handler.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/relay/claude_handler.go)

因此可以确认**存在 Anthropic Messages 和 SSE 处理路径**；Claude Code 的全部 tool use/result、thinking、prompt cache、长会话和取消语义仍需实测。

### 4. Token、额度和模型限制：可做第二道保护

New API Token 数据模型包含：

- 启用状态和到期时间；
- 剩余额度、已用额度和无限额度开关；
- 模型白名单；
- IP 白名单；
- 分组和跨组重试设置。

Token 校验会拒绝被禁用、过期或额度耗尽的 Token。[`model/token.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/model/token.go)

Relay 流程先估算请求成本并预扣额度，失败时退款，成功后按实际 usage 结算；额度服务同时处理用户额度和 Token 额度。[`controller/relay.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/controller/relay.go)；[`service/quota.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/service/quota.go)

这适合用作课程监管网关之外的**课程级或服务级预算保险**。学生级额度、访问时段和违规暂停仍应以课程网关为权威，避免课程身份体系与 New API 内部用户体系重复。课程模型 API 总预算为 10,000 美元；Cursor 席位费另算。具体周释放和默认/高级模型池比例保持可配置，不在 New API 或网关代码中硬编码。

### 5. 管理接口存在，但不是已经确认的机器管理契约

源码注册了用户、Token、Channel、日志和系统任务的管理接口，例如 Token 的创建、更新、删除、用量查询以及 Channel 的管理。[`router/api-router.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/router/api-router.go)；[`router/channel-router.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/router/channel-router.go)

不过这些接口主要使用 New API 自身的 User/Admin/Root 鉴权。其面板鉴权文档描述的是 15 分钟 JWT Access Token、HttpOnly Refresh Cookie 和服务端 Session，而不是专门面向外部自动化的 OAuth client credentials 或独立管理 API Token。[`docs/authentication.md`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/docs/authentication.md)

因此：

- 首版可由管理员在 New API 中人工配置少量 Channel 和课程服务 Token；
- 不应让课程后端模拟浏览器登录或保存 Root 的 Refresh Cookie；
- 若要自动建 Channel、轮换上游 Key 或改配额，需要额外评审机器认证、接口稳定性和最小权限。

### 6. 当前日志偏用量元数据，不是对话历史系统

消费日志模型记录用户、Token、模型、输入/输出 Token 数、额度、耗时、是否流式、Channel、IP（按设置）、请求 ID 和附加 JSON。固定结构中没有专门的完整 prompt/response 字段。[`model/log.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/model/log.go)

这与监管数据最小化方向基本兼容，但仍需检查：

- Debug 日志、错误日志和供应商错误是否意外写入提示词、命中词或项目内容；
- `Other` 字段和各适配器是否记录额外正文；
- 日志清理是否覆盖数据库、文件日志、ClickHouse、备份和对象存储。

官方 Compose 只为 ClickHouse 提供可选 TTL，默认 `0` 表示不自动删除；同时源码提供由 Root 发起的日志清理任务。因此不能把默认安装视为已经满足课程留存期限。[`docker-compose.yml`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/docker-compose.yml)；[`router/api-router.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/router/api-router.go)

### 7. 可容器化和扩展到多节点，但没有 100 人课堂容量承诺

官方提供 Docker Compose，并支持 PostgreSQL/MySQL、Redis、独立日志数据库和健康检查。[`docker-compose.yml`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/docker-compose.yml)

官方文档也描述了多节点共用数据库/Redis时的会话撤销和限流语义。[README 多机部署说明](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/README.en.md)；[`docs/authentication.md`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/docs/authentication.md)

但仓库没有对“80–100 人课堂、多少并发流、什么硬件”的官方容量保证或本场景压测结果。是否能承载课程必须由 PoC 压测决定。

## 为什么不能直接把现有敏感词功能当作监管层

New API 的 Relay 在请求解析后、额度预扣前，可以把请求组合文本交给敏感词检查。这一位置说明项目确实存在请求预检点。[`controller/relay.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/controller/relay.go)

但固定版本的检查实现只是：将文本转为小写后，用配置的词表进行 AC 多模式匹配；图片直接跳过。[`service/sensitive.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/service/sensitive.go)

它不等于课程已经确定的监管需求：

- 没有语境分类器，无法区分讨论法律、引用材料和实际违规意图；
- 没有“基础政策 + 课程活动上下文”的版本化政策；
- 没有按风险等级执行放行、阻断、暂停、复核；
- 没有已验证的响应侧流式检测和跨 chunk 命中处理；
- 没有针对工具调用参数、代码附件、工具结果的完整覆盖证明；
- 没有课程身份、访问时段、申诉和恢复闭环；
- 命中日志会输出具体命中词，需要额外防止敏感证据进入普通运行日志。

所以 New API 内置检查不能成为权威监管引擎。为防止两层规则不一致和命中词进入普通日志，已确认的首版基线是**关闭该功能**，所有课程策略只在监管网关的版本化 Policy Pack 中生效。

## 两种集成边界比较

| 比较项 | A：把监管逻辑写进 New API | B：监管网关独立，New API 只做聚合 |
|---|---|---|
| 初始链路 | 少一跳 | 多一跳 |
| 请求预检 | 可插在 `controller.Relay` 额度预扣前 | 在进入 New API 前完成，边界更清楚 |
| 响应流检查 | 需要修改多协议 adaptor/stream response 路径 | 由监管网关统一实现各入口协议的流解析 |
| 学校 SSO、花名册、访问时段 | 要侵入 New API 用户模型 | 保留在课程平台/监管域 |
| 课程政策与 New API 升级 | 强耦合，合并上游变更成本高 | 独立升级、独立回滚 |
| 故障隔离 | 聚合故障和监管故障混在一起 | 可区分政策故障、上游故障和 New API 故障 |
| 审计与数据最小化 | 要重构现有日志模型 | 可建立监管事件专用存储 |
| 开源许可证影响 | 修改并通过网络提供服务会直接触及 AGPL 义务 | New API 可尽量保持未修改，课程专有逻辑与其进程/代码隔离；具体边界仍需法务确认 |
| 长期维护 | 高 | 中 |
| 推荐 | 不推荐作为首版 | **推荐** |

独立网关不代表“完全不用 New API 的能力”。合理分工是：

- 监管网关拥有学生身份、学生额度、访问时段、课程政策、监管事件和暂停状态；
- New API 拥有供应商 Channel、上游 Key、协议适配、同模型路由重试和课程级成本核算；ModelServer 是普通 Channel；
- 两侧通过 `request_id` 对账，不交换完整对话历史；
- New API 只允许监管网关访问，不能直接暴露给学生或公网客户端；
- 学生凭证只能调用监管网关；New API Token 只存在于服务器端密钥系统。
- 监管网关使用同一个课程服务账号的 A/B 两枚内部 Token 做零停机轮换，不为每名学生创建 New API 用户或 Token；
- 学生暂停和吊销只发生在监管网关，不触发共享课程 Token 或供应商 Key 的逐生禁用。

## 许可证、维护与安全风险

### AGPL 与 NOTICE

项目采用 GNU AGPL v3。AGPL 第 13 条针对通过网络与修改版交互的用户规定了对应源码提供义务；是否构成修改版、组合作品或独立聚合需要由学院法务结合实际集成方式判断。[`LICENSE`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/LICENSE)

仓库的 `NOTICE` 还要求修改版保留指定归属文案、原项目链接、修改说明和第三方通知；Docker 镜像、二进制、前端包和 Electron 安装包也要保留通知。[`NOTICE`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/NOTICE)

因此推荐：

- 监管网关作为独立服务，通过 HTTP 调用尽量不修改的 New API；
- 固定版本并保留 LICENSE、NOTICE 和第三方通知；
- 若必须 fork，建立公开对应源码、修改标记、归属展示和上游合并流程；
- 正式上线前让学院法律审核人确认 AGPL 履行方式。

### 版本与安全维护

本次固定版本仍是 `release candidate`。项目安全政策只承诺 Latest 获得安全更新，旧版本不受支持，同时建议生产环境及时更新。[`.github/SECURITY.md`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/.github/SECURITY.md)

这形成一个现实矛盾：生产需要固定版本保证协议和监管可重复，但安全政策要求跟进最新版本。课程团队需要建立：

1. 固定镜像 digest；
2. 安全公告订阅与漏洞响应；
3. 升级前的 Codex/Claude 回归测试；
4. 数据库备份与回滚演练；
5. New API 管理面仅内网/VPN开放；
6. 上游 Key 的外部 KMS/Secret 管理与数据库加密方案。

源码中的 Channel 结构直接包含 `Key string`，本次检查没有确认应用层静态加密，因此应按“数据库泄露可能暴露上游 Key”设计防护，而不能假定 Key 已加密保存。[`model/channel.go`](https://github.com/QuantumNous/new-api/blob/0ab02020603d22e5613bc4cf46bfab06f8567769/model/channel.go)

## 不能直接承诺、必须实测的能力

以下内容即使源码中有相关路径，也不能在 PoC 前写进上线承诺：

- Codex CLI 当前版本的完整 Responses/SSE 事件兼容；
- Responses 的 function/tool calls、并行工具调用、reasoning、前序响应和 compact 行为；
- Claude Code 的 tool use/result、thinking、prompt cache、长会话和中断行为；
- 不同上游协议互转时工具调用和 usage 是否无损；
- 流式响应被学生中断后，取消是否可靠传到 New API 和最终供应商；
- 重试、取消、空 usage、供应商错误时额度是否始终准确退款/结算；
- 100 人规模和课堂高峰并发下的延迟、连接数、数据库锁和 Redis 限流；
- Token 禁用在 Redis/多节点环境中的生效延迟；
- 管理 API 是否有适合课程自动化的稳定机器认证；
- 所有日志、备份与供应商侧数据的实际保存范围和删除闭环；
- Cursor 当前虽然可以通过 OpenAI Key + Override OpenAI Base URL 指向公网课程网关，但 Ask/Chat/Agent/Edit 以及 Tab、Auto、Composer、子 Agent、Cloud Agent、CLI 的实际路由仍必须逐项验证；
- Cursor 请求先到 Cursor 后端，后端会接收课程网关凭证与最终提示词，相应合同和法律边界尚未确认。

## 建议的 PoC 测试矩阵

### A. Codex CLI / OpenAI Responses

| 测试 | 通过标准 |
|---|---|
| 非流式与 SSE | 官方 CLI 可完成真实代码任务，事件顺序和结束事件无解析错误 |
| tool/function call | 工具名、参数、call id、并行调用和结果回传完整 |
| reasoning / instructions | New API 转发后字段和行为符合选定上游契约 |
| `previous_response_id` 与 compact | 多轮任务可继续，compact 不丢失必要上下文 |
| 客户端中断 | 上游请求及时取消，不继续大量计费 |
| 错误与重试 | 401/403/429/5xx/超时不被错误改写，重试不重复扣费 |

### B. Claude Code / Anthropic Messages

| 测试 | 通过标准 |
|---|---|
| 非流式与 SSE | Claude Code 连续执行任务，无未知事件或卡死 |
| tool use/result | ID、参数和结果一一对应，跨多轮保持一致 |
| system、thinking、cache | 字段被支持或明确拒绝，不静默丢失 |
| 大请求和长流 | 在规定大小、超时和并发下稳定 |
| Ctrl-C/断网 | 请求取消并正确结算 |
| 上游错误 | 错误类型可定位，课堂侧可区分学生、监管和供应商故障 |

### C. 监管网关

| 测试 | 通过标准 |
|---|---|
| 请求覆盖 | user/system/history、代码、附件文本、tool result 均进入检查 |
| 出境前阻断 | 命中请求不会到达 New API 或供应商 |
| 流式输出检查 | 命中词跨 SSE chunk 仍能检测；未检查缓冲不先返回学生 |
| 工具调用检查 | 危险内容出现在 tool-call arguments 时也可中止 |
| 故障关闭 | 分类器、政策、审计或额度服务不可用时不绕过 |
| 身份与暂停 | SSO 身份、花名册、短期凭证和暂停状态不可串用 |
| 最小化日志 | 普通交互不保存正文；命中事件只留必要证据 |

### D. 额度与并发

使用至少 100 个模拟学生身份，逐步压到预计的课堂峰值并发；测试短请求、长 SSE、工具循环和取消混合流量。

必须验证：

- 网关学生额度不会因并发出现超扣或突破硬上限；
- New API 课程 Token 的额度可以作为第二道硬限制；
- 重试、退款和供应商 usage 缺失时有可解释的对账结果；
- New API、监管网关、供应商三侧 `request_id` 可关联；
- P95 首字延迟、完整响应延迟、错误率和资源利用率达到课程接受标准；
- 单节点故障和 Redis/数据库短暂异常不会产生未监管调用。

具体性能阈值应在部署规格确定后写入验收标准，当前不能凭源码给出数字。

### E. 安全与运维

- 学生网络无法直连 New API 管理面或 Relay；
- 学生容器、浏览器和项目文件中找不到 New API Token 或供应商 Key；
- 课程网关到 New API 使用单独的最小权限 Token，并限制来源 IP；
- New API Root/Admin 接口与 Relay 域名或网络入口隔离；
- 上游 Key 轮换、课程 Token 吊销和应急停服完成演练；
- 数据库快照、文件日志、ClickHouse 和备份按留存策略删除；
- 固定镜像经过 SCA、镜像扫描和配置基线检查。

### F. Cursor 有条件路径

Cursor 采用 `Cursor IDE → Cursor 后端 → 受限公网课程网关 → New API → 供应商`。配置每生唯一、每周轮换的课程网关凭证和 `course-*` wire model ID，绝不配置 New API Token。Ask、Chat、Agent、Edit 逐项验证；Tab、Auto、Composer、子 Agent、Cloud Agent 和 Cursor CLI 单独做旁路测试。技术验证通过只代表可列入条件支持，不能替代席位预算、合同和法律批准。

## 建议的实施边界

### 首版采用

- New API 原版固定版本部署；PoC 使用其受支持的共享持久数据库/Redis 形态，生产数据库与编排技术待学校基础设施事实明确后决定；
- 只配置经批准的供应商和模型；
- 课程监管网关为唯一 Relay 客户端；
- New API 预先人工配置同一课程服务账号的 A/B 两枚内部 Token；
- 学生级身份、额度、时段、暂停和监管全部留在课程网关；
- New API 额度作为 10,000 美元课程模型 API 总预算的第二道硬上限和供应商对账来源；
- 关闭 New API 内置敏感词和 Debug 请求体日志；
- 不跨模型 fallback；只在首字节前对同模型最多重试一次，流开始后不重试；境内与境外 Channel 组不互相故障切换；
- 首版只开放实测通过的 Codex CLI 和 Claude Code 协议子集。

### 首版不采用

- 不让学生直接登录 New API；
- 不把 New API Token 或上游 Key 下发到学生端；
- 不启用 New API 内置敏感词匹配；
- 不依赖 Root 登录会话自动配置生产系统；
- 不直接 fork 并大规模改写 Relay/Adaptor；
- 不笼统承诺 Cursor“所有功能受监管”；只开放逐项验证的功能；
- 不在未压测前承诺 100 人课堂容量。

## 最终判断

| 问题 | 判断 |
|---|---|
| New API 能否作为多供应商中转站？ | **能，值得做 PoC** |
| 能否减少供应商协议、路由和成本管理工作？ | **能** |
| 能否直接替代课程监管网关？ | **不能** |
| 是否建议把监管功能写入 New API？ | **首版不建议** |
| 是否能立即承诺支持 Codex CLI 和 Claude Code？ | **不能，必须完成真实 CLI 契约测试** |
| 是否能立即承诺支持 80–100 人课堂？ | **不能，必须压测** |
| 是否存在许可证与维护成本？ | **存在，AGPL/NOTICE 和仅维护 Latest 都需正式纳管** |

建议的决策是：**批准“独立课程监管网关 → 自建 New API → 多家供应商”的技术 PoC；关闭 New API 自带内容检查；不批准直接上线。** PoC 必须达到 200 个上游推理流、400 个客户端连接和明确的安全/泄漏门槛。生产技术栈暂不冻结，真实学生上线仍受法律、学校 SSO、在线 IDE 隔离、GPU、数据保留和发布验收阻断。
