# Classroom Tool MVP 实施计划

> 2026-09-12 并行开工准备：[三线交接包](../parallel/2026-09-12/README.md) 固定 A 老师控制权、B 模板与归档、C 授课工作台的共同代码基线、边界和验收。TA 老师新设计已收到，用户明确暂不实施，覆盖下文此前的“等待老师反馈”状态。


> 2026-09-12 后续决策：[统一授课工作台、模板分组与归档管理](teaching-console-template-archive-2026-09-12.md) 已由项目方确认。模板仅在归档后再次确认才能永久删除；课堂本轮只增加归档与恢复。TA Werewolf 等待老师反馈。本次仅文档更新，尚未实施。


> 2026-09-12 局部需求更新：[老师控制权与 TA Werewolf 冻结决策](teacher-control-ta-werewolf-2026-09-12.md) 是本次计时、重开与游戏范围的优先依据，替代下文相冲突的旧计时限制；TA 游戏仅保留项目方方案，现等待老师反馈，暂不实施；不替代其他范围。需求已确认不等于实现、运行验证或学校批准，细节建议与未决项见该文 C 节。


> 状态：2026-08-25 首课互动增补；既有窄范围闭环之后恢复 CT-S06、CT-S08、CT-S10、CT-S12
> 规则：CT-S ID 保持稳定；只有 ADR-0022 恢复的 Slice 可进入本地首课试点 Gate

## 1. 当前依赖图

```text
CT-S00 → CT-S01
              ├→ CT-S02 ─┐
              └→ CT-S03 ─┴→ CT-S04 → CT-S05 ─┐
                         └────────────→ CT-S16 ├→ CT-S15 → CT-S07 → G1
                                              ┘

G1 → Goal 1 课堂流程/模板 → CT-S06 → CT-S08/10/12 → 首课累计验收

G1 + 正式集成/治理/容量/恢复证据 → CT-S19 → G4

Deferred:
CT-S09, CT-S11, CT-S13–CT-S14, CT-S17–CT-S18
```

既有 CT-S00–05、07、15、16 已形成应用基础。首课互动按四个 Goal 串行：课堂流程/模板 → CT-S06 → CT-S08/10/12 → 累计验收。只有单个写代码 worker；共享 DB/OpenAPI/Web/scope 路径不并行写入。

## 2. CT-S00：工程与契约基础

- **Depends on**：无。
- **Blocked by**：无，可立即开始。
- **交付能力**：pnpm/Turborepo、Next.js 三入口骨架、NestJS/Fastify、PostgreSQL/Drizzle、OpenAPI source、生成客户端、CI、Nginx 健康路径、结构化日志、OTel SDK 接口。
- **独立演示**：Web/API/PostgreSQL 通过 Nginx 健康检查，OpenAPI 生成客户端成功调用只读版本端点。
- **退出证据**：构建、类型、lint、迁移、契约生成和最小容器启动通过。
- **回滚**：工程骨架不含业务数据；失败提交可整体撤销。

## 3. CT-S01：持久命令与事务基础

- **Depends on**：CT-S00。
- **Blocked by**：无。
- **交付能力**：幂等记录、事务模板、expected_version、Outbox、任务业务状态、迁移纪律和测试夹具；为 ADR-0003 建立 Eligibility/Anonymous Content 两域访问角色、禁止依赖规则，并完成标准盲签套件/库与测试向量的安全评审。
- **独立演示**：制造提交成功/响应丢失与 Outbox 入队失败，重试不重复写业务事实。
- **退出证据**：事务、唯一约束、并发、幂等和迁移回滚/前滚测试；Anonymous 两域静态隔离与盲签测试向量通过，未通过时 Anonymous endpoint 保持关闭。
- **回滚**：停止新命令，保留向前兼容 Schema。

## 4. CT-S02：身份、Course、Roster 与 Operator 权限

- **Depends on**：CT-S01。
- **Blocked by**：正式 WeCom 只阻断真实环境；合成身份可开发。
- **交付能力**：Account、IdentityBinding、Course、CourseMembership、RosterMember、PostgreSQL 权威 ServerSession；Admin/Teacher 共用 `course_operator` 权限和 Operator Web；Student 客户端骨架。
- **独立演示**：Admin/Teacher 使用同一界面和权限集合，Student 不能访问 Operator API，前端标签不能提权。
- **退出证据**：跨 Course 隔离、停用、会话撤销、CSRF、非生产种子和无角色选择器测试。
- **回滚**：禁用身份适配器；不删除业务成员资格。

