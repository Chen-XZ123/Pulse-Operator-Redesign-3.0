# Design Critique：Classroom Tool Frontend

> 状态覆盖：这是旧宽范围的历史设计评议。其视觉 craft 结论可参考，但不能证明 2026-09-01 窄范围的功能内容、当前截图或工程 handoff 已通过。

**日期：** 2026-08-14
**评审对象：** 四张已批准 Superdesign 核心视觉稿、本地高风险状态评审原型、Design System、响应式/状态/交互规格、高风险界面文案
**评审依据：** Frontend Design Brief、Inclusive Personas、五条 Design Principles、Taste Profile、MVP UI/状态基线

## 1. 总结

当前方案已经形成一致而有辨识度的“明亮学术平静”视觉语言，教师、学生与大屏没有互相缩放复用，Classroom Tool 也没有退化为传统教务后台、少儿游戏或深色 AI 大屏。范围、隐私、Artifact 原子替换、服务端权威状态和动效边界均已在规格层关闭。

原有 Major 已由本地只读评审原型关闭：教师 Activity Open、学生 response unknown / locked、Assignment workspace_changed 均已有可复现的视觉实例和截图。Superdesign 首稿仍作为失败尝试保留，但不再是状态设计或工程 handoff 的阻断项。

## 2. Craft Assessment

| 元素 | Taste 预期 | 当前状态 | 差距 |
|---|---|---|---|
| 情绪 | 明亮、年轻、学术、冷静可信 | 暖白主场、大学蓝主信号、低密度品牌线稿 | 无明显差距 |
| 色彩 | 85–90% 中性，蓝色克制，珊瑚橙极少 | 四张稿保持该比例；语义色有文字伴随 | 无明显差距 |
| 字体 | Noto Sans SC/Inter，数字稳定 | 中文/英文与 tabular numerals 已固定 | 无明显差距 |
| 层级 | 教师快扫、学生单任务、大屏远读 | 三端信息密度明确分化 | 无明显差距 |
| 组件 | 细边界、克制圆角、常规卡片无阴影 | 与 Design System 一致 | 无明显差距 |
| 动效 | 120–200ms，无持续环境动效 | 已移除持续旋转和 250ms 越界过渡 | 无明显差距 |
| 状态覆盖 | Production 级关键状态可见 | 四张核心稿 + 三张本地高风险状态实例 | 无明显差距 |

整体达到 Production 级视觉方向，高风险状态可见覆盖已达到创建正式工程 handoff 的设计出口。真实实现仍须重新编写并产生运行、真机和辅助技术证据。

## 3. Findings

### Critical

无。

### Major

无开放 Major。

原 Finding 1 已关闭。关闭证据为 `../prototypes/classroom-state-review/index.html` 及其三张截图：

- 教师状态同时呈现服务器 Timer、截止时间、进入/完整接收数、固定 `+3/+5/+10 分钟`、独立警告级提前结束、完整七项 Catalog 和禁用的“完成课堂”；
- 学生状态先呈现 locked 事实，再呈现同一次提交仍在确认，本地未确认输入只读，页面没有新提交操作；
- Assignment 状态明确 preparing 失败、其余阶段未开始，并让已确认的原 Artifact 保持可见。

2026-08-14 验证：目标截图视口完整；Playwright 6/6 通过；三个状态 Lighthouse Accessibility 均为 100、自动失败项为 0；页面无运行中动画。该证据只适用于设计原型，不替代正式 React 实现的可访问性和真机测试。

### Minor

1. **可见稿仍含少量英文辅助标签。**
   例如 “Lobby Waiting Room”“Access Code”“Student”。这些不影响结构，但生产实现应使用高风险文案和中文信息架构中的最终标签；Activity/Product 专名可保留英文。

2. **样例姓名、时间与课程内容必须标记为 fixture。**
   “张教授”“陈同学”“VIBE-2026”等只用于设计评审，不能成为默认产品常量或截图数据。

以上两项在本轮 handoff 内容表和 fixture 规则中直接关闭，不登记为延期设计债。

### Notes

- 四张已批准稿可以继续作为视觉母版，不需要重做构图。
- 文本规格已经覆盖 WeCom OAuth、Pseudonymous 告知、Team 兜底、网络恢复、Snapshot 失败和删除；新状态页只验证视觉层级，不增加新功能。

## 4. Accessibility Status

**规格与本地状态原型层：通过。正式实现证据：尚不存在。**

- 已用数值验证核心文本/背景、按钮和语义色达到 WCAG AA，普通正文尽可能达到 AAA。
- 已规定 44×44px 触摸目标、可见焦点、语义标题、表单 label/error 关联、200% 重排、forced colors 与 reduced motion。
- 已明确 Timer 不逐秒播报，SSE 不抢焦点，状态不只依赖颜色。
- 本地原型已完成 Lighthouse 自动扫描、键盘切换、320/640px 重排、44px 触控目标和 reduced-motion/无动画检查。
- 尚无真实 React 页面，未完成真实读屏器、200% 浏览器缩放下的正式组件检查或真实设备测试；这些不得写成“产品已通过”。

## 5. Recommendation

**状态实例 Gate 通过；可创建正式 design handoff。**

本地原型作为状态层级的工程参考，四张已批准核心稿继续作为整体视觉母版。实现团队不得直接把原型代码提升为生产代码；真实可访问性、响应式、网络恢复和接口状态证据仍必须在实现后产生。

## 6. 修正记录

- 两张不合格 Superdesign 首稿继续保留为历史尝试，不作为工程基准。
- 本地原型 `../prototypes/classroom-state-review/index.html` 取代后续 Superdesign 纠正任务，统一覆盖三种高风险状态。
- 截图位于 `../prototypes/classroom-state-review/screenshots/`，目标视口为教师 1440×1000、学生 390×844、Assignment 1440×1000。
- 原型没有新增产品能力、API、状态机或数据库字段；它只把既有规格和高风险文案转成可见层级。
- Superdesign 额度恢复不再是本轮设计出口或后续工程 handoff 的前置条件。
