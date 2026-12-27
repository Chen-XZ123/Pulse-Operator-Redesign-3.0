# Classroom Tool Design System Baseline

> 范围覆盖说明：token、字体、颜色、布局、状态层级、动效和可访问性原则继续冻结；四张旧页面的 Networking、Assignment、Catalog 和 Timer 内容不属于当前工程 handoff。
> 状态：2026-08-14 视觉 token、构图与交互语法基线；旧四张页面只证明视觉方向，当前窄范围截图和产品实现证据尚未产生
> Token source：[`classroom-tool.tokens.json`](classroom-tool.tokens.json)
> Taste source：[`../taste/2026-08-14-classroom-tool-frontend-taste.md`](../taste/2026-08-14-classroom-tool-frontend-taste.md)

## 1. 三层 token 规则

1. `global` 保存原始色阶、字号、间距、圆角、阴影、动效和断点，组件不得直接引用；
2. `semantic` 把全局值映射为 surface、text、border、action、status、layout 和 type；主题与高对比适配只改本层映射；
3. `component` 只定义跨页面稳定的组件约束，例如按钮高度、输入框、卡片、焦点、Timer，不复制所有语义值。

命名遵循 `{category}.{property}.{variant}.{state}`。不得以颜色名称命名业务语义，例如使用 `status.dangerText`，不使用 `redText`。

MVP 不设计完整深色主题，但 token 分层必须允许未来只替换 semantic mapping，不改组件 API。

## 2. 色彩与对比

| Pair | Contrast | 用途 |
|---|---:|---|
| `neutral.900` / `neutral.25` | 17.96:1 | 主正文 |
| `neutral.700` / `neutral.25` | 11.28:1 | 次正文 |
| `neutral.600` / `neutral.25` | 6.83:1 | 辅助文字最低层级 |
| `blue.700` / white | 12.65:1 | 主按钮、链接、焦点 |
| `coral.700` / `coral.50` | 7.26:1 | 暖色强调标签 |
| `green.600` / `green.50` | 5.02:1 | 成功状态 |
| `amber.600` / `amber.50` | 5.54:1 | 警告状态 |
| `red.600` / `red.50` | 5.98:1 | 错误/危险状态 |

所有状态必须同时使用文字和图标/结构，不依赖颜色。浅珊瑚 `#FFB397` 是装饰色，不可直接作为白底正文或关键边界。

## 3. 字体

- 中文：`Noto Sans SC` / `Source Han Sans SC`；英文和数字：`Inter Variable`；系统无字体时回退 `system-ui, sans-serif`；
- 正文最低 16px / 1.5；标签最低 14px / 1.43；教师紧凑表格仍不低于 14px；
- 页面标题 36px / 1.28，普通区块标题 20–28px；72px 级 display 只用于大屏、等待和结果揭示；
- Timer、人数和排名固定 `tabular-nums`，禁止数字变化导致布局跳动；
- 中文不使用负 letter-spacing，不使用低于 400 的字重。

## 4. 间距、网格与密度

- 4px 基础间距；常用组件间距为 8/12/16/20/24/32/48/64px；
- 教师端：最大 1440px，12 列，24px gutter；顶部状态带 64px；内容允许左右双栏但 DOM 阅读顺序保持状态→主操作→参与概况→次要内容；
- 学生端：320px 起，最大阅读宽度 640px，单列；移动端 16px 边距，宽屏 24px；主要交互置于自然阅读顺序，不依赖固定底栏才能完成；
- 大屏：16:9 为基准，安全边距 64px；最多三层信息：阶段/标题、权威时间或主结果、参与概况/文字摘要；
- 所有可点击目标最少 44×44px，200% 缩放时关键流程不横向滚动。

## 5. 形状、边界与层级

- 按钮/输入 6–8px，卡片 10–12px；pill 只用于状态、短标签和真正的切换；
- 常规卡片不使用阴影，只用白色 surface、暖灰 canvas、细边界和间距；
- 仅菜单、popover、dialog 使用 `overlay/dialog` 阴影；
- 焦点使用 2px `blue.600` 外框 + 2px offset，不以阴影或颜色变化代替；
- 禁止玻璃拟态、霓虹发光、渐变大背景和多层悬浮卡片。

## 6. 三端构图

### 教师端

中高密度，但首屏固定优先：课堂事实、签到或唯一 Exit Pulse/Timer、唯一主操作、参与概况。QR/大屏入口、历史复盘和辅助操作降为二级；不得显示其他 Activity Catalog 或 Session Tool 占位。危险操作不与主操作相邻。

### 学生端

低密度单任务：模式/可见性 → 当前规则/Timer → 输入或选择 → 提交事实 → 下一步。不会把教师控制台缩小复用，也不会同时展示多个未来任务。

### 大屏

极低密度且无控件。超大阶段文字、Timer 和科学线稿可用，但线稿必须低对比并避开文本。图表必须同时显示文字摘要。

## 7. 组件视觉契约

- Primary Button：大学蓝底、白字、48px prominent / 44px standard；每个实时状态只允许一个；
- Secondary Button：白底、暖灰边界、深色文字；危险操作使用独立危险层级，不做红色实心常驻主按钮；
- Status Badge：浅语义底 + 深语义文字 + 图标/文字；不使用只有圆点的状态；
- Card：白底、12px radius、1px 暖灰边；教师 padding 20px，学生 24px；
- Timer：tabular numerals；接近截止使用文字提示和一次状态变化，不持续闪烁或脉冲；
- Data Visualization：大学蓝为主要数据，珊瑚只标重点；状态/类别使用形状、标签或图案辅助；
- Dialog：标题直接描述影响，默认焦点为安全操作；删除、发布或完成等需确认命令显示范围与不可逆部分。当前没有提前结束命令。

## 8. Motion

- hover/press 120ms，普通状态 160ms，dialog/页面阶段变化 200ms；
- `cubic-bezier(0.2, 0, 0, 1)`，无弹跳、无 overshoot；
- SSE 更新不移动焦点、不自动滚动、不逐秒播报；Timer 在关键阈值使用克制提示；
- `prefers-reduced-motion` 将非必要动效映射到 0ms，只保留立即状态替换。

## 9. 品牌图形

科学轨迹、点阵、球体线稿和超大裁切文字只能出现于登录、等待、空状态、大屏和结果揭示。它们使用大学蓝/浅蓝/浅珊瑚的低对比组合，面积不超过画面的辅助区域，不穿过表单、数据、按钮或警告。

## 10. 明确禁止

- 传统教务后台式按钮墙、灰蓝表格海洋和技术术语；
- 少儿游戏式高饱和色、奖励贴纸、弹跳和持续庆祝；
- 深色霓虹 AI 大屏、玻璃拟态、发光渐变和无意义科技背景；
- 用浅橙、浅灰或颜色本身承载正文、状态或可操作性；
- 把官网营销页、教师端、学生端和大屏互相缩放复用。
