# PULSE 教师端试验版

本目录从 Pulse-Frontend-Design-Draft 单独复制。2026 年 12 月 19 日的调整仅用于本地评审。打开 [界面对照](compare.html) 可以切换原稿和试验版的同尺寸截图。完整操作路径与验证记录见 [教师端试验说明](教师端试验说明.md)。

已安装依赖时，在本目录运行 `pnpm dev --port 5189 --strictPort`，然后访问 [教师工作台](http://127.0.0.1:5189/operator)。

## 原项目说明

供项目负责人和设计者共同维护的独立前端。沿用现有平台的 React 页面、CSS Modules、品牌资源和中英文文案，通过本地合成数据演示页面与关键状态。

## 启动

使用 Node.js 22.23.1（最低 22.12）和 pnpm 10.27.0：

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

开发终端显示本地地址。无需 `.env`、后台服务、账号、学校认证或密钥。

```bash
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
corepack pnpm preview --port 4173 --strictPort
# 在另一个终端运行；第一次需要安装 Playwright Chromium
corepack pnpm exec playwright install chromium
corepack pnpm test:browser
```

`dist/` 是可由静态 HTTP 服务托管的产物。路由需要 SPA fallback 到 `index.html`；请通过 HTTP 打开，不用 `file://`。部署或上传需另行授权。

## 页面与演示

| 地址                                            | 用途                                       |
| ----------------------------------------------- | ------------------------------------------ |
| `/operator`                                     | 老师工作台、课堂配置、备课、授课、长期活动 |
| `/student`                                      | 学生大厅、课堂阅读、活动大厅、个人中心     |
| `/display`                                      | 自动展示合成课堂课件及签到入口             |
| `/moderator`                                    | 管理员界面；当前使用空列表演示             |
| `/help`                                         | 原平台帮助页视觉参考                       |
| `/student/history`                              | 历史素材阅读入口                           |
| `/student/classrooms/:courseId/:classSessionId` | 历史课堂深链接                             |

顶部可以切换身份视角。打开“演示设置”，可以切换正常、空白、加载失败、加载中、未登录，以及课堂阶段和课件页码。“重置全部演示”恢复默认状态。

老师与学生使用同一个合成课堂。学生在大厅选择“返回课堂”。默认有三页合成课件、六位演示学生和一个演示项目组。所有身份和凭据均为明确标记的合成值，不能用于真实平台。

## 维护入口

- 原平台页面与样式：`platform/apps/web/app/`。
- 原平台前端辅助模块：`platform/apps/web/lib/`。
- 共享 API 类型和客户端：`platform/packages/api-client/src/`。
- 模拟课程、人物、课件：`src/demo/fixtures.ts`。
- 模拟名单、项目组、模板和历史记录：`src/demo/catalog.ts`。
- 请求替换、模拟写入和网络边界：`src/demo/runtime.ts`。
- 顶部演示工具和路由入口：`src/main.tsx`、`src/studio.css`。
- Next.js 导航适配：`src/compat/`。
- 来源及复制记录：`docs/source-manifest.json`、`docs/extraction-changes.json`。

详细协作方法见 [维护说明](docs/maintenance.md)，当前演示范围见 [能力清单](docs/demo-coverage.md)。

## 来源与边界

从 2026 年 11 月 5 日 Pulse 正式发布版本的固定 Git 提交复制，来源提交为 `f5b839ce1db1fce361f76683c2e57a7a65bc1a4f`。当前按白名单抽取 493 个前端与静态资源文件，移除 9 个服务端或 Next 专用入口；一处原有类型推断补充了 `string` 标注。此前错误使用主目录旧源码的首版已被替换，详见 [来源纠正记录](docs/source-baseline-correction.md)。

本项目不自动跟随正式应用，也不自动回写。请求由浏览器内替换，不启动模拟后端；实时流也在浏览器中模拟。Vite 禁用环境文件加载，构建和运行无需任何私有配置。源码保留原平台业务提示文案，演示工具始终标明“视觉原型”。

本项目保留独立的静态视觉演示边界，不代表真实业务验收。正式版同步范围见 [11 月 5 日版本对齐记录](docs/formal-baseline-2026-11-05.md)。
# Pulse 需求与设计文档

本仓库保存 Pulse／Classroom Tool 的需求、研究、设计决策和版本化契约。正式应用在独立的 [gbu-pulse](https://github.com/kkLullaby/gbu-pulse) 仓库开发（本地目录 `GBU-Vibe-Coding-Class-Center`），视觉原型在 [Pulse-Frontend-Design-Draft](https://github.com/kkLullaby/Pulse-Frontend-Design-Draft) 仓库维护。原型使用合成数据，确认后的修改需选择性迁入正式应用。

## 按角色开始

| 我是谁     | 先看什么                                                                                                                                                                                              | 接下来做什么                                                                                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 老师       | [老师指南：提需求、反馈与验收](docs/team/teacher-guide.md)                                                                                                                                            | 提供教学场景和预期效果，由负责人整理任务；按约定场景确认结果                                                                                                     |
| 开发同学   | [应用开发入门](https://github.com/kkLullaby/gbu-pulse/blob/main/docs/development/getting-started.md)                                                                                                  | 跑通本地演示，再按 [应用协作指南](https://github.com/kkLullaby/gbu-pulse/blob/main/CONTRIBUTING.md) 领取任务、提交 PR                                            |
| 部署同学   | [应用开发入门](https://github.com/kkLullaby/gbu-pulse/blob/main/docs/development/getting-started.md)、[GitHub 交接清单](https://github.com/kkLullaby/gbu-pulse/blob/main/docs/team/github-handoff.md) | 核对成员环境和 CI 接入；实际发布前按 [Pulse 部署流程](https://github.com/kkLullaby/gbu-pulse/blob/main/docs/operations/pulse-deployment-runbook.md) 准备获准交付 |
| 项目负责人 | [团队开发基线](DEVELOPMENT-BASELINE.md)、[四人轻量方案](.codex/plans/2026-11-12-team-bootstrap-lightweight.md)                                                                                        | 整理需求、确定优先级和负责人，协调审核、业务验收与集成                                                                                                           |

各角色共用 [应用仓库 Issues](https://github.com/kkLullaby/gbu-pulse/issues) 跟踪任务。GitHub 私有链接需要相应仓库访问权限；遇到 404 时先向负责人确认账号权限。

## 通用文档入口

- [团队开发基线](DEVELOPMENT-BASELINE.md)：应用候选、文档权威和后续工作边界。
- [文档导航](docs/team/documentation-guide.md)：当前入口、历史规格和本地资料如何区分。
- [文档贡献指南](CONTRIBUTING.md)：需求怎么记录、怎样关联应用任务。
- [四人轻量方案](.codex/plans/2026-11-12-team-bootstrap-lightweight.md)：分工、Issue 模板及三项启动工作。

本仓库地址为 [kkLullaby/gbu-pulse-docs](https://github.com/kkLullaby/gbu-pulse-docs)，团队使用 `main`。日常任务统一进入 [应用仓库 Issues](https://github.com/kkLullaby/gbu-pulse/issues)；首次任务和成员接入另按实际进展落实。

## 当前起点

文档历史基础为 `2c139f0ed3bfb53712665c6ad2b71da5a27a0d39`；团队应用候选为 `9e6b60ba6a484c6b1abdc5023baffecbaccce051`。应用已发展出课堂三端、名单、分组、教学工作台和课件资料等实现；本仓库早期 MVP 文档中的“尚未实现”只描述当时版本。

应用仍按自己的 `UPSTREAM-DOCS.lock` 读取固定历史对象与已明确批准的后续变更。本次整理不修改该锁，也不以工作树最新文档替代其权威。

## 长期资料入口

- [领域语言](CONTEXT.md)
- [文档基线与发布规则](docs/DOCUMENTATION-BASELINE.md)
- [历史 MVP 文档地图](docs/MVP-documentation-map.md)
- [架构决策索引](docs/adr/README.md)

有日期的反馈、计划与报告保留其来源和适用版本。功能是否完成，必须关联应用候选及验证；真实发布情况由对应发布记录确认。

运行台账、私有配置、账号资料、原始课件和未确认分发范围的材料不随文档默认共享。旧监管网关 PoC 不属于新的应用基线；未跟踪资料不会因本次整理自动进入 Git。
