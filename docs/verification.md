# 当前来源与验证

验证日期：2026-11-07。固定来源 `f5b839ce1db1fce361f76683c2e57a7a65bc1a4f`，与 11 月 5 日 Pulse 正式发布版本一致。同步前 GitHub main 为 `1e59f60`。

- 来源清单 493 项均与固定 Git 对象哈希一致；除既有明确适配与移除项外，文件逐字节一致。原应用和旧视觉稿工作区未修改。
- `corepack pnpm typecheck`：通过。
- `corepack pnpm test`：4/4 通过。
- `corepack pnpm build`：通过，包含 PDF.js 查看器与本地资源。
- `VISUAL_TEST_URL=http://127.0.0.1:4187 corepack pnpm test:browser`：15/15 通过。覆盖教师／学生／大屏、390/768px 布局、阶段切换／重置、错误／空白／未登录、历史路由及网络隔离；新增附件预览、撤回／发布、投屏／返回、历史资料 GET。浏览器无异常、无真实业务网络请求。
- 演示工具 axe 检查：无违规；不声称整个平台完成全面无障碍审核。
- 独立结果审核及修复复核：无剩余 P0/P1。修复了历史资料合成 ID 映射。测试按实际 Markdown 元素核对内容，阶段设置等待课堂就绪后操作。

本地证据保存在 `.codex/runs/2026-11-07-formal-sync/`，不上传截图、运行日志或台账。构建预览为 `http://127.0.0.1:4187/operator`。停止预览可在其终端按 Ctrl+C。

本次只验证独立前端与合成请求；没有操作正式站、真实认证、模型服务或用户数据。上传／删除及多课件绑定的模拟写操作仍不在演示范围，明确拒绝，不冒充已成功。历史资料验证为实际浏览器 GET，并非历史课堂完整业务验收。

## 2026-11-07 统一设计标准 1.1 本地视觉检查

分支：layout-adjustment。范围：教师电脑端；学生电脑、平板、手机。仅视觉样式，未提交或推送。

- 类型检查及生产构建通过；git diff --check 通过。
- Edge 检查教师 1440px、学生 1440/820/390px：无页面横向溢出，所检查可见按钮达到 44px；课堂配置可打开。
- 使用已安装 Edge 运行完整浏览器脚本：12/15 通过。未通过项：教师/大屏的 iframe 地址检测，以及控制台零告警检查（404 和学生错误状态的嵌套 p 警告）。不将此结果报告为完整验收通过。
- pnpm test 为 3/4 通过。未修改的 command-status.tsx 与来源哈希不一致；验证将 CRLF 归一到 LF 后可匹配来源哈希，属于当前 Windows 检出格式差异。
- 截图与专项结果：C:/Users/XZ/.codex/visualizations/2026/10/24/01a16cc1-bd69-7951-92df-9cc8e3f665fb/pulse-standard-check.json 及同目录 pulse-standard-*.png。

## 2026-11-07 教师课件库独立附件入口检查

- 专项 Edge 验证通过：按钮顺序为编辑、加入本节课、附件、更新中英文课件、归档；未归档列表不含预览按钮；附件页可显示合成附件及文件选择；更新课件页不含附件选择；原编辑入口可用。
- 类型检查和构建通过。未修改学生页面、上课入口或真实上传实现。
- pnpm test 仍为已知的 Windows 换行来源哈希差异（3/4）；完整浏览器检查继续出现既有课件 iframe 地址检测及控制台告警失败。
- 专项结果和截图位于本次 visualizations 目录：pulse-deck-attachments-check.json、pulse-deck-library-attachments-entry.png、pulse-deck-attachments-panel.png。

## 2026-11-07 上课附件上传弹窗

类型检查和构建通过；现有单元测试仍为 3/4，失败为既有 command-status.tsx 换行来源哈希差异。Edge 1440×1000 专项检查通过：当前课件栏、未选文件禁用、选文件后启用、原上传失败反馈、不伪造上传成功、Escape 关闭及触发按钮焦点恢复。截图和结果位于 .codex/runs/classroom-upload/。
本次完整 Edge 浏览器检查为 12/15 通过：课堂附件预览、撤回／发布、大屏和历史读取通过；仍失败于教师／大屏 iframe 地址检测及控制台零告警（404、学生错误状态嵌套 p），与此前记录一致。结果位于 .codex/runs/classroom-upload/full-browser/。

### 文件选择取消回归

类型检查和构建通过。已将浏览器回归场景加入 tests/browser.mjs，并使用 Edge 单独运行通过：上课弹窗无当前课件栏、未选文件取消后仍打开、已选文件取消后保留文件和可用上传按钮、焦点恢复时不关闭、Esc 和关闭按钮正常关闭。结果与截图：.codex/runs/classroom-upload-cancel/。取消场景以浏览器派发文件输入框 cancel 事件验证，未自动操作 Windows 原生文件窗口。
