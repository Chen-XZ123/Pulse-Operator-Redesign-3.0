# Classroom Tool MVP 测试与验收

> 状态：2026-08-25 首课互动增补测试基线；运行证据由独立应用仓库产生

## 1. Gate

### G0：文档入口

- ADR-0021、产品 Brief、Slice、Gate 和追踪矩阵一致；
- 当前工作基线完成格式、链接、冲突词和无上下文读者检查；
- G0 只证明文档可用于建仓，不代表工程骨架、迁移、生成客户端或 CI 已可运行；这些属于 CT-S00 退出证据。

2026-08-14 当前工作树已通过上述 G0 内容检查；新提交/注释标签尚未创建，因此该结论不是可由 Git 标签重放的正式发布基线。

### G1：功能闭环

依赖 CT-S04、CT-S05、CT-S07、CT-S15、CT-S16：

```text
动态 QR → OAuth → 显式 Check-In → 学生成功回执
→ 可配置 Exit Pulse → 提交/恢复/截止/+1
→ 结果/审核后公开 → closed → completed/revision 1
→ 导出 → 功能删除
```

G1 使用合成身份和合成内容，不要求正式学校批准或备份 SLA。

### G2 / G3

当前不适用。G2 保留给未来 Activity，G3 保留给 Assignment。不得以空 Gate 计入进度。

### G4：真实试点准入申请就绪

正式 WeCom、动态 QR、三种参与模式治理、Anonymous 隔离、删除/备份/恢复、200 人容量、20–30 真机、可访问性、OTel/告警、运行手册和第二操作员证据全部可追踪。

## 2. 身份、权限与签到

- Admin/Teacher 共用权限集合但不能跨 Course；Student 无 Operator 能力；
- 前端模式标签、请求字段和 Cookie 不能自我提权；
- OAuth callback 不写 Attendance；页面加载/链接预加载不签到；
- Check-In 成功才显示 present/late 和服务端时间；
- ClassSession 进入 `active` 前成功 Check-In 记 `present`；进入 `active` 后仅在迟到入口仍开放时成功 Check-In 记 `late`，该分界不接受客户端时间或事后修改；
- 重复/并发 Check-In 零重复；资格失效、入口关闭和迟到返回稳定事实；
- Attendance Correction 追加事实，不冒充学生。

## 3. 动态 QR

- QR 表示每 10 秒变化；签名篡改、跨 Session 和过期拒绝；
- 仅当前桶及前两个 10 秒桶可兑换；更早或未来桶拒绝，覆盖实际 20–30 秒年龄；
- 在窗口内兑换后签发最长 5 分钟、绑定 ClassSession 与浏览器流程 nonce 的 JoinFlowHandle，OAuth/Check-In 跨桶仍可完成；
- 已签到恢复不依赖旧 QR；
- 200 人集中在同一轮换边界扫码不产生尖峰错误或数据库每桶写放大；
- 手工访问码回退可撤销并通过键盘/读屏使用。

## 4. Survey Core

每种题型覆盖有效、边界、错误和恶意输入：

- single choice：只能选择快照内一个 option；
- multiple choice：唯一集合、min/max 选择数；
- scale：整数/步长/上下界；
- ranking：项目不缺失、不重复、顺序完整；
- free text：Unicode、长度、危险表格公式和显示转义。

Open 后修改 Definition 不改变 Instance；参与模式、结果可见性和截止不可静默改变。

每个 ClassSession 最多一个 ExitPulseInstance；重复 create 在同一幂等键下返回同一实例，不同请求命中唯一约束并返回稳定冲突。G1 必须演示该实例；产品仍允许教师未创建 Exit Pulse 时直接完成课堂。

## 5. 三种参与模式

### Identified

- Response 可由获准 Operator 按用途关联学生；
- 大屏和默认聚合不显示姓名；跨 Course/未授权查询拒绝。

### Pseudonymous

