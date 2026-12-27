# Classroom Tool 当前产品工作基线

> 2026-09-12 并行开工准备：[三线交接包](../parallel/2026-09-12/README.md) 固定 A 老师控制权、B 模板与归档、C 授课工作台的共同代码基线、边界和验收。TA 老师新设计已收到，用户明确暂不实施，覆盖下文此前的“等待老师反馈”状态。


> 2026-09-12 后续决策：[统一授课工作台、模板分组与归档管理](teaching-console-template-archive-2026-09-12.md) 已由项目方确认。模板仅在归档后再次确认才能永久删除；课堂本轮只增加归档与恢复。TA Werewolf 等待老师反馈。本次仅文档更新，尚未实施。


> 2026-09-12 局部需求更新：[老师控制权与 TA Werewolf 冻结决策](teacher-control-ta-werewolf-2026-09-12.md) 是本次计时、重开与游戏范围的优先依据，替代下文相冲突的旧计时限制；TA 游戏仅保留项目方方案，现等待老师反馈，暂不实施；不替代其他范围。需求已确认不等于实现、运行验证或学校批准，细节建议与未决项见该文 C 节。


> 2026-08-25 增补：本文保留 2026-08-14 老师窄范围事实；项目方后续本地首课互动授权见 [`first-class-interaction-scope-addendum-2026-08-25.md`](first-class-interaction-scope-addendum-2026-08-25.md) 与 ADR-0022。二者不得被误述为老师或学校批准。

> 状态：2026-08-14 老师最新意见已回写
> 权威入口：[`teacher-confirmed-scope-resolution-2026-08-14.md`](teacher-confirmed-scope-resolution-2026-08-14.md)

## 1. 来源继承规则

1. 老师原始 `MVP-range.docx` 保留原始证据地位；
2. 反馈摘要不冒充逐字原件；
3. 2026-09-01 Scope 附件保留输入证据；
4. 项目方转述的同次老师后续意见晚于附件，冲突时以后续意见为准；
5. ADR-0021 与审批登记是当前开发解释；
6. 设计、代码和运行证据不能反向伪造老师来源。

## 2. 当前范围

2026-09-01 MVP 只包含：

- Admin/Teacher 共用 Operator Web 和权限集合；Student 响应式 Web；只读课堂大屏；
- Course、Roster、WeCom Account/Session；
- 每 10 秒更新的动态 QR、20–30 秒兑换宽限、显式 Check-In 和学生成功回执；
- ClassSession 与 DisplayGrant；
- 可配置 Survey Core 和当前唯一用途 Exit Pulse；
- single/multiple choice、scale、ranking、free text；
- Identified/Pseudonymous/Anonymous 与结果可见性分离；
- Timer 仅重复 `+1 分钟`；
- Frozen Result、身份裁剪导出、删除与恢复；
- 200+1+1、20–30 真机、可访问性和运行证据。

## 3. 当前闭环

```text
创建课堂 → 动态 QR → OAuth → 确认签到 → 学生成功回执
→ 配置/打开 Exit Pulse → 提交/截止/+1 → 审核/发布
→ closed → completed/revision 1 → 导出/删除
```

扫码/OAuth 不自动写签到。Exit Pulse 不是固定一题；Open 时冻结题目、参与模式、可见性和截止。

## 4. 延期

- Speed Networking：未来 Identified、默认隐藏姓名、无个人排名；
- Digital Hand Raise：未来优先并入 Classroom Social Feed；
- Learning Difficulty Signal、Anonymous Questions、Live Poll/Voting、Answer Wall、Speed List、Random Student Selection；
- Assignment、手工上传、Sandbox/Snapshot/Artifact；
- ProjectTeam/WorkMode UI，等待计算机科学导论课程调研；
- 录音、AI 评价、评分、学生画像、教师 Copilot。

Answer Wall 当前未获老师理解和接受；旧路线只作历史候选。

## 5. 当前开发 Slice

2026-08-14 老师窄范围主线为 CT-S00–CT-S05、CT-S07、CT-S15、CT-S16、CT-S19；当时 CT-S06、CT-S08–CT-S14、CT-S17–CT-S18 为 Deferred。项目方后续依据 ADR-0022 仅恢复 CT-S06、CT-S08、CT-S10、CT-S12 作为本地首课试点。

G1 是 Exit Pulse 功能闭环与合成删除；G2/G3 当前不适用；G4 是真实试点准入申请就绪。

## 6. 未产生的证据

产品代码、OpenAPI、数据库迁移、WeCom 实际环境、Anonymous 隔离测试、200 人压测、真机、删除恢复、可访问性、告警和学校批准均尚未产生。当前文档只证明边界已经可执行。