## 5. CT-S03：异步与实时基础

- **Depends on**：CT-S01。
- **Blocked by**：无。
- **交付能力**：Redis、BullMQ、outbox-relay、worker、SSE Projection Invalidation、REST 恢复和 Redis 清空恢复。
- **独立演示**：PostgreSQL 提交后 Redis/BullMQ 丢失，恢复扫描仍完成任务；SSE 丢通知后客户端重读快照。
- **退出证据**：故障注入、重复投递、worker 幂等、重连授权和轮询降级测试。
- **回滚**：关闭实时推送，客户端轮询 REST；业务事实不丢失。

## 6. CT-S04：Class Session、动态 QR、签到、大屏与功能删除

- **Depends on**：CT-S02、CT-S03。
- **Blocked by**：正式 WeCom/学校域名只阻断真实环境；功能主体可用合成身份开发。
- **可立即开始**：ClassSession、JoinTicketFamily、DisplayGrant、Attendance、SessionParticipant 和删除事务边界。
- **交付能力**：
  - `draft/check_in_open/active/completed`；
  - QR 每 10 秒轮换，只接受当前及前两个桶；
  - 有效兑换签发最长 5 分钟、绑定课堂与浏览器流程 nonce 的 JoinFlowHandle，OAuth 跨桶不重扫；
  - OAuth 只认证，Student 显式幂等 Check-In；
  - active 前签到为 `present`；active 后迟到入口开放时为 `late`；学生设备显示状态与 `recorded_at`；
  - 已签到恢复不依赖旧 QR；
  - 只读 DisplayGrant；
  - 合成环境 ClassSession 功能删除与入口/缓存/授权失效；
  - FrozenResultRevision 信封和 `complete_session → revision 1` 基础。
- **独立演示**：200 个合成学生集中跨两个 QR 时间桶扫码、认证、签到；重复请求零重复；旧 QR 不能新入场但已签到学生恢复；大屏撤权立即失效。
- **退出证据**：动态 Token 测试向量、OAuth 跨桶、弱网、资格、迟到、重复签到、恢复、跨课堂隔离、DisplayGrant 和功能删除测试。
- **回滚**：关闭新入口；既有签到保持只读，不回退为自动签到。

## 7. CT-S05：Survey Core、三种参与模式与 Timer

- **Depends on**：CT-S04。
- **Blocked by**：无老师决定门；Slice 可从 Identified/Pseudonymous 开始，但 Anonymous endpoint 合入前必须完成 CT-S01 的盲签套件/库与双域边界评审，真实课堂仍受安全/学校证据约束。
- **交付能力**：
  - SurveyDefinition、Question、Option、ConfigurationSnapshot；
  - single/multiple choice、scale、ranking、free text；
  - 每场最多一个 Exit Pulse；`lobby/open/locked/closed`；到期才 locked、最终投影成功后才 closed；
  - Identified/Pseudonymous/Anonymous 与 ResultVisibility 分离；
  - Anonymous Eligibility 盲签一次性 capability 与无 Cookie Content 入口；签发/内容事务、Schema、日志和 trace 不可连接；
  - Anonymous 一次完整提交后不可改答；已保存 receipt 或完整重放元组可确认原提交，两者均不可用时无按身份恢复或补发；
  - SurveyAttempt、幂等 Response Intake、ResultProjection；
  - 数据库权威 `opens_at/closes_at`；
  - 唯一运行中时间控制 `+1 分钟`，可重复明确点击；
  - 无暂停/继续/重置/提前结束/自定义/其他固定加时。
- **独立演示**：同一问卷以三种模式运行；Anonymous 资格消费和内容无法经业务键连接；网络重试同一加时键只增加一分钟，两次明确点击增加两分钟。
- **退出证据**：题型校验、配置冻结、截止竞争、版本/幂等、三种模式存储/查询/日志/导出负面测试；Anonymous blind-request 配对攻击、Cookie/header/trace 拒绝、多标签并发、响应丢失与崩溃恢复测试；SSE 恢复和可访问性组件测试。
- **回滚**：禁止创建新 Instance；已关闭结果按原模式只读。

