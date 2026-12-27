# Classroom Tool 首课互动范围增补（2026-08-25）

> 状态：项目方已确认；作为本地首课试点开发授权，不代表老师或学校已正式批准上线
> 适用范围：在既有 Identified/Pseudonymous 课堂闭环之上，用约 70 小时增加首课高频互动
> 前序基线：`a8c5187289a08769489f448bae7e8cc6d5a04072`

## 1. 来源与取代关系

项目方在 2026-08-25 完成人工演示验收后确认以下增量需求：

- Class Session 进入 `active` 后，迟到签到入口按服务端时间在 30 分钟后自动关闭；正常教学不再要求教师手工结束签到；
- Student 与 Classroom Display 在教师推进课堂阶段或 Activity 后应通过现有 SSE invalidation → REST snapshot 路径主动收敛，不依赖手工刷新；
- Exit Pulse Definition 作为 Course 范围的可复用模板，教师逐题添加、配置、保存和再次使用；题数不固定，题型可以重复；
- Speed Networking 必须在首课可用；
- Live Question / Live Poll、Learning Difficulty Signal 和 Digital Hand Raise 纳入同一轮首课互动开发；
- 先交付可用课堂功能，长时间 soak、chaos、极低概率竞态和生产治理继续留给 CT-S19/G4。

本增补只取代 ADR-0021 对 CT-S06、CT-S08、CT-S10、CT-S12 的延期状态，以及其对应的负面 Scope Guard。它不改变 ADR-0021 的身份、权限、Anonymous、QR、显式签到、展示裁剪、Assignment 和管理员边界。

## 2. 四个交付 Goal

### Goal 1：课堂流程自动化与 Survey 模板

- `activate_class_session` 在 PostgreSQL 事务中记录权威 `activated_at`，并将迟到签到关闭时点固定为 `activated_at + 30 minutes`；
- Check-In intake 在关闭时点后拒绝新签到，即使 worker 或 UI 尚未刷新；
- 移除正常教师流程中的“关闭迟到签到/停止签到入口”主操作；保留单独授权的安全撤销能力，但不得包装成日常计时控制；
- Student/Display 对 ClassSession 和 Activity invalidation 自动重读当前权威 snapshot；
- Course 范围的 Survey Definition 支持列出、选择、编辑、复制和保存模板；
- 新模板从空白引导开始，至少一题才可保存；教师逐题添加，题型可重复；每题及选项可增删和上下移动；
- Exit Pulse 打开时继续冻结 Definition snapshot，后来修改模板不改变运行中或历史 Instance。

### Goal 2：CT-S06 Speed Networking

- 仅使用 `Identified`；PostgreSQL 保留 Course-local Roster 关联；
- 学生自由交流并交换短期、课堂绑定的伙伴确认码；双方确认后才形成唯一无向 Connection；
- 重复、并发、响应丢失和双端倒序确认收敛到同一 Connection；
- 学生只查看自己的 pending/confirmed 状态及已确认伙伴；不得浏览全班花名册或连接图；
- Operator 查看已参与、待确认、已确认 Connection 和未参与数量，可按 Course 权限查看课堂运行状态；
- Classroom Display 只展示人数和聚合网络指标，不展示姓名、个人连接数、连接边、排名或 Top Performers；
- 不采集焦点、切屏、邻近设备、蓝牙、精确位置或社交评价。

### Goal 3：即时课堂互动

- Live Question / Live Poll 复用 Survey Core 的题型、Response intake、结果投影和 SSE 恢复；每堂课可以依次发起多个 Instance，不复用“每场最多一个 Exit Pulse”的唯一约束；
- Learning Difficulty Signal 是预置的 Survey Definition，用 `Pseudonymous` 或教师选择的非 Anonymous 已交付模式运行；默认选项为“太快了 / 没听懂 / 需要例子”，只展示班级聚合；
- Digital Hand Raise 是独立 Session Tool，不写入 Survey Response；学生可举手和撤回，同一学生最多一个当前队列项；Operator 可 acknowledge、serve 或 clear；
- 举手姓名仅对当前 Course 的 Operator 可见；Student 不能查看他人队列，Display 不展示个人举手事实；
- Live Poll、Learning Signal 和 Hand Raise 不写入 Attendance、评分、学生画像或个人排名。

### Goal 4：首课累计验收

- 运行完整 Operator → Student → Display 路径，覆盖自动签到关闭、模板、Speed Networking、Live Poll、Learning Signal、Hand Raise 和 Exit Pulse；
- 以合成 200 Students + 1 Operator + 1 Display 验证集中加入、确认、提交、聚合更新和恢复；
- 目标是无功能阻断、确认事实零重复、跨 Course 泄露为零和 Display 在可演示时间内收敛；
- 只运行一次最终累计 `verify` 和一次完整 Compose smoke；产品缺陷使用 focused Gate 修复，概率性基础设施波动单独诊断；
- 生成双语演示步骤、回滚说明和当前能力边界；不把本 Goal 宣称为 CT-S19/G4 或学校准入完成。

## 3. 明确不在本轮实现

- Anonymous、Anonymous Questions 和盲签双域；
- Answer Wall、Speed List、Random Student Selection；
- Assignment、上传、Sandbox、Snapshot、ProjectTeam；
- 正式 WeCom、生产 Course/Roster provisioning、Attendance Correction；
- 独立管理员后台、学生画像、个人排名、评分或行为监控；
- 正式备份恢复、Clean Backup Epoch、90 分钟 soak、20–30 真机、校园网和生产告警。

## 4. 验收与回滚原则

- PostgreSQL 继续是时间、Session、Connection、Response 和队列事实的权威；Redis/SSE/BullMQ 不成为业务成功依据；
- 所有新入口使用现有 ServerSession、Course-local authorization、CSRF、generated client 和 fail-closed PostgreSQL 查询；
- 先验收正常路径、权限、幂等和可恢复性；不要求在本轮穷尽罕见 interleaving、soak 或 chaos；
- 每个 Goal 单独提交、复核和 fast-forward。Goal 失败时停止新入口并保留已确认事实，用 forward correction 回滚，不删除业务历史。
