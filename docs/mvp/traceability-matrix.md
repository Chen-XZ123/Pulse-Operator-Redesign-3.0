# Classroom Tool MVP 追踪矩阵

> 2026-09-12 并行开工准备：[三线交接包](../parallel/2026-09-12/README.md) 固定 A 老师控制权、B 模板与归档、C 授课工作台的共同代码基线、边界和验收。TA 老师新设计已收到，用户明确暂不实施，覆盖下文此前的“等待老师反馈”状态。


> 2026-09-12 后续决策：[统一授课工作台、模板分组与归档管理](teaching-console-template-archive-2026-09-12.md) 已由项目方确认。模板仅在归档后再次确认才能永久删除；课堂本轮只增加归档与恢复。TA Werewolf 等待老师反馈。本次仅文档更新，尚未实施。


> 2026-09-12 局部需求更新：[老师控制权与 TA Werewolf 冻结决策](teacher-control-ta-werewolf-2026-09-12.md) 是本次计时、重开与游戏范围的优先依据，替代下文相冲突的旧计时限制；TA 游戏仅保留项目方方案，现等待老师反馈，暂不实施；不替代其他范围。需求已确认不等于实现、运行验证或学校批准，细节建议与未决项见该文 C 节。


> 状态：2026-08-25 首课互动增补；既有实现证据由独立应用仓库维护

