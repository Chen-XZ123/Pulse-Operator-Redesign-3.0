# A：老师控制权与活动生命周期

本计划与[共同合同](README.md)一起使用。用户已确认 CT-CTRL-001–005 和重开矩阵；TA Werewolf 排除。独立工作区/分支见共同合同。风险为 Critical：并发、匿名隔离、持久投影和恢复。

## 实查覆盖与主文件

| 活动 | 基线事实及改动入口 |
| --- | --- |
| Exit Pulse | `packages/db/src/surveys/commands.ts` 的 lockDueExitPulse 要求 deadline；submitSurvey 两处拒绝截止后提交。 |
| Live Poll | 同文件 lockDueLivePoll 硬性依赖 closes_at。 |
| Learning Signal | 同文件 lockDueLearningSignal，同样需覆盖。 |
| Profile Graph Networking | `packages/db/src/profile-graph-networking/service.ts` reconcileDue/profileDeadlineReached 在读取和写入时可能冻结/推进；已存在新轮 manual_start 和一次性 +30s。 |
| 已有匿名问卷 | `packages/db/src/anonymous/content/service.ts`、`surveys/anonymous-lifecycle.ts`、0036/0037/0043 已有权威 SQL 的 deadline 和单向状态约束；用新迁移替代必要函数，绝不改旧 SQL。 |
| Hand Raise | 无独立 timer，保留既有课堂状态/队列，不臆造生命周期。 |

保留历史 Continuous/A1/v1 的兼容证据，不恢复入口。签到窗口、认证/Display grant、邀请 TTL 不属于 Activity timer。

## 必须完成

- 活动计时只提醒；到零、刷新、重连或旧异步任务都不能关闭仍开放的输入或推进阶段。
- 老师可开始、暂停、恢复、收票、揭示和结束；计时可调整、暂停、恢复、重置及静音。暂停计时仍可参与；暂停活动可查看但不可新增答案/资料/连接。
- 同一尚未完成课堂内重开，保留数据及原有已提交修改规则。Networking 重开保留同 activity/轮次；现有 restart 仍是显式另开新轮。
- 公布结果与收票分离；重开后的旧 final projection/review/publication/export 不冒充新轮最终结果，保留既有快照历史。匿名 Content/Eligibility 不建立新的身份映射。
- 现存未结束 Activity 应使用新老师控制语义；完成历史不改写。不以“只新建有效”遗留当前课堂被 deadline 卡住的问题。与代际兼容相关的迁移策略先独立设计审核。
- 对已公开的普通问卷恢复收集不撤回学生已知信息；新增/变更结果按既有公开策略与版本更新，不能把它伪装成从未揭示的测验。

新增暂停状态需遵循共同合同输入互斥规则：当前顶层 inputActivityAvailable 仅识别既有回调状态，不能直接传入 paused 导致被当作可开另一活动。测试暂停后试开另一活动、另一活动收集中重开，映射 panel 状态兼容基线。

A 拥有 API 生命周期和活动子面板：`apps/api/src/survey/`、`apps/api/src/speed-networking/profile-graph-networking.*`，`apps/web/app/operator/{survey-panel,live-poll-panel,profile-graph-networking-panel,activity-duration-field}.tsx` 及必要 Student/Display 子组件、deadline 组件。保持 panel props，C 负责顶层布局。B 负责模板定义解耦，A 不改模板目录。

## 验证与完成

先使用真实 Operator、两名 Student、Display 和持久数据库跑一条到零仍提交→提前收票→暂停恢复→同轮重开的路径，再扩展到全部适用活动/身份模式。新匿名兼容行为需实际浏览器/跨域 DB 测试，不能以普通问卷代替。

重点断言并发收票/提交、重试幂等、CAS 冲突、旧任务/旧响应、完成课堂拒绝重开、Networking restart 与 reopen 区别。验证撤销权限后陈旧响应不能恢复内容。

测试入口：`packages/db/test/{survey-service,live-poll-service,profile-graph-networking-service,anonymous-scope-authority,anonymous-domain-isolation}.test.ts`；`apps/api/test/{survey.e2e-spec,profile-graph-networking.e2e-spec,anonymous.pg.e2e-spec}.ts`；`tests/acceptance/{ct-s05-anonymous-browser,ct-s07-classroom-loop,fc-g1-classroom-recovery}.test.mjs`；最近 survey-wall-networking browser 套件。以实际文件及 scripts 为准，聚焦后按共同合同做独立审核和 verify/smoke。

交付需有活动覆盖矩阵（每活动前后行为、测试证据），不能只说“timer 已修复”。完整记录接口、迁移、panel 集成点和 B 实例定义读取衔接。分支只本地交付，最终联合验收再检查已删除模板的活动仍可重开。
