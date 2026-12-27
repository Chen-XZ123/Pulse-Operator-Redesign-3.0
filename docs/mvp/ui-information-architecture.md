# Classroom Tool UI 信息架构

> 状态：视觉系统已冻结；2026-08-25 首课互动增补复用现有三端设计系统

## 1. 页面树

```text
Operator Web（Admin / Teacher 共用）
├─ 登录 / Course 列表
├─ Course / Roster
├─ Class Session 列表
├─ Class Session 控制台
│  ├─ 动态 QR / 短链接 / 访问码 / Check-In
│  ├─ Exit Pulse 配置与启动
│  ├─ Survey 模板库与 Live Question / Learning Signal
│  ├─ Speed Networking 与 Digital Hand Raise
│  ├─ 当前状态、Timer、提交数量和结果
│  └─ 课堂大屏预览
└─ 已完成课堂
   ├─ 签到汇总 / Attendance Correction
   ├─ Exit Pulse Frozen Result / 导出
   └─ 删除

Student Web
├─ 动态入口 / WeCom 登录
├─ 确认签到 / 签到成功
├─ active 等待页
├─ Live Question / Learning Signal
├─ Speed Networking 伙伴确认
├─ Digital Hand Raise
├─ Exit Pulse Lobby / 告知
├─ Exit Pulse 作答 / 提交确认
└─ locked / completed 状态

Classroom Display
├─ Check-In：动态 QR、访问提示、已签到人数
├─ Active：等待 Exit Pulse
├─ Live Interaction：无姓名聚合
└─ Exit Pulse：Timer、获准聚合或审核后公开结果
```

不建设独立 Admin 控制台、完整通用 Activity Catalog、完整 Social Feed、Assignment、Sandbox、项目组或学生课堂历史页面。只增加 ADR-0022 授权的首课互动入口。

## 2. Operator Web

### 2.1 Class Session 控制台

固定优先级：

1. Class Session 状态、服务端时间和连接状态；
2. 当前唯一合法主操作；
3. Check-In 或 Exit Pulse 的人数/提交数量；
4. 动态 QR、短链接、访问码和大屏入口；
5. 结果、导出、纠正和删除。

动态 QR 旁明确显示“每 10 秒更新”；学生扫码后仍须在本人设备确认签到。Operator 只看到聚合入场/签到状态，不提供逐名代签到。

### 2.2 Exit Pulse 配置

- 问题列表支持单选、多选、量表、排序和自由文本；
- 每题配置必答/选答与选项；
- 设置 opens/closes、Identified/Pseudonymous/Anonymous、教师私有/班级汇总/审核后公开；
- 启动确认页逐项展示即将冻结的配置快照；
- Open 后不允许编辑当前 Instance 的问题、模式或可见性。

### 2.3 运行和结果

- Timer 只显示服务端截止时间；唯一时间操作是 `+1 分钟`；
- 不显示暂停、继续、重置、提前结束、自定义或 `+3/+5/+10`；
- 结果区始终区分 open 数量、locked 待审核、已发布和 closed；
- Anonymous 结果页不提供学生筛选、姓名列、单人历史或来源查询；
- 完成课堂在 Exit Pulse 仍 locked 时禁用并解释原因。

### 2.4 首课互动

- Survey 模板列表按 Course 展示标题、题数、更新时间和“使用/编辑/复制”；编辑器逐题添加，题型可重复；
- 正常课堂只显示自动签到关闭时点，不显示教师手动结束签到主按钮；
- Speed Networking 显示参与、待确认和已确认数量，不显示排行榜；
- Live Question 与 Learning Signal 使用同一 Survey 编辑语言，但与唯一 Exit Pulse 明确区分；
- Hand Raise 使用独立队列，教师可 acknowledge、serve、clear；不得混入问卷结果或 Attendance。

## 3. Student Web

### 3.1 入口与签到

- QR 过期提示重新扫描当前大屏；OAuth 跨桶且已兑换成功时不要求重扫；
- OAuth 成功只显示已登录状态，不显示已签到；
- “确认签到”是唯一主操作；pending 显示“正在确认签到”；
- 服务端成功后显示“已签到/已记录迟到签到”、记录时间和“进入课堂”；
- 无资格、入口关闭、重复请求和网络未知状态使用明确事实与安全下一步。

