# Design State: Classroom Tool Frontend

_Last updated: 2026-08-14 by prototype / verification-before-shipping_

## Freeze Status

**Visual baseline frozen on 2026-08-14.** 色彩、字体、设计 token、三端密度、响应式断点、组件语法、状态层级、动效与可访问性原则不再继续做偏好探索。老师最新 Scope 只触发页面清单、权限、字段和业务文案映射调整，不自动重开视觉方向。

冻结不代表受范围变更影响的旧截图可以原样实现。当前工程 handoff 只允许动态 QR/显式签到、可配置 Exit Pulse、完成/导出/删除；教师运行态只保留 `+1 分钟`。Teacher Activity Open 仅可复用布局结构，Student Speed Networking 与 Assignment 稿均为 backlog。实现内容以 [`docs/mvp/teacher-confirmed-scope-resolution-2026-08-14.md`](docs/mvp/teacher-confirmed-scope-resolution-2026-08-14.md) 为准。

## Brief

- **Problem:** 在课堂时间压力、不稳定网络和分散注意力下，让教师、学生与大屏围绕同一权威课堂状态连续完成当前任务。
- **Primary persona:** 授课中的任课教师是主要操作 Persona；手机参与学生是同等不可失败的关键流程用户。
- **Success metric:** 真实任务测试中关键流程无 `completed wrong`，Critical/Major 问题在对应设计出口前关闭，并通过能力与认知可访问性验收。
- **Brief document:** [`docs/designpowers/briefs/2026-08-14-classroom-tool-frontend.md`](docs/designpowers/briefs/2026-08-14-classroom-tool-frontend.md)

## Personas

[`docs/designpowers/personas/2026-08-14-classroom-tool-personas.md`](docs/designpowers/personas/2026-08-14-classroom-tool-personas.md)

- 林老师 — 授课中同时控制课堂与投影的主要操作 Persona。
- 陈同学 — 通过企业微信手机 Web 完成显式签到与 Exit Pulse 的关键流程 Persona；Assignment 情境延期。
- 周同学 — 依赖屏幕阅读器、放大或高对比路径的边缘 Persona。
- 阿迪同学 — 中文非第一语言且网络受限的边缘 Persona。
- 王老师 — 在刷新、投影失联或状态不明时恢复课堂的压力 Persona。

## Design Principles

1. **权威事实先于动效和乐观反馈** — 写操作和恢复先呈现服务端事实，不用本地反馈冒充成功。
2. **一个时刻只要求一个主要决定** — 实时关键状态只有一个视觉主操作，次要与破坏性操作分层并说明影响。
3. **三端同一状态语言、不同信息密度** — 教师端服务快速判断，学生端服务单任务完成，大屏服务远距离同步。
4. **边缘能力与故障压力定义质量下限** — 能力谱系、慢网络和高认知负荷路径使用同一退出标准。
5. **活力属于具体 Activity，平台框架保持冷静** — 互动可有节奏，身份、状态、截止和恢复始终克制稳定。

## Taste Profile

- **Emotional target:** 明亮的学术平静、冷静可信、课堂现场感
- **Quality level:** Production
- **Key references:** 大湾区大学官网（视觉身份）、Linear（产品秩序）
- **Aesthetic principles:** 明亮的学术平静；颜色是信号；精密但不冷硬；留白服从角色；品牌图形停留在低操作密度区域
- **Taste document:** `docs/designpowers/taste/2026-08-14-classroom-tool-frontend-taste.md`

## Decisions Log

