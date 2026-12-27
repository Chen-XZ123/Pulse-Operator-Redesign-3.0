# ModelServer 接口契约证据记录

> 状态：验证中
> 日期：2026-07-29
> 证据范围：用户在本次讨论中提供的 ModelServer 控制台 Usage Guide 截图；尚未进行网络契约测试。

> 2026-08-05 架构修订：ModelServer 作为自建 New API 的普通 Channel；学生与 ModelServer Key 不一一映射，Key 由 New API 保管。本文的接口证据仍用于判断该 Channel 能否进入生产。

## 已确认的 Usage Guide 配置

### Claude Code

控制台指导使用：

```bash
export ANTHROPIC_BASE_URL=https://code.ai.cs.ac.cn
export ANTHROPIC_AUTH_TOKEN=<student-or-test-token>
claude
```

并要求在 `~/.claude.json` 设置：

```json
{
  "hasCompletedOnboarding": true
}
```

由此可确认：

- ModelServer 宣称可作为 Claude Code 自定义 Anthropic Base URL；
- 认证方式是 `ANTHROPIC_AUTH_TOKEN` Bearer token，而不是 `ANTHROPIC_API_KEY`；
- Usage Guide 没有展示具体 API 路径、SSE 事件、tool calls、beta headers、count_tokens、模型发现或取消语义。

### Codex CLI

控制台指导在 `~/.codex/config.toml` 配置：

```toml
model_provider = "modelserver"
model = "gpt-5.6-sol"

[model_providers.modelserver]
name = "modelserver"
base_url = "https://code.ai.cs.ac.cn/v1"
env_key = "OPENAI_API_KEY"
wire_api = "responses"

[features.multi_agent_v2]
tool_namespace = "agents"
```

并通过 `OPENAI_API_KEY` 认证后运行 `codex`。

由此可确认：

- ModelServer 明确声明支持 Codex CLI 当前要求的 OpenAI Responses wire API；
- 文档给出的 API 根路径为 `https://code.ai.cs.ac.cn/v1`；
- 示例模型为 `gpt-5.6-sol`；
- 示例包含 Codex multi-agent v2 的 `agents` tool namespace；
- Usage Guide 没有证明 Responses SSE 全事件、function/tool calls、reasoning items、重试幂等、中途取消或 usage 结算的完整契约。

## 当前架构含义

ModelServer 至少在产品层明确面向 Claude Code 与 Codex CLI，因此课程链路不必假设上游只能提供 Chat Completions。监管网关仍向客户端原生暴露 Anthropic Messages 和 OpenAI Responses；New API 负责选择 ModelServer 或其他 Channel。每个 Channel 的协议语义都必须实测，避免未经验证的跨协议转换。

学生正式接入时不能照抄 Usage Guide 将长期 ModelServer Key 写入环境变量。课程启动器应把客户端 Base URL 指向课程监管网关，并动态提供学生短期网关凭证；ModelServer Key 只由 New API 在服务端保管和使用。

## Key 与 Member 额度证据

用户提供的 Create API Key 和 Members 页面截图确认：

- Create API Key 弹窗只有 `Key Name`，没有额度、有效期、模型白名单或周期设置；
- Members 页面按成员展示 `Role`、`Quota`、`Usage`、`Denied Models` 和加入时间；
- 成员菜单包含 `Set Quota`、`Manage Denied Models` 和移除成员；
- 因此当前控制台可见的硬额度与禁止模型控制属于 Member，而不是单个 API Key；
- 学生如果不成为 ModelServer Member，就不能依靠 ModelServer 为每名学生执行独立额度；
- 多把由同一课程服务成员创建的 Key 可能共享该成员额度。截图不足以证明其具体结算方式，但不能再假设每把 Key 有独立硬上限。

### 创建 Key 的控制台接口响应

用户通过浏览器 Network 面板捕获了 Create API Key 的成功响应。脱敏后的结构为：

