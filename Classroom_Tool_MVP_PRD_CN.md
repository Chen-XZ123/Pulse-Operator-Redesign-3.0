# Classroom Tool MVP PRD（2026-09-01 窄范围）

> 状态：老师最新意见回写后的开发基线；产品代码与运行证据尚未产生。
> 详细权威：[`docs/mvp/teacher-confirmed-scope-resolution-2026-08-14.md`](docs/mvp/teacher-confirmed-scope-resolution-2026-08-14.md) 与 [`docs/adr/0021-september-2026-narrow-scope-and-participation-modes.md`](docs/adr/0021-september-2026-narrow-scope-and-participation-modes.md)。

## 1. 目标

为约 200 人课堂交付一条可验证闭环：

```text
动态 QR → WeCom OAuth → 学生显式 Check-In
→ 学生设备显示签到结果与服务端时间
→ 可配置 Exit Pulse
→ locked/closed → 完成并生成 revision 1
→ 查看/导出/删除
```

当前唯一 Activity 是可配置 Exit Pulse。其他课堂 Activity、Session Tool、Assignment、Sandbox/Snapshot、录音、自动评分、AI 评价和学生画像全部延期。

## 2. 用户与入口

- Admin、Teacher、Student 是产品模式；本次 Admin 与 Teacher 共用 Operator Web 和同一权限集合。
- Display 是单场课堂的短期只读授权入口，不是角色。
- 学生只使用一套响应式 Web，正式课堂优先从企业微信打开。
- 不建设独立管理员控制台、超级后台或微信小程序。

教师创建 Class Session 后展示每 10 秒轮换的二维码。旧二维码只在 20–30 秒兑换宽限内有效。二维码只定位课堂，OAuth 只确认 Account；二者都不自动形成签到。学生必须主动执行 Check-In，成功后设备显示 `present/late` 与服务端 `recorded_at`。

## 3. Exit Pulse

Exit Pulse 复用 Survey Core，支持 single choice、multiple choice、scale、ranking 和 free text。教师在打开前配置题目、必答/选答、开放/截止、参与模式和结果可见性；Open 后配置被冻结。

参与模式：

- Identified：保留身份关联；
- Pseudonymous：获准 Operator 可查映射，同伴只见 Display Name；
- Anonymous：业务内容无可按学生查询的身份关联。

参与模式与结果展示分离。结果可为教师私有、班级聚合或审核后公开。

Timer 只有可重复、幂等的 `+1 分钟`。无暂停、继续、重置、提前结束、自定义或 `+3/+5/+10`。截止由服务端 `closes_at` 裁决；断线或队列延迟不延长学生作答时间。

## 4. 完成、导出和删除

Exit Pulse 到期后锁定，结果处理完成后关闭。Class Session 只能在 Exit Pulse 已关闭或从未创建时完成。完成命令原子冻结获准事实并生成不可变 Frozen Result Revision 1。

每次导出生成新对象并引用明确修订号。业务真相保存在 PostgreSQL；导出对象使用 MinIO/S3 边界。删除必须使在线入口、授权、数据库引用、对象、缓存和后续恢复路径按统一工作流失效；正式备份清理与证明在 G4 关闭。

## 5. 延期项

- Speed Networking：未来 Identified，默认隐藏姓名，无个人排名；
- Digital Hand Raise：未来优先并入 Classroom Social Feed；
- Random Student Selection、Learning Difficulty Signal、Anonymous Questions、其他 Poll、Answer Wall、Speed List；
- Assignment、文件上传、Sandbox/Snapshot、ProjectTeam；
- AI 批改、教师 Copilot、学生画像、录音和转写。

Answer Wall 当前需求不够清楚，未来必须先用具体教学案例重新确认。Assignment 等待计算机科学导论课程的作业处理调研。本 PRD 不为延期项预建 UI、API 或数据库字段。

## 6. 开发与验收

当前主线为 CT-S00–CT-S05、CT-S16、CT-S15、CT-S07、CT-S19；详细依赖以 [`docs/mvp/implementation-plan.md`](docs/mvp/implementation-plan.md) 为准。

文档完成不等于实现完成。进入真实学校试点前仍需企业微信环境、三种参与模式隔离、删除/备份恢复、200 人容量、可访问性、观测与运行责任证据，并由学校完成外部准入。
