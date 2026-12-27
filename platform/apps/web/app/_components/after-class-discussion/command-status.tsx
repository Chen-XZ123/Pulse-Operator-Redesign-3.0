"use client";
import { Button } from "../ui";
import { useI18n } from "../i18n";
import { discussionError, type useDiscussionCommand } from "./use-discussion";
import styles from "./discussion.module.css";
export function CommandStatus({
  command,
}: {
  command: ReturnType<typeof useDiscussionCommand>;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  return (
    <>
      {command.error ? (
        <p className={styles.error} role="alert">
          {discussionError(command.error, zh)}
        </p>
      ) : null}
      {command.pending ? (
        <div className={styles.notice} role="status">
          <p>
            {zh
              ? "此操作尚待确认。恢复会使用原请求，不会再次创建内容。"
              : "This operation awaits confirmation. Recovery uses the original request."}
          </p>
          <Button disabled={command.busy} onClick={() => void command.retry()}>
            {zh ? "恢复原请求" : "Recover original request"}
          </Button>
        </div>
      ) : null}
    </>
  );
}