| Date | Agent | Decision | Rationale |
|------|-------|----------|-----------|
| 2026-08-14 | design-discovery | 采用“冷静的课堂工具”，不整体游戏化或后台化 | 保障课堂连续性、可信状态与不同能力用户 |
| 2026-08-14 | design-discovery | Problem Statement 同时覆盖教师判断、学生完成和大屏同步 | 三端共同决定一场课堂是否连续，而不是互相独立的产品 |
| 2026-08-14 | inclusive-personas | 教师为主要操作 Persona，学生为同等不可失败的关键流程用户，大屏为只读渠道 | 教师承担实时组织压力，但其效率不能牺牲学生可理解性与权限边界 |
| 2026-08-14 | inclusive-personas | 历史决定：曾把 Assignment 作为同一教师/学生 Persona 的异步情境；现已随 2026-09-01 Scope 延期 | 只保留能力谱系研究，不进入当前 Persona 任务或工程 handoff |
| 2026-08-14 | cognitive-accessibility | 单一主操作、稳定焦点、输入保留和明确恢复状态为硬验收约束 | 降低分心、压力、语言和能力差异带来的额外认知负荷 |
| 2026-08-14 | design-system-alignment | 建立轻量 Classroom Design System，底层库不作为视觉权威 | 获得系统一致性与无障碍基础，同时避免通用后台外观 |
| 2026-08-14 | usability-testing | 以 5–8 人真实任务测试和无错误成功认知作为设计证据 | 主观评审不能证明用户在课堂压力下真正完成了任务 |
| 2026-08-14 | design-discovery | Brief 排除管理员/调查/监管管理界面、小程序、学生课堂历史、编排器和 Workspace 浏览器 | 保持当前 Classroom Tool MVP 前端范围，不引入其他模块或未来规划 |
| 2026-08-14 | design-strategist | 采用五条正式设计原则：权威事实、单一主要决定、三端同语义不同密度、边缘能力质量下限、Activity 局部活力 | 将“冷静课堂工具”转成可逐项评审的取舍规则 |
| 2026-08-14 | taste-calibrator | 大湾区大学官网承担明亮学术视觉身份，Linear 只提供产品秩序；暖白/中性灰主场、大学蓝主强调、珊瑚橙极少点缀 | 同时获得学校语境、年轻感和高频产品精度，避免风格五五混合 |
| 2026-08-14 | taste-calibrator | Production 级明亮主题；Noto Sans SC/Inter、克制圆角/边界/阴影、分层密度和 120–200ms 精准动效 | 让视觉完成度与两人 MVP 团队、课堂可靠性和可访问性相匹配 |
| 2026-08-14 | design-lead | 历史决定：教师 Class Session Console 精修稿获批为视觉结构基准 | Catalog、身份和 Timer 功能内容已被 2026-09-01 Scope 取代，只可复用构图与视觉语法 |
| 2026-08-14 | design-lead | 历史决定：从教师端延伸 Speed Networking Lobby、只读大屏和 Assignment 提交页 | Networking 与 Assignment 稿现为 backlog；大屏只复用视觉结构并按当前 QR/只读契约重做内容 |
| 2026-08-14 | design-lead | 历史决定：三张延伸稿曾获视觉方向批准 | 不构成当前功能、身份、Timer、路由或状态 handoff |
| 2026-08-14 | responsive-patterns | 使用 `stack/split/console/wide` 四个内容断点，学生最大阅读宽 640px，教师在 960px 进入 8/4 主辅分栏 | 保证 320px、横屏手机和 1280px/200% 缩放仍完成核心任务，不把三端互相缩放复制 |
| 2026-08-14 | interaction-design | 每个业务写入显式区分 pending、confirmed、unknown 和 rejected；SSE 只促发权威快照恢复 | 不用乐观 UI 冒充服务端事实，并使断线、锁定竞争和 Artifact 替换有可安全恢复的界面语义 |
| 2026-08-14 | adaptive-interfaces | MVP 保持正式明亮主题，支持 reduced motion、enhanced/forced contrast 和 200% 文字缩放；不增加密度切换器 | 不自动生成未设计的深色界面，同时保留能力差异下的可用性 |
| 2026-08-14 | interaction-design | Activity 的个性只通过内容、图标、结果构图和最多 200ms 的一次揭示表达 | 平台身份、状态、Timer、恢复与隐私语言保持一致，不允许活动自建色板、动效或成功语义 |
| 2026-08-14 | accessible-content | 历史范围下的高风险界面文案曾统一为“已确认事实 + 一个安全下一步” | 当前只复用状态语言原则；Snapshot/Assignment 文案属于 backlog，不能证明当前窄范围内容已完成 handoff |
| 2026-08-14 | designpowers-critique | 历史视觉评议曾检查四张核心稿，并要求补三张高风险状态实例 | 该结论只覆盖当时稿件的 craft/规格层，不验证当前动态签到、三种参与模式、单一 `+1 分钟` 或可配置 Exit Pulse |
| 2026-08-14 | project-owner / design-lead | 历史决定：为当时范围生成三张高风险状态实例 | Assignment 与旧 Activity 内容已延期；本地原型现在仅是结构/状态参考，不是当前工程 handoff |
| 2026-08-14 | prototype / verification-before-shipping | 历史本地只读原型完成过 Playwright 6/6 与 Lighthouse Accessibility 100×3 | 自动结果只证明历史静态原型，不证明当前窄范围映射、正式 React 产品、接口状态或真实可访问性；不得据此关闭当前实现 Gate |
| 2026-08-14 | project-owner | 冻结视觉基线，停止新的审美方向与偏好问答 | 后续老师 Scope 只调整功能内容映射；受影响旧稿降为结构或 backlog 参考，不推翻设计系统 |
| 2026-08-14 | project-owner / documentation | 采用 2026-09-01 窄范围映射：只实现签到、可配置 Exit Pulse、完成/导出/删除 | 视觉 token、排版、布局和状态层级继续冻结；旧 Networking、Assignment、Catalog 与 Timer 内容不得进入工程 handoff |

