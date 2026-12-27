# Classroom Tool MVP：2026 年 9 月 1 日交付范围

> 证据说明：本文件是 2026-08-14 对用户提供的微信临时目录 Markdown 的仓库内工作副本。源文件自称“教师确认”，但它与同次老师后续逐条意见存在冲突；项目方已裁决冲突时以后续意见为准。当前执行口径见 [`teacher-confirmed-scope-resolution-2026-08-14.md`](teacher-confirmed-scope-resolution-2026-08-14.md)，本副本不能单独覆盖开发基线。

**状态：** 输入证据（范围已由后续意见部分取代）
**目标日期：** 2026-09-01

## 1. 产品模式

- **Admin**：管理课程、课堂、活动、数据、导出与删除。
- **Teacher**：创建和运行课堂、配置活动、审核展示、纠正记录和导出。MVP 阶段可与 Admin 使用相同权限。
- **Student**：签到并参与问卷和课堂活动。

课堂大屏为只读界面，不是独立用户模式。

## 2. 参与模式

- **Identified**：系统和教师保留身份关联，活动可显示真实姓名。
- **Pseudonymous**：系统和教师保留真实身份映射，同学看到学生选择的 Display Name。
- **Anonymous**：提交内容不与学生身份建立可查询关联，只显示匿名内容或班级汇总。

每个活动开放前必须选择并锁定一种模式。参与模式与大屏展示分开控制。

## 3. 集成式问卷

Classroom Tool 必须提供可配置问卷。教师可以：

- 创建和修改问题及答案选项；
- 使用单选、多选、量表、排序和自由文本；
- 设置必答、选答、开放时间和截止时间；
- 选择 Identified、Pseudonymous 或 Anonymous；
- 设置教师私有、班级汇总或审核后公开；
- 查看提交数量并导出结果。

基线调查、课堂投票、学习困难信号和 Exit Pulse 共用该问卷能力。Exit Pulse 不是写死的一道固定题。

## 4. 课堂活动

MVP 包括七个 Activity：Learning Difficulty Signal、Exit Pulse、Speed Networking、Anonymous Questions、Live Poll / Voting、Answer Wall 和 Speed List；以及两个 Session Tool：Digital Hand Raise 和 Random Student Selection。

- Speed Networking 使用 **Identified**，学生以真实姓名参加；大屏仍隐藏姓名和个人连接排名。
- 排名和 Top Performers 默认关闭，只在明确需要的活动中启用。
- Speed List 可以启用排名；Speed Networking 不启用个人排名。
- Answer Wall 的自动分组只产生候选结果，教师拥有编辑和最终发布权。

## 5. 不属于本次 MVP

Assignment 发布、文件上传、Sandbox 绑定、Workspace Snapshot、Artifact 处理、自动评分、AI 作业评价和学生画像全部移入 backlog。过渡期间继续使用现有作业渠道。

## 6. 200 人验收

系统必须支持：

~~~text
200 个 Student 客户端
+ 1 个 Teacher/Admin 客户端
+ 1 个课堂大屏客户端
~~~

使用 k6、Locust 或等效工具测试集中进入、签到、问卷提交、Networking 双向提交、断线重连、截止竞争、重复请求、课堂隔离和 Anonymous 数据边界。

最低验收要求：

- 至少 99% 的学生成功进入并签到；
- 非预期请求失败率低于 1%；
- 提交确认延迟 p95 低于 1.5 秒；
- 大屏在 3 秒内更新；
- 已确认提交零丢失、零重复；
- 跨课堂泄露和 Anonymous 身份泄露为零；
- 连续运行 90 分钟无状态漂移或资源耗尽。

正式发布前还需在目标教室使用 20–30 部真实手机测试企业微信、普通浏览器和校园 Wi-Fi，并单独确认网络能够承载约 200 台终端。
