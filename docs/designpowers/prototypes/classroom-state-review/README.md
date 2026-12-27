# Classroom Tool 高风险状态评审原型（历史视觉证据）

> **SUPERSEDED CONTENT PROTOTYPE：** 这是文档仓库内的只读历史样机，不是正式产品代码，不连接 API，也不是当前功能 handoff。它只保留冻结的视觉层级、状态密度和组件语言证据；页面中的功能、术语、按钮和流程不得复制到产品。
>
> 当前工程范围只有动态 QR、显式 Check-In、每场至多一个可配置 Exit Pulse、单一幂等 `+1 分钟`、完成、Survey 导出和删除。参与模式为 `Identified / Pseudonymous / Anonymous`。任何冲突均以当前产品基线为准。

本原型曾用于回答：三种高风险状态是否形成了清楚的视觉层级。该评审结论只覆盖视觉探索当时的结构，不批准其功能内容。

## 状态

- `?variant=A`：教师 Activity Open；含已取代的多 Activity/旧 Timer 内容，只可观察布局层级
- `?variant=B`：学生 Response Unknown / Locked；只可观察 pending/unknown/locked 的状态层级
- `?variant=C`：Assignment Workspace Changed；Assignment 已延期，仅作历史视觉证据
- 增加 `&capture=1`：隐藏原型标识和底部切换器，供截图使用

页面底部按钮或键盘左右方向键可切换状态。状态之间不是同一页面的视觉备选方案，而是三张独立的高风险状态实例。

## 本地打开

直接使用浏览器打开 `index.html`，例如：

    chromium "file:///home/kk/code/project/Vibe-Coding-Class-Tool/docs/designpowers/prototypes/classroom-state-review/index.html?variant=A"

本原型仅使用 HTML、CSS 和少量本地状态切换 JavaScript，不需要安装依赖或启动服务器。

## 当前使用约束

- 不得以任一 variant 创建产品能力、路由、接口、Schema、Catalog 卡片或验收项。
- 当前实现只可复用其暖白/大学蓝视觉语言、信息层级、状态反馈和无障碍原则。
- Variant A 必须改为唯一 Exit Pulse，且运行时只显示 `+1 分钟`；不得出现其他加时、暂停、重置或提前结束。
- Variant B 的新实现必须使用当前三种参与模式；Anonymous 不能出现可反查学生身份的字段或操作。
- Variant C 不得进入当前导航或占位页面。
- 所有实现均不得用本地状态冒充服务端成功。

正式工程必须依据当前权威文档重新编写，并按响应式、可访问性、真实接口和测试要求产生运行证据。本原型的截图、Playwright 或 Lighthouse 结果不能替代产品证据。