## Open Questions

- [ ] 正式 React 实现后，按规格完成真实读屏器、200% 浏览器缩放、真机、网络恢复和接口状态测试；本地原型证据不得替代产品证据。

## Artefact Index

| Artefact | Path | Status |
|----------|------|--------|
| Frontend Design Brief | `docs/designpowers/briefs/2026-08-14-classroom-tool-frontend.md` | Approved |
| Inclusive Personas | `docs/designpowers/personas/2026-08-14-classroom-tool-personas.md` | Structure approved; future user research pending |
| Shared Design State | `design-state.md` | Active |
| Taste Profile | `docs/designpowers/taste/2026-08-14-classroom-tool-frontend-taste.md` | Approved |
| Design Strategy | `docs/designpowers/strategy/2026-08-14-classroom-tool-frontend-strategy.md` | In progress; principles approved |
| Design System Baseline | `docs/designpowers/system/2026-08-14-classroom-tool-design-system.md` | Frozen visual baseline; implementation validation pending |
| Design Tokens | `docs/designpowers/system/classroom-tool.tokens.json` | Three-layer light-theme baseline complete |
| Teacher Class Session Console | Superdesign draft `937189b3-c226-4557-a234-3c35992b83b7` | Visual structure baseline; functional content superseded |
| Student Speed Networking Lobby | Superdesign draft `8ea11c8d-e942-46fb-a3af-96c2545d1575` | Backlog visual reference; not current handoff |
| Classroom Display Lobby | Superdesign draft `20ecb6a3-7274-4900-814e-4e6202d9dd3e` | Visual structure baseline; QR behavior follows current Scope |
| Student Assignment Submission | Superdesign draft `6265c3da-a9bb-4263-91e8-8b48c53cd364` | Backlog visual reference; not current handoff |
| Responsive, State and Interaction Spec | `docs/designpowers/specs/2026-08-14-classroom-tool-responsive-state-interaction-spec.md` | Current narrow-scope handoff; React/interface/real-device evidence pending |
| High-risk UI Copy | `docs/designpowers/content/2026-08-14-classroom-tool-high-risk-ui-copy.md` | Current QR/Check-In/Exit Pulse/recovery/export/deletion copy; future features excluded |
| Frontend Design Critique | `docs/designpowers/reviews/2026-08-14-classroom-tool-frontend-critique.md` | Historical critique; does not validate the new content mapping |
| High-risk State Review Prototype | `docs/designpowers/prototypes/classroom-state-review/index.html` | Local historical prototype; structure reference only, not product code |
| Teacher Activity Open State | `docs/designpowers/prototypes/classroom-state-review/screenshots/teacher-activity-open.png` | Structure reference; replace Catalog with Exit Pulse and Timer with only `+1 分钟` |
| Student Response Unknown/Locked State | `docs/designpowers/prototypes/classroom-state-review/screenshots/student-response-unknown-locked.png` | Local reference screenshot verified at 390×844 |
| Assignment Workspace Changed State | `docs/designpowers/prototypes/classroom-state-review/screenshots/assignment-workspace-changed.png` | Verified backlog reference; outside current proposed 2026-09-01 MVP |
| Superseded Teacher Activity Open Attempt | Superdesign draft `13ccdce3-93bc-47be-8ada-4a0a538b85bf` | Not approved; retained as failed historical attempt |
| Superseded Assignment Workspace Changed Attempt | Superdesign draft `2e698c10-9b99-4b04-b80c-369f84ea2b1b` | Not approved; retained as failed historical attempt |
| Design Plan | — | Pending |
| Heuristic Evaluation | — | Pending |
| Synthetic Test Results | — | Pending |

