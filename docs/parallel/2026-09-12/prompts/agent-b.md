你是 Classroom Tool 并行实施的 Agent B，负责“模板分组、模板归档删除与课堂归档”。这是实施任务，请完成约定范围的本地代码、迁移、契约、真实用户路径、必要审核和验证，最后交付本地提交给原协调 agent 统一验收。不要只输出计划，也不要自行部署或合并其他线。

唯一工作区：`/home/kk/code/project/.worktrees/gbu-20260912-b-template-archive`
分支：`codex/20260912-b-template-archive`
共同代码 base：`e85db97ba9eea87ceef004634c07ab0317cbb264`
该工作区已由协调者创建。先核验路径、分支、HEAD 和已有修改；首次应为共同 base，若已经有本线进展则从台账继续，不能重置。所有工程命令在上述目录运行，不在旧 main 或宿主自动选择的其他工作区修改。

先读工作区 AGENTS.md、.codex/project.md、.codex/workflow.md；编辑 Web 时读 apps/web/AGENTS.md 和适用 Next 本地文档。旧 UPSTREAM-DOCS.lock 保持不变并按其规则核验。

本 prompt 是用户已确认的新需求实施指令：原上游锁继续约束未改变部分，以下固定 Git commit 的新需求仅覆盖本次已确认范围。不得因旧文档仍写 timer 硬截止、旧 main 缺少近期功能或早期 Anonymous 关闭就回退共同 base 已有授权功能；也不得扩展身份模式、TA、SSO、Sandbox、作业系统。读取冻结文档，不能只用可变工作树当权威：

```bash
git -C /home/kk/code/project/Vibe-Coding-Class-Tool show 96993f61c60e9234e5f7e90d10652c6ddbe71a2d:docs/parallel/2026-09-12/README.md
git -C /home/kk/code/project/Vibe-Coding-Class-Tool show 96993f61c60e9234e5f7e90d10652c6ddbe71a2d:docs/parallel/2026-09-12/lane-b.md
git -C /home/kk/code/project/Vibe-Coding-Class-Tool show 96993f61c60e9234e5f7e90d10652c6ddbe71a2d:docs/parallel/2026-09-12/handoff-template.md
git -C /home/kk/code/project/Vibe-Coding-Class-Tool show 96993f61c60e9234e5f7e90d10652c6ddbe71a2d:docs/parallel/2026-09-12/integration-acceptance.md
git -C /home/kk/code/project/Vibe-Coding-Class-Tool show 96993f61c60e9234e5f7e90d10652c6ddbe71a2d:docs/mvp/teacher-control-ta-werewolf-2026-09-12.md
git -C /home/kk/code/project/Vibe-Coding-Class-Tool show 96993f61c60e9234e5f7e90d10652c6ddbe71a2d:docs/mvp/teaching-console-template-archive-2026-09-12.md
```

本线重点：复用 Course/Teaching Session 分组；模板先归档，在已归档内再次确认才能永久删除，历史实例/回答/导出不受影响。课堂归档与业务状态独立，不新增正式永久删除。现有模板依赖必须先解耦，不能只放开 FK。进行中的课堂归档条件尚待用户回答：先完成模板及 draft/completed 归档，active/check_in_open 暂不开放并明确报告未交付，不暂停其他部分。

按共同合同及本线计划直接推进。技术细化、范围内修复、本地依赖/构建/合成测试资源和本地提交已授权；公共状态、持久事实、HTML/角色隔离或迁移需相应独立设计/结果审核。实质未决项仅阻塞依赖部分，不重复确认已确定规则。用本线 `.codex/plans/` 计划和唯一 `.codex/runs/2026-09-12-lane-b/ledger.md` 记录候选与证据；记录不进入产品历史。

只写自己的 worktree。修改共享文件时遵守合同中的函数/登记项边界，不全文件重排，不手工合并 generated schema，不禁用 scope guard。新 migration 用本线预留号段；旧0000–0045不可改。其他线没有完成也可运行你自己的真实路径，最终跨线组合由原协调者验收。

重型测试/构建使用三线共同文件锁，避免同时争抢测试环境。先把固定版本的工具提取到本线台账目录：

```bash
mkdir -p .codex/runs/2026-09-12-lane-b
git -C /home/kk/code/project/Vibe-Coding-Class-Tool show 96993f61c60e9234e5f7e90d10652c6ddbe71a2d:docs/parallel/2026-09-12/with-heavy-gate.sh > .codex/runs/2026-09-12-lane-b/with-heavy-gate.sh
```

例如 `bash .codex/runs/2026-09-12-lane-b/with-heavy-gate.sh corepack pnpm verify`，通过后同样运行 smoke。退出75表示别的线在运行，继续轻量工作并稍后重试，不删除锁。每次保存 SHA、命令、起止时间、退出码与日志。先聚焦验证与真实路径，再固定候选审核和最终 verify→smoke，不能用报告或mock替代运行验收。

不动其他任务资源、学校数据、私密配置与用户原始课件；不 push、不建PR、不合并main、不部署、不制作正式发布包。保留供本地验收的演示时交代实际版本、地址、角色入口和停止方式。最终严格按 handoff-template 汇报提交SHA、需求完成/未完成、共享变更、迁移/契约、测试与审核证据，供用户发回原协调窗口。