- 同伴只见 Display Name；Operator 映射受权限控制；
- 导出/大屏/日志不意外泄露真实身份。

### Anonymous

- Response、Attempt、Outbox、BullMQ、日志、trace、导出无 Account/RosterMember 或可逆连接键；
- Eligibility Domain 只见认证主体与盲化请求，Anonymous Content Domain 只见解盲 capability/nullifier、内容 Attempt 和 Response；两域无共享 token、Attempt、request/trace ID 或精确时间；
- 标准盲签测试向量和配对攻击测试证明签发侧不能把 blind request 与已消费 capability 配对；普通 opaque token 方案必须被拒绝；
- 资格签发证明一人一次；签发/内容响应丢失、并发、多标签页、进程崩溃和 Redis/BullMQ 清空后仍最多一个 Response，并能用原本地材料取回原 receipt；
- Anonymous 内容入口拒绝 Cookie、Authorization、身份 header 和上游 trace；Nginx/API/OTel/错误平台样本无 IP、User-Agent、body、capability、nullifier、Attempt、receipt 或逐条精确时间；
- Anonymous 配置拒绝 Open 期间改答；分别验证 receipt 查询、完整元组重放，以及 receipt 不在且重放元组不完整时无按身份恢复、补发或教师逐名修复路径；
- 按 Account、姓名、课程成员列表反查 Anonymous Response 必须不可能；
- 跨课堂和 Anonymous 身份泄露为零容忍。

## 6. Timer 与截止

- 不存在暂停、继续、重置、提前结束、自定义、`+3/+5/+10` 端点或 UI；
- 单次 `+1 分钟` 正确更新版本和 `closes_at`；
- 同一幂等键重试只增加一次，两次明确点击增加两次；
- 多 Operator 并发按 expected_version 串行化并明确冲突；
- 截止前完整接收成功、截止后拒绝；worker 延迟不放宽截止；
- 浏览器时钟偏差、休眠、重连和 SSE 丢失后恢复 REST 权威时间。
- `locked` 只能由服务端在 `now >= closes_at` 时幂等落定；即使 worker 尚未落状态，Response Intake 也按 `closes_at` 拒绝迟到响应；
- `closed` 只能从 locked 在最终投影成功后进入，不能由 Operator 提前调用或绕过到期。

## 7. 提交可靠性

- confirmed 响应零丢失、零重复；
- HTTP 响应丢失后，Identified/Pseudonymous 查询同一 Attempt；Anonymous 以同一 capability、content Attempt 和内容重放取回原 receipt；
- unknown 页面无新提交按钮；
- PostgreSQL 成功/Outbox 未投递可恢复；Redis/BullMQ 清空可重建；
- Identified/Pseudonymous 的配置版本、截止、资格、幂等与业务写入在同一事务；Anonymous 的资格签发事务和无身份内容事务按 ADR-0003 分离，各自在所属数据域内原子提交，禁止跨域事务或连接表。

## 8. 结果、导出与删除

- 教师私有、班级汇总、审核后公开严格裁剪；
- 大屏只消费 DisplayGrant 投影，撤销后停止读取；
- complete 只接受唯一 Exit Pulse closed 或从未创建，并生成不可变 revision 1；
- completed 后获准 Attendance Correction 必须携带 expected_revision，追加事实并生成不可变 revision n+1；旧修订和原 Attendance 事实不可覆盖；
- 导出指定 revision，不覆盖旧对象，防公式注入，Anonymous 无隐藏身份列；
- 删除后入口、Response、投影、导出和授权在线立即失效；
- 从删除前/中/后备份恢复均重放 Journal，已删内容不重新可见。

## 9. 200 人容量验收

负载：200 Student + 1 Admin/Teacher + 1 Display。使用 k6、Locust 或等效工具覆盖集中扫码、签到、Survey 提交、断线重连、截止竞争、重复请求、课堂隔离和 Anonymous 边界。

最低门槛：

