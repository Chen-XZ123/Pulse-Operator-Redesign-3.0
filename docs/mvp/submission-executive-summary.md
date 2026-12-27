# Classroom Tool MVP 开发基线执行摘要

> 2026-08-25 项目方增补：既有老师窄范围闭环之后，另行授权本地首课互动包。范围、状态和非生产声明见 [`first-class-interaction-scope-addendum-2026-08-25.md`](first-class-interaction-scope-addendum-2026-08-25.md) 与 ADR-0022。

> 状态：2026-08-14 老师最新意见回写；产品代码与运行证据尚未产生
> 目标：2026-09-01
> 权威范围：[`teacher-confirmed-scope-resolution-2026-08-14.md`](teacher-confirmed-scope-resolution-2026-08-14.md) / [`ADR-0021`](../adr/0021-september-2026-narrow-scope-and-participation-modes.md)

## 1. 一句话定义

Classroom Tool 2026-09-01 MVP 是当前教学平台中的课堂模块：200 名学生通过每 10 秒更新的 QR 和企业微信进入课堂，主动确认签到并在本人设备看到服务端成功事实，随后完成一份可配置 Exit Pulse；Admin/Teacher 在同一 Operator Web 查看获准结果、导出、完成课堂和删除。

## 2. 当前交付范围

- Admin、Teacher、Student 三种产品模式；Admin/Teacher 使用同一权限集合和界面，课堂大屏为只读授权入口；
- Account、WeCom、Course/Roster、服务端 Session 与跨 Course 隔离；
- 10 秒动态 QR、20–30 秒兑换宽限、OAuth 跨桶和独立显式 Check-In；
- Student 成功页显示 present/late 与服务端记录时间；
- 可配置 Survey Core：单选、多选、量表、排序、自由文本；
- Exit Pulse 是 Survey Core 的当前唯一用途；
- Identified、Pseudonymous、Anonymous 三种参与模式，与结果展示策略分离；
- Timer 只有可重复、幂等的 `+1 分钟`，无暂停/继续/重置/提前结束；
- Frozen Result revision 1、身份裁剪导出、DisplayGrant、删除与恢复边界；
- 200+1+1 容量、20–30 真机、可访问性、告警和运行手册。

## 3. 当前不交付

在 2026-08-14 老师窄范围中，其他六个 Activity、Digital Hand Raise、Random Student Selection、Assignment、文件上传、Sandbox/Snapshot/Artifact、ProjectTeam UI、评分/AI 评价、录音、学生画像和教师 Copilot 全部延期。ADR-0022 后续仅恢复 Speed Networking、Digital Hand Raise、Learning Difficulty Signal 和 Live Poll/Voting 作为项目方本地首课试点。

Speed Networking 未来采用 Identified，但同伴、大屏和默认聚合隐藏姓名，且无个人排名。Digital Hand Raise 后续优先并入 Classroom Social Feed。Answer Wall 因老师认为当前说明不够清楚而返回需求澄清。Assignment 等计算机科学导论课程调研后再确定个人/项目小组和共同提交。

## 4. 开发顺序

```text
CT-S00 → CT-S01
              ├→ CT-S02 ─┐
              └→ CT-S03 ─┴→ CT-S04 → CT-S05 ─┐
                         └────────────→ CT-S16 ├→ CT-S15 → CT-S07 → G1
                                              ┘

G1 → CT-S19 → G4
```

CT-S09、CT-S11、CT-S13–CT-S14、CT-S17–CT-S18 保持 Deferred，不阻断首课试点 Gate，也不得提前进入 OpenAPI、Schema 或导航。CT-S06、CT-S08、CT-S10、CT-S12 只按 ADR-0022 的有界范围恢复。

## 5. 发布门槛

- G0：文档、ADR、Slice、追踪和契约一致；
- G1：动态签到、Survey Core、Exit Pulse、导出与功能删除闭环；
- G2/G3：分别保留给未来 Activity/Assignment，当前不适用；
- G4：正式 WeCom、三种模式治理、删除/恢复、200 人容量、真机、可访问性、告警和第二操作员证据齐备，可提交学校准入申请。

容量最低门槛：签到成功至少 99%，非预期失败低于 1%，Survey 提交 p95 低于 1.5 秒，大屏 3 秒内更新，已确认事实零丢失/重复，跨课堂与 Anonymous 身份泄露为零，连续运行 90 分钟无漂移或资源耗尽。

## 6. 仍非实现证据

技术 ADR、视觉原型和本次文档回写只证明边界已经可开发，不证明代码、部署、容量、安全、真机或学校批准。真实证据必须由独立应用仓库实现后回写追踪矩阵。