### 3.2 Exit Pulse

- Lobby 首先显示参与模式、谁能查看什么、提交/修改规则和截止；
- 页面一次聚焦当前问卷，移动端使用自然纵向表单，不缩小桌面配置界面；
- 必答缺失使用字段级错误和顶部摘要；
- Identified/Pseudonymous 提交 pending/unknown 时锁定新提交入口，保留本地输入并查询同一 Attempt；
- Anonymous pending/unknown 使用已保存 opaque receipt 查询，或用当前浏览器的完整重放元组（同一 capability、`content_attempt_id` 和相同内容）取回原 receipt；不得按登录账号恢复，两种材料均不可用时明确显示“无法确认”；
- locked 后不允许新增或修改。Identified/Pseudonymous 显示服务器确认的本人状态；Anonymous 只显示当前浏览器持有回执对应的提交状态和获准结果，不暗示存在身份关联。

### 3.3 首课互动

- 教师推进后页面自动显示当前 Activity，不要求 Student 手工刷新；
- Speed Networking 只提供本人确认码、伙伴码输入和本人 pending/confirmed 状态；不提供全班花名册浏览；
- Live Question/Learning Signal 一次聚焦当前题目，沿用 Survey pending/confirmed/unknown/rejected；
- Hand Raise 明确告知姓名仅对本 Course Operator 可见；学生可举手和撤回，但不能查看他人队列。

## 4. Classroom Display

| 状态                        | 允许展示                                                               |
| --------------------------- | ---------------------------------------------------------------------- |
| Check-In                    | 每 10 秒更新的 QR、短链接/访问提示、已签到人数；不显示花名册           |
| Active                      | 课堂标题、等待提示、服务器连接状态                                     |
| Speed Networking            | 参与、待确认、已确认 Connection 等聚合；无姓名、连接边、个人次数或排名 |
| Live Poll / Learning Signal | 当前题目标题、提交数量和获准聚合；无个人 Response                      |
| Hand Raise                  | 默认不展示个人举手；只可展示教师明确批准的无身份总数                   |
| Exit Pulse Lobby/Open       | 标题、Timer、已提交数量和明确获准的班级聚合                            |
| Exit Pulse Locked           | 作答已截止；结果待审核或已发布状态                                     |
| Completed                   | 课堂已完成，不显示学生历史内容                                         |

DisplayGrant 撤销后立即停止读取。大屏不继承 Operator Session，不显示姓名、学号、单人 Response、匿名来源或管理操作。

## 5. 通用状态组件

所有写操作使用相同状态语言：

- `idle`：允许开始；
- `pending`：请求已发出，不允许重复业务动作；
- `confirmed`：显示服务器事实；仅在该业务允许时显示时间，Anonymous 不显示逐条精确提交时间；
- `unknown`：Identified/Pseudonymous 查询同一次 Attempt；Anonymous 重放当前浏览器持有的同一内容 Attempt；两者都不创建新的业务提交；
- `rejected`：说明稳定原因和一个安全下一步。

SSE 只触发权威快照重读，不抢焦点或把通知本身显示成业务成功。

## 6. 冻结视觉与旧稿映射

冻结色彩、字体、Design Token、三端密度、断点、44px 触控、焦点样式、状态层级和 120–200ms 一次性动效。旧视觉稿的内容状态如下：

- Teacher Activity Open：只保留结构；实现时改成 Exit Pulse、单一 `+1 分钟`，移除 Catalog 七项、Digital Hand Raise 和提前结束；
- Student Speed Networking：backlog 参考，不进入当前 handoff；
- Classroom Display Lobby：保留构图并改为动态签到 QR/Exit Pulse；
- Assignment 与 workspace_changed：backlog 参考；
- Student response unknown/locked：保留状态层级，替换为 Survey Response 语义。

真实 React 实现仍须完成 axe/Lighthouse、键盘、读屏器、200% 缩放、forced colors、reduced motion 和真机测试；设计原型证据不能替代产品证据。
