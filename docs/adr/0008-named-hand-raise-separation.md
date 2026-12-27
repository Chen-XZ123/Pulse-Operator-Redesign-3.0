# ADR-0008：数字举手的历史独立能力边界

> 状态：已延期；旧 `Named` 方案非当前规范，未来优先并入 Classroom Social Feed 并另立 ADR/Slice/Gate
> 日期：2026-08-08
> 决策人：产品负责人确认

## 当前规范性取代

- 2026-09-01 MVP 不实现 Digital Hand Raise，不创建入口、Schema、API、队列或占位导航；
- 当前产品术语不再使用 `Named`；若未来恢复需要让教师知道举手者，应明确选择 `Identified`，并将结果可见性与身份模式分开；
- 老师要求未来优先把它作为 Classroom Social Feed 的组成能力重新设计，因此本文旧“独立 Session Tool”分类不能直接恢复；
- 以下内容只解释历史取舍，不构成当前或未来实现授权。

## 历史背景（非规范性）

老师 DOCX 同时要求数字举手、匿名提问和“太快了/没听懂/需要一个例子”等学习困难信号，但没有规定三者是否共用活动或身份模式。数字举手的产品目的通常是让教师知道应当回应谁，而学习困难信号的目的则是让教师调整全班教学节奏。

## 历史决策（非规范性）

数字举手作为独立的 `Named` 能力；根据后续 [`ADR-0015`](0015-activity-core-and-session-tools.md)，它在运行模型中属于可与 Activity Instance 并行的 Session Tool，而不是占用单活动名额的 Activity：

1. 活动开始前显式配置 `Named`，不继承全局或其他活动模式；
2. 学生可在开放期举手、撤回或更新当前状态；同一学生最多一个当前排队项；
3. 教师队列显示举手者的 Display Name，并按课堂需要标记 `acknowledged`、`served` 或 `skipped`；
4. 大屏默认不显示举手者姓名、顺序或个人状态；
5. 举手事实不进入出勤、参与评分、能力判断或长期学生画像；
6. 它不与 Pseudonymous 学习困难信号共用入口、数据域、聚合图表或教师队列；匿名提问也使用独立活动和独立文本队列；
7. 服务不可用时，教师可回退口头举手，不阻断课堂。

## 历史备选方案与取舍

### A：与学习困难信号合并

入口和组件较少，但实名举手与匿名聚合的可见性、数据用途和教师响应完全不同，容易误公开或把困难信号变成个人记录。

### B：独立 Named 举手能力（采用）

教师能及时回应具体学生，队列语义清晰；代价是学生知道举手对教师可见，因此入口必须明确告知且不得包装成评价数据。

### C：匿名举手

隐私成本较低，但教师无法知道应回应谁，无法满足数字举手的直接课堂响应目的。

## 未来 discovery 可复用的护栏

- 模式未配置时不能启动；首个响应后不能切换模式；
- 学生重复点击、撤回和刷新不会产生多个当前排队项；
- 教师只能在当前课程会话内查看队列，学生不能查看他人队列；
- 大屏和导出按 Named 活动权限裁剪，不把举手变成公共排名；
- 举手状态不会自动写入出勤、参与评分或学习评价字段；
- Pseudonymous 学习困难信号和匿名提问的记录不会进入数字举手队列。

## 需要回写的文档

- `CONTEXT.md`
- `docs/mvp/product-brief.md`
- `docs/mvp/domain-model-and-data.md`
- `docs/mvp/product-api-contract.md`
- `docs/mvp/privacy-consent-and-retention.md`
- `docs/mvp/ui-information-architecture.md`
- `docs/mvp/testing-and-acceptance.md`
- `docs/mvp/traceability-matrix.md`