- 至少 99% Student 成功进入并签到；
- 非预期请求失败率低于 1%；
- 提交确认延迟 p95 低于 1.5 秒；
- Display 在 3 秒内更新；
- 已确认签到/提交零丢失、零重复；
- 跨课堂/Anonymous 身份泄露为零；
- 连续 90 分钟无状态漂移或资源耗尽。

另以目标教室 20–30 部真实手机测试企业微信、普通浏览器和校园 Wi-Fi，并单独确认校园网约 200 台终端承载能力。

## 10. 可访问性

- 全流程键盘可完成且焦点顺序/可见性正确；
- 屏幕阅读器可区分登录、签到 pending/confirmed、Survey 错误和 unknown；
- 200% 缩放无横向任务阻断；
- 44×44px 最小触控、WCAG AA 对比、状态不只靠颜色；
- Timer 不逐秒播报，SSE 不抢焦点；
- prefers-reduced-motion 与 forced colors 正常。

## 11. 延期功能防回归

构建、OpenAPI、迁移、导航和部署检查按 ADR-0022 精确放行 Speed Networking、Digital Hand Raise、Learning Difficulty Signal 和 Live Poll/Voting。Random Selection、Anonymous Questions、Answer Wall、Speed List、Assignment、Sandbox、Snapshot、Assignment Artifact 或 ProjectTeam 仍不得出现可用入口。当前 `ExportArtifact` 只服务 Survey 导出；历史文档/设计资产存在不算实现。

## 12. 首课互动增补验收

### 12.1 自动签到关闭与实时收敛

- `active` 前仍记 present；`active` 后 30 分钟内记 late；精确边界及之后拒绝；
- worker 延迟、浏览器休眠或 SSE 丢失不延长 PostgreSQL 权威关闭时点；
- 正常 Operator 页面无手动结束签到主操作；安全撤销不能改变既有 Attendance；
- 教师推进 ClassSession/Activity 后，Student 与 Display 在不手工刷新时通过 SSE invalidation → REST snapshot 收敛；重连后重新授权。

### 12.2 Survey 模板

- 0 题编辑态不能保存，1 题及以上可保存；题型可以重复；
- 问题和选项增删、复制、上下移动后顺序稳定，键盘可完成；
- 类型切换清理不适用字段；服务器校验仍为权威；
- 模板保存、重载、复制和并发版本冲突明确；
- 模板更新不改变已 Open、locked、closed 或 Frozen 的快照。

### 12.3 Speed Networking

- 确认码绑定 Course/ClassSession/发起学生并短期有效；跨课堂、篡改、过期和自连拒绝；
- 双端倒序、重复、并发及响应丢失最终形成一条 Connection；单端未确认不计完成；
- Student 只能读自己的状态；Operator/Display 按权限裁剪；Display 无姓名、边、个人次数和排名；
- 200 名合成学生集中确认无重复 Connection 或跨课堂泄露。

### 12.4 Live Poll、Learning Signal 与 Hand Raise

- 一堂课可依次运行多个 Live Poll，但同一时刻只有一个接收学生输入的 Activity；
- Live Poll 复用 Survey 题型/幂等/截止/投影，不受 Exit Pulse 唯一约束，也不阻断完成课堂；
- Learning Signal 默认三项只输出班级聚合；
- Hand Raise 重复点击不产生多个当前项，撤回和 acknowledge/serve/clear 权威；Student 无他人队列，Display 无个人事实；
- 三者不改变 Attendance、评分、画像或个人排名。

### 12.5 累计 Gate

- Goal 1–3 各运行 focused deterministic Gate 和一次 fresh scoped review；
- Goal 4 只运行一次累计 root verify 和一次完整 Compose smoke；
- 概率性基础设施失败先单独复现，不把单次无关波动自动归为产品缺陷；
- 最终报告明确不包含 Anonymous、正式 WeCom、G4、90 分钟 soak、真机校园网或学校准入。
