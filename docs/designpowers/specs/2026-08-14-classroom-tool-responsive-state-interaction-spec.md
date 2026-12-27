# Classroom Tool 响应式、状态与交互规格

> **当前工程 handoff（2026-09-01 Scope）：** 本文件只覆盖动态 QR、显式 Check-In、每场至多一个可配置 Exit Pulse、完成/Frozen Result、Survey 导出和删除。参与模式为 `Identified / Pseudonymous / Anonymous`，结果可见性单独配置；运行中的唯一时间控制是可重复、请求幂等的 `+1 分钟`。
>
> **范围隔离：** 其他 Activity、Session Tool、Team/ProjectTeam、Networking、Assignment、Sandbox/Snapshot 与旧 Superdesign 功能内容均已延期。不得从历史截图或原型创建当前导航、Catalog、接口、Schema、占位页面或验收项。
>
> 日期：2026-08-14
> 状态：视觉语言已冻结；本文已按当前窄范围重写，正式 React 与真机证据尚未产生
> 产品权威：[`../../mvp/teacher-confirmed-scope-resolution-2026-08-14.md`](../../mvp/teacher-confirmed-scope-resolution-2026-08-14.md)、[`../../mvp/ui-information-architecture.md`](../../mvp/ui-information-architecture.md)、[`../../mvp/user-flows-and-state.md`](../../mvp/user-flows-and-state.md)

## 1. 权威边界

### 1.1 当前三端

| 表面 | 当前职责 | 明确不拥有 |
|---|---|---|
| Operator Web | Admin/Teacher 共用；管理 Course、Roster、Class Session、Check-In、Exit Pulse、获准结果、导出、纠正和删除 | 独立超级后台、匿名来源调查、未来功能控制台 |
| Student Web | 登录后显式 Check-In；等待、阅读参与告知、填写和提交 Exit Pulse | Operator 控制、课堂历史中心、未来功能入口 |
| Classroom Display | 通过 DisplayGrant 只读展示动态 QR、阶段、Timer、获准聚合和连接状态 | 用户角色、写操作、花名册、单人 Response、匿名来源 |

三端共享服务端状态语言，不共享布局密度。产品模式标签不能自我授权；所有能力仍由服务端 Course Membership 或 DisplayGrant 决定。

### 1.2 参与模式与结果可见性

参与模式在 Exit Pulse `open` 时冻结。界面必须同时、分别说明“谁能关联身份”和“结果向谁展示”。

| 模式 | 必须表达的身份边界 | 禁止暗示 |
|---|---|---|
| `Identified` | 系统和获准 Admin/Teacher 保留课程身份关联；默认不等于在大屏或同学面前公开姓名 | “选择后全班实名公开” |
| `Pseudonymous` | 系统和获准 Admin/Teacher 保留受控真实身份映射；同学在获准发布时只看到本次 Display Name | “老师也无法关联身份”或“匿名” |
| `Anonymous` | 资格盲签与内容提交分域；Response、Attempt、Outbox、日志、trace 和导出均不能从业务内容反查学生身份；一次提交后不可改答 | 姓名、学号、Display Name、RosterMember、精确加入/提交时间或“必要时可查” |

结果可见性为教师私有、班级汇总或审核后公开，默认教师私有。更改可见性不能改变参与模式的身份边界。

### 1.3 历史视觉源的使用状态

| 视觉源 | 允许复用 | 不允许复用 |
|---|---|---|
| Teacher Class Session Console `937189b3-c226-4557-a234-3c35992b83b7` | 网格、主次层级、状态组件和视觉 token | 多 Activity Catalog、旧 Timer、Session Tool 内容 |
| Classroom Display `20ecb6a3-7274-4900-814e-4e6202d9dd3e` | 16:9 构图、远距离字号和只读层级 | 静态签到入口或未获准个人内容 |
| Student Speed Networking `8ea11c8d-e942-46fb-a3af-96c2545d1575` | 仅作冻结视觉语言的历史证据 | 页面、字段、流程和功能 handoff |
| Student Assignment `6265c3da-a9bb-4263-91e8-8b48c53cd364` | 仅作冻结视觉语言的历史证据 | 页面、字段、流程和功能 handoff |
| 本地高风险状态原型 | pending/unknown/locked 的视觉层级 | 旧 Activity、旧 Timer 和延期功能内容 |

没有一张历史截图是当前功能的逐像素权威。当前实现必须以本规格和产品权威重组内容。

## 2. 冻结视觉与响应式基线

