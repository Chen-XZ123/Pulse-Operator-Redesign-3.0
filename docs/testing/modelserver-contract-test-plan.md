# ModelServer 隔离契约测试方案

> 状态：待授权执行
> 目标：使用独立测试项目和可销毁 Key，验证把 ModelServer 作为 New API 普通 Channel 时依赖的协议、流式、工具、额度与禁用行为。
> 安全要求：真实 Key 只放入本地环境变量，不写入命令历史、截图、日志、仓库或对话。

## 1. 测试前置条件

- 独立的 ModelServer 测试项目或不会影响课堂的测试 Member；
- 一把专用、低额度、可立即销毁的测试 Key；
- 允许产生少量测试 Token；
- ModelServer 运营方确认自动化测试不违反服务规则；
- 测试完成后立即禁用或销毁 Key，并检查仓库及终端日志没有泄露凭证。

## 2. OpenAI Responses 契约

使用 Usage Guide 声明的 `https://code.ai.cs.ac.cn/v1`，验证：

1. 非流式 `POST /v1/responses` 的最小输入、输出和 usage；
2. SSE 流的事件顺序、结束事件、usage 和错误结构；
3. function tool 定义、强制 tool choice、tool call item 和后续 tool output；
4. reasoning item、文本 item 和多段内容是否保真；
5. 相同请求重试是否重复计费，是否支持客户端 request/idempotency 标识；
6. 客户端中止连接后，上游是否取消、何时停止计费；
7. 无效模型、无效 Key、额度耗尽、限流和服务故障的状态码。

## 3. Anthropic Messages 契约

使用 Usage Guide 声明的 `https://code.ai.cs.ac.cn`，验证：

1. `POST /v1/messages` 的最小非流式请求；
2. Messages SSE 事件顺序、content block 增量、usage 和结束原因；
3. `anthropic-version`、`anthropic-beta` 和错误 body 是否兼容；
4. tools、tool use、tool result 和多轮继续调用；
5. `/v1/messages/count_tokens` 是否存在；
6. 模型发现接口是否存在，模型白名单如何表现；
7. 中途断流、重试、限流、额度耗尽和禁用 Key 的错误语义。

## 4. Key 与 Member 控制

在测试 Member 下至少创建两把 Key，验证：

1. 两把 Key 是否共享同一 Member Quota；
2. Requests/Tokens/Last Used 的更新延迟与计量口径；
3. Denied Models 是否同时作用于 Member 下全部 Key；
4. 禁用一把 Key 是否只影响该 Key；
5. 禁用后新请求何时失败，已建立流是否继续；
6. Member Quota 达到边界时是否原子拒绝并给出稳定错误码；
7. 控制台操作背后是否存在受支持、可文档化的管理 API，而不是依赖私有前端接口。

## 5. New API 与监管网关适配验收

- `监管网关 → New API → ModelServer` 可以转发 Responses 与 Messages，不丢失 tool/reasoning 字段；
- 输出缓冲检测可以停止下游输出并取消上游请求；
- 每次请求能用根 request ID/attempt ID 与 New API、ModelServer usage 对账；
- 学生短期网关凭证无法直接调用 ModelServer；
- ModelServer Key 从未出现在学生进程、配置或日志；
- ModelServer Key 只存在于 New API 的受保护配置，不由监管网关或学生持有；
- 100 人课堂容量另用合成负载测试，禁止直接用真实学生内容压测。

## 6. 结果记录格式

每个用例记录：测试时间、客户端/协议版本、模型、请求类型、脱敏 request ID、状态码、事件序列、首 Token 延迟、完成延迟、usage、控制台统计延迟、是否通过及证据位置。任何响应正文只使用无个人信息的合成测试文本。
