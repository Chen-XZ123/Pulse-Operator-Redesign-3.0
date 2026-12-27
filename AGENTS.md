# PULSE 视觉原型

本项目为纯前端、合成数据的独立视觉原型。不得连接真实业务 API、学校认证或导入真实用户与凭据。不得读取或复制源应用的私有配置、环境文件及备份。

- `platform/` 是从原平台复制的前端，尽量保留原组件和样式；来源见 `docs/source-manifest.json`。
- `src/demo/` 拥有模拟数据、演示状态和请求边界。所有模拟写操作只影响本浏览器，不代表真实业务结果。
- `src/compat/` 是脱离 Next.js 服务端的适配层；禁止恢复服务端代理。
- 原应用不自动接收此处修改。设计确认后按 `docs/maintenance.md` 人工选择性回迁。
- 运行 `pnpm typecheck`、`pnpm test`、`pnpm build` 和 `pnpm test:browser` 后交付；保留浏览器演示资源及证据。
- 保护源仓库和其他任务资源。不得 push、部署或上传，除非另获具体授权。

## 本地视觉设计约定（用户于 2026-11-07 确认）

- 视觉稿遵守 docs/design-system/PULSE-DESIGN-SYSTEM-CONTEXT.json（1.1）；已确认规则优先，标为补充的内容不视为已确认。
- 教师端仅做电脑端视觉调整和验收；学生端覆盖电脑、平板、手机。
- 本轮仅修改前端视觉稿，不改变业务、认证和真实数据行为。
# 本仓库 Agent 补充约束

保留用户提供的全局工作约定及项目领域约束。

## Pulse 部署入口

涉及 Pulse / pulse-dev 制包、上传、升级或迁移，必须先读应用仓库的 应用仓库 `GBU-Vibe-Coding-Class-Center` 内的 `docs/operations/pulse-deployment-runbook.md`（Pulse 固定部署流程），再读本次获批计划和唯一台账。默认复用最近成功发布的 app-only 控制器并做最小必要改造，先核准生产现状；禁止把例行部署自行扩大为部署框架重写。本仓库只保留入口引用，不复制另一份部署流程；授权与密钥禁读规则继续有效。

## 密钥文件禁读（2026-10-08 用户明确要求）

- Agent 禁止读取、检索、复制、下载、上传、展示或记录真实密钥及文件内容；不得要求用户把 Key 发到聊天。Key 仅由用户在自己的交互终端隐藏输入。
- 禁读本仓库及相邻应用仓库的真实 `.env` / `.env.*`（公开 `*.env.example` / `.env.example` 模板除外）、`formal.env`、`pulse-dev.env`、`IAAA.key` / `iaaa.key`、`secrets/`、`private/`、`private-*`、全部私有配置备份、`**/*-private.json` 和包含完整容器环境变量的诊断快照。
- 服务端禁读 `/home/dwq/pulse-dev/private*/**`（含 `private-iaaa-production/iaaa-key.env`）、`/opt/gbu-pulse*/private*/**`、`/opt/gbu-classroom-functional/private/**`，以及其他实际认证 Key、环境配置及备份。仅允许查看存在性、路径、权限、属主等元数据。
- 禁止从原始 `docker inspect`、展开的 `docker compose config`、`env` / `printenv`、进程环境、日志或追踪间接获取秘密；不得通过读取后脱敏、长度/哈希/布尔检查绕过禁读。
- 可以阅读无真实秘密的源码、公开模板和导入脚本。用户自行运行的导入程序可在服务器内处理私有文件，但不得将 Key 放进命令参数、历史、Git、聊天、日志或输出。Agent 不执行真实 Key 导入；启用、重启和部署须有对应授权。
- 安全测试仅限本任务新建且明确标记的合成凭据；不得将真实私有文件当作合成测试输入。
- 应用仓库的同步规则见本机 `GBU-Vibe-Coding-Class-Center` checkout 内的 `AGENTS.md`；先定位实际工作区，不依赖维护者的个人绝对路径。这些是 Agent 行为约束，不是操作系统权限隔离；不得通过更换工具或访问路径绕过。