色彩、字体、间距、圆角、边界、组件语法、状态层级和动效以 [`../system/2026-08-14-classroom-tool-design-system.md`](../system/2026-08-14-classroom-tool-design-system.md) 及 token 文件为准。本轮不重新探索视觉方向。

### 2.1 内容驱动断点

| 名称 | 宽度 | 布局行为 |
|---|---:|---|
| `stack` | `0–639px` | 单列；主任务在前；次要区域后置 |
| `split` | `640–959px` | 单列为主，局部双列；学生内容最大宽度 640px |
| `console` | `960–1279px` | Operator 主区 8 列、辅助区 4 列 |
| `wide` | `≥1280px` | 12 列稳定网格，内容最大宽度 1440px |

- 最小支持宽度 320px。1280px 视口放大到 200% 时按等效 640px 重排，不产生关键路径水平滚动。
- 正文不低于 16px/24px；窄屏不缩小字号。Timer、人数、时间和修订号使用 tabular numerals。
- 支持 `env(safe-area-inset-*)`。触摸目标至少 `44×44px`，相邻目标至少间隔 8px；主操作高度 48px。
- DOM 顺序遵循 `stack` 的任务顺序；宽屏只用 CSS 重排，不复制交互 DOM。

### 2.2 Operator Web 重排

| 区域 | `stack` / 200% | `split` | `console` / `wide` |
|---|---|---|---|
| 课堂事实与连接 | 页面第一段；课堂名可换行 | 可两行 | 64px 顶栏 + 主区状态 |
| 唯一主操作 | 当前事实之后；必要时 sticky 且不遮挡内容 | 保持同一操作 | 当前主区底部 |
| Check-In / Exit Pulse | 单列；只展开当前阶段 | 计数和摘要可双列 | 主区 8 列 |
| QR / Display | 主任务之后，有文字标题 | 可双列 | 辅助区 4 列 |
| 完成 / 导出 / 删除 | 独立后置区域 | 与现场操作分开 | 辅助区底部隔离 |

Operator 小窗口仍可完成当前任务，但不能把桌面控制台等比缩成“手机后台”。不得显示未来功能卡片来填充空白。

### 2.3 Student Web 重排

- 320–639px 使用 16px 侧边距；640px 以上最大阅读宽度 640px，使用 24px 侧边距并居中。
- 入口顺序：课堂事实 → 登录事实 → 显式 Check-In → 服务端签到结果 → 下一步。
- Exit Pulse 顺序：参与模式 → 独立结果可见性 → 标题/Timer → 问题 → 提交事实 → 下一步。
- 主操作仅在内容超出视口时 sticky；软键盘打开后回到文档流，不遮挡输入、错误或提交事实。
- 横屏手机仍保持单任务单列，不并排两个主要决定。

### 2.4 Classroom Display 重排

- 主验收视口为 1280×720 和 1920×1080，并验证 1024×576。
- 安全边距为 `clamp(32px, 4vw, 64px)`；文字、QR 和访问提示不贴投影边缘。
- 信息最多三层：阶段/标题 → QR 或 Timer/核心事实 → 人数/文字摘要。
- 宽高比小于 1.5 时，访问提示移到主信息之后；不隐藏无障碍回退入口。
- 路由在任何宽度都只读；不得因窄窗口出现 Operator 导航或写操作。

## 3. 通用状态与命令反馈

### 3.1 权威状态词汇

| UI 状态 | 可见事实 | 写操作 | 焦点/播报 |
|---|---|---|---|
| `initial_loading` | 骨架保留主层级，不显示旧事实 | 禁止 | `aria-busy=true`，不移动焦点 |
| `fresh` | 已读取服务器快照及时间 | 按领域状态允许 | 首次可播报一次 |
| `pending` | 具体说明正在执行的命令 | 同一业务命令防重复 | `role=status` 一次 |
| `unknown` | 正在确认刚才的操作 | Identified/Pseudonymous 查询原 Attempt；Anonymous 用本地 capability、content Attempt 和相同内容重放 | 不给新业务主操作 |
| `confirmed` | 服务端事实和安全下一步；仅模式允许时显示精确时间，Anonymous 只显示 opaque receipt/版本确认 | 按新快照决定 | 温和播报一次 |
| `rejected` | 稳定原因和一个修正动作 | 只允许修正后的新命令 | 必要时聚焦错误摘要 |
| `reconnecting_stale` | 当前信息可能已过期 | 冻结新写入，继续确认已发请求 | 不抢当前焦点 |
| `forbidden/not_found` | 不显示受限或旧数据 | 禁止 | 聚焦页面标题，不泄露存在性 |

