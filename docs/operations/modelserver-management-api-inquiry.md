# ModelServer 管理与模型接口咨询

## 可直接发送的消息

你好，我们正在为学院的一门 Vibe Coding 课程设计受控 AI 模型网关，预计单班 80–100 名学生。学生不会成为 ModelServer 项目成员，也不会直接获得 ModelServer Key；学生只持有课程网关签发的受限凭证。课程网关之后部署自建 New API，由 New API 把 ModelServer 作为普通供应商 Channel 调用和管理。

我们希望确认 ModelServer 是否正式支持以下服务器端集成。我们在控制台中看到 Key 的创建、列表、撤销和删除操作会调用 `codeapi.cs.ac.cn/api/v1`，但不计划保存网页登录 JWT，也不希望依赖未经承诺的前端内部接口。

烦请协助确认：

1. `codeapi.cs.ac.cn/api/v1` 是否是允许第三方服务长期调用的正式、稳定 API？是否有 OpenAPI、Swagger、SDK 或其他接口文档？
2. 是否提供适合服务器的机器认证方式，例如项目级管理 Token、服务账号或 OAuth client credentials？权限能否限制在单个项目和 Key 管理范围？
3. 是否正式支持 API Key 的 Create、List、Revoke/Disable、Restore/Enable、Delete 和 Rotate？对应的请求结构、错误码、幂等规则、限流和版本兼容策略是什么？
4. Member Quota 和 Denied Models 是否有管理 API？Quota 的单位、周期、控制台中 5h/7d 指标含义、并发请求结算和达到上限后的拒绝行为是什么？同一 Member 下多把 Key 是否共享额度？
5. 是否提供按 Key/请求查询用量的 API？用量延迟、唯一 request ID、Token/成本口径和账单对账方式是什么？
6. 模型接口是否完整支持：
   - OpenAI Responses API 的 SSE、reasoning/function items、tool calls、usage 和客户端取消；
   - Anthropic Messages 的 SSE、tool use/result、`anthropic-version`/`anthropic-beta`、count_tokens 和客户端取消？
7. Key 被 revoke 后，对新请求和已经建立的流分别多久生效？是否会停止继续计费？
8. 对 80–100 人课堂，项目级 RPM、TPM、并发连接、超时、重试和 SLA 建议是多少？
9. Requests/Traces 是否保存提示词、代码、工具结果或模型响应正文？数据保存地域、期限、管理员权限、导出和删除规则是什么？

我们的目标架构是：课程网关管理所有学生身份、学生级额度、内容策略和暂停；自建 New API 管理供应商 Channel、成本和上游 Key；ModelServer 使用一个课程服务 Member 和少量仅保存在 New API 的 Key，Member Quota 作为供应商侧课程总预算保护。学生与 ModelServer Key 不一一映射。

如果方便，希望获得正式接口文档，或安排一次约 30 分钟的技术沟通。我们可以在隔离测试项目中进行低额度契约验证，并遵守贵方的测试和调用规则。谢谢。

## 收到回复后需要的材料

- 正式管理 API 文档和版本策略；
- 机器认证申请方式及最小权限范围；
- Responses 与 Messages 协议支持矩阵；
- Member Quota、用量和 Key 状态语义；
- 日志、留存、地域与数据处理说明；
- 课堂容量、限流和测试授权。

## 不应发送给对方或写入工单的内容

- 现有 API Key、网页登录 Bearer Token 或 Cookie；
- 完整项目成员信息；
- 学生个人信息；
- 未脱敏的请求、响应或真实课程代码。
