# B：模板分组与归档管理

本计划与[共同合同](README.md)一起使用。按 CT-TEMPLATE-001–004、CT-ARCHIVE-001–003 实施。风险为 Critical：模板删除、实例历史、归档并发及迁移。

## 现状已核验

- 创建课堂为 Course → Session（`teaching_group_id`，`course_teaching_group`）→ Week（正整数）。分组来源为 `class-sessions/service.ts:listTeachingGroups` 和 `GET /v1/operator/courses/:courseId/teaching-groups`；UI 为 `class-session-create-form.tsx`。
- 模板当前仅 course scope。创建课堂的 Session 是教学组，不是学生 project_group 或行政班。分组实现选 Course/Teaching Session；Week 保持课堂元数据，不强绑可复用模板，这是本次实现解释而非用户新增要求。旧模板保留“未分组”兼容入口，不静默归到默认组。
- 候选已有模板删除 UI/API，`deleteSurveyDefinition` 因被使用的模板 FK 返回 `survey_definition_in_use`。新任务是把它改成“先归档，再次确认永久删除且保留历史”。
- `exit_pulse_instance_definition_fk`、`live_survey_instance_definition_fk` 连接模板；question 随模板 cascade。lobby 实例 `configuration_snapshot` 可为 null，部分历史/display query 仍 INNER JOIN 模板。必须处理这些依赖。
- 课堂 state 为 draft/check_in_open/active/completed，没有 archive。保留现有非production synthetic治理删除，不扩大到正式课堂，也不删除其验收工具。

## 必须完成

1. 模板按教学组创建/筛选，复用现有有效组选择和 course 授权校验。旧模板明确显示未分组且可正常使用。分类不暗中增加跨组使用权限限制；不能以分类误改变原 course 内模板共享语义。
2. 模板归档后默认列表隐藏，已归档可恢复；picker 和后端创建新问卷都拒绝已归档模板。归档/使用并发在事务边界裁决。
3. 只有已归档模板可经再次明确确认永久删除。历史实例必须自包含题目、选项、类型与必要元数据；先补齐 lobby/进行中/已结束的定义，再安全解除依赖。不可只放开 FK，也不能用可恢复的隐藏模板冒充永久删除。
4. A 的重开读取实例定义，不依赖已删除模板；B 拥有实例定义解析的公共实现与兼容衔接。保留回答、结果、导出、问题标题和标签以及匿名已有隔离语义。
5. 课堂归档/恢复独立于业务 state，默认隐藏、归档区可读可恢复，保留签到/活动/回答。恢复不重新激活已结束课堂，不增加正式永久删除入口。

### 进行中课堂归档：等待一项明确回答

原讨论中“先结束再归档”仍只是建议。协调者已向用户询问，收到后会在派发时更新本节。若派发时仍未回答：可完成模板和 draft/completed 课堂归档/恢复，暂不实现 active/check_in_open 的归档动作，明确报告这两个状态未交付；不能因这一点暂停整条工作线或声称完整归档已验收。不得让归档隐式 complete。

## 所有权与入口

独占模板 builder、template picker、新 `template-lifecycle` 和 `class-session-archive` 模块（具体命名可调整）、独立管理列表组件。`surveys/commands.ts` 只改模板 CRUD/实例定义快照接入；A 拥有状态命令。API 原控制器只做最小接线。`operator-workspace.tsx` C 拥有顶层，B 只接入独立列表组件，不全页重排；记录补丁供最终整合。

其他入口：`packages/db/src/surveys/{queries,repository,types}.ts`、`schema-survey.ts`、`schema-class-session.ts`、`class-sessions/service.ts:listClassSessions/getClassSession`；`apps/web/app/operator/{survey-template-builder,activity-template-picker,operator-client}`；`apps/api/src/{survey,class-session}`。

## 验证与完成

独立审核实例定义解耦/迁移设计后，先贯通创建模板→分组→应用到两个课堂→归档→拒绝新使用→确认删除→历史仍可读/导出。至少覆盖 lobby、open、closed 与多个活动引用；不要只验证一个从未使用的模板。

测试课程越界、无效组、旧模板、归档/恢复幂等、非归档删除拒绝、创建与归档/删除并发；归档列表恢复不改变课堂状态。真实浏览器验证确认弹窗、焦点恢复、列表/选择状态。

现有起点：`packages/db/test/{survey-service,survey-migration-compatibility,teaching-group-migration,class-session,class-session-acceptance}.test.ts`，`apps/api/test/{survey.e2e-spec,class-session.e2e-spec}.ts`，`tests/acceptance/fc-g1-survey-template-browser.test.mjs`。更新已使用模板删除拒绝的旧期望时保留相应历史完整性断言。

按共同合同做必要独立审核、verify/smoke 与真实持久化路径，提供归档条件状态、schema变化、A/C 接线点及验收证据，不自行集成其他分支。
