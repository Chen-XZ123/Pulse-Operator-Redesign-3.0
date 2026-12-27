# 首批 AI Coding 工具接入课程监管网关的兼容性研究

> 初次研究：2026-07-29
> 修订：2026-08-05
> 目标工具：Codex CLI、Claude Code、Cursor IDE
> 注意：客户端能力会变化，结论只适用于验收时固定的版本

## 结论

- **Codex CLI：首版正式支持候选。** 官方支持自定义 model provider 和 Base URL；网关必须完整支持 OpenAI Responses，而不是只做 Chat Completions 兼容。
- **Claude Code：首版正式支持候选。** 官方支持企业 LLM gateway、动态网关凭证、Anthropic Messages、SSE、tool use/result 与可选模型发现。
- **Cursor IDE：可以做有条件接入 PoC。** 当前客户端可在 OpenAI Key 设置中启用 **Override OpenAI Base URL**，把受支持请求指向公网课程网关。但请求先到 Cursor 后端，Cursor 后端会接收课程凭证并构建最终 prompt；且不同功能是否使用该路径必须逐项验证。技术 PoC 通过不等于可以全班使用，仍有席位预算、合同和法律门槛。

正式目标链路为：

```text
在线 IDE / Codex CLI / Claude Code
       → 课程监管网关内部入口 → New API → 供应商

Cursor IDE
       → Cursor 后端 → 课程监管网关受限公网入口 → New API → 供应商
```

三种工具配置的都只能是课程监管网关凭证，绝不能是 New API Token、ModelServer Key 或供应商 Key。

## 支持矩阵

| 能力 | Cursor IDE | Codex CLI | Claude Code |
|---|---|---|---|
| 自定义课程网关 | OpenAI Key + Override OpenAI Base URL；必须逐版本实测 | 支持自定义 provider / `base_url` | 支持 `ANTHROPIC_BASE_URL` |
| 凭证 | 每生 Cursor 周凭证；会发送到 Cursor 后端 | 15 分钟凭证，由命令式 helper 自动重取 | 15 分钟凭证，由 `apiKeyHelper` 或等价 helper 自动重取 |
| 主要协议 | OpenAI 兼容 Chat Completions 路径，具体行为实测 | OpenAI Responses | Anthropic Messages |
| 课程网关端点 | `/v1/models`、`/v1/chat/completions` | `/v1/responses`、`/v1/responses/compact`、`/v1/alpha/search` | `/v1/messages`、`/v1/messages/count_tokens`、可选 `/v1/models` |
| 流式 | 经 Cursor 后端后的实际 SSE/事件需抓包确认 | Responses SSE | Messages SSE，必须增量转发 |
| Tools | Agent/Edit 等逐项检查实际线协议 | Responses item/event、function tools | tools、tool use/result、beta 字段 |
| 模型 ID | 自定义 wire ID 用 `course-*`；UI 可显示真实名 | 固定课程 model/provider 或受控目录 | `availableModels`/gateway model discovery |
| 旁路风险 | 高：Tab、Auto、Composer、子 Agent、Cloud Agent、CLI 均需单测 | 模型推理可控；Web search、MCP、更新、遥测另列 | 模型推理可控；WebFetch、MCP、更新、可选遥测另列 |
| 首版结论 | 条件试验，功能级白名单 | 完整黑盒验收后正式支持 | 完整黑盒验收后正式支持 |

## Cursor：能接，但不能把整个产品笼统写成“已监管”

### 已确认能力

Cursor 当前可以在 OpenAI API Key 配置中设置 Override OpenAI Base URL。因此“普通 Cursor 完全不能配置自定义 Base URL”的旧结论已经失效。课程可以把 Base URL 指向受限公网课程网关，并填写该学生唯一的课程网关周凭证。

