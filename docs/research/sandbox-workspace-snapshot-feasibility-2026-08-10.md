# Sandbox Workspace Snapshot 可行性勘察

> 日期：2026-08-10
> 范围：Classroom Tool MVP 的 Assignment 提交联动
> 状态：外部历史勘察记录；不是当前实现证据或 CT-S18 验证结论
> 当时的证据来源：标签外的 Sandbox 脱敏源码包、Dockerfile 和服务器 Docker 元数据；当时记录的源码包 SHA-256 为 `fbe7f1fa45bc4ff176fdbb933df68bf8d212b4273a9be56757bf733fcc325ef4`。未读取学生文件、凭证配置或数据库内容。

上述源码包、展开目录和服务器运行证据均未纳入当前 Git 标签 `classroom-tool-docs-baseline-2026-08-14`。SHA-256 只能标识 2026-08-10 曾被引用的外部包，不能证明当前标签可以重新计算该 hash、独立重放勘察，或当前 Sandbox 仍符合当时观察。因此下文涉及现有实现的描述均为“当时观察”，在 CT-S18 开始前必须以可复现的当前源码/镜像、运行证据和版本化 Sandbox 契约重新验证。

## 结论

2026-08-10 的外部勘察曾观察到 Sandbox 具备服务器侧生成作业 Snapshot 的潜在存储基础：每名 Sandbox 内部用户似乎拥有独立 Docker named volume `vibe-workspace-<sandbox_user_id>`，挂载到学生容器 `/workspace`；当时观察到停止或销毁容器会保留 volume，明确清空 Workspace 或彻底删除账号才删除它。这些不是当前基线已经验证的实现事实。

MVP 应在 Sandbox 增加受控的内部 Snapshot 能力，而不是让 Classroom Tool 直接访问 Docker socket，也不应进入正在运行的学生容器打包。Snapshot Helper 只读挂载目标 volume，在无网络、只读根文件系统、丢弃 capabilities 的环境中生成 ZIP、manifest 和 SHA-256，然后由 Assignment 接收并原子设为学生的当前 Submission Artifact。

CT-S18 继续受 T-C02、版本化 Sandbox 契约、可复现源码/镜像与运行证据、安全评审和容量证据阻断。本报告不能替代其中任何一项，也不能据此把 CT-S18 标为已实现或已验证。

## 2026-08-10 历史观察（待重验）

| 项目 | 当时观察 | 对 MVP 的假设与待验证影响 |
|---|---|---|
| 学生容器 | `vibe-student-<sandbox_user_id>` | 可用稳定内部用户 ID 定位，但必须与 Course/RosterMember 建立服务端映射 |
| 工作区 | `vibe-workspace-<sandbox_user_id>` → `/workspace` | 容器停止时也可从 volume 创建 Snapshot |
| 容器销毁 | 删除容器和独立网络，保留 volume | 重建镜像或容器不会丢失学生工作 |
| Workspace 清空 | `purgeWorkspace` 删除 named volume | 必须与删除已提交 Artifact 分开授权、确认和审计 |
| 基础镜像 | `vibe-base:v2`，工作目录 `/workspace` | Snapshot 根目录清晰 |
| 打包工具 | 有 `tar`、`find`、`sha256sum`，无 `zip` | 需要 Snapshot Helper 或为专用镜像加入 ZIP 能力 |
| AI 工具配置 | 位于镜像 `/root` 下，不在 Workspace volume | 正常不会进入 Snapshot，但仍要排除学生写入 Workspace 的秘密文件 |
| code-server | 容器以 root 运行，`--auth none`，监听 8080 | 8080 必须只经平台鉴权代理和隔离网络访问，不得公网直连 |
| 当时运行观察 | 一个已停止容器和对应 volume | 当时支持命名与持久化假设；当前环境必须重验，且仍需 Snapshot 容量压测 |

## 源码结构与联动落点

根据 2026-08-10 标签外源码快照，当时的 Sandbox 是一个轻量单体应用：Express 同时提供账号、会话、管理员、容器控制、code-server 反向代理和 WebSocket 终端；Vue 提供学生工作台和 TA 管理台；SQLite 保存本地用户、会话、容器投影、审计和 New API 映射。当时未观察到 Course、RosterMember、Assignment、文件上传、Artifact 存储、WeCom OAuth 或服务间 API；当前实现仍须重新勘察。