## 8. CT-S06：Speed Networking（首课试点恢复）

- **Depends on**：CT-S02、CT-S03、CT-S04、ADR-0022、Goal 1。
- **Blocked by**：无；项目方已授权本地首课试点，老师/学校正式准入仍待确认。
- **交付能力**：Identified 学生交换短期课堂绑定确认码；双端确认形成唯一无向 Connection；Operator 查看课堂聚合和参与状态；Display 只见无姓名聚合。
- **独立演示**：至少三名学生形成两条连接，重复/倒序/响应丢失恢复不重复；另一 Course 与未授权学生不可读写。
- **退出证据**：唯一连接、双端确认、幂等、Course 隔离、SSE→REST 恢复、无姓名/无排名、200 人合成提交。
- **回滚**：禁止新 Networking Instance 和码签发；已确认 Connection 只读保留，不删除或改写。

## 9. CT-S07：可配置 Exit Pulse 与课堂闭环

- **Depends on**：CT-S05、CT-S15。
- **Blocked by**：无老师决定门。
- **交付能力**：Exit Pulse 模板/用途、Operator 配置/启动/审核/关闭、Student 告知/作答/确认、教师私有/班级汇总/审核后公开、ClassSession 完成和删除联动。
- **独立演示**：动态签到 → 创建含五种代表题型的 Exit Pulse → 三种身份模式分别提交 → 重连/截止 → 审核后公开获准聚合 → closed → revision 1 → 导出 → 删除。
- **退出证据**：端到端角色/模式/题型/截止/加时/恢复/公开/导出/完成/删除测试通过。
- **回滚**：禁止新 Exit Pulse；已关闭实例只读，课堂仍可在无 Instance 时完成。

## 10. CT-S08–CT-S14：首课恢复与继续延期

| Slice  | 能力                       | 当前状态                                                    |
| ------ | -------------------------- | ----------------------------------------------------------- |
| CT-S08 | Digital Hand Raise         | 首课试点恢复；独立轻量 Session Tool，不建设完整 Social Feed |
| CT-S09 | Random Student Selection   | 延期                                                        |
| CT-S10 | Learning Difficulty Signal | 首课试点恢复；复用 Survey Core 的聚合预置模板               |
| CT-S11 | Anonymous Questions        | 延期                                                        |
| CT-S12 | Live Poll/Voting           | 首课试点恢复；复用 Survey Core，允许课堂内多个 Instance     |
| CT-S13 | Answer Wall                | 延期；老师认为当前说明不够清楚，先重做具体示例              |
| CT-S14 | Speed List/Competition     | 延期                                                        |

CT-S08/10/12 按 ADR-0022 进入本地首课试点，但不计为 G4 或学校批准。CT-S09/11/13/14 继续不得进入 Catalog、OpenAPI、Schema 或导航。

### CT-S08/10/12 共同退出

- Live Poll/Question：教师从 Survey 模板或临时 Definition 发起，Student 作答，Operator/Display 读取获准聚合；
- Learning Difficulty Signal：默认三项聚合，不显示个人选择；
- Hand Raise：同一学生一个当前项，可撤回；Operator 可 acknowledge/serve/clear；Display 不显示姓名；
- 三者使用当前 Course/ClassSession 授权和 SSE invalidation → REST snapshot，不能写入 Attendance、评分、画像或个人排名；
- 回滚时分别禁用入口，保留确认事实，不用删除数据模拟未发生。

## 10.1 首课四 Goal 时限

| Goal | 范围                                            |       预算 |
| ---- | ----------------------------------------------- | ---------: |
| 1    | 自动签到关闭、Student/Display 收敛、Survey 模板 | 10–14 小时 |
| 2    | CT-S06 Speed Networking                         | 18–22 小时 |
| 3    | CT-S08/10/12 即时课堂互动                       | 12–16 小时 |
| 4    | 累计验收、修复、演示与文档                      |  8–12 小时 |