```json
{
  "data": {
    "id": "<key-id>",
    "project_id": "<project-id>",
    "created_by": "<member-id>",
    "key_suffix": "<suffix>",
    "name": "<name>",
    "status": "active",
    "created_at": "<timestamp>",
    "updated_at": "<timestamp>",
    "request_count": 0,
    "total_tokens": 0
  },
  "key": "<one-time-secret>"
}
```

控制台同时提示完整 Key 只能在创建后查看一次。由此可确认后端存在创建 Key 的可调用接口，并返回可用于存储映射的 Key ID、创建者、后缀、状态和初始用量。不过请求 URL、HTTP 方法、payload、认证机制、接口稳定性和官方支持状态仍待确认；在运营方确认前只能视为控制台内部接口，不能直接承诺生产自动化。

后续脱敏取证进一步确认：

- 控制面 API 位于独立主机 `https://codeapi.cs.ac.cn`；
- 创建路径形态为 `POST /api/v1/projects/{project_id}/keys`；
- 成功状态为 `201 Created`；
- 控制台以 Bearer access token 调用该接口；
- 响应暴露 `X-Ratelimit-Limit`、`X-Ratelimit-Used`、`X-Ratelimit-Reset` 与 `Retry-After` 等限流 Header；
- CORS 来源限制指向 ModelServer 控制台站点。

这些事实证明创建 Key 可以由 HTTP 调用实现，但控制台使用的是短期网页用户会话令牌。除非运营方提供服务账号、管理员 API token、OAuth client credentials 或其他正式机器身份，否则不应让生产网关保存或模拟网页登录 JWT。请求 payload 字段及官方稳定性仍待确认。

### Key 列表、状态更新和删除

后续脱敏取证确认同一控制面存在以下路径形态：

| 动作 | 方法与路径 | 成功状态 |
|---|---|---|
| 分页列出项目 Key | `GET /api/v1/projects/{project_id}/keys?per_page=100` | `200 OK` |
| 更新 Key 状态（控制台用于 revoke） | `PUT /api/v1/projects/{project_id}/keys/{key_id}` | `200 OK` |
| 删除 Key | `DELETE /api/v1/projects/{project_id}/keys/{key_id}` | `204 No Content` |

结合创建接口，可以确认控制台内部 REST API 技术上覆盖 Create、List、Revoke/Update 和 Delete 生命周期。仍未知 PUT payload 的正式 schema、是否有恢复动作、并发语义、审计事件、权限模型和机器认证方式。控制台请求使用短期网页登录 Bearer token，因此生产网关不能在没有运营方授权与稳定契约的情况下直接依赖这些内部接口。

### 修正后的建议

课程监管网关是学生级身份、模型白名单、硬额度、速率和暂停的权威执行点。ModelServer 使用一个课程服务 Member，并配置供应商侧课程总额度和禁止模型；New API 持有该 Member 下的一小组上游 Key，用于轮换和缩小泄露影响，不按学生一一映射。学生风险处置只暂停网关身份；只有上游 Key 本身泄露、异常或轮换时才禁用对应 ModelServer Key。

## 仍需确认

- Member quota 的计量单位、周期、5h/7d 用量含义、原子拒绝行为和 API；
- 同一 Member 下多把 Key 是否共享额度，单 Key 是否存在未显示的后台限制；
- 是否存在受支持的管理 API：Create/List/Get/Disable/Enable/Delete Key；
- 是否提供服务账号、长期管理 token、OAuth client credentials 或其他机器认证；
- Requests、Traces 和 Usage 的 API、字段、延迟、留存及导出能力；
- Anthropic Messages 的实际路径、headers、SSE、tool use/result 和错误语义；
- OpenAI Responses 的 SSE events、reasoning/function calls、取消和 usage 语义；
- 单 Key 禁用对新请求、已建立流和并发请求的生效时间；
- 项目级 RPM、TPM、并发限制和 SLA。
