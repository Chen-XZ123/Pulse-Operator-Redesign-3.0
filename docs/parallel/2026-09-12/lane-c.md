# C：统一授课工作台与 HTML 幻灯片

本计划与[共同合同](README.md)一起使用。已确认 CT-CONSOLE-001–007；不做 TA 游戏、PPTX 转换或课件活动并排。风险为 Critical：执行 HTML、教师信息、共享呈现状态和恢复。

## 结果与界面边界

- 老师只操作 Teacher Console；现有 Display 页面、入口、授权和设备会话保留。
- Console 提供可收起课件目录、中央“正在展示”预览、教师备注及相应操作区。新布局复用既有设计 tokens、双语、焦点管理和响应式规范。
- 正常翻页/步骤立即同步。查看其他页和准备活动使用独立准备态，明确展示才切换。课件→活动→结果→返回准确恢复页码与步骤。
- 公开画面选择与活动状态分开，不能通过切换课件关闭活动或通过预览自动启动活动。
- C 负责 `operator-workspace.tsx` 顶层布局、`display-workspace.tsx` 顶层选择及新展示组件。A 负责活动子面板，B 负责模板和课堂库；保留原 props/callback，记录扩展点。

## 开工技术选择（由实施者落实并验证）

1. 交付一个版本化原生 HTML 幻灯片包规范、agent 提示模板和无个人数据的完整演示包。推荐 ZIP 包根含 manifest、课件入口和本地资源；manifest 描述 stable slide IDs、titles、step counts，教师备注作为单独教师资源。拒绝路径穿越、符号链接、压缩炸弹、重复路径和不支持的包；体积/文件数/格式限制在 UI 与文档明确，按现有存储和课堂素材规模选择合理值。
2. 约定版本化消息：ready/capabilities、应用绝对 slideId/step、ack/error。只同步页码不满足逐步展示要求；迟到或重连端必须可恢复到确定位置，不只重播 next。用事件 source、协议版本、实例握手和 revision 校验，避免接受别的 frame 伪造消息。
3. 同一公开 slide/step/state 驱动 Console 预览和远端渲染。准备态不会写公共状态；公开状态权威在服务端，CAS/幂等。保留每份课件的恢复位置，明确返回时使用哪份课件。
4. 大屏保持只读展示权限，但可发限定的设备状态回执。回执只能记录该 display grant 的已应用 revision、最后时间和错误，不能执行教师命令。Console 区分待同步、已同步、断开；自己预览的回执不能假装外部大屏在线。
5. HTML 不在教师主页面权限下执行。制定 sandbox/CSP/资源来源方案，避免 same-origin + scripts 使课件取得教师权限。教师备注不进公共包、响应或 DOM 隐藏区；不向 HTML 注入教师 bearer/cookie。拒绝脚本访问控制 API 的路径，并做实际浏览器越权探针。
6. 优先沿用已有对象存储、API、课件资源路由和 Display grant，不引入付费服务、外部 AI、外链课件自动抓取或新的学生登录方式。媒体任意实时交互同步不作为首版承诺；规范内幻灯片离散步骤必须支持。
7. 多控制端通过服务端版本冲突裁决并刷新，不静默覆盖旧页码。课堂切换、grant失效、资源加载失败和断线恢复不能混入另一个课堂的课件或旧结果。

这些是针对已确认目标的工程选择，不要求用户先定义协议。若需要改变体验范围或公开权限，再提出具体差异；新 HTML/回执权威边界和迁移设计需独立设计审核，通过后完成实现与验证，不停在仅写方案。

## 基线入口与保留项

- 现有 `apps/web/app/display/display-entry.ts` 与 `apps/api/src/class-session/display-device-session.controller.ts` 有设备恢复，不能退回让老师每次重新手输凭据。
- `apps/web/app/display/display-workspace.tsx` 已管理 SurveyWall、poll/networking、grant、REST recovery 和旧结果 watermark；抽公共 renderer 时保留其可见性裁剪与拒绝清除。
- `apps/web/app/operator/operator-workspace.tsx` 已有课程/教学组/课堂选择、模板、各活动、公开授权；不要用仅幻灯片 demo 替换现有课堂能力。
- `apps/web/lib/realtime/stream-budget.ts` 和 recovery 已限制连接预算。不要为预览任意增加常驻 SSE；复用获准机制，选择适度 polling 的回执不改变身份边界。
- 主应用目录存在用户未跟踪的 `docs/from_teacher/Week_01_HTML`，只可作为只读适配参考，不能改写原包或将其媒体复制进产品 Git。该包说明是旧 PPT artwork 导出，不可冒称本轮原生标准验收；必须另交原生合成样例。

## 验证与完成

先用 Operator + 独立浏览器 Display + 两个 Student 跑规范课件真实持久路径。覆盖三页多步骤、准备另一页而不发布、直接翻页、活动/结果切换、返回原页步骤、刷新、断线回执、grant失效、教师/课堂切换。

必须检查 DOM 与网络：教师备注和未公开答案不泄露；恶意 HTML 不能发教师命令或获得凭据；错误 frame 消息不能翻页；不支持课件错误明确不白屏。观察远端实际页面，不以截图相似或本地预览冒充远端已同步。

现有问卷墙和 networking 投影仍正确；A 的新控制未合并时先以基线子面板做可运行路径，保留兼容接入，最终协调者验证新控制版本。B 管理入口集成在最终合并处理，但 C 不删原模板/课堂入口。

交付：可复用课件规范、给 agent 的制作 prompt、原生演示包、协议/资产约束、三端可运行功能、独立审核及 verify/smoke 证据，新增角色/投影/回执/迁移清单、演示地址和停止方式。禁止仅交静态原型。