SSE 只触发 REST 权威快照重读。首次连接、重连、版本跳跃和轮询降级都不能按本地事件补演业务状态。

### 3.2 写命令反馈

1. 按下后 100ms 内给出 pressed 反馈，但不先显示成功。
2. pending 文案必须指向具体动作，如“正在确认签到”或“正在增加 1 分钟”。
3. 超时进入 unknown 后，不创建新 Attempt；Identified/Pseudonymous 使用原 Attempt ID/幂等键，Anonymous 使用同一 capability、content Attempt 和内容重放确认原 receipt。
4. 只有 confirmed 响应或随后读到同一权威事实时，才显示成功。
5. rejected 保留仍合法的输入，并说明“发生了什么 + 下一步”。

## 4. Operator 状态规格

### 4.1 Class Session 与 Check-In

| 领域事实 | 主呈现 | 当前主操作 | 禁止暗示 |
|---|---|---|---|
| `draft` | 课堂尚未开放；入口仅可内部检查 | 开放 Check-In | 已有学生签到 |
| `check_in_open` | 每 10 秒更新的 QR、访问码、已签到人数、连接状态 | 进入 `active` | 扫码或 OAuth 已签到；逐名代签到 |
| `active/no_exit_pulse` | 课堂进行中；迟到入口是否开放单独显示 | 配置 Exit Pulse | 多 Activity Catalog；必须逐名修复未签到学生 |
| `completed` | Frozen Result `revision n`、获准签到/结果和导出 | 默认无现场写入 | 可重开 Exit Pulse 或补录 Response |
| `deleting/deleted` | 在线访问已失效；备份清理状态按权限显示 | 查看清理状态或离开 | 提前声称备份已清理 |

产品允许未创建 Exit Pulse 时完成课堂，但该路径不算 G1 演示通过。完成与删除始终和现场主操作分区。

### 4.2 Exit Pulse

| 领域事实 | 主呈现 | 当前主操作 | 禁止内容 |
|---|---|---|---|
| `lobby` | 题目、选项、必答规则、参与模式、结果可见性和截止配置 | 打开 Exit Pulse | 其他 Activity 选择；把模式和可见性合成一个选项 |
| `open` | 冻结配置摘要、Timer、已提交数和获准实时结果 | `+1 分钟` | 暂停、继续、重置、提前结束或其他加时 |
| `locked` | “作答已截止”、提交数量、待审核/发布/关闭事实 | 当前审核阶段唯一下一步 | 仍可接收或修改 Response；冒充 `closed` |
| `closed` | 冻结结果摘要，可被课堂完成引用 | 完成课堂 | 再启动 Exit Pulse 或复制旧 Response |

- 每场最多一个 Exit Pulse。重复创建的当前页面不能渲染第二个实例入口。
- `open` 时冻结题目、校验、参与模式、可见性和 `closes_at`；页面不得继续显示可编辑配置。
- 到期由服务端事实进入 `locked`。Operator 不能把 `open` 提前关闭。
- `locked` 只有在最终投影成功后才可 `closed`；课堂在实例仍为 `locked` 时不能完成。

### 4.3 Timer

- 客户端依据 `server_time` 和 `closes_at` 显示；本地倒计时到 0 不冒充服务端锁定。
- 只在“临近截止”和“已截止”阶段变化时播报一次，绝不逐秒播报。
- 唯一运行中时间命令为 `+1 分钟`。一次明确点击生成一个新幂等键；同一次网络重试复用原键。
- pending/unknown 期间禁用新的加时点击。confirmed 后显示新的服务端截止时间；再次明确点击才生成下一条命令。

## 5. Student 状态规格

### 5.1 入口、登录与显式 Check-In

| 事实 | 主呈现 | 主操作 | 恢复行为 |
|---|---|---|---|
| QR 兑换失败 | 当前入口已更新 | 重新扫描当前 QR 或使用获准访问码 | 不显示已登录/已签到 |
| OAuth 未完成 | 企业微信登录尚未完成 | 重新登录 | 不写 Attendance |
| 已登录未签到 | Course、Class Session 和数据用途 | 确认签到 | OAuth 事实不得显示为签到成功 |
| Check-In pending/unknown | 正在确认签到/正在确认刚才的签到 | 无新签到命令 | 查询同一请求，保留页面 |
| Check-In confirmed | 已签到或已记录迟到签到 + 服务端 `recorded_at` | 进入课堂 | 刷新从服务器恢复同一事实 |
| Check-In rejected | 稳定原因 | 重新进入或联系课程支持 | 不清空已确认的登录会话 |

