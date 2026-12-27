# 三线并行实施交接包

状态：2026-09-12 前期准备；用户负责打开三个 agent 窗口，原协调者负责回收与统一验收。此包不启动三条产品实施，也不创建额外用户任务。

## 共同基线与需求权威

- 应用仓库：`/home/kk/code/project/GBU-Vibe-Coding-Class-Center`。
- 共同应用 base：`e85db97ba9eea87ceef004634c07ab0317cbb264`，来自已有 `codex/classroom-survey-networking-20260911` 分支。它包含旧 main `5dc76bb`，已核验祖先关系。不得从落后的 main 重新开发。
- 应用候选保留近期教学分组、匿名问卷、设备大屏连接、手动签到、问卷墙和 Networking 多轮功能。`.codex/project.md` 中更早的“Anonymous 关闭”不能用来删除已获后续任务授权的代码；本轮仅保持现有身份模式的功能一致，不增加身份模式或扩大数据可见性。
- 原 `UPSTREAM-DOCS.lock` 不改；2026-09-12 已执行验证，24 个必需 Git blob 一致。锁定旧产品来源按其 read_command 读取。
- 本包连同[老师控制权](../../mvp/teacher-control-ta-werewolf-2026-09-12.md)、[工作台和归档](../../mvp/teaching-console-template-archive-2026-09-12.md)是用户当前明确决定的局部增补。派发 prompt 会固定包含这些文件的文档 commit，以 Git 对象读取，不能只读可变工作树或假称已更新旧锁。
- TA Werewolf：老师文件已收到，用户随后明确“先不做”。原投票方案仅为历史讨论，新老师路线也未授权实施。本轮完全排除游戏、分组搜索、奖励及作业系统。

## 已核验的基线证据

只读检查主应用台账中的 `final-verify10.json`、`final-smoke02.json`：SHA 均为 e85db97，退出码均为 0；分别于 2026-09-11 06:24:24 UTC 和 06:33:24 UTC 结束。这是前序候选证据，不是本轮重新执行，也不替代新分支验收。不据此声称当前学校部署版本或容量已经认证。

共同 base 已提交文件干净；已有工作区、未跟踪 `.scratch/`、`docs/from_teacher/`、output 和私密运行证据不属于本次清理范围。

## 三条工作线

| 线 | 预建工作区 | 分支 | 计划 |
| --- | --- | --- | --- |
| A | `/home/kk/code/project/.worktrees/gbu-20260912-a-teacher-control` | `codex/20260912-a-teacher-control` | [A 计划](lane-a.md) |
| B | `/home/kk/code/project/.worktrees/gbu-20260912-b-template-archive` | `codex/20260912-b-template-archive` | [B 计划](lane-b.md) |
| C | `/home/kk/code/project/.worktrees/gbu-20260912-c-teaching-console` | `codex/20260912-c-teaching-console` | [C 计划](lane-c.md) |

三线工作区从同一 base 创建。每个 agent 只写自己的工作区；不得切换主目录分支、写其他线文件、自行 cherry-pick 其他线或合并 main。用户将 prompt 交给相应 agent 后，授权该线在本地完成实施、必要诊断、测试、独立审核和本地提交；不重复审批已确认产品方向。新增实质产品问题只暂停依赖部分。

## 修改所有权和集成规则

- A 独占活动 timer/lifecycle、提交许可、暂停/恢复/同轮重开及相关子面板。
- B 独占模板目录/分类/归档/删除、实例定义自包含与历史读取解耦、课堂归档列表。
- C 独占新课件与呈现状态、Console 顶层布局、Display 顶层内容选择、课件 SDK。
- `operator-workspace.tsx` 顶层结构只有 C 重排。A 保持活动子组件 props，B 交付独立 `class-session-library.tsx`（建议名）及最小接线补丁；B 可在自己分支接线以完成真实验收，但不得重排全页。最终协调者把 B 的局部接线整合进 C 布局。
- `surveys/commands.ts` 不是三线任意重构入口：A 改活动命令与提交；B 改模板 CRUD、实例定义快照衔接。快照读取/模板解耦由 B 定义，A 重开不重新依赖可删除的模板；不得独立创建两套定义真相。
- `class-sessions/service.ts`：B 只新增归档/list 元数据，C 只接入必要的公开呈现投影，A 仅在确需时修改活动完成约束。新逻辑尽量进独立模块，保留课堂事务权威。
- `openapi.json`、api-client index、db index/schema exports、app.module、i18n、migration meta、scope pins 为共享登记面。在各自隔离分支内仅改该线条目；禁止全文件格式重排/覆盖。交付列出具体新增 schema/operation/export/翻译前缀。统一验收时由协调者做语义合并，再重新 bundle/generate，不手工合并生成文件。
- 三线各自拥有的翻译/新增类型使用明确前缀 `teacherControl`、`libraryArchive`、`teachingConsole`，现有公开接口如需破坏性变更需兼容并列出消费者。

