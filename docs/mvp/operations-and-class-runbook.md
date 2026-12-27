# Classroom Tool 开课与课堂运行手册

> 状态：2026-09-01 Exit Pulse 窄范围运行基线；正式演练证据待产生

## 1. 责任

- 潘剑韬老师负责教学运行与最终课堂判断；朱令纬老师参与教学评审。
- 教学平台开发负责人支持 Operator/Student/Display、数据库、入口和恢复。
- 学校负责 WeCom、花名册、校园网、数据治理与真实试点准入。
- Admin/Teacher 共用 Operator Web；故障处理不通过学生端或大屏提权。

## 2. 课前检查

- 确认版本、迁移、PostgreSQL、Redis、worker/outbox、MinIO、Nginx 和 OTel 健康；
- 校验 WeCom 回调域名、Course/Roster 和停用传播；
- 用 Student 测试账号完成：动态 QR → OAuth → 确认签到 → 成功回执；
- 观察 QR 每 10 秒更新，并验证跨桶 OAuth 不重扫；
- 检查访问码/短链接回退和 DisplayGrant 撤销；
- 预览 Exit Pulse 问题、题型、必答、身份模式、可见性和截止；
- 确认没有其他 Activity、Session Tool 或 Assignment 导航。

## 3. 课堂运行

1. 创建 ClassSession，开放 Check-In；
2. 展示动态 QR，并口头说明学生仍需在本人设备点击“确认签到”；
3. 查看聚合签到数；不代学生签到；
4. 进入 active；
5. 打开 Exit Pulse 前复核配置快照；
6. Open 后只观察提交数和连接状态；
7. 如需加时，每次明确点击 `+1 分钟`；不要因页面未刷新重复点击，先读取权威截止；
8. 到期自动 locked；按配置查看或审核后公开结果；
9. closed 后完成课堂并确认 revision 1；
10. 需要时导出或执行删除。

## 4. 常见故障

| 现象 | 处理 |
|---|---|
| QR 刚更新导致扫码过期 | 学生重新扫描；若已兑换进入 OAuth，不要求重扫 |
| OAuth 成功但未签到 | 返回签到确认页；成功后必须显示服务端时间 |
| Identified/Pseudonymous 提交 unknown | 不重新作答，查询同一 Attempt |
| Anonymous 提交 unknown | 只用当前浏览器保存的同一 capability、content Attempt 和相同内容重放；不得按账号查询或补发资格 |
| Anonymous receipt 不在且完整重放元组也不可用 | 明确告知无法确认；不得由教师/Admin 逐名恢复或把模式降级为可追溯提交 |
| SSE 断开 | 客户端轮询/重连并重读 REST；不要把旧画面当权威 |
| Redis/BullMQ 丢失 | 停止依赖实时提示，按 PostgreSQL/Outbox 恢复扫描 |
| Timer 显示不一致 | 读取服务器 `closes_at`；不暂停、不重置 |
| Anonymous 泄露迹象 | 立即停止真实课堂相关写入，只保全 ADR-0003 已批准的不可连接聚合/系统证据并升级数据事件；不得临时增加 IP/request/trace/精确时间日志或跨 Eligibility/Content 域拼接 |
| 大屏越权/旧内容 | 撤销 DisplayGrant，关闭大屏入口并检查投影缓存 |

## 5. 停止条件

- 跨 Course 或 Anonymous 身份泄露；
- 已确认签到/提交丢失或重复；
- 服务器截止与接收裁决不一致；
- 动态 QR 可跨课堂复用或 OAuth 跨桶大量失败；
- 删除后内容重新可见；
- 无法通过权威快照判断当前状态。

停止后不临时恢复延期功能或绕过权限。课堂可回退口头/学校现有渠道，并记录稳定故障事实。

## 6. 课后

- 记录成功率、p95、Display 更新、重连和异常；
- 检查 Frozen Result/导出身份裁剪；Anonymous 同时排除 nullifier、Attempt、receipt、精确时间、响应顺序和网络字段；
- 按批准期限保留或删除；
- 真实试点发现 P0/P1 时撤回对应 Gate；
- 不从 Exit Pulse 结果自动生成评分、画像或 AI 评价。

## 7. 第二操作员演练

未参与开发的第二操作员应仅凭本手册完成部署检查、开课、动态 QR/签到、Exit Pulse、加时、恢复、导出、删除和停止。无法完成的步骤必须补手册或自动化，不得依赖口头记忆。