## Design Debt Register

_Items: 1 | Critical: 0 | Oldest: 2026-08-14_

| ID | Date | Source | Severity | What | Who is affected | Suggested fix | Status | Notes |
|----|------|--------|----------|------|----------------|---------------|--------|-------|
| DD-001 | 2026-08-14 | 2026-09-01 Scope | Medium | 旧原型尚未生成可配置 Exit Pulse 与显式签到成功态的当前截图 | 工程实现者、教师、学生 | 在 CT-S04/CT-S05 实现时按冻结系统制作当前状态并做真机任务测试，不重新探索视觉方向 | Accepted | 不阻断 CT-S00；阻断把旧截图当逐像素功能 handoff |

## Handoff Chain

> 以下是视觉探索阶段的历史 handoff 记录。凡涉及 Assignment、Networking、旧 Catalog、旧身份语义或旧 Timer 的句子均已被 2026-09-01 Scope 取代；当前工程只继承视觉 token、构图、响应式、状态反馈和可访问性原则。

### 2026-08-14 design-discovery → design-strategist

> “Brief 已批准：Classroom Tool 是冷静、可信的课堂工具，教师端要快、学生端要专注、大屏要远距离清楚。请先把这些原则转成三端体验策略与信息密度规则；颜色和组件外观仍待 Taste 校准，不能提前固化。”

### 2026-08-14 design-strategist → taste-calibrator

> “五条原则已锁定，视觉需要解决的不是新功能，而是让同一课堂事实在三端既一致又各得其所。请用大学语境建立温度，用产品级秩序建立精度，避免把官网营销构图或深色开发工具外观带进课堂。”

### 2026-08-14 taste-calibrator → design-lead

> “Taste 已确认：大湾区大学官网是明亮学术身份，Linear 是状态和层级纪律。接下来请把暖白、大学蓝、极少暖橙、Noto Sans SC/Inter、克制圆角和分层密度落实为精确 token 与关键页面视觉；科学线稿只准出现在低操作密度区域。”

### 2026-08-14 design-lead → responsive-patterns

> “四张核心稿已批准，请不改视觉身份，把教师、学生、大屏和 Assignment 拆成内容驱动的响应式行为。特别守住 320px、200% 缩放、WeCom 软键盘和大屏只读边界。”

### 2026-08-14 responsive-patterns → interaction-design

> “断点与三端重排已固定：窄屏优先任务而不是缩小桌面稿。请继续把同一领域事实映射到 pending、confirmed、unknown、locked 和 recovery 界面，SSE 更新不能抢焦点。”

### 2026-08-14 interaction-design → adaptive-interfaces

> “状态矩阵与命令反馈已对齐服务端事实。请用减弱动效、增强/强制对比、200% 文字缩放和能力无关的输入路径封住质量下限；MVP 不自动补做深色主题。”

### 2026-08-14 adaptive-interfaces / accessible-content → designpowers-critique

> “断点、状态、动效、偏好适配和高风险文案已对齐 MVP 事实。请以 Production 质量检查四张已批准稿是否足以让未参与对话的工程师实现全状态，并严格区分规格证据与运行证据。”
