# ADR-0013：Assignment 属于 Course，不属于 Classroom Activity

> 状态：领域边界保留；ADR-0021 将 Assignment 实现移出 2026-09-01 MVP
> 日期：2026-08-10
> 决策人：产品负责人（依据教师反馈确认）

MVP 的文件交作业能力建模为 Course-level Assignment。学生从同一 Web 学生端异步提交，不需要当堂签到、Activity Lobby 或课堂 Timer；Assignment 与 Activity 共享课程身份、花名册、权限、文件存储和留存边界，但拥有独立的发布、截止和提交生命周期。MVP 不包含评分、AI 评价、批注、查重或修订流程。

该边界避免课后作业被 Class Session 完成状态和单活动并发约束阻断，也防止通用 Activity 模型承载不相干的长期文件生命周期。代价是学生端和教师端需要独立的作业列表与权限入口。