| Requirement ID             | 需求                                                                  | 来源/决定                        | Development Slice                                 | Decision Gate        | 验收证据                                                                      | 当前状态                               |
| -------------------------- | --------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------- | -------------------------------------- |
| CT-MVP-ENG-001             | 正式 Turborepo/Next/Nest/Postgres/OpenAPI 基础                        | ADR-0002/0018                    | CT-S00                                            | CT-S00 退出（非 G0） | build/type/migration/contract                                                 | 设计完成，待实现                       |
| CT-MVP-CMD-001             | 事务、幂等、版本、Outbox                                              | ADR-0018/0019                    | CT-S01                                            | G1                   | 并发/重试/故障注入                                                            | 设计完成，待实现                       |
| CT-MVP-AUTH-001            | Account、Membership、Roster、PostgreSQL Session                       | ADR-0010/0018/0021               | CT-S02                                            | G1/G4                | 权限、停用、CSRF、会话恢复                                                    | 设计完成，待实现                       |
| CT-MVP-ROLE-001            | Admin/Teacher 共用 Operator 权限，Student 隔离                        | 老师最新意见、ADR-0021           | CT-S02                                            | G1                   | 权限矩阵、跨 Course 负面测试                                                  | 已决定，待实现                         |
| CT-MVP-REALTIME-001        | SSE 失效通知、REST 恢复、Redis 可丢失                                 | ADR-0019                         | CT-S03                                            | G1                   | Redis 清空、SSE 丢失/重连                                                     | 设计完成，待实现                       |
| CT-MVP-QR-001              | QR 每 10 秒轮换，20–30 秒兑换宽限                                     | 老师最新意见、ADR-0010/0021      | CT-S04                                            | G1/G4                | 时间桶、跨桶 OAuth、200 人集中兑换                                            | 已决定，待实现                         |
| CT-MVP-CHECKIN-001         | 认证不自动签到，Student 显式 Check-In 并显示服务端成功时间            | ADR-0010/0021                    | CT-S04                                            | G1                   | present/late、重复、弱网、成功回执                                            | 已决定，待实现                         |
| CT-PILOT-CHECKIN-002       | active 后 30 分钟按服务端时间自动关闭迟到签到，正常教师流程无手动结束 | 项目方 2026-08-25、ADR-0022      | Goal 1 / CT-S04 extension                         | 首课试点             | 边界时刻、worker 延迟、重连、无手动主操作                                     | 已授权，待实现                         |
| CT-PILOT-REALTIME-002      | 教师推进后 Student/Display 自动 SSE→REST 收敛                         | 项目方 2026-08-25、ADR-0022      | Goal 1 / CT-S03 extension                         | 首课试点             | 阶段推进、掉线重连、无手工刷新                                                | 已授权，待实现                         |
| CT-MVP-DISPLAY-001         | DisplayGrant 只读大屏与撤权                                           | ADR-0011/0021                    | CT-S04                                            | G1                   | 权限、撤销、投影裁剪                                                          | 设计完成，待实现                       |
| CT-MVP-DELETE-001          | Session 功能删除与正式 Clean Backup Epoch                             | ADR-0005                         | CT-S04 / CT-S19                                   | G1 / G4              | 在线失效、Journal、备份清理、恢复重放                                         | 决策关闭，待证据                       |
| CT-MVP-SURVEY-001          | 可配置 Survey Core，五种题型                                          | 老师 Scope、ADR-0021             | CT-S05                                            | G1                   | 配置/题型/冻结/版本测试                                                       | 已决定，待实现                         |
| CT-PILOT-TEMPLATE-001      | Course 范围可复用 Survey 模板；逐题添加、题型可重复                   | 项目方 2026-08-25、ADR-0022      | Goal 1 / CT-S05 extension                         | 首课试点             | 增删排序、保存/复制/重载、Open snapshot 不变                                  | 已授权，待实现                         |
| CT-MVP-MODE-001            | Identified/Pseudonymous/Anonymous 与展示分离                          | 老师 Scope、ADR-0021             | CT-S05                                            | G1/G4                | 存储/查询/日志/导出隔离                                                       | 已决定，待实现                         |
| CT-MVP-ANON-001            | Anonymous 盲签资格与内容不可连接                                      | 老师 Scope、ADR-0003/0021        | CT-S01 / CT-S05 / CT-S19                          | G1/G4                | 标准盲签向量、双域/无 Cookie 入口、配对攻击、重复/崩溃恢复、日志/导出泄露为零 | 协议已接受，待套件评审、实现与安全证据 |
| CT-MVP-TIMING-001          | 仅重复 `+1 分钟`，无其他 Timer 控制                                   | 老师最新意见、ADR-0016/0021      | CT-S05                                            | G1                   | 幂等点击、截止竞争、worker 延迟                                               | 已决定，待实现                         |
| CT-MVP-EXIT-001            | Exit Pulse 使用 Survey Core 完成课堂闭环                              | 老师最新意见、ADR-0021           | CT-S07                                            | G1                   | E2E 三模式、结果/公开/完成/删除                                               | 已决定，待实现                         |
| CT-MVP-EXPORT-001          | 指定 Frozen Revision 的身份裁剪 Survey 导出                           | 老师 Scope、ADR-0020/0021        | CT-S15                                            | G1                   | revision、权限、编码、公式注入、删除                                          | 已决定，待实现                         |
| CT-MVP-S3-001              | S3 导出对象、临时前缀、原子引用、sweep                                | ADR-0020                         | CT-S16                                            | G1/G4                | 断流、孤儿、越权、恢复/删除                                                   | 设计完成，待实现                       |
| CT-MVP-CAPACITY-001        | 200+1+1、99%、p95 1.5s、大屏 3s、90 分钟                              | 老师 Scope、ADR-0021             | CT-S19                                            | G4                   | k6/Locust、20–30 真机、校园网                                                 | 已决定，待运行                         |
| CT-MVP-A11Y-001            | 键盘、读屏、200%、对比与真机                                          | 冻结设计基线                     | CT-S00–CT-S05 / CT-S07 / CT-S15 / CT-S16 / CT-S19 | G4                   | axe/Lighthouse/读屏/真机                                                      | 设计基线完成，待产品证据               |
| CT-PILOT-NET-001           | Speed Networking：Identified、短码双向确认、默认隐藏姓名、无个人排名  | 项目方 2026-08-25、ADR-0022      | CT-S06                                            | 首课试点             | 唯一连接、双端确认、恢复、聚合裁剪、200 人合成                                | 已授权，待实现                         |
| CT-PILOT-HAND-001          | Digital Hand Raise 独立轻量 Session Tool                              | 项目方 2026-08-25、ADR-0008/0022 | CT-S08                                            | 首课试点             | 单当前项、撤回、Operator 队列、Display/跨 Course 隔离                         | 已授权，待实现                         |
| CT-BACKLOG-RANDOM-001      | Random Student Selection                                              | ADR-0021                         | CT-S09                                            | Deferred             | 新 Gate 后定义                                                                | Backlog                                |
| CT-PILOT-SIGNAL-001        | Learning Difficulty Signal 复用 Survey Core 并只显示聚合              | 项目方 2026-08-25、ADR-0022      | CT-S10                                            | 首课试点             | 预置模板、提交/恢复、聚合裁剪                                                 | 已授权，待实现                         |
| CT-BACKLOG-QUESTIONS-001   | Anonymous Questions                                                   | ADR-0021                         | CT-S11                                            | Deferred             | 新 Gate 后定义                                                                | Backlog                                |
| CT-PILOT-POLL-001          | Live Question/Poll 复用 Survey Core，课堂可依次多次发起               | 项目方 2026-08-25、ADR-0022      | CT-S12                                            | 首课试点             | 多 Instance、题型、截止、恢复、Display 聚合                                   | 已授权，待实现                         |
| CT-BACKLOG-WALL-001        | Answer Wall 重新澄清                                                  | 老师最新意见、ADR-0006/0021      | CT-S13                                            | Deferred             | 具体示例获接受                                                                | Backlog / 当前不清楚                   |
| CT-BACKLOG-SPEEDLIST-001   | Speed List/Competition                                                | ADR-0021                         | CT-S14                                            | Deferred             | 新 Gate 后定义                                                                | Backlog                                |
| CT-BACKLOG-ASSIGNMENT-001  | Assignment 手工提交                                                   | 老师最新意见、ADR-0013/0021      | CT-S17                                            | Deferred             | 课程作业调研                                                                  | Backlog                                |
| CT-BACKLOG-SNAPSHOT-001    | Sandbox 配对与 Snapshot                                               | 老师最新意见、ADR-0014/0021      | CT-S18                                            | Deferred             | Assignment + Sandbox 契约                                                     | Backlog                                |
| CT-BACKLOG-PROJECTTEAM-001 | individual/project_team 与课程项目组                                  | 老师最新意见、ADR-0021           | CT-S17 前置                                       | Deferred             | CS 导论老师调研                                                               | Discovery pending                      |

