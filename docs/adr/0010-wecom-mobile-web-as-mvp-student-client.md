# ADR-0010：MVP 学生端采用企业微信内响应式 Web

> 状态：已接受；2026-08-14 修订认证与签到命令边界
> 日期：2026-08-09
> 决策人：产品负责人（学生端形态已确认；认证后显式签到为项目方一致性修订）

MVP 只建设一套响应式 Web 学生端。正式课堂优先在企业微信内打开，通过 WeCom OAuth 获取 `CorpID + UserID`；OAuth callback 只校验认证来源、解析 `IdentityBinding → Account` 并建立服务端会话，不消费 Join Ticket，不创建 `AttendanceRecord` 或 `SessionParticipant`。学生读取课堂和数据用途说明后，必须显式发送 Check-In 命令；该命令在一个事务中验证当前 Account、Course 的有效 RosterMember、共享 Join Ticket、入口和 Class Session 状态，并按 `ClassSession + RosterMember` 幂等写入 `present/late`。成功后进入 active waiting；若已有该学生有资格进入的 Activity，再由课堂状态投影路由到对应 Lobby。普通浏览器使用同一套 Web，只承担内部演练或异常回退。微信小程序和网页到小程序的跨端登录交接不进入 MVP。

## 2026-08-14 一致性修订

本 ADR 原先把“OAuth 成功、消费 Join Ticket、写入签到、进入 Lobby”描述为一个动作。该句自本次修订起失效：认证只证明登录主体，Join Ticket 是全班共享且可重复校验的入口凭证，签到必须是学生知情后的独立业务命令。所有认证来源继续收敛到同一个 Check-In 契约，不得因 WeCom、合成身份或正式异常回退而产生自动签到分支。

开发、自动化测试和内部演练使用预置合成 Account 与每身份独立 PIN，Account 预置指定 Course 的 CourseTeacher/RosterMember 成员资格；Account 本身不携带全局 Teacher/Student 角色，不提供角色选择器或名单自选身份，生产构建/配置不能启用该认证适配器。正式课堂异常回退如需通过普通浏览器使用，只接受学校另行批准的临时凭证，不复用内部演练 PIN。所有认证来源最终解析为同一 Account，再按当前 Course 成员资格授权；签到和后续业务不因认证来源分叉。

认证来源通过 IdentityBinding 关联 Account：一个 Account 可拥有多个绑定，但同一认证主体只能指向一个当前 Account。系统不依据姓名、学号或 Display Name 自动合并身份；内部演练 Account 与真实 WeCom Account 不自动合并，账号合并、拆分和人工改绑不进入 MVP。

合成身份由仅非生产可运行的版本化幂等种子命令生成，至少提供最小演练集和200人容量集两个 Profile；不建设内部账号管理页面，也不把身份管理能力加入普通教师端。PIN 由秘密输入或受控生成，不固化在种子源码中；明确重建只允许清理标记为合成的数据。

选择 Web 是为了复用教师端/大屏的技术栈、降低平台适配和发布成本，并加快课堂迭代。代价是正式使用依赖学校提供企业微信应用、可信域名、成员覆盖和权威花名册映射；若后续证据表明企业微信 Web 无法满足使用体验，再以独立决策评估小程序，而不是在 MVP 同时维护两个学生端。

## 2026-08-14 动态 QR 补充

ADR-0021 要求大屏 QR 每 10 秒更新。轮换只改变未签到入口的短期表示，不改变 Class Session、Account 或既有 SessionParticipant。服务端只接受当前及前两个 10 秒桶，形成实际 20–30 秒兑换年龄；更早和未来桶拒绝。窗口内兑换成功后签发最长 5 分钟、绑定 ClassSession 与浏览器流程 nonce 的 JoinFlowHandle，后续 OAuth 与显式 Check-In 不再依赖原 QR。Token 按签名时间桶计算，不要求每 10 秒写 PostgreSQL。active 前成功 Check-In 写 `present`，active 后只有迟到入口开放时才写 `late`；学生设备必须显示结果与服务端记录时间，已签到恢复不依赖旧 QR。
