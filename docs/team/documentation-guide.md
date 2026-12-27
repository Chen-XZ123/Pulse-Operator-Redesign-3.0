# 文档导航与历史范围

本页把团队入口与历史资料区分开，避免从旧文档的“当前状态”判断新版本。首次加入先看 [首页的角色导航](../../README.md#按角色开始)。跨仓库私有链接需要相应访问权限。

| 要解决的问题               | 阅读位置                                                                                                                                                                                                        |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 团队从哪个版本开始         | [开发基线](../../DEVELOPMENT-BASELINE.md)                                                                                                                                                                       |
| 四个人怎么分工             | [轻量方案](../../.codex/plans/2026-11-12-team-bootstrap-lightweight.md)                                                                                                                                         |
| 需求怎么维护               | [文档贡献指南](../../CONTRIBUTING.md)                                                                                                                                                                           |
| 老师如何提需求、反馈与验收 | [老师指南](teacher-guide.md)                                                                                                                                                                                    |
| 正式代码如何运行           | [应用首页](https://github.com/kkLullaby/gbu-pulse#readme)、[开发入门](https://github.com/kkLullaby/gbu-pulse/blob/main/docs/development/getting-started.md)                                                     |
| 如何领取任务、提交 PR      | [应用协作指南](https://github.com/kkLullaby/gbu-pulse/blob/main/CONTRIBUTING.md)、[应用 Issues](https://github.com/kkLullaby/gbu-pulse/issues)                                                                  |
| 环境、CI 和发布如何交接    | [GitHub 交接清单](https://github.com/kkLullaby/gbu-pulse/blob/main/docs/team/github-handoff.md)、[Pulse 部署流程](https://github.com/kkLullaby/gbu-pulse/blob/main/docs/operations/pulse-deployment-runbook.md) |
| 前端设计稿在哪里           | [Pulse-Frontend-Design-Draft](https://github.com/kkLullaby/Pulse-Frontend-Design-Draft)：独立视觉原型，确认后选择性迁入正式应用                                                                                 |
| 历史术语、规格与决策       | [CONTEXT](../../CONTEXT.md)、[ADR](../adr/README.md)、[MVP 地图](../MVP-documentation-map.md)                                                                                                                   |

## 如何判断资料状态

日期代表记录时间，不能单凭较新日期覆盖已锁定需求。应用的 `UPSTREAM-DOCS.lock` 指定不可变对象；后续明确批准的变更由相应任务和证据说明。

- 历史规格中的阶段范围保留原意，不批量改成“已完成”。
- 历史报告中的 PASS 只对该候选和检查范围有效。
- 早期监管网关材料属于独立交付线，不能当作 Pulse 当前实现。
- `archive/superseded` 为历史来源，不是当前开发入口。
- 未跟踪的反馈、研究、原型和运维资料需逐项确认共享范围后再纳入，不整目录上传。

新成员先读当前入口，再按实际任务查历史材料，不要求通读全部旧计划。