动态 QR 每 10 秒更新；学生在有效窗口兑换到 JoinFlowHandle 后，OAuth 跳转跨桶不要求重新扫码。扫码只确定课堂，OAuth 只确定 Account，Check-In 才写入出勤。

### 5.2 Exit Pulse

| UI/服务端事实 | 主呈现 | 输入/主操作 | 恢复行为 |
|---|---|---|---|
| `waiting` | 等待老师打开 Exit Pulse | 无写入 | 新版本后读取当前路由 |
| `open/editing` | 参与模式、结果可见性、Timer、当前问卷 | 提交回答 | 本地保留未提交输入 |
| `response:pending` | 正在提交 | 防重复 | 不清除本地输入 |
| `response:unknown` | 正在确认刚才的提交，请不要重新作答 | 无新 Attempt | Identified/Pseudonymous 查询原 Attempt；Anonymous 用本地 capability、content Attempt 和相同内容重放取回 receipt |
| `response:confirmed` | 服务器已收到 + 获准结果；Identified/Pseudonymous 可按契约显示接收时间，Anonymous 只显示 opaque receipt/版本确认 | Identified/Pseudonymous 按快照决定是否仍可修改；Anonymous 不可改答 | 确认后再清除本地草稿 |
| `response:rejected` | 截止、答案无效或资格无效等稳定原因 | 仅在仍 open 且可修正时重新提交 | 保留合法输入 |
| `locked` | 作答已截止；Identified/Pseudonymous 显示本人权威状态，Anonymous 只显示本浏览器 receipt 已确认，或在 receipt/完整重放元组均不可用时显示“无法确认” | 无写入 | 不允许新增或修改，不按账号恢复 Anonymous |
| `closed/completed` | 获准结果或本项已结束 | 返回当前课堂状态 | 不生成学生历史中心 |

### 5.3 Survey 表单组件

- 单选使用原生 radio 语义；多选使用 checkbox；分组必须有可读 legend。
- 量表的每个值都有可见标签，不能只靠位置或颜色解释两端含义。
- 排序同时提供键盘可用的“上移/下移”操作；拖放不能是唯一方法，移动后播报新位置。
- 自由文本显示明确 label、字符上限和剩余/已用数量；placeholder 不能代替 label。
- 必答错误在字段旁说明，并在顶部提供“请检查以下内容”的可聚焦摘要和字段链接。
- Anonymous 表单及确认页不得渲染身份字段、可逆别名或来源查询入口。
- Anonymous capability、content Attempt、回答重放材料和 receipt 只保存在当前浏览器流程，不进入 URL、analytics 或普通日志；receipt 不在且完整重放元组也不可用时只说明“无法确认原提交”，不提供按身份找回或补发。

## 6. Classroom Display 状态规格

| 投影事实 | 允许内容 | 故障呈现 |
|---|---|---|
| `grant_loading` | 中性骨架，不保留上一场数据 | 正在连接课堂大屏 |
| `check_in_open` | 当前 QR、访问提示、已签到人数 | 画面可能过期；不显示花名册 |
| `active/waiting` | 课堂标题、等待 Exit Pulse、服务器连接状态 | 不显示未来功能 |
| `exit_pulse:open` | 标题、Timer、已提交数量和明确获准的聚合 | 不以本地计数冒充服务器结果 |
| `exit_pulse:locked` | 作答已截止；待审核或已发布状态 | 不冒充 `closed` |
| `completed` | 课堂已完成及获准非个人摘要 | 不提供学生历史 |
| `grant_revoked/forbidden` | 立即清空旧投影 | 大屏授权已失效 |

图表必须有同屏文字摘要。大屏永远不显示姓名、学号、单人 Response、匿名来源、管理按钮或 Operator Session 内容。

## 7. 组件、危险操作与恢复

### 7.1 基础组件状态

| 状态 | 视觉与内容 | 键盘/读屏要求 |
|---|---|---|
| Default | 明确名称和作用，不用图标单独表意 | Tab 顺序遵循任务；Enter/Space 激活 |
| Focus visible | 2px focus token + 2px offset | 始终可见；帮助以 `aria-describedby` 关联 |
| Disabled by state | 图标/结构 + 文字原因，不只降低透明度 | 需解释时保留可聚焦说明 |
| Pending | 具体动词 + 静态或克制进度 | `aria-busy=true`，一次状态播报 |
| Validation error | 字段错误 + 顶部摘要，保留输入 | 聚焦摘要或首个错误字段 |
| Confirmed | 服务端事实和下一步，不只用绿色；仅契约允许时显示时间，Anonymous 不显示逐条精确提交时间 | `role=status` 一次播报 |