总承诺 48–64 小时，保留剩余时间处理真实产品缺陷。Random Student Selection 不是承诺内 stretch，除非项目方在前三个 Goal 完成后再次明确授权。

## 11. CT-S15：Frozen Result 与 Survey 导出

- **Depends on**：CT-S05、CT-S16。
- **Blocked by**：无；旧 Competition XLSX/CSV 格式已随 CT-S14 延期。
- **交付能力**：从指定 FrozenResultRevision 生成身份裁剪后的 Exit Pulse 导出；每次新对象、不覆盖旧导出；短期下载授权随源删除失效。
- **独立演示**：Identified/Pseudonymous/Anonymous 三份修订导出分别只含获准字段，Anonymous 无连接身份的列或隐藏元数据。
- **退出证据**：revision、权限、编码、对象生命周期、过期/删除、恶意单元格和身份泄露测试。
- **回滚**：停止新导出与下载授权，不改写 FrozenResultRevision。

## 12. CT-S16：S3 导出对象基础

- **Depends on**：CT-S00、CT-S01、CT-S03。
- **Blocked by**：无。
- **交付能力**：MinIO/S3 适配器、服务端对象键、临时前缀、hash/size/type 元数据、原子引用、短期下载授权、生命周期和孤儿 sweep；当前表/API 只服务 Survey `ExportArtifact`。未来能力只可复用 S3 适配器，不能把 `AssignmentArtifact` 塞入当前表或端点。
- **独立演示**：对象写入后制造事务失败/崩溃，数据库不引用半成品且临时对象最终清理。
- **退出证据**：断流、hash、越权、生命周期、双向一致性和删除测试。
- **回滚**：停止新导出；不得退回宿主机随意目录。

## 13. CT-S17–CT-S18：Assignment 支线（延期）

| Slice  | 能力                              | 当前状态                                  |
| ------ | --------------------------------- | ----------------------------------------- |
| CT-S17 | Assignment 手工单文件提交         | 延期；等待课程作业调研                    |
| CT-S18 | Sandbox 配对与 Workspace Snapshot | 延期；等待 Assignment 范围和 Sandbox 契约 |

未来恢复时须先关闭个人/ProjectTeam WorkMode、共同提交、成员变更、评分责任和 Sandbox 版本化契约。当前不创建端点、表或 UI。

## 14. CT-S19：G4 准入申请就绪硬化

- **Depends on**：CT-S04、CT-S05、CT-S07、CT-S15、CT-S16。
- **Blocked by**：正式 WeCom/学校身份与治理批准；Anonymous 隔离；Deletion Journal/Clean Backup Epoch/恢复；200 人容量、20–30 真机、可访问性、告警和第二操作员证据。
- **交付能力**：正式 WeCom、动态 QR 运行证据、完整删除/恢复、Redis/BullMQ 重建、PostgreSQL/MinIO 一致恢复、OTel Collector/告警、容量与运行手册。
- **独立演示**：200 人集中扫码/签到/Exit Pulse/重连/截止/重复请求/课堂隔离/Anonymous 边界，连续 90 分钟；随后删除并从旧快照恢复，已删内容不重新可见。
- **退出证据**：成功签到至少 99%、非预期失败低于 1%、提交 p95 低于 1.5 秒、大屏 3 秒内更新、已确认事实零丢失/重复、泄露为零，以及真机/校园网证据。
- **回滚**：停止真实试点入口；按受影响模式或功能撤回 Gate，不删除既有事实。

## 15. Gate

- **G0**：当前文档、审批、ADR-0021、Slice 和追踪矩阵一致；不代表代码可用。
- **G1**：CT-S04 + CT-S05 + CT-S07 + CT-S15 + CT-S16；证明完整功能闭环和合成数据删除，不要求正式备份 SLA。
- **G2**：保留给未来新增 Activity；当前不适用。
- **G3**：保留给未来 Assignment；当前不适用。
- **G4**：CT-S19；表示具备向学校申请真实课堂试点的条件，不表示学校已经批准。

延期 Slice 不阻断 G1/G4，也不能计入完成项。恢复任一延期项必须更新 ADR-0021、产品 Brief、追踪矩阵和 Gate 后再开发。
