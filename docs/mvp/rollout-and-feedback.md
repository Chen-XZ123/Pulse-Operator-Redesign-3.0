# Classroom Tool MVP 发布、试点与反馈

> 状态：2026-09-01 Exit Pulse 窄范围发布基线

## 1. 阶段

1. **工程基础**：CT-S00/01，生成客户端、迁移、事务、Outbox；
2. **身份与恢复**：CT-S02/03，合成 Account、Operator 权限、SSE/worker；
3. **课堂入口**：CT-S04，动态 QR、显式签到、Student 成功回执、大屏和功能删除；
4. **Survey Core**：CT-S05，五种题型、三种模式、唯一 `+1 分钟`；
5. **闭环**：CT-S16/15/07，S3 导出、Frozen Revision、Exit Pulse 与 G1；
6. **准入硬化**：CT-S19，正式 WeCom、治理、容量、真机、删除恢复、可访问性和运维。

## 2. Feature Flag

当前只允许：

- `class_session`
- `rotating_join_qr`
- `explicit_check_in`
- `exit_pulse`
- `survey_export`

其他 Activity、Session Tool、Assignment/Sandbox 和 ProjectTeam 不应仅靠默认关闭 Flag 留在生产代码/API；当前范围内不实现。

## 3. 反馈

收集：

- 学生是否理解“已登录”和“已签到”的区别；
- 10 秒 QR 在企业微信/校园 Wi-Fi 下的重扫率和跨桶成功率；
- Survey 题型配置是否足够、是否产生教师误配置；
- Identified/Pseudonymous/Anonymous 告知是否能被学生正确复述；
- `+1 分钟` 是否降低教师操作负担且无重复加时；
- Identified/Pseudonymous 的 unknown 是否能按同一 Attempt 自助恢复；Anonymous 是否能分别用已保存 receipt 或完整重放元组确认，并在两种材料均不可用时清楚说明无法按身份恢复；
- Operator 完成、导出和删除是否需要逐名支持。

反馈不自动扩张范围。Digital Hand Raise/Social Feed、Answer Wall、Speed Networking 和 Assignment 的意见进入各自 backlog/discovery。

## 4. 成功证据

- 合成 200+1+1 达到 99%、<1%、p95 1.5s、Display 3s、零丢失/重复/泄露和 90 分钟门槛；
- 20–30 真机完成企业微信、普通浏览器和校园 Wi-Fi 测试；
- Anonymous 无身份连接路径，且无按账号恢复、补发资格、逐条精确时间或教师逐名修复旁路；
- 第二操作员可独立运行；
- P0/P1 为零。

## 5. 回退

- 入口故障：停止新 QR，保留已签到读取，课堂回退口头/现有渠道；
- Survey 故障：关闭新 Exit Pulse，保留已确认事实只读；
- Anonymous 隔离不通过：该模式下架，不降级为伪匿名；
- 导出故障：停止新任务/下载授权，不改写 Frozen Revision；
- 全局一致性或删除恢复失败：停止真实试点入口并撤回 G4。

延期功能不得作为现场救火开关临时上线。
