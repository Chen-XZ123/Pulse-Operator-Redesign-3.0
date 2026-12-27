# Classroom Tool 隐私、告知与留存

> 状态：2026-08-14 三种参与模式回写基线；学校正式期限和真实课堂批准仍待取得

## 1. 数据目的

MVP 只处理课程资格、课堂入口、签到、可配置 Exit Pulse、结果展示/导出、必要纠正、运行恢复和删除证明。不得扩张为学生画像、自动评分、行为监控、完整点击流、切屏记录或 Assignment 数据处理。

## 2. 身份与展示分离

| 模式 | 业务身份关联 | Admin/Teacher | 同学/大屏 |
|---|---|---|---|
| Identified | 保留 Account/RosterMember 关联 | 按获准用途可读；默认结果页可先聚合 | 默认不显示姓名 |
| Pseudonymous | 保留受控真实身份映射 | 按权限可读映射 | 只见 Display Name |
| Anonymous | Response 不建立可按学生查询的关联 | 只读匿名内容/汇总，不能查来源 | 只读获准匿名内容/汇总 |

结果可见性是独立策略。把 Identified 结果设为教师私有不会使其 Anonymous；把 Anonymous 汇总发布到大屏也不会产生身份映射。

旧“Pseudonymous 业务无直接身份、仅极端 telemetry 调查”的产品语义已由 ADR-0021 取代。新实现不得同时保留两套同名语义。

## 3. 学生告知

### 3.1 入口与签到

认证页说明登录只用于确认 Account，不会自动记录签到。确认页显示 Course、ClassSession、数据用途和唯一主操作“确认签到”。服务端成功后显示：

> 已签到。服务器已于 {time} 记录你的签到。

迟到使用“已记录迟到签到”。不得在 OAuth callback、页面加载或 QR 兑换后提前显示成功。

### 3.2 Exit Pulse

输入前至少说明：

- 当前参与模式及谁能看到身份/Display Name/内容；
- 结果是教师私有、班级汇总还是审核后公开；
- 必答/选答、截止和该模式是否允许 Open 期间修改；Anonymous 当前明确为提交后不可改答；
- Anonymous 不提供来源查询；
- 本功能不是紧急事件报告渠道。

## 4. Anonymous 隔离

- Eligibility Domain 使用 ADR-0003 的盲签 capability 验证当前学生资格和一人一次签发；它不能看到解盲 capability 或把 Account/RosterMember 写入 Anonymous Content Domain；
- Response、Attempt、Idempotency、Outbox、BullMQ、日志、trace、指标、导出和删除任务均不得携带可把内容反查到学生的稳定键；
- Anonymous Content 入口不得接收 Cookie、Authorization、身份 header、上游 trace/request ID 或资格侧幂等键；资格域与内容域不得共用事务、表、token、Attempt、请求 ID 或精确时间；
- 不保存 IP、User-Agent、设备指纹、精确加入顺序或可与身份日志拼接的内容时间；运行指标只使用聚合桶；
- 当前 Anonymous 只允许一次完整提交；已保存 receipt 或完整重放元组可确认原提交。receipt 不在且重放元组不完整时，不按身份恢复、不补发资格、不由教师逐名修复；
- Admin、Teacher、支持和数据库运维均无 Anonymous 来源查询路径；当前产品也不实现 Authorized Investigator 或案件接口；
- Anonymous 身份泄露为 200 人验收零容忍项。

若实现无法证明资格消费与内容不可连接，则不得把该模式命名为 Anonymous，也不得用于真实课堂。

## 5. 数据清单

| 数据 | 最小内容 | 可见性 |
|---|---|---|
| Account/IdentityBinding/Membership | 外部主体映射、课程能力、状态 | 身份与授权服务 |
| Attendance | Session、RosterMember、present/late、服务端时间、纠正 | 本人、获准 Operator |
| Exit Pulse 配置快照 | 问题、选项、校验、截止、参与模式、可见性 | 参与者与获准 Operator |
| Identified Response | 题型内容、Roster 关联、接收事实 | 按配置和权限 |
| Pseudonymous Response | 内容、受控身份映射、Display Name | Operator 可受控读取映射；公开仅 Display Name |
| Anonymous Response | 内容、不可关联资格结果、粗粒度运行事实 | 匿名内容/汇总 |
| Frozen Result / Export | 指定 revision 的裁剪投影 | 获准 Operator；大屏只读已发布投影 |
| 产品审计 | 影响公平、发布、纠正、删除的最小操作事实 | 受限 Operator/安全域 |

## 6. 留存、导出与删除

- 正式期限由学校批准；未批准前不能默认无限保留或声明真实课堂就绪。
- ClassSession 删除覆盖 Attendance、Exit Pulse 配置/Attempt/Response/Result、Frozen Revision、导出对象、入口、授权、缓存、相关日志和受控备份副本。
- 导出必须引用明确 FrozenResultRevision，下载使用短期授权并随源删除失效。
- Anonymous 删除后不保留可按 Session、学生或 Response 查询的产品墓碑。
- Deletion Intent Journal、在线立即失效、Clean Backup Epoch、不可连接证明和恢复前重放按 ADR-0005。

## 7. 纠正与事件

- Attendance Correction 追加原值、新值、原因、操作者和时间，不伪装成学生签到。
- Open 后不允许修改 Exit Pulse 题目、身份模式或结果可见性。每场最多一个 Exit Pulse，错误配置不能在同一 ClassSession 创建替代 Instance；安全错误进入运行停止/删除流程，普通配置错误只能保留原快照并在后续课堂修正，不能改写已收响应的语义。
- Anonymous 泄露、跨课堂访问、误公开、删除后恢复可见或日志旁路关联均为数据事件；受影响功能应立即停止真实课堂写入。

## 8. 发布阻断

- 学校未批准 WeCom、花名册、身份模式、告知、留存和支持责任；
- Anonymous 资格/内容隔离、日志白名单和滥用测试未通过；
- 动态 QR、显式签到、跨桶弱网和重复请求未通过；
- 删除无法覆盖缓存、日志、导出和备份，或恢复会让已删内容重新可见；
- 200 人容量、20–30 真机、可访问性和第二操作员演练未通过。

Speed Networking、其他 Activity、Session Tool、Assignment/Sandbox、录音、AI 评价和学生画像不属于当前隐私评审范围；未来恢复时必须单独补充。
