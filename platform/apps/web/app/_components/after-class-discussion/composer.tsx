"use client";
import { useEffect, useId, useState } from "react";
import {
  ApiClientError,
  discussionPath,
  type DiscussionContent,
} from "@classroom-tool/api-client";
import { Button } from "../ui";
import { useI18n } from "../i18n";
import { useSessionWriteLease } from "../auth/use-write-lease";
import { storagePrefix, useDiscussionCommand } from "./use-discussion";
import { CommandStatus } from "./command-status";
import { referenceInputs } from "./material-slots";
import type {
  DiscussionMaterialSlots,
  MaterialReferenceInput,
  MaterialReferenceView,
} from "./material-slots";
import type { DiscussionRouteTarget } from "./routes";
import styles from "./discussion.module.css";
type Mode = "real" | "nickname" | "anonymous";
export interface ComposerTarget {
  kind: "question" | "answer" | "comment";
  parent_id?: string;
  reply_to_id?: string;
  edit?: DiscussionContent & { material_references?: MaterialReferenceView[] };
}
export function DiscussionComposer({
  activityId,
  audience,
  target,
  defaultIdentity,
  enabled,
  supportsReferences,
  slots = {},
  onSaved,
  onRefresh,
  onCancel,
  onProfile,
}: {
  activityId: string;
  audience: DiscussionRouteTarget["audience"];
  target: ComposerTarget;
  defaultIdentity: Mode;
  enabled: boolean;
  supportsReferences: boolean;
  slots?: DiscussionMaterialSlots;
  onSaved: (receipt: Record<string, unknown>) => void;
  onRefresh: () => void;
  onCancel: () => void;
  onProfile?: () => void;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN",
    id = useId(),
    lease = useSessionWriteLease();
  const scope = `${audience}:${activityId}:compose:${target.edit ? "edit" : "create"}:${target.kind}:${target.edit?.content_id ?? target.parent_id ?? "new"}:${target.reply_to_id ?? ""}`;
  const key =
    storagePrefix + lease?.accountId + ":" + lease?.id + ":" + scope + ":draft";
  const [body, setBody] = useState(target.edit?.body ?? ""),
    [title, setTitle] = useState(target.edit?.title ?? ""),
    [mode, setMode] = useState<Mode>(defaultIdentity);
  const [refs, setRefs] = useState<MaterialReferenceInput[]>(
      referenceInputs(target.edit?.material_references ?? []),
    ),
    [dirty, setDirty] = useState(false),
    [loaded, setLoaded] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const command = useDiscussionCommand(scope, onRefresh);
  useEffect(() => {
    if (command.receipt) {
      sessionStorage.removeItem(key);
      onSaved(command.receipt);
    }
  }, [command.receipt, key, onSaved]);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(key);
      if (raw) {
        const d = JSON.parse(raw);
        setBody(String(d.body ?? ""));
        setTitle(String(d.title ?? ""));
        if (["real", "nickname", "anonymous"].includes(d.mode)) setMode(d.mode);
        if (Array.isArray(d.refs)) {
          setRefs(referenceInputs(d.refs));
          setDirty(d.dirty === true);
        }
      }
    } catch {
      setStorageError(true);
    }
    setLoaded(true);
  }, [key]);
  useEffect(() => {
    if (!loaded) return;
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({ body, title, mode, refs, dirty }),
      );
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [key, loaded, body, title, mode, refs, dirty]);
  const label = target.edit
    ? zh
      ? "编辑内容"
      : "Edit content"
    : target.kind === "question"
      ? zh
        ? "提出问题"
        : "Ask a question"
      : target.kind === "answer"
        ? zh
          ? "写回答"
          : "Write an answer"
        : zh
          ? "添加评论"
          : "Add a comment";
  const submit = async () => {
    const payload = target.edit
      ? {
          expected_version: target.edit.version,
          body,
          ...(target.kind === "question" ? { title } : {}),
          ...(dirty ? { material_references: referenceInputs(refs) } : {}),
        }
      : {
          kind: target.kind,
          body,
          identity_mode: mode,
          ...(target.kind === "question" ? { title } : {}),
          ...(target.parent_id ? { parent_id: target.parent_id } : {}),
          ...(target.reply_to_id ? { reply_to_id: target.reply_to_id } : {}),
          ...(dirty ? { material_references: referenceInputs(refs) } : {}),
        };
    const result = await command.send(
      discussionPath(
        activityId,
        target.edit ? `/contents/${target.edit.content_id}/edit` : "/contents",
      ),
      payload,
    );
    void result;
  };
  const Picker = slots.Picker;
  return (
    <section className={styles.card} aria-label={label}>
      <h2>{label}</h2>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset
          disabled={!enabled || command.blocked || !loaded || storageError}
        >
          {target.kind === "question" ? (
            <label>
              {zh ? "问题标题" : "Question title"}
              <input
                aria-label={zh ? "问题标题" : "Question title"}
                maxLength={200}
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
          ) : null}
          <label>
            {zh ? "内容" : "Content"}
            <textarea
              aria-label={zh ? "内容" : "Content"}
              autoFocus
              required
              maxLength={10000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              aria-describedby={`${id}-identity`}
            />
          </label>
          {target.edit ? (
            <p id={`${id}-identity`}>
              {zh ? "发布身份已固定" : "Publication identity is fixed"} ·{" "}
              {target.edit.author_label}
            </p>
          ) : (
            <label id={`${id}-identity`}>
              {zh ? "本次发布身份" : "Publish as"}
              <select
                aria-label={zh ? "本次发布身份" : "Publish as"}
                value={mode}
                onChange={(e) => setMode(e.target.value as Mode)}
              >
                <option value="real">{zh ? "实名" : "Real name"}</option>
                <option value="nickname">{zh ? "昵称" : "Nickname"}</option>
                <option value="anonymous">{zh ? "匿名" : "Anonymous"}</option>
              </select>
            </label>
          )}
          {supportsReferences && Picker ? (
            <Picker
              activityId={activityId}
              value={refs}
              onChange={(value) => {
                setRefs(referenceInputs(value));
                setDirty(true);
              }}
              disabled={!enabled || command.blocked}
            />
          ) : null}
          <Button type="submit" prominent>
            {target.edit
              ? zh
                ? "保存修改"
                : "Save changes"
              : zh
                ? "发布"
                : "Publish"}
          </Button>
        </fieldset>
        {!enabled ? (
          <p role="status">
            {zh
              ? "当前只读，草稿已保留。"
              : "Read only. Your draft is preserved."}
          </p>
        ) : null}
        {storageError ? (
          <p role="alert">
            {zh
              ? "无法保存恢复草稿，请允许当前页面使用会话存储后重试。"
              : "Recovery storage is unavailable. Enable session storage and retry."}
          </p>
        ) : null}
        <CommandStatus command={command} />
        {!target.edit && mode === "nickname" && onProfile ? (
          <Button variant="secondary" onClick={onProfile}>
            {zh ? "去个人中心设置昵称" : "Set nickname in profile"}
          </Button>
        ) : null}
        <Button variant="secondary" disabled={command.busy} onClick={onCancel}>
          {zh ? "收起（保留草稿）" : "Close (keep draft)"}
        </Button>
      </form>
    </section>
  );
}
