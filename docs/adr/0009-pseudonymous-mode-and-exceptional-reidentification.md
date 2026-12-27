# ADR-0009：旧 Pseudonymous 例外追溯方案

> 状态：已取代；ADR-0021 重定义 Pseudonymous/Anonymous，本文调查技术仅作未来候选
> 日期：2026-08-09；2026-08-14 封存旧产品语义
> 决策人：原决定由产品负责人确认；恢复候选需新 ADR

> **规范性取代说明**：本文不再具有当前实现授权。旧方案曾把学生界面标成 `Anonymous-<后缀>`、内部却按 Pseudonymous 处理，并只允许严重事件中的 Authorized Investigator 追溯。ADR-0021 已明确禁止这种双重命名：当前 `Pseudonymous` 明示保留真实身份映射，获准 Admin/Teacher 可在受控产品权限内读取；当前 `Anonymous` 按 ADR-0003 不建立可按学生查询的业务关联，也不使用本文 telemetry 追溯。

## 当前权威替代

- 产品、API、Schema、UI 和学生告知只使用 `Identified / Pseudonymous / Anonymous`；不得出现 `Named / Confidential / Strict Anonymous` 或“界面匿名、内部可追溯匿名”的模式别名。
- Pseudonymous 的映射是正常但受控的产品能力，不需要把普通获准 Admin/Teacher 提升为 Authorized Investigator；访问范围、用途和审计仍按最小权限控制。
- Anonymous 的 Response、Attempt、Outbox、日志、trace 和导出不得连接学生身份；严重事件也不能通过本文旧 telemetry、IP、设备、APM 或普通日志恢复来源。
- 当前不实现 Authorized Investigator。未来若经学校批准后通过新 ADR、Slice 和 Gate 引入独立调查职责，它也只能处理另行批准的非 Anonymous 数据用途，绝不获得 Anonymous 内容的 reidentification 能力。

## 历史方案（非规范性）

旧设计曾考虑为 Pseudonymous 自由文本额外保存受限来源 telemetry，并在严重纪律或安全事件中进行一次性精确查询。候选字段被限制为 `HMAC(response_id)`、信封加密的 `account_id`、`definition_type`、UTC 自然日、密钥版本和 `retention_class`；候选方案排除了回答正文、姓名/学号/Display Name、Course/Session/Activity 标题、IP、User-Agent、设备指纹、精确时间、草稿和编辑轨迹。

历史方案还曾提出：

- 只允许已批准案件以一个原始 Response ID 精确查询，禁止按 Account 搜索或列出某人的回答；
- telemetry 最长保留 30 天，并随源 Response/Class Session 删除进入 Clean Backup Epoch；
- 申请人与审核/执行人隔离，不建设普通可浏览调查控制台；
- 案件结果最小留存、完整审计、人工复核和申诉，且不得自动处分。

这些限制可以在未来 discovery 中作为隐私护栏参考，但字段、期限、流程和角色均未获当前产品接受，不得建立 telemetry 表、密钥、命令、控制台、Outbox 或运行任务。

## 未来恢复条件

只有某个明确的数据用途证明 Pseudonymous 的普通受控映射不足，且学校治理、告知、访问者、审批、申诉、删除和备份边界均重新批准时，才可新建 ADR 评估受限调查机制。新 ADR 必须说明它只适用于 Pseudonymous 或其他明确可追溯数据，绝不能覆盖 Anonymous。

## 当前后果与回滚

- 当前实现不得依据本文件生成 `Anonymous-<后缀>` 文案或 `ReidentificationCase`/Source Telemetry；
- 发现旧 telemetry Schema/API/任务时应从当前构建和迁移中移除，不把数据迁入新三模式；
- Pseudonymous 映射按当前 Course 权限受控，Anonymous 按 ADR-0003；两者不得通过“安全事件例外”合并。

## 需要回写的文档

- `docs/mvp/domain-model-and-data.md`
- `docs/mvp/privacy-consent-and-retention.md`
- `docs/mvp/product-api-contract.md`
- `docs/mvp/ui-information-architecture.md`
- `docs/mvp/testing-and-acceptance.md`