## Gate 汇总

- G0：只验收文档、ADR、Slice 和契约一致，作为可建仓入口；不包含 build、type check、migration、OpenAPI 生成或任何工程可运行证据。
- 当前文档由注释标签 `classroom-tool-docs-baseline-2026-08-25-first-class-interactions` 固定；应用实现和运行证据仍须另行产生。
- CT-S00 退出：单独产生 build/type/lint/migration/contract/最小容器启动证据；不回写为 G0 证据。
- G1：CT-S04、CT-S05、CT-S07、CT-S15、CT-S16 完成功能闭环与合成数据删除。
- 首课试点：Goal 1、CT-S06、CT-S08/10/12 和累计三端演示通过；不替代 G4。
- G2：保留为未来完整 Activity Catalog Gate；本轮有界首课试点不宣称完整 G2。
- G3：未来 Assignment，当前不适用。
- G4：CT-S19 完成正式身份、治理、删除/恢复、容量、可访问性、告警与运行手册证据。

`Deferred` 项不阻断当前 MVP，也不能被报告为已完成。所有“待实现/待运行”不得写成已经验证。

## 2026-09-12 冻结需求追踪

| 需求 | 验收 | 当前证据 |
| --- | --- | --- |
| CT-CTRL-001–004 | V-01、V-02 | 用户确认，待实现验证 |
| CT-CTRL-005 | V-03、V-06 | 用户确认，待实现验证 |
| CT-TA-001–002 | V-06、V-08 | 用户确认，待实现验证 |
| CT-TA-003–004 | V-04 | 用户确认，待实现验证 |
| CT-TA-005 | V-05 | 内置类别已确认；完整匹配细则见冻结文档 C，待实现验证 |
| CT-TA-006–007 | V-07、V-08 | 用户确认，待实现验证 |

ID 和 V 编号定义于本页顶部链接的冻结文档，不代表已有运行证据。

## 2026-09-12 后续需求追踪

| 需求 | 验收 | 当前状态 |
| --- | --- | --- |
| CT-CONSOLE-001–007 | WB-V01–04 | 项目方确认，待实施设计与运行验证 |
| CT-TEMPLATE-001 | WB-V05 | 复用创建课堂分组规则已确认，实际字段及存量兼容待核验 |
| CT-TEMPLATE-002–004 | WB-V06 | 归档、恢复及归档后确认删除已确认，待实现验证 |
| CT-ARCHIVE-001–003 | WB-V07 | 归档与恢复已确认；进行中归档条件待确认 |

以上 ID 定义见本页顶部后续决策链接。前表 CT-TA-001–007 均为项目方方案，统一更新为“等待老师反馈，暂不实施”；不是老师已批准或已有运行证据。