| 2026-08-10 源码位置 | 当时职责 | 联动时的候选边界 |
|---|---|---|
| `server/db.js` | Sandbox 本地 `users.id`、会话、容器投影和审计 | 增加不可变的 Classroom `RosterMember` ↔ Sandbox user 映射；不得用姓名或两边碰巧相同的数字 ID 关联 |
| `server/docker.js` | 根据本地 user ID 管理容器、网络和 Workspace volume | Snapshot 只能由这里或其专用模块解析真实 volume；外部请求不能提交 volume 名称 |
| `server/index.js` | Cookie 鉴权、学生/管理员 API、编辑器和终端代理 | 浏览器 Cookie 不能作为 Classroom Tool 的服务间身份；需单独的内部认证入口 |
| `server/security.js` | 密码、会话 token、学生模型凭证加密 | 可复用加密与随机能力，但尚无请求签名、nonce 或短期联动票据 |
| `src/components/StudentDashboard.vue` | Sandbox 生命周期、编辑器和终端入口 | 作业状态仍由 Classroom Tool 展示；Sandbox UI 不应成为第二套 Assignment 真相源 |

## 基于历史观察识别的候选实现约束

- 当时的 Sandbox 本地 `users.id` 同时决定容器、网络和 volume 名称；若当前实现仍如此，Classroom Tool 必须通过服务端映射获得它，不能用姓名、学号、WeCom UserID 或客户端参数直接拼接资源名；
- 当时的学生登录是 Sandbox 自有账号密码和 `vibe_session` Cookie，与 Classroom Tool 的 WeCom/花名册身份相互独立；若当前实现仍如此，Snapshot 主流程应由 Classroom 后端代表已认证学生调用 Sandbox 内部接口；
- 当时的 Workspace 没有 Assignment Artifact 存储。无论当前实现是否变化，已提交 ZIP 都必须转移到 Assignment 拥有的独立存储后再签发成功回执，不能继续放在学生 volume 中；
- 当时只观察到 JSON 请求体，没有 multipart 上传依赖；手工上传和 Artifact 下载仍由 Classroom Tool 按自身契约实现受限流式文件接口；
- 仅锁定 `docker.js` 中的 API 操作不能阻止运行中容器继续写文件。若要求一致的 Snapshot，候选 MVP 流程是：学生确认已保存 → 记录容器原状态 → 短暂停止 → 只读打包 → 按原状态恢复；该产品行为仍需确认；
- 当时观察到学生模型凭证以容器环境变量注入。Snapshot Helper 不得继承学生容器环境，也不得复用 `docker inspect` 的完整配置；
- 当时观察到 Sandbox 服务以宿主机 root 身份运行并可调用 Docker，学生容器也以 root 运行。只要当前架构仍具备同等级主机权限，内部 Snapshot API 越权就等同于任意读取学生 Workspace，因此必须限制到私网、强制服务身份、校验请求时效并完整审计；
- 当时的服务器文档只建议约 4–6 个同时活跃的 code-server。Classroom Tool 的 200 人在线目标不能解释成自动同时启动 200 个 Sandbox；当前 Sandbox 容量必须单独规划和压测。

## 推荐内部流程

1. 学生在已认证的 Classroom Tool 中触发“从 Sandbox 提交”。
2. Assignment 校验 Course、RosterMember、Assignment 状态及截止语义。
3. Classroom Tool 使用服务间身份向 Sandbox 请求 Snapshot，不接受客户端传入任意 Docker volume 名称。
4. Sandbox 根据受信身份映射解析 `sandbox_user_id`，锁定该用户的 Snapshot 操作。
5. 若采用一致性暂停方案，Sandbox 记录容器原状态并在学生确认后停止容器；已停止或尚未初始化的 Workspace 无须启动容器。
6. Snapshot Helper 以只读方式挂载 Workspace，执行路径校验、排除、文件数量和解包后大小预检。
7. Helper 生成统一 ZIP、manifest 与 SHA-256；禁止网络访问、禁止跟随越界符号链接，且不得获得学生模型凭证。
8. Assignment 在 Artifact 完整接收并校验 hash 后，原子替换当前 Submission Artifact，并签发回执。
9. Sandbox 按原状态恢复容器；新 Artifact 成功后删除旧 Artifact 内容，只保留最小替换审计，不得删除或修改学生 Workspace。

## 必须关闭的规格

- Snapshot 是整个 `/workspace`，还是只允许选择其下一个顶层项目目录；
- 单次 Snapshot 的解包后总大小、文件数和单文件上限；
- 精确排除清单，以及被排除内容在提交前如何提示学生；
- Sandbox 与 Classroom Tool 的稳定身份映射和服务间认证；
- 是否为一致性 Snapshot 短暂停止并恢复正在运行的学生容器；
- Snapshot 暂存、成功转交、失败清理、重试幂等和删除回执；
- ZIP 生成时对符号链接、特殊文件、隐藏文件、路径穿越和压缩炸弹的处理。

## 不采用

- 让教师浏览未提交 Workspace；
- 让 Classroom Tool 持有 Docker socket 或拼接 volume 名称；
- 在学生的运行中容器执行打包命令；
- 通过学生手机先下载 Workspace 再上传；
- 把 Workspace 清空等同于删除已提交作业。