Cursor 官方 BYOK 说明同时明确：Key 会随请求发往 Cursor 后端，由 Cursor 服务完成最终 prompt 构建；Tab completion 不使用用户自带 Key。[Cursor: Bring your own API key](https://cursor.com/help/models-and-usage/api-keys)

因此正确的数据路径不是 Cursor 直连网关，而是：

```text
Cursor IDE → Cursor 后端 → 公网课程网关 → New API → 供应商
```

这带来三项直接约束：

1. 学生告知和法律评估必须把 Cursor 后端列入凭证与最终提示词的处理链；
2. Cursor 使用每生唯一、每周轮换且只允许公网入口的凭证，不能使用 15 分钟在线 IDE 凭证，更不能填写 New API Token；
3. 课程网关只接受 `course-*` wire model ID 和已验证协议，避免 Cursor 将真实/内置模型名走原生路由。

### 必须逐项验证的功能

至少对 Ask、Chat、Agent、Edit 分别测试：Base URL、请求体、文件上下文、tool loop、流式响应、错误、取消、模型选择和 request ID。只有有证据进入课程网关的功能才列入支持清单。

以下功能不能继承 Ask/Chat 的结论，必须单独抓包和旁路测试：

- Tab；
- Auto；
- Composer；
- 子 Agent；
- Cloud Agent；
- Cursor CLI。

Cursor 网络文档还说明客户端依赖多组 Cursor 服务，并使用自己的流式链路；证书固定意味着 TLS 中间人不是可靠的产品集成方法。[Cursor: Network Configuration](https://cursor.com/docs/enterprise/network-configuration)

Hooks 可以作为补充 DLP/提示检查，但不等于模型网关，也不能单独证明流式输出在到达学生前受控。[Cursor: Hooks](https://cursor.com/docs/hooks)；[Cursor: LLM Safety and Controls](https://cursor.com/docs/enterprise/llm-safety-and-controls)

### 准入结论

Cursor 技术 PoC 通过后可列为“功能级有条件支持”，不应写“Cursor 所有流量均受监管”。全班开启还要求：

- 独立计算并批准 Cursor 席位费用；该费用不进入 10,000 美元模型 API 预算；
- 审查 Cursor 合同、凭证处理、最终提示词处理、地域、留存和子处理者；
- 把不走网关的功能禁用或明确标为使用 Cursor 自有路径、不消耗课程模型额度；
- 每次 Cursor 更新重跑完整矩阵。

## Codex CLI：正式支持候选

OpenAI 官方配置允许自定义 `[model_providers.<id>]`、`base_url`、环境 Header 和命令式 Bearer 认证 helper，适合在线 IDE 在启动时获取 15 分钟课程凭证。[OpenAI Codex: Advanced Configuration](https://developers.openai.com/codex/config-advanced)

Codex 自定义 provider 当前使用 Responses wire API；不能用 Chat Completions 冒充完整兼容。[OpenAI Codex: Configuration Reference](https://developers.openai.com/codex/config-reference)；[Codex model-provider-info](https://github.com/openai/codex/blob/main/codex-rs/model-provider-info/src/lib.rs)；[Deprecating chat/completions support](https://github.com/openai/codex/discussions/7782)

课程网关必须实现并黑盒验证：

- `POST /v1/responses` 的非流式/SSE 事件；
- function tools、并行调用、call ID、arguments 和 results；
- reasoning/instructions 与未知字段；
- `POST /v1/responses/compact` 的多轮语义；
- `POST /v1/alpha/search` 的开启/关闭；
- Ctrl-C/断网取消、401 重新取证、429/5xx/超时和重试；
- 首字节前最多一次同模型重试，流开始后不重试；
- usage、退款和请求 ID 对账。

Codex 可能还有更新、Web search、MCP 和匿名健康/使用指标等非模型推理网络流量。它们要单独列出和控制，不能把“课程模型推理经过网关”写成“Codex 只连接课程网关”。[OpenAI Codex: Environment variables](https://developers.openai.com/codex/environment-variables)

## Claude Code：正式支持候选

Anthropic 官方企业网关文档描述的目标正是：provider key 留在服务器端，开发者只持有可归因、限额、单独吊销的 gateway credential。`ANTHROPIC_BASE_URL` 指向课程网关；`ANTHROPIC_AUTH_TOKEN`、`ANTHROPIC_API_KEY` 或 `apiKeyHelper` 提供课程凭证。[Anthropic: Other LLM gateways](https://code.claude.com/docs/en/llm-gateway)；[Connect Claude Code to an LLM gateway](https://code.claude.com/docs/en/llm-gateway-connect)

课程网关必须实现并黑盒验证：

- `POST /v1/messages` 的非流式与 SSE；
- `POST /v1/messages/count_tokens`；
- `anthropic-version`、`anthropic-beta`、system、tools、tool use/result、thinking 和 cache；
- 可选 `GET /v1/models` 与课程模型限制；
- 大请求、长会话、长流、Ctrl-C、断网和上游错误；
- SSE 增量转发，不能等完整响应后一次性返回。

官方协议与模型配置参考：[Gateway protocol reference](https://code.claude.com/docs/en/llm-gateway-protocol)；[Model configuration](https://code.claude.com/docs/en/model-config)。

Claude Code 也可能直连 fast-mode 检查、WebFetch 域名安全检查、更新/文档和可选遥测。官方提供禁用部分非必要流量的设置；仍要把这些流量与课程模型推理分开说明。[Anthropic: Enterprise network configuration](https://code.claude.com/docs/en/network-config)；[Claude Code settings](https://code.claude.com/docs/en/settings)

## 在线 IDE 的共同部署要求

课程倾向在现有在线编程平台内运行官方 Codex CLI 和 Claude Code，不自研统一 Agent UI。该路线有一个硬门槛：每名学生必须使用独立容器或等价强隔离。

必须证明：

- 学生之间不能读取文件、进程、终端、环境变量、`/proc`、认证缓存和工作区；
- 学生不能访问宿主机、Docker socket、服务网络、New API 或 Secret 管理路径；
- 项目工作区可以持久化，但 15 分钟课程凭证只进入目标进程内存，不进入持久卷、基础镜像或项目文件；
- 官方 CLI、课程配置、MCP 白名单和依赖按每次开课固定版本；
- 每生 CPU、内存、磁盘、进程和 agent 并发有硬限制；
- 100 名学生同时使用的容量已经压测。

在隔离事实未确认前，在线 IDE 只是一条有条件路线，不是生产已具备能力。

## 统一验收和支持口径

每个工具/功能只有同时满足以下条件才列为“课程支持”：

1. 使用学生课程网关凭证，不能直连 New API 或供应商；
2. 所有产生课程模型费用的请求都能关联 `course_id`、`student_id`、tool/version、model、Policy Pack 和结算；
3. system/history/file/tool result、流输出和 tool arguments 都被检查；
4. 阻断能取消上游并不泄露未检查缓冲；
5. 客户端重试、取消、错误和升级行为通过黑盒测试；
6. 非推理流量和不受支持功能被明确列出，不用“所有流量”概括；
7. 固定版本通过后才开放，升级重跑矩阵。

最终首版顺序是：Codex CLI 和 Claude Code完成 PoC 后作为正式支持；Cursor 以功能级 feature flag 迟后开放。第一周先开 Codex、Claude 和默认模型，高级模型与 Cursor 在运行稳定且各自门槛满足后再开。