### 7.2 对话框与破坏性操作

- 打开时焦点放在标题或安全操作，不默认落到危险确认；关闭后返回原触发器。
- 完成课堂说明会生成 Frozen Result revision，不暗示同步其他平台。
- 删除 completed Class Session 要求输入完整课堂标题。只有取得 Deletion Intent Journal 回执后才移除内容。
- `pending_backup_cleanup` 只能说明在线内容已失效且备份仍清理中，不能提前写“永久删除完成”。

### 7.3 网络恢复

- 短暂抖动使用非遮挡状态条，不弹阻塞式对话框。
- 恢复期间保留表单输入；Identified/Pseudonymous 的结果不明请求继续使用原 Attempt/幂等键，Anonymous 只使用本地保存的同一 capability、content Attempt 和相同内容重放，不按登录身份查询。
- 快照恢复后若阶段改变，只播报一次变化摘要，不回放中间事件。
- 恢复不抢焦点。若当前控件已不合法，焦点移到新状态标题并说明原因。

## 8. 动效、自适应与可访问性

### 8.1 动效

| 类型 | 时长 | `prefers-reduced-motion: reduce` |
|---|---:|---|
| Hover/press | 120ms | 移除 transform，允许即时边界变化 |
| 普通状态切换 | 160ms | 直接替换 |
| Dialog/阶段转换 | 200ms | 无位移；短淡入或直接替换 |
| Exit Pulse 获准结果揭示 | 最多 200ms，一次 | 直接显示最终状态 |

禁止持续旋转、pulse、呼吸灯、弹跳、overshoot、视差、环境动画、自动播放、闪烁、倒计时抖动或每秒变色。

### 8.2 自适应与语义

- 当前只提供正式明亮主题；支持 `prefers-contrast: more`、`forced-colors: active`、200% 文字缩放和 pinch zoom。
- 一页一个 `h1`，landmark 与区域按任务命名；所有输入有可见 label。
- 颜色不单独传达模式、截止、网络、提交、失败、权限或删除状态。
- QR 同时提供文字入口/访问码；拖放、滑动、声音或震动都不能成为唯一操作方式。
- 实时更新不调整 Tab 顺序、不抢焦点，也不在用户输入时重排当前字段。

## 9. 当前工程验收清单

### 9.1 范围与身份

- [ ] 当前导航、Catalog、OpenAPI 和页面中只出现 Exit Pulse，不出现延期能力或占位入口。
- [ ] 三端只使用 `Identified / Pseudonymous / Anonymous`，并把参与模式与结果可见性分开说明。
- [ ] Pseudonymous 明确获准 Operator 可读映射；Anonymous 的任何获准界面都不能反查学生。
- [ ] 每场最多创建一个 Exit Pulse；`open` 后配置和参与模式不可编辑。

### 9.2 入口、状态和 Timer

- [ ] OAuth 后仍须学生显式 Check-In；confirmed 后显示服务端签到类型和时间。
- [ ] QR 每 10 秒轮换，已兑换有效句柄的 OAuth 流程不因跨桶要求重扫。
- [ ] 所有写命令都有 pending、confirmed、unknown 和 rejected 呈现；只有 confirmed 显示成功。
- [ ] Timer 运行中只显示 `+1 分钟`；网络重试不重复加时，新的明确点击可再次增加。
- [ ] SSE 丢通知、刷新或重连后通过 REST 权威快照恢复，不延长截止。

### 9.3 响应式与可访问性

- [ ] Operator、Student 和 Display 在 320、639、640、959、960、1279 和 1280px 以上无关键内容截断或水平滚动。
- [ ] 1280px 视口 200% 缩放下可完成显式 Check-In、配置/打开 Exit Pulse、提交和 `+1 分钟`。
- [ ] 大屏在 1024×576、1280×720 和 1920×1080 远距离可读且始终只读。
- [ ] 键盘可完成所有当前操作；焦点可见；表单标签、错误摘要、图表和 QR 有文字等价物。
- [ ] `prefers-reduced-motion`、增强/强制对比和 200% 文字缩放关键路径通过；Timer 不逐秒播报。

### 9.4 证据边界

- [ ] 正式 React 实现重新完成 axe/Lighthouse、键盘、真实读屏器、200% 缩放、真机和网络恢复测试。
- [ ] 历史 Superdesign 截图和本地原型只证明视觉探索，不被登记为产品实现、接口或运行证据。