## 核心跨线契约

1. 课堂业务 `state` 仍为既有状态；归档是独立元数据，不能充当 complete/reopen。进行中归档条件见 B 当前状态说明。
2. timer 到零不关闭 Activity；presentation 切换不开始/结束/暂停 Activity。展示画面可以和当前收集活动不同，学生输入只由业务状态决定。
3. 恢复归档不重开课堂。Networking reopen 保留同一轮；restart 显式创建新轮并保留旧事实。
4. 实例定义独立于模板目录寿命；删除模板不得改变题目、选项、回答、结果、导出或已允许的重开。A 用实例事实推进生命周期，B 拥有自包含定义方案。A 独立分支先复用共同 base 的 configuration_snapshot/source helper，不引用 B 尚未落地模块；最终协调者接入 B 公共解析器并验收删除后重开。
5. 老师备注和未公开结果不能进入大屏响应；Console 预览使用与 Display 同源的公开内容模型，不能直接把 Operator 全量响应喂给公共渲染器。
6. 新增 Survey pause 仍占用开放期的学生输入槽；Networking paused 沿用既有占用规则。resume/reopen 通过服务端输入互斥检查，locked/closed 释放沿用既有规则，不强加必须 end 的新限制。A 将新状态映射到兼容 panel callback 或明确输入许可，不把 paused 当 idle；C 不按正在展示什么判断能否启动另一活动。
7. C 保持现有活动子面板的 `onPresentationStateChange` 等公开 props，展示状态独立于活动状态；接入 A 新能力属于最终集成，不重写其实现。

## 迁移安排

共同 base 最后 migration 为 `0045_survey_wall_presentation_expand`。旧 0000–0045 全部字节保持不变。

- A 新 SQL 文件号段 0046–0055，series `teacher-control`。
- B 新 SQL 文件号段 0056–0065，series `template-class-archive`。
- C 新 SQL 文件号段 0066–0075，series `teaching-console`。
- 号段是防重名预留，不创建占位 migration。每条分支的 journal `idx` 仍从既有末尾连续排列，不要求等于文件数字前缀。新 `when` 使用 `1790640000000 + (文件数字前缀 - 45) * 1000`，同文件单一 entry。
- 独立分支只依赖共同 base，不引用另一线尚未存在的表。合并时协调者按 A→B→C 顺序整合实际条目并重排新 entry 的 idx，核对 phase-policy 与 schema generation；不取某条分支生成清单整体覆盖其他线。
- 此策略只适用于本次尚未正式交付的增量：各线只在自己的可丢弃合成 DB 运行，不能拿某线数据库直接升级为联合候选，更不能部署；最终从 e85db97 合成旧数据升级到联合 schema 重新验收。
- 必要的 schema generation/old-writer retirement 由各线论证并在统一集成时协调，不以过 gate 为由降低代际或放松角色隔离。超出预留号段须报告协调者，不侵占他线。

## 资源与检查

各线使用唯一测试 run prefix、Compose project、数据库和对象前缀；不得共享开发 DB/Redis/MinIO 数据。动态端口优先；若需固定预览端口，A 18510、B 18520、C 18530，绑定前检查，冲突则改未占用端口并记录，不停他人服务。不使用 main/output 中既有私密 env 或学校数据。

已有 18410、18412、18418 等演示及所有不属于本任务的服务均保留。大型 verify、smoke、镜像构建、资源密集的多浏览器集成套件在三线之间用同一主机文件锁串行；编码、轻量类型检查/单测仍可并行。锁目录在 `/home/kk/code/project/Vibe-Coding-Class-Tool/.codex/runs/2026-09-12-parallel-prep/`，具体命令见派发 prompt。

每线先跑有意义的聚焦测试与真实用户路径，再独立结果审核；按应用规则在固定候选 `corepack pnpm verify` 通过后运行 `corepack pnpm smoke`。必须记录原始命令/输入/SHA/时间/退出码与日志。最终三线合并后仍需统一验收；各线通过不代表合并通过。scope 只允许明确功能和精确已审条目，不能禁用守卫、扩大通配或用更新哈希掩盖未知变化。

## 交付与授权

每线交付本地提交 SHA、变更及共享文件清单、migration/operation 清单、聚焦和全量检查证据、独立审核结论、演示地址/角色/版本/停止方式、遗留项。使用[交付模板](handoff-template.md)。单一运行台账在各自应用工作区 `.codex/runs/2026-09-12-lane-<a|b|c>/ledger.md`，不提交私密台账。

本轮不授权 push、PR、学校部署、生产数据迁移/删除、发布包交付或合并 main。协调者收到三份结果后再做临时集成与统一验收，目标分支实际合并仍按用户明确授权执行。
